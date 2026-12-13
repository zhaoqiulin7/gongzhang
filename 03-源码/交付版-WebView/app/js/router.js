/* 工账 · 路由与全局交互
   hash 路由：#/home、#/ledger?month=2025-05、#/project/pj1 ...
   屏幕与动作的注册表在 ui.js（先于各屏脚本加载）。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};

  GZ.parse = function () {
    var h = location.hash || '';
    if (h.indexOf('#/') === 0) h = h.slice(2);
    else if (h.indexOf('#') === 0) h = h.slice(1);
    if (!h) {
      /* 直接以路径访问（开发服务器 / 预览器）：/ledger?month=2025-05 */
      var pn = location.pathname.replace(/^\/+|\/+$/g, '');
      if (pn && pn !== 'index.html' && pn.indexOf('.') < 0) {
        h = pn + (location.search || '');
      }
    }
    if (!h) h = 'home';
    var qi = h.indexOf('?');
    var path = qi >= 0 ? h.slice(0, qi) : h;
    var qs = qi >= 0 ? h.slice(qi + 1) : '';
    var query = {};
    qs.split('&').forEach(function (kv) {
      if (!kv) return;
      var p = kv.split('=');
      query[decodeURIComponent(p[0])] = decodeURIComponent((p[1] || '').replace(/\+/g, ' '));
    });
    return { path: path, seg: path.split('/').filter(Boolean), query: query };
  };

  function cleanPath(p) {
    return String(p || '').replace(/^#?\/*/, '') || 'home';
  }
  GZ._stack = [];
  GZ.remember = function () {
    var cur = cleanPath(location.hash);
    if (!cur || cur === 'unlock' || cur === 'login' || cur === 'forget') return;
    if (GZ._stack[GZ._stack.length - 1] !== cur) GZ._stack.push(cur);
  };
  GZ.back = function () {
    var sh = document.getElementById('gz-sheet');
    if (sh && !sh.hidden) { GZ.ui.closeSheet(); return true; }
    GZ.ui.closeSheet();
    var prev = GZ._stack.pop();
    if (prev) { GZ.go(prev, true); return true; }
    var cur = cleanPath(location.hash);
    if (cur !== 'home' && cur !== '') { GZ.go('home', true); return true; }
    if (window.AndroidBridge && AndroidBridge.exitApp) { AndroidBridge.exitApp(); return true; }
    if (history.length > 1) { history.back(); return true; }
    return false;
  };

  GZ.go = function (path, replace) {
    var target = '#/' + String(path).replace(/^#?\/*/, '');
    if (replace) history.replaceState(null, '', target);
    else { GZ.remember(); location.hash = target; }
    if (replace) GZ.render();
  };
  GZ.reload = function () { GZ.render(); };

  /* 主题应用：手动 dark/light 照旧；未手动设置(theme=null)时实时跟随系统深色。
     旧库迁移前 theme.js 可能读到过期的 'light'，这里重新判定并纠正。
     matchMedia 优先；Android 9 / WebView 91 下它可能不反映 uimode，回退原生桥。 */
  function prefersDark() {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return true;
    try {
      if (window.AndroidBridge && window.AndroidBridge.isSystemDark && window.AndroidBridge.isSystemDark()) return true;
    } catch (e) {}
    return false;
  }
  function applyTheme(h, st) {
    if (st.theme === 'dark') h.setAttribute('data-theme', 'dark');
    else if (st.theme === 'light') h.removeAttribute('data-theme');
    else if (prefersDark()) h.setAttribute('data-theme', 'dark');
    else h.removeAttribute('data-theme');
  }

  var lastPath = null;
  GZ.render = function () {
    var ctx = GZ.parse();
    var st0 = GZ.store.get().settings || {};
    /* GZ-RB-035：渲染期只判断「是否解锁过」，不再用「距解锁时刻 60 秒」判定。
       旧实现会让用户正常使用 60 秒后任意一次切屏就被踢回锁屏；
       超时重锁改为只在离开应用后再次回到前台时判断（见 GZ.onAppResume）。 */
    var unlocked = false;
    try { unlocked = sessionStorage.getItem('gz.unlocked') === '1'; } catch (e) {}
    if (st0.lock && !unlocked && ctx.path !== 'unlock' && ctx.path !== 'login' && ctx.path !== 'forget') {
      location.replace('#/unlock');
      return;
    }
    /* 云备份入口隐藏（本期不接后端，也不再提供空页）；旧深链统一回数据与备份 */
    if (ctx.path === 'cloud' || ctx.path === 'cloud-restore') {
      location.replace('#/data-hub');
      return;
    }
    /* UX-205：display-hub 与「设置」页重复，统一收敛到设置（功能更全） */
    if (ctx.path === 'display-hub') {
      location.replace('#/settings');
      return;
    }
    var name = ctx.seg[0] || 'home';
    var def = GZ.screens[name] || GZ.screens.home;
    if (!GZ.screens[name]) { ctx.seg = ['home']; name = 'home'; }
    var out;
    try {
      out = def.render(ctx) || {};
    } catch (e) {
      console.error(e);
      out = { html: GZ.ui.top({ title: '页面出错', back: true }) + '<main class="main"><div class="card"><div class="empty"><p class="empty-t">这一页没打开</p><p class="empty-s">' + GZ.esc(e.message) + '</p></div></div></main>' };
    }
    var state = out.state || ctx.query.state || 'default';
    var html = document.documentElement;
    html.setAttribute('data-state', state);
    if (out.pin) {
      html.setAttribute('data-pin', 'fixed');
      html.removeAttribute('data-theme');
      html.removeAttribute('data-wall');
    } else {
      html.removeAttribute('data-pin');
      var st = GZ.store.get().settings || {};
      applyTheme(html, st);
      if (st.wall) html.setAttribute('data-wall', '1'); else html.removeAttribute('data-wall');
    }
    var app = document.getElementById('app');
    app.innerHTML = out.html;
    /* 图标全部内联 SVG（不依赖 mask），状态栏补时间与信号 */
    if (GZ.icons) {
      GZ.$$('.statusbar', app).forEach(function (el) { if (!el.innerHTML.trim()) el.innerHTML = GZ.icons.statusbar(); });
      GZ.icons.hydrate(app);
    }
    if (out.title) document.title = out.title + ' · 工账';

    /* 二级页保留底部主导航；任务型页面（登录/解锁/记一笔/结算单）不显示 */
    var oldBar = document.querySelector('.gtab');
    if (oldBar) oldBar.parentNode.removeChild(oldBar);
    document.body.classList.remove('has-gtab');
    app.classList.remove('has-gtab');
    var full = { login: 1, unlock: 1, forget: 1, entry: 1, 'memo-form': 1, settlement: 1, pickers: 1 };
    if (!full[name] && !app.querySelector('.tabbar') && !app.querySelector('.actionbar')) {
      var active = name === 'home' || name === 'ledger' || name === 'projects' || name === 'recon' || name === 'profile'
        ? name
        : (name === 'memo') ? 'home'
        : (name.indexOf('project') === 0 || name.indexOf('pricebook') === 0) ? 'projects'
        : (name === 'txn' || name === 'search') ? 'ledger'
        : 'profile';
      var gbar = document.createElement('div');
      gbar.className = 'gtab';
      gbar.innerHTML = GZ.ui.tabbar(active, { fab: name !== 'memo' });
      document.body.appendChild(gbar);
      document.body.classList.add('has-gtab');
      app.classList.add('has-gtab');
      var mn = app.querySelector('main');
      if (mn) {
        /* 底部留白要盖住 tabbar，有悬挂“记一笔”按钮时再加 66px，避免遮挡末行 */
        var padBottom = app.querySelector('.dock') ? 166 : 86;
        if (gbar.querySelector('.fab')) padBottom += 66;
        mn.style.paddingBottom = 'calc(' + padBottom + 'px + var(--safe-bottom))';
      }
    }

    /* 状态栏改成真机系统状态栏，只设置颜色与图标深浅 */
    if (window.AndroidBridge && AndroidBridge.setStatusBar) {
      document.documentElement.setAttribute('data-native', '1');
      /* Android 15+：全屏绘制，用页面占位预留状态栏高度（GZ-RB-003） */
      try {
        var sdk = AndroidBridge.sdkInt ? AndroidBridge.sdkInt() : 0;
        if (sdk >= 35) {
          document.documentElement.setAttribute('data-edge', '1');
          var px = AndroidBridge.statusBarHeightPx ? AndroidBridge.statusBarHeightPx() : 0;
          if (px > 0) document.documentElement.style.setProperty('--statusbar-h', (px / (window.devicePixelRatio || 1)) + 'px');
        }
      } catch (e) {}
      var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      var isGreen = !!out.pin || name === 'home' || name === 'profile';
      var barColor = isDark ? '#132420' : (isGreen ? '#1E4A38' : '#FDFAF3');
      try { AndroidBridge.setStatusBar(barColor, !isDark && !isGreen); } catch (e) {}
    }

    if (def.mount) { try { def.mount(ctx); } catch (e) { console.error(e); } }
    /* 分段加载「加载更多」后保持滚动位置，避免每次追加内容跳回顶部 */
    if (GZ._keepScrollNext) { out.keepScroll = true; GZ._keepScrollNext = false; }
    if (!out.keepScroll) window.scrollTo(0, 0);
    /* 页面入场：切页时重置动画 */
    app.classList.remove('page-in');
    void app.offsetWidth;
    app.classList.add('page-in');
    lastPath = ctx.path;
    GZ.scheduleTodoNotify();
  };

  /* GZ-RB-045：待办数量变化后立即上报；失败按 600ms 退避重试一次。
     原生仍按「日期+数量」去重，重复上报不会重复打扰。 */
  var _todoPushTimer = null;
  GZ.pushTodoNotify = function () {
    try {
      if (!window.AndroidBridge || !AndroidBridge.todoNotifyPush) return true;
      if (!GZ.domain || !GZ.store) return true;
      var todos = GZ.domain.todos();
      if (!todos.length) {
        window.AndroidBridge.todoNotifyPush(JSON.stringify({ count: 0, title: '今日待办', summary: '' }));
        return true;
      }
      var by = {};
      todos.forEach(function (t) { var k = t.badge || '待办'; by[k] = (by[k] || 0) + 1; });
      var parts = Object.keys(by).map(function (k) { return k + ' ' + by[k]; });
      var titles = todos.slice(0, 2).map(function (t) { return t.title; }).join('、');
      window.AndroidBridge.todoNotifyPush(JSON.stringify({
        count: todos.length,
        title: '今日待办',
        summary: parts.join(' · ') + (titles ? '；' + titles : '')
      }));
      return true;
    } catch (e) { return false; }
  };
  GZ.scheduleTodoNotify = function () {
    clearTimeout(_todoPushTimer);
    /* 渲染完成即报；桥未就绪或调用异常时 600ms 后重试一次 */
    if (!GZ.pushTodoNotify()) {
      _todoPushTimer = setTimeout(function () { GZ.pushTodoNotify(); }, 600);
    }
  };

  window.addEventListener('hashchange', function () {
    GZ.ui.closeSheet();
    GZ.render();
  });

  /* UX-306：悬浮「记一笔」向下滚动时缩成 44px，向上或回顶恢复；
     仍避免遮挡内容，但不再整体消失。回滚：把 .fab--sm 换回 .fab--away。 */
  var _fabLastY = 0;
  window.addEventListener('scroll', function () {
    var fab = document.querySelector('.fab');
    if (!fab) return;
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var dy = y - _fabLastY;
    if (Math.abs(dy) < 4) return;
    _fabLastY = y;
    if (y <= 4 || dy < 0) fab.classList.remove('fab--sm');
    else fab.classList.add('fab--sm');
  }, { passive: true });

  document.addEventListener('click', function (e) {
    var navA = e.target.closest('a[href^="#/"]');
    if (navA && !e.metaKey && !e.ctrlKey && !e.shiftKey && navA.target !== '_blank') GZ.remember();
    var back = e.target.closest('[data-back]');
    if (back) {
      e.preventDefault();
      GZ.back();
      return;
    }
    var go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); GZ.go(go.getAttribute('data-go')); return; }
    var actEl = e.target.closest('[data-act]');
    if (actEl) {
      var name = actEl.getAttribute('data-act');
      if (GZ.actions[name]) {
        e.preventDefault();
        try { GZ.actions[name](actEl, e); } catch (err) { console.error(err); GZ.ui.toast('操作失败：' + err.message, 'err'); }
        return;
      }
    }
    if (e.target.closest('.eye-toggle')) { e.preventDefault(); GZ.ui.privacyToggle(); return; }
    if (e.target.closest('.num') && document.documentElement.getAttribute('data-privacy') === '1') GZ.ui.peek();
  });

  /* GZ-RB-027 / GZ-RB-035 前后台切换：只在「离开应用超过 60 秒后回到前台」时重新上锁。
     离开时刻记在 sessionStorage.gz.hiddenAt；正常页面切换、键盘弹出、选照片都不会触发。 */
  var RELOCK_MS = 60000;
  GZ.onAppPause = function () {
    try { sessionStorage.setItem('gz.hiddenAt', String(Date.now())); } catch (e) {}
  };
  GZ.onAppResume = function () {
    if (GZ.memo) { try { GZ.memo.sync(); } catch (e) {} }
    try {
      var st = GZ.store.get().settings || {};
      if (!st.lock) return;
      if (sessionStorage.getItem('gz.unlocked') !== '1') { location.replace('#/unlock'); return; }
      var hid = parseInt(sessionStorage.getItem('gz.hiddenAt') || '0', 10);
      sessionStorage.removeItem('gz.hiddenAt');
      if (hid && (Date.now() - hid) >= RELOCK_MS) {
        sessionStorage.removeItem('gz.unlocked');
        sessionStorage.removeItem('gz.unlockedAt');
        location.replace('#/unlock');
      }
    } catch (e) {}
  };
  /* 原生桥之外的双保险：WebView 内直接监听页面可见性（原生 onPause/onResume 已覆盖时幂等） */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) GZ.onAppPause();
    else GZ.onAppResume();
  });

  /* 启动：恢复显示设置 */
  GZ.boot = function () {
    var st = GZ.store.get().settings || {};
    var h = document.documentElement;
    if (/[?&]noanim=1/.test(location.search)) h.classList.add('no-anim');
    /* 手动主题优先；未手动设置(theme=null)时由 applyTheme 实时跟随系统深色 */
    applyTheme(h, st);
    if (st.wall) h.setAttribute('data-wall', '1'); else h.removeAttribute('data-wall');
    h.setAttribute('data-privacy', st.privacy ? '1' : '0');
    if (st.fontSize && st.fontSize !== 1) h.style.setProperty('--font-scale', st.fontSize);
    /* GZ-RB-027：旧版明文 PIN 的哈希补算（异步、幂等，不阻断首屏渲染） */
    if (GZ.store.resolveLegacyPin) {
      try { GZ.store.resolveLegacyPin(); } catch (e) {}
    }
    if (GZ.memo) {
      try { GZ.memo.sync(); } catch (e) {}
      try { GZ.memo.startFallback(); } catch (e) {}
      try { GZ.memo.noticeDue(); } catch (e) {}
    }
    GZ.render();
  };
})(window);

/* 屏幕左缘侧滑：只回上一页，不参与页面内横向操作 */
(function () {
  var sx = 0, sy = 0, active = false;
  document.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) return;
    var t = e.touches[0];
    var sheet = document.getElementById('gz-sheet');
    active = !(sheet && !sheet.hidden) && t.clientX <= 28;
    if (active) { sx = t.clientX; sy = t.clientY; }
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (!active) return;
    active = false;
    var t = e.changedTouches[0];
    var dx = t.clientX - sx, dy = Math.abs(t.clientY - sy);
    var cur = (location.hash || '#/home').replace(/^#\//, '').split('?')[0];
    if (dx >= 64 && dy <= 48 && cur && cur !== 'home') GZ.back();
  }, { passive: true });
})();

GZ.ready(GZ.boot);





