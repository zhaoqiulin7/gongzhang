/* 工账 · 共用界面部件（页头 / 标签栏 / 徽标 / 提示 / 浮层 / 空状态） */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  var U = GZ.ui = {};

  /* 屏幕与动作注册表（必须先于各屏脚本存在） */
  GZ.screens = GZ.screens || {};
  GZ.actions = GZ.actions || {};
  GZ.screen = function (name, def) { GZ.screens[name] = def; };
  GZ.action = function (name, fn) { GZ.actions[name] = fn; };

  U.ic = function (name, cls) {
    return '<i class="ic ' + (cls || '') + ' ic-' + name + '"></i>';
  };

  U.top = function (o) {
    o = o || {};
    var variant = o.variant || 'paper';
    var back = o.back ? '<button class="back" type="button" data-back aria-label="返回">' + U.ic('back', 'ic--24') + '</button>' : '';
    var badge = o.badge ? '<span class="badge ' + (o.badge.cls || 'b-neutral') + ' b-lg">' + o.badge.text + '</span>' : '';
    return '<div class="top top--' + variant + '">' +
      '<div class="statusbar" aria-hidden="true"></div>' +
      '<header class="appbar">' + back +
      (o.sub ? '<div class="grow"><h1>' + GZ.esc(o.title || '') + '</h1><div class="appsub">' + GZ.esc(o.sub) + '</div></div>' : '<h1>' + GZ.esc(o.title || '') + '</h1>') + badge +
      (o.right ? '<div class="appbar-r">' + o.right + '</div>' : '') +
      '</header></div>';
  };

  U.tabbar = function (active, opts) {
    opts = opts || {};
    var todos = GZ.store ? GZ.domain.todos().length : 0;
    var tabs = [
      ['home', '首页', 'home'],
      ['memo', '记事', 'memo'],
      ['projects', '项目', 'pj'],
      ['recon', '对账', 'rec'],
      ['profile', '我的', 'me']
    ];
    var showFab = opts.fab === true;
    return '<nav class="tabbar" aria-label="主导航">' + tabs.map(function (t) {
      var on = active === t[0] ? ' on' : '';
      var icoKey = { home: 'home', memo: 'book', pj: 'projects', rec: 'recon', me: 'me' }[t[2]];
      var onKey = GZ.icons.P[icoKey + '-on'] ? icoKey + '-on' : icoKey;
      return '<a class="tab' + on + '" href="#/' + t[0] + '"' + (on ? ' aria-current="page"' : '') + '>' +
        GZ.icons.svg(icoKey, 23, 'tab-ico off') +
        GZ.icons.svg(onKey, 23, 'tab-ico on') +
        (t[0] === 'recon' && todos ? '<span class="tab-badge num">' + todos + '</span>' : '') +
        '<span class="tab-lb">' + t[1] + '</span></a>';
    }).join('') + (showFab ?
      '<a class="fab" href="#/entry?type=expense" aria-label="记一笔">' + GZ.icons.svg('fab', 24, 'fab-ico') + '</a>' : '') +
      '</nav>';
  };

  U.dock = function (active) {
    /* dock 只包 tabbar；流水/搜索不属于独立 Tab，统一高亮首页 */
    if (active === 'ledger' || active === 'search' || active === 'txn') active = 'home';
    return '<div class="dock">' + U.tabbar(active) + '</div>';
  };

  U.actionbar = function (html) { return '<div class="actionbar">' + html + '</div>'; };
  U.btn = function (label, opts) {
    opts = opts || {};
    var cls = 'btn' + (opts.primary ? ' btn--primary' : opts.ghost ? ' btn--ghost' : '');
    var tag = opts.href ? 'a' : 'button';
    var attr = opts.href ? ' href="' + opts.href + '"' : ' type="button"';
    if (opts.act) attr += ' data-act="' + opts.act + '"';
    if (opts.arg != null) attr += ' data-arg="' + GZ.esc(opts.arg) + '"';
    if (opts.id) attr += ' id="' + opts.id + '"';
    if (opts.disabled) attr += ' disabled';
    return '<' + tag + ' class="' + cls + '"' + attr + '>' + (opts.icon ? U.ic(opts.icon, 'ic--18') : '') + label + '</' + tag + '>';
  };

  U.badge = function (text, cls) { return '<span class="badge ' + (cls || 'b-neutral') + '">' + text + '</span>'; };

  U.txnBadge = function (t, mode) {
    if (t.type === 'TRANSFER') return U.badge('调账', 'b-transfer');
    if (t.review_state === 'PENDING') return U.badge('待确认', 'b-warn');
    if (t.settle_state === 'SETTLED') return U.badge(t.type === 'INCOME' ? '已结清' : '已结清', 'b-ok');
    if (mode === 'todo') {
      var today = GZ.store.today();
      var d = t.due_on ? GZ.diffDays(today, t.due_on) : 0;
      if (d >= 2) return U.badge('已逾期', 'b-accent');
      return U.badge('待付款', 'b-warn');
    }
    return U.badge(t.type === 'INCOME' ? '待收' : '未结清', 'b-warn');
  };

  U.empty = function (icon, title, desc, action) {
    var ekey = icon.indexOf('e-') === 0 ? icon.slice(2) : icon;
    return '<div class="empty"><i class="ic ic-e-' + ekey + ' empty-ico"></i>' +
      '<p class="empty-t">' + title + '</p>' +
      (desc ? '<p class="empty-s">' + desc + '</p>' : '') +
      (action ? action : '') + '</div>';
  };

  U.toast = function (msg, kind) {
    var el = document.getElementById('gz-toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'gz-toast on' + (kind === 'err' ? ' err' : '');
    clearTimeout(U._tt);
    U._tt = setTimeout(function () { el.className = 'gz-toast' + (kind === 'err' ? ' err' : ''); }, 2200);
  };

  /* UX-502：可复用的进度浮层，供导入备份等长任务分阶段更新 */
  U.taskProgress = function (title) {
    var el = document.getElementById('gz-progress');
    if (!el) {
      el = document.createElement('div');
      el.id = 'gz-progress';
      el.className = 'prg';
      document.body.appendChild(el);
    }
    el.hidden = false;
    el.innerHTML = '<div class="prg-card" role="dialog" aria-modal="true">' +
      '<div class="prg-t">' + GZ.esc(title || '处理中') + '</div>' +
      '<div class="prg-s">请勿退出应用</div>' +
      '<div class="prg-bar"><i></i></div><div class="prg-p num">0%</div></div>';
    function set(pct, sub) {
      var i = el.querySelector('.prg-bar i'), t = el.querySelector('.prg-p'), s2 = el.querySelector('.prg-s');
      if (i) i.style.width = Math.max(0, Math.min(100, pct)) + '%';
      if (t) t.textContent = Math.round(pct) + '%';
      if (s2 && sub) s2.textContent = sub;
    }
    set(5);
    return { set: set, done: function () { el.hidden = true; el.innerHTML = ''; } };
  };

  U.closeSheet = function () {
    var w = document.getElementById('gz-sheet');
    if (w) { w.hidden = true; w.innerHTML = ''; }
  };

  U.sheet = function (o) {
    var w = document.getElementById('gz-sheet');
    var acts = (o.actions || []).map(function (a) {
      return '<button type="button" class="btn ' + (a.cls || '') + '" data-sheet-act="' + a.key + '">' + a.label + '</button>';
    }).join('');
    w.innerHTML = '<div class="gz-sheet" role="dialog" aria-modal="true">' +
      '<h3>' + o.title + '</h3>' + (o.desc ? '<p>' + o.desc + '</p>' : '') +
      (o.body || '') + (acts ? '<div class="gz-sheet-act">' + acts + '</div>' : '') + '</div>';
    w.hidden = false;
    w.onclick = function (e) {
      if (e.target === w) { U.closeSheet(); if (o.dismiss) o.dismiss(); return; }
      var b = e.target.closest('[data-sheet-act]');
      if (!b) return;
      var key = b.getAttribute('data-sheet-act');
      var act = (o.actions || []).filter(function (a) { return a.key === key; })[0];
      if (act && act.run) {
        /* 先执行，再关弹层：prompt 需要从输入框取值。
           GZ-RB-028c：run 返回 'keepOpen' 时不关闭——用于「删除」这类要在弹层里
           再叠一层确认框的场景，否则新弹层会被这里的 closeSheet 立刻清空。 */
        var keep = act.run();
        if (keep !== 'keepOpen') U.closeSheet();
      } else {
        U.closeSheet();
        if (o.onAction) o.onAction(key);
      }
    };
  };

  U.confirm = function (o) {
    return new Promise(function (resolve) {
      U.sheet({
        title: o.title || '确认操作',
        desc: o.desc || '',
        body: o.body || '',
        actions: [
          { key: 'no', label: o.cancel || '取消', cls: 'btn--ghost', run: function () { resolve(false); } },
          { key: 'yes', label: o.ok || '确定', cls: o.danger ? 'danger' : 'ok', run: function () { resolve(true); } }
        ],
        dismiss: function () { resolve(false); }
      });
    });
  };

  U.prompt = function (o) {
    return new Promise(function (resolve) {
      U.sheet({
        title: o.title || '输入',
        desc: o.desc || '',
        body: '<div class="field" style="margin-top:14px"><input class="inp" id="gz-prompt-inp" placeholder="' +
          GZ.esc(o.placeholder || '') + '" value="' + GZ.esc(o.value || '') + '" autocomplete="off"></div>',
        actions: [
          { key: 'no', label: '取消', cls: 'btn--ghost', run: function () { resolve(null); } },
          {
            key: 'yes', label: o.ok || '确定', cls: 'ok', run: function () {
              var v = document.getElementById('gz-prompt-inp');
              resolve(v ? v.value : '');
            }
          }
        ],
        dismiss: function () { resolve(null); }
      });
      setTimeout(function () {
        var v = document.getElementById('gz-prompt-inp');
        if (v) {
          v.focus(); v.select();
          /* GZ-RB-017 键盘弹出后把输入框滚到可见区；回滚：删除 scrollIntoView 调用 */
          setTimeout(function () { try { v.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }, 320);
        }
      }, 60);
    });
  };

  /* 金额隐私：点一下临时显示 3 秒 */
  U.peek = function () {
    if (document.documentElement.getAttribute('data-privacy') !== '1') return;
    var h = document.documentElement;
    h.setAttribute('data-peek', '1');
    clearTimeout(U._pk);
    U._pk = setTimeout(function () { h.removeAttribute('data-peek'); }, 3000);
  };

  U.privacyToggle = function () {
    var on = document.documentElement.getAttribute('data-privacy') === '1';
    var db = GZ.store.get();
    db.settings.privacy = !on;
    GZ.store.save();
    U.applyPrivacy(db.settings.privacy);
    U.toast(db.settings.privacy ? '已开启金额隐私' : '已显示金额');
  };

  U.applyPrivacy = function (on) {
    document.documentElement.setAttribute('data-privacy', on ? '1' : '0');
    try { localStorage.setItem('gz.privacy', JSON.stringify(!!on)); } catch (e) {}
    U.peek();
  };

  U.eyetoggle = function () {
    return '<label class="eye-toggle" data-act="privacy" role="button" aria-label="金额隐私">' +
      U.ic('eye', 'ic--14 ic-on') + U.ic('eye-off', 'ic--14 ic-off') + '</label>';
  };

  U.iconTile = function (text, tone) {
    return '<span class="row-ico ' + (tone || '') + '">' + GZ.esc(text) + '</span>';
  };

  U.progress = function (ratio) {
    return '<div class="prog"><span style="width:' + Math.round(ratio * 100) + '%"></span></div>';
  };
  U.viewPhoto = function (src, title) {
    if (!src) { U.toast('暂无凭证照片', 'err'); return; }
    U.sheet({
      title: title || '凭证照片',
      body: '<div class="vouch-view" style="overflow:hidden;touch-action:none"><img src="' + src + '" alt="凭证照片" style="transform-origin:center center;transition:transform .12s ease"></div>',
      actions: [{ key: 'close', label: '关闭' }]
    });
    /* GZ-RB-005 双击放大/还原，放大后可拖动；回滚：删除本段 */
    setTimeout(function () {
      var wrap = document.querySelector('.vouch-view');
      if (!wrap) return;
      var img = wrap.querySelector('img'), scale = 1, tx = 0, ty = 0;
      function apply() { img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')'; }
      var lastTap = 0;
      wrap.addEventListener('click', function () {
        var now = Date.now();
        if (now - lastTap < 300) {
          scale = scale > 1 ? 1 : 2;
          if (scale === 1) { tx = 0; ty = 0; }
          apply();
        }
        lastTap = now;
      });
      var sx = 0, sy = 0, ox = 0, oy = 0, drag = false;
      wrap.addEventListener('pointerdown', function (e) {
        if (scale <= 1) return;
        drag = true; sx = e.clientX; sy = e.clientY; ox = tx; oy = ty;
        try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
      });
      wrap.addEventListener('pointermove', function (e) {
        if (!drag) return;
        tx = ox + (e.clientX - sx); ty = oy + (e.clientY - sy); apply();
      });
      wrap.addEventListener('pointerup', function () { drag = false; });
      wrap.addEventListener('pointercancel', function () { drag = false; });
    }, 80);
  };

  /* GZ-RB-034：软键盘弹出后把聚焦输入框滚进可视区。
     Android WebView 的 layout viewport 不随键盘缩小（innerHeight 不变），
     但 visualViewport.height 会缩小；按两者差值上移页面，避免输入框被键盘压住。
     说明：弹层内的输入框由 .gz-sheet 自身滚动与固定定位负责，这里只处理文档内表单。 */
  (function () {
    var last = null;
    function syncKb() {
      var vv = window.visualViewport;
      var kb = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      document.documentElement.style.setProperty('--kb', kb + 'px');
      return kb;
    }
    function keepVisible() {
      syncKb();
      if (!last || !document.contains(last)) return;
      var vv = window.visualViewport;
      var limit = (vv ? vv.height : window.innerHeight) - 12;
      var r = last.getBoundingClientRect();
      if (r.bottom > limit) {
        try { window.scrollBy(0, r.bottom - limit); } catch (e) {}
        r = last.getBoundingClientRect();
      }
      if (r.top < 8) {
        try { window.scrollBy(0, r.top - 8); } catch (e) {}
      }
    }
    document.addEventListener('focusin', function (e) {
      var t = e.target;
      if (!t || !/^(INPUT|TEXTAREA)$/.test(t.tagName)) return;
      if (t.type === 'file' || t.type === 'date') return;
      last = t;
      setTimeout(keepVisible, 320);
      setTimeout(keepVisible, 650);
    });
    document.addEventListener('focusout', function () {
      last = null;
      setTimeout(function () {
        var vv = window.visualViewport;
        if (!vv || vv.height >= window.innerHeight - 20) {
          document.documentElement.style.setProperty('--kb', '0px');
        }
      }, 200);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () { setTimeout(keepVisible, 60); });
    }
  })();

})(window);

