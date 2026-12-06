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
        '<div class="s">固定字号，不受系统字体设置影响，金额不会被截断</div></div><span class="fontsize">固定 · 1.0×</span></div>' +
        sw('eye-off', '', '金额隐私', '首页与流水金额默认模糊，点眼睛才显示', 'toggle-privacy', !!s.privacy) +
        '</section>';
      html += '<div class="sec-hd"><div class="sec-t">提醒</div><span class="sec-meta">到期与逾期</span></div>';
      html += '<section class="card"><div class="sw"><span class="icb icb--warn">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="b"><div class="t">到期提前提醒</div><div class="s">节点款与未结款到期前，提前显示在首页待办</div></div>' +
        '<div class="mins">' + [3, 7, 15].map(function (d) {
          return '<a href="javascript:void 0" data-act="set-remind" data-arg="' + d + '" class="' + (s.remindDays === d ? 'on' : '') + '">' + d + ' 天</a>';
        }).join('') + '</div></div>' +
        '<div class="sw"><span class="icb">' + U.ic('bell', 'ic--18') + '</span><div class="b"><div class="t">通知权限</div>' +
        '<div class="s">已允许 · 渠道「款项到期提醒」开启</div></div><span class="badge b-ok">已允许</span></div>' +
        sw('e-clock', '', '每日记账提醒', '每天 20:30 提醒补记当天支出（默认关闭）', 'toggle-daily', !!s.dailyRemind) +
        '</section>';
          html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0 var(--s2);line-height:1.8">提醒依赖系统通知与后台权限；国产 ROM 可能延迟。<br>打开 App 时首页待办始终最新，不依赖通知。</p>';
      html += '</main>';
      return { html: html, title: '显示与提醒' };
    }
  });

  function sw(icon, tone, title, sub, act, on) {
    return '<div class="sw"><span class="icb ' + (tone || '') + '">' + U.ic(icon, 'ic--18') + '</span>' +
      '<div class="b"><div class="t">' + title + '</div><div class="s">' + sub + '</div></div>' +
      '<button type="button" class="switch' + (on ? ' switch--on' : '') + '" role="switch" aria-checked="' + !!on +
      '" data-act="' + act + '" aria-label="' + title + '"></button></div>';
  }

  GZ.action('toggle-daily', function (el) {
    var s = GZ.store.get().settings;
    s.dailyRemind = !s.dailyRemind; GZ.store.save();
    el.classList.toggle('switch--on', s.dailyRemind);
    el.setAttribute('aria-checked', s.dailyRemind);
  });
})(window);
