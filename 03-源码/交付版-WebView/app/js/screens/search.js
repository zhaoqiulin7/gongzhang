/* 流水全局搜索：项目 / 分类 / 对象 / 备注 / 金额
   P1-18：bigram 倒排索引 + 输入 200ms 防抖。
   索引按「txns 数量 + 最近一次保存时间」失效；输入后只更新结果区，
   不重绘整页，避免输入框失焦、键盘收起与滚动位置跳动。 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  /* P0 性能：搜索结果分段渲染（默认 100 条，点「显示更多」+100） */
  var PAGE = 100, STEP = 100;
  var limit = PAGE, sig = '', total = 0;
  var DEBOUNCE = 200;

  /* ── 倒排索引：每个二元组 → 命中的流水下标 ─────────── */
  var idx = null, idxKey = '';

  function indexKey(db) {
    return (db.txns || []).length + '|' + ((db.meta && db.meta.last_saved_at) || '') +
      '|' + (db.categories || []).length + '|' + (db.projects || []).length + '|' + (db.parties || []).length;
  }

  function addPost(post, tok, i) {
    var a = post[tok];
    if (!a) { post[tok] = [i]; return; }
    if (a[a.length - 1] !== i) a.push(i);
  }

  /* 只索引二元组：单字查询走一次线性扫描，代价可接受且索引体积减半 */
  function indexText(post, s, i) {
    for (var k = 0; k + 1 < s.length; k++) addPost(post, s.substr(k, 2), i);
  }

  function buildIndex(db) {
    var cats = {}, pjs = {}, parties = {};
    function fill(list, map) {
      (list || []).forEach(function (x) { if (x && x.id != null) map[String(x.id)] = x.name || ''; });
    }
    fill(db.categories, cats); fill(db.projects, pjs); fill(db.parties, parties);
    var txns = (db.txns || []).filter(function (t) { return !t.deleted_at; });
    var post = Object.create(null), hay = [], plain = [];
    txns.forEach(function (t, i) {
      var h = [t.note, t.serial_no, cats[String(t.category_id)], pjs[String(t.project_id)],
        parties[String(t.party_id)], GZ.money0(t.amount_cents)].filter(Boolean).join(' ').toLowerCase();
      var hp = h.replace(/[,\s]/g, '');
      hay[i] = h; plain[i] = hp;
      indexText(post, h, i);
      indexText(post, hp, i);
    });
    return { post: post, hay: hay, plain: plain, txns: txns };
  }

  function ensureIndex(db) {
    var key = indexKey(db);
    if (idx && key === idxKey) return idx;
    idx = buildIndex(db);
    idxKey = key;
    return idx;
  }

  /* 金额同时按千分位原样与去掉分隔符两种口径匹配，输入 5300 / 5,300 都能命中 */
  function search(db, q) {
    var ix = ensureIndex(db);
    var needle = q.toLowerCase();
    var needlePlain = needle.replace(/[,\s]/g, '');
    var cand, i, m;
    if (needle.length >= 2) {
      var toks = [], seen = {};
      for (var k = 0; k + 1 < needle.length; k++) {
        var tk = needle.substr(k, 2);
        if (!seen[tk]) { seen[tk] = 1; toks.push(tk); }
      }
      var lists = toks.map(function (t) { return ix.post[t]; });
      for (var j = 0; j < lists.length; j++) if (!lists[j]) return [];
      lists.sort(function (a, b) { return a.length - b.length; });
      cand = lists[0];
      if (lists.length > 1) {
        var sets = lists.slice(1).map(function (a) {
          var s = Object.create(null);
          for (var z = 0; z < a.length; z++) s[a[z]] = 1;
          return s;
        });
        cand = cand.filter(function (v) {
          for (var z = 0; z < sets.length; z++) if (!sets[z][v]) return false;
          return true;
        });
      }
    } else {
      cand = ix.txns.map(function (_, v) { return v; });
    }
    var hits = [];
    for (m = 0; m < cand.length; m++) {
      i = cand[m];
      if (ix.hay[i].indexOf(needle) >= 0 || (needlePlain && ix.plain[i].indexOf(needlePlain) >= 0)) hits.push(ix.txns[i]);
    }
    hits.sort(function (a, b) { return a.occurred_on < b.occurred_on ? 1 : -1; });
    return hits;
  }

  function rowHtml(t) {
    var cat = GZ.store.cat(t.category_id), pj = GZ.store.proj(t.project_id), party = GZ.store.party(t.party_id);
    var sign = t.type === 'INCOME' ? 'plus' : t.type === 'TRANSFER' ? '' : 'minus';
    var amt = (t.type === 'INCOME' ? '+' : t.type === 'TRANSFER' ? '' : '-') + GZ.money0(t.amount_cents);
    return '<a class="rec" href="#/txn/' + t.id + '"><span class="icb">' + U.ic(t.type === 'INCOME' ? 'wallet' : 'e-book', 'ic--16') + '</span>' +
      '<div class="b"><div class="t">' + GZ.esc(cat ? cat.name : '未分类') + (pj ? ' · ' + GZ.esc(pj.short || pj.name) : '') + '</div>' +
      '<div class="s">' + t.occurred_on + ' · ' + GZ.esc(party ? party.name : '—') + (t.note ? ' · ' + GZ.esc(t.note) : '') + '</div></div>' +
      '<div class="r"><b class="num ' + sign + '">' + amt + '</b></div></a>';
  }

  /* 结果区（含空态与「显示更多」）——整页渲染与输入防抖共用 */
  function resultHtml(q, list) {
    total = list.length;
    var sk = q + '|' + total;
    if (sk !== sig) { sig = sk; limit = PAGE; }
    if (!q) {
      return '<div class="hint hint--info">' + U.ic('search', 'ic--16') + '<span>输入项目名、分类、往来对象、备注或金额，边输边搜。</span></div>' +
        '<div class="empty" style="padding-top:40px"><p class="empty-t">搜一搜</p><p class="empty-s">例如「保利天悦」「泥工辅材」「老张」「5300」</p></div>';
    }
    if (!list.length) {
      return '<div class="empty" style="padding-top:40px"><p class="empty-t">没有找到「' + GZ.esc(q) + '」</p><p class="empty-s">换个关键词试试，或检查是否已删除。</p></div>';
    }
    var shown = list.slice(0, Math.min(limit, total));
    return '<div class="sec-hd"><div class="sec-t">找到 <span class="n">' + total + '</span> 笔</div><span class="sec-meta">按日期倒序</span></div>' +
      '<section class="card">' + shown.map(rowHtml).join('') +
      (total > limit ? '<button class="loadmore" type="button" data-act="search-more">显示更多（还有 ' + (total - limit) + ' 笔）</button>' : '') +
      '</section>';
  }

  GZ.screen('search', {
    render: function (ctx) {
      var q = (ctx.query.q || '').trim();
      var list = q ? search(GZ.store.get(), q) : [];
      var html = U.top({ title: '搜索流水', back: true });
      html += '<main class="main" style="padding-bottom:calc(24px + var(--safe-bottom))">' +
        '<div class="searchbar"><span class="icb" style="width:34px;height:34px;border:0;background:none">' + U.ic('search', 'ic--18') + '</span>' +
        '<input id="search-input" type="search" value="' + GZ.esc(q) + '" placeholder="项目 / 分类 / 对象 / 金额" autocomplete="off" enterkeyhint="search">' +
        '<button class="btn btn--sm btn--primary" type="button" data-act="do-search">搜索</button></div>' +
        '<div id="search-results">' + resultHtml(q, list) + '</div>' +
        '</main>';
      return { html: html, title: '搜索流水' };
    },
    mount: function (ctx) {
      var input = document.getElementById('search-input');
      if (!input) return;
      input.focus();
      var end = input.value.length;
      try { input.setSelectionRange(end, end); } catch (e) {}
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submitSearch(); }
      });

      /* P1-18：停手 200ms 才查询；中文输入法组合期间不触发 */
      var lastQ = (ctx.query.q || '').trim(), timer = null, composing = false;
      function live() {
        var q = input.value.trim();
        if (q === lastQ) return;
        lastQ = q;
        var box = document.getElementById('search-results');
        if (!box) return;
        box.innerHTML = resultHtml(q, q ? search(GZ.store.get(), q) : []);
        history.replaceState(null, '', '#/search' + (q ? '?q=' + encodeURIComponent(q) : ''));
      }
      function schedule() {
        if (composing) return;
        clearTimeout(timer);
        timer = setTimeout(live, DEBOUNCE);
      }
      input.addEventListener('input', schedule);
      input.addEventListener('compositionstart', function () { composing = true; });
      input.addEventListener('compositionend', function () { composing = false; schedule(); });

      function submitSearch() {
        var q = input.value.trim();
        GZ.go('search' + (q ? '?q=' + encodeURIComponent(q) : ''), true);
      }
    }
  });

  GZ.action('do-search', function () {
    var input = document.getElementById('search-input');
    var q = input ? input.value.trim() : '';
    GZ.go('search' + (q ? '?q=' + encodeURIComponent(q) : ''), true);
  });

  GZ.action('search-more', function () {
    limit = Math.min(total, limit + STEP);
    GZ._keepScrollNext = true;
    GZ.reload();
  });
})(window);
