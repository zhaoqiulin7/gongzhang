/* 登录 / 解锁 / 关于与隐私 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  var agree = true;

  GZ.screen('login', {
    render: function (ctx) {
      var db0 = GZ.store.get(), c0 = db0.cloud;
      if (c0.loggedIn && ctx.query.switch !== '1') {
        var lh = U.top({ title: '账号与登录', back: true });
        lh += '<main class="main" style="padding-bottom:calc(24px + var(--safe-bottom))">' +
          '<section class="card"><div class="app-id"><img class="app-mark" src="assets/brand/gz-logo-icon-badge.svg" alt="工账" width="52" height="52">' +
          '<div class="grow"><div class="app-n">' + GZ.esc(c0.phone) + '</div><div class="app-v">已登录 · 云备份已开启</div></div>' +
          '<span class="badge b-ok">已登录</span></div></section>' +
          '<section class="card" style="margin-top:var(--s3)"><div class="card-bd">' +
          '<div class="pr-t">最近一次备份</div><div class="pr-s">' + GZ.esc(c0.lastBackupAt || '—') + ' · ' + GZ.esc(c0.lastSize || '—') + '</div>' +
          '<div class="pr-s" style="margin-top:6px">换手机登录同一手机号即可恢复账本；退出登录会关闭云备份，本机账本不受影响。</div></div></section>' +
          '<div class="btns" style="margin-top:var(--s4)"><button class="btn btn--ghost" type="button" data-act="switch-account">更换手机号</button>' +
          '<button class="btn btn--danger" type="button" data-act="logout">退出登录</button></div></main>';
        return { html: lh, title: '账号与登录' };
      }
      var html = U.top({ title: '登录', back: true });
      html += '<main><div class="lg-top"><img class="lg-mark" src="assets/brand/gz-logo-icon.svg" alt="工账" width="64" height="64">' +
        '<div class="lg-t">登录后自动备份</div><div class="lg-s">手机丢了、换新机时，登录就能把账本找回来。<br>不登录也能完整记账，只是没有云备份。</div></div>' +
        '<div class="lg-body"><section class="card"><div class="card-bd">' +
        '<div class="field"><label class="field-lb" for="f-tel">手机号 <span class="req">*</span></label>' +
        '<div class="field-in field-in--lg">' + U.ic('phone', 'ic--18') +
        '<input id="f-tel" type="tel" inputmode="numeric" placeholder="138 0000 0000" autocomplete="tel"></div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb" for="f-code">验证码 <span class="req">*</span></label>' +
        '<div class="code-row"><div class="field-in"><input id="f-code" type="text" inputmode="numeric" placeholder="6 位数字" autocomplete="one-time-code"></div>' +
        '<button class="code-btn" type="button" data-act="send-code">获取验证码</button></div></div></div></section>' +
        '<div class="agree"><span class="ck ' + (agree ? 'on' : '') + '" data-act="toggle-agree">' + U.ic('check', 'ic--14') + '</span>' +
        '<span>我已阅读并同意 <a href="javascript:void 0" data-act="show-privacy">用户协议</a> 与 <a href="javascript:void 0" data-act="show-privacy">隐私政策</a>；' +
        '手机号仅用于登录与找回备份，不会用于其他用途。</span></div>' +
        '<button class="btn btn--primary btn--lg btn--block" type="button" data-act="do-login" style="margin-top:var(--s4)">登录并开启备份</button>' +
        '<a class="skip" href="#/home">暂不登录，先记我的账</a></div>' +
        '<p class="foot">账本默认只存在本机，开启云备份后才会上传<br>可随时在「我的 → 云备份」关闭并删除</p></main>';
      return { html: html, title: '登录', pin: true };
    }
  });

  GZ.action('send-code', function (el) {
    var tel = document.getElementById('f-tel').value.trim();
    if (!/^1\d{10}$/.test(tel.replace(/\s/g, ''))) { U.toast('请填写正确的手机号', 'err'); return; }
    el.textContent = '已发送';
    U.toast('验证码已发送（演示：123456）');
  });
  GZ.action('toggle-agree', function (el) {
    agree = !agree;
    el.classList.toggle('on', agree);
  });
  GZ.action('do-login', function () {
    var tel = document.getElementById('f-tel').value.replace(/\s/g, '');
    var code = document.getElementById('f-code').value.trim();
    if (!/^1\d{10}$/.test(tel)) { U.toast('请填写正确的手机号', 'err'); return; }
    if (code.length !== 6) { U.toast('请填写 6 位验证码', 'err'); return; }
    if (!agree) { U.toast('请先同意用户协议与隐私政策', 'err'); return; }
    var c = GZ.store.get().cloud;
    c.enabled = true; c.loggedIn = true; c.phone = tel.slice(0, 3) + '****' + tel.slice(7);
    GZ.store.save();
    U.toast('登录成功，云备份已开启');
    GZ.go('profile', true);
  });
  GZ.action('switch-account', function () { GZ.go('login?switch=1', true); });
  GZ.action('logout', function () {
    U.confirm({ title: '退出登录？', desc: '退出后本机账本保留，云备份会关闭；换手机登录同一手机号仍可恢复。', ok: '退出登录', danger: true }).then(function (ok) {
      if (!ok) return;
      var c = GZ.store.get().cloud;
      c.loggedIn = false; c.enabled = false;
      try { sessionStorage.removeItem('gz.unlocked'); } catch (e) {}
      GZ.store.save();
      U.toast('已退出登录');
      GZ.go('profile', true);
    });
  });
  GZ.action('show-privacy', function () {
    U.sheet({
      title: '隐私政策（摘要）',
      desc: '本机存：流水、项目、对象、结算单、凭证，加密存在这台手机上。云备份上传：手机号、账本数据库、凭证照片，传输 TLS、云端加密，保留 10 份 / 90 天。不采集通讯录、位置、设备标识。',
      actions: [{ key: 'ok', label: '我知道了', cls: 'ok' }]
    });
  });

  /* ── 解锁 ─────────────────────────────── */
  var unlockPin = '';
  /* GZ-RB-020 锁屏失败锁定：3 次错误锁 30 秒，之后 3/10/30 分钟；指纹失败同计数。
     回滚：删除本段，并移除 verifyPin/onBiometric/pin-key 中的锁检查调用。 */
  var LOCK_KEY = 'gz.lock.v1';
  function lockState() { try { return JSON.parse(localStorage.getItem(LOCK_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function lockSave(o) { try { localStorage.setItem(LOCK_KEY, JSON.stringify(o)); } catch (e) {} }
  function lockLeft() { var s = lockState(); return s.until && s.until > Date.now() ? Math.ceil((s.until - Date.now()) / 1000) : 0; }
  function noteFail() {
    var s = lockState(); s.fails = (s.fails || 0) + 1;
    if (s.fails % 3 === 0) {
      var stage = Math.min(s.stage || 0, 3);
      var secs = [30, 180, 600, 1800][stage];
      s.until = Date.now() + secs * 1000;
      s.stage = Math.min(stage + 1, 3);
    }
    lockSave(s);
  }
  function noteOk() { lockSave({ fails: 0, stage: 0, until: 0 }); }
  function lockText(left) {
    return left >= 60 ? Math.ceil(left / 60) + ' 分钟' : left + ' 秒';
  }
  GZ.screen('unlock', {
    render: function (ctx) {
      var mode = ctx.query.state === 'password' ? 'password' : 'default';
      var err = ctx.query.err === '1';
      var top = '<div class="lk-top"><span>工账</span><span>账本已上锁</span></div>';
      if (mode === 'password') {
        unlockPin = '';
        var keys = '';
        [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach(function (n) {
          keys += '<button type="button" data-act="pin-key" data-arg="' + n + '">' + n + '</button>';
        });
        var html = '<div class="lock lock--pwd">' + top +
          '<img class="lk-mark lk-mark--sm" src="assets/brand/gz-logo-icon-reverse.svg" alt="工账" width="56" height="56">' +
          '<div class="lk-t">输入锁屏密码</div><div class="lk-s">4 位数字，用于打开工账</div>' +
          '<div class="pin-dots" id="pin-dots"><i></i><i></i><i></i><i></i></div>' +
          '<div class="pin-err' + (err || lockLeft() > 0 ? ' on' : '') + '" id="pin-err">' +
          (lockLeft() > 0 ? '尝试次数过多，已锁定 ' + lockText(lockLeft()) : '密码错误，请重试') + '</div>' +
          '<div class="pinpad">' + keys + '<span></span><button type="button" data-act="pin-key" data-arg="0">0</button>' +
          '<button type="button" data-act="pin-del" aria-label="删除">⌫</button></div>' +
          '<button class="alt" type="button" data-act="pin-finger">改用指纹</button></div>';
        return {
          html: html, state: err || lockLeft() > 0 ? 'error' : 'password', title: '解锁', pin: true,
          mount: function () {
            if (lockLeft() <= 0) return;
            var t = setInterval(function () {
              var l = lockLeft(), el = document.getElementById('pin-err');
              if (l <= 0) { clearInterval(t); GZ.go('unlock?state=password', true); return; }
              if (el) el.textContent = '尝试次数过多，已锁定 ' + lockText(l);
            }, 1000);
          }
        };
      }
      var html2 = '<div class="lock">' + top +
        '<img class="lk-mark" src="assets/brand/gz-logo-icon-reverse.svg" alt="工账" width="72" height="72">' +
        '<div class="lk-t">账本已上锁</div><div class="lk-s">验证身份后查看金额与流水<br>锁屏密码或指纹都可以</div>' +
        '<button class="fp" type="button" data-act="fingerprint" aria-label="用指纹解锁">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 3.5c-3.2 0-5.8 2.6-5.8 5.8v3.4c0 1.4-.3 2.7-.9 3.9"/><path d="M17.8 9.3c0-.9-.2-1.7-.6-2.4"/>' +
        '<path d="M6.9 18.4c.6-1.7.9-3.4.9-5.1V9.3a4.2 4.2 0 0 1 8.4 0v3.4c0 2.2.4 4.3 1.2 6.3"/>' +
        '<path d="M9.6 20.5c.5-1.3.8-2.7.8-4.1V9.3a1.6 1.6 0 0 1 3.2 0v7.1c0 1.4.3 2.8.6 4.1"/><path d="M12 12.4v3.1"/></svg></button>' +
        '<div class="lk-hint only-ok">轻触指纹，或使用锁屏密码</div>' +
        '<div class="err only-err" role="alert">指纹不匹配，请再试一次（还可尝试 4 次）<br>5 次失败后需输入锁屏密码</div>' +
        '<button class="alt" type="button" data-act="use-password">使用锁屏密码</button>' +
        '<p class="lockfoot">账本只存在这台手机，未登录也不会上传<br>连续 5 次失败后仍可用锁屏密码打开</p></div>';
      return { html: html2, state: 'default', title: '解锁', pin: true };
    }
  });
  GZ.action('fingerprint', function () {
    var left = lockLeft();
    if (left > 0) { U.toast('已锁定，请 ' + lockText(left) + '后再试', 'err'); return; }
    GZ.haptic(18);
    if (window.AndroidBridge && AndroidBridge.requestBiometric) {
      try { AndroidBridge.requestBiometric(); } catch (e) { U.toast('指纹不可用，请用锁屏密码', 'err'); }
      return;
    }
    setTimeout(function () {
      try { sessionStorage.setItem('gz.unlocked', '1'); } catch (e) {}
      U.toast('已解锁');
      GZ.go('home');
    }, 220);
  });
  GZ.onBiometric = function (ok) {
    if (ok) {
      try { sessionStorage.setItem('gz.unlocked', '1'); } catch (e) {}
      U.toast('已解锁');
      GZ.go('home', true);
    } else {
      noteFail();
      U.toast('未通过验证，可用锁屏密码解锁', 'err');
      GZ.reload();
    }
  };
  GZ.action('use-password', function () { GZ.go('unlock?state=password', true); });
  GZ.action('pin-finger', function () { GZ.go('unlock', true); });
  function paintPin() {
    var dots = document.querySelectorAll('#pin-dots i');
    for (var i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i < unlockPin.length);
    var err = document.getElementById('pin-err');
    if (err) err.classList.toggle('on', false);
  }
  function verifyPin() {
    var pin = GZ.store.get().settings.lockPin || '1234';
    if (unlockPin === pin) {
      noteOk();
      try { sessionStorage.setItem('gz.unlocked', '1'); } catch (e) {}
      U.toast('已解锁');
      GZ.go('home', true);
    } else {
      noteFail();
      GZ.go('unlock?state=password&err=1', true);
    }
  }
  GZ.action('pin-key', function (el) {
    var left = lockLeft();
    if (left > 0) { U.toast('已锁定，请 ' + lockText(left) + '后再试', 'err'); return; }
    if (unlockPin.length >= 4) return;
    unlockPin += el.getAttribute('data-arg');
    paintPin();
    if (unlockPin.length === 4) setTimeout(verifyPin, 100);
  });
  GZ.action('pin-del', function () {
    unlockPin = unlockPin.slice(0, -1);
    paintPin();
  });

  /* ── 关于与隐私 ───────────────────────────── */
  GZ.screen('about', {
    render: function () {
      var html = U.top({ title: '关于与隐私', back: true });
      html += '<main class="main" style="padding-bottom:calc(24px + var(--safe-bottom))">';
      html += '<section class="card"><div class="app-id"><img class="app-mark" src="assets/brand/gz-logo-icon-badge.svg" alt="工账" width="52" height="52">' +
        '<div class="grow"><div class="app-n">工账 GONGZHANG</div><div class="app-v">v1.18.11 · 工程账本 · 数据默认存本机</div></div></div></section>';
      html += '<section class="card" style="margin-top:var(--s3)">' +
        prow('隐私政策', '本机存什么、云备份上传什么、怎么删', 'about-privacy') +
        prow('用户协议', '账本数据的归属与责任', 'about-terms') +
        prow('权限说明', '相机、通知、生物识别，以及为什么不需要存储权限', 'about-perm') +
        prow('开源许可', 'Android WebView · 原生 JavaScript · 无第三方追踪', 'about-license') +
        '</section>';
      html += '<section class="card" style="margin-top:var(--s3)">' +
        '<a class="prow" href="#/export"><div class="grow"><div class="pr-t">导出我的数据</div><div class="pr-s">Excel 账表 + 完整备份，随时带走</div></div>' + U.ic('chr-s', 'ic--16') + '</a>' +
        '<button class="prow" type="button" data-act="clear-all" style="width:100%;text-align:left;background:none"><div class="grow"><div class="pr-t">清空全部数据</div>' +
        '<div class="pr-s">删除本机账本，不可恢复</div></div>' + U.ic('chr-s', 'ic--16') + '</button>' +
        '<button class="prow" type="button" data-act="delete-account" style="width:100%;text-align:left;background:none"><div class="grow"><div class="pr-t">注销账号并删除云端数据</div>' +
        '<div class="pr-s">7 天内完成云端物理删除，不影响本机账本</div></div>' + U.ic('chr-s', 'ic--16') + '</button></section>';
      html += '<section class="card" style="margin-top:var(--s3)"><div class="pv"><h3>本机存什么</h3>' +
        '<p>流水、项目、往来对象、结算单、凭证照片，加密存在这台手机上。不登录、不联网也能完整使用。</p>' +
        '<h3>云备份上传什么</h3><p>开启后上传：手机号、账本数据库、凭证照片。传输用 TLS，云端加密存储，保留最近 10 份 / 90 天。不采集通讯录、位置、设备标识。</p>' +
        '<h3>怎么删除</h3><p>本机数据：App 内「清空全部数据」或卸载。云端数据：注销账号，7 天内物理删除并给出回执。</p></div></section>';
      html += '<p class="ver">工账 GONGZHANG · 现场工程账本<br>客服：support@gongzhang.app</p>';
      html += '</main>';
      return { html: html, title: '关于与隐私' };
    }
  });

  function prow(title, sub, act) {
    return '<button class="prow" type="button" data-act="about-info" data-arg="' + act + '" style="width:100%;text-align:left;background:none">' +
      '<div class="grow"><div class="pr-t">' + title + '</div><div class="pr-s">' + sub + '</div></div>' + U.ic('chr-s', 'ic--16') + '</button>';
  }

  var INFO = {
    'about-privacy': ['隐私政策', '本机存：流水、项目、对象、结算单、凭证。云备份上传：手机号、账本数据库、凭证照片。不采集通讯录、位置、设备标识。'],
    'about-terms': ['用户协议', '账本数据归用户所有；本应用只提供本地记账与可选云备份，不对经营决策负责。删除前请导出备份。'],
    'about-perm': ['权限说明', '相机：拍凭证；通知：到期提醒；生物识别：解锁。账本存应用私有目录，不需要存储权限。'],
    'about-license': ['开源许可', '本应用为混合实现：原生 JavaScript（无第三方运行时）、Android WebView。字体使用系统字体。']
  };
  GZ.action('about-info', function (el) {
    var k = el.getAttribute('data-arg'), info = INFO[k];
    if (!info) return;
    U.sheet({ title: info[0], desc: info[1], actions: [{ key: 'ok', label: '我知道了', cls: 'ok' }] });
  });
  GZ.action('clear-all', function () {
    U.prompt({ title: '清空全部数据', desc: '删除本机账本，不可恢复。输入「清空」确认。', placeholder: '清空' }).then(function (v) {
      if (v == null) return;
      if (String(v).trim() !== '清空') { U.toast('输入不匹配，未清空', 'err'); return; }
      GZ.store.clearAll();
      GZ.ui.toast('本机账本已清空');
      GZ.go('home');
    });
  });
  GZ.action('delete-account', function () {
    U.confirm({ title: '注销账号并删除云端数据？', desc: '云端备份将被删除；本机账本保留。', ok: '注销', danger: true }).then(function (ok) {
      if (!ok) return;
      var c = GZ.store.get().cloud;
      c.enabled = false; c.loggedIn = false; c.backups = []; c.used = '0 MB';
      GZ.store.save();
      U.toast('账号已注销，云端数据已删除');
      GZ.reload();
    });
  });
})(window);
