/* 工账 · 备份加密与校验
   加密：AES-256-GCM，密钥由 PBKDF2-SHA256(210,000) 派生，salt 16B / iv 12B 随机。
   Android WebView 走原生桥；浏览器 / Node 走 WebCrypto；旧版 .gzjx（XOR）仍可解密但不再生成。
   密文格式：gzjx2:<base64(salt|iv|ciphertext+tag)> */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  var PREFIX = 'gzjx2:';
  var ITER = 210000;

  function bridge() {
    return root.AndroidBridge && typeof root.AndroidBridge.cryptoSeal === 'function' ? root.AndroidBridge : null;
  }
  function subtle() {
    return root.crypto && root.crypto.subtle ? root.crypto.subtle : null;
  }
  function rand(n) {
    var a = new Uint8Array(n);
    root.crypto.getRandomValues(a);
    return a;
  }
  function toB64(u8) {
    var s = '';
    for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return btoa(s);
  }
  function fromB64(str) {
    var bin = atob(str), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }
  function concat(a, b, c) {
    var out = new Uint8Array(a.length + b.length + c.length);
    out.set(a, 0); out.set(b, a.length); out.set(c, a.length + b.length);
    return out;
  }
  function utf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    var esc = unescape(encodeURIComponent(str)), a = new Uint8Array(esc.length);
    for (var i = 0; i < esc.length; i++) a[i] = esc.charCodeAt(i);
    return a;
  }
  function fromUtf8(buf) {
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    var s = '';
    for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return decodeURIComponent(escape(s));
  }
  function deriveKey(pwd, salt) {
    var st = subtle();
      return st.importKey('raw', utf8(pwd), 'PBKDF2', false, ['deriveBits']).then(function (base) {
        return st.deriveBits(
          { name: 'PBKDF2', salt: salt, iterations: ITER, hash: 'SHA-256' },
          base, 256
        ).then(function (bits) {
          return st.importKey('raw', bits, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        });
      });
  }

  /* GZ-RB-027 账本锁屏：专属密码哈希（PBKDF2-SHA256 / 210000 次 / 32 字节派生）
     与备份加密共用同一套 PBKDF2 参数，但用途不同：这里只派生、不加密，
     派生值连同随机盐一起明文存 settings.lockAuth（工账的 WebView 交付版
     没有硬件密钥保护，存哈希比存可逆密文更安全）。
     回滚：删除本段与 GZ.hashEquals，锁屏回退到旧 lockPin 明文方案。 */
  GZ.hashSalt = function () {
    return toB64(rand(16));
  };
  GZ.deriveHash = function (pwd, saltB64) {
    return Promise.resolve().then(function () {
      var st = subtle();
      if (!st) throw new Error('当前环境不支持密码哈希');
      var salt = fromB64(saltB64 || '');
      if (salt.length !== 16) throw new Error('密码盐无效');
      return st.importKey('raw', utf8(String(pwd)), 'PBKDF2', false, ['deriveBits']).then(function (base) {
        return st.deriveBits(
          { name: 'PBKDF2', salt: salt, iterations: ITER, hash: 'SHA-256' },
          base, 256
        );
      }).then(function (bits) {
        return toB64(new Uint8Array(bits));
      });
    });
  };
  /* 恒定时间比较：长度不等时仍走一遍等长循环，避免用长度短路泄露信息 */
  GZ.hashEquals = function (a, b) {
    var x = String(a || ''), y = String(b || '');
    var n = Math.max(x.length, y.length);
    var diff = x.length ^ y.length;
    for (var i = 0; i < n; i++) {
      diff |= (x.charCodeAt(i % (x.length || 1)) || 0) ^ (y.charCodeAt(i % (y.length || 1)) || 0);
    }
    return diff === 0;
  };

  /* 简单 32 位 FNV-1a，hex 8 位；仅用于损坏检测，不用于对抗篡改 */
  GZ.hashStr = function (s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return ('00000000' + h.toString(16)).slice(-8);
  };

  GZ.seal = function (plain, pwd) {
    return Promise.resolve().then(function () {
      var b = bridge();
      if (b) {
        var token = b.cryptoSeal(plain, pwd);
        if (!token) throw new Error('本机加密失败，请重试');
        return token;
      }
      if (!subtle()) throw new Error('当前环境不支持加密');
      var salt = rand(16), iv = rand(12);
      return deriveKey(pwd, salt).then(function (key) {
        return subtle().encrypt({ name: 'AES-GCM', iv: iv, tagLength: 128 }, key, utf8(plain));
      }).then(function (ct) {
        return PREFIX + toB64(concat(salt, iv, new Uint8Array(ct)));
      });
    });
  };

  GZ.open = function (token, pwd) {
    return Promise.resolve().then(function () {
      var s = String(token || '');
      if (s.indexOf(PREFIX) !== 0) return GZ.legacyOpen(s, pwd);
      var raw = fromB64(s.slice(PREFIX.length));
      if (raw.length < 29) throw new Error('密文不完整');
      var salt = raw.slice(0, 16), iv = raw.slice(16, 28), ct = raw.slice(28);
      var b = bridge();
      if (b) {
        var out = b.cryptoOpen(s, pwd);
        if (!out) throw new Error('密码不正确或文件损坏');
        return out;
      }
      if (!subtle()) throw new Error('当前环境不支持解密');
      return deriveKey(pwd, salt).then(function (key) {
        return subtle().decrypt({ name: 'AES-GCM', iv: iv, tagLength: 128 }, key, ct);
      }).then(fromUtf8, function () { throw new Error('密码不正确或文件损坏'); });
    });
  };

  /* 旧版 XOR 密文（v1 生成的 .gzjx），只读兼容 */
  GZ.legacyOpen = function (b64str, pwd) {
    var text = decodeURIComponent(escape(atob(b64str)));
    var out = '', key = pwd + '#gongzhang';
    for (var i = 0; i < text.length; i++) out += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    return out;
  };
})(window);
