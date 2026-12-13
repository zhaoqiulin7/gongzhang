/* 提醒与后台运行：按机型给出白名单 / 自启动 / 省电设置步骤（P1-16）。
   能跳系统设置就跳；桥不可用或跳转失败时，停留在图文步骤，用户可手动照做。 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  var ROMS = [
    {
      id: 'mi', short: '小米', name: '小米 / 红米',
      rom: 'HyperOS / MIUI',
      steps: [
        ['允许自启动', '设置 → 应用设置 → 应用管理 → 工账 → 自启动'],
        ['省电策略设为无限制', '设置 → 应用设置 → 应用管理 → 工账 → 省电策略 → 无限制'],
        ['允许通知', '设置 → 通知与控制中心 → 工账 → 允许通知'],
        ['允许精确闹钟', '设置 → 应用设置 → 应用管理 → 工账 → 闹钟和提醒 → 允许（Android 14 及以上）']
      ]
    },
    {
      id: 'hw', short: '华为', name: '华为 / 荣耀',
      rom: 'HarmonyOS / EMUI',
      steps: [
        ['应用启动管理改手动', '设置 → 应用和服务 → 应用启动管理 → 工账：关闭自动管理，勾选自启动、关联启动、后台活动'],
        ['允许通知', '设置 → 通知 → 工账 → 允许通知'],
        ['保持后台连接', '设置 → 电池 → 更多电池设置 → 休眠时始终保持网络连接']
      ]
    },
    {
      id: 'oppo', short: 'OPPO', name: 'OPPO / 一加',
      rom: 'ColorOS',
      steps: [
        ['允许后台运行', '设置 → 电池 → 应用耗电管理 → 工账 → 允许后台运行'],
        ['允许自启动', '设置 → 应用管理 → 工账 → 自启动 / 关联启动'],
        ['允许通知', '设置 → 通知与状态栏 → 工账 → 允许通知']
      ]
    },
    {
      id: 'vivo', short: 'vivo', name: 'vivo / iQOO',
      rom: 'OriginOS',
      steps: [
        ['允许后台高耗电', '设置 → 电池 → 后台耗电管理 → 工账 → 允许后台高耗电'],
        ['允许自启动', '设置 → 应用管理 → 权限管理 → 自启动 → 工账'],
        ['允许通知', '设置 → 通知与状态栏 → 工账 → 允许通知']
      ]
    },
    {
      id: 'other', short: '其他', name: '其他 Android',
      rom: '原生 / 其他 ROM',
      steps: [
        ['电池不受限制', '设置 → 应用 → 工账 → 电池 → 不受限制'],
        ['允许通知', '设置 → 通知 → 工账 → 允许通知'],
        ['允许精确闹钟', '设置 → 应用 → 工账 → 闹钟和提醒 → 允许（Android 14 及以上）']
      ]
    }
  ];

  function detectRom() {
    var ua = (navigator.userAgent || '').toLowerCase();
    var brand = '';
    try {
      if (window.AndroidBridge && AndroidBridge.deviceBrand) brand = String(AndroidBridge.deviceBrand()).toLowerCase();
    } catch (e) {}
    var s = ua + ' ' + brand;
    if (/miui|xiaomi|redmi|hyperos|poco/.test(s)) return 'mi';
    if (/harmony|huawei|honor/.test(s)) return 'hw';
    if (/coloros|oppo|realme|oneplus/.test(s)) return 'oppo';
    if (/originos|vivo|iqoo/.test(s)) return 'vivo';
    return 'other';
  }

  var curRom = null;

  function romOf(id) {
    for (var i = 0; i < ROMS.length; i++) if (ROMS[i].id === id) return ROMS[i];
    return ROMS[0];
  }

  function exactAlarmPending() {
    var br = window.AndroidBridge;
    if (!br || !br.memoExactAlarmOk) return false;
    try { return !br.memoExactAlarmOk(); } catch (e) { return false; }
  }

  GZ.screen('reminder-help', {
    render: function () {
      if (!curRom) curRom = detectRom();
      var rom = romOf(curRom);
      var html = U.top({ title: '提醒不被拦截', back: true });
      html += '<main class="main main--withtab">' +
        '<p class="note" style="padding-top:var(--s4)">工账的提醒靠系统准时唤醒。国产系统默认会限制后台，' +
        '按下面 3–4 步把工账加入白名单，到期提醒才不会晚到或被吞掉。</p>' +
        '<div class="sec-hd" style="margin-top:var(--s4)"><div class="sec-t">选择你的手机</div></div>' +
        '<section class="card" style="padding:var(--s3) 0"><div class="cats" style="grid-template-columns:repeat(3,1fr)">' +
        ROMS.map(function (r) {
          return '<button class="cat' + (r.id === rom.id ? ' cat--on' : '') + '" type="button" data-act="rom-pick" data-arg="' + r.id + '">' + r.short + '</button>';
        }).join('') + '</div></section>' +
        '<div class="sec-hd" style="margin-top:var(--s4)"><div class="sec-t">' + GZ.esc(rom.rom) + '</div>' +
        '<span class="sec-meta">照做一次即可</span></div><section class="card">' +
        rom.steps.map(function (s, i) {
          return '<div class="switchrow" style="align-items:flex-start">' +
            '<span class="u-chip num" style="min-width:24px;justify-content:center">' + (i + 1) + '</span>' +
            '<div class="b"><div class="t">' + GZ.esc(s[0]) + '</div><div class="s">' + GZ.esc(s[1]) + '</div></div></div>';
        }).join('') + '</section>' +
        (exactAlarmPending()
          ? '<section class="card" style="margin-top:var(--s3)"><div class="switchrow"><span class="pi pi--warn">' + U.ic('bell', 'ic--18') + '</span>' +
            '<div class="b"><div class="t">精确到点提醒未开启</div><div class="s">未开启时通知可能晚几分钟，建议现在打开</div></div>' +
            '<button type="button" class="btn btn--sm btn--primary" data-act="memo-exact-alarm">去开启</button></div></section>'
          : '') +
        '<div style="padding:var(--s4) var(--s4) 0"><button type="button" class="btn btn--primary" style="width:100%" data-act="open-app-settings">打开系统设置</button></div>' +
        '<p class="note" style="text-align:center;padding:var(--s3) var(--s5) calc(24px + var(--safe-bottom));line-height:1.8">' +
        '跳不过去也不影响：按上面的路径手动设置即可。<br>部分机型系统更新后会重置，提醒又晚了再来这里看一次。</p>' +
        '</main>';
      return { html: html, title: '提醒不被拦截' };
    }
  });

  GZ.action('rom-pick', function (el) {
    var id = el.getAttribute('data-arg');
    if (!id || id === curRom) return;
    curRom = id;
    GZ.reload();
  });

  GZ.action('open-app-settings', function () {
    var br = window.AndroidBridge;
    if (br && br.openAppSettings) {
      try { br.openAppSettings(); return; } catch (e) {}
    }
    U.toast('当前版本无法直接跳转，请按上方路径手动设置', 'err');
  });
})(window);
