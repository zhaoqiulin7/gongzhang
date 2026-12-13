/* 工账 GONGZHANG · 通用工具（金额 / 日期 / 格式化 / DOM 小工具）
   金额统一用「分」的整数，格式化只在这里做一次。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};

  /* 版本号单一来源（前端侧）：必须与 android-shell/AndroidManifest.xml 的 versionName 一致，
     由 05-测试与工具/测试/smoke-ui.js 校验，禁止在页面里另写死版本。 */
  GZ.VERSION = '1.24.1';
  /* 回收站保留天数：文案与清理逻辑共用，避免两处写法漂移 */
  GZ.TRASH_DAYS = 30;

  /* ---------- DOM ---------- */
  GZ.$ = function (s, r) { return (r || document).querySelector(s); };
  GZ.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  GZ.esc = function (s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  GZ.attr = function (s) { return GZ.esc(s); };

  /* ---------- 金额（分） ---------- */
  GZ.money = function (cents) {
    var neg = cents < 0;
    var n = Math.abs(Math.round(cents));
    var yuan = Math.floor(n / 100);
    var rest = n % 100;
    var s = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + (rest < 10 ? '0' + rest : String(rest));
    return (neg ? '-' : '') + s;
  };
  GZ.moneyPlain = function (cents) { return GZ.money(cents); };
  /* 整数金额去掉 .00（合同额、节点金额等展示用） */
  GZ.money0 = function (cents) { return cents % 100 === 0 ? GZ.money(cents).replace('.00', '') : GZ.money(cents); };
  GZ.yuan = function (cents) { return '¥' + GZ.money(cents); };
  /* 带正负号的行内金额（不带 ¥） */
  GZ.signed = function (cents, type) {
    if (type === 'INCOME') return '+' + GZ.money(cents);
    if (type === 'EXPENSE') return '-' + GZ.money(cents);
    return GZ.money(cents);
  };
  /* 解析用户输入（元）→ 分，四舍五入 HALF_UP */
  GZ.parseYuan = function (s) {
    s = String(s == null ? '' : s).replace(/[^\d.]/g, '');
    if (!s) return 0;
    var parts = s.split('.');
    var intPart = parts[0] || '0';
    var dec = parts[1] || '';
    dec = (dec + '00').slice(0, 2);
    return parseInt(intPart, 10) * 100 + parseInt(dec, 10);
  };
  GZ.centsToInput = function (cents) {
    var n = Math.round(cents);
    return String(Math.floor(n / 100)) + (n % 100 ? '.' + (n % 100 < 10 ? '0' : '') + (n % 100) : '');
  };
  /* 千分位实时输入串（键盘输入用）：1234.5 → 1,234.5 */
  GZ.groupInput = function (raw) {
    if (!raw) return '';
    var s = String(raw);
    var neg = s.charAt(0) === '-';
    if (neg) s = s.slice(1);
    var p = s.split('.');
    var i = (p[0] || '').replace(/^0+(?=\d)/, '');
    i = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var out = i;
    if (p.length > 1) out += '.' + p[1];
    return (neg ? '-' : '') + out;
  };
  /* 中文大写金额（合同额 / 结算单） */
  GZ.capital = function (cents) {
    var digits = '零壹贰叁肆伍陆柒捌玖';
    var units = ['', '拾', '佰', '仟'];
    var big = ['', '万', '亿', '兆'];
    var n = Math.round(Math.abs(cents) || 0);
    var yuan = Math.floor(n / 100), jiao = Math.floor(n / 10) % 10, fen = n % 10;
    var str = '';
    if (yuan === 0) str = '零';
    var groups = [];
    while (yuan > 0) { groups.push(yuan % 10000); yuan = Math.floor(yuan / 10000); }
    for (var g = groups.length - 1; g >= 0; g--) {
      var gv = groups[g], gs = '', zero = false;
      for (var i = 3; i >= 0; i--) {
        var d = Math.floor(gv / Math.pow(10, i)) % 10;
        if (d === 0) { zero = gs !== ''; }
        else {
          if (zero) { gs += '零'; zero = false; }
          gs += digits[d] + units[i];
        }
      }
      if (gs) str += gs + big[g];
      else if (str && g > 0) str += '';
    }
    str = str.replace(/零+$/, '');
    str += '元';
    if (jiao === 0 && fen === 0) str += '整';
    else {
      if (jiao) str += digits[jiao] + '角';
      if (fen) str += digits[fen] + '分';
    }
    return str;
  };

  /* ---------- 日期 ---------- */
  var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  GZ.week = function (iso) { return WEEK[GZ.parseISO(iso).getDay()]; };
  GZ.parseISO = function (iso) {
    var p = String(iso).split('-');
    return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  };
  GZ.iso = function (d) {
    var m = d.getMonth() + 1, dd = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (dd < 10 ? '0' + dd : dd);
  };
  GZ.addDays = function (iso, n) {
    var d = GZ.parseISO(iso); d.setDate(d.getDate() + n); return GZ.iso(d);
  };
  GZ.diffDays = function (a, b) {
    return Math.round((GZ.parseISO(a) - GZ.parseISO(b)) / 86400000);
  };
  GZ.isRealDate = function (s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
    return GZ.iso(GZ.parseISO(s)) === String(s);
  };
  GZ.md = function (iso) { var p = String(iso).split('-'); return p[1] + '-' + p[2]; };
  GZ.monthOf = function (iso) { return String(iso).slice(0, 7); };
  GZ.monthLabel = function (ym) {
    var p = String(ym).split('-'); return parseInt(p[0], 10) + '年' + parseInt(p[1], 10) + '月';
  };
  GZ.monthLabelShort = function (ym) { return parseInt(String(ym).split('-')[1], 10) + '月'; };
  GZ.prevMonth = function (ym) {
    var p = String(ym).split('-'); var y = parseInt(p[0], 10), m = parseInt(p[1], 10) - 1;
    if (m === 0) { m = 12; y--; } return y + '-' + (m < 10 ? '0' + m : m);
  };
  GZ.nextMonth = function (ym) {
    var p = String(ym).split('-'); var y = parseInt(p[0], 10), m = parseInt(p[1], 10) + 1;
    if (m === 13) { m = 1; y++; } return y + '-' + (m < 10 ? '0' + m : m);
  };
  GZ.nowISO = function () {
    var d = new Date();
    return GZ.iso(d);
  };
  GZ.nowText = function (d) {
    d = d || new Date();
    var p = function (n) { return n < 10 ? '0' + n : String(n); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  };

  /* ---------- 杂项 ---------- */
  GZ.uid = function (prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  };
  GZ.clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  GZ.sum = function (arr, f) { return arr.reduce(function (a, b) { return a + f(b); }, 0); };
  GZ.groupBy = function (arr, f) {
    var m = {};
    arr.forEach(function (x) { var k = f(x); (m[k] = m[k] || []).push(x); });
    return m;
  };
  GZ.clamp = function (n, a, b) { return Math.max(a, Math.min(b, n)); };
  GZ.debounce = function (fn, ms) {
    var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); };
  };
  GZ.haptic = function (ms) {
    try { if (GZ.store && GZ.store.get().settings.haptic && navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {}
  };
  GZ.ready = function (fn) {
    if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn);
  };

  /* ---------- GZ-RB-021 合同编号（纯函数：seed / store 迁移 / domain 共用同一生成口径） ---------- */
  /* 生成规则与工程代码一致：GZ-<年份>-<两位序号>；
     序号在同一年份内递增，并跳过已被工程代码或合同编号占用的号（含项目自身），
     保证默认号既不与别的项目撞车，也不会等于自己的工程代码。 */
  GZ.genContractNo = function (projects, year) {
    var y = String(year || GZ.parseISO(GZ.store && GZ.store.today ? GZ.store.today() : GZ.iso(new Date())).getFullYear());
    var used = {};
    (projects || []).forEach(function (p) {
      if (!p || p.deleted_at) return;
      [p.contract_no, p.code].forEach(function (v) {
        if (v && String(v).indexOf('GZ-' + y) === 0) used[String(v).slice(-2)] = 1;
      });
    });
    var n = 1;
    while (used[String(n).padStart(2, '0')]) n++;
    return 'GZ-' + y + '-' + String(n).padStart(2, '0');
  };

  /* ---------- 结算标准匹配（纯函数，store 迁移与 domain 共用同一口径） ---------- */
  /* 名称归一化：全角转半角 → 去所有空白 → 统一小写。
     目的：「60*120 地砖铺贴」与「60*120地砖铺贴」视为同一个施工项目。 */
  GZ.normName = function (s) {
    if (s == null) return '';
    var t = String(s);
    /* 全角 ASCII（U+FF01–U+FF5E）转半角 */
    t = t.replace(/[\uFF01-\uFF5E]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    t = t.replace(/\u3000/g, ' ');
    return t.replace(/\s+/g, '').toLowerCase();
  };
  /* 单位归一化：平方米写法等价 */
  GZ.normUnit = function (u) {
    var t = GZ.normName(u);
    if (t === 'm2' || t === 'm^2' || t === '平方米') return '㎡';
    if (t === '米') return 'm';
    return t;
  };
  /* 在单价条目里按「区域 + 名称 + 单位」找唯一匹配（口径对齐原生 Pricing.resolve）：
     1) 区域 + 名称 + 单位 → 2) 区域 + 名称 → 3) 名称 + 单位 → 4) 名称。
     停用（active=0）与已删除条目不参与匹配。 */
  GZ.findPriceItem = function (items, name, zone, unit) {
    var target = GZ.normName(name);
    if (!target || !items || !items.length) return null;
    var zn = zone ? GZ.normName(zone) : '';
    var un = unit ? GZ.normUnit(unit) : '';
    var pool = items.filter(function (it) {
      return it && !it.deleted_at && it.active !== 0 && GZ.normName(it.name) === target;
    });
    if (!pool.length) return null;
    var byZone = zn ? pool.filter(function (it) { return GZ.normName(it.zone_hint) === zn; }) : [];
    var byUnit = un ? pool.filter(function (it) { return GZ.normUnit(it.unit) === un; }) : [];
    return byZone.filter(function (it) { return GZ.normUnit(it.unit) === un; })[0]
      || byZone[0]
      || byUnit[0]
      || pool[0]
      || null;
  };

  /* 读取凭证照片：压缩到最长边 1400px 的 JPEG dataURL（可持久化，不用 blob URL） */
  /* 凭证照片：压缩后落盘（原生），只把缩略图留在页面/备份里便于展示 */
  GZ.savePhoto = function (file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || '')) { reject(new Error('请选择图片文件')); return; }
      if (file.size > 12 * 1024 * 1024) { reject(new Error('图片太大，请选择 12MB 以内的照片')); return; }
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('照片读取失败')); };
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            function draw(max, q) {
              var scale = Math.min(1, max / Math.max(img.width, img.height));
              var c = document.createElement('canvas');
              c.width = Math.max(1, Math.round(img.width * scale));
              c.height = Math.max(1, Math.round(img.height * scale));
              c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
              return c.toDataURL('image/jpeg', q);
            }
            var full = draw(1600, 0.82), thumb = draw(360, 0.7);
            var b = root.AndroidBridge;
            if (b && typeof b.saveAttachment === 'function') {
              var ref = b.saveAttachment(full.split(',')[1] || '', 'jpg');
              if (!ref) { reject(new Error('照片保存失败，请重试')); return; }
              resolve({ ref: ref, thumb: thumb });
            } else {
              resolve({ ref: full, thumb: thumb });
            }
          } catch (e) { reject(new Error('照片处理失败')); }
        };
        img.onerror = function () { reject(new Error('照片读取失败')); };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  };

  /* 列表/详情用的可同步渲染地址：缩略图优先，旧数据（data:/assets/）直接用 */
  GZ.attThumb = function (t) {
    if (!t) return '';
    var a = typeof t === 'string' ? t : (t.attachment || '');
    if (typeof t !== 'string' && t.attachment_thumb) return t.attachment_thumb;
    if (/^(data:|assets\/|https?:)/.test(a)) return a;
    return '';
  };

  /* GZ-RB-018 凭证多图：统一读取数组，兼容旧的单值 attachment/attachment_thumb。
     回滚：删除本函数，并让调用方改回 attachment/attachment_thumb。 */
  GZ.attList = function (t) {
    if (!t) return [];
    var arr = Array.isArray(t.attachments) ? t.attachments : [];
    if (arr.length) {
      return arr.map(function (a) { return typeof a === 'string' ? { ref: a, thumb: '' } : { ref: a.ref || '', thumb: a.thumb || '' }; })
        .filter(function (a) { return !!a.ref; });
    }
    return t.attachment ? [{ ref: t.attachment, thumb: t.attachment_thumb || '' }] : [];
  };

  /* 全屏查看：file: 引用按需从本机读取，其余直接返回 */
  GZ.attSrc = function (att) {
    return new Promise(function (resolve, reject) {
      if (!att) { reject(new Error('没有凭证')); return; }
      if (/^(data:|assets\/|https?:)/.test(att)) { resolve(att); return; }
      var b = root.AndroidBridge;
      if (b && typeof b.readAttachment === 'function') {
        var b64 = b.readAttachment(att);
        if (b64) { resolve('data:image/jpeg;base64,' + b64); return; }
      }
      reject(new Error('凭证文件缺失'));
    });
  };

  GZ.readPhoto = function (file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || '')) { reject(new Error('请选择图片文件')); return; }
      if (file.size > 12 * 1024 * 1024) { reject(new Error('图片太大，请选择 12MB 以内的照片')); return; }
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('照片读取失败')); };
      fr.onload = function () {
        var src = fr.result, img = new Image();
        img.onload = function () {
          try {
            var max = 1400;
            var scale = Math.min(1, max / Math.max(img.width, img.height));
            var c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(img.width * scale));
            c.height = Math.max(1, Math.round(img.height * scale));
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            resolve(c.toDataURL('image/jpeg', 0.82));
          } catch (e) { resolve(src); }
        };
        img.onerror = function () { resolve(src); };
        img.src = src;
      };
      fr.readAsDataURL(file);
    });
  };

  /* ── 文件出口 ──────────────────────────────────
     WebView 里 window.open / a[download] 都不可靠：优先走原生桥，
     saveFile 落系统「下载」目录，shareFile 打开系统分享（微信 / QQ / 邮件）。
     浏览器调试环境再退回 a[download]。 */
  GZ.file = {
    toBase64: function (blob) {
      return blob.arrayBuffer().then(function (buf) {
        var bytes = new Uint8Array(buf), bin = '', step = 0x8000;
        for (var i = 0; i < bytes.length; i += step) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
        }
        return btoa(bin);
      });
    },
    save: function (name, blob, type) {
      if (window.AndroidBridge && window.AndroidBridge.saveFile && blob.arrayBuffer) {
        GZ.file.toBase64(blob).then(function (b64) {
          window.AndroidBridge.saveFile(name, b64, type || blob.type || 'application/octet-stream');
          GZ.ui.toast('已保存到下载目录：' + name);
        });
        return;
      }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
      GZ.ui.toast('已导出：' + name);
    },
    share: function (name, blob, type) {
      if (window.AndroidBridge && window.AndroidBridge.shareFile && blob.arrayBuffer) {
        GZ.file.toBase64(blob).then(function (b64) {
          var ok = false;
          try { ok = window.AndroidBridge.shareFile(name, b64, type || blob.type || 'application/octet-stream'); } catch (e) {}
          if (ok) GZ.ui.toast('已打开分享：' + name);
          else GZ.file.save(name, blob, type);
        });
        return;
      }
      GZ.file.save(name, blob, type);
    }
  };
})(window);

