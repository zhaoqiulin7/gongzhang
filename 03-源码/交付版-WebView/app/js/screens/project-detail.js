/* 项目详情 · 档案 / 损益看板 / 工程进度 / 节点款 / 结算单 / 项目流水 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  GZ.screen('project', {
    render: function (ctx) {
      var p = GZ.store.proj(ctx.seg[1]);
      if (!p) return notFound();
      var x = GZ.domain.projectPnl(p.id);
      /* GZ-RB-028：损益看板并列展示发生成本口径，并给出毛利虚高金额 */
      var mg = GZ.domain.projectMargin(p.id);
      var qv = GZ.domain.quoteVerdict(p.id);
      var nodes = GZ.domain.projectNodeViews(p.id);
      var done = nodes.filter(function (n) { return n.state === 'DONE'; }).length;
      var progress = nodes.length ? done / nodes.length : 0;
      var stls = GZ.domain.settlementList(p.id);
      var unpaidAll = stls.reduce(function (s, t) { return s + t.unpaid; }, 0);
      var nodeUnreceived = nodes.reduce(function (s, n) { return s + n.unreceived; }, 0);
      var thisYm = GZ.monthOf(GZ.store.today());
      var monthDue = GZ.domain.projectMonthDue(p.id, thisYm);
      var txns = GZ.store.live().filter(function (t) { return t.project_id === p.id; })
        .sort(function (a, b) { return a.occurred_on < b.occurred_on ? 1 : -1; });
      var statusBadge = p.status === 'ACTIVE' ? U.badge('进行中', 'b-warn') :
        p.status === 'DONE' ? U.badge('已完工', 'b-neutral') : U.badge('已结清', 'b-ok');
      var statusText = p.status === 'ACTIVE' ? '施工中' : p.status === 'DONE' ? '已完工' : '已结清';
      var readonly = p.status === 'CLOSED';

      var html = U.top({
        title: '项目详情', badge: null, back: true,
        right: '<a class="btn btn--sm btn--ghost" href="#/project-form/' + p.id + '">' +
          U.ic(readonly ? 'eye' : 'edit', 'ic--14') + (readonly ? '查看' : '编辑') + '</a>'
      }).replace('<h1>项目详情</h1>', '<h1>项目详情</h1>' + statusBadge);

      html += '<main class="main main--withdock">';
      html += '<section class="card"><div class="pj-hero"><div class="hero-top">' +
        '<span class="pj-code num">' + GZ.esc(GZ.domain.projectContractNo(p)) + '</span>' +
        '<span class="badge b-neutral">' + GZ.esc(p.short || '') + '</span>' +
        '<button class="stsel" type="button" data-act="project-status" data-arg="' + p.id + '" style="margin-left:auto">' + statusText + U.ic('chd', 'ic--14') + '</button></div>' +
        '<h2 class="hero-t">' + GZ.esc(p.name) + '</h2>' +
        '<div class="hero-info"><span>客户 <b>' + GZ.esc(p.owner_name || '—') + '</b></span>' +
        '<span>' + U.ic('phone', 'ic--14') + '<b>' + GZ.esc(p.owner_phone || '—') + '</b></span>' +
        '<span>项目负责人 <b>' + GZ.esc(p.manager || '陈工长') + '</b></span></div>' +
        '<div class="hero-info" style="margin-top:5px"><span>' + GZ.esc(p.address || '') + '</span></div>' +
        '<div class="hero-dates"><div><div class="k">开工日期</div><div class="v num">' + p.start_on + '</div></div>' +
        '<div><div class="k">合同工期</div><div class="v num">' + p.duration_days + ' 个工作日</div></div>' +
        '<div><div class="k">预计竣工</div><div class="v num">' + p.planned_end_on + '</div></div></div>' +
        '</div></section>';

      /* P1-21 本月该收该付：只做摘要，不改余额；按约定/开单月份归集 */
      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-bd" style="padding:var(--s3) var(--s4)">' +
        '<div class="row"><span class="t12 b6">' + parseInt(thisYm.slice(5), 10) + ' 月该收 · 该付</span>' +
        '<a class="t11 muted" href="#/project-nodes/' + p.id + '" style="margin-left:auto">节点款' + U.ic('chr-s', 'ic--14') + '</a></div>' +
        '<div class="tiles" style="margin-top:var(--s2)">' +
        '<div class="tile tile--in"><div class="tile-k">该收 ' + monthDue.receiveCount + ' 笔</div>' +
        '<div class="tile-v num plus">' + GZ.yuan(monthDue.receive) + '</div></div>' +
        '<div class="tile tile--out"><div class="tile-k">该付 ' + monthDue.payCount + ' 笔</div>' +
        '<div class="tile-v num minus">' + GZ.yuan(monthDue.pay) + '</div></div>' +
        '<div class="tile"><div class="tile-k">本月净额</div>' +
        '<div class="tile-v num ' + (monthDue.net >= 0 ? 'plus' : 'minus') + '">' + (monthDue.net >= 0 ? '+' : '-') +
        GZ.money(Math.abs(monthDue.net)) + '</div></div></div>' +
        '<p class="t11 muted" style="margin-top:8px;line-height:1.7">该收含本月到期节点未收与未结清收入；该付含本月开出未付结算单与到期未结清支出。与余额（已收已付）分开看。</p>' +
        '</div></section>';

      /* Q1：主指标 = 成本执行率 + 收款进度；毛利率降为结论行，只保留三种固定口径名 */
      var costExec = mg.budgetCost > 0 ? mg.incurredCost / mg.budgetCost : null;
      var collectRate = x.contract > 0 ? x.income / x.contract : null;
      /* 1 损益看板 */
      html += '<section class="card" style="margin-top:var(--s3)"><div class="collapsed-hd">' +
        '<span class="n">1</span><span class="t">损益看板</span>' +
        '<span class="m">执行毛利 <b class="num plus">' + GZ.yuan(mg.actualGross) + '</b></span>' +
        U.ic('chd', 'ic--18') + '</div>' +
        '<div class="card-bd" style="padding-top:0"><div class="stat-grid">' +
        '<div class="stat"><div class="k">合同总额</div><div class="v num">' + GZ.yuan(x.contract) + '</div></div>' +
        '<div class="stat stat--out"><div class="k">实际支出</div><div class="v num">' + GZ.yuan(x.expense) + '</div></div>' +
        '<div class="stat stat--in"><div class="k">已收进度款</div><div class="v num">' + GZ.yuan(x.income) + '</div></div>' +
        '<div class="stat stat--out"><div class="k">发生成本 <span class="tag">含未结</span></div><div class="v num">' + GZ.yuan(mg.incurredCost) + '</div></div>' +
        '<div class="stat stat--key"><div class="k">成本执行率</div><div class="v num">' + (costExec == null ? '—' : GZ.pct(costExec)) + '</div></div>' +
        '<div class="stat stat--key"><div class="k">收款进度</div><div class="v num">' + (collectRate == null ? '—' : GZ.pct(collectRate)) + '</div></div>' +
        '</div>' +
        '<div class="row" style="margin-top:var(--s4)"><span class="t12 muted">收款进度</span>' +
        '<b class="t12 num" style="margin-left:auto">' + (collectRate == null ? '—' : GZ.pct(collectRate)) + '</b></div>' +
        '<div class="bar mt2"><i style="width:' + (collectRate == null ? 0 : Math.min(collectRate * 100, 100)) + '%"></i></div>' +
        '<div class="row mt2" style="justify-content:space-between">' +
        '<span class="t12 muted">未收款额（合同待收）<b class="num ink2" style="display:block;color:var(--ink);font-size:var(--t-14)">' +
        (x.unreceived < 0 ? '超收 ' + GZ.yuan(-x.unreceived) : GZ.yuan(x.unreceived)) + '</b></span>' +
        '<span class="t12 muted" style="text-align:right">现场现金净结余<b class="num plus" style="display:block;font-size:var(--t-14)">' +
        GZ.yuan(x.cashNet) + '</b></span></div>' +
        '<div class="row" style="margin-top:var(--s4);justify-content:space-between">' +
        '<span class="t12 muted">执行毛利（含未结成本）<b class="num" style="display:block;color:var(--ink);font-size:var(--t-14)">' +
        GZ.yuan(mg.actualGross) + ' · ' + (mg.actualMargin == null ? '—' : GZ.pct(mg.actualMargin)) + '</b></span>' +
        '<span class="t12 muted" style="text-align:right">现金口径毛利（只算已付）<b class="num plus" style="display:block;font-size:var(--t-14)">' +
        GZ.yuan(mg.cashGross) + ' · ' + (mg.cashMargin == null ? '—' : GZ.pct(mg.cashMargin)) + '</b></span></div>' +
        '<div class="notice mt3"><i class="ic ic--16 ic-bell"></i>' +
        '<span><b>指标口径：</b>成本执行率 = 发生成本 / 预算成本；收款进度 = 已收进度款 / 合同额。' +
        '执行毛利按发生成本（含未结清与未付结算单）算，现金口径毛利只算已付。' +
        (mg.overstateCents > 0
          ? '两者差额 ' + GZ.yuan(mg.overstateCents) + ' 即尚未付出的成本。'
          : '当前两者一致。') + '</span></div>' +
        '<a class="btn btn--block btn--ghost" href="#/project-margin/' + p.id + '" style="margin-top:var(--s3)">' +
        U.ic('snaps', 'ic--16') + ' 查看毛利看板（预算 / 执行 / 结项）</a>' +
        '</div></section>';

      /* 2 工程进度 · GZ-RB-021 节点完工确认入口统一在此，名称与两处时间可直接编辑 */
      html += '<section class="card" style="margin-top:var(--s3)"><div class="collapsed-hd">' +
        '<span class="n">2</span><span class="t">工程进度</span><span class="badge b-neutral">' + Math.round(progress * 100) + '%</span>' +
        '<span class="m">' + done + '/' + nodes.length + ' 项完成</span>' + U.ic('chd', 'ic--18') + '</div>' +
        '<div style="padding:0 var(--s4) 12px"><div class="pn"><span>工期整体达成率</span><b style="margin-left:auto">' +
        Math.round(progress * 100) + '%</b></div><div class="bar mt1"><i style="width:' + progress * 100 + '%"></i></div></div>' +
        '<div class="notice" style="margin:0 var(--s4) 12px"><i class="ic ic--16 ic-bell"></i>' +
        '<span><b>完工确认入口：</b>本模块（工程进度）。每期节点可「标记完工 / 退回未开始」，' +
        '并可编辑节点名称、约定交付时间与实际完成时间。</span></div>' +
        nodes.map(function (n) {
          var badge = n.paid ? U.badge('已收款', 'b-ok') :
            (n.received > 0 ? U.badge('待收 ' + GZ.money0(n.unreceived), 'b-warn') : U.badge('待收款', 'b-warn'));
          var isDone = n.state === 'DONE';
          return '<div class="node" data-node="' + n.id + '"><span class="node-ck' + (isDone ? ' done' : '') + '">' + U.ic('check', 'ic--14') + '</span>' +
            '<div class="node-b"><div class="node-t"><span>' + n.seq + '. ' + GZ.esc(n.name) + '</span>' +
            '<span class="badge b-neutral">' + Math.round(n.ratio_bp / 100) + '%</span>' + badge + '</div>' +
            '<div class="node-s">应收款 ¥' + GZ.money0(n.amount_cents) +
            (n.received > 0 ? '<span class="sep">·</span>已收 ¥' + GZ.money0(n.received) : '') +
            '<span class="sep">·</span>约定交付 ' + (n.due_on || '未约定') + '</div>' +
            (isDone ? '<div class="node-s node-ok">✓ 实际完成 ' + (n.completed_on || n.due_on || '未记录') + '</div>' : '') +
            '<div class="node-act">' +
            '<button class="btn btn--sm ' + (isDone ? 'btn--ghost' : 'btn--primary') + '" type="button" data-act="confirm-node" data-arg="' + n.id + '">' +
            (isDone ? '退回未开始' : '标记完工') + '</button>' +
            '<button class="btn btn--sm btn--ghost" type="button" data-act="edit-node" data-arg="' + n.id + '">' +
            U.ic('edit', 'ic--14') + '编辑</button>' +
            '</div>' +
            '</div></div>';
        }).join('') + '</section>';

      /* 3 节点款项约定 · GZ-RB-021 此处不再提供完工确认，只管金额与比例 */
      html += '<details class="card" style="margin-top:var(--s3)" open><summary class="collapsed-hd">' +
        '<span class="n">3</span><span class="t">节点款项约定</span>' +
        '<span class="m">待收 <b class="num minus">¥' + GZ.money0(nodeUnreceived) + '</b></span>' +
        '<a class="btn btn--sm btn--ghost" href="#/project-nodes/' + p.id + '" style="margin-right:2px">比例 / 金额</a>' +
        U.ic('chd', 'ic--18') + '</summary><div class="acc-body">' +
        nodes.map(function (n) {
          var v = n.received > 0 ? (n.paid ? U.badge('已收', 'b-ok') : U.badge('已收 ' + GZ.money0(n.received), 'b-warn')) : U.badge('待收', 'b-warn');
          return '<div class="accrow"><span class="idx">' + n.seq + '</span>' +
            '<div class="grow"><div class="t">' + GZ.esc(n.name) + '</div><div class="s">' + Math.round(n.ratio_bp / 100) + '% · 约定交付 ' + (n.due_on || '未约定') + '</div></div>' +
            '<div class="v"><div class="a num">¥' + GZ.money0(n.amount_cents) + '</div>' + v + '</div></div>';
        }).join('') +
        '<div class="card-ft"><div class="card-link" style="color:var(--muted);font-weight:600;font-size:var(--t-12)">合计 ¥' +
        GZ.money0(x.contract) + ' · 已收 ¥' + GZ.money0(x.income) + ' · 待收 ¥' + GZ.money0(nodeUnreceived) + '</div>' +
        '<div class="card-link" style="color:var(--muted);font-weight:600;font-size:var(--t-12);margin-top:4px">' +
        '完工确认请在「2 工程进度」模块操作</div></div></div></details>';

      /* 4 施工结算单 */
      html += '<details class="card" style="margin-top:var(--s2)" open><summary class="collapsed-hd">' +
        '<span class="n">4</span><span class="t">施工结算单</span><span class="badge b-neutral">' + stls.length + ' 份</span>' +
        '<span class="m">待付 <b class="num minus">¥' + GZ.money0(unpaidAll) + '</b></span>' + U.ic('chd', 'ic--18') +
        '</summary><div class="acc-body">' +
        stls.map(function (s, i) {
          var party = GZ.store.party(s.party_id);
          return '<a class="accrow" href="#/settlement/' + s.id + '"><span class="idx">' + String.fromCharCode(65 + i) + '</span>' +
            '<div class="grow"><div class="t">' + GZ.esc(party ? party.name : '项目负责人') + ' · 结算单</div>' +
            '<div class="s">' + s.lineCount + ' 项 · 建单 ' + s.issued_on + ' · 已付 ¥' + GZ.money0(s.paid) + '</div></div>' +
            '<div class="v"><div class="a num minus">¥' + GZ.money(s.unpaid) + '</div>' +
            (s.status2 === 'PAID' ? U.badge('已付清', 'b-ok') : U.badge('待付', 'b-warn')) + '</div></a>';
        }).join('') +
        /* GZ-RB-012 只有本项目存在结算单才给入口，避免空 id 落到别人的单据 */
        '<div class="card-ft card-ft--2">' +
        (stls.length
          ? '<a class="card-link" href="#/settlement/' + stls[0].id + '">打开结算单' + U.ic('chr-s', 'ic--14') + '</a>'
          : '<a class="card-link" href="#/settlement-form/new?project=' + p.id + '">' + U.ic('plus', 'ic--14') + '新建第一张</a>') +
        '<a class="card-link" href="#/settlement-io?project=' + p.id + '">' + U.ic('import', 'ic--14') + '批量导入导出</a>' +
        '</div></div></details>';

      /* 5 项目收支明细 */
      html += '<details class="card" style="margin-top:var(--s2)" open><summary class="collapsed-hd">' +
        '<span class="n">5</span><span class="t">项目收支明细</span><span class="badge b-neutral">' + txns.length + ' 笔</span>' +
        '<span class="m">实支 <b class="num minus">¥' + GZ.money0(x.expense) + '</b></span>' + U.ic('chd', 'ic--18') +
        '</summary><div class="acc-body">' +
        txns.slice(0, 5).map(function (t) {
          var c = GZ.store.cat(t.category_id) || {};
          var party = GZ.store.party(t.party_id);
          var acc = GZ.store.acc(t.account_id);
          var title = (c.name || '') + (party ? ' · ' + party.name : '') + (t.settlement_id ? '（结算单付款）' : '');
          return '<a class="accrow" href="#/txn/' + t.id + '"><span class="idx">' + GZ.parseISO(t.occurred_on).getDate() + '</span>' +
            '<div class="grow"><div class="t">' + GZ.esc(title) + '</div><div class="s">' + (acc ? acc.name : '') + ' · ' + GZ.md(t.occurred_on) + '</div></div>' +
            '<div class="v"><div class="a num ' + (t.type === 'INCOME' ? 'plus' : 'minus') + '">' + GZ.signed(t.amount_cents, t.type).replace(/\.00$/, '') + '</div>' +
            U.txnBadge(t) + '</div></a>';
        }).join('') +
        '<div class="card-ft"><a class="card-link" href="#/ledger?project=' + p.id + '">查看该项目全部 ' + txns.length + ' 笔流水' +
        U.ic('chr-s', 'ic--14') + '</a></div></div></details>';

      html += '</main><div class="dock"><div class="actionbar">' +
        '<a class="btn btn--ghost" href="#/ledger?project=' + p.id + '">项目流水</a>' +
        '<a class="btn btn--primary" href="' + (readonly ? '#/projects' : '#/entry?type=expense&project=' + p.id) + '">' +
        (readonly ? '已结清，只读' : U.ic('plus', 'ic--18') + '记一笔') + '</a></div></div>';
      return { html: html, title: '项目详情' };
    }
  });

  function notFound() {
    return U.top({ title: '项目不存在', back: true }) +
      '<main class="main"><div class="card">' + U.empty('project', '记录不存在或已删除', '换一个项目看看。',
        U.btn('返回项目列表', { href: '#/projects', primary: true })) + '</div></main>';
  }

  /* ---------- GZ-RB-021 工程进度：完工确认与节点字段编辑 ---------- */

  /* 节点行内编辑：名称 / 约定交付时间 / 实际完成时间 */
  function nodeEditHtml(n) {
    return '<div class="node-edit">' +
      '<div class="field"><label class="field-lb">节点名称</label>' +
      '<div class="field-in"><input class="inp" type="text" data-f="name" value="' + GZ.esc(n.name || '') + '"></div></div>' +
      '<div class="two">' +
      '<div class="field"><label class="field-lb">约定交付时间</label>' +
      '<div class="field-in"><input class="inp" type="date" data-f="due_on" value="' + GZ.esc(n.due_on || '') + '"></div></div>' +
      '<div class="field"><label class="field-lb">实际完成时间</label>' +
      '<div class="field-in"><input class="inp" type="date" data-f="completed_on" value="' + GZ.esc(n.completed_on || '') + '"></div></div>' +
      '</div>' +
      '<div class="node-act" style="margin-top:10px">' +
      '<button class="btn btn--sm btn--primary" type="button" data-act="save-node" data-arg="' + n.id + '">保存</button>' +
      '<button class="btn btn--sm btn--ghost" type="button" data-act="cancel-node" data-arg="' + n.id + '">取消</button>' +
      '</div>' +
      '<div class="field-hint">填写实际完成时间即视为完工；清空则退回未开始。约定交付时间仅作计划口径。</div>' +
      '</div>';
  }

  GZ.action('edit-node', function (el) {
    var id = el.getAttribute('data-arg');
    var n = GZ.store.node(id);
    var row = document.querySelector('[data-node="' + id + '"]');
    if (!n || !row) return;
    var box = row.querySelector('.node-b');
    if (!box) return;
    box.innerHTML = nodeEditHtml(n);
    var first = box.querySelector('[data-f="name"]');
    if (first) first.focus();
  });

  GZ.action('cancel-node', function () { GZ.reload(); });

  GZ.action('save-node', function (el) {
    var id = el.getAttribute('data-arg');
    var n = GZ.store.node(id);
    if (!n) return;
    var row = document.querySelector('[data-node="' + id + '"]');
    if (!row) return;
    var get = function (f) {
      var e = row.querySelector('[data-f="' + f + '"]');
      return e ? e.value : '';
    };
    var r = GZ.domain.nodePatch(n, { name: get('name'), due_on: get('due_on'), completed_on: get('completed_on') });
    if (!r.ok) { U.toast(r.msg, 'err'); return; }
    var before = Object.assign({}, n);
    Object.assign(n, r.patch);
    GZ.store.audit('node', 'UPDATE', before, n);
    GZ.store.save();
    U.toast(r.patch.state === 'DONE' ? '已保存，并按实际完成时间标记完工' : '节点已保存');
    GZ.reload();
  });

  GZ.action('confirm-node', function (el) {
    var id = el.getAttribute('data-arg');
    var n = GZ.store.node(id);
    if (!n) return;
    var wasDone = n.state === 'DONE';
    if (wasDone) {
      U.confirm({
        title: '退回未开始？',
        desc: '第 ' + n.seq + ' 期「' + n.name + '」将退回未开始，实际完成时间清空（已收款金额不受影响）。',
        ok: '退回未开始'
      }).then(function (ok) {
        if (!ok) return;
        var before = Object.assign({}, n);
        n.state = 'PLANNED';
        n.completed_on = null;
        GZ.store.audit('node', 'UPDATE', before, n);
        GZ.store.save();
        U.toast('已退回未开始');
        GZ.reload();
      });
      return;
    }
    var today = GZ.store.today();
    U.confirm({
      title: '确认这一期完工？',
      desc: '第 ' + n.seq + ' 期「' + n.name + '」将标记完工，实际完成时间记为 ' + today +
        '（约定交付 ' + (n.due_on || '未约定') + '）。',
      ok: '标记完工'
    }).then(function (ok) {
      if (!ok) return;
      var before = Object.assign({}, n);
      n.state = 'DONE';
      n.completed_on = today;
      GZ.store.audit('node', 'UPDATE', before, n);
      GZ.store.save();
      U.toast('已标记完工');
      GZ.reload();
    });
  });
})(window);


  GZ.action('project-status', function (el) {
    var id = el.getAttribute('data-arg');
    var p = GZ.store.proj(id);
    if (!p) return;
    var set = function (st, label) {
      p.status = st;
      if (st === 'CLOSED') p.archived_at = GZ.store.today();
      GZ.store.audit('project', 'UPDATE', null, p);
      GZ.store.save();
      GZ.ui.toast('项目状态已改为「' + label + '」');
      GZ.reload();
    };
    GZ.ui.sheet({
      title: '修改项目状态',
      desc: '当前：' + (p.status === 'ACTIVE' ? '施工中' : p.status === 'DONE' ? '已完工' : '已结清'),
      actions: [
        { key: 'ACTIVE', label: '施工中', run: function () { set('ACTIVE', '施工中'); } },
        { key: 'DONE', label: '已完工', run: function () { set('DONE', '已完工'); } },
        { key: 'CLOSED', label: '已结清 / 归档', run: function () { set('CLOSED', '已结清'); } }
      ]
    });
  });
