/* 流水明细 · 月份切换 / 筛选 / 按日分组 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  GZ.screen('ledger', {
    render: function (ctx) {
      var q = ctx.query;
      var today = GZ.store.today();
      var cur = GZ.monthOf(today);
      var month = q.month && /^\d{4}-\d{2}$/.test(q.month) ? q.month : cur;
      if (month > cur) month = cur;
      var startMonth = GZ.monthOf(GZ.store.get().meta.ledger_start || today);
      if (month < startMonth) month = startMonth;
      var filter = q.filter || (ctx.query.state === 'unsettled' ? 'unsettled' : 'all');
      var all = GZ.domain.monthTxns(month);
      var list = all.filter(function (t) {
        if (filter === 'expense') return t.type === 'EXPENSE';
        if (filter === 'income') return t.type === 'INCOME';
        if (filter === 'transfer') return t.type === 'TRANSFER';
        if (filter === 'unsettled') return t.type !== 'TRANSFER' && t.settle_state === 'UNSETTLED';
        return true;
      });
      var ms = GZ.domain.monthSummary(month);
      var projId = q.project || '';
      if (projId) {
        list = list.filter(function (t) { return t.project_id === projId; });
        /* 项目流水：汇总按项目口径重算（GZ-RB-010） */
        var pi = 0, pe = 0;
        GZ.store.live().forEach(function (t) {
          if (t.project_id !== projId || t.occurred_on.slice(0, 7) !== month) return;
          if (t.type === 'TRANSFER' || t.counted_in_balance === 0) return;
          if (t.type === 'INCOME') pi += t.amount_cents; else if (t.type === 'EXPENSE') pe += t.amount_cents;
        });
        ms = { ym: month, income: pi, expense: pe, net: pi - pe, count: list.length };
      }
      var unsettled = list.filter(function (t) { return t.type !== 'TRANSFER' && t.settle_state === 'UNSETTLED'; });
      var unsettledSum = unsettled.reduce(function (s, t) { return s + t.amount_cents; }, 0);
      var empty = list.length === 0;

      var prev = GZ.prevMonth(month), next = GZ.nextMonth(month);
      var canPrev = prev >= startMonth, canNext = next <= cur;
      var pq = projId ? '&project=' + encodeURIComponent(projId) : '';
      var monthLink = function (m, on) {
        return (on ? '<a href="#/ledger?month=' + m + '&filter=' + filter + pq + '"' : '<span style="opacity:.35">') +
          U.ic(on ? 'chl' : 'chl', 'ic--18') + (on ? '</a>' : '</span>');
      };

      var html = U.top({
        title: '流水明细',
        badge: { text: list.length + ' 笔', cls: 'b-neutral' },
        right: '<div class="monthsw">' +
          (canPrev ? '<a href="#/ledger?month=' + prev + '&filter=' + filter + pq + '" aria-label="上个月">' + U.ic('chl', 'ic--18') + '</a>'
            : '<a href="javascript:void 0" aria-label="上个月" style="opacity:.3">' + U.ic('chl', 'ic--18') + '</a>') +
          '<span class="m">' + GZ.monthLabel(month) + '</span>' +
          (canNext ? '<a href="#/ledger?month=' + next + '&filter=' + filter + pq + '" aria-label="下个月">' + U.ic('chr', 'ic--18') + '</a>'
            : '<a href="javascript:void 0" aria-label="下个月" style="opacity:.3">' + U.ic('chr', 'ic--18') + '</a>') +
          '</div>'
      });

      html += '<main class="main main--withtab">';

      /* 项目流水：明确当前只看某项目（GZ-RB-010） */
      if (projId) {
        var curProj = GZ.store.proj(projId);
        html += '<div class="hint hint--info" style="display:flex;align-items:center;gap:8px">' + U.ic('e-project', 'ic--16') +
          '<span class="grow">仅看「' + GZ.esc(curProj ? curProj.name : '该项目') + '」的流水</span>' +
          '<a class="t12" href="#/ledger?month=' + month + '&filter=' + filter + '">查看全部</a></div>';
      }

      /* 月度汇总 */
      html += '<section class="card only-data only-default"><div class="monthbar">' +
        '<span class="t">当月收支总汇 </span>' +
        '<span class="v num ' + (ms.net >= 0 ? '' : 'minus') + '">结余 ' + (ms.net >= 0 ? '+' : '-') + GZ.money(Math.abs(ms.net)) + '</span></div>' +
        '<div class="monthbar-2"><div class="c"><span class="k"><i class="ic ic--14 ic-arr" style="transform:rotate(45deg)"></i>总收入</span>' +
        '<span class="v num plus">+' + GZ.money(ms.income) + '</span></div>' +
        '<div class="c"><span class="k"><i class="ic ic--14 ic-arr" style="transform:rotate(-45deg)"></i>总支出</span>' +
        '<span class="v num minus">-' + GZ.money(ms.expense) + '</span></div></div></section>';

      /* 仅未结清筛选条 */
      if (filter === 'unsettled') {
        html += '<div class="fbar only-unsettled" style="display:flex"><i class="ic ic--16 ic-bell"></i>' +
          '<span>已筛选 <b>未结清 ' + unsettled.length + ' 笔</b> · 合计 <b>¥' + GZ.money(unsettledSum) + '</b></span>' +
          '<a href="#/ledger?month=' + month + '">取消</a></div>';
      }

      /* 筛选 chips */
      var chip = function (key, label, count, warn) {
        var on = filter === key ? ' chip--on' : '';
        var c = count != null ? '<span class="c">' + count + '</span>' : '';
        var next = (filter === key && key !== 'all') ? 'all' : key;
        return '<a class="chip' + on + (warn ? ' chip--warn' : '') + '" href="#/ledger?month=' + month + '&filter=' + next + '">' + label + c + '</a>';
      };
      html += '<div class="chips chips--wrap only-data">' +
        '<a class="chip" href="#/search" aria-label="搜索流水" style="padding:0 14px">' + U.ic('search', 'ic--16') + '</a>' +
        chip('all', '全部') + chip('expense', '支出') + chip('income', '收入') + chip('transfer', '转账') +
        chip('unsettled', '未结清', unsettled.length, true) + '</div>';

      /* 按日分组 */
      html += '<div data-month-body>';
      var groups = {};
      list.forEach(function (t) { (groups[t.occurred_on] = groups[t.occurred_on] || []).push(t); });
      var dayKeys = Object.keys(groups).sort().reverse();
      dayKeys.forEach(function (day) {
        var ds = GZ.domain.daySummary(day);
        var w = day === today ? '今天' : (GZ.addDays(today, -1) === day ? '昨天' : GZ.week(day));
        html += '<div class="daygrp only-data"><span class="d">' + GZ.monthLabelShort(month) + GZ.parseISO(day).getDate() + '日</span>' +
          '<span class="w">' + w + '</span><span class="sum">' +
          (ds.expense ? '<span>支 <b class="minus">¥' + GZ.money(ds.expense) + '</b></span>' : '') +
          (ds.income ? '<span>收 <b class="plus">¥' + GZ.money(ds.income) + '</b></span>' : '') +
          '</span></div><div class="card only-data">' + groups[day].map(flowRow).join('') + '</div>';
      });
      html += '</div>';

      if (!empty) {
        html += '<p class="t11 muted only-data only-default" style="text-align:center;padding:var(--s4) 0 0">已载入 ' +
          list.length + ' 笔流水记录 · 转账不计入收支</p>';
      }

      /* 空月份 */
      html += '<section class="only-empty"><div class="card mt2">' +
        U.empty('clock', '这个月还没有流水',
          GZ.monthLabel(month) + '还没有记过账。换个月份看看，或现在记一笔。',
          U.btn('记一笔', { href: '#/entry?type=expense', primary: true, icon: 'plus' })) +
        '</div></section>';

      html += '</main>' + U.dock('ledger');
      return { html: html, state: empty ? 'empty' : (filter === 'unsettled' ? 'unsettled' : 'default'), title: '流水明细' };
    },
    mount: function () { bindSwipe(); }
  });

  function flowRow(t) {
    var p = GZ.store.proj(t.project_id);
    var c = GZ.store.cat(t.category_id) || {};
    var party = GZ.store.party(t.party_id);
    var acc = GZ.store.acc(t.account_id);
    var title = c.name || '流水';
    if (t.settlement_id) title = '工人工费 · 结算单付款';
    if (t.type === 'TRANSFER') title = '内部调账';
    var pj = p ? p.name.split(' ').slice(0, 2).join(' ') : (t.type === 'TRANSFER' ? (acc ? acc.name : '') + ' → ' + ((GZ.store.acc(t.to_account_id) || {}).name || '') : (t.note || '未归属项目'));
    var s = t.type === 'TRANSFER' ? ((t.note || '提备用金') + ' · 不计损益') :
      ((party ? party.name : '—') + ' · ' + (acc ? acc.name : ''));
    var settled = t.settle_state === 'SETTLED' ? '1' : '';
    return '<div class="gz-swipe" data-id="' + t.id + '">' +
      '<div class="gz-swipe-act"><button type="button" data-act="row-settle" data-arg="' + t.id + '">结清</button>' +
      '<button type="button" class="del" data-act="row-del" data-arg="' + t.id + '">删除</button></div>' +
      '<a class="flow" href="#/txn/' + t.id + '" data-settled="' + settled + '">' +
      '<div class="flow-top"><span class="flow-t">' + GZ.esc(title) + '</span>' +
      '<span class="flow-amt num ' + (t.type === 'INCOME' ? 'plus' : t.type === 'EXPENSE' ? 'minus' : '') + '">' +
      GZ.signed(t.amount_cents, t.type) + '</span></div>' +
      '<div class="flow-bot"><span class="flow-pj">' + GZ.esc(pj) + '</span>' +
      '<span class="flow-s">' + GZ.esc(s) + '</span>' + U.txnBadge(t) + '</div></a></div>';
  }

  function bindSwipe() {
    GZ.$$('.gz-swipe').forEach(function (wrap) {
      var x0 = null, dx = 0;
      wrap.addEventListener('touchstart', function (e) {
        if (e.touches.length !== 1) return;
        x0 = e.touches[0].clientX; dx = 0;
      }, { passive: true });
      wrap.addEventListener('touchmove', function (e) {
        if (x0 == null) return;
        dx = e.touches[0].clientX - x0;
        if (dx < 0) wrap.style.transform = 'translateX(' + Math.max(dx, -132) + 'px)';
      }, { passive: true });
      wrap.addEventListener('touchend', function () {
        wrap.style.transform = '';
        wrap.classList.toggle('open', dx < -60);
        x0 = null;
      });
    });
  }

  GZ.action('row-settle', function (el) {
    var id = el.getAttribute('data-arg');
    GZ.store.updateTxn(id, { settle_state: 'SETTLED', settled_on: GZ.store.today() });
    GZ.ui.toast('已结清 ¥' + GZ.money((GZ.store.txn(id) || {}).amount_cents || 0));
    GZ.reload();
  });
  GZ.action('row-del', function (el) {
    var id = el.getAttribute('data-arg');
    GZ.ui.confirm({ title: '移入回收站？', desc: '30 天内可恢复；余额与月结立即重算。', ok: '移入回收站', danger: true }).then(function (ok) {
      if (!ok) return;
      GZ.store.softDeleteTxn(id);
      GZ.ui.toast('已移入回收站');
      GZ.reload();
    });
  });
})(window);
