/* 流水全局搜索：项目 / 分类 / 对象 / 备注 / 金额 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  /* P0 性能：搜索结果分段渲染（默认 100 条，点「显示更多」+100） */
  var PAGE = 100, STEP = 100;
  var limit = PAGE, sig = '', total = 0;

  GZ.screen('search', {
    render: function (ctx) {
      var q = (ctx.query.q || '').trim();
      var db = GZ.store.get();
      var list = [];
      if (q) {
        var needle = q.toLowerCase();
        /* 金额同时按千分位原样与去掉分隔符两种口径匹配，输入 5300 / 5,300 都能命中 */
        var needlePlain = needle.replace(/[,\s]/g, '');
        list = db.txns.filter(function (t) { return !t.deleted_at; }).filter(function (t) {
          var cat = GZ.store.cat(t.category_id), pj = GZ.store.proj(t.project_id), party = GZ.store.party(t.party_id);
          var hay = [t.note, t.serial_no, cat && cat.name, pj && pj.name, party && party.name, GZ.money0(t.amount_cents)].join(' ').toLowerCase();
          if (hay.indexOf(needle) >= 0) return true;
          return needlePlain ? hay.replace(/[,\s]/g, '').indexOf(needlePlain) >= 0 : false;
        }).sort(function (a, b) { return a.occurred_on < b.occurred_on ? 1 : -1; });
      }
      var html = U.top({ title: '搜索流水', back: true });
      total = list.length;
      var sk = q + '|' + total;
      if (sk !== sig) { sig = sk; limit = PAGE; }
      var shown = list.slice(0, Math.min(limit, total));
      html += '<main class="main" style="padding-bottom:calc(24px + var(--safe-bottom))">' +
        '<div class="searchbar"><span class="icb" style="width:34px;height:34px;border:0;background:none">' + U.ic('search', 'ic--18') + '</span>' +
        '<input id="search-input" type="search" value="' + GZ.esc(q) + '" placeholder="项目 / 分类 / 对象 / 金额" autocomplete="off" enterkeyhint="search">' +
        '<button class="btn btn--sm btn--primary" type="button" data-act="do-search">搜索</button></div>';
      if (!q) {
        html += '<div class="hint hint--info">' + U.ic('search', 'ic--16') + '<span>输入项目名、分类、往来对象、备注或金额，搜索全部流水。</span></div>' +
          '<div class="empty" style="padding-top:40px"><p class="empty-t">搜一搜</p><p class="empty-s">例如「保利天悦」「泥工辅材」「老张」「5300」</p></div>';
      } else if (!list.length) {
        html += '<div class="empty" style="padding-top:40px"><p class="empty-t">没有找到「' + GZ.esc(q) + '」</p><p class="empty-s">换个关键词试试，或检查是否已删除。</p></div>';
      } else {
        html += '<div class="sec-hd"><div class="sec-t">找到 <span class="n">' + total + '</span> 笔</div><span class="sec-meta">按日期倒序</span></div>';
        html += '<section class="card">' + shown.map(function (t) {
          var cat = GZ.store.cat(t.category_id), pj = GZ.store.proj(t.project_id), party = GZ.store.party(t.party_id);
          var sign = t.type === 'INCOME' ? 'plus' : t.type === 'TRANSFER' ? '' : 'minus';
          var amt = (t.type === 'INCOME' ? '+' : t.type === 'TRANSFER' ? '' : '-') + GZ.money0(t.amount_cents);
          return '<a class="rec" href="#/txn/' + t.id + '"><span class="icb">' + U.ic(t.type === 'INCOME' ? 'wallet' : 'e-book', 'ic--16') + '</span>' +
            '<div class="b"><div class="t">' + GZ.esc(cat ? cat.name : '未分类') + (pj ? ' · ' + GZ.esc(pj.short || pj.name) : '') + '</div>' +
            '<div class="s">' + t.occurred_on + ' · ' + GZ.esc(party ? party.name : '—') + (t.note ? ' · ' + GZ.esc(t.note) : '') + '</div></div>' +
            '<div class="r"><b class="num ' + sign + '">' + amt + '</b></div></a>';
        }).join('') +
          (total > limit ? '<button class="loadmore" type="button" data-act="search-more">显示更多（还有 ' + (total - limit) + ' 笔）</button>' : '') +
          '</section>';
      }
      html += '</main>';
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
