/* 我的 · 工长账号 / 基础档案 / 数据安全 / 显示与提醒 / 演示工具 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  GZ.screen('profile', {
    render: function () {
      var db = GZ.store.get();
      var p = db.profile;
      var cloud = db.cloud;
      var todoCount = GZ.domain.todos().length;
      var data = {
        trades: db.trades.filter(function (t) { return !t.deleted_at; }).length,
        parties: db.parties.filter(function (x) { return !x.deleted_at; }).length,
        categories: db.categories.filter(function (c) { return !c.deleted_at; }).length,
        accounts: db.accounts.filter(function (a) { return !a.deleted_at && !a.closed_at; }).length,
        priceItems: db.priceItems.filter(function (i) { return !i.deleted_at; }).length,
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
        '<div class="appsub">工长账号 · 基础档案 · 数据安全</div></div></div>' +
        '<div class="appbar-r"><span class="badge ' + syncCls + ' b-lg" id="sync-label">' + U.ic('check', 'ic--14') + syncText + '</span></div>' +
        '</header></div>';

      html += '<main class="main main--withtab main--tight">';

      html += '<section><div class="sec-hd" style="margin-top:var(--s3)"><div class="sec-t">工长账号与施工队</div>' +
        '<a class="sec-meta" href="#/profile-edit" style="color:var(--world-800);font-weight:700">编辑资料 ›</a></div><div class="card"><div class="me">' +
        '<div class="me-av"><img src="assets/brand/gz-logo-icon-badge.svg" alt="工账头像" width="56" height="56"></div>' +
        '<div class="grow"><div class="me-n"><h2>' + GZ.esc(p.name) + '</h2>' +
        '<span class="badge b-warn">' + GZ.esc(p.cert_label) + '</span></div>' +
        '<div class="me-tel">' + U.ic('phone', 'ic--14') + '<b>' + GZ.esc(p.phone) + '</b></div>' +
        '<div class="me-stat">工龄 ' + p.years_experience + ' 年 · 4 个在施工程 · 100% 验收达标</div></div></div>' +
        '<div class="prow" style="border-top:1px solid var(--line-soft)"><span class="pi">' + U.ic('team', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">当前工作团队</div><div class="pr-s">' + GZ.esc(db.team.name) + '</div></div>' +
        '<span class="u-chip" data-act="switch-team">切换团队</span>' + U.ic('chr-s', 'ic--16') + '</div>' +
        '</div></section>';

      var la = GZ.store.lockAuth();
      var modeText = la.mode === 'SYSTEM' ? '系统锁屏' : (la.mode === 'APP' ? '仅账本密码' : '系统锁屏 + 账本密码');
      html += '<section><div class="sec-hd"><div class="sec-t">账号与安全</div><span class="sec-meta">登录 · 锁屏 · 云端</span></div><div class="card">' +
        row('#/login', 'contacts', '账号与登录', cloud.loggedIn ? cloud.phone + ' · 云备份已开启' : '未登录 · 登录后自动备份', cloud.loggedIn ? '已登录' : '去登录') +
        toggleRow('lock', '', '账本锁屏', '打开 App 时需验证身份，默认用手机系统锁屏', 'toggle-lock', !!db.settings.lock) +
        '<div class="prow" data-act="lock-mode" style="border-top:1px solid var(--line-soft)"><span class="pi">' + U.ic('lock', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">验证方式</div><div class="pr-s">' +
        (la.mode === 'APP' ? '仅账本密码' : (la.mode === 'BOTH' ? '系统锁屏与账本密码都可' : '系统锁屏（指纹、面容、图案、密码）')) +
        '</div></div><span class="u-chip">' + modeText + '</span>' + U.ic('chr-s', 'ic--16') + '</div>' +
        '<div class="prow" data-act="set-lock-pin" style="border-top:1px solid var(--line-soft)"><span class="pi">' + U.ic('lock', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">账本密码</div><div class="pr-s">' +
        (la.appEnabled ? '已设置，可修改；忘记可用系统锁屏找回' : '未设置；系统锁屏不可用时可用它解锁') +
        '</div></div><span class="u-chip">' + (la.appEnabled ? '修改' : '设置') + '</span>' + U.ic('chr-s', 'ic--16') + '</div>' +
        '<div class="prow" data-act="forget-lock" style="border-top:1px solid var(--line-soft)"><span class="pi">' + U.ic('lock', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">忘记密码</div><div class="pr-s">用系统锁屏或账号找回，不会删除账本数据</div></div>' +
        U.ic('chr-s', 'ic--16') + '</div>' +
        '</div></section>';

      html += '<section><div class="sec-hd"><div class="sec-t">基础业务档案</div><span class="sec-meta">工长库 · 账户 · 分类</span></div><div class="card">' +
        row('#/trades', 'trade', '往来工人工种库', '木工、瓦工、油漆、水电等 ' + data.trades + ' 类共 ' + data.parties + ' 名登记项目负责人', data.parties + ' 人') +
        row('#/parties', 'contacts', '往来对象与项目负责人', '工人、项目负责人、供应商、业主，含未结与关联流水', '4 类') +
        row('#/categories', 'tags', '常用收支分类库', '工人工费、泥工辅材、工程进度款等 ' + data.categories + ' 项', data.categories + ' 项') +
        row('#/accounts', 'wallet', '常用资金结算账户', '微信零钱、建设银行卡、招商银行卡、现金', data.accounts + ' 账户') +
        row('#/processes', 'snaps', '工序类别与标准成本项', '拆除、水电、泥瓦等 ' + data.processes + ' 类共 ' + data.costTemplates + ' 项标准成本，预算按工序归类', data.processes + ' 类') +
        row('#/pricebook', 'e-book', '单价体系与结算标准', data.priceBooks + ' 套体系 · ' + data.priceItems + ' 项，结算单按对象自动带价', data.priceItems + ' 项') +
        '</div></section>';

      html += '<section><div class="sec-hd"><div class="sec-t">数据与安全防护</div>' +
        '<span class="sec-meta">快照 ' + data.snapshots + ' 份 · 回收站 30 天</span></div><div class="card">' +
        '<a class="prow" href="#/cloud"><span class="pi">' + U.ic('import', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">云备份</div><div class="pr-s">' + (cloud.enabled ? cloud.lastBackupAt + ' 已备份 · 换手机登录即可恢复' : '未开启 · 数据仅存本机') + '</div></div>' +
        '<span class="badge ' + (cloud.enabled ? 'b-ok' : 'b-warn') + '">' + (cloud.enabled ? '已开启' : '未开启') + '</span>' + U.ic('chr-s', 'ic--16') + '</a>' +
        '<a class="prow" href="#/snapshots"><span class="pi">' + U.ic('e-snaps', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">本地账本快照管理 <span class="u-chip">保留最多 7 份</span></div>' +
        '<div class="pr-s">已存 ' + data.snapshots + ' / 7 份快照 · 支持灾备一键恢复回滚</div></div>' +
        '<span class="pr-r num" style="font-size:var(--t-14)">' + data.snapshots + ' 份</span>' + U.ic('chr-s', 'ic--16') + '</a>' +
        '<a class="prow" href="#/trash"><span class="pi">' + U.ic('e-clear', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">30 天安全回收站</div><div class="pr-s">已删除流水保留 30 天，可随时单笔或整批恢复</div></div>' +
        '<span class="pr-r num">' + data.trash + ' 笔</span>' + U.ic('chr-s', 'ic--16') + '</a>' +
        '<div class="switchrow"><span class="pi">' + U.ic('gear', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">数据同步与墓碑清理</div>' +
        '<div class="pr-s">本地存储状态正常 · 墓碑标记无堆积（0 条待清理）</div></div>' +
        '<a class="btn btn--sm btn--ghost" style="flex-shrink:0" href="#/diagnostics">' + U.ic('check-circle','ic--14') + '立即检查</a></div>' +
        '</div></section>';

      html += '<section><div class="sec-hd"><div class="sec-t">显示与到期提醒</div>' +
        '<a class="sec-meta" href="#/settings/display" style="min-height:44px;align-items:center">更多设置' + U.ic('chr-s', 'ic--14') + '</a></div><div class="card">' +
        toggleRow('eye-off', '', '深色模式', '夜里核账不刺眼，金额与分隔线同步调亮', 'toggle-theme', db.settings.theme === 'dark') +
        toggleRow('eye', 'pi--warn', '户外烈日高强对比模式', '针对工地强光与反光，增强黑白阶反差与发丝线硬度', 'toggle-wall', !!db.settings.wall) +
        '<div class="switchrow"><span class="pi pi--warn">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">到期提前提醒</div><div class="pr-s">临近节点款与未结账目提前显示在首页待办条</div></div>' +
        '<div class="mini-seg">' + [3, 7, 15].map(function (d) {
          return '<a href="javascript:void 0" data-act="set-remind" data-arg="' + d + '" class="' + (db.settings.remindDays === d ? 'on' : '') + '">' + d + ' 天</a>';
        }).join('') + '</div></div>' +
        toggleRow('eye-off', '', '全站金额隐私', '流水、项目、对账的金额统一模糊，点首页眼睛可临时显示', 'toggle-privacy', !!db.settings.privacy) +
        toggleRow('gear', '', '触觉反馈', '结清、保存、长按多选时轻振一下（真机生效）', 'toggle-haptic', db.settings.haptic !== false) +
        '</div></section>';

      var tn = db.settings.todoNotify || { enabled: false, minutes: 480 };
      html += '<section><div class="sec-hd"><div class="sec-t">今日待办提醒</div>' +
        '<span class="sec-meta">系统通知</span></div><div class="card">' +
        toggleRow('bell', 'pi--warn', '每天提醒我处理待办',
          '有今日待办时推送系统通知；同一天同一数量不重复提醒', 'toggle-todo-notify', !!tn.enabled) +
        '<div class="switchrow"><span class="pi">' + U.ic('clock', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">提醒时间</div><div class="pr-s">免打扰 22:00–07:00 不推送</div></div>' +
        '<div class="mini-seg">' + [8, 12, 18, 20].map(function (h) {
          return '<a href="javascript:void 0" data-act="set-todo-hour" data-arg="' + (h * 60) + '" class="' +
            (tn.minutes === h * 60 ? 'on' : '') + '">' + h + ':00</a>';
        }).join('') + '</div></div>' +
        '<p class="t11 muted" style="padding:2px var(--s4) var(--s3);line-height:1.7">Android 13 及以上首次开启会请求通知权限；拒绝后不会推送，可到系统设置中重新允许。小米 / 红米机型还需在「应用设置」里允许自启动并关闭省电限制，否则后台提醒可能被系统拦下。</p>' +
        '</div></section>';

      html += '<section><details class="card" open><summary style="display:flex;align-items:center;gap:var(--s2);padding:13px var(--s4);min-height:48px;list-style:none;cursor:pointer">' +
        '<span class="pi" style="background:var(--surface-2)">' + U.ic('gear', 'ic--18') + '</span>' +
        '<span class="t14 b7" style="white-space:nowrap">演示工具区</span>' +
        '<span class="u-chip" style="margin-left:auto">演示用</span>' + U.ic('chd', 'ic--16') + '</summary>' +
        '<div class="acc-body">' +
        row('#/export', 'export', '导出账本备份', '生成 .gzj 备份文件，含流水、项目与对账快照', '') +
        row('#/export', 'import', '导入备份恢复', '从备份文件恢复，覆盖前会先自动存一份快照', '') +
        row('#/unlock', 'eye', '预览账本锁屏', '指纹 / 锁屏密码解锁的样式', '') +
        row('#/about', 'copy', '关于与隐私', 'v' + GZ.VERSION + ' · 隐私政策 · 导出与清空', '') +
        '<div class="prow" data-act="reset-demo"><span class="pi pi--accent">' + U.ic('e-clear', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">重置演示数据</div><div class="pr-s">清空本机数据并重新写入示例账本（仅演示版）</div></div>' +
        U.ic('chr-s', 'ic--16') + '</div></div></details></section>';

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

  function row(href, icon, title, sub, chip) {
    return '<a class="prow" href="' + href + '"><span class="pi">' + U.ic(icon, 'ic--18') + '</span>' +
      '<div class="grow"><div class="pr-t">' + title + '</div><div class="pr-s">' + sub + '</div></div>' +
      (chip ? '<span class="u-chip num">' + chip + '</span>' : '') + U.ic('chr-s', 'ic--16') + '</a>';
  }

  function toggleRow(icon, tone, title, sub, act, on) {
    return '<div class="switchrow"><span class="pi ' + (tone || '') + '">' + U.ic(icon, 'ic--18') + '</span>' +
      '<div class="grow"><div class="pr-t">' + title + '</div><div class="pr-s">' + sub + '</div></div>' +
      '<button type="button" class="switch' + (on ? ' switch--on' : '') + '" role="switch" aria-checked="' + !!on + '" data-act="' + act + '"></button></div>';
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
          U.confirm({ title: '只用账本密码？', desc: '之后只用你设的账本密码解锁，不再调用系统锁屏。忘记账本密码将只能用账号找回。', ok: '确定', danger: true }).then(function (ok) {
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
  GZ.action('switch-team', function () { GZ.ui.toast('当前只有一个施工队'); });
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

