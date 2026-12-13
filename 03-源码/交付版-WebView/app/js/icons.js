/* 工账 · 专属图标集（24×24 网格 / 线宽 1.8 / 圆端）
   参考 D:\workbuddy工作文件\工账\参考\UI 的深松绿、几何线性风格；
   全部内联 SVG，不依赖 CSS mask，WebView / 浏览器一致显示。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  var P = {
    back: '<path d="M15.5 4.5 8 12l7.5 7.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4.5 19.5h4L19 9l-4-4L4.5 15.5z"/><path d="M13.5 6.5l4 4"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.3 15.3 20 20"/>',
    bell: '<path d="M6 16.8h12l-1.6-2.6V11a4.4 4.4 0 0 0-8.8 0v3.2z"/><path d="M10 19.6a2 2 0 0 0 4 0"/>',
    eye: '<path d="M2.8 12S6.2 6.2 12 6.2 21.2 12 21.2 12 17.8 17.8 12 17.8 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>',
    'eye-off': '<path d="M4 4l16 16"/><path d="M9.4 6.6A9.7 9.7 0 0 1 12 6.2c5.8 0 9.2 5.8 9.2 5.8a16 16 0 0 1-2.7 3.3"/><path d="M6.4 8.2A16 16 0 0 0 2.8 12S6.2 17.8 12 17.8c1 0 1.9-.2 2.8-.5"/><path d="M10.2 10.4a2.8 2.8 0 0 0 3.6 3.7"/>',
    'check': '<path d="M5 12.6l4.4 4.4L19 7.4"/>',
    'check-circle': '<circle cx="12" cy="12" r="8.5"/><path d="M8.2 12.3l2.6 2.6 5-5.4"/>',
    chl: '<path d="M14 5.5 7.5 12 14 18.5"/>',
    chr: '<path d="M10 5.5 16.5 12 10 18.5"/>',
    'chr-s': '<path d="M10 5.5 16.5 12 10 18.5"/>',
    chd: '<path d="M5.5 9.5 12 16l6.5-6.5"/>',
    arr: '<path d="M4 12h15"/><path d="M13.5 6.5 20 12l-6.5 5.5"/>',
    arl: '<path d="M20 12H5"/><path d="M10.5 6.5 4 12l6.5 5.5"/>',
    phone: '<path d="M6.4 3.5h3l1.4 4-2 1.4a11.6 11.6 0 0 0 6.3 6.3l1.4-2 4 1.4v3a1.9 1.9 0 0 1-2.1 1.9A16.4 16.4 0 0 1 4.5 5.6a1.9 1.9 0 0 1 1.9-2.1z"/>',
    gear: '<circle cx="12" cy="12" r="3.1"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/>',
    export: '<path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M4.5 13v6.5h15V13"/>',
    import: '<path d="M12 15V3"/><path d="M8 11l4 4 4-4"/><path d="M4.5 13v6.5h15V13"/>',
    copy: '<rect x="8" y="3.5" width="11.5" height="13" rx="2"/><path d="M15.5 20.5H6.5a2 2 0 0 1-2-2V8"/>',
    camera: '<rect x="3" y="6.5" width="18" height="13" rx="2.5"/><circle cx="12" cy="13" r="3.4"/><path d="M8.5 6.5 10 4h4l1.5 2.5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/>',
    book: '<path d="M5 4.5h10.5A3.5 3.5 0 0 1 19 8v12H8a3 3 0 0 1-3-3z"/><path d="M8 4.5V20M11 8h4M11 11h4"/>',
    project: '<path d="M3.5 7.5h6l2 2h9v9.5h-17z"/><path d="M3.5 7.5V5h6v2.5"/>',
    snaps: '<rect x="5" y="7" width="14" height="11" rx="2"/><path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4H18"/>',
    clear: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>',
    more: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
    fab: '<path d="M12 5v14M5 12h14"/>',
    me: '<circle cx="12" cy="8" r="3.6"/><path d="M4.8 20c0-3.6 3.2-6.2 7.2-6.2s7.2 2.6 7.2 6.2"/>',
    home: '<path d="M4 10.3 12 3.5l8 6.8V20h-5.5v-5.5h-5V20H4z"/>',
    ledger: '<path d="M4 6.5h16M4 12h16M4 17.5h10"/>',
    projects: '<path d="M3.5 7.5h6l2 2h9v9.5h-17z"/><path d="M3.5 7.5V5h6v2.5"/>',
    recon: '<path d="M12 3.5v17"/><path d="M4 7h16"/><path d="M7 7l-3.2 6.2h6.4z"/><path d="M17 7l-3.2 6.2h6.4z"/><path d="M8 20.5h8"/>',
    'home-on': '<path d="M4 10.3 12 3.5l8 6.8V20h-5.5v-5.5h-5V20H4z" fill="currentColor" stroke="none"/>',
    'ledger-on': '<path d="M4 6.5h16M4 12h16M4 17.5h10" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
    'projects-on': '<path d="M3.5 7.5h6l2 2h9v9.5h-17z" fill="currentColor" stroke="none"/>',
    'recon-on': '<path d="M12 3.5v17M4 7h16M7 7l-3.2 6.2h6.4zM17 7l-3.2 6.2h6.4z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>',
    'me-on': '<circle cx="12" cy="8" r="3.6" fill="currentColor" stroke="none"/><path d="M4.8 20c0-3.6 3.2-6.2 7.2-6.2s7.2 2.6 7.2 6.2z" fill="currentColor" stroke="none"/>',
    'book-on': '<path d="M5 4.5h10.5A3.5 3.5 0 0 1 19 8v12H8a3 3 0 0 1-3-3z" fill="currentColor" stroke="none"/>',
    trash: '<path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13"/>',
    print: '<path d="M7 8V3.5h10V8"/><rect x="4" y="8" width="16" height="7.5" rx="2"/><path d="M7 13h10v7.5H7z"/>',
    cloud: '<path d="M7 18.5a4.2 4.2 0 0 1-.5-8.4 5.5 5.5 0 0 1 10.7-1.4A3.8 3.8 0 0 1 19 18.5z"/>',
    template: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 9v11"/>',
    backspace: '<path d="M8.5 5h11A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-11L3 12z"/><path d="M11.5 9.5l5 5M16.5 9.5l-5 5"/>',
    trade: '<path d="M13.5 4.5l4 4-2.2 2.2-4-4z"/><path d="M12.2 7.6 4 15.8V20h4.2l8.2-8.2"/>',
    team: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><path d="M16 5.8a3 3 0 0 1 0 5.4M17 14.3c2 .6 3.5 2.3 3.5 4.7"/>',
    contacts: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><circle cx="12" cy="9" r="2.4"/><path d="M8 17c0-2.2 1.8-3.6 4-3.6s4 1.4 4 3.6"/>',
    wallet: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M16 14h2"/>',
    tags: '<path d="M3.5 4.5h7l10 10-6 6-10-10z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
    sun: '<circle cx="12" cy="12" r="3.6"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19"/>',
    moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5z"/>',
    font: '<path d="M4 19 9.2 5h1.6L16 19M6.2 14h7.2"/><path d="M18 9v10"/>',
    cloudDown: '<path d="M7 18.5a4.2 4.2 0 0 1-.5-8.4 5.5 5.5 0 0 1 10.7-1.4A3.8 3.8 0 0 1 19 18.5"/><path d="M12 12v6.5M9.5 16l2.5 2.5L14.5 16"/>',
    cloudUp: '<path d="M7 18.5a4.2 4.2 0 0 1-.5-8.4 5.5 5.5 0 0 1 10.7-1.4A3.8 3.8 0 0 1 19 18.5"/><path d="M12 18.5V12M9.5 14.5 12 12l2.5 2.5"/>',
    archive: '<path d="M4 7.5h16V20H4z"/><path d="M3 4h18v3.5H3z"/><path d="M9.5 11.5h5"/>',
    lock: '<rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/>',
  };
  var SB = {
    signal: '<rect x="0" y="7" width="3" height="5" rx="1"/><rect x="5" y="5" width="3" height="7" rx="1"/><rect x="10" y="2.5" width="3" height="9.5" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1" opacity=".35"/>',
    wifi: '<path d="M1.5 5.5a8.5 8.5 0 0 1 11 0M4 8.2a5 5 0 0 1 6 0M6.3 10.8a2 2 0 0 1 1.4 0"/><circle cx="7" cy="12" r="1" fill="currentColor" stroke="none"/>',
    battery: '<rect x="1" y="2.5" width="18" height="9" rx="2.5" fill="none"/><rect x="3" y="4.5" width="12" height="5" rx="1" fill="currentColor" stroke="none"/><path d="M21 5.5v3"/>'
  };

  function svg(name, size, cls, style) {
    var body = P[name];
    var fillNone = name.indexOf('-on') < 0 && name !== 'recon-on';
    var inner = '';
    if (!body) return '';
    if (name === 'recon-on') inner = body;
    else if (name.indexOf('-on') >= 0) inner = body;
    else inner = '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + body + '</g>';
    return '<svg class="ic-svg ' + (cls || '') + '" width="' + size + '" height="' + size +
      '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"' + (style ? ' style="' + style + '"' : '') + '>' + inner + '</svg>';
  }
  GZ.icons = { P: P, svg: svg };

  var SIZE = { 'ic--14': 14, 'ic--16': 16, 'ic--18': 18, 'ic--22': 22, 'ic--24': 24, 'ic--28': 28 };
  var ALIAS = {
    'e-project': 'project', 'e-clock': 'clock', 'e-book': 'book', 'e-snaps': 'snaps',
    'e-clear': 'clear', 'e-cal': 'calendar', 'tab-me': 'me', 'fab': 'fab', 'bs': 'backspace'
  };

  GZ.icons.hydrate = function (scope) {
    if (!scope) return;
    var list = scope.querySelectorAll('i.ic');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var classes = (el.getAttribute('class') || '').split(/\s+/);
      if (classes.indexOf('tab-ico') >= 0) continue;
      var name = null, size = 20;
      for (var j = 0; j < classes.length; j++) {
        var c = classes[j];
        if (SIZE[c]) size = SIZE[c];
        if (c === 'empty-ico') size = 72;
        if (c.indexOf('ic-') === 0 && c.indexOf('ic--') !== 0) name = c.slice(3);
      }
      if (!name) continue;
      var key = ALIAS[name] || name;
      if (!P[key]) continue;
      var extra = classes.filter(function (c) {
        return c !== 'ic' && c.indexOf('ic--') !== 0 && c !== 'ic-' + name && c !== 'empty-ico';
      }).join(' ');
      var out = svg(key, size, extra, el.getAttribute('style') || '');
      if (out) el.outerHTML = out;
    }
  };

  GZ.icons.statusbar = function () {
    return '<span class="sb-time">9:41</span><span class="sb-signal">' +
      '<svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor" aria-hidden="true">' + SB.signal + '</svg>' +
      '<svg width="15" height="12" viewBox="0 0 15 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true">' + SB.wifi + '</svg>' +
      '<svg width="23" height="12" viewBox="0 0 23 12" fill="none" stroke="currentColor" stroke-width="1.1" aria-hidden="true">' + SB.battery + '</svg>' +
      '</span>';
  };
})(window);
