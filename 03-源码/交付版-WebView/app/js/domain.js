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

  D.projectTotals = function () {
    var contract = 0, income = 0, expense = 0;
    GZ.store.liveProjects().forEach(function (p) {
      var x = D.projectPnl(p.id);
      contract += x.contract; income += x.income; expense += x.expense;
    });
    return { contract: contract, income: income, expense: expense };
  };

  D.projectList = function (status) {
    var order = { ACTIVE: 0, DONE: 1, CLOSED: 2 };
    return GZ.store.liveProjects().filter(function (p) {
      if (status && status !== 'ALL' && p.status !== status) return false;
      return true;
    }).sort(function (a, b) {
      var d = (order[a.status] || 0) - (order[b.status] || 0);
      if (d) return d;
      return a.start_on < b.start_on ? 1 : -1;
    }).map(function (p) {
      var nodes = D.projectNodes(p.id);
      var done = nodes.filter(function (n) { return n.state === 'DONE'; }).length;
      return Object.assign({}, p, {
        pnl: D.projectPnl(p.id),
        nodeDone: done, nodeTotal: nodes.length,
        progress: nodes.length ? done / nodes.length : 0
      });
    });
  };

  D.projectNodes = function (pjId) {
    return GZ.store.get().nodes.filter(function (n) { return n.project_id === pjId; })
      .sort(function (a, b) { return a.seq - b.seq; });
  };

  D.nodeView = function (n) {
    var received = 0;
    GZ.store.live().forEach(function (t) {
      if (t.project_node_id === n.id && t.type === 'INCOME' && counted(t)) received += t.amount_cents;
    });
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
  D.settlementView = function (st) {
    if (!st) return null;
    var paid = 0, pays = [];
    GZ.store.live().forEach(function (t) {
      if (t.settlement_id === st.id && t.type === 'EXPENSE') { paid += t.amount_cents; pays.push(t); }
    });
    var lines = GZ.store.get().settlementLines.filter(function (l) { return l.settlement_id === st.id; })
      .sort(function (a, b) { return a.seq - b.seq; });
    var zones = [];
    lines.forEach(function (l) {
      if (zones.indexOf(l.zone) < 0) zones.push(l.zone);
    });
    var unpaid = Math.max(st.total_cents - paid, 0);
    return Object.assign({}, st, {
      paid: paid, unpaid: unpaid, lines: lines, zones: zones,
      zoneCount: zones.length, lineCount: lines.length,
      pays: pays.sort(function (a, b) {
        if (a.occurred_on !== b.occurred_on) return a.occurred_on < b.occurred_on ? -1 : 1;
        return (a.created_at || '') < (b.created_at || '') ? -1 : 1;
      }),
      status2: st.status === 'VOID' ? 'VOID' : (paid >= st.total_cents ? 'PAID' : st.status)
    });
  };

  D.settlementList = function (pjId) {
    return GZ.store.liveSettlements().filter(function (s) { return !pjId || s.project_id === pjId; })
      .map(D.settlementView);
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
    if (t.review_state === 'PENDING') return { text: '待确认', cls: 'b-warn' };
    if (t.due_on && t.due_on < today) {
      var d = GZ.diffDays(today, t.due_on);
      if (d >= 2) return { text: '已逾期', cls: 'b-accent' };
    }
    return { text: '待付款', cls: 'b-warn' };
  }
  D.dueBadge = dueBadge;

  D.partyRows = function () {
    var map = {};
    D.unsettled().forEach(function (t) {
      if (!t.party_id) return;
      var m = map[t.party_id] = map[t.party_id] || { party: GZ.store.party(t.party_id), payable: 0, receivable: 0, rows: [], earliest: null };
      if (t.type === 'EXPENSE') m.payable += t.amount_cents; else m.receivable += t.amount_cents;
      m.rows.push(t);
      if (!m.earliest || (t.due_on && t.due_on < m.earliest)) m.earliest = t.due_on;
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return (b.payable + b.receivable) - (a.payable + a.receivable); });
  };

  D.reconTotals = function () {
    var payable = 0, receivable = 0;
    D.unsettled().forEach(function (t) {
      if (t.type === 'EXPENSE') payable += t.amount_cents; else receivable += t.amount_cents;
    });
    return { payable: payable, receivable: receivable, net: payable - receivable };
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
    GZ.store.get().nodes.forEach(function (n) {
      var v = D.nodeView(n);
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

  /* ---------- 其它展示口径 ---------- */
  D.lastSerial = function () { return null; };
  D.newSerial = function (iso) { return GZ.store.nextSerial(iso); };
})(window);




