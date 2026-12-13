/* 项目列表 · 搜索 / 状态筛选 / 资金总览 / 项目卡 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  /* P0 性能：项目卡分段渲染（默认 30 张，点「加载更多」+30） */
  var PAGE = 30, STEP = 30;
  var limit = PAGE, sig = '', total = 0;

  function money0(c) { return c % 100 === 0 ? GZ.money(c).replace('.00', '') : GZ.money(c); }
  function pct(p) {
    var v = p * 100;
    return (Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : v.toFixed(1)) + '%';
  }
  GZ.money0 = money0;
  GZ.pct = pct;

  GZ.screen('projects', {
    render: function (ctx) {
      var q = ctx.query;
      var status = q.status || 'ALL';
      var kw = (q.q || '').trim().toLowerCase();
      var all = GZ.domain.projectList();
      var list = all.filter(function (p) {
        if (status !== 'ALL' && p.status !== status) return false;
        if (!kw) return true;
        return ((p.contract_no || '') + ' ' + (p.code || '') + ' ' + p.name + ' ' + p.owner_name + ' ' + (p.address || '')).toLowerCase().indexOf(kw) >= 0;
      });
      var empty = all.length === 0;
      total = list.length;
      var sk = status + '|' + kw + '|' + all.length;
      if (sk !== sig) { sig = sk; limit = PAGE; }
      var shown = list.slice(0, Math.min(limit, total));
      var counts = { ALL: all.length, ACTIVE: 0, DONE: 0, CLOSED: 0 };
      all.forEach(function (p) { counts[p.status] = (counts[p.status] || 0) + 1; });
      var t = GZ.domain.projectTotals();

      var html = U.top({
        title: '项目列表',
        badge: { text: list.length + ' / ' + all.length, cls: 'b-neutral' },
        right: '<a class="newbtn" href="#/project-form/new">' + U.ic('plus', 'ic--14') + '新建项目</a>'
      });

      html += '<main class="main main--withtab">';
      html += '<div class="search only-data"><i class="ic ic--18 ic-search" style="color:var(--muted)"></i>' +
        '<input id="pj-search" type="search" value="' + GZ.esc(q.q || '') + '" placeholder="搜索项目代号、客户名、小区或地址" aria-label="搜索项目"></div>';

      html += '<div class="chips only-data" style="margin-top:var(--s2)">' +
        chip('ALL', '全部', counts.ALL, status) + chip('ACTIVE', '进行中', counts.ACTIVE, status) +
        chip('DONE', '已完工', counts.DONE, status) + chip('CLOSED', '已结清', counts.CLOSED, status) + '</div>';

      html += '<section class="card sumcard only-data" style="margin-top:var(--s1)">' +
        '<div class="hd"><span class="t">' + U.ic('e-project', 'ic--16') + '工地群资金总览</span>' +
        '<span class="r"><span class="badge b-neutral">已结清保留</span></span></div>' +
        '<div class="sum3"><div class="c"><div class="k">签约总额</div><div class="v num">¥' + money0(t.contract) + '</div></div>' +
        '<div class="c c--in"><div class="k">实收现金</div><div class="v num plus">+¥' + money0(t.income) + '</div></div>' +
        '<div class="c c--out"><div class="k">实付支出</div><div class="v num minus">-¥' + money0(t.expense) + '</div></div></div></section>';

      html += '<section class="only-data" style="margin-top:var(--s3)">' +
        shown.map(card).join('') +
        (total > limit ? '<button class="loadmore" type="button" data-act="projects-more">加载更多（还有 ' + (total - limit) + ' 个项目）</button>' : '') +
        '<p class="foot-note">余额与收支按实际收付计算，毛利按合同额减实际支出计算。<br>工账 · 现场工簿系统</p></section>';

      html += '<section class="only-empty"><div class="card mt3">' +
        U.empty('project', '还没有在建项目', '建好项目档案后，工费与进度款都能挂到项目上，毛利自动算。',
          U.btn('新建第一个项目', { href: '#/project-form/new', primary: true, icon: 'plus' })) +
        '</div></section>';
      html += '</main>' + U.dock('projects', { fab: false });
      return { html: html, state: empty ? 'empty' : 'default', title: '项目列表' };
    },
    mount: function (ctx) {
      var inp = document.getElementById('pj-search');
      if (!inp) return;
      var run = GZ.debounce(function () {
        var q = inp.value.trim();
        var status = ctx.query.status || 'ALL';
        GZ.go('projects?status=' + status + (q ? '&q=' + encodeURIComponent(q) : ''), true);
      }, 250);
      inp.addEventListener('input', run);
      if (ctx.query.q) { inp.focus(); var v = inp.value; inp.value = ''; inp.value = v; }
    }
  });

  GZ.action('projects-more', function () {
    limit = Math.min(total, limit + STEP);
    GZ._keepScrollNext = true;
    GZ.reload();
  });

  function chip(key, label, n, active) {
    return '<a class="chip' + (active === key ? ' chip--on' : '') + '" href="#/projects?status=' + key + '">' + label +
      '<span class="c">' + n + '</span></a>';
  }

  function card(p) {
    var x = p.pnl;
    var pctv = p.progress;
    var badge = p.status === 'ACTIVE' ? U.badge('进行中', 'b-warn') :
      p.status === 'DONE' ? U.badge('已完工', 'b-neutral') : U.badge('已结清', 'b-ok');
    /* GZ-RB-028：报价被判定不可行时在卡片上直接标出来，便于日后复盘为什么放弃 */
    var quoteBadge = p.quote_state === 'REJECTED' ? U.badge('不可行报价', 'b-accent') : '';
    var nodes = GZ.domain.projectNodeViews(p.id);
    var ticks = nodes.map(function (n, i) {
      var left = nodes.length > 1 ? (i / (nodes.length - 1)) * 100 : 0;
      return '<span class="tick" style="left:' + left + '%" title="' + GZ.esc(n.name) + '"></span>';
    }).join('');
    return '<a class="pj" href="#/project/' + p.id + '">' +
      '<div class="pj-top"><span class="pj-code num">' + GZ.esc(GZ.domain.projectContractNo(p)) + '</span>' + badge + quoteBadge + '</div>' +
      '<h3 class="pj-t">' + GZ.esc(p.name) + '</h3>' +
      '<div class="pj-meta"><span>客户 ' + GZ.esc(p.owner_name || '—') + '</span><span>负责人 ' + GZ.esc(p.manager || '陈工长') + '</span>' +
      '<span>' + (p.duration_days || 0) + ' 工天</span></div>' +
      '<div class="pj-prog"><div class="l"><span>工期 ' + GZ.md(p.start_on) + ' → ' + GZ.md(p.planned_end_on) + '</span>' +
      '<span class="r">进度 ' + p.nodeDone + '/' + p.nodeTotal + ' · ' + Math.round(pctv * 100) + '%</span></div>' +
      '<div class="bar bar--ticks' + (pctv >= 1 ? ' bar--ok' : '') + '"><i style="width:' + Math.round(pctv * 100) + '%"></i>' + ticks + '</div></div>' +
      '<div class="pj-fig"><div><div class="k">合同额</div><div class="v num">¥' + money0(x.contract) + '</div></div>' +
      '<div><div class="k">已收 <span class="u-tag">现</span></div><div class="v num plus">¥' + money0(x.income) + '</div></div>' +
      '<div><div class="k">已付 <span class="u-tag">现</span></div><div class="v num minus">¥' + money0(x.expense) + '</div></div>' +
      '<div><div class="k">结余</div><div class="v num">¥' + money0(x.cashNet) + '</div></div></div>' +
      '<div class="pj-foot">' +
      '<span>现金口径毛利 ¥' + money0(x.gross) + '（' + (x.margin == null ? '—' : pct(x.margin)) + '）</span>' +
      '<span class="r"><span class="pj-more">详情</span>' + U.ic('chr-s', 'ic--14') + '</span></div></a>';
  }
})(window);
