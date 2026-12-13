/* 显示与提醒 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  GZ.screen('settings', {
    render: function () {
      var s = GZ.store.get().settings;
      var html = U.top({ title: '显示与提醒', back: true });
      html += '<main class="main" style="padding-bottom:calc(24px + var(--safe-bottom))">';
      html += '<div class="sec-hd" style="margin-top:var(--s1)"><div class="sec-t">显示</div><span class="sec-meta">按工地环境调</span></div>';
      html += '<section class="card">' +
        sw('sun', 'icb--warn', '户外强光高对比', '纯白底、加深文字与分割线，太阳底下也看得清金额', 'toggle-wall', !!s.wall) +
        sw('moon', '', '深色模式', '跟随系统或手动；强光模式优先', 'toggle-theme', s.theme === 'dark') +
        '<div class="sw"><span class="icb">' + U.ic('font', 'ic--18') + '</span><div class="b"><div class="t">字体大小</div>' +
        '<div class="s">跟随系统「显示大小」缩放；金额用等宽数字，放大后也不截断</div></div><span class="fontsize">跟随系统</span></div>' +
        sw('eye-off', '', '金额隐私', '首页与流水金额默认模糊，点眼睛才显示', 'toggle-privacy', !!s.privacy) +
        '</section>';
      html += '<div class="sec-hd"><div class="sec-t">提醒</div><span class="sec-meta">到期与逾期</span></div>';
      html += '<section class="card"><div class="sw"><span class="icb icb--warn">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="b"><div class="t">到期提前提醒</div><div class="s">节点款与未结款到期前，提前显示在首页待办</div></div>' +
        '<div class="mins">' + [3, 7, 15].map(function (d) {
          return '<a href="javascript:void 0" data-act="set-remind" data-arg="' + d + '" class="' + (s.remindDays === d ? 'on' : '') + '">' + d + ' 天</a>';
        }).join('') + '</div></div>' +
        permissionRow() +
        sw('e-clock', '', '每日记账提醒', '每天 20:30 提醒补记当天支出（默认关闭）', 'toggle-daily', !!s.dailyRemind) +
        guardRow() +
        '<a class="sw" href="#/reminder-help" style="text-decoration:none"><span class="icb icb--warn">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="b"><div class="t">提醒没响？按机型开白名单</div><div class="s">自启动、省电策略、通知权限，按步骤设置一次</div></div>' +
        U.ic('chr-s', 'ic--16') + '</a>' +
        '</section>';

      /* GZ-RB-028 毛利预警规则：全局默认；项目级覆盖在项目预算页设置 */
      var ma = s.marginAlert || {};
      html += '<div class="sec-hd"><div class="sec-t">毛利预警</div><span class="sec-meta">超支与虚高</span></div>';
      html += '<section class="card">' +
        sw('bell', 'icb--warn', '开启毛利预警', '成本超支、毛利率跌破下限、人工未结账虚高时，首页与项目页给出提示（默认关闭）', 'toggle-margin-alert', !!ma.enabled) +
        ruleRow('最低毛利率', 'minMarginPct', [5, 8, 10, 15], ma.minMarginPct, '%') +
        ruleRow('成本占合同比上限', 'maxCostRatioPct', [80, 90, 100], ma.maxCostRatioPct, '%') +
        ruleRow('毛利虚高容忍', 'overstatePct', [3, 5, 10], ma.overstatePct, 'pp') +
        '<div class="sw"><span class="icb">' + U.ic('wallet', 'ic--18') + '</span>' +
        '<div class="b"><div class="t">可用现金安全垫</div><div class="s">低于该金额时提醒</div></div>' +
        '<button class="btn btn--sm btn--ghost" type="button" data-act="set-cash-floor">' +
        (ma.cashFloorCents ? GZ.yuan(ma.cashFloorCents) : '未设置') + '</button></div>' +
        '</section>';
          html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0 var(--s2);line-height:1.8">提醒依赖系统通知与后台权限；国产 ROM 可能延迟。<br>打开 App 时首页待办始终最新，不依赖通知。</p>';
      html += '</main>';
      return { html: html, title: '显示与提醒' };
    }
  });

  /* 通知权限：之前这里是写死的「已允许」，权限被拒时也是这句，等于骗人；改成按真实状态显示 */
  function permissionRow() {
    var st = GZ.memo.notifyState ? GZ.memo.notifyState() : { native: false };
    if (!st.native) {
      return '<div class="sw"><span class="icb">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="b"><div class="t">通知权限</div><div class="s">浏览器预览不发系统通知；App 里由系统授予</div></div>' +
        '<span class="badge b-neutral">预览</span></div>';
    }
    if (st.ok) {
      return '<div class="sw"><span class="icb">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="b"><div class="t">通知权限</div><div class="s">已允许 · 「事项提醒」「今日待办」两个渠道都在用</div></div>' +
        '<span class="badge b-ok">已允许</span></div>';
    }
    return '<a class="sw" href="javascript:void 0" data-act="open-notify-settings" style="text-decoration:none">' +
      '<span class="icb icb--warn">' + U.ic('bell', 'ic--18') + '</span>' +
      '<div class="b"><div class="t">通知权限未开启</div><div class="s">到点不会有系统通知，点这里按步骤开启</div></div>' +
      '<span class="badge b-accent">未允许</span></a>';
  }

  /* 提醒守护：前台常驻一条静音通知。开关存在原生 SharedPreferences，浏览器预览不显示。 */
  function guardRow() {
    var br = window.AndroidBridge;
    if (!br || !br.memoGuardGet) return '';
    var on = true;
    try { on = !!br.memoGuardGet(); } catch (e) {}
    return sw('lock', 'icb--warn', '提醒守护（常驻通知）',
      '有未到点提醒时常驻一条静音通知，息屏 / 清理后台后更不容易被系统清掉',
      'toggle-memo-guard', on);
  }

  /* 权限被关时只做一件事：打开系统通知设置，不弹自定义引导、不在别处反复提示 */
  GZ.action('open-notify-settings', function () {
    if (!GZ.memo.openNotifySettings()) U.toast('请到系统设置 → 应用 → 工账 → 通知里允许', 'err');
  });

  GZ.action('toggle-memo-guard', function (el) {
    var br = window.AndroidBridge;
    if (!br || !br.memoGuardSet) { U.toast('当前环境不支持常驻通知', 'err'); return; }
    var on = el.getAttribute('aria-checked') !== 'true';
    var ok = false;
    try { ok = !!br.memoGuardSet(on); } catch (e) {}
    if (on && !ok) { U.toast('常驻通知没能开启，请检查通知权限', 'err'); return; }
    U.toast(on ? '已开启提醒守护：通知栏会常驻一条静音通知' : '已关闭提醒守护');
    GZ.reload();
  });

  function sw(icon, tone, title, sub, act, on) {
    return '<div class="sw"><span class="icb ' + (tone || '') + '">' + U.ic(icon, 'ic--18') + '</span>' +
      '<div class="b"><div class="t">' + title + '</div><div class="s">' + sub + '</div></div>' +
      '<button type="button" class="switch' + (on ? ' switch--on' : '') + '" role="switch" aria-checked="' + !!on +
      '" data-act="' + act + '" aria-label="' + title + '"></button></div>';
  }

  /* 毛利预警的阈值行：少量预设值 + 分段控件，避免再开一个输入页 */
  function ruleRow(title, key, opts, cur, unit) {
    return '<div class="sw"><span class="icb">' + U.ic('gear', 'ic--18') + '</span>' +
      '<div class="b"><div class="t">' + title + '</div></div>' +
      '<div class="mini-seg">' + opts.map(function (v) {
        return '<a href="javascript:void 0" data-act="set-margin-rule" data-key="' + key + '" data-val="' + v +
          '" class="' + (cur === v ? 'on' : '') + '">' + v + unit + '</a>';
      }).join('') + '</div></div>';
  }

  GZ.action('toggle-daily', function (el) {
    var s = GZ.store.get().settings;
    s.dailyRemind = !s.dailyRemind; GZ.store.save();
    el.classList.toggle('switch--on', s.dailyRemind);
    el.setAttribute('aria-checked', s.dailyRemind);
  });

  /* ── GZ-RB-028 毛利预警规则 ── */
  GZ.action('toggle-margin-alert', function (el) {
    var s = GZ.store.get().settings;
    s.marginAlert = s.marginAlert || {};
    s.marginAlert.enabled = !s.marginAlert.enabled;
    GZ.store.save();
    el.classList.toggle('switch--on', s.marginAlert.enabled);
    el.setAttribute('aria-checked', s.marginAlert.enabled);
    U.toast(s.marginAlert.enabled ? '毛利预警已开启' : '毛利预警已关闭');
  });

  GZ.action('set-margin-rule', function (el) {
    var key = el.getAttribute('data-key');
    var val = Number(el.getAttribute('data-val'));
    if (!key || !isFinite(val)) return;
    var s = GZ.store.get().settings;
    s.marginAlert = s.marginAlert || {};
    s.marginAlert[key] = val;
    GZ.store.save();
    U.toast('已更新');
    GZ.reload();
  });

  GZ.action('set-cash-floor', function () {
    var s = GZ.store.get().settings;
    s.marginAlert = s.marginAlert || {};
    U.prompt({
      title: '可用现金安全垫（元）',
      desc: '可用资金低于这个数时，首页给出提醒。填 0 表示不提醒。',
      value: GZ.centsToInput(s.marginAlert.cashFloorCents || 0),
      placeholder: '如 5000'
    }).then(function (v) {
      if (v == null) return;
      s.marginAlert.cashFloorCents = GZ.parseYuan(v);
      GZ.store.save();
      U.toast('已保存');
      GZ.reload();
    });
  });
})(window);
