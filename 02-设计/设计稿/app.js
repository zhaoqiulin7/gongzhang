/* ============================================================
   工账 GONGZHANG · 交互脚本
   渐进增强：脚本失效时每屏仍是完整静态稿；所有能力都先检测钩子存在。
   ============================================================ */
(function () {
  'use strict';

  var doc = document, root = doc.documentElement;
  function $(s, r) { return (r || doc).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); }
  var reduce = false;
  try { reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* ── 存储（file:// 下 localStorage 可能不可用，退化为内存） ── */
  var mem = {};
  function get(k, d) {
    try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }
    catch (e) { return (k in mem) ? mem[k] : d; }
  }
  function set(k, v) {
    mem[k] = v;
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }

  /* ── 演示数据层：记一笔写进来的流水 / 高频记法 / 单据状态 ── */
  var Demo = {
    flows: function () { return get('gz.flows', []); },
    addFlow: function (f) { var a = Demo.flows(); a.unshift(f); set('gz.flows', a.slice(0, 30)); },
    recent: function () { return get('gz.recent', []); },
    addRecent: function (f) {
      var key = [f.cat, f.party, f.proj, f.acct].join('|');
      var a = Demo.recent().filter(function (x) { return x.key !== key; });
      a.unshift({ key: key, cat: f.cat, party: f.party, proj: f.proj, acct: f.acct, amt: f.amt, type: f.type, n: 1, t: Date.now() });
      if (a.length > 6) a = a.slice(0, 6);
      set('gz.recent', a);
    },
    bills: function () { return get('gz.bills', {}); },
    setBill: function (id, st) { var b = Demo.bills(); b[id] = st; set('gz.bills', b); },
    settled: function () { return get('gz.settled', []); },
    addSettled: function (k) { if (!k) return; var a = Demo.settled(); if (a.indexOf(k) < 0) { a.push(k); set('gz.settled', a); } },
    last: function () { return get('gz.last', null); },
    setLast: function (o) { set('gz.last', o); },
    clear: function () { set('gz.flows', []); set('gz.recent', []); set('gz.bills', {}); set('gz.settled', []); set('gz.last', null); }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  /* 地址栏 ?state= 也要生效（脱离画布直接打开时） */
  function applyStateFromUrl() {
    var st = null;
    try { st = new URLSearchParams(location.search).get('state'); } catch (e) { return; }
    if (!st) return;
    var meta = doc.querySelector('meta[name="dsh-states"]');
    var allowed = meta ? meta.getAttribute('content') || '' : '';
    if (!allowed || allowed.indexOf(st + ':') >= 0) root.setAttribute('data-state', st);
  }
  /* ── 触觉 ── */
  var hapticOn = get('gz.haptic', true);
  function haptic(ms) {
    if (!hapticOn || reduce) return;
    try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {}
  }

  /* ── 数字格式 ── */
  function fmt(n) {
    var neg = n < 0, a = Math.abs(n).toFixed(2).split('.');
    return (neg ? '-' : '') + a[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + a[1];
  }
  function toNum(s) { return parseFloat(String(s).replace(/[^\d.-]/g, '')) || 0; }

  function raf(fn) { return (window.requestAnimationFrame || function (f) { setTimeout(f, 16); })(fn); }

  function countTo(el, from, to, ms, prefix, suffix) {
    if (!el) return;
    ms = reduce ? 0 : (ms || 460);
    var t0 = null;
    prefix = prefix == null ? '' : prefix;
    suffix = suffix || '';
    if (!ms) { el.textContent = prefix + fmt(to) + suffix; return; }
    raf(function step(t) {
      if (t0 === null) t0 = t;
      var p = Math.min(1, (t - t0) / ms);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = prefix + fmt(from + (to - from) * e) + suffix;
      if (p < 1) raf(step);
    });
  }

  /* ── 轻提示 ── */
  var toastEl = null, toastTimer = 0;
  function toast(msg, kind) {
    if (!toastEl) {
      toastEl = doc.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      doc.body.appendChild(toastEl);
    }
    toastEl.className = 'toast toast--' + (kind || 'ok');
    toastEl.innerHTML = '<i class="ic ic--16 ' + (kind === 'warn' ? 'ic-bell' : 'ic-check') + '"></i><span>' + msg + '</span>';
    clearTimeout(toastTimer);
    raf(function () { toastEl.classList.add('is-in'); });
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-in'); }, 2000);
  }

  /* ── 全局按压触觉 ── */
  doc.addEventListener('pointerdown', function (e) {
    var t = e.target;
    if (t && t.closest && t.closest('a,button,label,.switch,.chip,.key,.tab,.fab,.tk,.todo,.flow,.prow,.cp-item,.seg-i,.mini-seg a')) haptic(6);
  }, true);

  /* ============================================================
     1. 主题 / 强光 / 金额隐私
     ============================================================ */
  function applyTheme(name) {
    if (name === 'dark') root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');
    set('gz.theme', name);
  }
  function applyWall(on) {
    if (on) root.setAttribute('data-wall', '1'); else root.removeAttribute('data-wall');
    set('gz.wall', !!on);
  }
  function applyPrivacy(on) {
    if (on) root.setAttribute('data-privacy', '1'); else root.removeAttribute('data-privacy');
    set('gz.privacy', !!on);
  }

  function initPrivacy() {
    var box = $('#hide-amt');
    if (!box) return;
    box.checked = root.hasAttribute('data-privacy');
    box.addEventListener('change', function () {
      var on = box.checked;
      applyPrivacy(on);
      haptic(12);
      toast(on ? '金额已隐藏，可再次点眼睛显示' : '金额已显示');
    });
  }

  /* 我的页开关：[data-toggle="theme|wall|haptic"] */
  function initToggles() {
    $$('[data-toggle]').forEach(function (el) {
      var key = el.getAttribute('data-toggle');
      var on = key === 'theme' ? get('gz.theme', 'light') === 'dark'
             : key === 'wall' ? get('gz.wall', false)
             : key === 'privacy' ? root.hasAttribute('data-privacy')
             : key === 'haptic' ? get('gz.haptic', true)
             : get('gz.' + key, true);
      var paint = function () {
        el.classList.toggle('switch--on', on);
        el.setAttribute('aria-checked', on ? 'true' : 'false');
      };
      paint();
      el.addEventListener('click', function () {
        on = !on;
        paint();
        haptic(10);
        if (key === 'theme') { applyTheme(on ? 'dark' : 'light'); toast(on ? '已切到深色模式' : '已切回浅色模式'); }
        if (key === 'wall') { applyWall(on); toast(on ? '高强对比已开启，工地强光下更清楚' : '已关闭高强对比'); }
        if (key === 'haptic') { hapticOn = on; set('gz.haptic', on); if (on) haptic(14); toast(on ? '触觉反馈已开启' : '触觉反馈已关闭'); }
        if (key === 'privacy') {
          applyPrivacy(on);
          var box = $('#hide-amt');
          if (box) box.checked = on;
          toast(on ? '全站金额已模糊显示' : '金额已恢复显示');
        }
        if (key !== 'theme' && key !== 'wall' && key !== 'haptic' && key !== 'privacy') { set('gz.' + key, on); toast(on ? '已开启' : '已关闭'); }
      });
    });
  }

  /* ============================================================
     2. 首页：待办折叠
     ============================================================ */
  function initTodoCollapse() {
    var card = $('.card--todo');
    if (!card) return;
    var items = $$('.todo', card);
    if (items.length <= 3) return;
    var extras = items.slice(3);
    extras.forEach(function (el) { el.classList.add('is-extra'); });
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'todo-more';
    btn.innerHTML = '<span>展开另外 ' + extras.length + ' 项</span><i class="ic ic--14 ic-chd chev"></i>';
    card.appendChild(btn);
    btn.addEventListener('click', function () {
      var open = card.hasAttribute('data-open');
      if (open) card.removeAttribute('data-open'); else card.setAttribute('data-open', '');
      btn.querySelector('span').textContent = open ? '展开另外 ' + extras.length + ' 项' : '收起待办';
      haptic(8);
    });
  }

  /* ============================================================
     3. 记一笔：数字键盘 / 快捷金额 / 保存校验
     ============================================================ */
  function initKeypad() {
    var wrap = $('.amount');
    var keys = $$('.key');
    if (!wrap || !keys.length) return;
    var intEl = $('[data-amt-int]', wrap), decEl = $('[data-amt-dec]', wrap);
    var state = { int: '0', dec: '' };
    var isNegative = false;

    function paint() {
      var i = state.int.replace(/^0+(?=\d)/, '');
      intEl.textContent = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      intEl.classList.toggle('is-typing', i !== '0' || state.dec !== '');
      decEl.textContent = '.' + (state.dec || '00');
    }
    function push(d) {
      if (d === '.') {
        if (state.dec !== '') return;
        state.dec = '';
        paint(); return;
      }
      if (state.dec !== '') { if (state.dec.length < 2) state.dec += d; }
      else {
        if (state.int === '0') state.int = d;
        else if (state.int.length < 8) state.int += d;
      }
      paint();
    }
    function back() {
      if (state.dec !== '') state.dec = state.dec.slice(0, -1);
      else if (state.int.length > 1) state.int = state.int.slice(0, -1);
      else state.int = '0';
      paint();
    }
    $$('[data-key]', $('.pad') || doc).forEach(function (k) {
      var v = k.getAttribute('data-key');
      var holdTimer = 0, held = false;
      k.addEventListener('pointerdown', function () {
        if (v !== 'back') return;
        held = false;
        holdTimer = setTimeout(function () {
          held = true;
          state.int = '0'; state.dec = ''; paint(); haptic(18);
        }, 480);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
        k.addEventListener(ev, function () { clearTimeout(holdTimer); });
      });
      k.addEventListener('click', function () {
        if (v === 'back') { if (!held) back(); return; }
        push(v);
        haptic(5);
      });
    });

    var sel = $('.seg-3 a.seg-exp');
    if (sel) isNegative = true;

    /* 快捷金额 */
    var quick = $$('[data-quick]');
    quick.forEach(function (q) {
      q.addEventListener('click', function (ev) {
        ev.preventDefault();
        var raw = q.getAttribute('data-quick');
        var parts = String(toNum(raw)).split('.');
        state.int = parts[0] || '0';
        state.dec = parts[1] ? parts[1].slice(0, 2) : '';
        paint(); haptic(10);
        $$('.quick-amt').forEach(function (x) { x.classList.remove('is-on'); });
        q.classList.add('is-on');
      });
    });

        /* 上次金额快捷项：跟着最近一次保存走 */
    function updateLastChip(amt, cat) {
      if (!amt) return;
      var chips = $$('.quick-amt [data-quick]');
      var chip = chips[chips.length - 1];
      if (!chip) return;
      chip.setAttribute('data-quick', String(amt));
      var short = fmt(amt).replace(/\.00$/, '');
      chip.innerHTML = '上次 ' + short + (cat ? '<small class="u">' + esc(cat) + '</small>' : '');
    }
    var lastRec = Demo.last();
    if (lastRec) updateLastChip(lastRec.amt, lastRec.cat);
/* ── 字段读取 ── */
    function visible(sel) {
      var els = $$(sel);
      for (var i = 0; i < els.length; i++) { if (els[i].offsetParent !== null) return els[i]; }
      return null;
    }
    function catName() { var c = visible('.cat--on'); return c ? c.textContent.trim() : ''; }
    function fieldVal(k) {
      var cells = $$('.f2');
      for (var i = 0; i < cells.length; i++) {
        var kk = $('.k', cells[i]);
        if (kk && kk.textContent.trim() === k) { var v = $('.v', cells[i]); return v ? v.textContent.trim() : ''; }
      }
      return '';
    }
    function typeLabel() {
      var s = root.getAttribute('data-state');
      return s === 'income' ? '收入' : s === 'transfer' ? '调账' : '支出';
    }

    /* ── 本次累计 ── */
    var S = { count: 0, sum: 0 };
    var hintEl = $('[data-hint]');
    var baseHint = hintEl ? hintEl.textContent : '';
    var overlay = $('.save-done');
    var amtbox = $('.amtbox');

    function nowVal() { return toNum(state.int + '.' + (state.dec || '0')); }
    function updateHint() {
      if (!hintEl) return;
      hintEl.textContent = S.count
        ? '本次已记 ' + S.count + ' 笔 · 合计 ¥' + fmt(S.sum) + '，可以继续记或点右上角完成'
        : baseHint;
    }
    function resetForm() {
      state.int = '0'; state.dec = ''; paint();
      var note = $('.note input'); if (note) note.value = '';
      $$('.quick-amt .is-on').forEach(function (x) { x.classList.remove('is-on'); });
    }
    function flashSaved() {
      if (!amtbox) return;
      amtbox.classList.add('is-saved');
      setTimeout(function () { amtbox.classList.remove('is-saved'); }, 1100);
    }
    function openOverlay() {
      if (!overlay) return;
      $('.sd-title', overlay).textContent = '已记为' + typeLabel();
      $('.sd-amt', overlay).textContent = '¥' + fmt(S.sum);
      var meta = [catName(), fieldVal('往来对象'), fieldVal('归属项目')].filter(Boolean).join(' · ');
      $('.sd-meta', overlay).textContent = meta || '本月流水与余额已更新';
      $('.sd-tally', overlay).textContent = '本次共记 ' + S.count + ' 笔 · 合计 ¥' + fmt(S.sum);
      overlay.classList.add('is-on');
    }
    function closeOverlay() { if (overlay) overlay.classList.remove('is-on'); }

    function doSave(again) {
      var v = nowVal();
      if (!v) {
        haptic(30);
        if (amtbox) { amtbox.classList.remove('shake'); void amtbox.offsetWidth; amtbox.classList.add('shake'); }
        toast('请先输入金额', 'warn');
        return;
      }
      S.count++; S.sum += v;
      var rec = {
        type: typeLabel(), cat: catName(), party: fieldVal('往来对象'),
        proj: fieldVal('归属项目'), acct: fieldVal('结算账户'), amt: v, t: Date.now()
      };
      try { Demo.addFlow(rec); Demo.addRecent(rec); Demo.setLast({ amt: v, cat: rec.cat }); updateLastChip(v, rec.cat); } catch (e) {}
      haptic(18);
      if (again) {
        flashSaved();
        toast('已保存第 ' + S.count + ' 笔 · 继续记下一笔');
        resetForm();
        updateHint();
      } else {
        openOverlay();
      }
    }

    var btnSave = $('[data-save]'), btnAgain = $('[data-save-again]');
    if (btnSave) btnSave.addEventListener('click', function (e) { e.preventDefault(); doSave(false); });
    if (btnAgain) btnAgain.addEventListener('click', function (e) { e.preventDefault(); doSave(true); });
    if (overlay) {
      var againBtn = $('[data-again]', overlay);
      if (againBtn) againBtn.addEventListener('click', function () {
        closeOverlay(); resetForm(); updateHint(); haptic(10);
        toast('继续记第 ' + (S.count + 1) + ' 笔');
      });
      overlay.addEventListener('click', function (e) { if (e.target === overlay) closeOverlay(); });
    }

    /* ── 分类：点选而不是跳页 ── */
    $$('.cat').forEach(function (c) {
      c.addEventListener('click', function (e) {
        e.preventDefault();
        var grid = c.closest('.cats') || c.parentNode;
        $$('.cat', grid).forEach(function (x) { x.classList.remove('cat--on'); });
        c.classList.add('cat--on');
        haptic(6);
      });
    });

    /* ── 预填：来自结算单 / 模板 ── */
    (function prefill() {
      var q;
      try { q = new URLSearchParams(location.search); } catch (e) { return; }
      var type = q.get('type'), cat = q.get('cat'), proj = q.get('proj'),
          party = q.get('party'), acct = q.get('acct'), amt = q.get('amt'),
          bill = q.get('bill');
      if (!type && !cat && !proj && !party && !acct && !amt && !bill) return;

      function setField(k, v) {
        if (!v) return;
        var cells = $$('.f2');
        for (var i = 0; i < cells.length; i++) {
          var kk = $('.k', cells[i]);
          if (kk && kk.textContent.trim() === k) {
            var vv = $('.v', cells[i]);
            if (vv) vv.innerHTML = esc(v) + '<i class="ic ic--16 ic-chd"></i>';
            return;
          }
        }
      }
      if (type && ['expense', 'income', 'transfer'].indexOf(type) >= 0) root.setAttribute('data-state', type);
      setField('归属项目', proj);
      setField('往来对象', party);
      if (root.getAttribute('data-state') === 'transfer') setField('转出账户', acct);
      else setField('结算账户', acct);
      if (cat) {
        var grid = visible('.cats');
        if (grid) {
          var hit = null;
          $$('.cat', grid).forEach(function (it) { if (it.textContent.trim() === cat) hit = it; });
          if (hit) {
            $$('.cat', grid).forEach(function (it) { it.classList.remove('cat--on'); });
            hit.classList.add('cat--on');
          }
        }
      }
      if (amt) {
        var parts = String(toNum(amt)).split('.');
        state.int = parts[0] || '0';
        state.dec = parts[1] ? parts[1].slice(0, 2) : '';
        paint();
      }
      if (hintEl) {
        hintEl.textContent = bill
          ? '来自结算单 ' + bill + ' · 已预填，金额可改后保存'
          : '已套用模板 · 可直接改金额或字段后保存';
      }
      toast(bill ? '已按结算单预填' : '已套用模板');
    })();

    paint();
  }

  /* ============================================================
     4. 流水明细：月份切换 / 左滑操作 / 触底加载 / 下拉刷新
     ============================================================ */
  function initMonths() {
    var body = $('[data-month-body]');
    if (!body) return;
    var label = $('[data-month-label]');
    var months = ['2025年4月', '2025年5月', '2025年6月'];
    var idx = 1;
    var summary = $('.monthbar'), totals = $$('.monthbar-2 .v');
    var base = totals.map(function (el) { return toNum(el.textContent); });
    var keep = totals.map(function (el) { return el.textContent; });

    var emptyCard = doc.createElement('section');
    emptyCard.className = 'card month-empty';
    emptyCard.style.display = 'none';
    emptyCard.innerHTML =
      '<div class="empty"><i class="ic ic-e-clock empty-ico"></i>' +
      '<p class="empty-t">该月还没有流水</p>' +
      '<p class="empty-s" data-month-msg></p>' +
      '<a class="btn btn--primary" href="entry.html"><i class="ic ic--18 ic-plus"></i>记一笔</a></div>';

    function render(animate, dir) {
      label.textContent = months[idx];
      var isEmpty = idx !== 1;
      var show = function () {
        body.style.display = isEmpty ? 'none' : '';
        if (isEmpty) {
          $('[data-month-msg]', emptyCard).textContent = months[idx] + ' 没有记过账，换个月份看看。';
          if (!emptyCard.parentNode) body.parentNode.insertBefore(emptyCard, body.nextSibling);
          emptyCard.style.display = '';
        } else {
          emptyCard.style.display = 'none';
        }
        $$('[data-month-dot]').forEach(function (d, i) { d.classList.toggle('is-on', i === idx); });
      };
      if (animate && !reduce) {
        body.classList.add(dir > 0 ? 'slide-out-l' : 'slide-out-r');
        setTimeout(function () {
          body.classList.remove('slide-out-l', 'slide-out-r');
          show();
          body.classList.add(dir > 0 ? 'slide-in-r' : 'slide-in-l');
          setTimeout(function () { body.classList.remove('slide-in-r', 'slide-in-l'); }, 260);
        }, 150);
      } else { show(); }
      /* 汇总：只有 5 月有数据，其它月份直接隐藏汇总卡 */
      var sumCard = $('.only-default.card');
      if (sumCard) sumCard.style.display = isEmpty ? 'none' : '';
      totals.forEach(function (el, i) { if (!isEmpty) el.textContent = keep[i]; });
    }

    function go(d) {
      var next = Math.max(0, Math.min(months.length - 1, idx + d));
      if (next === idx) { toast('已经是最' + (d > 0 ? '新' : '早') + '的月份了', 'warn'); return; }
      idx = next; haptic(8); render(true, d);
    }

    var prev = $('[data-month-prev]'), next = $('[data-month-next]');
    if (prev) prev.addEventListener('click', function (e) { e.preventDefault(); go(-1); });
    if (next) next.addEventListener('click', function (e) { e.preventDefault(); go(1); });

    /* 横向滑动切换月份 */
    var sx = 0, sy = 0, swiping = false;
    var surface = $('.main');
    surface.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.flow,.swipe,.btn,.chip,.key')) return;
      sx = e.clientX; sy = e.clientY; swiping = true;
    });
    surface.addEventListener('pointerup', function (e) {
      if (!swiping) return; swiping = false;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.6) go(dx < 0 ? 1 : -1);
    });
    render(false, 0);
  }

  function initSwipeRows() {
    $$('.flow').forEach(function (row) {
      if (row.parentNode.classList.contains('swipe')) return;
      var wrap = doc.createElement('div');
      wrap.className = 'swipe';
      row.parentNode.insertBefore(wrap, row);
      wrap.appendChild(row);
      var acts = doc.createElement('div');
      acts.className = 'swipe-acts';
      acts.innerHTML = '<button type="button" class="swipe-btn swipe-settle" data-act="settle">结清</button>' +
                       '<button type="button" class="swipe-btn swipe-del" data-act="del">删除</button>';
      wrap.appendChild(acts);

      var x0 = 0, y0 = 0, dx = 0, dragging = false, open = false;
      var W = 116;
      row.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        x0 = e.clientX; y0 = e.clientY; dx = 0; dragging = true;
        wrap.classList.add('is-drag');
        row.style.transition = 'none';
      });
      row.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        var mx = e.clientX - x0, my = e.clientY - y0;
        if (Math.abs(my) > Math.abs(mx) + 6) { dragging = false; row.style.transition = ''; row.style.transform = ''; return; }
        dx = Math.max(-W, Math.min(0, (open ? -W : 0) + mx));
        row.style.transform = 'translateX(' + dx + 'px)';
      });
      function end() {
        if (!dragging) return; dragging = false;
        row.style.transition = '';
        open = dx < -W * 0.45;
        row.style.transform = open ? 'translateX(' + (-W) + 'px)' : '';
        if (!open) wrap.classList.remove('is-drag');
        if (open) haptic(8);
      }
      row.addEventListener('pointerup', end);
      row.addEventListener('pointercancel', end);
      row.addEventListener('pointerleave', end);
      row.addEventListener('click', function (e) {
        if (open) { e.preventDefault(); open = false; row.style.transform = ''; wrap.classList.remove('is-drag'); }
      });

      acts.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]');
        if (!b) return;
        e.preventDefault(); e.stopPropagation();
        var amt = toNum($('.flow-amt', row).textContent);
        if (b.getAttribute('data-act') === 'settle') {
          haptic(16);
          $$('.badge', row).forEach(function (bd) { bd.className = 'badge b-ok'; bd.textContent = '已结清'; });
          toast('已结清 · ¥' + fmt(Math.abs(amt)));
        } else {
          haptic(20);
          wrap.style.maxHeight = wrap.offsetHeight + 'px';
          raf(function () {
            wrap.style.transition = 'max-height .28s var(--ease),opacity .2s';
            wrap.style.maxHeight = '0'; wrap.style.opacity = '0';
          });
          toast('已移入回收站，30 天内可恢复');
          setTimeout(function () { wrap.remove(); }, 320);
        }
        open = false; row.style.transform = ''; wrap.classList.remove('is-drag');
      });
    });
  }

  function initLoadMore() {
    var body = $('[data-month-body]');
    if (!body) return;
    var done = false;
    var rows = [
      { d: '5月2日', w: '周五', title: '工程进度款', amt: '+12,000.00', plus: true, pj: '绿城西溪诚园 5-802', meta: '业主李女士 · 建设银行卡', state: '已结清', b: 'b-ok' },
      { d: '5月1日', w: '周四', title: '工人工费', amt: '-2,200.00', plus: false, pj: '保利天悦 12-201', meta: '水电赵师傅 · 微信零钱', state: '已结清', b: 'b-ok' }
    ];
    window.addEventListener('scroll', function () {
      if (done) return;
      if (window.scrollY + window.innerHeight < doc.body.scrollHeight - 240) return;
      done = true;
      var sk = doc.createElement('div');
      sk.className = 'sk-card';
      sk.innerHTML = '<div class="sk sk-line w60"></div><div class="sk sk-line w40"></div><div class="sk sk-line w80"></div>';
      body.appendChild(sk);
      setTimeout(function () {
        sk.remove();
        rows.forEach(function (r) {
          var g = doc.createElement('div');
          g.className = 'daygrp only-data ajax-in';
          g.innerHTML = '<span class="d">' + r.d + '</span><span class="w">' + r.w + '</span>';
          var card = doc.createElement('div');
          card.className = 'card only-data ajax-in';
          card.innerHTML = '<a class="flow" href="transaction-detail.html">' +
            '<div class="flow-top"><span class="flow-t">' + r.title + '</span>' +
            '<span class="flow-amt num ' + (r.plus ? 'plus' : 'minus') + '">' + r.amt + '</span></div>' +
            '<div class="flow-bot"><span class="flow-pj">' + r.pj + '</span>' +
            '<span class="flow-s">' + r.meta + '</span><span class="badge ' + r.b + '">' + r.state + '</span></div></a>';
          body.appendChild(g); body.appendChild(card);
        });
        var foot = $('.main p.t11');
        if (foot) foot.textContent = '已载入 11 笔流水记录 · 转账不计入收支';
        toast('已加载更早的 2 笔流水');
      }, 700);
    }, { passive: true });
  }

  function initPullRefresh() {
    var body = $('[data-month-body]');
    if (!body) return;
    var ind = doc.createElement('div');
    ind.className = 'pull-ind';
    ind.innerHTML = '<span class="pull-dot"></span><span class="pull-t">下拉刷新</span>';
    doc.body.appendChild(ind);
    var y0 = 0, pulling = false, dy = 0;
    doc.addEventListener('touchstart', function (e) {
      if (window.scrollY > 2) return;
      y0 = e.touches[0].clientY; pulling = true; dy = 0;
    }, { passive: true });
    doc.addEventListener('touchmove', function (e) {
      if (!pulling) return;
      dy = e.touches[0].clientY - y0;
      if (dy <= 0) return;
      var k = Math.min(1, dy / 120);
      ind.style.transform = 'translate(-50%,' + (k * 44 - 56) + 'px)';
      ind.style.opacity = k;
      ind.classList.toggle('is-ready', dy > 70);
    }, { passive: true });
    doc.addEventListener('touchend', function () {
      if (!pulling) return; pulling = false;
      if (dy > 70) {
        ind.classList.add('is-loading');
        $('.pull-t', ind).textContent = '刷新中…';
        haptic(14);
        setTimeout(function () {
          ind.style.transform = 'translate(-50%,-56px)';
          ind.style.opacity = '0';
          ind.classList.remove('is-loading', 'is-ready');
          $('.pull-t', ind).textContent = '下拉刷新';
          toast('已是最新账目');
        }, 900);
      } else {
        ind.style.transform = 'translate(-50%,-56px)';
        ind.style.opacity = '0';
      }
    });
  }

  /* ============================================================
     5. 对账：结清反馈链 / 长按多选 / deep link 高亮
     ============================================================ */
  function bumpCounters(delta, amount) {
    $$('.seg-td .c, .tab-badge').forEach(function (el) {
      var n = Math.max(0, (parseInt(el.textContent, 10) || 0) + delta);
      el.textContent = n;
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    });
    var due = $('.stat--out .v');
    if (due) countTo(due, toNum(due.textContent), Math.max(0, toNum(due.textContent) - amount), 420, '¥');

    var cnt = $('.stat--out .k');
    if (cnt) {
      var m = cnt.textContent.match(/待付 (\d+) 笔/);
      if (m) cnt.innerHTML = '待付 ' + Math.max(0, parseInt(m[1], 10) + delta) + ' 笔 <span class="tag">现金口径</span>';
    }
  }

  function settleRow(row, amount, label) {
    if (row.getAttribute('data-settled') === '1') return;
    row.setAttribute('data-settled', '1');
    var key = row.getAttribute('data-key');
    if (key) { try { Demo.addSettled(key); } catch (e) {} }
    haptic(18);
    var amtEl = $('.v', row);
    row.classList.add('is-settling');
    if (amtEl) countTo(amtEl, amount, 0, 420, '¥');
    var mark = doc.createElement('span');
    mark.className = 'settle-mark';
    mark.innerHTML = '<i class="ic ic--16 ic-check"></i>';
    var host = row.querySelector('.tk-t') || row.querySelector('.grow'); host.appendChild(mark);
    setTimeout(function () {
      row.style.overflow = 'hidden';
      row.style.maxHeight = row.offsetHeight + 'px';
      raf(function () {
        row.style.transition = 'max-height .3s var(--ease),opacity .24s,margin .3s';
        row.style.maxHeight = '0'; row.style.opacity = '0';
        row.style.paddingTop = '0'; row.style.paddingBottom = '0';
      });
      setTimeout(function () { row.remove(); }, 340);
    }, 380);
    toast('已结清 · ' + label + ' · ¥' + fmt(amount));
    bumpCounters(-1, amount);
  }

  function initReconcile() {
    var todo = $('.only-todo');
    if (!todo) return;

    $$('.tk', todo).forEach(function (row) {
      var btn = $('[data-settle]', row);
      if (!btn) return;
      btn.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var amt = toNum($('.v', row).textContent);
        var label = $('.tk-t', row) ? $('.tk-t', row).textContent.split(' · ')[0] : '往来款';
        settleRow(row, amt, label);
      });
    });

    /* 长按进入多选 */
    var mode = false, selbar = null;
    function buildBar() {
      selbar = doc.createElement('div');
      selbar.className = 'selbar';
      selbar.innerHTML = '<span class="sel-n">已选 0 项</span>' +
        '<button type="button" class="btn btn--sm btn--ghost" data-sel-cancel>取消</button>' +
        '<button type="button" class="btn btn--sm btn--primary" data-sel-do>批量结清</button>';
      doc.body.appendChild(selbar);
      $('[data-sel-cancel]', selbar).addEventListener('click', exitMode);
      $('[data-sel-do]', selbar).addEventListener('click', function () {
        var rows = $$('.tk.is-sel', todo);
        if (!rows.length) { toast('先勾选要结清的款项', 'warn'); return; }
        var sum = 0;
        rows.forEach(function (r) { sum += toNum($('.v', r).textContent); });
        exitMode();
        setTimeout(function () {
          rows.forEach(function (r, i) {
            setTimeout(function () { settleRow(r, toNum($('.v', r).textContent), '批量结清'); }, i * 90);
          });
        }, 120);
        toast('已批量结清 ' + rows.length + ' 笔 · 合计 ¥' + fmt(sum));
      });
    }
    function updateBar() {
      var n = $$('.tk.is-sel', todo).length;
      if (selbar) $('.sel-n', selbar).textContent = '已选 ' + n + ' 项';
    }
    function exitMode() {
      mode = false;
      root.removeAttribute('data-select');
      $$('.tk.is-sel', todo).forEach(function (r) { r.classList.remove('is-sel'); });
      if (selbar) { selbar.classList.remove('is-in'); }
    }
    function enterMode() {
      mode = true;
      root.setAttribute('data-select', '1');
      if (!selbar) buildBar();
      raf(function () { selbar.classList.add('is-in'); });
      haptic(16);
      toast('进入多选，勾选后可批量结清');
    }

    $$('.tk', todo).forEach(function (row) {
      var hold = 0, sx = 0, sy = 0;
      row.addEventListener('pointerdown', function (e) {
        sx = e.clientX; sy = e.clientY;
        hold = setTimeout(enterMode, 460);
      });
      row.addEventListener('pointermove', function (e) {
        if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) clearTimeout(hold);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
        row.addEventListener(ev, function () { clearTimeout(hold); });
      });
      row.addEventListener('click', function (e) {
        if (!mode) return;
        e.preventDefault();
        row.classList.toggle('is-sel');
        updateBar();
        haptic(6);
      });
    });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && mode) exitMode(); });

    /* 往来对账的勾选框 */
    $$('.cp .ckbox').forEach(function (box) {
      box.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        box.classList.toggle('on');
        haptic(6);
      });
    });

    /* deep link 高亮 */
    var focus = new URLSearchParams(location.search).get('focus');
    if (focus) {
      var t = doc.getElementById(focus);
      if (t) {
        setTimeout(function () {
          t.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
          t.classList.add('focus-flash');
          setTimeout(function () { t.classList.remove('focus-flash'); }, 2200);
        }, 260);
      }
    }
  }

  /* 流水详情：立即结清 */
  function initSettleDetail() {
    var btn = $('[data-settle-detail]');
    if (!btn) return;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      haptic(18);
      var badge = btn.closest('.ckrow').querySelector('.badge');
      if (badge) { badge.className = 'badge b-ok'; badge.textContent = '已结清'; }
      btn.textContent = '已结清';
      btn.classList.remove('btn--accent');
      btn.classList.add('btn--ghost');
      btn.setAttribute('disabled', '');
      var amt = $('.ac-v');
      toast('已结清，已移出对账待办');
      if (amt) { amt.classList.add('is-settled'); }
    });
    $$('.switch[data-sw]').forEach(function (sw) {
      sw.addEventListener('click', function () {
        sw.classList.toggle('switch--on');
        var on = sw.classList.contains('switch--on');
        sw.setAttribute('aria-checked', on ? 'true' : 'false');
        haptic(8);
        toast(on ? '已确认计入现金余额' : '已排除，不计入现金余额', on ? 'ok' : 'warn');
      });
    });
  }

  /* ============================================================
     6. 项目：进度节点刻度 + 提示
     ============================================================ */
  function initNodes() {
    $$('[data-nodes]').forEach(function (bar) {
      var names = (bar.getAttribute('data-nodes') || '').split('|').filter(Boolean);
      if (!names.length) return;
      var track = bar.closest('.bar') || bar;
      track.classList.add('bar--ticks');
      var tip = doc.createElement('div');
      tip.className = 'node-tip';
      track.appendChild(tip);
      names.forEach(function (n, i) {
        var dot = doc.createElement('button');
        dot.type = 'button';
        dot.className = 'tick';
        dot.style.left = ((i + 1) / names.length * 100) + '%';
        dot.setAttribute('aria-label', '节点 ' + (i + 1) + ' ' + n);
        dot.addEventListener('pointerenter', function () { show(n, i); });
        dot.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); show(n, i); });
        dot.addEventListener('pointerleave', function () { tip.classList.remove('is-in'); });
        track.appendChild(dot);
      });
      function show(name, i) {
        tip.innerHTML = '<b>节点 ' + (i + 1) + '</b>' + name;
        tip.style.left = Math.min(88, Math.max(12, (i + 1) / names.length * 100)) + '%';
        tip.classList.add('is-in');
      }
    });
  }

  /* ============================================================
     6.5 选择器：单选
     ============================================================ */
  function initPickers() {
    var opts = $$('[data-opt]');
    if (!opts.length) return;
    opts.forEach(function (o) {
      o.addEventListener('click', function (e) {
        e.preventDefault();
        var box = o.closest('.card') || o.parentNode;
        $$('[data-opt]', box).forEach(function (x) { x.classList.remove('on'); });
        o.classList.add('on');
        haptic(8);
      });
    });
  }

  /* ============================================================
     6.6 演示数据联动：流水 / 模板 / 单据付清
     ============================================================ */
  /* 记一笔保存后，流水页把新记录插到今天这一组 */
  function initSavedFlows() {
    var body = $('[data-month-body]');
    if (!body) return;
    var saved = Demo.flows();
    if (!saved.length) return;
    var grp = $('.daygrp', body);
    if (!grp) return;
    var card = grp.nextElementSibling;
    if (!card || !card.classList.contains('card')) return;

    var inc = 0, exp = 0;
    saved.forEach(function (f) {
      var isIn = f.type === '收入';
      if (isIn) inc += f.amt; else exp += f.amt;
      var a = doc.createElement('a');
      a.className = 'flow ajax-in';
      a.href = 'transaction-detail.html';
      a.innerHTML =
        '<div class="flow-top"><span class="flow-t">' + esc(f.cat) +
        ' <span class="badge b-solid" style="height:16px;padding:0 5px">新增</span></span>' +
        '<span class="flow-amt num ' + (isIn ? 'plus' : 'minus') + '">' +
        (isIn ? '+' : '-') + fmt(f.amt) + '</span></div>' +
        '<div class="flow-bot"><span class="flow-pj">' + esc(f.proj) + '</span>' +
        '<span class="flow-s">' + esc(f.party) + ' · ' + esc(f.acct) + '</span>' +
        '<span class="badge b-ok">' + (isIn ? '已结清' : '未结清') + '</span></div>';
      card.insertBefore(a, card.firstChild);
    });

    /* 顶部笔数 */
    var cnt = $('.appbar .badge');
    if (cnt) {
      var m = cnt.textContent.match(/(\d+)/);
      if (m) cnt.textContent = (parseInt(m[1], 10) + saved.length) + ' 笔';
    }
    /* 当天收支 */
    var sums = $$('.daygrp .sum b');
    if (sums[0]) sums[0].textContent = '¥' + fmt(toNum(sums[0].textContent) + exp);
    if (sums[1]) sums[1].textContent = '¥' + fmt(toNum(sums[1].textContent) + inc);
    /* 月度汇总 */
    var out = $$('.monthbar-2 .v')[1];
    if (out) out.textContent = '-' + fmt(Math.abs(toNum(out.textContent)) + exp);
    var incEl = $$('.monthbar-2 .v')[0];
    if (incEl) incEl.textContent = '+' + fmt(toNum(incEl.textContent) + inc);
    var bal = $('.monthbar .v');
    if (bal) {
      var cur = toNum(bal.textContent), nv = cur + inc - exp;
      bal.textContent = '结余 ' + (nv < 0 ? '-' : '+') + fmt(Math.abs(nv));
    }
    setTimeout(function () { toast('已把刚记的 ' + saved.length + ' 笔并入今日流水'); }, 400);
  }

  /* 模板页：把最近记过的组合排到最前 */
  function initTemplates() {
    var sec = $('section.only-template');
    if (!sec) return;
    var recent = Demo.recent();
    if (!recent.length) return;
    var card = $('.card', sec);
    var wrap = doc.createElement('div');
    var hd = doc.createElement('div');
    hd.className = 'grp';
    hd.style.padding = '12px 2px 6px';
    hd.textContent = '最近记过';
    var c2 = doc.createElement('div');
    c2.className = 'card';
    c2.style.marginBottom = 'var(--s3)';
    recent.slice(0, 3).forEach(function (r) {
      var q = ['type=' + (r.type === '收入' ? 'income' : 'expense'),
        'cat=' + encodeURIComponent(r.cat),
        'party=' + encodeURIComponent(r.party),
        'proj=' + encodeURIComponent(r.proj),
        'acct=' + encodeURIComponent(r.acct)];
      if (r.amt) q.push('amt=' + r.amt);
      var a = doc.createElement('a');
      a.className = 'opt';
      a.href = 'entry.html?' + q.join('&');
      a.innerHTML = '<span class="av">' + esc((r.cat || '记').charAt(0)) + '</span>' +
        '<div class="b"><div class="t">' + esc(r.cat) + ' · ' + esc(r.party) + '</div>' +
        '<div class="s">' + esc(r.proj) + ' · ' + esc(r.acct) + '</div></div>' +
        '<span class="amt num">' + (r.amt ? '¥' + fmt(r.amt) : '金额每次填') + '</span>' +
        '<i class="ic ic--16 ic-chr-s" style="color:var(--muted)"></i>';
      c2.appendChild(a);
    });
    wrap.appendChild(hd);
    wrap.appendChild(c2);
    card.parentNode.insertBefore(wrap, card);
    var hd2 = doc.createElement('div');
    hd2.className = 'grp';
    hd2.style.padding = '0 2px 6px';
    hd2.textContent = '常用模板';
    card.parentNode.insertBefore(hd2, card);
  }

  /* 结算单：进入「已付清」状态就把单据标记为已付清 */
  function initBillState() {
    var t = $('.sc-party');
    if (!t) return;
    var id = $('.sc-meta .v');
    var billId = id ? id.textContent.trim() : '';
    if (root.getAttribute('data-state') === 'paid' && billId) {
      Demo.setBill(billId, 'paid');
      setTimeout(function () { toast('已付清，已从对账待办移除'); }, 400);
    }
  }

  /* 已结清 / 已付清的键（含结算单付清） */
  function settledKeys() {
    var k = Demo.settled().slice();
    if (Demo.bills()['JS-20250420'] && k.indexOf('bill') < 0) k.push('bill');
    return k;
  }

  /* 对账：把已结清的待办在加载时就去掉（刷新也保持） */
  function initSettledLoad() {
    var keys = settledKeys();
    if (!keys.length) return;
    $$('.tk[data-key]').forEach(function (row) {
      var k = row.getAttribute('data-key');
      if (keys.indexOf(k) < 0) return;
      var amt = 0;
      var v = $('.v', row);
      if (v) amt = toNum(v.textContent);
      row.remove();
      try { bumpCounters(-1, amt); } catch (e) {}
    });
  }

  /* 首页：已结清的待办也去掉，并修正「N 项 / 展开另外 N 项」 */
  function pruneHomeTodos() {
    var keys = settledKeys();
    if (!keys.length) return;
    var removed = 0;
    $$('.todo[data-key]').forEach(function (t) {
      if (keys.indexOf(t.getAttribute('data-key')) >= 0) { t.remove(); removed++; }
    });
    if (!removed) return;
    var badge = $('.card--todo .card-hd h2 .badge');
    if (badge) {
      var m = badge.textContent.match(/(\d+)/);
      if (m) badge.textContent = Math.max(0, parseInt(m[1], 10) - removed) + ' 项';
    }
    var more = $('.todo-more span');
    if (more) {
      var m2 = more.textContent.match(/(\d+)/);
      if (m2) more.textContent = '展开另外 ' + Math.max(0, parseInt(m2[1], 10) - removed) + ' 项';
    }
    $$('.tab-badge').forEach(function (el) {
      var n = parseInt(el.textContent, 10) || 0;
      el.textContent = Math.max(0, n - removed);
    });
  }

  /* 首页：刚记的账并入余额、本月已收/已支/结余与最近流水 */
  function initHomeLedger() {
    var saved = Demo.flows();
    if (!saved.length) return;
    var bal = $('.balance .v');
    if (!bal) return;
    var inc = 0, exp = 0;
    saved.forEach(function (f) { if (f.type === '收入') inc += f.amt; else exp += f.amt; });

    var tiles = $$('.tile-v');
    if (tiles[0]) tiles[0].textContent = '+' + fmt(toNum(tiles[0].textContent) + inc);
    if (tiles[1]) tiles[1].textContent = '-' + fmt(Math.abs(toNum(tiles[1].textContent)) + exp);
    if (tiles[2]) {
      var nv = toNum(tiles[2].textContent) + inc - exp;
      tiles[2].textContent = (nv < 0 ? '-' : '+') + fmt(Math.abs(nv));
      tiles[2].className = 'tile-v num ' + (nv < 0 ? 'minus' : 'plus');
    }
    bal.textContent = '¥' + fmt(toNum(bal.textContent) + inc - exp);

    var first = $('.flow');
    if (!first) return;
    var card = first.closest('.card');
    if (!card) return;
    saved.forEach(function (f) {
      var isIn = f.type === '收入';
      var a = doc.createElement('a');
      a.className = 'flow ajax-in';
      a.href = 'transaction-detail.html';
      a.innerHTML =
        '<div class="flow-top"><span class="flow-t">' + esc(f.cat) +
        ' <span class="badge b-solid" style="height:16px;padding:0 5px">新增</span></span>' +
        '<span class="flow-amt num ' + (isIn ? 'plus' : 'minus') + '">' +
        (isIn ? '+' : '-') + fmt(f.amt) + '</span></div>' +
        '<div class="flow-bot"><span class="flow-pj">' + esc(f.proj) + '</span>' +
        '<span class="flow-s">' + esc(f.party) + ' · ' + esc(f.acct) + '</span>' +
        '<span class="badge b-ok">' + (isIn ? '已结清' : '未结清') + '</span></div>';
      card.insertBefore(a, card.firstChild);
    });
    var cnt = $('.sec-t .n');
    if (cnt) {
      var m = cnt.textContent.match(/(\d+)/);
      if (m) cnt.textContent = (parseInt(m[1], 10) + saved.length) + ' 笔';
    }
  }

  /* 我的页：重置演示数据 */
  function initResetDemo() {
    $$('.prow').forEach(function (r) {
      if (r.textContent.indexOf('重置演示数据') >= 0) {
        r.setAttribute('data-reset', '');
        r.style.cursor = 'pointer';
        r.addEventListener('click', function () {
          Demo.clear();
          haptic(20);
          toast('已清空本机演示数据');
          setTimeout(function () { location.reload(); }, 700);
        });
      }
    });
  }

  /* ============================================================
     7. 其它小交互
     ============================================================ */
  function initMisc() {
    /* 手机号一键复制 */
    $$('[data-copy]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        var txt = el.getAttribute('data-copy');
        try { navigator.clipboard.writeText(txt); } catch (err) {}
        haptic(10);
        toast('已复制 ' + txt);
      });
    });
    /* 提醒周期等小型单选 */
    $$('.mini-seg').forEach(function (seg) {
      $$('a', seg).forEach(function (a) {
        a.addEventListener('click', function (e) {
          e.preventDefault();
          $$('a', seg).forEach(function (x) { x.classList.remove('on'); });
          a.classList.add('on');
          haptic(8);
          toast('到期提醒提前 ' + a.textContent.trim());
        });
      });
    });
    /* 应用内跳转 → 目标页 300ms 进入骨架 */
    (function () {
      var main = $('.main');
      if (!main) return;
      doc.addEventListener('click', function (e) {
        var a = e.target.closest && e.target.closest('a[href]');
        if (!a || a.target || a.hasAttribute('data-save')) return;
        var href = a.getAttribute('href') || '';
        if (href.charAt(0) === '#' || href.indexOf('javascript:') === 0) return;
        try { sessionStorage.setItem('gz.nav', String(Date.now())); } catch (err) {}
      }, true);
      var nav = 0;
      try { nav = parseInt(sessionStorage.getItem('gz.nav') || '0', 10); } catch (e) {}
      if (!nav || Date.now() - nav > 5000 || reduce) return;
      var wrap = doc.createElement('div');
      wrap.className = 'sk-wrap';
      wrap.innerHTML = '<div class="sk-card"><div class="sk sk-line w40"></div><div class="sk sk-line w80"></div></div>' +
                       '<div class="sk-card"><div class="sk sk-line w60"></div><div class="sk sk-line w40"></div></div>';
      main.appendChild(wrap);
      main.classList.add('is-loading');
      setTimeout(function () {
        main.classList.remove('is-loading');
        wrap.remove();
      }, 300);
    })();

    /* 骨架屏：对账页进入时短暂显示（仅首次） */
    var sk = $('[data-skeleton]');
    if (sk && !reduce && !sessionStorage.getItem('gz.sk.' + location.pathname)) {
      try { sessionStorage.setItem('gz.sk.' + location.pathname, '1'); } catch (e) {}
      sk.classList.add('is-on');
      setTimeout(function () { sk.classList.remove('is-on'); }, 380);
    }
  }

  /* ── 启动 ── */
  function boot() {
    try { applyStateFromUrl(); } catch (e) {}
    try { initPrivacy(); } catch (e) {}
    try { initToggles(); } catch (e) {}
    try { pruneHomeTodos(); } catch (e) {}
    try { initTodoCollapse(); } catch (e) {}
    try { initHomeLedger(); } catch (e) {}
    try { initKeypad(); } catch (e) {}
    try { initMonths(); } catch (e) {}
    try { initSavedFlows(); } catch (e) {}
    try { initSwipeRows(); } catch (e) {}
    try { initLoadMore(); } catch (e) {}
    try { initPullRefresh(); } catch (e) {}
    try { initReconcile(); } catch (e) {}
    try { initSettleDetail(); } catch (e) {}
    try { initNodes(); } catch (e) {}
    try { initPickers(); } catch (e) {}
    try { initTemplates(); } catch (e) {}
    try { initBillState(); } catch (e) {}
    try { initSettledLoad(); } catch (e) {}
    try { initResetDemo(); } catch (e) {}
    try { initMisc(); } catch (e) {}
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
