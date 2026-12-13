/* 对账 · 往来对账（按单位）/ 收付款待办（按笔）/ 批量结清 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  var sel = {};
  /* P0 性能：对账页两张清单都分段渲染。
     单位卡默认 20 家、每家默认 20 笔；待办默认 100 笔；点「加载更多」增量追加。 */
  var PARTY_PAGE = 12, PARTY_STEP = 20;
  var ROW_PAGE = 12, ROW_STEP = 50;
  var TODO_PAGE = 60, TODO_STEP = 100;
  var pLimit = PARTY_PAGE, tLimit = TODO_PAGE, rowLimits = {};
  var sig = '', pTotal = 0, tTotal = 0;

  GZ.screen('recon', {
    render: function (ctx) {
      var q = ctx.query;
      var tab = (ctx.seg[1] === 'todo' || q.tab === 'todo' || ctx.query.state === 'todo') ? 'todo' : 'party';
      var pageTitle = tab === 'todo' ? '收付款待办' : '往来对账';
      var type = q.type || 'ALL';
      var kw = (q.q || '').trim().toLowerCase();
      var focus = q.focus || '';
      var todos = GZ.domain.todos();
      var pid = q.project || '';
      var partiesAll = GZ.domain.partyRows();
      var parties = partiesAll.filter(function (g) {
        if (type !== 'ALL' && g.party.type !== type) return false;
        if (pid && !g.rows.some(function (t) { return t.project_id === pid; })) return false;
        if (!kw) return true;
        return (g.party.name + ' ' + (g.rows.map(function (t) { return t.note + ' ' + (GZ.store.cat(t.category_id) || {}).name; }).join(' '))).toLowerCase().indexOf(kw) >= 0;
      });
      /* 分段状态：筛选/搜索/数据量变化时回到第一页 */
      var sk = tab + '|' + type + '|' + kw + '|' + pid + '|' + todos.length + '|' + partiesAll.length;
      if (sk !== sig) { sig = sk; pLimit = PARTY_PAGE; tLimit = TODO_PAGE; rowLimits = {}; }
      pTotal = parties.length; tTotal = todos.length;
      var partyShown = parties.slice(0, Math.min(pLimit, pTotal));
      var todoShown = todos.slice(0, Math.min(tLimit, tTotal));
      var rt = GZ.domain.reconTotals();
      var payable = todos.filter(function (t) { return t.source !== 'node'; }).reduce(function (s, t) { return s + t.amount; }, 0);
      var payableCount = todos.filter(function (t) { return t.source !== 'node'; }).length;
      var receivable = todos.filter(function (t) { return t.source === 'node'; }).reduce(function (s, t) { return s + t.amount; }, 0);
      var receivableCount = todos.filter(function (t) { return t.source === 'node'; }).length;
      var empty = todos.length === 0;
      var settleCount = GZ.domain.unsettled().length;

      var html = '<div class="top top--paper"><div class="statusbar" aria-hidden="true"></div>' +
        '<div class="rchd"><img class="brandmark" src="assets/brand/gz-logo-icon-small-reverse.svg" alt="工账" width="34" height="34">' +
        '<div class="grow"><div class="tt">' + pageTitle + '</div><div class="st">转账严格不参与对账与损益</div></div>' +
        '</div></div>';

      html += '<main class="main main--withtab main--tight">';
      /* 两个标签页旁直达结算单列表：不再「项目 → 施工结算单 → 逐张点开」。
         已按项目 / 类型筛选时把条件带过去，省得再选一次。 */
      var stlQs = [];
      if (q.project) stlQs.push('project=' + encodeURIComponent(q.project));
      if (q.type && q.type !== 'ALL') stlQs.push('type=' + q.type);
      var stlHref = '#/settlements' + (stlQs.length ? '?' + stlQs.join('&') : '');
      html += '<div class="rc-segrow">' +
        '<div class="seg seg-2" style="margin:0">' +
        '<a class="seg-i seg-rc" href="#/recon">' + U.ic('contacts', 'ic--16') + '往来对账 <span class="c">' +
        partiesAll.length + '</span></a>' +
        '<a class="seg-i seg-td" href="#/recon/todo">' + U.ic('e-clock', 'ic--16') + '收付款待办 <span class="c">' +
        todos.length + '</span></a></div>' +
        '<a class="rc-shortcut" href="' + stlHref + '" aria-label="结算单列表">' +
        U.ic('template', 'ic--16') + '<span>结算单</span></a></div>';

      /* 往来对账 */
      html += '<div class="only-default">';
      if (tab === 'party') {
      html += '<section class="card"><div class="card-hd"><h2>' + U.ic('e-book', 'ic--18') + '未结清对账总览</h2>' +
        '<span class="r">未结单位 ' + partiesAll.length + ' 家</span></div>' +
        '<div class="card-bd" style="padding:var(--s3) var(--s4)"><div class="tiles" style="margin-top:0">' +
        '<div class="tile"><div class="tile-k"><i class="ic ic--14 ic-arr" style="transform:rotate(45deg)"></i>总应收</div>' +
        '<div class="tile-v num ' + (rt.receivable ? 'plus' : 'muted') + '">' + GZ.yuan(rt.receivable) + '</div></div>' +
        '<div class="tile tile--out"><div class="tile-k"><i class="ic ic--14 ic-arr" style="transform:rotate(-45deg)"></i>总应付</div>' +
        '<div class="tile-v num minus">' + GZ.yuan(rt.payable) + '</div></div>' +
        '<div class="tile"><div class="tile-k">' + U.ic('e-book', 'ic--14') + '未结净额</div>' +
        '<div class="tile-v num ' + (rt.net ? 'minus' : '') + '">' + GZ.yuan(rt.net) + '</div></div></div>' +
        '<p class="t11 muted" style="margin-top:8px;line-height:1.7">含未付结算单 ' + GZ.yuan(rt.billPayable) + ' · 到期节点款 ' +
        GZ.yuan(rt.nodeReceivable) + (rt.nodeFuture ? '；未到期节点 ' + GZ.yuan(rt.nodeFuture) + ' 不计入' : '') + '</p></div></section>';

      /* UX-309：筛选收进按钮，类型 / 项目 / 搜索只占一行 */
      var typeLabel = type === 'WORKER' ? '工人' : type === 'CREW' ? '负责人' : type === 'SUPPLIER' ? '供应商' : '全部';
      html += '<section class="card" style="margin-top:var(--s3);padding:var(--s3) var(--s4)"><div class="row" style="gap:var(--s2)">' +
        '<button class="field-in" type="button" data-act="filter-type" style="flex:0 0 122px;min-height:44px;border:1px solid var(--line);background:var(--surface)"><span class="t14 b6" style="flex:1;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">类型：' + typeLabel + '</span>' +
        U.ic('chd', 'ic--16') + '</button>' +
        '<button class="field-in" type="button" data-act="filter-project" style="flex:0 0 108px;min-height:44px;border:1px solid var(--line);background:var(--surface)"><span class="t14 b6" style="flex:1;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + GZ.esc(pid ? ((GZ.store.proj(pid) || {}).short || (GZ.store.proj(pid) || {}).name || '全部项目') : '全部项目') + '</span>' +
        U.ic('chd', 'ic--16') + '</button>' +
        '<div class="field-in" style="flex:1;min-width:0">' + U.ic('search', 'ic--16') + '<input id="rc-search" type="search" value="' +
        GZ.esc(q.q || '') + '" placeholder="搜单位" aria-label="搜索对账"></div></div></section>';

      html += partyShown.map(function (g) {
        var p = g.party, total = g.payable + g.receivable;
        var rowLimit = rowLimits[p.id] || ROW_PAGE;
        var rowShown = g.rows.slice(0, rowLimit);
        var billCount = (g.bills || []).length;
        var overdue = g.earliest && g.earliest < GZ.store.today() ? GZ.diffDays(GZ.store.today(), g.earliest) : 0;
        var pending = g.rows[0] && g.rows[0].review_state === 'PENDING';
        var tail = pending ? '待业主确认' :
          overdue >= 2 ? '最早 ' + GZ.md(g.earliest) + ' 逾期 ' + overdue + ' 天' :
            (g.earliest ? '约定 ' + GZ.md(g.earliest) + ' 结清' : '待结清');
        var sub = '未结 ' + (g.rows.length + billCount) + ' 笔' +
          (billCount ? '（含结算单 ' + billCount + '）' : '') + ' · ' + tail;
        return '<section class="card cp" id="cp-' + p.id + '" style="margin-top:var(--s3)">' +
          '<div class="cp-hd"><span class="ckbox" aria-hidden="true"></span>' +
          '<div class="grow"><div class="cp-n">' + GZ.esc(p.name.replace(/供销部|有限公司/g, '')) + ' ' +
          U.badge(p.type === 'WORKER' ? '工人' : p.type === 'CREW' ? '项目负责人' : p.type === 'SUPPLIER' ? '供应商' : '业主', 'b-neutral') + '</div>' +
          '<div class="cp-s">' + sub + '</div></div>' +
          '<div class="cp-amt"><div class="k">未结金额</div><div class="v num ' + (g.payable ? 'minus' : 'plus') + '">' + GZ.yuan(total) + '</div></div>' +
          (p.type === 'OWNER'
            ? '<button class="btn btn--sm btn--ghost" type="button" data-act="dun" data-arg="' + p.id + '" style="flex-shrink:0">催收</button>'
            : (g.rows.length
              ? '<button class="btn btn--sm btn--ghost" type="button" data-act="settle-party" data-arg="' + p.id + '" style="flex-shrink:0">结清</button>'
              : '<a class="btn btn--sm btn--ghost" href="#/settlement/' + g.bills[0].id + '" style="flex-shrink:0">去付款</a>')) + '</div>' +
          rowShown.map(function (t) {
            var c = GZ.store.cat(t.category_id) || {};
            var pr = GZ.store.proj(t.project_id);
            return '<a class="cp-item" href="#/txn/' + t.id + '">' +
              '<span class="ckbox' + (sel[t.id] === p.id ? ' on' : '') + '" data-act="row-check" data-arg="' + t.id + '@@' + p.id + '">' +
              (sel[t.id] === p.id ? U.ic('check', 'ic--14') : '') + '</span>' +
              '<div class="grow"><div class="ci-t">' + GZ.esc(c.name || '') + U.txnBadge(t) + '</div>' +
              '<div class="ci-s">' + GZ.esc(pr ? pr.name.split(' ').slice(0, 2).join(' ') : '未归属') + ' · ' +
              GZ.esc(t.note || '') + '</div></div>' +
              '<div class="ci-r"><span class="v num minus">' + GZ.yuan(t.amount_cents) + '</span>' + U.ic('chr-s', 'ic--16') + '</div></a>';
          }).join('') +
          (g.bills || []).map(function (s) {
            var pr = GZ.store.proj(s.project_id);
            return '<a class="cp-item" href="#/settlement/' + s.id + '">' +
              '<span class="ckbox is-na" aria-hidden="true"></span>' +
              '<div class="grow"><div class="ci-t">结算单 ' + U.badge('未付', 'b-warn') + '</div>' +
              '<div class="ci-s">' + GZ.esc(pr ? pr.name.split(' ').slice(0, 2).join(' ') : '未归属') +
              ' · 开单 ' + GZ.md(s.issued_on) + ' · 已付 ' + GZ.money0(s.paid) + ' / ' + GZ.money0(s.total_cents) + '</div></div>' +
              '<div class="ci-r"><span class="v num minus">' + GZ.yuan(s.unpaid) + '</span>' + U.ic('chr-s', 'ic--16') + '</div></a>';
          }).join('') +
          (g.rows.length > rowLimit
            ? '<button class="loadmore loadmore--sm" type="button" data-act="cp-more" data-arg="' + p.id + '">还有 ' +
              (g.rows.length - rowLimit) + ' 笔未结（展开更多）</button>'
            : '') +
          '</section>';
      }).join('') +
        (pTotal > pLimit
          ? '<button class="loadmore" type="button" data-act="recon-parties-more">加载更多单位（还有 ' + (pTotal - pLimit) + ' 家）</button>'
          : '');

      if (!parties.length && !empty) {
        html += '<div class="card mt3">' + U.empty('clear', '没有匹配的往来单位', '换个筛选条件或搜索词试试。', '') + '</div>';
      }
      var ownerUnpaid = parties.filter(function (g) { return g.party.type === 'OWNER' && g.receivable > 0; });
      if (ownerUnpaid.length) {
        html += '<button class="btn btn--block btn--ghost" type="button" data-act="batch-dun" style="margin-top:var(--s3)">' +
          U.ic('bell', 'ic--16') + ' 一键催收 ' + ownerUnpaid.length + ' 家业主（待收 ' +
          GZ.yuan(ownerUnpaid.reduce(function (s, g) { return s + g.receivable; }, 0)) + '）</button>';
      }
      html += '<p class="t11 muted" style="text-align:center;padding:var(--s2) 0 var(--s1)">对账含未结清流水、未付结算单与到期节点款 · 转账与已结清款项不参与</p>';
      }
      html += '</div>';

      /* 收付款待办 */
      html += '<div class="only-todo">';
      if (tab === 'todo') {
      html += '<section class="card"><div class="card-bd" style="padding:var(--s3) var(--s4)"><div class="stat-grid">' +
        '<div class="stat stat--out"><div class="k">待付 ' + payableCount + ' 笔 <span class="tag">含结算单</span></div>' +
        '<div class="v num">' + GZ.yuan(payable) + '</div></div>' +
        '<div class="stat stat--in"><div class="k">待收 ' + receivableCount + ' 笔 </div>' +
        '<div class="v num">' + GZ.yuan(receivable) + '</div></div></div></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)">' + todoShown.map(function (t) {
        var badge = t.source === 'node' ? (t.badge === '已逾期' ? U.badge('逾期', 'b-accent') : U.badge('待收', 'b-neutral')) :
          t.source === 'bill' ? U.badge('结算单', 'b-warn') :
            t.txn.review_state === 'PENDING' ? U.badge('待确认', 'b-neutral') :
              t.badge === '已逾期' ? U.badge('逾期', 'b-accent') : U.badge('待付', 'b-warn');
        var sub, action;
        if (t.source === 'txn') {
          var pr = GZ.store.proj(t.txn.project_id);
          sub = (pr ? pr.name.split(' ').slice(0, 2).join(' ') : '未归属') + ' · ' +
            (t.txn.review_state === 'PENDING' ? '已付，待业主确认入账' :
              t.txn.due_on < GZ.store.today() ? '约定 ' + GZ.md(t.txn.due_on) + ' 结清，已逾期 ' + GZ.diffDays(GZ.store.today(), t.txn.due_on) + ' 天' :
                '约定 ' + GZ.md(t.txn.due_on) + ' 结清');
          action = t.txn.review_state === 'PENDING' ? '确认' : '结清';
        } else if (t.source === 'node') {
          var np = GZ.store.proj(t.node.project_id);
          t.title = np.name.split(' ')[0] + ' · ' + (t.node.short === '泥瓦铺贴' ? '泥瓦' : t.node.short) + '节点款';
          sub = np.name.split(' ').slice(0, 2).join(' ') + ' · ' +
            (t.node.received > 0 ? '已收 ' + GZ.money0(t.node.received) + ' / ' + GZ.money0(t.node.amount_cents) + ' · ' : '应收进度款 · ') +
            '约定 ' + GZ.md(t.node.due_on) + (t.node.overdue ? '，已逾期 ' + GZ.diffDays(GZ.store.today(), t.node.due_on) + ' 天' : ' 交付，还有 ' + GZ.diffDays(t.node.due_on, GZ.store.today()) + ' 天');
          action = '催收';
        } else {
          var sp = GZ.store.proj(t.stl.project_id);
          t.title = t.title + '待付';
          sub = sp.name.split(' ').slice(0, 2).join(' ') + ' · 已付 ' + GZ.money0(t.stl.paid) + ' / ' + GZ.money0(t.stl.total_cents);
          action = '去付款';
        }
        var cls = t.type === 'INCOME' || t.source === 'node' ? 'plus' : 'minus';
        return '<div class="tk" data-key="' + GZ.esc(t.key) + '" data-act="todo-open" data-arg="' + GZ.esc(t.key) + '@@' + t.source + '">' +
          badge + '<div class="grow"><div class="tk-t">' + GZ.esc(t.title) + '</div><div class="tk-s">' + sub + '</div></div>' +
          '<div class="tk-r"><div class="v num ' + cls + '">' + GZ.yuan(t.amount) + '</div>' +
          '<div class="b"><button class="btn btn--sm btn--ghost" type="button" data-act="todo-act" data-arg="' +
          GZ.esc(t.key) + '@@' + t.source + '">' + action + '</button></div></div></div>';
      }).join('') + '</section>';
      if (tTotal > tLimit) {
        html += '<button class="loadmore" type="button" data-act="recon-todo-more">加载更多待办（还有 ' +
          (tTotal - tLimit) + ' 笔）</button>';
      }
      html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0 var(--s1)">结清后自动移出待办，流水与损益同步更新</p></div>';
      }

      /* 空 */
      html += '<section class="only-empty"><div class="card mt2">' +
        U.empty('clear', '往来款项全部结清', '当前没有未结清的收付款。结清的记录会留在流水与快照里，可随时回溯。',
          U.btn('查看已结清流水', { href: '#/ledger', ghost: true })) + '</div></section>';

      html += '</main>';
      html += '<div class="dock">' + U.tabbar('recon') + '</div>';

      if (Object.keys(sel).length) {
        var selTxns = Object.keys(sel).map(function (id) { return GZ.store.txn(id); }).filter(Boolean);
        var selSum = selTxns.reduce(function (s, t) { return s + t.amount_cents; }, 0);
        var selParties = {};
        Object.keys(sel).forEach(function (id) { selParties[sel[id]] = 1; });
        var diff = 0;
        partiesAll.forEach(function (g) {
          if (!selParties[g.party.id]) return;
          (g.bills || []).forEach(function (s) { diff += s.unpaid; });
        });
        html += '<div class="selbar"><span>已选 ' + selTxns.length + ' 笔 · 合计 ¥' + GZ.money(selSum) +
          (diff ? ' · 差额 ¥' + GZ.money(diff) : '') + '</span>' +
          '<button type="button" data-act="batch-settle">结清</button><button type="button" data-act="sel-clear">取消</button></div>';
      }
      return { html: html, state: empty ? 'empty' : (tab === 'todo' ? 'todo' : 'default'), title: pageTitle };
    },
    mount: function (ctx) {
      var inp = document.getElementById('rc-search');
      if (inp) {
        var run = GZ.debounce(function () {
          GZ.go('recon?q=' + encodeURIComponent(inp.value.trim()), true);
        }, 250);
        inp.addEventListener('input', run);
      }
      if (ctx.query.focus) {
        var card = document.getElementById('cp-' + ctx.query.focus) || document.querySelector('[data-key="' + ctx.query.focus + '"]');
        if (card) {
          card.classList.add('focus-flash');
          setTimeout(function () { card.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 80);
        }
      }
    }
  });

  GZ.action('cp-more', function (el) {
    var id = el.getAttribute('data-arg');
    rowLimits[id] = (rowLimits[id] || ROW_PAGE) + ROW_STEP;
    GZ._keepScrollNext = true;
    GZ.reload();
  });
  GZ.action('recon-parties-more', function () {
    pLimit = Math.min(pTotal, pLimit + PARTY_STEP);
    GZ._keepScrollNext = true;
    GZ.reload();
  });
  GZ.action('recon-todo-more', function () {
    tLimit = Math.min(tTotal, tLimit + TODO_STEP);
    GZ._keepScrollNext = true;
    GZ.reload();
  });

  GZ.action('row-check', function (el) {
    var arg = el.getAttribute('data-arg').split('@@');
    var id = arg[0], pid = arg[1];
    if (sel[id]) delete sel[id]; else sel[id] = pid;
    GZ._keepScrollNext = true;
    GZ.reload();
  });

  GZ.action('sel-clear', function () { sel = {}; GZ.reload(); });

  GZ.action('batch-settle', function () {
    var ids = Object.keys(sel);
    if (!ids.length) return;
    var partyIds = {};
    ids.forEach(function (id) { partyIds[sel[id]] = 1; });
    var diff = 0;
    GZ.domain.partyRows().forEach(function (g) {
      if (!partyIds[g.party.id]) return;
      (g.bills || []).forEach(function (s) { diff += s.unpaid; });
    });
    function doSettle(note) {
      ids.forEach(function (id) {
        GZ.store.updateTxn(id, {
          settle_state: 'SETTLED', settled_on: GZ.store.today(),
          settle_note: note || null
        });
      });
      sel = {};
      U.toast('已结清 ' + ids.length + ' 笔');
      GZ._keepScrollNext = true;
      GZ.reload();
    }
    if (diff > 0) {
      U.prompt({
        title: '差额 ¥' + GZ.money(diff) + ' 需要说明',
        desc: '本次只结清所选流水；该单位还有未付结算单 ¥' + GZ.money(diff) +
          '。请填写差额原因，随流水一起保存，便于日后对账追溯。',
        placeholder: '如：结算单另行付款 / 扣质保金', ok: '填写并结清'
      }).then(function (reason) {
        if (reason == null) return;
        reason = String(reason).trim();
        if (!reason) { U.toast('差额非 0，必须填写原因', 'err'); return; }
        doSettle(reason);
      });
      return;
    }
    U.confirm({ title: '结清 ' + ids.length + ' 笔？', desc: '结清后移出对账待办，流水与损益同步更新。', ok: '确认结清' }).then(function (ok) {
      if (!ok) return;
      doSettle('');
    });
  });

  /* P1-20 一键批量催收：只对筛出的业主单位生成清单，不改变账目 */
  GZ.action('batch-dun', function () {
    var rows = GZ.domain.partyRows().filter(function (g) {
      return g.party.type === 'OWNER' && g.receivable > 0;
    });
    if (!rows.length) { U.toast('当前没有待收业主'); return; }
    var lines = rows.map(function (g) {
      return g.party.name + ' · 待收 ¥' + GZ.money(g.receivable) +
        (g.earliest ? ' · 约定 ' + GZ.md(g.earliest) : '');
    });
    var text = '对账催收（' + GZ.store.today() + '）\n' + lines.join('\n');
    U.sheet({
      title: '批量催收 · ' + rows.length + ' 家',
      desc: '复制后发到业主群或分别发送；金额以本机账本为准。',
      body: '<div class="t12" style="line-height:1.9;margin-top:10px">' + lines.map(function (s) {
        return '<div>' + GZ.esc(s) + '</div>';
      }).join('') + '</div>',
      actions: [
        { key: 'call', label: '逐个拨打', cls: 'btn--ghost', run: function () { U.toast('请在上方单位卡点「催收」逐个拨打'); } },
        { key: 'copy', label: '复制全部', cls: 'ok', run: function () {
          try { navigator.clipboard.writeText(text); U.toast('已复制 ' + rows.length + ' 家催收清单'); }
          catch (e) { U.toast('复制失败，请手动选择', 'err'); }
        } }
      ]
    });
  });

  /* 非业主对象按「结清」处理（GZ-RB-011）：工人/班组/供应商不走催收话术 */
  GZ.action('settle-party', function (el) {
    var pid = el.getAttribute('data-arg');
    var rows = GZ.domain.unsettled().filter(function (t) { return t.party_id === pid; });
    if (!rows.length) { U.toast('没有待结清的往来'); return; }
    U.confirm({ title: '结清这 ' + rows.length + ' 笔？', desc: '标记为已结清后不再进入对账待办，付款流水不受影响。', ok: '结清' }).then(function (ok) {
      if (!ok) return;
      rows.forEach(function (t) { GZ.store.updateTxn(t.id, { settle_state: 'SETTLED', settled_on: GZ.store.today() }); });
      U.toast('已结清 ' + rows.length + ' 笔');
      GZ._keepScrollNext = true;
      GZ.reload();
    });
  });
  GZ.action('dun', function (el) {
    var p = GZ.store.party(el.getAttribute('data-arg'));
    if (!p) return;
    U.sheet({
      title: '催收 · ' + p.name,
      desc: '未结金额以流水为准；可拨打电话或复制对账清单发给对方。',
      actions: [
        { key: 'call', label: '拨打电话', cls: 'btn--ghost', run: function () { if (p.phone) location.href = 'tel:' + p.phone.replace(/\s/g, ''); else U.toast('没有登记电话', 'err'); } },
        { key: 'copy', label: '复制清单', cls: 'ok', run: function () {
          var rows = GZ.domain.partyRows().filter(function (g) { return g.party.id === p.id; })[0];
          var text = p.name + '\n' + (rows ? rows.rows.map(function (t) {
            return (GZ.store.cat(t.category_id) || {}).name + ' ¥' + GZ.money(t.amount_cents) + ' ' + t.occurred_on;
          }).join('\n') : '');
          try { navigator.clipboard.writeText(text); U.toast('对账清单已复制'); } catch (e) { U.toast('复制失败', 'err'); }
        } }
      ]
    });
  });

  GZ.action('todo-open', function (el) {
    var arg = el.getAttribute('data-arg').split('@@');
    var key = arg[0], source = arg[1];
    if (source === 'txn') GZ.go('txn/' + key);
    else if (source === 'node') { var nd = GZ.store.node(key.replace('node-', '')); GZ.go('project/' + (nd ? nd.project_id : '')); }
    else if (source === 'bill') GZ.go('settlement/' + key.replace('bill-', ''));
  });

  GZ.action('todo-act', function (el, ev) {
    ev.stopPropagation();
    var arg = el.getAttribute('data-arg').split('@@');
    var key = arg[0], source = arg[1];
    if (source === 'txn') {
      var t = GZ.store.txn(key);
      if (!t) return;
      if (t.review_state === 'PENDING') {
        GZ.store.updateTxn(t.id, { review_state: 'NORMAL' });
        U.toast('已确认入账');
      } else {
        GZ.store.updateTxn(t.id, { settle_state: 'SETTLED', settled_on: GZ.store.today() });
        U.toast('已结清 ¥' + GZ.money(t.amount_cents));
      }
      GZ._keepScrollNext = true;
      GZ.reload();
    } else if (source === 'node') {
      GZ.go('project/' + (GZ.store.node(key.replace('node-', '')) || {}).project_id);
    } else if (source === 'bill') {
      GZ.go('settlement/' + key.replace('bill-', ''));
    }
  });

  GZ.action('filter-type', function () {
    var ctx = GZ.parse();
    var q = ctx.query || {};
    var base = 'recon' + (ctx.seg[1] === 'todo' ? '/todo' : '');
    var extra = [];
    if (q.project) extra.push('project=' + encodeURIComponent(q.project));
    if (q.q) extra.push('q=' + encodeURIComponent(q.q));
    var opts = [['ALL', '全部'], ['WORKER', '工人'], ['CREW', '项目负责人'], ['SUPPLIER', '供应商']];
    U.sheet({
      title: '按类型筛选',
      desc: '只看这一类的往来单位与待办',
      body: '<div class="sheet-pick">' + opts.map(function (o) {
        return '<button type="button" data-sheet-act="type:' + o[0] + '">' + o[1] + '</button>';
      }).join('') + '</div>',
      actions: [],
      onAction: function (key) {
        if (key.indexOf('type:') !== 0) return;
        GZ.go(base + '?type=' + key.slice(5) + (extra.length ? '&' + extra.join('&') : ''), true);
      }
    });
  });

  GZ.action('filter-project', function () {
    var db = GZ.store.get();
    var body = '<div class="sheet-pick">' +
      '<button type="button" data-sheet-act="all">全部项目</button>' +
      db.projects.filter(function (p) { return !p.deleted_at; }).map(function (p) {
        return '<button type="button" data-sheet-act="' + p.id + '">' + GZ.esc(p.name) + '</button>';
      }).join('') + '</div>';
    GZ.ui.sheet({
      title: '按项目筛选',
      desc: '只看这个项目的往来款',
      body: body,
      actions: [],
      onAction: function (key) {
        if (key === 'all') GZ.go('recon', true);
        else GZ.go('recon?project=' + key, true);
      }
    });
  });
})(window);
