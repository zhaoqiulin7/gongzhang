/* 流水明细 · 全年 / 月度 / 日期范围 三视图（GZ-RB-029）
   默认进「全年」：按月汇总列出 12 个月，点某月进入该月明细；
   「自定义」用系统日期选择器选起止日期。
   回滚：删除本文件的三视图分支，恢复"只有单月视图"的旧实现。 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui, CH = GZ.chart;
  /* P0 性能：月/区间明细分段渲染（默认 100 笔，点「加载更多」+100） */
  var PAGE = 100, STEP = 100;
  var limit = PAGE, sig = '', totalShown = 0;

  GZ.screen('ledger', {
    render: function (ctx) {
      var q = ctx.query;
      var today = GZ.store.today();
      var curYM = GZ.monthOf(today);
      var curYear = today.slice(0, 4);
      /* GZ-RB-032：导航边界取实际流水范围，而不是 meta.ledger_start（账本建立日）。
         否则补录的早期流水在「全年」不可达，且首月没有流水时会锁死翻月。 */
      var nav = GZ.domain.txnMonthRange();
      var startYM = nav.minYM;
      var endYM = nav.maxYM;
      var startYear = startYM.slice(0, 4);
      var endYear = endYM.slice(0, 4);
      if (endYear < curYear) endYear = curYear;

      var projId = q.project || '';
      var filter = q.filter || (ctx.query.state === 'unsettled' ? 'unsettled' : 'all');
      if (['all', 'expense', 'income', 'transfer', 'unsettled'].indexOf(filter) < 0) filter = 'all';

      /* ── 视图判定：范围 > 月 > 全年 ── */
      var rangeFrom = q.from, rangeTo = q.to;
      var isRange = GZ.isRealDate(rangeFrom) && GZ.isRealDate(rangeTo);
      if (isRange && rangeFrom > rangeTo) { var sw = rangeFrom; rangeFrom = rangeTo; rangeTo = sw; }

      var month = (!isRange && q.month && /^\d{4}-\d{2}$/.test(q.month)) ? q.month : null;
      if (month) {
        if (month > endYM) month = endYM;
        if (month < startYM) month = startYM;
      }
      var year = (q.year && /^\d{4}$/.test(q.year)) ? q.year : (month ? month.slice(0, 4) : curYear);
      if (year > endYear) year = endYear;
      if (year < startYear) year = startYear;

      var view = isRange ? 'range' : (month ? 'month' : 'year');

      /* ── 取数 ── */
      var list = [];      /* 明细（月 / 范围） */
      var summary = null; /* 汇总 */
      var months = [];    /* 年视图 12 个月 */
      if (view === 'year') {
        var yi = 0, ye = 0, yc = 0, active = 0;
        for (var m = 1; m <= 12; m++) {
          var ym = year + '-' + (m < 10 ? '0' + m : String(m));
          var agg = GZ.domain.monthAgg(ym, projId);
          months.push({ ym: ym, month: m, label: m + ' 月', income: agg.income, expense: agg.expense, net: agg.net, count: agg.count });
          yi += agg.income; ye += agg.expense; yc += agg.count;
          if (agg.count) active++;
        }
        summary = { year: year, income: yi, expense: ye, net: yi - ye, count: yc, activeMonths: active };
      } else if (view === 'month') {
        list = GZ.domain.monthTxns(month);
        summary = GZ.domain.monthAgg(month, projId);
        if (projId) list = list.filter(function (t) { return t.project_id === projId; });
      } else {
        list = GZ.domain.rangeTxns(rangeFrom, rangeTo);
        summary = GZ.domain.rangeSummary(rangeFrom, rangeTo, projId);
        if (projId) list = list.filter(function (t) { return t.project_id === projId; });
      }

      /* 类型筛选（全年视图不提供，避免与"按月汇总"口径混淆） */
      var shown = list;
      if (view !== 'year') {
        shown = list.filter(function (t) {
          if (filter === 'expense') return t.type === 'EXPENSE';
          if (filter === 'income') return t.type === 'INCOME';
          if (filter === 'transfer') return t.type === 'TRANSFER';
          if (filter === 'unsettled') return t.type !== 'TRANSFER' && t.settle_state === 'UNSETTLED';
          return true;
        });
      }
      var unsettled = list.filter(function (t) {
        return t.type !== 'TRANSFER' && t.settle_state === 'UNSETTLED';
      });
      var unsettledSum = unsettled.reduce(function (s, t) { return s + t.amount_cents; }, 0);
      var empty = view === 'year' ? summary.count === 0 : shown.length === 0;

      /* 明细分段：签名变化（视图/月份/筛选/项目）时回到第一页 */
      totalShown = shown.length;
      var sg = view + '|' + (month || '') + '|' + (rangeFrom || '') + '|' + (rangeTo || '') +
        '|' + filter + '|' + projId + '|' + totalShown;
      if (sg !== sig) { sig = sg; limit = PAGE; }
      var visible = shown.slice(0, Math.min(limit, totalShown));

      /* ── 链接构造 ── */
      function qs(o) {
        var parts = [];
        Object.keys(o).forEach(function (k) {
          var v = o[k];
          if (v == null || v === '') return;
          parts.push(k + '=' + encodeURIComponent(v));
        });
        return parts.length ? '?' + parts.join('&') : '';
      }
      function hrefFor(patch) {
        var base = { filter: filter, project: projId };
        if (view === 'year') base.year = year;
        if (view === 'month') base.month = month;
        if (view === 'range') { base.from = rangeFrom; base.to = rangeTo; }
        Object.keys(patch || {}).forEach(function (k) {
          if (patch[k] == null || patch[k] === '') delete base[k];
          else base[k] = patch[k];
        });
        return '#/ledger' + qs(base);
      }
      /* 年视图翻年 / 月视图翻月；不可翻时返回 null */
      function stepHref(dir) {
        if (view === 'year') {
          var y = String(Number(year) + dir);
          if (y > endYear || y < startYear) return null;
          return hrefFor({ year: y, month: null });
        }
        if (view === 'month') {
          var t = dir < 0 ? GZ.prevMonth(month) : GZ.nextMonth(month);
          if (t < startYM || t > endYM) return null;
          return hrefFor({ month: t, year: null });
        }
        return null;
      }
      function dayLabel(iso, withYear) {
        var d = GZ.parseISO(iso);
        return (withYear ? d.getFullYear() + '年' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日';
      }

      /* ── 顶部：范围标题 ── */
      var rangeText = view === 'year' ? year + ' 年全年'
        : view === 'month' ? GZ.monthLabel(month)
          : dayLabel(rangeFrom, rangeFrom.slice(0, 4) !== rangeTo.slice(0, 4)) + ' – ' + dayLabel(rangeTo, rangeFrom.slice(0, 4) !== rangeTo.slice(0, 4));

      var prevHref = stepHref(-1), nextHref = stepHref(1);
      /* UX-404：翻页 / 筛选收进页头，去掉单独一行日期条 */
      var navHtml = '<div class="hdr-nav">' +
        (view === 'range'
          ? '<button class="hdr-ic" type="button" data-act="pick-range" aria-label="改日期">' + U.ic('calendar', 'ic--18') + '</button>'
          : (prevHref ? '<a class="hdr-ic" href="' + prevHref + '" aria-label="上一' + (view === 'year' ? '年' : '月') + '">' + U.ic('chl', 'ic--18') + '</a>'
            : '<span class="hdr-ic off">' + U.ic('chl', 'ic--18') + '</span>') +
            (nextHref ? '<a class="hdr-ic" href="' + nextHref + '" aria-label="下一' + (view === 'year' ? '年' : '月') + '">' + U.ic('chr', 'ic--18') + '</a>'
              : '<span class="hdr-ic off">' + U.ic('chr', 'ic--18') + '</span>')) +
        '<button class="hdr-filter' + (projId ? ' is-on' : '') + '" type="button" data-act="ledger-filter" aria-label="按项目筛选">' +
        '筛选' + (projId ? ' · ' + GZ.esc(((GZ.store.proj(projId) || {}).short || '项目').slice(0, 4)) : '') + '</button></div>';
      var html = U.top({
        title: '流水明细',
        badge: { text: (view === 'year' ? summary.count : shown.length) + ' 笔', cls: 'b-neutral' },
        right: navHtml
      });

      html += '<main class="main main--withtab">';

      /* 视图切换：全年 / 按月 / 自定义 */
      html += '<div class="seg seg-3">' +
        '<a class="seg-i' + (view === 'year' ? ' seg-i--on' : '') + '" href="' + hrefFor({ year: year, month: null, from: null, to: null }) + '">全年</a>' +
        '<a class="seg-i' + (view === 'month' ? ' seg-i--on' : '') + '" href="' +
        hrefFor({ month: month || curYM, year: null, from: null, to: null }) + '">按月</a>' +
        '<a class="seg-i' + (view === 'range' ? ' seg-i--on' : '') + '" href="javascript:void 0" data-act="pick-range">自定义</a>' +
        '</div>';

      /* 项目过滤提示（GZ-RB-010） */
      if (projId) {
        var curProj = GZ.store.proj(projId);
        html += '<div class="hint hint--info" style="display:flex;align-items:center;gap:8px">' + U.ic('e-project', 'ic--16') +
          '<span class="grow">仅看「' + GZ.esc(curProj ? curProj.name : '该项目') + '」的流水</span>' +
          '<a class="t12" href="' + hrefFor({ project: null }) + '">查看全部</a></div>';
      }

      /* ── 汇总卡 ── */
      html += '<section class="card only-data lgr-sum" id="lgr-sum"><div class="monthbar">' +
        '<span class="t">' + (view === 'year' ? year + ' 年全年总汇' : (view === 'month' ? GZ.monthLabel(month) + ' 收支总汇' : rangeText)) + '</span>' +
        '<span class="v num ' + (summary.net >= 0 ? '' : 'minus') + '">结余 ' + (summary.net >= 0 ? '+' : '-') + GZ.money(Math.abs(summary.net)) + '</span></div>' +
        '<div class="monthbar-2"><div class="c"><span class="k"><i class="ic ic--14 ic-arr" style="transform:rotate(45deg)"></i>总收入</span>' +
        '<span class="v num plus">+' + GZ.money(summary.income) + '</span></div>' +
        '<div class="c"><span class="k"><i class="ic ic--14 ic-arr" style="transform:rotate(-45deg)"></i>总支出</span>' +
        '<span class="v num minus">-' + GZ.money(summary.expense) + '</span></div></div></section>';

      /* ── 图表：年视图按月趋势；月/区间按分类占比 ── */
      if (view === 'year' && !empty) {
        html += '<section class="card only-data" style="margin-top:var(--s3);padding:var(--s3) var(--s4)">' +
          '<div class="sec-hd" style="margin:0 0 var(--s2);padding:0"><div class="sec-t">全年收支趋势</div>' +
          '<span class="sec-meta">按月</span></div>' +
          CH.columns(months.map(function (x) { return { label: x.month + '月' }; }), [
            { name: '收入', values: months.map(function (x) { return x.income; }), color: 'var(--money-in)' },
            { name: '支出', values: months.map(function (x) { return x.expense; }), color: 'var(--accent)' }
          ], { height: 150, title: '全年收入与支出' }) + '</section>';
      } else if (view !== 'year' && !empty) {
        var catMap = {}, expTotal = 0;
        list.forEach(function (t) {
          if (t.type !== 'EXPENSE') return;
          var c = GZ.store.cat(t.category_id) || {};
          var k = c.name || '未分类';
          catMap[k] = (catMap[k] || 0) + t.amount_cents;
          expTotal += t.amount_cents;
        });
        var items = Object.keys(catMap).map(function (k) { return { label: k, value: catMap[k] }; })
          .sort(function (a, b) { return b.value - a.value; });
        if (items.length > 6) {
          var rest = items.slice(6).reduce(function (s2, x) { return s2 + x.value; }, 0);
          items = items.slice(0, 6);
          if (rest) items.push({ label: '其他', value: rest });
        }
        if (items.length) {
          html += '<section class="card only-data" style="margin-top:var(--s3);padding:var(--s3) var(--s4)">' +
            '<div class="sec-hd" style="margin:0 0 var(--s2);padding:0"><div class="sec-t">支出构成</div>' +
            '<span class="sec-meta">按分类</span></div>' +
            CH.donut(items, { title: '支出构成', centerSub: '支出合计' }) + '</section>';
        }
      }

      /* ── 全年视图：12 个月汇总 ── */
      if (view === 'year' && !empty) {
        html += '<p class="t11 muted only-data" style="padding:0 2px var(--s2)">点月份进入该月明细 · ' +
          summary.activeMonths + ' 个月有流水</p>';
        /* 连续无流水月份合并为一段，例如「1-7 月 无流水」 */
        var rows = [];
        months.forEach(function (x) {
          if (!x.count) {
            var last = rows[rows.length - 1];
            if (last && last.empty) last.to = x.month;
            else rows.push({ empty: true, from: x.month, to: x.month });
          } else {
            rows.push({ empty: false, m: x });
          }
        });
        rows.reverse();
        html += '<section class="card only-data">' + rows.map(function (r) {
          if (r.empty) {
            var range = r.from === r.to ? r.from + ' 月' : r.from + '-' + r.to + ' 月';
            return '<div class="monthrow is-empty"><div class="mr-hd"><b>' + range + '</b>' +
              '<span class="mr-c">无流水</span></div></div>';
          }
          var x = r.m;
          var href = hrefFor({ month: x.ym, year: null });
          var isCur = x.ym === curYM;
          return '<a class="monthrow' + (isCur ? ' is-cur' : '') + '" href="' + href + '">' +
            '<div class="mr-hd"><b>' + x.month + ' 月</b>' + (isCur ? U.badge('本月', 'b-ok') : '') +
            '<span class="mr-c">' + x.count + ' 笔</span>' +
            '<b class="mr-net num ' + (x.net >= 0 ? 'plus' : 'minus') + '">' +
            (x.net >= 0 ? '+' : '-') + GZ.money(Math.abs(x.net)) + '</b></div>' +
            '<div class="mr-bd"><span class="plus">收 +<span class="num">' + GZ.money(x.income) + '</span></span>' +
            '<span class="minus">支 -<span class="num">' + GZ.money(x.expense) + '</span></span></div></a>';
        }).join('') + '</section>';
      }

      /* ── 月度 / 范围视图：筛选 chips + 按日分组 ── */
      if (view !== 'year') {
        if (filter === 'unsettled') {
          html += '<div class="fbar only-unsettled" style="display:flex"><i class="ic ic--16 ic-bell"></i>' +
            '<span>已筛选 <b>未结清 ' + unsettled.length + ' 笔</b> · 合计 <b>¥' + GZ.money(unsettledSum) + '</b></span>' +
            '<a href="' + hrefFor({ filter: 'all' }) + '">取消</a></div>';
        }
        var chip = function (key, label, count, warn) {
          var on = filter === key ? ' chip--on' : '';
          var c = count != null ? '<span class="c">' + count + '</span>' : '';
          var next = (filter === key && key !== 'all') ? 'all' : key;
          return '<a class="chip' + on + (warn ? ' chip--warn' : '') + '" href="' + hrefFor({ filter: next }) + '">' + label + c + '</a>';
        };
        html += '<div class="chips chips--wrap only-data">' +
          '<a class="chip" href="#/search" aria-label="搜索流水" style="padding:0 14px">' + U.ic('search', 'ic--16') + '</a>' +
          chip('all', '全部') + chip('expense', '支出') + chip('income', '收入') + chip('transfer', '转账') +
          chip('unsettled', '未结清', unsettled.length, true) + '</div>';

        html += '<div data-month-body>' + renderDayGroups(visible) + '</div>';

        if (totalShown > limit) {
          html += '<button class="loadmore" type="button" data-act="ledger-more">加载更多（还有 ' +
            (totalShown - limit) + ' 笔）</button>';
        }

        if (!empty) {
          html += '<p class="t11 muted only-data" style="text-align:center;padding:var(--s4) 0 0">已显示 ' +
            visible.length + ' / ' + totalShown + ' 笔流水记录 · 转账不计入收支</p>';
        }
      }

      /* 空态 */
      html += '<section class="only-empty"><div class="card mt2">' +
        U.empty('clock',
          view === 'year' ? year + ' 年还没有流水' : (view === 'range' ? '这段日期没有流水' : GZ.monthLabel(month) + '还没有流水'),
          view === 'year' ? '换个年份看看，或现在记一笔。' : '换个月份或调整日期范围，或现在记一笔。',
          U.btn('记一笔', { href: '#/entry?type=expense', primary: true, icon: 'plus' })) +
        '</div></section>';

      html += '</main>' + U.dock('ledger');
      return {
        html: html,
        state: empty ? 'empty' : (filter === 'unsettled' && view !== 'year' ? 'unsettled' : 'default'),
        title: '流水明细'
      };
    },
    mount: function () { bindSwipe(); initLgrSum(); }
  });

  GZ.action('ledger-more', function () {
    limit = Math.min(totalShown, limit + STEP);
    GZ._keepScrollNext = true;
    GZ.reload();
  });

  /* 按日分组渲染（月视图与范围视图共用） */
  function renderDayGroups(list) {
    var groups = {};
    list.forEach(function (t) { (groups[t.occurred_on] = groups[t.occurred_on] || []).push(t); });
    var dayKeys = Object.keys(groups).sort().reverse();
    var today = GZ.store.today();
    return dayKeys.map(function (day) {
      var ds = GZ.domain.daySummary(day);
      var w = day === today ? '今天' : (GZ.addDays(today, -1) === day ? '昨天' : GZ.week(day));
      var d = GZ.parseISO(day);
      return '<div class="daygrp only-data"><span class="d">' + (d.getMonth() + 1) + '月' + d.getDate() + '日</span>' +
        '<span class="w">' + w + '</span><span class="sum">' +
        (ds.expense ? '<span>支 <b class="minus">¥' + GZ.money(ds.expense) + '</b></span>' : '') +
        (ds.income ? '<span>收 <b class="plus">¥' + GZ.money(ds.income) + '</b></span>' : '') +
        '</span></div><div class="card only-data">' + groups[day].map(flowRow).join('') + '</div>';
    }).join('');
  }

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
      '<span class="flow-s">' + GZ.esc(s) + '</span>' + U.txnBadge(t) + '</div></a>' +
      '<button class="flow-more" type="button" data-act="flow-more" data-arg="' + t.id + '" aria-label="更多操作">⋯</button></div>';
  }

  /* UX-308：汇总卡吸顶，滚过自身后收成只留结余的细条 */
  function initLgrSum() {
    var el = document.getElementById('lgr-sum');
    if (!el) return;
    if (GZ._lgrOff) { GZ._lgrOff(); GZ._lgrOff = null; }
    var top = document.querySelector('.top');
    var h = top ? Math.round(top.getBoundingClientRect().height) : 56;
    document.documentElement.style.setProperty('--lg-top', h + 'px');
    function onScroll() {
      el.classList.toggle('is-stuck', el.getBoundingClientRect().top <= h + 1 && (window.pageYOffset || 0) > 0);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    GZ._lgrOff = function () { window.removeEventListener('scroll', onScroll); };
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

  /* ── 日期范围选择：调起系统日期选择器（input[type=date]）── */
  GZ.action('pick-range', function () {
    var today = GZ.store.today();
    var defFrom = GZ.monthOf(today) + '-01';
    U.sheet({
      title: '选择日期范围',
      desc: '点日期框会调起系统日期选择器；起止日期填反了会自动对调。',
      body: '<div class="two">' +
        '<div class="field"><label class="field-lb" for="rg-from">开始日期</label>' +
        '<div class="field-in"><input class="inp" type="date" id="rg-from" value="' + defFrom + '"></div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb" for="rg-to">结束日期</label>' +
        '<div class="field-in"><input class="inp" type="date" id="rg-to" value="' + today + '"></div></div>' +
        '</div>',
      actions: [
        { key: 'cancel', label: '取消', cls: 'btn--ghost' },
        {
          key: 'apply', label: '应用', cls: 'ok', run: function () {
            var f = (document.getElementById('rg-from') || {}).value || '';
            var t = (document.getElementById('rg-to') || {}).value || '';
            if (!GZ.isRealDate(f) || !GZ.isRealDate(t)) {
              U.toast('请选择开始与结束日期', 'err');
              return 'keepOpen';
            }
            if (f > t) { var sw = f; f = t; t = sw; }
            GZ.go('ledger?from=' + f + '&to=' + t);
          }
        }
      ]
    });
  });

  /* UX-307：按项目筛选，保留当前视图与日期范围 */
  GZ.action('ledger-filter', function () {
    var q = GZ.parse().query || {};
    var ps = GZ.store.get().projects.filter(function (p) { return !p.deleted_at; });
    U.sheet({
      title: '按项目筛选',
      desc: '只影响当前流水的汇总与列表',
      body: '<div class="sheet-pick"><button type="button" data-sheet-act="p:">全部项目</button>' +
        ps.map(function (p) {
          return '<button type="button" data-sheet-act="p:' + p.id + '">' + GZ.esc(p.name) + '</button>';
        }).join('') + '</div>',
      actions: [],
      onAction: function (key) {
        if (key.indexOf('p:') !== 0) return;
        var id = key.slice(2);
        var parts = [];
        ['filter', 'year', 'month', 'from', 'to'].forEach(function (k) {
          if (q[k]) parts.push(k + '=' + encodeURIComponent(q[k]));
        });
        if (id) parts.push('project=' + encodeURIComponent(id));
        GZ.go('ledger' + (parts.length ? '?' + parts.join('&') : ''), true);
      }
    });
  });

  /* UX-319：左滑之外的常驻「⋯」，键盘与触屏都能发现 */
  GZ.action('flow-more', function (el) {
    var id = el.getAttribute('data-arg');
    var t = GZ.store.txn(id);
    if (!t) return;
    U.sheet({
      title: '流水操作',
      desc: (GZ.store.cat(t.category_id) || {}).name || '',
      actions: [
        { key: 'open', label: '查看详情', cls: 'btn--ghost', run: function () { GZ.go('txn/' + id, true); } },
        { key: 'settle', label: t.settle_state === 'SETTLED' ? '已结清' : '标记结清', cls: 'btn--ghost', run: function () {
          if (t.settle_state === 'SETTLED') { U.toast('这笔已经结清'); return; }
          GZ.store.updateTxn(id, { settle_state: 'SETTLED', settled_on: GZ.store.today() });
          U.toast('已结清 ¥' + GZ.money(t.amount_cents));
          GZ._keepScrollNext = true;
          GZ.reload();
        } },
        { key: 'copy', label: '复制为草稿', cls: 'btn--ghost', run: function () { GZ.go('entry?from=' + id, true); } },
        { key: 'del', label: '删除', cls: 'btn--danger', run: function () {
          U.confirm({ title: '移入回收站？', desc: '30 天内可恢复；余额与月结立即重算。', ok: '移入回收站', danger: true }).then(function (ok) {
            if (!ok) return;
            GZ.store.softDeleteTxn(id);
            U.toast('已移入回收站');
            GZ._keepScrollNext = true;
            GZ.reload();
          });
        } }
      ]
    });
  });

  GZ.action('row-settle', function (el) {
    var id = el.getAttribute('data-arg');
    GZ.store.updateTxn(id, { settle_state: 'SETTLED', settled_on: GZ.store.today() });
    GZ.ui.toast('已结清 ¥' + GZ.money((GZ.store.txn(id) || {}).amount_cents || 0));
    GZ._keepScrollNext = true;
    GZ.reload();
  });
  GZ.action('row-del', function (el) {
    var id = el.getAttribute('data-arg');
    GZ.ui.confirm({ title: '移入回收站？', desc: '30 天内可恢复；余额与月结立即重算。', ok: '移入回收站', danger: true }).then(function (ok) {
      if (!ok) return;
      GZ.store.softDeleteTxn(id);
      GZ.ui.toast('已移入回收站');
      GZ._keepScrollNext = true;
      GZ.reload();
    });
  });
})(window);
