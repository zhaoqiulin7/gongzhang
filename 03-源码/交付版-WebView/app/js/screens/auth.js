/* 登录 / 解锁 / 关于与隐私 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  var agree = true;

  /* 云备份未开通时的统一提示页（登录/云备份路由共用文案风格） */
  function cloudLoginNotice() {
    var html = U.top({ title: '云备份', back: true }).replace('</h1>', '</h1><span class="badge b-warn b-lg">未开通</span>');
    html += '<main class="main"><div class="lg-top"><img class="lg-mark" src="assets/brand/gz-logo-icon.svg" alt="工账" width="64" height="64">' +
      '<div class="lg-t">云备份尚未开通</div><div class="lg-s">当前版本不连接业务服务器，账本只保存在本机。<br>换机请用「导出备份 → 导入备份」，加密备份可跨设备恢复。</div></div>' +
      '<div class="lg-body"><a class="btn btn--primary btn--lg btn--block" href="#/export">去本地备份</a>' +
      '<a class="skip" href="#/home">回到首页</a></div></main>';
    return html;
  }

  GZ.screen('login', {
    render: function (ctx) {
      /* GZ-RB-048：云备份后端未实现，登录入口统一显示「未开通」，不再写入假登录态。
         接后端后删除本行并恢复下方旧界面。 */
      return { html: cloudLoginNotice(), title: '云备份', pin: true };
      /* eslint-disable no-unreachable */
      /* ↓ 以下为接后端后可恢复的旧登录/账号界面，当前不可达，勿单独启用 */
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
    U.toast('云备份尚未开通，换机请用「导出备份 → 导入备份」', 'err');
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
      desc: '本机存：流水、项目、对象、结算单、凭证，加密存在这台手机上。当前版本不连接业务服务器、不上传数据；换机用导出/导入备份。不采集通讯录、位置、设备标识。',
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

  /* ── GZ-RB-027 锁屏凭据 ───────────────────────────────
     两种凭据：
       SYSTEM 系统锁屏凭据（指纹/面容/图案/PIN/密码）——默认通道，由原生层发起验证，
               工账只收布尔结果，永不接触系统密码明文。
       APP    账本专属密码——PBKDF2 哈希存储，仅作系统验证不可用时的兜底。
     优先级：系统凭据优先、专属密码兜底（mode 三态 SYSTEM/APP/BOTH）。
     失败计数与 GZ-RB-020 的冷却窗口全局共享，切换通道不重置（防换通道组合爆破）。
     回滚：删除本段，恢复旧的「指纹 + 4 位明文 PIN」两态实现。 */
  var UNLOCK_KEY = 'gz.unlocked';
  var UNLOCK_AT = 'gz.unlockedAt';
  var RELOCK_MS = 60000;   /* 后台回前台超过 60 秒需重新验证 */
  function la() { return GZ.store.lockAuth(); }
  function deviceSecure() {
    try {
      if (window.AndroidBridge && AndroidBridge.deviceSecure) return !!AndroidBridge.deviceSecure();
    } catch (e) {}
    return false;
  }
  function markUnlocked() {
    try {
      sessionStorage.setItem(UNLOCK_KEY, '1');
      sessionStorage.setItem(UNLOCK_AT, String(Date.now()));
    } catch (e) {}
  }
  /* GZ-RB-035：解锁态只看标记；超时重锁由前后台切换判定（router.js#onAppResume），
     不再用「距解锁时刻」计时，避免用户正常使用时被踢回锁屏。 */
  function isUnlocked() {
    try { return sessionStorage.getItem(UNLOCK_KEY) === '1'; } catch (e) { return false; }
  }
  /* 离开应用超过窗口 → 需要重新验证（供需要主动判定的场景） */
  function lockExpired() {
    try {
      if (sessionStorage.getItem(UNLOCK_KEY) !== '1') return false;
      var hid = parseInt(sessionStorage.getItem('gz.hiddenAt') || '0', 10);
      return !!hid && (Date.now() - hid) >= RELOCK_MS;
    } catch (e) { return false; }
  }
  /* 系统凭据验证（原生桥发起，结果由原生回调 GZ.onDeviceCredential） */
  function requestSystem() {
    try {
      if (window.AndroidBridge && AndroidBridge.requestDeviceCredential) {
        AndroidBridge.requestDeviceCredential();
        return true;
      }
    } catch (e) {}
    return false;
  }
  /* 是否可降级到专属密码：已设专属密码，且模式不是「仅系统」 */
  function canFallback() {
    var a = la();
    return (a.mode === 'BOTH' || a.mode === 'APP') && !!a.appEnabled;
  }

  /* ── GZ-RB-027 找回渠道 ───────────────────────────────
     F1 忘工账密码 → 系统凭据核验通过后重设专属密码
     F2 忘系统凭据 → 工账密码核验通过后切回系统验证
     F3 两者都忘   → 账号（手机号）+ 验证码核验后重置锁屏配置（只重置访问控制，不删数据）
     安全约束：全部共用 GZ-RB-020 的失败计数与冷却；F3 另有独立的验证码计数与频率限制。
     回滚：删除本段与 unlock 屏的 state=forget 分支。 */
  var FIND_KEY = 'gz.find.v1';
  function findState() { try { return JSON.parse(localStorage.getItem(FIND_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function findSave(o) { try { localStorage.setItem(FIND_KEY, JSON.stringify(o)); } catch (e) {} }
  /* 验证码独立计数：最多 5 次；超限锁定该手机号 30 分钟 */
  function findFails() { return findState().codeFails || 0; }
  function noteCodeFail() {
    var s = findState();
    s.codeFails = (s.codeFails || 0) + 1;
    if (s.codeFails >= 5) { s.codeUntil = Date.now() + 30 * 60 * 1000; s.codeFails = 0; }
    findSave(s);
  }
  function codeLocked() {
    var s = findState();
    return !!(s.codeUntil && s.codeUntil > Date.now());
  }
  /* 账号找回频率限制：24 小时内最多 3 次 */
  function accountFindBlocked() {
    var s = findState();
    if (s.accUntil && s.accUntil > Date.now()) return true;
    var day = Math.floor(Date.now() / 86400000);
    if (s.accDay === day && (s.accCount || 0) >= 3) return true;
    return false;
  }
  function noteAccountFind() {
    var s = findState();
    var day = Math.floor(Date.now() / 86400000);
    if (s.accDay !== day) { s.accDay = day; s.accCount = 0; }
    s.accCount = (s.accCount || 0) + 1;
    if (s.accCount >= 3) s.accUntil = Date.now() + 24 * 3600 * 1000;
    findSave(s);
  }
  function auditLock(event, method) {
    try {
      var db = GZ.store.get();
      db.audit = db.audit || [];
      db.audit.unshift({
        id: GZ.uid('au'), event: event, method: method || '',
        at: GZ.nowISO(), note: '账本锁屏'
      });
      db.audit = db.audit.slice(0, 100);
      GZ.store.save();
    } catch (e) {}
  }
  function cloudLoggedIn() {
    try { var c = GZ.store.get().cloud || {}; return !!c.loggedIn; } catch (e) { return false; }
  }
  /* 短信服务未接入前，F3 不开放（避免留一个只靠演示验证码的后门） */
  var SMS_READY = false;
  /* F1 上下文标记：系统验证成功后改为「重设账本密码」而不是直接解锁 */
  var f1Pending = false;

  /* 找回页 */
  GZ.screen('forget', {
    render: function (ctx) {
      var a = la();
      var top = '<div class="lk-top"><span>工账</span><span>找回密码</span></div>';
      var rows = '';
      /* F1：系统凭据可用时可重设专属密码 */
      if (deviceSecure()) {
        rows += '<button class="fg-card" type="button" data-act="f1-system">' +
          '<div class="fg-t">用系统锁屏重设账本密码</div>' +
          '<div class="fg-s">验证手机的指纹、面容或锁屏密码后，重新设置一个账本密码</div></button>';
      }
      /* F2：已设专属密码且不是「仅工账密码」模式时可用 */
      if (a.appEnabled && a.mode !== 'APP') {
        rows += '<button class="fg-card" type="button" data-act="f2-app">' +
          '<div class="fg-t">用工账密码切回系统锁屏</div>' +
          '<div class="fg-s">输入你设过的账本密码，通过后改为使用系统锁屏解锁</div></button>';
      }
      /* F3：账号找回 */
      if (cloudLoggedIn() && SMS_READY) {
        rows += '<button class="fg-card" type="button" data-act="f3-account">' +
          '<div class="fg-t">用账号找回</div>' +
          '<div class="fg-s">用已登录的手机号验证后重置锁屏设置，账本数据不会删除</div></button>';
      } else if (cloudLoggedIn()) {
        rows += '<div class="fg-note">账号找回即将开放；当前请用系统锁屏或账本密码找回。</div>';
      }
      var html = '<div class="lock lock--forget">' + top +
        '<img class="lk-mark lk-mark--sm" src="assets/brand/gz-logo-icon-reverse.svg" alt="工账" width="56" height="56">' +
        '<div class="lk-t">找回密码</div>' +
        '<div class="lk-s">选一种方式验证身份<br>忘记密码不会删除账本数据</div>' +
        '<div class="fg-list">' + rows + '</div>' +
        '<button class="alt" type="button" data-act="back-unlock">返回解锁</button></div>';
      return { html: html, state: 'default', title: '找回密码', pin: true };
    }
  });

  GZ.action('back-unlock', function () { GZ.go('unlock', true); });

  /* F1：用系统凭据核验后重设专属密码 */
  GZ.action('f1-system', function () {
    if (lockLeft() > 0) { U.toast('已锁定，请 ' + lockText(lockLeft()) + '后再试', 'err'); return; }
    if (!deviceSecure()) { U.toast('本机未开启系统锁屏，无法用系统验证找回', 'err'); return; }
    U.toast('请验证系统锁屏');
    f1Pending = true;
    requestSystem();
  });
  /* F1：系统凭据核验成功后进入「重设账本密码」 */
  GZ.action('f1-start', function () { f1Pending = true; requestSystem(); });

  /* 重设专属密码：需两次输入一致 */
  function setNewPin() {
    U.prompt({ title: '设置新的账本密码', desc: '4–8 位数字，用于打开工账', placeholder: '4–8 位数字' }).then(function (v) {
      if (v == null) return;
      var pwd = String(v).trim();
      if (!/^[0-9]{4,8}$/.test(pwd)) { U.toast('请输入 4–8 位数字', 'err'); return; }
      U.prompt({ title: '再输一次', desc: '两次输入一致才会保存' }).then(function (v2) {
        if (v2 == null) return;
        if (String(v2).trim() !== pwd) { U.toast('两次输入不一致，已取消', 'err'); return; }
        GZ.store.setAppPin(pwd).then(function () {
          noteOk();
          auditLock('lock_set', 'app_pin');
          U.toast('账本密码已设置（' + pwd.length + ' 位）');
          GZ.go('unlock', true);
        });
      });
    });
  }

  /* F2：用工账密码核验后切回系统验证 */
  GZ.action('f2-app', function () {
    if (lockLeft() > 0) { U.toast('已锁定，请 ' + lockText(lockLeft()) + '后再试', 'err'); return; }
    U.prompt({ title: '输入账本密码', desc: '输入你设过的账本密码，通过后改为使用系统锁屏', placeholder: '账本密码' }).then(function (v) {
      if (v == null) return;
      GZ.store.verifyAppPin(v).then(function (ok) {
        if (!ok) { noteFail(); U.toast('密码错误，请重试', 'err'); return; }
        noteOk();
        auditLock('lock_reset', 'app_pin');
        if (deviceSecure()) {
          GZ.store.setLockMode('SYSTEM');
          U.toast('已改回系统锁屏解锁');
        } else {
          U.toast('本机未开启系统锁屏，仍用工账密码');
        }
        GZ.go('unlock', true);
      });
    });
  });

  /* F3：账号 + 验证码重置锁屏配置（短信服务未接入时不开放） */
  GZ.action('f3-account', function () {
    if (!SMS_READY) { U.toast('账号找回即将开放', 'err'); return; }
    if (accountFindBlocked()) { U.toast('找回次数过多，请明天再试', 'err'); return; }
    if (codeLocked()) { U.toast('验证码错误次数过多，请 30 分钟后再试', 'err'); return; }
    var c = GZ.store.get().cloud || {};
    U.prompt({ title: '输入账号手机号', desc: '输入已登录的手机号，并补上后 4 位以确认是你本人', placeholder: c.phone || '手机号' }).then(function (v) {
      if (v == null) return;
      var tel = String(v).replace(/\s/g, '');
      if (tel.slice(-4) !== String(c.phone || '').slice(-4)) {
        noteCodeFail();
        U.toast('手机号与账号不匹配', 'err');
        return;
      }
      U.prompt({ title: '输入验证码', desc: '6 位短信验证码', placeholder: '6 位数字' }).then(function (code) {
        if (code == null) return;
        if (String(code).trim() !== '123456') {
          noteCodeFail();
          U.toast('验证码错误', 'err');
          return;
        }
        /* 核验通过：只重置访问控制，不触碰账本数据 */
        noteAccountFind();
        noteOk();
        GZ.store.clearAppPin();
        auditLock('lock_reset', 'account');
        U.toast('已重置锁屏设置，账本数据已保留');
        GZ.go('unlock', true);
      });
    });
  });

  GZ.screen('unlock', {
    render: function (ctx) {
      var a = la();
      var qstate = ctx.query.state;
      var top = '<div class="lk-top"><span>工账</span><span>账本已上锁</span></div>';

      /* 找回页（state=forget）单独渲染 */
      if (qstate === 'forget') {
        return GZ.screens.forget.render(ctx);
      }

      /* 专属密码页：mode=APP 必进；mode=BOTH 时由用户切换或系统验证不可用/失败后进入 */
      var showPin = qstate === 'password'
        || a.mode === 'APP'
        || (qstate === 'system' && !deviceSecure());
      if (showPin) {
        unlockPin = '';
        var err = ctx.query.err === '1';
        var left = lockLeft();
        /* GZ-RB-027：位数点按已设密码长度显示（长度未知时用上限 8）。
           自动提交阈值 = 已设长度；长度未知时不做自动提交，改由「确定」键显式提交。 */
        var wantLen = GZ.store.appPinLength ? GZ.store.appPinLength() : null;
        var maxLen = wantLen || 8;
        var keys = '';
        [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach(function (n) {
          keys += '<button type="button" data-act="pin-key" data-arg="' + n + '">' + n + '</button>';
        });
        var dots = '';
        for (var di = 0; di < maxLen; di++) dots += '<i></i>';
        var html = '<div class="lock lock--pwd">' + top +
          '<img class="lk-mark lk-mark--sm" src="assets/brand/gz-logo-icon-reverse.svg" alt="工账" width="56" height="56">' +
          '<div class="lk-t">输入账本密码</div><div class="lk-s">' +
          (a.mode === 'APP' ? '仅工账密码可用，用于打开工账' : '用于打开工账，与系统锁屏任选其一') +
          (wantLen ? '（' + wantLen + ' 位）' : '') + '</div>' +
          '<div class="pin-dots" id="pin-dots">' + dots + '</div>' +
          '<div class="pin-err' + (err || left > 0 ? ' on' : '') + '" id="pin-err">' +
          (left > 0 ? '尝试次数过多，已锁定 ' + lockText(left) : '密码错误，请重试') + '</div>' +
          '<div class="pinpad">' + keys +
          '<button type="button" data-act="pin-ok" class="pinpad--ok">确定</button>' +
          '<button type="button" data-act="pin-key" data-arg="0">0</button>' +
          '<button type="button" data-act="pin-del" aria-label="删除">⌫</button></div>' +
          (a.mode === 'BOTH' && deviceSecure()
            ? '<button class="alt" type="button" data-act="pin-system">改用系统锁屏</button>'
            : (a.mode === 'BOTH' && !deviceSecure()
              ? '<div class="lk-hint">本机未开启系统锁屏，只能用工账密码</div>' : '')) +
          '<button class="alt" type="button" data-act="forget-pin">忘记密码？</button></div>';
        return {
          html: html, state: err || left > 0 ? 'error' : 'password', title: '解锁', pin: true,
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

      /* 系统凭据页（默认） */
      var sec = deviceSecure();
      var html2 = '<div class="lock">' + top +
        '<img class="lk-mark" src="assets/brand/gz-logo-icon-reverse.svg" alt="工账" width="72" height="72">' +
        '<div class="lk-t">账本已上锁</div>' +
        '<div class="lk-s">' + (sec
          ? '验证手机系统锁屏后查看金额与流水<br>指纹、面容、图案、密码都可以'
          : '本机未开启系统锁屏<br>请在系统设置里开启后回来，或改用工账密码') + '</div>' +
        (sec
          ? '<button class="fp" type="button" data-act="system-verify" aria-label="用系统锁屏解锁">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M12 3.5c-3.2 0-5.8 2.6-5.8 5.8v3.4c0 1.4-.3 2.7-.9 3.9"/><path d="M17.8 9.3c0-.9-.2-1.7-.6-2.4"/>' +
            '<path d="M6.9 18.4c.6-1.7.9-3.4.9-5.1V9.3a4.2 4.2 0 0 1 8.4 0v3.4c0 2.2.4 4.3 1.2 6.3"/>' +
            '<path d="M9.6 20.5c.5-1.3.8-2.7.8-4.1V9.3a1.6 1.6 0 0 1 3.2 0v7.1c0 1.4.3 2.8.6 4.1"/><path d="M12 12.4v3.1"/></svg></button>'
          : '') +
        '<div class="lk-hint only-ok">' + (sec ? '轻触上方按钮，用系统锁屏解锁' : '') + '</div>' +
        '<div class="err only-err" role="alert" id="lk-err"></div>' +
        (canFallback() && a.mode !== 'APP'
          ? '<button class="alt" type="button" data-act="use-password">使用账本密码</button>'
          : '') +
        '<button class="alt" type="button" data-act="forget-pin">忘记密码？</button>' +
        '<p class="lockfoot">账本只存在这台手机，未登录也不会上传</p></div>';
      return {
        html: html2, state: 'default', title: '解锁', pin: true,
        mount: function () {
          /* 进入即自动拉起系统验证（用户取消不算失败） */
          if (sec && qstate !== 'system') setTimeout(requestSystem, 260);
        }
      };
    }
  });

  /* 系统凭据验证回调（原生层调用） */
  GZ.onDeviceCredential = function (result) {
    if (result === 'ok') {
      /* F1 上下文：系统验证通过 → 进入重设账本密码，而不是直接解锁 */
      if (f1Pending) {
        f1Pending = false;
        noteOk();
        setNewPin();
        return;
      }
      noteOk();
      markUnlocked();
      U.toast('已解锁');
      GZ.go('home', true);
      return;
    }
    if (result === 'cancel') { U.toast('已取消验证'); return; }
    if (result === 'lockout') {
      noteFail();
      U.toast('系统验证已锁定，请稍后再试', 'err');
      GZ.reload();
      return;
    }
    /* error：计一次失败（与工账密码共用计数） */
    noteFail();
    if (canFallback() && la().mode === 'BOTH') {
      U.toast('系统验证未通过，可用工账密码', 'err');
      GZ.go('unlock?state=password&err=1', true);
      return;
    }
    U.toast('验证未通过，请重试', 'err');
    GZ.reload();
  };

  GZ.action('system-verify', function () { requestSystem(); });
  GZ.action('pin-system', function () { GZ.go('unlock?state=system', true); });
  GZ.action('use-password', function () { GZ.go('unlock?state=password', true); });
  GZ.action('forget-pin', function () { GZ.go('forget', true); });

  function paintPin() {
    var dots = document.querySelectorAll('#pin-dots i');
    for (var i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i < unlockPin.length);
    var err = document.getElementById('pin-err');
    if (err) err.classList.toggle('on', false);
  }
  /* GZ-RB-027：提交前的长度校验。
     返回 null 表示可提交；否则返回提示文案。
     长度已知 → 必须输满才可提交；长度未知 → 至少 4 位（防空提交）。 */
  function pinSubmitBlock() {
    var wantLen = GZ.store.appPinLength ? GZ.store.appPinLength() : null;
    if (!unlockPin.length) return '请输入密码';
    if (wantLen && unlockPin.length < wantLen) return '密码为 ' + wantLen + ' 位，请输完';
    if (!wantLen && unlockPin.length < 4) return '请至少输入 4 位';
    return null;
  }
  function verifyPin() {
    var a = la();
    if (!a.appEnabled) {
      U.toast('尚未设置工账密码', 'err');
      GZ.go('unlock', true);
      return;
    }
    GZ.store.verifyAppPin(unlockPin).then(function (ok) {
      if (ok) {
        noteOk();
        markUnlocked();
        U.toast('已解锁');
        GZ.go('home', true);
      } else {
        noteFail();
        GZ.go('unlock?state=password&err=1', true);
      }
    });
  }
  GZ.action('pin-key', function (el) {
    var left = lockLeft();
    if (left > 0) { U.toast('已锁定，请 ' + lockText(left) + '后再试', 'err'); return; }
    var wantLen = GZ.store.appPinLength ? GZ.store.appPinLength() : null;
    var maxLen = wantLen || 8;
    if (unlockPin.length >= maxLen) return;
    unlockPin += el.getAttribute('data-arg');
    paintPin();
    /* 自动提交：仅当输入长度达到**已设密码长度**时触发。
       长度未知（历史库无 appLen）时不自动提交，改由「确定」键显式提交。
       修复：原先固定 4 位即提交，导致 5–8 位密码在第 4 位被提前判错并中断输入。 */
    if (wantLen && unlockPin.length >= wantLen) setTimeout(verifyPin, 120);
  });
  /* 显式确认入口：无论是否达到已设长度都可主动提交（长度未知时的唯一提交方式） */
  GZ.action('pin-ok', function () {
    var left = lockLeft();
    if (left > 0) { U.toast('已锁定，请 ' + lockText(left) + '后再试', 'err'); return; }
    var block = pinSubmitBlock();
    if (block) { U.toast(block, 'err'); return; }
    verifyPin();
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
        '<div class="grow"><div class="app-n">工账 GONGZHANG</div><div class="app-v">v' + GZ.VERSION + ' · 工程账本 · 数据默认存本机</div></div></div></section>';
      html += '<section class="card" style="margin-top:var(--s3)">' +
        prow('隐私政策', '本机存什么、是否上传、怎么删', 'about-privacy') +
        prow('用户协议', '账本数据的归属与责任', 'about-terms') +
        prow('权限说明', '通知、精确闹钟、相册/文件、生物识别，以及为什么不需要存储权限', 'about-perm') +
        prow('开源许可', 'Android WebView · 原生 JavaScript · 无第三方追踪', 'about-license') +
        '</section>';
      html += '<section class="card" style="margin-top:var(--s3)">' +
        '<a class="prow" href="#/export"><div class="grow"><div class="pr-t">导出我的数据</div><div class="pr-s">Excel 账表 + 完整备份，随时带走</div></div>' + U.ic('chr-s', 'ic--16') + '</a>' +
        '<button class="prow" type="button" data-act="clear-all" style="width:100%;text-align:left;background:none"><div class="grow"><div class="pr-t">清空全部数据</div>' +
        '<div class="pr-s">删除本机账本，不可恢复</div></div>' + U.ic('chr-s', 'ic--16') + '</button></section>';
      html += '<section class="card" style="margin-top:var(--s3)"><div class="pv"><h3>本机存什么</h3>' +
        '<p>流水、项目、往来对象、结算单、凭证照片，加密存在这台手机上。不登录、不联网也能完整使用。</p>' +
        '<h3>是否上传云端</h3><p>当前版本不连接业务服务器，账本与凭证不会上传。换机请用「导出备份 → 导入备份」；导出的文件由你自己保管。</p>' +
        '<h3>怎么删除</h3><p>本机数据：App 内「清空全部数据」或卸载应用。已导出的备份文件请在文件管理/网盘中自行删除。</p></div></section>';
      html += '<details class="card" style="margin-top:var(--s3)"><summary style="display:flex;align-items:center;gap:var(--s2);padding:13px var(--s4);min-height:48px;list-style:none;cursor:pointer">' +
        '<span class="pi" style="background:var(--surface-2)">' + U.ic('gear', 'ic--18') + '</span>' +
        '<span class="t14 b7">演示与调试</span><span class="u-chip" style="margin-left:auto">低频</span>' + U.ic('chd', 'ic--16') + '</summary>' +
        '<div class="acc-body">' +
        '<a class="prow" href="#/unlock"><span class="pi">' + U.ic('eye', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">预览账本锁屏</div><div class="pr-s">查看指纹 / 密码解锁样式</div></div>' + U.ic('chr-s', 'ic--16') + '</a>' +
        '<button class="prow" type="button" data-act="reset-demo" style="width:100%;text-align:left;background:none;border-top:1px solid var(--line-soft)">' +
        '<span class="pi pi--accent">' + U.ic('e-clear', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">重置演示数据</div><div class="pr-s">清空本机并写入示例账本；需输入「重置」确认</div></div>' + U.ic('chr-s', 'ic--16') + '</button>' +
        '</div></details>';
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
    'about-privacy': ['隐私政策', '本机存：流水、项目、对象、结算单、凭证。当前版本不连接业务服务器、不上传数据；换机用导出/导入备份。不采集通讯录、位置、设备标识。'],
    'about-terms': ['用户协议', '账本数据归用户所有；本应用只提供本地记账，不对经营决策负责。删除前请导出备份。'],
    'about-perm': ['权限说明', '通知：待办提醒；精确闹钟：每日定时提醒；生物识别：解锁；相册/文件：你主动选择的凭证与导出。账本存应用私有目录。'],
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
