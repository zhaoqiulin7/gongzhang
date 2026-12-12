/* 首页 · 今日待办 / 本月收支 / 最近流水 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  /* P0 性能：待办默认只渲染 TODO_PAGE 条（其中前 3 条可见），
     「展开」时再按 TODO_STEP 增量渲染，避免万条待办一次性建 DOM。 */
  var TODO_PAGE = 20, TODO_STEP = 50;
  var todoLimit = TODO_PAGE, todoOpen = false, todoSig = '', todoTotal = 0;

  GZ.screen('home', {
    render: function (ctx) {
      var db = GZ.store.get();
      var today = GZ.store.today();
      var ym = GZ.monthOf(today);
      var empty = db.txns.filter(function (t) { return !t.deleted_at; }).length === 0 || ctx.query.state === 'empty';
      var state = empty ? 'empty' : 'default';
      var ms = GZ.domain.monthSummary(ym);
      var avail = GZ.domain.available();
      var lastEnd = GZ.domain.lastMonthEnd(ym);
      var todos = GZ.domain.todos();
      var projectCount = GZ.store.liveProjects().length;
      /* GZ-RB-028：毛利预警（规则开启且命中时才有内容） */
      var marginAlerts = GZ.domain.marginAlerts();
      var recent = recentFlows(ym);
      var realToday = GZ.iso(new Date());
      var d = GZ.parseISO(realToday);

      todoTotal = todos.length;
      var sig = ym + '|' + todoTotal + '|' + today;
      if (sig !== todoSig) { todoSig = sig; todoLimit = TODO_PAGE; todoOpen = false; }
      var shownTodos = todos.slice(0, Math.min(todoLimit, todoTotal));

      var html = '';
      html += '<div class="top top--brand"><div class="statusbar" aria-hidden="true"></div>' +
        '<header class="appbar appbar--tall"><div class="appbar-l">' +
        '<img class="brandmark" src="assets/brand/gz-logo-icon-small.svg" alt="工账 Logo" width="32" height="32">' +
        '<div class="grow"><div class="apptitle">工账<span class="hdr-chip">' + GZ.esc(db.profile.name) + '</span></div>' +
        '<div class="appsub">' + d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + GZ.week(realToday) + '<span class="sub-extra"> · 现场施工中</span></div></div></div>' +
        '<div class="appbar-r"><a class="hdr-btn" href="#/projects">' + U.ic('e-project', 'ic--14') + projectCount + ' 个项目</a></div>' +
        '</header></div>';

      html += '<main class="main main--withtab">';

      /* 今日待办（分段渲染：默认 20 条，展开时 +50） */
      var moreLabel = !todoOpen ? '展开待办（共 ' + todoTotal + ' 项）'
        : (todoLimit < todoTotal ? '展开更多（还有 ' + (todoTotal - todoLimit) + ' 项）' : '收起待办');
      html += '<section class="card card--todo only-data" aria-labelledby="todo-h"' + (todoOpen ? ' data-open' : '') + '>' +
        '<div class="card-hd"><h2 id="todo-h">' + U.ic('bell', 'ic--16') + '今日待办' +
        '<span class="badge b-accent">' + todoTotal + ' 项</span></h2>' +
        '<a class="r" href="#/recon/todo">收付款待办' + U.ic('chr-s', 'ic--14') + '</a></div>' +
        shownTodos.map(function (t, i) {
          var cls = i >= 3 ? ' is-extra' : '';
          var amtCls = t.type === 'INCOME' ? 'plus' : (t.type === 'NODE' ? '' : 'minus');
          var amt = t.type === 'INCOME' ? '+' + GZ.money(t.amount) : GZ.yuan(t.amount);
          return '<a class="todo' + cls + '" data-key="' + GZ.esc(t.key) + '" href="#/' + t.target + '">' +
            '<div class="todo-top"><span class="badge ' + t.badgeCls + '">' + t.badge + '</span>' +
            '<span class="todo-t">' + GZ.esc(t.title) + '</span>' +
            '<span class="todo-amt num ' + amtCls + '">' + amt + '</span></div>' +
            '<div class="todo-bot"><span class="todo-meta">' + t.metaHtml + '</span>' +
            '<span class="btn btn--sm btn--ghost">处理</span></div></a>';
        }).join('') +
        (todoTotal > 3 ? '<button class="todo-more" type="button" data-act="todo-more"><span>' + moreLabel + '</span><i class="ic ic--14 ic-chd chev"></i></button>' : '') +
        '</section>';

      /* 毛利预警（GZ-RB-028）：规则在「我的 → 显示与提醒 → 更多设置」里开启 */
      if (marginAlerts.length) {
        html += '<section class="card card--todo only-data">' +
          '<div class="card-hd"><h2>' + U.ic('bell', 'ic--16') + '毛利预警' +
          '<span class="badge b-accent">' + marginAlerts.length + ' 项</span></h2>' +
          '<a class="r" href="#/projects">项目列表' + U.ic('chr-s', 'ic--14') + '</a></div>' +
          marginAlerts.slice(0, 3).map(function (a) {
            var name = a.project ? (a.project.short || a.project.name) : '全局';
            var href = a.projectId ? '#/project-margin/' + a.projectId : '#/projects';
            var val = a.unit === '%' ? a.actual.toFixed(1) + '% / ' + a.threshold + '%'
              : a.unit === 'pp' ? a.actual.toFixed(1) + 'pp / ' + a.threshold + 'pp'
                : GZ.yuan(a.actual) + ' / ' + GZ.yuan(a.threshold);
            return '<a class="todo" href="' + href + '">' +
              '<div class="todo-top"><span class="badge ' + (a.level === 'bad' ? 'b-accent' : 'b-warn') + '">' +
              GZ.esc(a.label) + '</span>' +
              '<span class="todo-t">' + GZ.esc(name) + '</span>' +
              '<span class="todo-amt num">' + val + '</span></div>' +
              '<div class="todo-bot"><span class="todo-meta">已达阈值 · 点开看毛利看板</span>' +
              '<span class="btn btn--sm btn--ghost">查看</span></div></a>';
          }).join('') +
          (marginAlerts.length > 3
            ? '<p class="t11 muted" style="padding:8px var(--s4) 12px">还有 ' + (marginAlerts.length - 3) + ' 项，去项目列表逐个看</p>'
            : '') +
          '</section>';
      }

      /* GZ-RB-052：现场记事入口（独立于账本待办；金额仍由流水承担） */
      html += GZ.memo.homeCard();

      /* 空账本 */
      html += '<section class="only-empty"><div class="card" style="margin-top:var(--s6)">' +
        U.empty('book', '账本还是空的', '记下第一笔工人工费或进度款，本月收支与待办会自动汇总。',
          U.btn('记第一笔', { href: '#/entry?type=expense', primary: true, icon: 'plus' })) +
        '</div></section>';

      /* 本月收支 */
      html += '<section class="sec only-data"><div class="card">' +
        '<div class="card-hd"><h2>' + ym.slice(0, 4) + '年' + parseInt(ym.slice(5), 10) + '月收支概览</h2>' +
        '<span class="r">截至今日</span></div>' +
        '<div class="card-bd"><div class="balance"><div class="k">可用资金总余额' +
        '<label class="eye-toggle" role="button" aria-label="切换金额隐私">' + U.ic('eye', 'ic--14 ic-on') + U.ic('eye-off', 'ic--14 ic-off') + '</label></div>' +
        '<div class="v num">' + GZ.yuan(avail) + '</div>' +
        '<div class="n">上月末余额 ' + GZ.money(lastEnd) + ' ＋ 本月已收 － 本月已付</div>' +
        '<svg class="wm" viewBox="0 0 176 192" aria-hidden="true"><rect width="176" height="48" rx="24"/>' +
        '<rect x="66" y="48" width="44" height="120" rx="22"/><rect y="144" width="176" height="48" rx="24"/></svg></div>' +
        '<div class="tiles">' +
        '<div class="tile tile--in"><div class="tile-k">' + U.ic('arr', 'ic--14') + '本月已收</div><div class="tile-v num plus">+' + GZ.money(ms.income) + '</div></div>' +
        '<div class="tile tile--out"><div class="tile-k"><i class="ic ic--14 ic-arr" style="transform:rotate(-45deg)"></i>本月已支</div><div class="tile-v num minus">-' + GZ.money(ms.expense) + '</div></div>' +
        '<div class="tile"><div class="tile-k">' + U.ic('e-book', 'ic--14') + '当月结余</div><div class="tile-v num ' + (ms.net >= 0 ? 'plus' : 'minus') + '">' + (ms.net >= 0 ? '+' : '-') + GZ.money(Math.abs(ms.net)) + '</div></div>' +
        '</div></div>' +
        '<div class="card-ft"><a class="card-link" href="#/ledger">进入流水明细与月份对账' + U.ic('chr-s', 'ic--14') + '</a></div>' +
        '</div>' +
        '<div class="quick">' +
        '<a class="qbtn" href="#/entry?type=expense"><span class="qi qi--out"><i class="ic ic--18 ic-arr" style="transform:rotate(-45deg)"></i></span>' +
        '<span class="grow"><span class="qt">记一笔支出</span><span class="qs">工费 / 材料 / 杂费</span></span></a>' +
        '<a class="qbtn" href="#/entry?type=income"><span class="qi qi--in"><i class="ic ic--18 ic-arr" style="transform:rotate(45deg)"></i></span>' +
        '<span class="grow"><span class="qt">记一笔收入</span><span class="qs">进度款 / 预付款</span></span></a>' +
        '</div></section>';

      /* 最近流水 */
      html += '<section class="sec only-data"><div class="sec-hd">' +
        '<div class="sec-t">最近收支流水<span class="n">' + recent.length + ' 笔</span></div>' +
        '<a class="sec-meta" href="#/ledger">全部流水' + U.ic('chr-s', 'ic--14') + '</a></div>' +
        '<div class="card">' + recent.map(flowRow).join('') +
        '<div class="card-ft"><a class="card-link" href="#/ledger">查看全部流水' + U.ic('chr-s', 'ic--14') + '</a></div></div></section>';

      html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0 var(--s2)">工账 · 现场工簿系统 · 账目本地保存</p>';
      html += '</main>';
      html += U.dock('home');
      return { html: html, state: state, title: '首页' };
    }
  });

  function recentFlows(ym) {
    var list = GZ.domain.monthTxns(ym);
    list.sort(function (a, b) {
      if (!!a.settlement_id !== !!b.settlement_id) return a.settlement_id ? -1 : 1;
      return 0;
    });
    return list.slice(0, 6);
  }

  function flowRow(t) {
    var p = GZ.store.proj(t.project_id);
    var c = GZ.store.cat(t.category_id) || {};
    var party = GZ.store.party(t.party_id);
    var acc = GZ.store.acc(t.account_id);
    var title = c.name || '流水';
    if (t.settlement_id) title = '工人工费 · 结算单付款';
    if (t.type === 'TRANSFER') title = '内部调账';
    var pj, s;
    if (t.type === 'TRANSFER') {
      var to = GZ.store.acc(t.to_account_id);
      pj = (acc ? acc.name : '') + ' → ' + (to ? to.name : '');
      s = (t.note || '内部调账') + ' · 不计损益';
    } else {
      pj = p ? p.name.split(' ').slice(0, 2).join(' ') : (t.note || '未归属项目');
      s = (party ? party.name : '—') + ' · ' + (acc ? acc.name : '');
    }
    return '<a class="flow" href="#/txn/' + t.id + '"><div class="flow-top">' +
      '<span class="flow-t">' + GZ.esc(title) + '</span>' +
      '<span class="flow-amt num ' + (t.type === 'INCOME' ? 'plus' : t.type === 'EXPENSE' ? 'minus' : '') + '">' +
      GZ.signed(t.amount_cents, t.type) + '</span></div>' +
      '<div class="flow-bot"><span class="flow-pj">' + GZ.esc(pj) + '</span>' +
      '<span class="flow-s">' + GZ.esc(s) + '</span>' + U.txnBadge(t) + '</div></a>';
  }

  GZ.action('todo-more', function () {
    if (!todoOpen) {
      todoOpen = true;
    } else if (todoLimit < todoTotal) {
      todoLimit = Math.min(todoTotal, todoLimit + TODO_STEP);
    } else {
      todoOpen = false;
      todoLimit = TODO_PAGE;
    }
    GZ.haptic(8);
    GZ._keepScrollNext = true;
    GZ.reload();
  });

  GZ.action('privacy', function () { GZ.ui.privacyToggle(); });
})(window);



