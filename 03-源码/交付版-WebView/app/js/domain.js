/* 工账 GONGZHANG · 口径引擎（唯一计算入口）
   现金口径：余额 / 月度收支 / 账户 / 未结款
   合同口径：合同额 / 节点 / 毛利 / 未收
   所有聚合都在这里算，界面只格式化。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  var D = GZ.domain = {};

  function alive(t) { return !t.deleted_at; }
  function counted(t) { return t.counted_in_balance !== 0; }
  /* GZ-RB-002 现金口径：仅已结清（或已付待业主确认）计入余额/月结/损益；未结清只进对账待付。
     回滚：把 cash(t) 的调用改回 counted(t)。 */
  function cash(t) { return counted(t) && (t.settle_state === 'SETTLED' || t.review_state === 'PENDING'); }
  function inMonth(t, ym) { return t.occurred_on.slice(0, 7) === ym; }

  /* ---------- 账户与余额（现金口径） ---------- */
  D.accountBalance = function (accId) {
    var db = GZ.store.get(), a = GZ.store.acc(accId);
    if (!a) return 0;
    var bal = a.opening_cents || 0;
    db.txns.forEach(function (t) {
      if (!alive(t)) return;
      if (t.type === 'INCOME' && t.account_id === accId && cash(t)) bal += t.amount_cents;
      else if (t.type === 'EXPENSE' && t.account_id === accId && cash(t)) bal -= t.amount_cents;
      else if (t.type === 'TRANSFER') {
        if (t.account_id === accId) bal -= t.amount_cents;
        if (t.to_account_id === accId) bal += t.amount_cents;
      }
    });
    return bal;
  };

  D.accountRows = function () {
    return GZ.store.get().accounts.filter(function (a) { return !a.deleted_at; })
      .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); })
      .map(function (a) {
        return Object.assign({}, a, { balance: D.accountBalance(a.id) });
      });
  };

  D.available = function () {
    return D.accountRows().filter(function (a) { return !a.closed_at; })
      .reduce(function (s, a) { return s + a.balance; }, 0);
  };

  /* ---------- 月度收支 ---------- */
  D.monthSummary = function (ym) {
    var income = 0, expense = 0, count = 0;
    GZ.store.live().forEach(function (t) {
      if (!cash(t) || !inMonth(t, ym)) return;
      if (t.type === 'INCOME') { income += t.amount_cents; count++; }
      else if (t.type === 'EXPENSE') { expense += t.amount_cents; count++; }
    });
    return { ym: ym, income: income, expense: expense, net: income - expense, count: count };
  };

  D.monthTxns = function (ym) {
    return GZ.store.live().filter(function (t) { return inMonth(t, ym); })
      .sort(function (a, b) {
        if (a.occurred_on !== b.occurred_on) return a.occurred_on < b.occurred_on ? 1 : -1;
        if ((a.created_at || '') !== (b.created_at || '')) return (a.created_at || '') < (b.created_at || '') ? 1 : -1;
        return 0;
      });
  };

  /* ---------- GZ-RB-029 流水视图：全年 / 月度 / 日期范围 ---------- */
  /* 按日期范围取流水：口径与月度视图一致（含未结清与转账，转账由界面标注不计损益）。
     from / to 为 YYYY-MM-DD，任一为空表示该端不限。 */
  D.rangeTxns = function (from, to) {
    var f = String(from || ''), t = String(to || '');
    return GZ.store.live().filter(function (x) {
      if (!x || !x.occurred_on) return false;
      if (f && x.occurred_on < f) return false;
      if (t && x.occurred_on > t) return false;
      return true;
    }).sort(function (a, b) {
      if (a.occurred_on !== b.occurred_on) return a.occurred_on < b.occurred_on ? 1 : -1;
      if ((a.created_at || '') !== (b.created_at || '')) return (a.created_at || '') < (b.created_at || '') ? 1 : -1;
      return 0;
    });
  };

  /* GZ-RB-032：流水导航的可用月份范围 = 实际流水的最早 / 最晚月份。
     不能用 meta.ledger_start（账本建立日）：用户补录更早的流水后仍要能翻到；
     最早月为当前月时也不封锁历史翻页。 */
  D.txnMonthRange = function () {
    var min = '', max = '';
    GZ.store.live().forEach(function (t) {
      var d = t && t.occurred_on;
      if (!d) return;
      var ym = String(d).slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) return;
      if (!min || ym < min) min = ym;
      if (!max || ym > max) max = ym;
    });
    var cur = GZ.store.today().slice(0, 7);
    if (!min) min = cur;
    if (!max || max < cur) max = cur;
    return { minYM: min, maxYM: max };
  };

  /* 单月汇总：全局与项目筛选统一现金口径（FIN-05）。
     指定项目时不再混入未结清，避免同页切换筛选后总额漂移；
     权责口径如需展示，必须由界面显式开关并标注「含应付/应收」。 */
  D.monthAgg = function (ym, projId) {
    if (!projId) return D.monthSummary(ym);
    var income = 0, expense = 0, count = 0;
    GZ.store.live().forEach(function (t) {
      if (t.project_id !== projId || !t.occurred_on || t.occurred_on.slice(0, 7) !== ym) return;
      if (t.type === 'TRANSFER' || !cash(t)) return;
      if (t.type === 'INCOME') income += t.amount_cents;
      else if (t.type === 'EXPENSE') expense += t.amount_cents;
      count++;
    });
    return { ym: ym, income: income, expense: expense, net: income - expense, count: count };
  };

  /* 按日期范围的收支汇总：与 monthAgg 一致，项目筛选同样走现金口径 */
  D.rangeSummary = function (from, to, projId) {
    var f = String(from || ''), t2 = String(to || '');
    var income = 0, expense = 0, count = 0;
    GZ.store.live().forEach(function (t) {
      if (!t || !t.occurred_on) return;
      if (f && t.occurred_on < f) return;
      if (t2 && t.occurred_on > t2) return;
      if (projId && t.project_id !== projId) return;
      if (!cash(t)) return;
      if (t.type === 'INCOME') { income += t.amount_cents; count++; }
      else if (t.type === 'EXPENSE') { expense += t.amount_cents; count++; }
    });
    return { income: income, expense: expense, net: income - expense, count: count };
  };

  D.daySummary = function (iso) {
    var income = 0, expense = 0;
    GZ.store.live().forEach(function (t) {
      if (t.occurred_on !== iso || !cash(t)) return;
      if (t.type === 'INCOME') income += t.amount_cents;
      else if (t.type === 'EXPENSE') expense += t.amount_cents;
    });
    return { income: income, expense: expense };
  };

  /* 上月末余额 = 可用余额 − 本月净额 */
  D.lastMonthEnd = function (ym) { return D.available() - D.monthSummary(ym).net; };

  /* ---------- 项目（合同口径 + 现金口径） ---------- */
  D.projectPnl = function (pjId) {
    var p = GZ.store.proj(pjId);
    if (!p) return null;
    var income = 0, expense = 0;
    GZ.store.live().forEach(function (t) {
      if (t.project_id !== pjId || !cash(t)) return;
      if (t.type === 'INCOME') income += t.amount_cents;
      else if (t.type === 'EXPENSE') expense += t.amount_cents;
    });
    var gross = p.contract_cents - expense;
    var margin = p.contract_cents ? gross / p.contract_cents : null;
    return {
      contract: p.contract_cents, income: income, expense: expense,
      gross: gross, margin: margin, unreceived: p.contract_cents - income,
      cashNet: income - expense, over: income > p.contract_cents
    };
  };

  /* 一次遍历算出「项目 → 现金收支」，供列表/汇总复用。
     旧实现 projectPnl 每个项目扫一遍全表，1000 项目 × 30000 流水 = 3000 万次。 */
  function pnlIndex() {
    var m = {};
    GZ.store.live().forEach(function (t) {
      if (!t.project_id || !cash(t)) return;
      var o = m[t.project_id] || (m[t.project_id] = { income: 0, expense: 0 });
      if (t.type === 'INCOME') o.income += t.amount_cents;
      else if (t.type === 'EXPENSE') o.expense += t.amount_cents;
    });
    return m;
  }
  function pnlFrom(p, a) {
    var income = (a && a.income) || 0, expense = (a && a.expense) || 0;
    var gross = p.contract_cents - expense;
    return {
      contract: p.contract_cents, income: income, expense: expense,
      gross: gross, margin: p.contract_cents ? gross / p.contract_cents : null,
      unreceived: p.contract_cents - income, cashNet: income - expense,
      over: income > p.contract_cents
    };
  }
  function nodeIndex() {
    var m = {};
    GZ.store.get().nodes.forEach(function (n) {
      if (!n || n.deleted_at) return;
      var o = m[n.project_id] || (m[n.project_id] = { done: 0, total: 0 });
      o.total++;
      if (n.state === 'DONE') o.done++;
    });
    return m;
  }

  D.projectTotals = function () {
    var agg = pnlIndex(), contract = 0, income = 0, expense = 0;
    GZ.store.liveProjects().forEach(function (p) {
      contract += p.contract_cents;
      var a = agg[p.id];
      if (a) { income += a.income; expense += a.expense; }
    });
    return { contract: contract, income: income, expense: expense };
  };

  D.projectList = function (status) {
    var order = { ACTIVE: 0, DONE: 1, CLOSED: 2 };
    var agg = pnlIndex(), nodes = nodeIndex();
    return GZ.store.liveProjects().filter(function (p) {
      if (status && status !== 'ALL' && p.status !== status) return false;
      return true;
    }).sort(function (a, b) {
      var d = (order[a.status] || 0) - (order[b.status] || 0);
      if (d) return d;
      return a.start_on < b.start_on ? 1 : -1;
    }).map(function (p) {
      var na = nodes[p.id] || { done: 0, total: 0 };
      return Object.assign({}, p, {
        pnl: pnlFrom(p, agg[p.id]),
        nodeDone: na.done, nodeTotal: na.total,
        progress: na.total ? na.done / na.total : 0
      });
    });
  };

  D.projectNodes = function (pjId) {
    return GZ.store.get().nodes.filter(function (n) { return n.project_id === pjId; })
      .sort(function (a, b) { return a.seq - b.seq; });
  };

  /* 节点已收：一次遍历建索引，避免每个节点都扫一遍全表（3000 节点 × 30000 流水）。 */
  function nodeReceivedIndex() {
    var m = {};
    GZ.store.live().forEach(function (t) {
      if (t.type !== 'INCOME' || !t.project_node_id || !counted(t)) return;
      m[t.project_node_id] = (m[t.project_node_id] || 0) + t.amount_cents;
    });
    return m;
  }

  D.nodeView = function (n, receivedMap) {
    var received;
    if (receivedMap) {
      received = receivedMap[n.id] || 0;
    } else {
      received = 0;
      GZ.store.live().forEach(function (t) {
        if (t.project_node_id === n.id && t.type === 'INCOME' && counted(t)) received += t.amount_cents;
      });
    }
    var unreceived = Math.max(n.amount_cents - received, 0);
    var today = GZ.store.today();
    return Object.assign({}, n, {
      received: received, unreceived: unreceived, paid: received >= n.amount_cents,
      overdue: received < n.amount_cents && n.due_on && n.due_on < today,
      daysToDue: n.due_on ? GZ.diffDays(n.due_on, today) : null
    });
  };

  D.projectNodeViews = function (pjId) {
    return D.projectNodes(pjId).map(D.nodeView);
  };

  /* ---------- GZ-RB-021 工程进度：节点字段与完成状态一致性 ---------- */
  /* 节点状态与实际完成时间互为约束：
     填了实际完成时间 ⇒ 视为完工（DONE）；清空 ⇒ 退回未开始（PLANNED）。
     约定交付时间（due_on）只作计划口径，不驱动状态。 */
  D.nodeStateOf = function (completedOn, currentState) {
    if (completedOn) return 'DONE';
    return currentState === 'DONE' ? 'PLANNED' : (currentState || 'PLANNED');
  };

  /* 节点字段编辑校验：返回 {ok:true, patch:{...}} 或 {ok:false, msg:'提示文案'} */
  D.nodePatch = function (n, input) {
    var name = String(input.name == null ? (n.name || '') : input.name).trim();
    if (!name) return { ok: false, msg: '节点名称不能为空' };
    var due = String(input.due_on == null ? (n.due_on || '') : input.due_on).trim();
    if (due && !GZ.isRealDate(due)) return { ok: false, msg: '约定交付时间无效，请重新选择' };
    var done = String(input.completed_on == null ? (n.completed_on || '') : input.completed_on).trim();
    if (done && !GZ.isRealDate(done)) return { ok: false, msg: '实际完成时间无效，请重新选择' };
    return {
      ok: true,
      patch: {
        name: name,
        short: name.slice(0, 4),
        due_on: due || null,
        completed_on: done || null,
        state: D.nodeStateOf(done || null, n.state)
      }
    };
  };

  /* ---------- GZ-RB-021 合同编号：生成与唯一性 ---------- */
  /* 自动生成规则与工程代码一致（GZ-年份-序号），口径与 seed / store 迁移共用 GZ.genContractNo */
  D.nextContractNo = function (year) {
    var y = year || GZ.parseISO(GZ.store.today()).getFullYear();
    return GZ.genContractNo(GZ.store.get().projects || [], y);
  };

  /* 合同编号（展示用兜底：历史项目未回填时先按工程代码同规则生成一个） */
  D.projectContractNo = function (p) {
    if (!p) return '';
    if (p.contract_no) return p.contract_no;
    var y = GZ.parseISO(p.start_on || GZ.store.today()).getFullYear();
    return GZ.genContractNo(GZ.store.get().projects || [], y);
  };

  /* 合同编号唯一性校验：重复时返回占用它的项目，否则 null
     （exceptProjectId 用于编辑态排除自身） */
  D.contractNoConflict = function (no, exceptProjectId) {
    var v = String(no == null ? '' : no).trim();
    if (!v) return null;
    var norm = v.toUpperCase();
    var list = GZ.store.get().projects || [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p || p.deleted_at) continue;
      if (exceptProjectId && p.id === exceptProjectId) continue;
      if (String(p.contract_no || '').trim().toUpperCase() === norm) return p;
    }
    return null;
  };

  /* 冲突提示文案：「该合同编号已被X项目使用」 */
  D.contractNoConflictMsg = function (no, exceptProjectId) {
    var p = D.contractNoConflict(no, exceptProjectId);
    if (!p) return null;
    return '该合同编号已被' + (p.name || '其他项目') + '项目使用';
  };

  /* ---------- 结算单 ---------- */
  /* 一次扫流水与明细建索引：列表页要一次算几十张单的已付/行数，
     逐张 settlementView 会变成 O(单数 × 流水数)。索引口径与原实现完全一致。 */
  D.settlementIndex = function () {
    var paid = {}, pays = {}, lines = {};
    GZ.store.live().forEach(function (t) {
      if (!t.settlement_id || t.type !== 'EXPENSE') return;
      paid[t.settlement_id] = (paid[t.settlement_id] || 0) + t.amount_cents;
      (pays[t.settlement_id] = pays[t.settlement_id] || []).push(t);
    });
    var all = GZ.store.get().settlementLines || [];
    for (var i = 0; i < all.length; i++) {
      var l = all[i];
      if (!l) continue;
      (lines[l.settlement_id] = lines[l.settlement_id] || []).push(l);
    }
    Object.keys(lines).forEach(function (k) { lines[k].sort(function (a, b) { return a.seq - b.seq; }); });
    Object.keys(pays).forEach(function (k) {
      pays[k].sort(function (a, b) {
        if (a.occurred_on !== b.occurred_on) return a.occurred_on < b.occurred_on ? -1 : 1;
        return (a.created_at || '') < (b.created_at || '') ? -1 : 1;
      });
    });
    return { paid: paid, pays: pays, lines: lines };
  };

  D.settlementView = function (st, idx) {
    if (!st) return null;
    var paid = 0, pays = [], lines = [];
    if (idx) {
      paid = idx.paid[st.id] || 0;
      pays = (idx.pays[st.id] || []).slice();
      lines = (idx.lines[st.id] || []).slice();
    } else {
      GZ.store.live().forEach(function (t) {
        if (t.settlement_id === st.id && t.type === 'EXPENSE') { paid += t.amount_cents; pays.push(t); }
      });
      lines = GZ.store.get().settlementLines.filter(function (l) { return l.settlement_id === st.id; })
        .sort(function (a, b) { return a.seq - b.seq; });
      pays.sort(function (a, b) {
        if (a.occurred_on !== b.occurred_on) return a.occurred_on < b.occurred_on ? -1 : 1;
        return (a.created_at || '') < (b.created_at || '') ? -1 : 1;
      });
    }
    var zones = [];
    lines.forEach(function (l) {
      if (zones.indexOf(l.zone) < 0) zones.push(l.zone);
    });
    var unpaid = Math.max(st.total_cents - paid, 0);
    return Object.assign({}, st, {
      paid: paid, unpaid: unpaid, lines: lines, zones: zones,
      zoneCount: zones.length, lineCount: lines.length,
      pays: pays,
      status2: st.status === 'VOID' ? 'VOID' : (paid >= st.total_cents ? 'PAID' : st.status)
    });
  };

  D.settlementList = function (pjId) {
    var idx = D.settlementIndex();
    return GZ.store.liveSettlements().filter(function (s) { return !pjId || s.project_id === pjId; })
      .map(function (s) { return D.settlementView(s, idx); });
  };

  /* ---------- GZ-RB-028 毛利管控：预算毛利 / 执行毛利 / 结项复盘 ----------
     成本口径（唯一入口，界面只格式化，不自行求和）：
       cash       已付现金成本：只算 SETTLED / PENDING（与 projectPnl 一致）
       unsettled  未结清应付：counted 但未结清；人工最容易落在这里
       billUnpaid 未付结算单：已确认但未付完的分包/工人结算
       incurred   发生成本（主口径）= cash + unsettled + billUnpaid
     为什么必须用 incurred：只用 cash 会把「干了活、还没结账」的人工成本漏掉，
     毛利率被系统性高估。种子 pj1 实测：现金 96.1% / 发生成本 92.6% / 含未付结算单 87.6%。
     回滚：删除本段，界面回退到 projectPnl（现金口径）。 */
  var COST_TYPE_LABEL = { LABOR: '人工', MATERIAL: '材料', MACHINE: '机械', SUBCONTRACT: '分包', OTHER: '其他' };
  D.costTypeLabel = function (t) { return COST_TYPE_LABEL[t] || '其他'; };
  D.COST_TYPES = ['LABOR', 'MATERIAL', 'MACHINE', 'SUBCONTRACT', 'OTHER'];

  function categoryCostType(t) {
    var c = GZ.store.cat(t.category_id);
    return (c && c.cost_type) || 'OTHER';
  }

  /* 预算：项目维度汇总，同时给出成本类型/工序两个拆分（供图表使用） */
  D.budgetOf = function (pjId) {
    var lines = (GZ.store.get().budgets || []).filter(function (b) {
      return b && b.project_id === pjId && !b.deleted_at;
    }).sort(function (a, b) {
      var ap = a.process_id || '', bp = b.process_id || '';
      if (ap !== bp) return ap < bp ? -1 : 1;
      var an = a.node_id || '', bn = b.node_id || '';
      if (an !== bn) return an < bn ? -1 : 1;
      return (a.name || '') < (b.name || '') ? -1 : 1;
    });
    var total = 0, byType = {}, byNode = {}, byProcess = {};
    lines.forEach(function (b) {
      var amt = Math.round(b.amount_cents || 0);
      total += amt;
      var t = b.cost_type || 'OTHER';
      byType[t] = (byType[t] || 0) + amt;
      var k = b.node_id || '';
      byNode[k] = (byNode[k] || 0) + amt;
      var pk = b.process_id || '';
      byProcess[pk] = (byProcess[pk] || 0) + amt;
    });
    return { total: total, byType: byType, byNode: byNode, byProcess: byProcess, lines: lines };
  };

  /* ── GZ-RB-028b 工序类别库与标准成本项（基础业务档案，跨项目复用） ── */
  D.processList = function (includeInactive) {
    return (GZ.store.get().processes || []).filter(function (p) {
      return p && !p.deleted_at && (includeInactive || p.active !== 0);
    }).sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
  };

  D.costTemplatesOf = function (processId, includeInactive) {
    return (GZ.store.get().costTemplates || []).filter(function (t) {
      return t && !t.deleted_at && t.process_id === processId &&
        (includeInactive || t.active !== 0);
    }).sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
  };

  D.processName = function (id) {
    var p = (GZ.store.get().processes || []).filter(function (x) { return x && x.id === id; })[0];
    return p ? p.name : '未分类';
  };

  /* 标准成本项数量（档案页与预算页提示用） */
  D.costTemplateCount = function (processId) {
    return D.costTemplatesOf(processId, true).length;
  };

  /* 执行成本：现金 / 未结清 / 未付结算单 三段 */
  D.costOf = function (pjId) {
    var cashCost = 0, unsettled = 0, byType = {}, byParty = {};
    GZ.store.live().forEach(function (t) {
      if (t.type !== 'EXPENSE' || t.project_id !== pjId || !counted(t)) return;
      var ct = categoryCostType(t);
      var isCash = (t.settle_state === 'SETTLED' || t.review_state === 'PENDING');
      if (isCash) {
        cashCost += t.amount_cents;
        byType[ct] = (byType[ct] || 0) + t.amount_cents;
        var pk = t.party_id || '';
        byParty[pk] = (byParty[pk] || 0) + t.amount_cents;
      } else {
        unsettled += t.amount_cents;
        byType[ct] = (byType[ct] || 0) + t.amount_cents;
        var pk2 = t.party_id || '';
        byParty[pk2] = (byParty[pk2] || 0) + t.amount_cents;
      }
    });
    /* 未付结算单视为已承诺的分包成本（结算单文档口径即「分包结算」） */
    var billUnpaid = 0;
    D.settlementList(pjId).forEach(function (s) {
      if (s.status2 === 'CONFIRMED' && s.unpaid > 0) billUnpaid += s.unpaid;
    });
    if (billUnpaid) byType.SUBCONTRACT = (byType.SUBCONTRACT || 0) + billUnpaid;
    return {
      cash: cashCost, unsettled: unsettled, billUnpaid: billUnpaid,
      incurred: cashCost + unsettled + billUnpaid,
      byType: byType, byParty: byParty
    };
  };

  /* 节点维度成本：流水没有 project_node_id（只有收入会挂节点），
     P0 按「该工序预算占项目总预算的比例」分摊已发生成本，并标注为分摊口径；
     P1 支持在流水上直接选工序后改为直接归集。
     回滚：删除本函数，节点卡片不显示成本。 */
  D.costByNode = function (pjId) {
    var nodes = D.projectNodes(pjId);
    var bud = D.budgetOf(pjId);
    var cost = D.costOf(pjId);
    var totalBudget = bud.total || 0;
    return nodes.map(function (n) {
      var b = bud.byNode[n.id] || 0;
      var ratio = totalBudget ? b / totalBudget : 0;
      var incurred = Math.round(cost.incurred * ratio);
      return {
        nodeId: n.id, nodeName: n.name, seq: n.seq, state: n.state,
        completedOn: n.completed_on || null, contractCents: n.amount_cents,
        budgetCents: b, incurredCents: incurred, cashCents: Math.round(cost.cash * ratio),
        varianceCents: incurred - b, ratio: ratio, allocated: true
      };
    }).concat([{
      nodeId: '', nodeName: '项目级公共成本', seq: 0, state: null,
      completedOn: null, contractCents: 0, budgetCents: bud.byNode[''] || 0,
      incurredCents: Math.round(cost.incurred * (totalBudget ? (bud.byNode[''] || 0) / totalBudget : 0)),
      cashCents: Math.round(cost.cash * (totalBudget ? (bud.byNode[''] || 0) / totalBudget : 0)),
      varianceCents: 0, ratio: totalBudget ? (bud.byNode[''] || 0) / totalBudget : 0, allocated: true
    }]).filter(function (x) { return x.budgetCents > 0 || x.nodeId; });
  };

  /* 三层毛利汇总 */
  D.projectMargin = function (pjId) {
    var p = GZ.store.proj(pjId);
    if (!p) return null;
    var contract = p.contract_cents || 0;
    var bud = D.budgetOf(pjId);
    var cost = D.costOf(pjId);
    var budgetGross = contract - bud.total;
    var actualGross = contract - cost.incurred;
    var cashGross = contract - cost.cash;
    var overstate = cost.incurred - cost.cash;
    return {
      id: p.id, contract: contract,
      /* 预算层 */
      budgetCost: bud.total, budgetGross: budgetGross,
      budgetMargin: contract ? budgetGross / contract : null,
      /* 执行层 */
      cashCost: cost.cash, unsettledCost: cost.unsettled, billUnpaidCost: cost.billUnpaid,
      incurredCost: cost.incurred, committedCost: cost.unsettled + cost.billUnpaid,
      actualGross: actualGross, actualMargin: contract ? actualGross / contract : null,
      cashGross: cashGross, cashMargin: contract ? cashGross / contract : null,
      costOver: Math.max(cost.incurred - bud.total, 0),
      /* 毛利虚高：现金口径与发生成本口径的差额 */
      overstateCents: overstate,
      overstatePp: contract ? overstate / contract * 100 : 0,
      byType: cost.byType, byParty: cost.byParty, budgetByType: bud.byType, budgetByNode: bud.byNode,
      quoteState: p.quote_state || 'DRAFT',
      targetMarginPct: (p.target_margin_bp || 0) / 100,
      quoteNote: p.quote_note || ''
    };
  };

  /* 报价可行性：预算毛利率 vs 目标毛利率（缺口 ≤3pp 判偏紧） */
  D.quoteVerdict = function (pjId) {
    var m = D.projectMargin(pjId);
    if (!m) return null;
    var bm = m.budgetMargin == null ? null : m.budgetMargin * 100;
    var target = m.targetMarginPct;
    var verdict;
    if (!m.budgetCost) verdict = 'NO_BUDGET';
    else if (m.quoteState === 'REJECTED') verdict = 'INFEASIBLE';
    else if (!target) verdict = 'TIGHT';
    else if (bm >= target) verdict = 'FEASIBLE';
    else if (bm >= target - 3) verdict = 'TIGHT';
    else verdict = 'INFEASIBLE';
    return { verdict: verdict, budgetMargin: bm, target: target, gap: bm == null ? null : bm - target };
  };

  D.quoteVerdictText = function (v) {
    return v === 'FEASIBLE' ? '可行' : v === 'TIGHT' ? '偏紧' : v === 'INFEASIBLE' ? '不可行' : '未编预算';
  };

  /* 人工未结账：LABOR 分类的未结清支出 + 未付结算单。
     这是「毛利虚高」的主要来源，单独暴露供界面提示。 */
  D.laborUnsettled = function (pjId) {
    var labor = 0;
    GZ.store.live().forEach(function (t) {
      if (t.type !== 'EXPENSE' || !counted(t)) return;
      if (pjId && t.project_id !== pjId) return;
      if (t.settle_state !== 'UNSETTLED' || t.review_state === 'PENDING') return;
      if (categoryCostType(t) !== 'LABOR') return;
      var party = t.party_id ? GZ.store.party(t.party_id) : null;
      /* 人工类但对象明确是供应商时不并入人工 */
      if (party && party.type !== 'WORKER' && party.type !== 'CREW') return;
      labor += t.amount_cents;
    });
    D.settlementList(pjId).forEach(function (s) {
      if (s.status2 === 'CONFIRMED' && s.unpaid > 0) labor += s.unpaid;
    });
    return labor;
  };

  /* 毛利预警：规则一律读 settings.marginAlert，不硬编码（现有 todos 硬编码 ±7 天是反面教材）。
     返回 [{ projectId, project, rule, level, label, actual, threshold, unit }]；
     全局现金安全垫规则 projectId 为 null。 */
  D.marginAlerts = function () {
    var s = (GZ.store.get().settings || {}).marginAlert;
    if (!s || !s.enabled) return [];
    var out = [];
    GZ.store.liveProjects().forEach(function (p) {
      var m = D.projectMargin(p.id);
      if (!m || !m.contract) return;
      var actualPct = m.actualMargin == null ? null : m.actualMargin * 100;
      var costRatio = m.incurredCost / m.contract * 100;
      if (actualPct != null && actualPct < (s.minMarginPct || 0)) {
        out.push({
          projectId: p.id, project: p, rule: 'minMargin', level: 'bad',
          label: '毛利率低于下限', actual: actualPct, threshold: s.minMarginPct || 0, unit: '%'
        });
      }
      if (costRatio > (s.maxCostRatioPct || 100)) {
        out.push({
          projectId: p.id, project: p, rule: 'costRatio', level: 'warn',
          label: '成本占合同比超限', actual: costRatio, threshold: s.maxCostRatioPct || 100, unit: '%'
        });
      }
      if (m.overstatePp > (s.overstatePct == null ? 5 : s.overstatePct)) {
        out.push({
          projectId: p.id, project: p, rule: 'overstate', level: 'warn',
          label: '人工未结账致毛利虚高', actual: m.overstatePp,
          threshold: s.overstatePct == null ? 5 : s.overstatePct, unit: 'pp'
        });
      }
    });
    var avail = D.available();
    if (s.cashFloorCents && avail < s.cashFloorCents) {
      out.push({
        projectId: null, project: null, rule: 'cashFloor', level: 'warn',
        label: '可用现金低于安全垫', actual: avail, threshold: s.cashFloorCents, unit: '元'
      });
    }
    return out;
  };

  /* 全局毛利汇总（报表/看板顶部四指标用） */
  D.marginTotals = function () {
    var t = { contract: 0, budgetCost: 0, budgetGross: 0, cashCost: 0, incurredCost: 0, actualGross: 0, overstate: 0, count: 0 };
    GZ.store.liveProjects().forEach(function (p) {
      var m = D.projectMargin(p.id);
      if (!m) return;
      t.contract += m.contract; t.budgetCost += m.budgetCost; t.budgetGross += m.budgetGross;
      t.cashCost += m.cashCost; t.incurredCost += m.incurredCost; t.actualGross += m.actualGross;
      t.overstate += m.overstateCents; t.count++;
    });
    t.budgetMargin = t.contract ? t.budgetGross / t.contract : null;
    t.actualMargin = t.contract ? t.actualGross / t.contract : null;
    t.cashMargin = t.contract ? (t.contract - t.cashCost) / t.contract : null;
    return t;
  };

  /* ---------- 单价体系与结算标准（价格目录） ----------
     GZ-RB-020 结算建单按「结算对象 → 默认体系 → 结算项目」自动带价；
     回滚：删除本段并把结算建单页改回手填单价。 */
  D.priceBooks = function (partyId) { return GZ.store.booksOf(partyId); };
  D.defaultBook = function (partyId) { return GZ.store.defaultBookOf(partyId); };
  D.priceItems = function (bookId) { return GZ.store.itemsOfBook(bookId); };

  /* 结算对象的价格目录：默认体系的结算项目优先，其次该对象的其它体系 */
  D.priceCatalog = function (partyId) {
    var books = GZ.store.booksOf(partyId);
    var book = books.filter(function (b) { return !!b.is_default; })[0] || books[0] || null;
    var items = book ? GZ.store.itemsOfBook(book.id) : [];
    var others = [];
    books.forEach(function (b) { if (!book || b.id !== book.id) others = others.concat(GZ.store.itemsOfBook(b.id)); });
    return {
      partyId: partyId, books: books, book: book,
      items: items,            /* 默认体系下的结算项目 */
      allItems: items.concat(others),
      empty: !items.length
    };
  };

  /* 按名称（可带区域/单位）匹配结算对象名下的结算项目
     返回 { item, price_item_id, name, unit, unit_price_cents, zone }，无匹配返回 null */
  D.priceMatch = function (partyId, name, zone, unit) {
    if (!partyId) return null;
    var cat = D.priceCatalog(partyId);
    var hit = GZ.findPriceItem(cat.items, name, zone, unit) || GZ.findPriceItem(cat.allItems, name, zone, unit);
    if (!hit) return null;
    return {
      item: hit, price_item_id: hit.id, name: hit.name, unit: hit.unit,
      unit_price_cents: hit.unit_price_cents, zone: hit.zone_hint || ''
    };
  };

  /* 行金额：数量(千分位) × 单价(分) / 1000，四舍五入到分
     口径对齐原生内核 Pricing.lineAmount（(qty×price + 500) / 1000 的整数除法） */
  D.lineAmount = function (qtyMilli, unitPriceCents) {
    var q = Math.round(qtyMilli || 0), p = Math.round(unitPriceCents || 0);
    if (q < 0 || p < 0) return 0;
    return Math.floor((q * p + 500) / 1000);
  };

  /* 明细合计 = 各行金额之和（不再二次舍入） */
  D.settlementSubtotal = function (lines) {
    return (lines || []).reduce(function (s, l) {
      return s + D.lineAmount(l.qty_milli, l.unit_price_cents);
    }, 0);
  };

  /* ---------- 往来与待办 ---------- */
  D.unsettled = function () {
    return GZ.store.live().filter(function (t) {
      return counted(t) && (t.type === 'EXPENSE' || t.type === 'INCOME') && t.settle_state === 'UNSETTLED';
    });
  };

  function dueBadge(t) {
    var today = GZ.store.today();
    if (t.review_state === 'PENDING') return { text: '待确认', cls: 'b-pending' };
    if (t.due_on && t.due_on < today) {
      var d = GZ.diffDays(today, t.due_on);
      if (d >= 2) return { text: '已逾期', cls: 'b-accent' };
    }
    return { text: '待付款', cls: 'b-warn' };
  }
  D.dueBadge = dueBadge;

  D.partyRows = function () {
    var map = {};
    function slot(pid) {
      if (!pid) return null;
      return map[pid] = map[pid] || { party: GZ.store.party(pid), payable: 0, receivable: 0, rows: [], bills: [], earliest: null };
    }
    D.unsettled().forEach(function (t) {
      var m = slot(t.party_id);
      if (!m) return;
      if (t.type === 'EXPENSE') m.payable += t.amount_cents; else m.receivable += t.amount_cents;
      m.rows.push(t);
      if (!m.earliest || (t.due_on && t.due_on < m.earliest)) m.earliest = t.due_on;
    });
    /* FIN-01：未付结算单并入应付与单位分组，避免「待办有、对账没有」 */
    D.settlementList().forEach(function (s) {
      if (s.status2 !== 'CONFIRMED' || s.unpaid <= 0) return;
      var m = slot(s.party_id);
      if (!m) return;
      m.payable += s.unpaid;
      m.bills.push(s);
      if (!m.earliest || (s.issued_on && s.issued_on < m.earliest)) m.earliest = s.issued_on;
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .filter(function (g) { return g.party; })
      .sort(function (a, b) { return (b.payable + b.receivable) - (a.payable + a.receivable); });
  };

  /* FIN-01：对账总览 = 未结清流水 + 未付结算单 + 到期节点应收。
     节点未到期金额单独返回 nodeFuture，不计入「应收」，避免把未来款当欠款催。 */
  D.reconTotals = function () {
    var payable = 0, receivable = 0;
    var billPayable = 0, billCount = 0, nodeReceivable = 0, nodeFuture = 0, nodeCount = 0;
    D.unsettled().forEach(function (t) {
      if (t.type === 'EXPENSE') payable += t.amount_cents; else receivable += t.amount_cents;
    });
    D.settlementList().forEach(function (s) {
      if (s.status2 === 'CONFIRMED' && s.unpaid > 0) { billPayable += s.unpaid; billCount++; }
    });
    var today = GZ.store.today();
    var recMap = nodeReceivedIndex();
    (GZ.store.get().nodes || []).forEach(function (n) {
      if (!n || !n.project_id) return;
      var p = GZ.store.proj(n.project_id);
      if (!p || p.deleted_at) return;
      var v = D.nodeView(n, recMap);
      if (v.unreceived <= 0) return;
      var due = n.state === 'DONE' || (n.due_on && n.due_on <= today);
      if (due) { nodeReceivable += v.unreceived; nodeCount++; }
      else nodeFuture += v.unreceived;
    });
    return {
      payable: payable + billPayable, receivable: receivable + nodeReceivable,
      net: (payable + billPayable) - (receivable + nodeReceivable),
      txnPayable: payable, txnReceivable: receivable,
      billPayable: billPayable, billCount: billCount,
      nodeReceivable: nodeReceivable, nodeFuture: nodeFuture, nodeCount: nodeCount
    };
  };

  /* 「本月该收该付」：按约定月份归集，不改变余额；用于项目详情摘要条。
     应收 = 本月到期节点未收 + 本月到期未结清收入；
     应付 = 本月开出的已确认未付结算单 + 本月到期未结清支出。 */
  D.projectMonthDue = function (pjId, ym) {
    var mk = String(ym || GZ.store.today().slice(0, 7));
    var receive = 0, pay = 0, receiveCount = 0, payCount = 0;
    D.unsettled().forEach(function (t) {
      if (t.project_id !== pjId) return;
      if (String(t.due_on || t.occurred_on || '').slice(0, 7) !== mk) return;
      if (t.type === 'INCOME') { receive += t.amount_cents; receiveCount++; }
      else if (t.type === 'EXPENSE') { pay += t.amount_cents; payCount++; }
    });
    var recMap = nodeReceivedIndex();
    D.projectNodes(pjId).forEach(function (n) {
      var v = D.nodeView(n, recMap);
      if (v.unreceived <= 0) return;
      if (String(n.due_on || '').slice(0, 7) !== mk) return;
      receive += v.unreceived; receiveCount++;
    });
    D.settlementList(pjId).forEach(function (s) {
      if (s.status2 !== 'CONFIRMED' || s.unpaid <= 0) return;
      if (String(s.issued_on || '').slice(0, 7) !== mk) return;
      pay += s.unpaid; payCount++;
    });
    return { ym: mk, receive: receive, pay: pay, net: receive - pay, receiveCount: receiveCount, payCount: payCount };
  };

  function projName(p) {
    if (!p) return '';
    return p.name.replace(/\s+\S+$/, '') || p.name;
  }
  D.shortProject = function (p) { return p ? p.name.split(' ').slice(0, 2).join(' ') : ''; };

  D.todos = function () {
    var today = GZ.store.today();
    var list = [];
    D.unsettled().forEach(function (t) {
      var p = GZ.store.proj(t.project_id);
      var party = GZ.store.party(t.party_id);
      var b = dueBadge(t);
      var overdueDays = t.due_on && t.due_on < today ? GZ.diffDays(today, t.due_on) : 0;
      var meta = '';
      if (t.review_state === 'PENDING') {
        meta = (p ? D.shortProject(p) : '未归属项目') + ' · 已付待业主确认';
      } else {
        meta = (p ? p.name : '未归属项目') + '<i>·</i>' +
          (overdueDays >= 2 ? '<span class="overdue">约定 ' + GZ.md(t.due_on) + ' 已逾期 ' + overdueDays + ' 天</span>' : '约定 ' + GZ.md(t.due_on) + ' 结清');
      }
      list.push({
        key: t.id, source: 'txn', txn: t, due: t.due_on,
        badge: b.text, badgeCls: b.cls,
        title: (party ? party.name : (GZ.store.cat(t.category_id) || {}).name) + ' · ' + (GZ.store.cat(t.category_id) || {}).name,
        amount: t.amount_cents, type: t.type,
        metaHtml: meta,
        target: 'recon/todo?focus=' + t.id
      });
    });
    var recMap = nodeReceivedIndex();
    GZ.store.get().nodes.forEach(function (n) {
      var v = D.nodeView(n, recMap);
      if (v.unreceived <= 0) return;
      if (!n.due_on) return;
      var np = GZ.store.proj(n.project_id);
      if (!np || np.status !== 'ACTIVE') return;
      var days = GZ.diffDays(n.due_on, today);
      if (days > 7 || days < -7) return;
      var p = GZ.store.proj(n.project_id);
      var overdue = days < 0;
      var meta;
      if (overdue) {
        meta = D.shortProject(p) + '<i>·</i><span class="overdue">已收 ' + GZ.money0(v.received) + ' / ' + GZ.money0(n.amount_cents) +
          '，约定 ' + GZ.md(n.due_on) + ' 逾期 ' + (-days) + ' 天</span>';
      } else {
        meta = D.shortProject(p) + ' · ' + GZ.md(n.due_on) + ' 交付，还有 ' + days + ' 天';
      }
      list.push({
        key: 'node-' + n.id, source: 'node', node: v, due: n.due_on,
        badge: overdue ? '已逾期' : (v.state === 'IN_PROGRESS' ? '临近节点' : '节点款'),
        badgeCls: overdue ? 'b-accent' : 'b-neutral',
        title: (n.short || n.name) + '节点款',
        amount: v.unreceived, type: 'NODE', metaHtml: meta,
        target: 'project/' + n.project_id
      });
    });
    D.settlementList().forEach(function (s) {
      if (s.status2 !== 'CONFIRMED' || s.unpaid <= 0) return;
      var p = GZ.store.proj(s.project_id);
      var party = GZ.store.party(s.party_id);
      list.push({
        key: 'bill-' + s.id, source: 'bill', stl: s, due: s.issued_on,
        badge: '待付款', badgeCls: 'b-warn',
        title: (party ? party.name : '项目负责人') + ' · 结算单',
        amount: s.unpaid, type: 'EXPENSE',
        metaHtml: D.shortProject(p) + ' · 已付 ' + GZ.money(s.paid) + ' / ' + GZ.money(s.total_cents),
        target: 'settlement/' + s.id
      });
    });
    /* 设计稿顺序：待确认 → 其余按约定日倒序 → 结算单 */
    list.sort(function (a, b) {
      var ap = a.source === 'txn' ? (a.txn.review_state === 'PENDING' ? 0 : 1) : (a.source === 'node' ? 2 : 3);
      var bp = b.source === 'txn' ? (b.txn.review_state === 'PENDING' ? 0 : 1) : (b.source === 'node' ? 2 : 3);
      if (ap !== bp) return ap - bp;
      var ad = a.due || '', bd = b.due || '';
      if (ad !== bd) return ad < bd ? 1 : -1;
      return b.amount - a.amount;
    });
    return list;
  };

  D.unsettledTotals = function () {
    var sum = 0, n = 0;
    GZ.store.live().forEach(function (t) {
      if (!counted(t)) return;
      if (t.settle_state === 'UNSETTLED' && t.type === 'EXPENSE') { sum += t.amount_cents; n++; }
      if (t.settle_state === 'UNSETTLED' && t.type === 'INCOME') { sum += t.amount_cents; n++; }
    });
    return { sum: sum, count: n };
  };

  /* 分类统计（当前月） */
  D.categoryStats = function (dir, ym) {
    var m = {};
    D.monthTxns(ym).forEach(function (t) {
      var c = GZ.store.cat(t.category_id);
      if (!c || c.direction !== dir) return;
      var o = m[c.id] = m[c.id] || { count: 0, sum: 0 };
      o.count++; o.sum += t.amount_cents;
    });
    return m;
  };

  /* ---------- 录入默认值（专业字段由后端推导） ----------
     使用者多为非财务人员：界面只要求金额与分类，项目 / 往来对象 / 账户 / 日期 /
     结清状态都沿用最近一次习惯或安全默认值；用户可改，但不需要懂口径。 */
  D.entryDefaults = function (type) {
    type = (type || 'EXPENSE').toUpperCase();
    if (type !== 'INCOME' && type !== 'TRANSFER') type = 'EXPENSE';
    var db = GZ.store.get();
    var dir = type === 'INCOME' ? 'IN' : type === 'TRANSFER' ? 'TRANSFER' : 'OUT';
    var cat = (db.categories || []).filter(function (c) {
      return c.active !== false && c.direction === dir;
    })[0] || null;
    var live = GZ.store.live();
    var lastProjectTxn = null, lastAccountTxn = null;
    for (var i = 0; i < live.length; i++) {
      var t = live[i];
      if (t.project_id && (!lastProjectTxn || t.occurred_on > lastProjectTxn.occurred_on)) lastProjectTxn = t;
      if (t.account_id && (!lastAccountTxn || t.occurred_on > lastAccountTxn.occurred_on)) lastAccountTxn = t;
    }
    var project = null, account = null, party = null;
    if (type !== 'TRANSFER') {
      project = GZ.store.proj(lastProjectTxn && lastProjectTxn.project_id) ||
        (db.projects || []).filter(function (p) { return p.status === 'ACTIVE'; })[0] || null;
      account = GZ.store.acc(lastAccountTxn && lastAccountTxn.account_id);
      if (account && (account.closed_at || account.deleted_at)) account = null;
      if (!account) account = (db.accounts || []).filter(function (a) {
        return !a.closed_at && !a.deleted_at;
      })[0] || null;
    } else {
      account = (db.accounts || []).filter(function (a) {
        return !a.closed_at && !a.deleted_at;
      })[0] || null;
    }
    if (type === 'INCOME') {
      party = (db.parties || []).filter(function (p) { return p.type === 'OWNER'; })[0] || null;
    } else if (type === 'EXPENSE') {
      party = (db.parties || []).filter(function (p) { return p.type === 'WORKER' && p.id === 'p1'; })[0] ||
        (db.parties || []).filter(function (p) { return p.type === 'WORKER'; })[0] || null;
    }
    var toAccount = (db.accounts || []).filter(function (a) {
      return !a.closed_at && !a.deleted_at && a.id !== (account || {}).id;
    })[0] || null;
    return {
      type: type,
      category: cat, project: project, party: party, account: account, toAccount: toAccount,
      date: GZ.store.today(),
      settled: true
    };
  };

  /* 未结清款的约定结算日：界面不要求用户填，默认 7 天后；已结清 / 调账记当天 */
  D.entryDueDate = function (type, settled, date) {
    if (type === 'TRANSFER' || settled) return date;
    return GZ.addDays(date, 7);
  };

  /* 收入自动挂到该项目最早未收满的节点，避免用户理解「节点款」规则 */
  D.entryNode = function (projectId) {
    if (!projectId) return null;
    var node = D.projectNodeViews(projectId).filter(function (n) { return n.unreceived > 0; })[0];
    return node ? node.id : null;
  };

  /* ---------- 其它展示口径 ---------- */
  D.lastSerial = function () { return null; };
  D.newSerial = function (iso) { return GZ.store.nextSerial(iso); };
})(window);




