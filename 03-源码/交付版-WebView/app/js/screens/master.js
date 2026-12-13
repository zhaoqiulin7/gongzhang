/* 我的 · 工长账号 / 基础档案 / 数据安全 / 显示与提醒 / 演示工具 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  GZ.screen('profile', {
    render: function () {
      var db = GZ.store.get();
      var p = db.profile;
      var todoCount = GZ.domain.todos().length;
      var data = {
        trades: db.trades.filter(function (t) { return !t.deleted_at; }).length,
        parties: db.parties.filter(function (x) { return !x.deleted_at; }).length,
        categories: db.categories.filter(function (c) { return !c.deleted_at; }).length,
        accountInUse: db.accounts.filter(function (a) { return !a.deleted_at && !a.closed_at; }).length,
        accountTotal: db.accounts.filter(function (a) { return !a.deleted_at; }).length,
        priceInUse: db.priceItems.filter(function (i) { return !i.deleted_at && i.active !== 0; }).length,
        priceTotal: db.priceItems.filter(function (i) { return !i.deleted_at; }).length,
        priceBooks: db.priceBooks.filter(function (b) { return !b.deleted_at; }).length,
        processes: (db.processes || []).filter(function (p) { return p && !p.deleted_at; }).length,
        costTemplates: (db.costTemplates || []).filter(function (t) { return t && !t.deleted_at; }).length,
        snapshots: (db.snapshots || []).length,
        trash: (db.trash || []).length
      };
      var syncText = (function () {
        var t = db.meta && db.meta.last_saved_at ? new Date(db.meta.last_saved_at) : new Date();
        var mins = Math.max(0, Math.floor((Date.now() - t.getTime()) / 60000));
        if (mins < 1) return '已保存 · 刚刚';
        if (mins < 60) return '已保存 · ' + mins + ' 分钟前';
        return '已保存 · ' + ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
      })();
      var syncCls = 'b-ok';

      var html = '<div class="top top--brand"><div class="statusbar" aria-hidden="true"></div>' +
        '<header class="appbar"><div class="appbar-l"><div class="grow"><h1>我的</h1>' +
        '<div class="appsub">资料 · 档案 · 提醒与显示</div></div></div>' +
        '<div class="appbar-r"><span class="badge ' + syncCls + ' b-lg" id="sync-label">' + U.ic('check', 'ic--14') + syncText + '</span></div>' +
        '</header></div>';

      html += '<main class="main main--withtab main--tight">';

      /* GZ-RB-051：一级只保留姓名与手机号摘要，整卡点击进资料详情/编辑 */
      html += '<section style="margin-top:var(--s3)"><a class="card" href="#/profile-edit" style="display:block;color:inherit;text-decoration:none">' +
        '<div class="me">' +
        '<div class="me-av"><img src="assets/brand/gz-logo-icon-badge.svg" alt="工账头像" width="56" height="56"></div>' +
        '<div class="grow"><div class="me-n"><h2>' + GZ.esc(p.name) + '</h2></div>' +
        '<div class="me-tel">' + U.ic('phone', 'ic--14') + '<b>' + GZ.esc(p.phone) + '</b></div></div>' +
        U.ic('chr-s', 'ic--16') + '</div></a></section>';

      /* 新装用户第一步就是建对象/分类/账户，档案必须在一级直接可达 */
      html += '<section><div class="sec-hd"><div class="sec-t">基础业务档案</div>' +
        '<a class="sec-meta" href="#/archive-hub">管理与批量 ›</a></div><div class="card"><div class="arch-grid">' +
        arch('#/parties', 'contacts', '往来对象', data.parties + ' 人') +
        arch('#/categories', 'tags', '收支分类', data.categories + ' 项') +
        arch('#/accounts', 'wallet', '资金账户', '在用 ' + data.accountInUse + '（共 ' + data.accountTotal + '）') +
        arch('#/pricebook', 'e-book', '单价体系', '在用 ' + data.priceInUse + '（共 ' + data.priceTotal + '）') +
        arch('#/trades', 'trade', '工人工种', data.trades + ' 类') +
        arch('#/processes', 'snaps', '工序成本', data.processes + ' 类') +
        '</div></div></section>';

      var tn = db.settings.todoNotify || { enabled: false, minutes: 480 };
      html += '<section><div class="sec-hd"><div class="sec-t">提醒与显示</div><span class="sec-meta">新装即用 · 即时生效</span></div><div class="card">' +
        toggleRow('bell', 'pi--warn', '今日待办提醒',
          '有今日待办时推送；每日 ' + (tn.minutes / 60) + ':00 · 免打扰 22:00–07:00', 'toggle-todo-notify', !!tn.enabled) +
        rowTop('#/memo', 'bell', '现场记事与提醒',
          '临时事项、到点通知；关联账目进流水', GZ.memo.openCount() + ' 项') +
        exactAlarmRow() +
        toggleRowTop('eye-off', '', '深色模式', '浅色 / 深色立即切换；夜里核账不刺眼', 'toggle-theme', db.settings.theme === 'dark') +
        rowTop('#/settings', 'gear', '显示与提醒设置', '户外强光、金额隐私、触觉反馈、到期提醒时间', '') +
        '</div></section>';

      var la = GZ.store.lockAuth();
      var modeText = la.mode === 'SYSTEM' ? '系统锁屏' : (la.mode === 'APP' ? '仅账本密码' : '系统锁屏 + 账本密码');
      html += '<section><div class="sec-hd"><div class="sec-t">数据与安全</div><span class="sec-meta">备份 · 锁屏</span></div><div class="card">' +
        row('#/data-hub', 'e-snaps', '数据与备份', data.snapshots + ' 份快照 · 回收站 ' + data.trash + ' 笔 · 导出换机', '') +
        toggleRowTop('lock', '', '账本锁屏', '打开 App 时需验证身份，默认用手机系统锁屏', 'toggle-lock', !!db.settings.lock) +
        rowTop('#/security-hub', 'lock', '安全设置', '验证方式：' + modeText + (la.appEnabled ? ' · 已设账本密码' : ' · 未设账本密码'), '') +
        '</div></section>';

      html += '<section><div class="sec-hd"><div class="sec-t">关于</div><span class="sec-meta">版本 · 隐私 · 帮助</span></div><div class="card">' +
        row('#/about', 'copy', '关于与隐私', 'v' + GZ.VERSION + ' · 隐私政策 · 清空数据 · 演示工具', '') +
        '</div></section>';

      html += '<p class="ver">工账 GONGZHANG · v' + GZ.VERSION + '（本地账本）<br>数据保存在本机 · 导出备份后可换机恢复</p>';
      html += '</main>' + '<div class="dock">' + U.tabbar('profile') + '</div>';
      return { html: html, title: '我的' };
    },
    mount: function () {
      if (GZ._syncTimer) clearInterval(GZ._syncTimer);
      GZ._syncTimer = setInterval(function () {
        var el = document.getElementById('sync-label');
        if (!el) { clearInterval(GZ._syncTimer); GZ._syncTimer = null; return; }
        var db = GZ.store.get();
        var t = db.meta && db.meta.last_saved_at ? new Date(db.meta.last_saved_at) : new Date();
        var mins = Math.max(0, Math.floor((Date.now() - t.getTime()) / 60000));
        var txt = mins < 1 ? '已保存 · 刚刚' : mins < 60 ? '已保存 · ' + mins + ' 分钟前' : '已保存 · ' + ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
        el.textContent = txt;
      }, 30000);
    }
  });

  /* ── 二级页：安全设置 ───────────────────────── */
  GZ.screen('security-hub', {
    render: function () {
      var db = GZ.store.get();
      var la = GZ.store.lockAuth();
      var modeText = la.mode === 'SYSTEM' ? '系统锁屏' : (la.mode === 'APP' ? '仅账本密码' : '系统锁屏 + 账本密码');
      var html = U.top({ title: '安全设置', back: true });
      html += '<main class="main">' +
        '<div class="sec-hd"><div class="sec-t">解锁</div><span class="sec-meta">本机校验 · 不上传</span></div><div class="card">' +
        '<div class="prow" data-act="lock-mode"><span class="pi">' + U.ic('lock', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">验证方式</div><div class="pr-s">' +
        (la.mode === 'APP' ? '仅账本密码' : (la.mode === 'BOTH' ? '系统锁屏与账本密码都可' : '系统锁屏（指纹、面容、图案、密码）')) +
        '</div></div><span class="u-chip">' + modeText + '</span>' + U.ic('chr-s', 'ic--16') + '</div>' +
        '<div class="prow" data-act="set-lock-pin" style="border-top:1px solid var(--line-soft)"><span class="pi">' + U.ic('lock', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">' + (la.appEnabled ? '修改账本密码' : '设置账本密码') + '</div><div class="pr-s">' +
        (la.appEnabled ? '已设置 4–8 位数字密码，可用系统锁屏找回' : '系统锁屏不可用时，可用账本密码解锁') +
        '</div></div><span class="u-chip">' + (la.appEnabled ? '修改' : '设置') + '</span>' + U.ic('chr-s', 'ic--16') + '</div>' +
        '<div class="prow" data-act="forget-lock" style="border-top:1px solid var(--line-soft)"><span class="pi">' + U.ic('lock', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">忘记密码</div><div class="pr-s">用系统锁屏找回，不会删除账本数据</div></div>' +
        U.ic('chr-s', 'ic--16') + '</div></div>' +
        '<p class="t11 muted" style="text-align:center;padding:var(--s4) var(--s5);line-height:1.8">锁屏只在本机校验，不上传任何数据。<br>关闭「我的 → 安全 → 账本锁屏」可退出解锁。</p>' +
        '</main>';
      return { html: html, title: '安全设置' };
    }
  });

  /* ── 二级页：基础业务档案 ───────────────────── */
  GZ.screen('archive-hub', {
    render: function () {
      var db = GZ.store.get();
      var n = function (arr) { return (arr || []).filter(function (x) { return x && !x.deleted_at; }).length; };
      var openAccounts = (db.accounts || []).filter(function (a) { return a && !a.deleted_at && !a.closed_at; }).length;
      var allAccounts = n(db.accounts);
      var activePrices = (db.priceItems || []).filter(function (i) { return i && !i.deleted_at && i.active !== 0; }).length;
      var allPrices = n(db.priceItems);
      var html = U.top({ title: '基础业务档案', back: true });
      html += '<main class="main"><section class="card">' +
        row('#/parties', 'contacts', '往来对象与项目负责人', '工人、项目负责人、供应商、业主，含未结与关联流水', n(db.parties) + ' 人') +
        row('#/trades', 'trade', '往来工人工种库', '木工、瓦工、油漆、水电等分类', n(db.trades) + ' 类') +
        row('#/categories', 'tags', '常用收支分类库', '工人工费、泥工辅材、工程进度款等', n(db.categories) + ' 项') +
        row('#/accounts', 'wallet', '常用资金结算账户', '微信零钱、银行卡、现金；注销需余额为零', '在用 ' + openAccounts + '（共 ' + allAccounts + '）') +
        row('#/pricebook', 'e-book', '单价体系与结算标准', '按对象维护体系，结算单自动带价', '在用 ' + activePrices + '（共 ' + allPrices + '）') +
        row('#/processes', 'snaps', '工序类别与标准成本项', '预算按工序归类，可套用标准成本', n(db.processes) + ' 类') +
        '</section></main>';
      return { html: html, title: '基础业务档案' };
    }
  });

  /* ── 二级页：数据与备份 ─────────────────────── */
  GZ.screen('data-hub', {
    render: function () {
      var db = GZ.store.get();
      var snaps = (db.snapshots || []).length;
      var trash = (db.trash || []).length;
      var html = U.top({ title: '数据与备份', back: true });
      html += '<main class="main"><section class="card">' +
        row('#/export', 'export', '导出 / 导入备份', '生成 .gzj 或加密 .gzjx，新机导入恢复', '') +
        row('#/settlement-io', 'template', '结算单批量导入导出', '标准模板 Excel / CSV，电脑上整理后批量导入', '') +
        row('#/snapshots', 'e-snaps', '账本快照', '保留最多 7 份，可回滚到某个时间点', snaps + ' 份') +
        row('#/trash', 'e-clear', '回收站（' + GZ.TRASH_DAYS + ' 天）', '已删除流水可恢复或彻底删除', trash + ' 笔') +
        row('#/diagnostics', 'check-circle', '存储自检', '完整性、介质、快照与回退原因', '') +
        '</section>' +
        '<p class="t11 muted" style="text-align:center;padding:var(--s4) var(--s5);line-height:1.8">换机请用「导出 / 导入备份」；<br>导出文件由你自己保管，应用不会上传。</p>' +
        '</main>';
      return { html: html, title: '数据与备份' };
    }
  });

  /* ── 二级页：显示与提醒 ─────────────────────── */
  GZ.screen('display-hub', {
    render: function () {
      var db = GZ.store.get();
      var tn = db.settings.todoNotify || { enabled: false, minutes: 480 };
      var html = U.top({ title: '显示与提醒', back: true });
      html += '<main class="main">' +
        '<div class="sec-hd"><div class="sec-t">显示</div><span class="sec-meta">即时生效</span></div><div class="card">' +
        toggleRow('eye-off', '', '深色模式', '夜里核账不刺眼，金额与分隔线同步调亮', 'toggle-theme', db.settings.theme === 'dark') +
        toggleRow('eye', 'pi--warn', '户外强光高对比', '纯白底、加深文字与分割线，太阳底下也看得清', 'toggle-wall', !!db.settings.wall) +
        toggleRow('eye-off', '', '全站金额隐私', '金额统一模糊，点数字可临时显示 3 秒', 'toggle-privacy', !!db.settings.privacy) +
        toggleRow('gear', '', '触觉反馈', '结清、保存、长按多选时轻振一下', 'toggle-haptic', db.settings.haptic !== false) +
        '</div>' +
        '<div class="sec-hd" style="margin-top:var(--s4)"><div class="sec-t">提醒</div><span class="sec-meta">首页待办 · 系统通知</span></div><div class="card">' +
        '<div class="switchrow"><span class="pi pi--warn">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">到期提前提醒</div><div class="pr-s">临近节点款与未结账目提前进入首页待办</div></div>' +
        '<div class="mini-seg">' + [3, 7, 15].map(function (d) {
          return '<a href="javascript:void 0" data-act="set-remind" data-arg="' + d + '" class="' + (db.settings.remindDays === d ? 'on' : '') + '">' + d + ' 天</a>';
        }).join('') + '</div></div>' +
        toggleRow('bell', 'pi--warn', '每天提醒我处理待办', '有今日待办时推送系统通知；同一天同一数量不重复', 'toggle-todo-notify', !!tn.enabled) +
        '<div class="switchrow" style="border-top:1px solid var(--line-soft)"><span class="pi">' + U.ic('clock', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t" style="white-space:nowrap">提醒时间</div><div class="pr-s">免打扰 22:00–07:00</div></div>' +
        '<div class="mini-seg">' + [8, 12, 18, 20].map(function (h) {
          return '<a href="javascript:void 0" data-act="set-todo-hour" data-arg="' + (h * 60) + '" class="' +
            (tn.minutes === h * 60 ? 'on' : '') + '">' + h + ':00</a>';
        }).join('') + '</div></div>' +
        '<a class="prow" href="#/reminder-help" style="border-top:1px solid var(--line-soft)">' +
        '<span class="pi pi--warn">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">提醒没响？按机型开白名单</div>' +
        '<div class="pr-s">自启动、省电策略、通知权限，按步骤设置一次</div></div>' +
        U.ic('chr-s', 'ic--16') + '</a>' +
        '<p class="t11 muted" style="padding:2px var(--s4) var(--s3);line-height:1.7">Android 13 及以上首次开启会请求通知权限；拒绝后可在系统设置重新允许。通知数量在每次打开应用或处理待办后即时更新。</p>' +
        '</div></main>';
      return { html: html, title: '显示与提醒' };
    }
  });

  function row(href, icon, title, sub, chip) {
    return '<a class="prow" href="' + href + '"><span class="pi">' + U.ic(icon, 'ic--18') + '</span>' +
      '<div class="grow"><div class="pr-t">' + title + '</div><div class="pr-s">' + sub + '</div></div>' +
      (chip ? '<span class="u-chip num">' + chip + '</span>' : '') + U.ic('chr-s', 'ic--16') + '</a>';
  }

  function rowTop(href, icon, title, sub, chip) {
    return row(href, icon, title, sub, chip).replace('<a class="prow"', '<a class="prow" style="border-top:1px solid var(--line-soft)"');
  }

  function toggleRow(icon, tone, title, sub, act, on) {
    return '<div class="switchrow"><span class="pi ' + (tone || '') + '">' + U.ic(icon, 'ic--18') + '</span>' +
      '<div class="grow"><div class="pr-t">' + title + '</div><div class="pr-s">' + sub + '</div></div>' +
      '<button type="button" class="switch' + (on ? ' switch--on' : '') + '" role="switch" aria-checked="' + !!on + '" data-act="' + act + '"></button></div>';
  }

  function toggleRowTop(icon, tone, title, sub, act, on) {
    return toggleRow(icon, tone, title, sub, act, on)
      .replace('<div class="switchrow"', '<div class="switchrow" style="border-top:1px solid var(--line-soft)"');
  }

  function arch(href, icon, label, count) {
    return '<a class="arch" href="' + href + '"><span class="pi">' + U.ic(icon, 'ic--18') + '</span>' +
      '<span class="a-t">' + label + '</span><span class="a-n">' + count + '</span></a>';
  }

  /* GZ-RB-052：Android 14+ 精确闹钟默认关闭，未开启时提醒会被系统延迟；
     只在这类机型、且确实未授权时出现一行引导，已开启则完全不出现。 */
  function exactAlarmRow() {
    var br = window.AndroidBridge;
    if (!br || !br.memoExactAlarmOk) return '';
    var ok = false;
    try { ok = !!br.memoExactAlarmOk(); } catch (e) { ok = true; }
    if (ok) return '';
    return '<a class="prow" role="button" tabindex="0" data-act="memo-exact-alarm" style="border-top:1px solid var(--line-soft)">' +
      '<span class="pi pi--warn">' + U.ic('bell', 'ic--18') + '</span>' +
      '<div class="grow"><div class="pr-t">精确到点提醒未开启</div>' +
      '<div class="pr-s">点此去系统设置允许，否则通知可能晚几分钟</div></div>' +
      U.ic('chr-s', 'ic--16') + '</a>';
  }

  /* GZ-RB-045：待办通知开关 / 时间；权限被拒绝时给出降级提示 */
  function syncTodoNotify(tn, askPermission) {
    if (!window.AndroidBridge || !AndroidBridge.todoNotifyConfigure) return;
    try {
      AndroidBridge.todoNotifyConfigure(JSON.stringify({
        enabled: !!tn.enabled,
        minutes: tn.minutes || 480,
        quietStart: 22 * 60,
        quietEnd: 7 * 60
      }));
      if (askPermission && tn.enabled && AndroidBridge.todoNotifyRequestPermission) {
        AndroidBridge.todoNotifyRequestPermission();
      }
    } catch (e) {}
  }

  GZ.action('toggle-todo-notify', function () {
    var db = GZ.store.get();
    var tn = db.settings.todoNotify || { enabled: false, minutes: 480 };
    tn.enabled = !tn.enabled;
    db.settings.todoNotify = tn;
    GZ.store.save();
    syncTodoNotify(tn, true);
    GZ.reload();
    U.toast(tn.enabled ? '已开启今日待办提醒' : '已关闭待办提醒');
  });

  GZ.action('memo-exact-alarm', function () {
    try { AndroidBridge.memoExactAlarmSettings(); } catch (e) {}
  });

  GZ.action('set-todo-hour', function (el) {
    var minutes = parseInt(el.getAttribute('data-arg'), 10) || 480;
    var db = GZ.store.get();
    var tn = db.settings.todoNotify || { enabled: false, minutes: 480 };
    tn.minutes = minutes;
    db.settings.todoNotify = tn;
    GZ.store.save();
    syncTodoNotify(tn, false);
    GZ.reload();
    U.toast('提醒时间已改为 ' + (minutes / 60) + ':00');
  });

  GZ.onNotifyPermission = function (ok) {
    U.toast(ok ? '通知权限已开启' : '通知权限被拒绝，请在系统设置中允许「工账」通知', ok ? 'ok' : 'err');
  };

  GZ.action('toggle-theme', function (el) {
    var db = GZ.store.get();
    db.settings.theme = db.settings.theme === 'dark' ? 'light' : 'dark';
    GZ.store.save();
    var h = document.documentElement;
    if (db.settings.theme === 'dark') h.setAttribute('data-theme', 'dark'); else h.removeAttribute('data-theme');
    el.classList.toggle('switch--on', db.settings.theme === 'dark');
    el.setAttribute('aria-checked', db.settings.theme === 'dark');
    GZ.haptic(8);
  });
  GZ.action('toggle-wall', function (el) {
    var db = GZ.store.get();
    db.settings.wall = !db.settings.wall;
    GZ.store.save();
    var h = document.documentElement;
    if (db.settings.wall) h.setAttribute('data-wall', '1'); else h.removeAttribute('data-wall');
    el.classList.toggle('switch--on', !!db.settings.wall);
    el.setAttribute('aria-checked', !!db.settings.wall);
    GZ.haptic(8);
  });
  GZ.action('toggle-privacy', function (el) {
    GZ.ui.privacyToggle();
    el.classList.toggle('switch--on', document.documentElement.getAttribute('data-privacy') === '1');
  });
  GZ.action('toggle-haptic', function (el) {
    var db = GZ.store.get();
    db.settings.haptic = db.settings.haptic === false ? true : false;
    GZ.store.save();
    el.classList.toggle('switch--on', db.settings.haptic);
    el.setAttribute('aria-checked', db.settings.haptic);
    GZ.haptic(12);
  });
  GZ.action('toggle-caliber', function (el) {
    var db = GZ.store.get();
    db.settings.caliber = db.settings.caliber === false ? true : false;
    GZ.store.save();
    el.classList.toggle('switch--on', db.settings.caliber);
    el.setAttribute('aria-checked', db.settings.caliber);
  });
  GZ.action('set-remind', function (el) {
    var db = GZ.store.get();
    db.settings.remindDays = parseInt(el.getAttribute('data-arg'), 10);
    GZ.store.save();
    GZ.$$('.mini-seg a').forEach(function (a) { a.classList.toggle('on', a === el); });
    GZ.ui.toast('提前 ' + db.settings.remindDays + ' 天提醒');
  });
  /* GZ-RB-027 账本锁屏：设置/修改专属密码（哈希存储） */
  GZ.action('set-lock-pin', function () {
    var la = GZ.store.lockAuth();
    U.prompt({
      title: la.appEnabled ? '修改账本密码' : '设置账本密码',
      desc: '4–8 位数字，用于打开工账。忘记密码可用系统锁屏找回，账本数据不会丢失。',
      placeholder: '4–8 位数字', value: ''
    }).then(function (v) {
      if (v == null) return;
      var pwd = String(v).trim();
      if (!/^[0-9]{4,8}$/.test(pwd)) { U.toast('请输入 4–8 位数字', 'err'); return; }
      U.prompt({ title: '再输一次', desc: '两次输入一致才会保存' }).then(function (v2) {
        if (v2 == null) return;
        if (String(v2).trim() !== pwd) { U.toast('两次输入不一致，已取消', 'err'); return; }
        GZ.store.setAppPin(pwd).then(function () {
          /* 告知位数：用户日后核对密码长度时用得上 */
          U.toast((la.appEnabled ? '账本密码已更新' : '账本密码已设置') + '（' + pwd.length + ' 位）');
          GZ.reload();
        });
      });
    });
  });
  /* GZ-RB-027 验证方式选择 */
  GZ.action('lock-mode', function () {
    var la = GZ.store.lockAuth();
    var hasApp = !!la.appEnabled;
    U.sheet({
      title: '验证方式',
      desc: '默认用手机系统锁屏（指纹、面容、图案、密码）。设了账本密码后，两者都能用。',
      actions: [
        { key: 'SYSTEM', label: '系统锁屏（推荐）', cls: 'ok', run: function () {
          GZ.store.setLockMode('SYSTEM');
          U.toast('已改为系统锁屏解锁');
          GZ.reload();
        } },
        { key: 'BOTH', label: '系统锁屏 + 账本密码', cls: hasApp ? '' : 'btn--ghost', run: function () {
          if (!hasApp) { U.toast('请先设置账本密码', 'err'); return; }
          GZ.store.setLockMode('BOTH');
          U.toast('两种方式都能解锁');
          GZ.reload();
        } },
        { key: 'APP', label: '仅账本密码', cls: hasApp ? '' : 'btn--ghost', run: function () {
          if (!hasApp) { U.toast('请先设置账本密码', 'err'); return; }
          U.confirm({ title: '只用账本密码？', desc: '之后只用你设的账本密码解锁，不再调用系统锁屏。忘记账本密码将无法用系统锁屏找回，请谨慎选择。', ok: '确定', danger: true }).then(function (ok) {
            if (!ok) return;
            GZ.store.setLockMode('APP');
            U.toast('已改为仅账本密码');
            GZ.reload();
          });
        } }
      ]
    });
  });
  /* GZ-RB-027 忘记密码入口 */
  GZ.action('forget-lock', function () { GZ.go('forget', true); });
  GZ.action('toggle-lock', function (el) {
    var db2 = GZ.store.get();
    db2.settings.lock = !db2.settings.lock;
    GZ.store.save();
    el.classList.toggle('switch--on', db2.settings.lock);
    el.setAttribute('aria-checked', db2.settings.lock);
    try { sessionStorage.removeItem('gz.unlocked'); sessionStorage.removeItem('gz.unlockedAt'); } catch (e) {}
    GZ.ui.toast(db2.settings.lock ? '已开启账本锁屏，下次进入需解锁' : '已关闭账本锁屏');
  });
  GZ.action('reset-demo', function () {
    GZ.ui.prompt({ title: '重置演示数据', desc: '清空本机数据并重新写入示例账本。输入「重置」确认。', placeholder: '重置', value: '' }).then(function (v) {
      if (v == null) return;
      if (String(v).trim() !== '重置') { GZ.ui.toast('输入不匹配，未重置', 'err'); return; }
      GZ.store.reset();
      GZ.ui.toast('已重置演示数据');
      GZ.go('home');
      GZ.reload();
    });
  });
})(window);

