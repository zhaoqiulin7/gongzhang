/* 选择器 · 项目 / 往来对象 / 日期 / 分类 / 账户 / 模板 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  function draft() { return GZ.entryDraft ? GZ.entryDraft() : null; }

  GZ.screen('pickers', {
    render: function (ctx) {
      var kind = ctx.seg[1] || 'project';
      var d = draft() || { type: 'EXPENSE', date: GZ.store.today(), accountId: 'a1', toAccountId: 'a2' };
      var db = GZ.store.get();
      var title = { project: '选择项目', party: '选择往来对象', date: '发生日期', category: '支出分类', account: '结算账户', template: '记账模板' }[kind] || '选择';
      if (kind === 'category' && d.type === 'INCOME') title = '收入分类';
      var html = U.top({ title: title, back: true });
      html += '<main class="main main--withdock">';

      if (kind === 'project') {
        var list = GZ.domain.projectList();
        html += '<div class="srch"><i class="ic ic--18 ic-search" style="color:var(--muted)"></i>' +
          '<input id="pk-search" type="search" placeholder="搜项目代号、客户、小区" aria-label="搜索项目"></div>';
        html += '<div class="card" style="margin-top:var(--s3)" id="pk-list">' + list.map(function (p, i) {
          var on = d.projectId === p.id;
          var tone = p.status === 'CLOSED' ? ' av--out' : '';
          return (i === 3 ? '<div class="grp">最近用过</div>' : '') + '<div class="opt' + (on ? ' on' : '') + '" data-act="pick-project" data-arg="' + p.id + '" data-name="' +
            GZ.esc((p.code + ' ' + p.name + ' ' + p.owner_name).toLowerCase()) + '">' +
            '<span class="av' + tone + '">' + GZ.esc(p.name.charAt(0)) + '</span>' +
            '<div class="b"><div class="t">' + GZ.esc(p.name) + '</div>' +
            '<div class="s">' + GZ.esc(GZ.domain.projectContractNo(p)) + ' · ' + GZ.esc(p.owner_name) + ' · ' +
            (p.status === 'ACTIVE' ? '进行中' : p.status === 'DONE' ? '已完工' : '已结清（只读）') + '</div></div>' +
            '<span class="ck">' + U.ic('check', 'ic--14') + '</span></div>';
        }).join('') + '</div>';
        html += '<div class="dock"><div class="actionbar"><button class="btn btn--ghost" style="flex:0 0 116px" type="button" data-act="clear-project">不选项目</button>' +
          '<a class="btn btn--primary" href="#/project-form/new">' + U.ic('plus', 'ic--18') + '新建项目</a></div></div>';
      }

      if (kind === 'party') {
        html += '<div class="srch"><i class="ic ic--18 ic-search" style="color:var(--muted)"></i>' +
          '<input id="pk-search" type="search" placeholder="搜姓名、单位、电话" aria-label="搜索对象"></div>';
        html += '<div class="card" style="margin-top:var(--s3)">';
        var groups = [['WORKER', '工人'], ['CREW', '项目负责人'], ['SUPPLIER', '供应商'], ['OWNER', '业主']];
        groups.forEach(function (g) {
          var arr = db.parties.filter(function (p) { return p.type === g[0] && !p.deleted_at; });
          if (!arr.length) return;
          html += '<div class="grp">' + g[1] + '</div>' + arr.map(function (p) {
            var un = GZ.domain.unsettled().filter(function (t) { return t.party_id === p.id; })
              .reduce(function (s, t) { return s + t.amount_cents; }, 0);
            var on = d.partyId === p.id;
            return '<div class="opt' + (on ? ' on' : '') + '" data-act="pick-party" data-arg="' + p.id + '">' +
              '<span class="av' + (p.type === 'SUPPLIER' ? ' av--out' : '') + '">' + GZ.esc(p.name.slice(0, 1)) + '</span>' +
              '<div class="b"><div class="t">' + GZ.esc(p.name) + U.badge(g[1], 'b-neutral') + '</div>' +
              '<div class="s">' + GZ.esc(p.note || '') + ' · ' + GZ.esc(p.phone || '') + (un ? ' · 未结 ' + GZ.money0(un) : '') + '</div></div>' +
              '<span class="ck">' + U.ic('check', 'ic--14') + '</span></div>';
          }).join('');
        });
        html += '</div><div class="dock"><div class="actionbar">' +
          '<a class="btn btn--ghost" href="#/parties" style="flex:0 0 116px">管理对象库</a>' +
          '<a class="btn btn--primary" href="#/party-form/new">' + U.ic('plus', 'ic--18') + '新建对象</a></div></div>';
      }

      if (kind === 'date') {
        var base = d.date || GZ.store.today();
        var ym = ctx.query.month || GZ.monthOf(base);
        var first = GZ.parseISO(ym + '-01');
        var startWeek = (first.getDay() + 6) % 7;
        var dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        var prevDim = new Date(first.getFullYear(), first.getMonth(), 0).getDate();
        var cells = [];
        for (var i = startWeek - 1; i >= 0; i--) cells.push({ d: prevDim - i, dim: true });
        for (var day = 1; day <= dim; day++) cells.push({ d: day, dim: false, iso: ym + '-' + (day < 10 ? '0' + day : day) });
        for (var k = 1; cells.length % 7 !== 0; k++) cells.push({ d: k, dim: true });
        var today = GZ.store.today();
        html += '<div class="card" style="margin-top:var(--s3)"><div class="qdates">' +
          '<button class="chip' + (base === today ? ' chip--on' : '') + '" type="button" data-act="pick-date" data-arg="' + today + '">今天 ' + GZ.md(today) + '</button>' +
          '<button class="chip' + (base === GZ.addDays(today, -1) ? ' chip--on' : '') + '" type="button" data-act="pick-date" data-arg="' + GZ.addDays(today, -1) + '">昨天 ' + GZ.md(GZ.addDays(today, -1)) + '</button>' +
          '<button class="chip' + (base === GZ.addDays(today, -2) ? ' chip--on' : '') + '" type="button" data-act="pick-date" data-arg="' + GZ.addDays(today, -2) + '">前天 ' + GZ.md(GZ.addDays(today, -2)) + '</button></div>' +
          '<div class="cal"><div class="cal-hd"><div class="cal-nav"><button class="btn" type="button" data-act="cal-prev" data-arg="' + ym + '">' + U.ic('chl', 'ic--18') + '</button></div>' +
          '<b>' + first.getFullYear() + ' 年 ' + (first.getMonth() + 1) + ' 月</b>' +
          '<div class="cal-nav"><button class="btn" type="button" data-act="cal-next" data-arg="' + ym + '">' + U.ic('chr', 'ic--18') + '</button></div></div>' +
          '<div class="cal-wk"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>' +
          '<div class="cal-grid">' + cells.map(function (c) {
            if (c.dim) return '<a class="dim" href="javascript:void 0">' + c.d + '</a>';
            var future = c.iso > today;
            var cls = c.iso === base ? 'on' : (c.iso === today ? 'today' : '');
            return '<a class="' + cls + '" href="javascript:void 0" data-act="pick-date" data-arg="' + c.iso + '"' +
              (future ? ' style="opacity:.32;pointer-events:none"' : '') + '>' + c.d + '</a>';
          }).join('') + '</div></div></div>' +
          '<p class="t11 muted" style="text-align:center;padding:var(--s3) 0 0">日期不能晚于今天；补记更早的账请到流水页切换月份。</p></div>';
        html += '<div class="dock"><div class="actionbar"><button class="btn btn--primary" type="button" data-act="confirm-date">' +
          U.ic('check', 'ic--18') + '确定 ' + (base === today ? '今天' : GZ.parseISO(base).getMonth() + 1 + ' 月 ' + GZ.parseISO(base).getDate() + ' 日') + '</button></div></div>';
      }

      if (kind === 'category') {
        var dir = d.type === 'INCOME' ? 'IN' : d.type === 'TRANSFER' ? 'TRANSFER' : 'OUT';
        var cats = db.categories.filter(function (c) { return c.direction === dir && c.active; }).sort(function (a, b) { return a.sort - b.sort; });
        var stats = GZ.domain.categoryStats(dir, GZ.monthOf(GZ.store.today()));
        html += '<div class="card" style="margin-top:var(--s3)">' + cats.map(function (c) {
          var s = stats[c.id] || { count: 0, sum: 0 };
          var on = d.catId === c.id;
          return '<div class="opt' + (on ? ' on' : '') + '" data-act="pick-cat-2" data-arg="' + c.id + '">' +
            '<span class="av' + (s.count ? '' : ' av--out') + '">' + GZ.esc(c.name.slice(0, 1)) + '</span>' +
            '<div class="b"><div class="t">' + GZ.esc(c.name) + '</div><div class="s">本月 ' + s.count + ' 笔' +
            (s.sum ? ' · ¥' + GZ.money(s.sum) : '') + '</div></div>' +
            '<span class="ck">' + U.ic('check', 'ic--14') + '</span></div>';
        }).join('') + '</div><div class="dock"><div class="actionbar">' +
          '<a class="btn btn--ghost" href="#/categories" style="flex:0 0 116px">管理分类</a>' +
          '<button class="btn btn--primary" type="button" data-act="confirm-pick">' + U.ic('check', 'ic--18') + '确定</button></div></div>';
      }

      if (kind === 'account') {
        var role = ctx.query.role || 'main';
        var accs = D_accounts(role, d);
        html += '<div class="card" style="margin-top:var(--s3)">' + accs.map(function (a) {
          var on = role === 'to' ? d.toAccountId === a.id : d.accountId === a.id;
          var kindText = a.kind === 'BANK' ? '银行卡' : a.kind === 'WECHAT' ? '微信' : a.kind === 'CASH' ? '现金' : a.kind === 'ALIPAY' ? '支付宝' : '其他';
          return '<div class="opt' + (on ? ' on' : '') + '" data-act="pick-account" data-arg="' + a.id + '@@' + role + '">' +
            '<span class="av">' + GZ.esc(a.name.slice(0, 1)) + '</span>' +
            '<div class="b"><div class="t">' + GZ.esc(a.name) + U.badge(kindText, 'b-neutral') + '</div><div class="s">可用余额</div></div>' +
            '<span class="amt num">' + GZ.yuan(GZ.domain.accountBalance(a.id)) + '</span>' +
            '<span class="ck">' + U.ic('check', 'ic--14') + '</span></div>';
        }).join('') + '</div><div class="dock"><div class="actionbar">' +
          '<a class="btn btn--ghost" href="#/accounts" style="flex:0 0 116px">管理账户</a>' +
          '<button class="btn btn--primary" type="button" data-act="confirm-pick">' + U.ic('check', 'ic--18') + '确定</button></div></div>';
      }

      if (kind === 'template') {
        var recents = (db.meta.recent || []).slice(0, 3);
        var tpls = db.templates;
        html += '<p class="t11 muted" style="padding:var(--s2) 2px var(--s1);line-height:1.6">模板会把上次的字段一次填好，金额可以改，适合同一批工费连着记。</p>';
        if (recents.length) {
          html += '<div class="card">' + recents.map(function (r, i) {
            return '<a class="opt" href="#/entry?fresh=1&type=' + (r.type || 'expense') + '&cat=' + encodeURIComponent(r.cat || '') +
              '&party=' + encodeURIComponent(r.party || '') + '&proj=' + encodeURIComponent(r.project || '') +
              '&acct=' + encodeURIComponent(r.account || '') + (r.amount ? '&amt=' + (r.amount / 100) : '') + '">' +
              '<span class="av">' + GZ.esc((r.party || '最').slice(0, 1)) + '</span>' +
              '<div class="b"><div class="t">' + GZ.esc(r.party || '最近记过') + ' · 最近记过</div>' +
              '<div class="s">' + GZ.esc(r.cat || '') + ' · ' + GZ.esc(r.account || '') + ' · ' + GZ.esc(r.project || '') + '</div></div>' +
              (r.amount ? '<span class="amt num">' + GZ.yuan(r.amount) + '</span>' : '') + U.ic('chr-s', 'ic--16') + '</a>';
          }).join('') + '</div><p class="t11 muted" style="padding:var(--s3) 2px var(--s1)">常用模板</p>';
        }
        html += '<div class="card">' + tpls.map(function (t) {
          var type = t.category === '工程进度款' ? 'income' : 'expense';
          return '<a class="opt" href="#/entry?fresh=1&type=' + type + '&cat=' + encodeURIComponent(t.category) +
            '&party=' + encodeURIComponent(t.party) + '&proj=' + encodeURIComponent(t.project) +
            '&acct=' + encodeURIComponent(t.account) + (t.amount ? '&amt=' + (t.amount / 100) : '') + '">' +
            '<span class="av' + (type === 'income' ? '' : ' av--out') + '">' + GZ.esc(t.party.slice(0, 1)) + '</span>' +
            '<div class="b"><div class="t">' + GZ.esc(t.name) + '</div><div class="s">' + GZ.esc(t.category) + ' · ' +
            GZ.esc(t.account) + ' · ' + GZ.esc(t.project) + '</div></div>' +
            (t.amount ? '<span class="amt num">' + GZ.yuan(t.amount * 100) + '</span>' :
              '<span class="amt" style="font-size:var(--t-11);color:var(--muted);font-weight:600">金额每次填</span>') +
            U.ic('chr-s', 'ic--16') + '</a>';
        }).join('') + '</div><p class="t11 muted" style="text-align:center;padding:var(--s3) 0 0">模板按最近 30 天的高频记法生成</p>';
        html += '<div class="dock"><div class="actionbar"><a class="btn btn--ghost" href="#/entry?type=expense" style="flex:0 0 116px">取消</a>' +
          '<a class="btn btn--primary" href="#/entry?fresh=1&type=expense">空白记一笔</a></div></div>';
      }

      html += '</main>';
      return { html: html, state: kind, title: title };
    },
    mount: function (ctx) {
      var inp = document.getElementById('pk-search');
      if (inp) inp.addEventListener('input', function () {
        var q = inp.value.trim().toLowerCase();
        GZ.$$('#pk-list .opt').forEach(function (el) {
          el.style.display = !q || (el.getAttribute('data-name') || el.textContent).toLowerCase().indexOf(q) >= 0 ? '' : 'none';
        });
      });
    }
  });

  function D_accounts(role, d) {
    return GZ.store.get().accounts.filter(function (a) {
      if (a.deleted_at || a.closed_at) return false;
      if (role === 'to' && d && a.id === d.accountId) return false;
      return true;
    });
  }

  function dnow() { return GZ.entryDraft ? GZ.entryDraft() : null; }
  function back() {
    if (history.length > 1) history.back(); else GZ.go('entry?type=expense');
  }

  GZ.action('pick-project', function (el) {
    var d = dnow(); if (!d) return;
    d.projectId = el.getAttribute('data-arg');
    GZ.$$('.opt').forEach(function (x) { x.classList.toggle('on', x === el); });
    setTimeout(back, 90);
  });
  GZ.action('clear-project', function () { var d = dnow(); if (d) d.projectId = null; back(); });
  GZ.action('pick-party', function (el) {
    var d = dnow(); if (!d) return;
    d.partyId = el.getAttribute('data-arg');
    GZ.$$('.opt').forEach(function (x) { x.classList.toggle('on', x === el); });
    setTimeout(back, 90);
  });
  GZ.action('pick-cat-2', function (el) {
    var d = dnow(); if (!d) return;
    d.catId = el.getAttribute('data-arg');
    GZ.$$('.opt').forEach(function (x) { x.classList.toggle('on', x === el); });
  });
  GZ.action('pick-account', function (el) {
    var d = dnow(); if (!d) return;
    var a = el.getAttribute('data-arg').split('@@');
    if (a[1] === 'to') d.toAccountId = a[0]; else d.accountId = a[0];
    GZ.$$('.opt').forEach(function (x) { x.classList.toggle('on', x === el); });
  });
  GZ.action('pick-date', function (el) {
    var d = dnow(); if (!d) return;
    d.date = el.getAttribute('data-arg');
    back();
  });
  GZ.action('confirm-date', function () { back(); });
  GZ.action('confirm-pick', function () { back(); });
  GZ.action('cal-prev', function (el) {
    var ym = GZ.prevMonth(el.getAttribute('data-arg'));
    GZ.go('pickers/date?month=' + ym, true);
  });
  GZ.action('cal-next', function (el) {
    var ym = GZ.nextMonth(el.getAttribute('data-arg'));
    var today = GZ.store.today();
    if (ym <= GZ.monthOf(today)) GZ.go('pickers/date?month=' + ym, true);
  });
})(window);
