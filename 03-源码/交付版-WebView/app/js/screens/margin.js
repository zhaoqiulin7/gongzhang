/* 毛利管控 · 项目毛利看板（预算 / 执行 / 结项三层）与预算明细编辑
   GZ-RB-028：三层体系的口径全部来自 domain（budgetOf / costOf / projectMargin /
   quoteVerdict / laborUnsettled / costByNode / marginAlerts），本文件只做排版与交互。
   回滚：删除本文件与 index.html 引用，项目详情页回到单一损益看板。 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui, CH = GZ.chart;

  var QUOTE_STATE_LABEL = { DRAFT: '草稿', QUOTED: '已报价', ACCEPTED: '已接单', REJECTED: '已放弃' };
  var QUOTE_STATE_CLS = { DRAFT: 'b-neutral', QUOTED: 'b-warn', ACCEPTED: 'b-ok', REJECTED: 'b-accent' };
  var VERDICT_META = {
    FEASIBLE: { cls: 'b-ok', text: '可行' },
    TIGHT: { cls: 'b-warn', text: '偏紧' },
    INFEASIBLE: { cls: 'b-accent', text: '不可行' },
    NO_BUDGET: { cls: 'b-neutral', text: '未编预算' }
  };

  function verdictBadge(v) {
    var m = (v && VERDICT_META[v.verdict]) || VERDICT_META.NO_BUDGET;
    return '<span class="badge ' + m.cls + '">' + m.text + '</span>';
  }
  function quoteBadge(p) {
    var st = p.quote_state || 'DRAFT';
    return '<span class="badge ' + (QUOTE_STATE_CLS[st] || 'b-neutral') + '">' + (QUOTE_STATE_LABEL[st] || '草稿') + '</span>';
  }
  function pct1(v) {
    if (v == null || !isFinite(v)) return '—';
    var n = v * 100;
    return (Math.abs(n - Math.round(n)) < 0.05 ? Math.round(n) : n.toFixed(1)) + '%';
  }
  /* 金额降序、去掉 0 值，图表不至于被空项撑开 */
  function typeItems(byType) {
    return GZ.domain.COST_TYPES.map(function (t) {
      return { key: t, label: GZ.domain.costTypeLabel(t), value: byType[t] || 0 };
    }).filter(function (i) { return i.value > 0; })
      .sort(function (a, b) { return b.value - a.value; });
  }
  function partyItems(byParty) {
    return Object.keys(byParty || {}).map(function (k) {
      var pt = k ? GZ.store.party(k) : null;
      return { label: pt ? pt.name : '未指定对象', value: byParty[k] };
    }).sort(function (a, b) { return b.value - a.value; })
      .filter(function (i) { return i.value > 0; });
  }
  function notFound(msg) {
    return {
      html: U.top({ title: '毛利看板', back: true }) +
        '<main class="main"><div class="empty"><div class="empty-t">项目不存在</div>' +
        '<div class="empty-s">' + GZ.esc(msg || '可能已被删除') + '</div></div></main>',
      title: '毛利看板'
    };
  }

  /* ══ 项目毛利看板 ══════════════════════════════════════════════ */
  GZ.screen('project-margin', {
    render: function (ctx) {
      var p = GZ.store.proj(ctx.seg[1]);
      if (!p) return notFound();
      var tab = ctx.query.tab || 'exec';
      var m = GZ.domain.projectMargin(p.id);
      var v = GZ.domain.quoteVerdict(p.id);
      var alerts = GZ.domain.marginAlerts().filter(function (a) { return a.projectId === p.id; });

      var html = U.top({
        title: '毛利看板', back: true,
        right: '<a class="btn btn--sm btn--ghost" href="#/project-budget/' + p.id + '">' + U.ic('edit', 'ic--14') + '预算</a>'
      });

      html += '<main class="main">';

      /* 项目摘要：合同额 + 三个关键数 */
      html += '<section class="card"><div class="card-bd">' +
        '<div class="row" style="align-items:center;gap:var(--s2)">' +
        '<span class="pj-code num">' + GZ.esc(GZ.domain.projectContractNo(p)) + '</span>' +
        quoteBadge(p) + verdictBadge(v) +
        '<span class="t12 muted" style="margin-left:auto">' + GZ.esc(p.short || '') + '</span></div>' +
        '<h2 class="hero-t" style="margin:var(--s2) 0 0">' + GZ.esc(p.name) + '</h2>' +
        '<div class="stat-grid" style="margin-top:var(--s3)">' +
        '<div class="stat"><div class="k">合同额</div><div class="v num">' + GZ.yuan(m.contract) + '</div></div>' +
        '<div class="stat"><div class="k">预算成本</div><div class="v num">' + GZ.yuan(m.budgetCost) + '</div></div>' +
        '<div class="stat stat--out"><div class="k">发生成本</div><div class="v num">' + GZ.yuan(m.incurredCost) + '</div></div>' +
        '<div class="stat stat--key"><div class="k">成本执行率</div><div class="v num">' + (m.budgetCost > 0 ? pct1(m.incurredCost / m.budgetCost) : '—') + '</div></div>' +
        '</div></div></section>';

      /* 三层切换：屏名以 project- 开头，router 自动高亮「项目」tab */
      html += '<div class="seg seg-3" style="margin-top:var(--s3)">' +
        segItem(p.id, 'budget', '预算毛利', tab) +
        segItem(p.id, 'exec', '执行毛利', tab) +
        segItem(p.id, 'review', '结项复盘', tab) +
        '</div>';

      if (tab === 'budget') html += renderBudget(p, m, v);
      else if (tab === 'review') html += renderReview(p, m, v);
      else html += renderExec(p, m, alerts);

      html += '</main>';
      return { html: html, title: '毛利看板' };
    }
  });

  function segItem(pjId, key, label, active) {
    return '<a class="seg-i' + (active === key ? ' seg-i--on' : '') + '" href="#/project-margin/' +
      pjId + '?tab=' + key + '">' + label + '</a>';
  }

  /* ── 预算层 ── */
  function renderBudget(p, m, v) {
    var items = typeItems(m.budgetByType);
    var html = '<section class="card" style="margin-top:var(--s3)"><div class="card-hd">' +
      '<div class="sec-t">预算毛利</div><span class="badge ' + ((v && VERDICT_META[v.verdict]) || VERDICT_META.NO_BUDGET).cls + '">' +
      ((v && VERDICT_META[v.verdict]) || VERDICT_META.NO_BUDGET).text + '</span></div><div class="card-bd">' +
      '<div class="stat-grid">' +
      '<div class="stat"><div class="k">预算成本</div><div class="v num">' + GZ.yuan(m.budgetCost) + '</div></div>' +
      '<div class="stat stat--in"><div class="k">预算毛利</div><div class="v num">' + GZ.yuan(m.budgetGross) + '</div></div>' +
      '<div class="stat"><div class="k">预算毛利率</div><div class="v num">' + pct1(m.budgetMargin) + '</div></div>' +
      '<div class="stat"><div class="k">目标毛利率</div><div class="v num">' + (m.targetMarginPct ? m.targetMarginPct + '%' : '未设') + '</div></div>' +
      '</div>';

    /* 报价结论：这是「报价阶段判断是否接单」的落点 */
    if (v && v.verdict === 'NO_BUDGET') {
      html += '<div class="notice mt3"><i class="ic ic--16 ic-bell"></i>' +
        '<span><b>还没有预算：</b>先按工序录入预算成本，才能判断这个报价能不能接。</span></div>';
    } else if (v && v.verdict === 'INFEASIBLE') {
      html += '<div class="notice mt3"><i class="ic ic--16 ic-bell"></i>' +
        '<span><b>不可行报价：</b>预算毛利率 ' + pct1(m.budgetMargin) + ' 低于目标 ' + m.targetMarginPct +
        '%，建议调价或压缩成本再决定。' + (m.quoteNote ? '<br>备注：' + GZ.esc(m.quoteNote) : '') + '</span></div>';
    } else if (v && v.verdict === 'TIGHT') {
      html += '<div class="notice mt3"><i class="ic ic--16 ic-bell"></i>' +
        '<span><b>偏紧：</b>预算毛利率 ' + pct1(m.budgetMargin) + ' 距目标 ' + m.targetMarginPct +
        '% 只差 ' + Math.abs(v.gap).toFixed(1) + ' 个百分点，接单前确认人工与材料还有压缩空间。</span></div>';
    } else {
      html += '<div class="notice mt3"><i class="ic ic--16 ic-bell"></i>' +
        '<span><b>可接单：</b>预算毛利率 ' + pct1(m.budgetMargin) + '，达到目标 ' + m.targetMarginPct + '%。</span></div>';
    }

    if (items.length) {
      html += '<div class="sec-hd" style="padding-left:0;padding-right:0"><div class="sec-t">预算成本构成</div>' +
        '<span class="sec-meta">按成本类型</span></div>';
      html += CH.donut(items, { title: '预算成本构成', centerSub: '预算合计' });
    }
    html += '<a class="btn btn--primary btn--block" href="#/project-budget/' + p.id + '" style="margin-top:var(--s4)">' +
      '录入 / 修改预算</a>';
    html += '</div></section>';
    return html;
  }

  /* ── 执行层 ── */
  function renderExec(p, m, alerts) {
    var typeItemsList = typeItems(m.byType);
    var pItems = partyItems(m.byParty);
    var seg = [
      { key: 'cash', label: '已付现金', value: m.cashCost },
      { key: 'unsettled', label: '未结清应付', value: m.unsettledCost },
      { key: 'bill', label: '未付结算单', value: m.billUnpaidCost }
    ];

    var html = '<section class="card" style="margin-top:var(--s3)"><div class="card-hd">' +
      '<div class="sec-t">执行毛利</div><span class="sec-meta">发生成本口径</span></div><div class="card-bd">' +
      '<div class="stat-grid">' +
      '<div class="stat stat--out"><div class="k">发生成本</div><div class="v num">' + GZ.yuan(m.incurredCost) + '</div></div>' +
      '<div class="stat stat--in"><div class="k">执行毛利</div><div class="v num">' + GZ.yuan(m.actualGross) + '</div></div>' +
      '<div class="stat stat--key"><div class="k">执行毛利率</div><div class="v num">' + pct1(m.actualMargin) + '</div></div>' +
      '<div class="stat"><div class="k">现金口径毛利率</div><div class="v num">' + pct1(m.cashMargin) + '</div></div>' +
      '</div>';

    /* 毛利虚高：本次需求的核心分析点 */
    if (m.overstateCents > 0) {
      html += '<div class="notice mt3"><i class="ic ic--16 ic-bell"></i><span>' +
        '<b>现金口径会高估毛利：</b>发生成本 ' + GZ.yuan(m.incurredCost) + ' 中，' +
        GZ.yuan(m.overstateCents) + ' 尚未付出（未结清 ' + GZ.yuan(m.unsettledCost) +
        ' + 未付结算单 ' + GZ.yuan(m.billUnpaidCost) + '）。' +
        '只看现金，毛利率会从 ' + pct1(m.actualMargin) + ' 被高估到 ' + pct1(m.cashMargin) +
        '（差 ' + m.overstatePp.toFixed(1) + ' 个百分点）。</span></div>';
    } else {
      html += '<div class="notice mt3"><i class="ic ic--16 ic-bell"></i>' +
        '<span>当前没有未结账成本，现金口径与发生成本口径一致。</span></div>';
    }

    /* 成本三段堆叠 + 类型分布 */
    html += '<div class="sec-hd" style="padding-left:0;padding-right:0"><div class="sec-t">成本构成</div>' +
      '<span class="sec-meta">已付 / 未结清 / 未付结算</span></div>';
    html += CH.stacked(seg, { title: '成本三段', height: 14 });

    if (typeItemsList.length) {
      html += '<div class="sec-hd" style="padding-left:0;padding-right:0"><div class="sec-t">按成本类型</div>' +
        '<span class="sec-meta">人工 / 材料 / 机械 / 分包</span></div>';
      html += CH.donut(typeItemsList, { title: '成本类型分布', centerSub: '发生成本' });
    }

    if (pItems.length) {
      html += '<div class="sec-hd" style="padding-left:0;padding-right:0"><div class="sec-t">按对象（分包单位）</div>' +
        '<span class="sec-meta">毛利贡献</span></div>';
      html += CH.bars(pItems, { unit: 'money' });
    }
    html += '</div></section>';

    /* 节点成本：分摊口径需明确标注 */
    var nodeRows = GZ.domain.costByNode(p.id);
    if (nodeRows.length) {
      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd">' +
        '<div class="sec-t">按工序的成本</div><span class="sec-meta">预算占比分摊</span></div>' +
        '<div class="card-bd" style="padding-top:0">' +
        '<div class="t11 muted" style="margin-bottom:var(--s2)">成本流水暂不挂工序，下表按各工序预算占项目总预算的比例分摊发生成本。</div>' +
        nodeRows.map(function (n) {
          var over = n.varianceCents > 0;
          return '<div class="kv" style="padding:7px 0;border-bottom:1px solid var(--line-soft)">' +
            '<span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
            (n.seq ? n.seq + '. ' : '') + GZ.esc(n.nodeName) + '</span>' +
            '<b class="num" style="white-space:nowrap;font-weight:600">' + GZ.yuan(n.incurredCents) +
            '<span class="t11 muted" style="font-weight:400"> / ' + GZ.money0(n.budgetCents) + '</span>' +
            (over ? ' <span class="badge b-accent">超</span>' : '') + '</b></div>';
        }).join('') + '</div></section>';
    }

    /* 预警 */
    if (alerts.length) {
      html += '<section class="card card--todo" style="margin-top:var(--s3)"><div class="card-hd">' +
        '<div class="sec-t">' + U.ic('bell', 'ic--16') + ' 毛利预警</div><span class="badge b-accent">' + alerts.length + ' 项</span></div>' +
        '<div class="card-bd">' + alerts.map(function (a) {
          return '<div class="row" style="padding:6px 0;gap:var(--s2)">' +
            '<span class="t12">' + GZ.esc(a.label) + '</span>' +
            '<b class="num t12" style="margin-left:auto">' + fmtAlert(a) + '</b></div>';
        }).join('') + '</div></section>';
    } else {
      var cfg = (GZ.store.get().settings || {}).marginAlert || {};
      html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0">' +
        (cfg.enabled ? '当前没有触发预警' : '毛利预警未开启，可在「我的 → 显示与提醒 → 更多设置」中开启') + '</p>';
    }

    return html;
  }

  function fmtAlert(a) {
    if (a.unit === '%') return a.actual.toFixed(1) + '% <span class="t11 muted">/ ' + a.threshold + '%</span>';
    if (a.unit === 'pp') return a.actual.toFixed(1) + 'pp <span class="t11 muted">/ ' + a.threshold + 'pp</span>';
    return GZ.yuan(a.actual) + ' <span class="t11 muted">/ ' + GZ.yuan(a.threshold) + '</span>';
  }

  /* ── 结项层（P0 给出预算 vs 实际；偏差原因分析在 P1 开放） ── */
  function renderReview(p, m) {
    var diff = m.incurredCost - m.budgetCost;
    var diffRate = m.budgetCost ? diff / m.budgetCost : null;
    var types = GZ.domain.COST_TYPES;
    var cats = types.map(function (t) { return { label: GZ.domain.costTypeLabel(t) }; });
    var budVals = types.map(function (t) { return m.budgetByType[t] || 0; });
    var actVals = types.map(function (t) { return m.byType[t] || 0; });

    var html = '<section class="card" style="margin-top:var(--s3)"><div class="card-hd">' +
      '<div class="sec-t">结项复盘</div><span class="sec-meta">预算 vs 实际</span></div><div class="card-bd">' +
      '<div class="stat-grid">' +
      '<div class="stat"><div class="k">预算成本</div><div class="v num">' + GZ.yuan(m.budgetCost) + '</div></div>' +
      '<div class="stat stat--out"><div class="k">实际发生</div><div class="v num">' + GZ.yuan(m.incurredCost) + '</div></div>' +
      '<div class="stat ' + (diff > 0 ? 'stat--out' : 'stat--in') + '"><div class="k">成本差异</div>' +
      '<div class="v num">' + (diff > 0 ? '+' : '') + GZ.money(diff) + '</div></div>' +
      '<div class="stat"><div class="k">差异率</div><div class="v num">' +
      (diffRate == null ? '—' : (diffRate > 0 ? '+' : '') + (diffRate * 100).toFixed(1) + '%') + '</div></div>' +
      '</div>';

    html += '<div class="sec-hd" style="padding-left:0;padding-right:0;margin-top:var(--s4)">' +
      '<div class="sec-t">按成本类型对比</div></div>';
    html += CH.columns(cats, [
      { name: '预算', values: budVals, color: 'var(--world-400)' },
      { name: '实际', values: actVals, color: 'var(--accent)' }
    ], { title: '预算与实际成本对比' });

    html += '<div class="notice mt3"><i class="ic ic--16 ic-bell"></i><span>' +
      '<b>偏差原因分析将在下一期开放：</b>届时可按「人工涨价 / 材料损耗 / 返工 / 工期延误 / 变更签证 / 其他」' +
      '逐项归因，并与历史同类项目对标。</span></div>';
    html += '</div></section>';
    return html;
  }

  /* ══ 预算明细编辑 ══════════════════════════════════════════════ */
  GZ.screen('project-budget', {
    render: function (ctx) {
      var p = GZ.store.proj(ctx.seg[1]);
      if (!p) return notFound();
      var m = GZ.domain.projectMargin(p.id);
      var v = GZ.domain.quoteVerdict(p.id);
      var bud = GZ.domain.budgetOf(p.id);

      var html = U.top({ title: '预算明细', back: true });

      html += '<main class="main">';

      /* 顶部实时结论：这是报价阶段判断接单的核心界面 */
      html += '<section class="card' + (v && v.verdict === 'INFEASIBLE' ? ' card--todo' : '') + '"><div class="card-bd">' +
        '<div class="row" style="align-items:center;gap:var(--s2)">' +
        '<span class="t14 b7">' + GZ.esc(p.short || p.name) + '</span>' +
        verdictBadge(v) + quoteBadge(p) + '</div>' +
        '<div class="stat-grid" style="margin-top:var(--s3)">' +
        '<div class="stat"><div class="k">合同额</div><div class="v num">' + GZ.yuan(m.contract) + '</div></div>' +
        '<div class="stat"><div class="k">预算成本</div><div class="v num">' + GZ.yuan(bud.total) + '</div></div>' +
        '<div class="stat ' + (m.budgetGross < 0 ? 'stat--out' : 'stat--in') + '"><div class="k">预算毛利</div>' +
        '<div class="v num">' + GZ.yuan(m.budgetGross) + '</div></div>' +
        '<div class="stat stat--key"><div class="k">预算毛利率</div><div class="v num">' + pct1(m.budgetMargin) + '</div></div>' +
        '</div>' +
        (v && v.verdict === 'INFEASIBLE'
          ? '<div class="notice mt3"><i class="ic ic--16 ic-bell"></i><span><b>低于目标 ' +
            m.targetMarginPct + '%：</b>这个报价按现预算不划算，可考虑调价或压缩成本。</span></div>'
          : '') +
        '</div></section>';

      /* 目标毛利率与报价状态（决定 verdict 的两个开关） */
      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-bd">' +
        '<div class="row" style="align-items:center"><span class="t12 muted">目标毛利率</span>' +
        '<div class="mini-seg" style="margin-left:auto">' +
        [1000, 1500, 2000, 2500].map(function (bp) {
          return '<a href="javascript:void 0" data-act="set-target-margin" data-arg="' + p.id +
            '" data-bp="' + bp + '" class="' + ((p.target_margin_bp || 0) === bp ? 'on' : '') + '">' +
            (bp / 100) + '%</a>';
        }).join('') + '</div></div>' +
        '<div class="btns" style="margin-top:var(--s3)">' +
        '<button class="btn ' + (p.quote_state === 'ACCEPTED' ? 'btn--primary' : 'btn--ghost') +
        '" type="button" data-act="set-quote-state" data-arg="' + p.id + '" data-state="ACCEPTED">标记已接单</button>' +
        '<button class="btn ' + (p.quote_state === 'REJECTED' ? 'btn--danger' : 'btn--ghost') +
        '" type="button" data-act="set-quote-state" data-arg="' + p.id + '" data-state="REJECTED">标记不可行</button>' +
        '</div></div></section>';

      /* 分组：来自基础业务档案的工序类别（名称与标准成本项都在「我的 → 基础业务档案」维护）。
         档案为空时给一个「未分类」兜底，保证仍能录预算。 */
      var procs = GZ.domain.processList();
      var groups = procs.map(function (pr) { return { id: pr.id, name: pr.name, note: pr.note || '' }; });
      if (!groups.length) groups = [{ id: '', name: '未分类（去档案添加工序类别）', note: '' }];

      html += groups.map(function (g) {
        var lines = bud.lines.filter(function (b) { return (b.process_id || '') === g.id; });
        var sum = lines.reduce(function (s, b) { return s + b.amount_cents; }, 0);
        var tpls = g.id ? GZ.domain.costTemplatesOf(g.id) : [];
        var existName = {};
        lines.forEach(function (b) { existName[b.name] = 1; });
        var pending = tpls.filter(function (t) { return !existName[t.name]; }).length;
        return '<section class="card" style="margin-top:var(--s3)"><div class="card-hd">' +
          '<div class="sec-t" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
          GZ.esc(g.name) + '</div>' +
          '<span class="sec-meta num">' + GZ.yuan(sum) + '</span></div>' +
          '<div class="card-bd" style="padding-top:0">' +
          (g.note ? '<p class="t11 muted" style="margin:0 0 6px">' + GZ.esc(g.note) + '</p>' : '') +
          (lines.length
            ? lines.map(function (b) {
              return '<div class="kv" style="padding:9px 0;border-bottom:1px solid var(--line-soft)">' +
                '<span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
                GZ.esc(b.name) +
                '<span class="badge b-neutral" style="margin-left:6px">' + GZ.domain.costTypeLabel(b.cost_type) + '</span></span>' +
                '<b class="num" style="white-space:nowrap;font-weight:600">' + GZ.yuan(b.amount_cents) +
                '<button class="btn btn--sm btn--ghost" type="button" style="margin-left:6px" ' +
                'data-act="budget-edit" data-arg="' + b.id + '">改</button></b></div>';
            }).join('')
            : '<p class="t12 muted" style="padding:8px 0">还没有预算项</p>') +
          '<div class="btns" style="margin-top:var(--s2)">' +
          (tpls.length
            ? '<button class="btn btn--sm btn--ghost" type="button" ' +
              'data-act="budget-apply-tpl" data-arg="' + p.id + '" data-process="' + g.id + '">' +
              '套用标准项' + (pending ? '（' + pending + '）' : '') + '</button>'
            : '') +
          '<button class="btn btn--sm btn--ghost" type="button" ' +
          'data-act="budget-new" data-arg="' + p.id + '" data-process="' + g.id + '">+ 添加成本项</button>' +
          '</div></div></section>';
      }).join('');

      html += '</main>';
      return { html: html, title: '预算明细' };
    }
  });

  /* ── 预算项编辑弹层 ── */
  /* ── 预算项编辑弹层：工序类别来自基础业务档案 ── */
  function budgetForm(pjId, b, processId) {
    var procs = GZ.domain.processList();
    var typeOpts = GZ.domain.COST_TYPES.map(function (t) {
      return '<option value="' + t + '"' + ((b ? b.cost_type : 'LABOR') === t ? ' selected' : '') + '>' +
        GZ.domain.costTypeLabel(t) + '</option>';
    }).join('');
    var curProc = b ? (b.process_id || '') : (processId || '');
    var procOpts = procs.map(function (p) {
      return '<option value="' + p.id + '"' + (curProc === p.id ? ' selected' : '') + '>' + GZ.esc(p.name) + '</option>';
    }).join('') || '<option value="">（档案里还没有工序类别）</option>';
    return '<div class="field"><label class="field-lb">成本项名称</label>' +
      '<div class="field-in"><input class="inp" id="bz-name" placeholder="如：水电开槽人工" value="' +
      GZ.esc(b ? b.name : '') + '"></div></div>' +
      '<div class="two"><div class="field"><label class="field-lb">成本类型</label>' +
      '<div class="field-in"><select class="inp" id="bz-type">' + typeOpts + '</select></div></div>' +
      '<div class="field"><label class="field-lb">工序类别</label>' +
      '<div class="field-in"><select class="inp" id="bz-process">' + procOpts + '</select></div></div></div>' +
      '<div class="two"><div class="field"><label class="field-lb">数量</label>' +
      '<div class="field-in"><input class="inp num" id="bz-qty" inputmode="decimal" placeholder="1" value="' +
      (b ? String(b.qty_milli / 1000) : '1') + '"></div></div>' +
      '<div class="field"><label class="field-lb">单位</label>' +
      '<div class="field-in"><input class="inp" id="bz-unit" placeholder="项 / ㎡ / 批" value="' +
      GZ.esc(b ? b.unit : '项') + '"></div></div></div>' +
      '<div class="field" style="margin-bottom:0"><label class="field-lb">单价（元）</label>' +
      '<div class="field-in"><input class="inp num" id="bz-price" inputmode="decimal" placeholder="0.00" value="' +
      (b ? GZ.centsToInput(b.unit_cost_cents) : '') + '"></div></div>' +
      '<p class="t11 muted" style="margin-top:8px">金额 = 数量 × 单价，四舍五入到分，与结算单同口径。' +
      '工序类别与标准成本项可在「我的 → 基础业务档案」里维护。</p>';
  }

  function readBudgetForm() {
    var name = (document.getElementById('bz-name') || {}).value || '';
    var type = (document.getElementById('bz-type') || {}).value || 'LABOR';
    var proc = (document.getElementById('bz-process') || {}).value || '';
    var unit = (document.getElementById('bz-unit') || {}).value || '';
    var qtyRaw = (document.getElementById('bz-qty') || {}).value || '1';
    var priceRaw = (document.getElementById('bz-price') || {}).value || '0';
    var qtyMilli = Math.round(parseFloat(String(qtyRaw).replace(/[^\d.]/g, '') || '0') * 1000);
    var unitCents = GZ.parseYuan(priceRaw);
    if (!String(name).trim()) return { ok: false, msg: '请填写成本项名称' };
    if (!(qtyMilli > 0)) return { ok: false, msg: '数量要大于 0' };
    if (!(unitCents > 0)) return { ok: false, msg: '单价要大于 0' };
    return {
      ok: true,
      patch: {
        name: String(name).trim(), cost_type: type, process_id: proc || '',
        unit: String(unit).trim() || '项',
        qty_milli: qtyMilli, unit_cost_cents: unitCents,
        amount_cents: GZ.domain.lineAmount(qtyMilli, unitCents)
      }
    };
  }

  /* 从基础业务档案套用该工序的标准成本项：同名已存在则跳过，不覆盖用户改过的金额 */
  GZ.action('budget-apply-tpl', function (el) {
    var pjId = el.getAttribute('data-arg');
    var prId = el.getAttribute('data-process');
    var tpls = GZ.domain.costTemplatesOf(prId);
    if (!tpls.length) { U.toast('这个工序还没有标准成本项', 'err'); return; }
    var db = GZ.store.get();
    db.budgets = db.budgets || [];
    var exist = {};
    db.budgets.filter(function (b) { return b.project_id === pjId; })
      .forEach(function (b) { exist[b.name] = 1; });
    var added = 0;
    tpls.forEach(function (t) {
      if (exist[t.name]) return;
      db.budgets.push({
        id: 'bz' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        project_id: pjId, node_id: null, process_id: prId,
        name: t.name, cost_type: t.cost_type,
        qty_milli: t.qty_milli, unit: t.unit, unit_cost_cents: t.unit_cost_cents,
        amount_cents: GZ.domain.lineAmount(t.qty_milli, t.unit_cost_cents), note: ''
      });
      added++;
    });
    GZ.store.save();
    U.toast(added ? '已套用 ' + added + ' 项标准成本' : '标准项都已在预算里了');
    GZ.reload();
  });

  GZ.action('budget-new', function (el) {
    var pjId = el.getAttribute('data-arg');
    var procId = el.getAttribute('data-process') || '';
    U.sheet({
      title: '新增成本项',
      body: budgetForm(pjId, null, procId),
      actions: [
        { key: 'cancel', label: '取消', cls: 'btn--ghost' },
        {
          key: 'save', label: '保存', cls: 'ok', run: function () {
            var r = readBudgetForm();
            if (!r.ok) { U.toast(r.msg, 'err'); return; }
            var db = GZ.store.get();
            db.budgets = db.budgets || [];
            var id = 'bz' + Date.now().toString(36);
            db.budgets.push(Object.assign({ id: id, project_id: pjId, node_id: null, note: '' }, r.patch));
            GZ.store.save();
            U.toast('已添加成本项');
            GZ.reload();
          }
        }
      ]
    });
  });

  GZ.action('budget-edit', function (el) {
    var id = el.getAttribute('data-arg');
    var db = GZ.store.get();
    var b = (db.budgets || []).filter(function (x) { return x.id === id; })[0];
    if (!b) { U.toast('这项预算不存在了', 'err'); return; }
    U.sheet({
      title: '修改成本项',
      body: budgetForm(b.project_id, b, b.process_id),
      actions: [
        {
          key: 'del', label: '删除', cls: 'btn--ghost', run: function () {
            U.confirm({ title: '删除这个成本项？', desc: '只删预算，不影响已录入的流水。', ok: '删除', danger: true })
              .then(function (ok) {
                if (!ok) return;
                var d = GZ.store.get();
                d.budgets = (d.budgets || []).filter(function (x) { return x.id !== id; });
                GZ.store.save();
                U.toast('已删除');
                GZ.reload();
              });
            return 'keepOpen';   /* 确认框已接管弹层，别让外层关掉它 */
          }
        },
        {
          key: 'save', label: '保存', cls: 'ok', run: function () {
            var r = readBudgetForm();
            if (!r.ok) { U.toast(r.msg, 'err'); return; }
            var d = GZ.store.get();
            var cur = (d.budgets || []).filter(function (x) { return x.id === id; })[0];
            if (!cur) return;
            Object.assign(cur, r.patch);
            GZ.store.save();
            U.toast('已保存');
            GZ.reload();
          }
        }
      ]
    });
  });

  /* ── 目标毛利率 / 报价状态 ── */
  GZ.action('set-target-margin', function (el) {
    var pjId = el.getAttribute('data-arg');
    var bp = parseInt(el.getAttribute('data-bp'), 10) || 0;
    var p = GZ.store.proj(pjId);
    if (!p) return;
    p.target_margin_bp = bp;
    GZ.store.save();
    U.toast('目标毛利率已设为 ' + (bp / 100) + '%');
    GZ.reload();
  });

  GZ.action('set-quote-state', function (el) {
    var pjId = el.getAttribute('data-arg');
    var state = el.getAttribute('data-state');
    var p = GZ.store.proj(pjId);
    if (!p) return;
    if (state === 'REJECTED') {
      U.confirm({
        title: '标记为不可行报价？',
        desc: '标记后项目卡会显示「不可行」红标，方便日后复盘为什么放弃。',
        ok: '标记不可行', danger: true
      }).then(function (ok) {
        if (!ok) return;
        p.quote_state = 'REJECTED';
        if (!p.quote_note) {
          var v = GZ.domain.quoteVerdict(pjId);
          p.quote_note = '预算毛利率 ' + (v && v.budgetMargin != null ? v.budgetMargin.toFixed(1) : '—') +
            '%，低于目标 ' + (p.target_margin_bp / 100) + '%';
        }
        GZ.store.save();
        U.toast('已标记为不可行报价');
        GZ.reload();
      });
      return;
    }
    p.quote_state = state;
    GZ.store.save();
    U.toast(state === 'ACCEPTED' ? '已标记接单' : '报价状态已更新');
    GZ.reload();
  });
})(window);
