/* 档案 · 往来对象 / 账户 / 分类 / 工种 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  var TYPE_LABEL = { WORKER: '工人', CREW: '项目负责人', SUPPLIER: '供应商', OWNER: '业主', OTHER: '其他' };

  /* ── 往来对象 ───────────────────────────── */
  GZ.screen('parties', {
    render: function (ctx) {
      var db = GZ.store.get();
      var type = ctx.query.type || 'ALL';
      var q = (ctx.query.q || '').toLowerCase();
      var all = db.parties.filter(function (p) { return !p.deleted_at; });
      var list = all.filter(function (p) {
        if (type !== 'ALL' && p.type !== type) return false;
        if (!q) return true;
        return (p.name + ' ' + (p.phone || '') + ' ' + (p.note || '')).toLowerCase().indexOf(q) >= 0;
      });
      var groups = [
        { key: 'WORKERS', label: '工人 / 项目负责人', types: ['WORKER', 'CREW'] },
        { key: 'SUPPLIER', label: '供应商', types: ['SUPPLIER'] },
        { key: 'OWNER', label: '业主', types: ['OWNER'] }
      ];
      var counts = { ALL: all.length, WORKER: 0, CREW: 0, SUPPLIER: 0, OWNER: 0 };
      all.forEach(function (p) { counts[p.type] = (counts[p.type] || 0) + 1; });
      var empty = all.length === 0;

      var html = U.top({
        title: '往来对象', back: true, badge: { text: all.length + ' 个', cls: 'b-neutral' },
        right: '<a class="btn btn--sm btn--ghost" href="#/party-form/new">' + U.ic('plus','ic--14') + '新增</a>'
      });
      html += '<main class="main main--withdock">';
      html += '<div class="srch only-data"><i class="ic ic--18 ic-search" style="color:var(--muted)"></i>' +
        '<input id="pt-search" type="search" value="' + GZ.esc(ctx.query.q || '') + '" placeholder="搜姓名、单位、电话" aria-label="搜索往来对象"></div>';
      html += '<div class="chips only-data">' + chip('ALL', '全部', counts.ALL, type) +
        chip('WORKER', '工人', counts.WORKER, type) + chip('CREW', '项目负责人', counts.CREW, type) +
        chip('SUPPLIER', '供应商', counts.SUPPLIER, type) + chip('OWNER', '业主', counts.OWNER, type) + '</div>';
      html += '<div class="only-data">' + groups.map(function (g) {
        var arr = list.filter(function (p) { return g.types.indexOf(p.type) >= 0; });
        if (!arr.length) return '';
        return '<div class="grp">' + g.label + '</div><section class="card">' + arr.map(function (p) {
          var pay = GZ.domain.unsettled().filter(function (t) { return t.party_id === p.id && t.type === 'EXPENSE'; })
            .reduce(function (s, t) { return s + t.amount_cents; }, 0);
          var rec = GZ.domain.unsettled().filter(function (t) { return t.party_id === p.id && t.type === 'INCOME'; })
            .reduce(function (s, t) { return s + t.amount_cents; }, 0);
          var amt = pay > 0 ? '欠 ' + GZ.money0(pay) : rec > 0 ? '待收 ' + GZ.money0(rec) : '已清';
          var tone = p.type === 'SUPPLIER' ? ' av--out' : p.type === 'OWNER' ? ' av--in' : '';
          return '<a class="p" href="#/party-form/' + p.id + '"><span class="av' + tone + '">' + GZ.esc(p.name.slice(0, 1)) + '</span>' +
            '<div class="b"><div class="t">' + GZ.esc(p.name) + U.badge(TYPE_LABEL[p.type] || p.type, 'b-neutral') + '</div>' +
            '<div class="s">' + GZ.esc(p.note || '') + (p.phone ? ' · ' + GZ.esc(p.phone) : '') + '</div></div>' +
            '<span class="amt' + (pay > 0 ? '' : ' ok') + '">' + amt + '</span></a>';
        }).join('') + '</section>';
      }).join('') +
        '<p class="t11 muted" style="padding:var(--s4) 0 var(--s2);line-height:1.7">对象的未结金额来自流水，不单独维护。被流水引用过的对象只能停用，不能删除。</p></div>';

      html += '<section class="only-empty"><div class="card" style="margin-top:var(--s4)">' +
        U.empty('e-book', '还没有往来对象', '建好工人、供应商、业主，记账时就能直接选，对账也能按人汇总。',
          U.btn('新建对象', { href: '#/party-form/new', primary: true, icon: 'plus' })) + '</div></section>';
      html += '</main><div class="dock"><div class="actionbar"><a class="btn btn--ghost" href="#/trades">工种库</a>' +
        '<a class="btn btn--primary" href="#/party-form/new">' + U.ic('plus', 'ic--18') + '新增对象</a></div></div>';
      return { html: html, state: empty ? 'empty' : 'default', title: '往来对象' };
    },
    mount: function (ctx) {
      var inp = document.getElementById('pt-search');
      if (!inp) return;
      inp.addEventListener('input', GZ.debounce(function () {
        GZ.go('parties?type=' + (ctx.query.type || 'ALL') + (inp.value ? '&q=' + encodeURIComponent(inp.value) : ''), true);
      }, 250));
    }
  });

  function chip(key, label, n, active) {
    return '<a class="chip' + (active === key ? ' chip--on' : '') + '" href="#/parties?type=' + key + '">' + label +
      '<span class="c">' + n + '</span></a>';
  }

  /* ── 对象编辑 ───────────────────────────── */
  GZ.screen('party-form', {
    render: function (ctx) {
      var id = ctx.seg[1];
      var isNew = !id || id === 'new';
      var p = isNew ? null : GZ.store.party(id);
      if (!isNew && !p) return { html: U.top({ title: '对象不存在', back: true }) + '<main class="main"><div class="card">' + U.empty('e-book', '记录不存在', '', U.btn('返回', { href: '#/parties', primary: true })) + '</div></main>' };
      var type = p ? p.type : 'WORKER';
      var txnCount = p ? GZ.store.get().txns.filter(function (t) { return t.party_id === p.id && !t.deleted_at; }).length : 0;
      var unsettled = p ? GZ.domain.unsettled().filter(function (t) { return t.party_id === p.id; }).reduce(function (s, t) { return s + t.amount_cents; }, 0) : 0;
      var book = p ? GZ.store.defaultBookOf(p.id) : null;
      var books = p ? GZ.store.booksOf(p.id) : [];
      var items = book ? GZ.store.itemsOfBook(book.id).length : 0;

      var html = '<div class="top top--paper"><div class="statusbar" aria-hidden="true"></div>' +
        '<header class="appbar"><button class="back" type="button" data-back aria-label="返回">' + U.ic('back', 'ic--24') + '</button>' +
        '<div class="grow"><h1>' + (isNew ? '新建对象' : '编辑对象') + '</h1><div class="appsub">' +
        TYPE_LABEL[type] + ' · 已关联 ' + txnCount + ' 笔流水</div></div>' +
        '<span class="badge b-neutral b-lg">' + TYPE_LABEL[type] + '</span></header></div>';
      html += '<main class="main main--withdock">';
      html += '<section class="card"><div class="card-bd">' +
        '<div class="field"><label class="field-lb">对象类型 <span class="req">*</span></label><div class="types">' +
        [['WORKER', '工人'], ['CREW', '项目负责人'], ['SUPPLIER', '供应商'], ['OWNER', '业主']].map(function (x) {
          return '<button class="type' + (type === x[0] ? ' type--on' : '') + '" type="button" data-act="set-type" data-arg="' + x[0] + '">' + x[1] + '</button>';
        }).join('') + '</div></div>' +
        '<div class="field"><label class="field-lb" for="f-name">姓名 / 单位 <span class="req">*</span></label>' +
        '<div class="field-in field-in--lg"><input id="f-name" type="text" value="' + GZ.esc(p ? p.name : '') + '"></div></div>' +
        '<div class="field"><label class="field-lb" for="f-tel">电话</label>' +
        '<div class="field-in">' + U.ic('phone', 'ic--18') + '<input id="f-tel" type="tel" value="' + GZ.esc(p ? p.phone : '') + '"></div></div>' +
        /* GZ-RB-014 业主不显示工种/单价；供应商用“报价体系”文案。回滚：恢复无条件渲染 */
        (type === 'OWNER'
          ? '<div class="field" style="margin-bottom:0"><label class="field-lb">业主档案</label>' +
            '<p class="t11 muted" style="margin-top:6px;line-height:1.6">业主不参与工种与单价体系；结算以项目合同与节点款为准。</p></div>'
          : '<div class="field"><label class="field-lb">工种</label>' +
            '<div class="chips" style="padding:0;gap:6px;flex-wrap:wrap;overflow:visible">' +
            GZ.store.get().trades.filter(function (t) { return t.active; }).map(function (t) {
              return '<button class="chip' + (p && p.trade_id === t.id ? ' chip--on' : '') + '" type="button" data-act="set-trade" data-arg="' + t.id + '">' + t.name + '</button>';
            }).join('') + '</div></div>' +
            '<div class="field" style="margin-bottom:0"><label class="field-lb" for="f-book">' + (type === 'SUPPLIER' ? '供应商报价体系' : '专属单价体系') + '</label>' +
            '<div class="field-in"><select id="f-book">' +
            '<option value="__new"' + (!book ? ' selected' : '') + '>新建「' + GZ.esc(p ? p.name : '本对象') + '」' + (type === 'SUPPLIER' ? '报价体系' : '专属单价体系') + '</option>' +
            books.map(function (b) {
              return '<option value="' + b.id + '"' + (book && book.id === b.id ? ' selected' : '') + '>' +
                GZ.esc(b.name) + (b.is_default ? '（默认）' : '') + ' · ' + GZ.store.itemsOfBook(b.id).length + ' 项</option>';
            }).join('') + '</select></div>' +
            '<p class="t11 muted" style="margin-top:6px;line-height:1.6">' + (type === 'SUPPLIER' ? '供应商可绑定报价体系，结算单按报价带价。' : '每个工人/项目负责人可绑定不同单价体系；结算建单时按这个对象的体系自动带价。') + '</p></div>') +
        '</div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><a class="linkrow" href="#/pricebook/' + (book ? book.id : '') + '">' +
        '<span class="icbox">' + U.ic('e-book', 'ic--18') + '</span><div class="grow"><div class="t">单价体系</div>' +
        '<div class="s">' + (book ? GZ.esc(book.name) + ' · ' + items + ' 项 · 结算单自动带价' : '还没有单价体系，点这里去建') + '</div></div>' +
        '<span class="u-chip">管理</span>' + U.ic('chr-s', 'ic--16') + '</a></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="form-grid">' +
        '<div class="c"><div class="k">未结金额</div><div class="v" style="color:' + (unsettled ? 'var(--accent)' : 'var(--ok-700)') + '">' + GZ.yuan(unsettled) + '</div></div>' +
        '<div class="c"><div class="k">历史流水</div><div class="v">' + txnCount + ' 笔</div></div></div>' +
        '<div class="card-ft"><a class="card-link" href="#/ledger">查看该对象的流水' + U.ic('chr-s', 'ic--14') + '</a></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-bd"><div class="field" style="margin-bottom:0">' +
        '<label class="field-lb" for="f-note">备注</label><div class="field-in"><input id="f-note" type="text" value="' +
        GZ.esc(p ? p.note : '') + '" placeholder="结算习惯、常做的工序、微信名"></div></div></div></section>';
      html += '<p class="danger-note">删除会保留历史流水里的名字。若该对象已被流水或结算单引用，只能「停用」，不能再出现在记账选择器里。</p>';
      html += '</main><div class="dock"><div class="actionbar">' +
        (isNew ? '<a class="btn btn--ghost del" href="#/parties" style="flex:0 0 96px">取消</a>'
          : '<button class="btn btn--ghost del" type="button" data-act="del-party" data-arg="' + p.id + '" style="flex:0 0 96px">删除</button>') +
        '<button class="btn btn--primary" type="button" data-act="save-party" data-arg="' + (p ? p.id : 'new') + '">' +
        U.ic('check', 'ic--18') + '保存</button></div></div>';
      return { html: html, title: isNew ? '新建对象' : '编辑对象' };
    }
  });

  var editingType = null, editingTrade = null;
  GZ.action('set-type', function (el) {
    editingType = el.getAttribute('data-arg');
    GZ.$$('.type').forEach(function (x) { x.classList.toggle('type--on', x === el); });
    var badge = document.querySelector('.appbar .badge');
    if (badge) badge.textContent = TYPE_LABEL[editingType];
  });
  GZ.action('set-trade', function (el) {
    editingTrade = el.getAttribute('data-arg');
    GZ.$$('.chips .chip[data-act="set-trade"]').forEach(function (x) { x.classList.toggle('chip--on', x === el); });
  });
  GZ.action('save-party', function (el) {
    var id = el.getAttribute('data-arg');
    var name = document.getElementById('f-name').value.trim();
    if (!name) { U.toast('请填写姓名或单位', 'err'); return; }
    var db = GZ.store.get();
    var type = document.querySelector('.type.type--on') ? document.querySelector('.type.type--on').getAttribute('data-arg') : 'WORKER';
    var tradeEl = document.querySelector('.chips .chip[data-act="set-trade"].chip--on');
    var data = {
      name: name, phone: document.getElementById('f-tel').value.trim(),
      note: document.getElementById('f-note').value.trim(), type: type,
      trade_id: tradeEl ? tradeEl.getAttribute('data-arg') : null, active: 1
    };
    var partyId = id;
    if (id === 'new') {
      var p = Object.assign({ id: GZ.uid('p') }, data);
      db.parties.push(p);
      partyId = p.id;
      U.toast('对象已创建');
    } else {
      Object.assign(GZ.store.party(id), data);
      U.toast('对象已保存');
    }
    /* 单价体系联动：绑定本对象的体系，或新建一套并设为默认
       GZ-RB-020 同一对象有且只有一套默认体系（is_default=1），结算建单按它自动带价 */
    var sel = document.getElementById('f-book');
    var bookId = sel ? sel.value : '__new';
    var mine = db.priceBooks.filter(function (b) { return b.party_id === partyId && !b.deleted_at; });
    var existing = bookId && bookId !== '__new'
      ? db.priceBooks.filter(function (b) { return b.id === bookId && b.party_id === partyId; })[0]
      : null;
    if (existing) {
      if (data.trade_id) existing.trade_id = data.trade_id;
      existing.name = existing.name || (data.name + ' 标准价');
      mine.forEach(function (b) { b.is_default = (b.id === existing.id) ? 1 : 0; });
    } else {
      var today = GZ.store.today();
      db.priceBooks.push({
        id: GZ.uid('pb'), party_id: partyId, trade_id: data.trade_id || null,
        name: data.name + ' 标准价', is_default: 1, note: '对象专属单价体系',
        created_at: today, updated_at: today, updated_on: today, deleted_at: null
      });
      mine.forEach(function (b) { b.is_default = 0; });
    }
    GZ.store.save();
    GZ.go('parties');
  });
  GZ.action('del-party', function (el) {
    var p = GZ.store.party(el.getAttribute('data-arg'));
    var used = GZ.store.get().txns.filter(function (t) { return t.party_id === p.id && !t.deleted_at; }).length;
    U.confirm({
      title: used ? '该对象已被引用' : '删除这个对象？',
      desc: used ? '已被 ' + used + ' 笔流水引用，只能停用，不能再出现在记账选择器里。' : '删除后不再出现在记账与对账里。',
      ok: used ? '停用' : '删除', danger: !used
    }).then(function (ok) {
      if (!ok) return;
      if (used) p.active = 0; else p.deleted_at = new Date().toISOString();
      GZ.store.save();
      GZ.go('parties');
    });
  });

  /* ── 结算账户 ───────────────────────────── */
  GZ.screen('accounts', {
    render: function () {
      var rows = GZ.domain.accountRows();
      var open = rows.filter(function (a) { return !a.closed_at; });
      var closedCount = rows.length - open.length;
      var total = GZ.domain.available();
      var last = GZ.domain.lastMonthEnd(GZ.monthOf(GZ.store.today()));
      var html = U.top({
        title: '结算账户', back: true, badge: { text: rows.length + ' 个', cls: 'b-neutral' },
        right: '<a class="btn btn--sm btn--ghost" href="#/account-form/new">' + U.ic('plus','ic--14') + '新增</a>'
      });
      html += '<main class="main main--withdock">';
      html += '<section class="card"><div class="total"><div class="k">' + U.ic('eye', 'ic--14') + '总可用余额</div>' +
        '<div class="v">' + GZ.yuan(total) + '</div>' +
        '<div class="n">在用 ' + open.length + '（共 ' + rows.length + '）· 已注销 ' + closedCount + ' · 合计不含已注销 · 上月末 ' + GZ.money(last) + '</div></div></section>';
      html += '<section class="card" style="margin-top:var(--s3)">' + rows.map(function (a) {
        var kindText = a.kind === 'BANK' ? '银行卡' : a.kind === 'WECHAT' ? '微信' : a.kind === 'CASH' ? '现金' : a.kind === 'ALIPAY' ? '支付宝' : '其他';
        return '<a class="acc' + (a.closed_at ? ' closed' : '') + '" href="#/account-form/' + a.id + '">' +
          '<span class="icb">' + GZ.esc(a.name.slice(0, 1)) + '</span>' +
          '<div class="b"><div class="t">' + GZ.esc(a.name) + U.badge(a.closed_at ? '已注销' : kindText, 'b-neutral') + '</div>' +
          '<div class="s">' + (a.closed_at ? a.closed_at.slice(0, 10) + ' 注销 · 历史仍可查' : '开户期初 ' + GZ.yuan(a.opening_cents) + ' · ' + a.opening_on) + '</div></div>' +
          '<span class="amt">' + GZ.yuan(a.balance) + '</span></a>';
      }).join('') + '</section>';
      html += '<a class="card" href="#/account-form/new" style="margin-top:var(--s3);display:flex;align-items:center;gap:var(--s2);padding:14px var(--s4)">' +
        U.ic('plus', 'ic--18') + '<span class="t14 b6">新增结算账户</span>' + U.ic('chr-s', 'ic--16') + '</a>';
      html += '<div class="rule">' + U.ic('bell', 'ic--16') + '<span>注销账户前余额必须为 0。不为 0 时提供「转出到其他账户」，转完才能注销；注销后不再计入总余额。</span></div>';
      html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0 var(--s2);line-height:1.7">账户余额 = 期初 + 收入 − 支出 ± 调账，由流水实时算出。</p>';
      html += '</main><div class="dock"><div class="actionbar"><a class="btn btn--ghost" href="#/categories">分类库</a>' +
        '<a class="btn btn--primary" href="#/account-form/new">' + U.ic('plus', 'ic--18') + '新增账户</a></div></div>';
      return { html: html, title: '结算账户' };
    }
  });

  GZ.screen('account-form', {
    render: function (ctx) {
      var id = ctx.seg[1];
      var isNew = !id || id === 'new';
      var a = isNew ? null : GZ.store.acc(id);
      if (!isNew && !a) return { html: U.top({ title: '账户不存在', back: true }) + '<main class="main"><div class="card">' + U.empty('e-clear', '记录不存在', '', U.btn('返回', { href: '#/accounts', primary: true })) + '</div></main>' };
      var kind = a ? a.kind : 'BANK';
      var balance = a ? GZ.domain.accountBalance(a.id) : 0;
      var income = 0, expense = 0, tin = 0, tout = 0;
      if (a) GZ.store.live().forEach(function (t) {
        if (t.type === 'INCOME' && t.account_id === a.id && t.counted_in_balance) income += t.amount_cents;
        if (t.type === 'EXPENSE' && t.account_id === a.id && t.counted_in_balance) expense += t.amount_cents;
        if (t.type === 'TRANSFER' && t.to_account_id === a.id) tin += t.amount_cents;
        if (t.type === 'TRANSFER' && t.account_id === a.id) tout += t.amount_cents;
      });

      var html = '<div class="top top--paper"><div class="statusbar" aria-hidden="true"></div>' +
        '<header class="appbar"><button class="back" type="button" data-back aria-label="返回">' + U.ic('back', 'ic--24') + '</button>' +
        '<div class="grow"><h1>' + (isNew ? '新增账户' : '编辑账户') + '</h1><div class="appsub">余额由流水实时算出</div></div>' +
        '<span class="badge ' + (a && a.closed_at ? 'b-neutral' : 'b-ok') + ' b-lg">' + (a && a.closed_at ? '已注销' : '正常') + '</span></header></div>';
      html += '<main class="main main--withdock">';
      html += '<section class="card"><div class="card-bd">' +
        '<div class="field"><label class="field-lb" for="f-name">账户名称 <span class="req">*</span></label>' +
        '<div class="field-in field-in--lg"><input id="f-name" type="text" value="' + GZ.esc(a ? a.name : '') + '"></div></div>' +
        '<div class="field"><label class="field-lb">账户类型 <span class="req">*</span></label><div class="kinds">' +
        [['CASH', '现金'], ['BANK', '银行卡'], ['WECHAT', '微信'], ['ALIPAY', '支付宝'], ['OTHER', '其他']].map(function (k) {
          return '<button class="kind' + (kind === k[0] ? ' kind--on' : '') + '" type="button" data-act="set-kind" data-arg="' + k[0] + '">' + k[1] + '</button>';
        }).join('') + '</div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb" for="f-open">期初余额</label>' +
        '<div class="field-in field-in--lg bal"><span class="pre">¥</span><input id="f-open" type="text" inputmode="decimal" value="' +
        GZ.esc(a ? GZ.centsToInput(a.opening_cents) : '0') + '"></div>' +
        '<p class="t11 muted" style="margin-top:6px;line-height:1.6">开始记账时这个账户里已有的钱。改期初会直接影响总余额，历史流水不变。</p></div></div></section>';
      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-bd"><div class="field" style="margin-bottom:0">' +
        '<label class="field-lb" for="f-on">期初日期</label><div class="field-in"><input id="f-on" type="text" value="' +
        (a ? a.opening_on : GZ.store.today()) + '">' + U.ic('e-clock', 'ic--18') + '</div></div></div></section>';
      html += '<section class="card" style="margin-top:var(--s3)"><div class="status"><div class="b"><div class="t">当前余额</div>' +
        '<div class="s">期初 ' + GZ.money(a ? a.opening_cents : 0) + ' + 收 ' + GZ.money(income) + ' − 支 ' + GZ.money(expense) +
        (tin ? ' + 调入 ' + GZ.money(tin) : '') + (tout ? ' − 调出 ' + GZ.money(tout) : '') + '</div></div>' +
        '<span class="num" style="font-size:var(--t-17);font-weight:800">' + GZ.yuan(balance) + '</span></div>' +
        '<div class="status" style="border-top:1px solid var(--line-soft)"><div class="b"><div class="t">注销这个账户</div>' +
        '<div class="s">余额为 0 才能注销；注销后不计入总余额，历史流水仍显示账户名</div></div>' +
        (a && !a.closed_at ? '<button class="btn btn--sm btn--ghost del" type="button" data-act="close-account" data-arg="' + a.id + '" style="flex-shrink:0">注销</button>' :
          a && a.closed_at ? '<button class="btn btn--sm btn--ghost" type="button" data-act="reopen-account" data-arg="' + a.id + '" style="flex-shrink:0">恢复使用</button>' : '') +
        '</div></section>';
      html += '<p class="tips">账户类型只影响图标与文案，不参与任何计算。同一类可以建多个（比如两张建设银行卡）。</p>';
      html += '</main><div class="dock"><div class="actionbar"><a class="btn btn--ghost" href="#/accounts">取消</a>' +
        '<button class="btn btn--primary" type="button" data-act="save-account" data-arg="' + (a ? a.id : 'new') + '">' +
        U.ic('check', 'ic--18') + '保存账户</button></div></div>';
      return { html: html, title: '编辑账户' };
    }
  });

  GZ.action('set-kind', function (el) { GZ.$$('.kind').forEach(function (x) { x.classList.toggle('kind--on', x === el); }); });
  GZ.action('save-account', function (el) {
    var id = el.getAttribute('data-arg');
    var name = document.getElementById('f-name').value.trim();
    if (!name) { U.toast('请填写账户名称', 'err'); return; }
    var kindEl = document.querySelector('.kind.kind--on');
    var data = {
      name: name, kind: kindEl ? kindEl.getAttribute('data-arg') : 'BANK',
      opening_cents: GZ.parseYuan(document.getElementById('f-open').value),
      opening_on: document.getElementById('f-on').value || GZ.store.today()
    };
    var db = GZ.store.get();
    if (id === 'new') {
      db.accounts.push(Object.assign({ id: GZ.uid('a'), sort: db.accounts.length + 1, closed_at: null, deleted_at: null }, data));
      U.toast('账户已创建');
    } else {
      Object.assign(GZ.store.acc(id), data);
      U.toast('账户已保存');
    }
    GZ.store.save();
    GZ.go('accounts');
  });
  GZ.action('close-account', function (el) {
    var a = GZ.store.acc(el.getAttribute('data-arg'));
    var bal = GZ.domain.accountBalance(a.id);
    if (bal !== 0) {
      U.confirm({
        title: '余额不为 0，无法注销',
        desc: '当前余额 ¥' + GZ.money(bal) + '，请先转出余额到其他账户。',
        ok: '去转出', cancel: '取消'
      }).then(function (ok) { if (ok) GZ.go('entry?type=transfer'); });
      return;
    }
    a.closed_at = new Date().toISOString();
    GZ.store.save(); U.toast('账户已注销'); GZ.reload();
  });
  GZ.action('reopen-account', function (el) {
    var a = GZ.store.acc(el.getAttribute('data-arg'));
    a.closed_at = null;
    GZ.store.save(); U.toast('账户已恢复使用'); GZ.reload();
  });

  /* ── 收支分类 ───────────────────────────── */
  GZ.screen('categories', {
    render: function (ctx) {
      var db = GZ.store.get();
      var dir = (ctx.query.state || ctx.query.dir || 'out').toLowerCase();
      if (['out', 'in', 'transfer'].indexOf(dir) < 0) dir = 'out';
      var map = { out: 'OUT', in: 'IN', transfer: 'TRANSFER' };
      var list = db.categories.filter(function (c) { return c.direction === map[dir] && !c.deleted_at; })
        .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
      var stats = GZ.domain.categoryStats(map[dir], GZ.monthOf(GZ.store.today()));
      var counts = { out: 0, in: 0, transfer: 0 };
      db.categories.forEach(function (c) {
        if (c.direction === 'OUT') counts.out++;
        if (c.direction === 'IN') counts.in++;
        if (c.direction === 'TRANSFER') counts.transfer++;
      });
      var html = U.top({ title: '收支分类', back: true, badge: { text: db.categories.length + ' 项', cls: 'b-neutral' } });
      html += '<main class="main main--withdock">';
      html += '<div class="seg seg-3">' +
        '<a class="seg-i' + (dir === 'out' ? ' seg-i--on' : '') + '" href="#/categories?state=out">支出 <span class="c">' + counts.out + '</span></a>' +
        '<a class="seg-i' + (dir === 'in' ? ' seg-i--on' : '') + '" href="#/categories?state=in">收入 <span class="c">' + counts.in + '</span></a>' +
        '<a class="seg-i' + (dir === 'transfer' ? ' seg-i--on' : '') + '" href="#/categories?state=transfer">调账 <span class="c">' + counts.transfer + '</span></a></div>';
      html += '<section class="card" style="margin-top:var(--s3)">' + list.map(function (c) {
        var s = stats[c.id] || { count: 0, sum: 0 };
        return '<div class="cat-row' + (c.active ? '' : ' off') + '">' +
          '<span class="grab">' + U.ic('more', 'ic--16') + '</span>' +
          '<span class="icb">' + GZ.esc(c.name.slice(0, 1)) + '</span>' +
          '<div class="b"><div class="t">' + GZ.esc(c.name) + (c.builtin ? U.badge('内置', 'b-neutral') : '') +
          (!c.active ? U.badge('已停用', 'b-neutral') : '') + '</div>' +
          '<div class="s">本月 ' + s.count + ' 笔' + (s.sum ? ' · ¥' + GZ.money(s.sum) : '') + '</div></div>' +
          '<button type="button" class="switch ' + (c.active ? 'switch--on' : '') + '" role="switch" aria-checked="' + !!c.active +
          '" data-act="toggle-cat" data-arg="' + c.id + '" aria-label="启用' + GZ.esc(c.name) + '"></button></div>';
      }).join('') + '</section>';
      html += '<p class="note">调账分类不计入收支，只影响账户余额。内置分类不能删除，可以停用和排序；自定义分类被流水引用后也只能停用。</p>';
      html += '</main><div class="dock"><div class="actionbar"><button class="btn btn--primary" type="button" data-act="add-category" data-arg="' + dir + '">' +
        U.ic('plus', 'ic--18') + '新增分类</button></div></div>';
      return { html: html, state: dir, title: '收支分类' };
    }
  });

  GZ.action('toggle-cat', function (el) {
    var c = GZ.store.cat(el.getAttribute('data-arg'));
    c.active = c.active ? 0 : 1;
    GZ.store.save();
    el.classList.toggle('switch--on', !!c.active);
    el.setAttribute('aria-checked', !!c.active);
    U.toast((c.active ? '已启用「' : '已停用「') + c.name + '」');
    GZ.reload();
  });
  /* GZ-RB-028：支出分类新增时可选成本类型（人工/材料/机械/分包/其他），
     毛利按成本类型拆分依赖这个字段；收入与调账分类不参与成本，不选。 */
  GZ.action('add-category', function (el) {
    var dir = el.getAttribute('data-arg');
    var direction = dir === 'in' ? 'IN' : dir === 'transfer' ? 'TRANSFER' : 'OUT';
    var isOut = direction === 'OUT';
    var types = GZ.domain.COST_TYPES;
    U.sheet({
      title: '新增分类',
      body: '<div class="field"><label class="field-lb" for="ct-name">分类名称</label>' +
        '<div class="field-in"><input class="inp" id="ct-name" placeholder="例如：防水材料" autocomplete="off"></div></div>' +
        (isOut
          ? '<div class="field" style="margin-bottom:0"><label class="field-lb">成本类型</label>' +
            '<div class="mini-seg" id="ct-types">' + types.map(function (t) {
              return '<a href="javascript:void 0" data-act="pick-cost-type" data-val="' + t + '"' +
                (t === 'MATERIAL' ? ' class="on"' : '') + '>' + GZ.domain.costTypeLabel(t) + '</a>';
            }).join('') + '</div>' +
            '<p class="t11 muted" style="margin-top:6px">用于毛利按成本类型拆分与预警。</p></div>'
          : ''),
      actions: [
        { key: 'cancel', label: '取消', cls: 'btn--ghost' },
        {
          key: 'save', label: '创建', cls: 'ok', run: function () {
            var nameEl = document.getElementById('ct-name');
            var name = nameEl ? String(nameEl.value).trim() : '';
            if (!name) { U.toast('请填写分类名称', 'err'); return; }
            var db = GZ.store.get();
            if (db.categories.some(function (c) { return c.name === name && c.direction === direction; })) {
              U.toast('已有同名分类', 'err'); return;
            }
            var costType = null;
            if (isOut) {
              var on = document.querySelector('#ct-types a.on');
              costType = on ? on.getAttribute('data-val') : 'OTHER';
            }
            db.categories.push({
              id: GZ.uid('c'), direction: direction, name: name, icon_key: 'tag',
              sort: db.categories.length + 1, builtin: 0, active: 1, cost_type: costType
            });
            GZ.store.save(); U.toast('分类已创建'); GZ.reload();
          }
        }
      ]
    });
  });

  /* 弹层内的成本类型单选：只切选中态，保存时统一读取 */
  GZ.action('pick-cost-type', function (el) {
    var wrap = el.parentNode;
    if (!wrap) return;
    Array.prototype.forEach.call(wrap.children, function (a) { a.classList.remove('on'); });
    el.classList.add('on');
  });

  /* ── 工种库 ─────────────────────────────── */
  GZ.screen('trades', {
    render: function () {
      var db = GZ.store.get();
      var list = db.trades.filter(function (t) { return !t.deleted_at; }).sort(function (a, b) { return a.sort - b.sort; });
      var html = U.top({
        title: '工种库', back: true, badge: { text: list.length + ' 个', cls: 'b-neutral' },
        right: '<button class="btn btn--sm btn--ghost" type="button" data-act="add-trade">' + U.ic('plus','ic--14') + '新增</button>'
      });
      html += '<main class="main main--withdock"><section class="card">' + list.map(function (t) {
        /* GZ-RB-013 停用对象不再计入工种使用数；回滚：去掉 active 判定 */
        var n = db.parties.filter(function (p) { return p.trade_id === t.id && !p.deleted_at && p.active !== 0; }).length;
        return '<div class="tr' + (t.active ? '' : ' off') + '"><span class="grab">' + U.ic('more', 'ic--16') + '</span>' +
          '<div class="b"><div class="t">' + GZ.esc(t.name) + (!t.active ? U.badge('已停用', 'b-neutral') : '') + '</div>' +
          '<div class="s">' + (t.active ? n + ' 个对象在用' : '历史流水仍显示') + '</div></div>' +
          '<button type="button" class="switch ' + (t.active ? 'switch--on' : '') + '" role="switch" aria-checked="' + !!t.active +
          '" data-act="toggle-trade" data-arg="' + t.id + '" aria-label="启用' + GZ.esc(t.name) + '"></button></div>';
      }).join('') + '</section>';
      html += '<a class="card" href="javascript:void 0" data-act="add-trade" style="margin-top:var(--s3);display:flex;align-items:center;gap:var(--s2);padding:14px var(--s4)">' +
        U.ic('plus', 'ic--18') + '<span class="t14 b6">新增工种</span>' + U.ic('chr-s', 'ic--16') + '</a>';
      html += '<p class="note">长按拖动可调整顺序，顺序会同步到记账和对象里的工种选择。停用只是不再出现在选择器，历史记录不受影响。</p>';
      html += '</main>';
      return { html: html, title: '工种库' };
    }
  });
  GZ.action('toggle-trade', function (el) {
    var t = GZ.store.trade(el.getAttribute('data-arg'));
    t.active = t.active ? 0 : 1;
    GZ.store.save();
    U.toast((t.active ? '已启用「' : '已停用「') + t.name + '」');
    GZ.reload();
  });
  GZ.action('add-trade', function () {
    U.prompt({ title: '新增工种', desc: '填写工种名称', placeholder: '例如：防水' }).then(function (v) {
      if (v == null) return;
      var name = String(v).trim();
      if (!name) { U.toast('请填写工种名称', 'err'); return; }
      var db = GZ.store.get();
      if (db.trades.some(function (t) { return t.name === name && !t.deleted_at; })) {
        U.toast('已有同名工种', 'err'); return;
      }
      db.trades.push({ id: GZ.uid('tr'), name: name, sort: db.trades.length + 1, active: 1 });
      GZ.store.save(); U.toast('工种已创建'); GZ.reload();
    });
  });

  /* ══ GZ-RB-028b 工序类别库与标准成本项 ══════════════════════════
     预算明细按工序分类；每个工序下维护标准成本项，录预算时可一键套用。
     回滚：删除本段与 master.js 的档案入口、margin.js 的分组改造。 */
  GZ.screen('processes', {
    render: function () {
      var list = GZ.domain.processList(true);
      var html = U.top({ title: '工序与成本项', back: true, badge: { text: list.length + ' 类', cls: 'b-neutral' } });
      html += '<main class="main main--withdock">';
      html += '<p class="note" style="margin:0 0 var(--s3)">预算明细按这里的工序归类；每个工序下的标准成本项可一键套用到项目预算，套用后可再改数量与单价。</p>';
      html += '<section class="card">' + list.map(function (p) {
        var n = GZ.domain.costTemplateCount(p.id);
        var used = (GZ.store.get().budgets || []).filter(function (b) { return b && b.process_id === p.id; }).length;
        return '<div class="prow" style="min-height:48px">' +
          '<div class="grow" style="cursor:pointer" data-act="open-process" data-arg="' + p.id + '">' +
          '<div class="pr-t">' + GZ.esc(p.name) +
          (!p.active ? U.badge('已停用', 'b-neutral') : '') + '</div>' +
          '<div class="pr-s">' + n + ' 项标准成本' +
          (used ? ' · ' + used + ' 条预算在用' : '') +
          (p.note ? ' · ' + GZ.esc(p.note) : '') + ' ›</div></div>' +
          '<button class="btn btn--sm btn--ghost" type="button" data-act="edit-process" data-arg="' + p.id + '">改</button>' +
          '<button type="button" class="switch ' + (p.active ? 'switch--on' : '') + '" role="switch" aria-checked="' + !!p.active +
          '" data-act="toggle-process" data-arg="' + p.id + '" aria-label="启用' + GZ.esc(p.name) + '"></button></div>';
      }).join('') + '</section>';
      html += '<p class="note">点工序名称可维护它的标准成本项；「改」可改工序名称与备注。停用只是不再出现在预算分组，已录入的预算不受影响。</p>';
      html += '</main><div class="dock"><div class="actionbar"><button class="btn btn--primary" type="button" data-act="add-process">' +
        U.ic('plus', 'ic--18') + '新增工序类别</button></div></div>';
      return { html: html, title: '工序与成本项' };
    }
  });

  GZ.screen('process-items', {
    render: function (ctx) {
      var pid = ctx.seg[1];
      var pr = (GZ.store.get().processes || []).filter(function (x) { return x && x.id === pid; })[0];
      if (!pr) {
        return {
          html: U.top({ title: '工序', back: true }) +
            '<main class="main"><div class="empty"><div class="empty-t">工序不存在</div>' +
            '<div class="empty-s">可能已在档案里删除</div></div></main>',
          title: '工序'
        };
      }
      var list = GZ.domain.costTemplatesOf(pid, true);
      var html = U.top({
        title: pr.name, back: true,
        badge: { text: list.length + ' 项', cls: 'b-neutral' },
        right: '<button class="btn btn--sm btn--ghost" type="button" data-act="edit-process" data-arg="' + pr.id + '">' +
          U.ic('edit', 'ic--14') + '改名</button>'
      });
      html += '<main class="main main--withdock">';
      html += '<section class="card">' + (list.length ? list.map(function (t) {
        return '<div class="cat-row' + (t.active ? '' : ' off') + '">' +
          '<div class="b" style="min-width:0"><div class="t">' + GZ.esc(t.name) +
          '<span class="badge b-neutral" style="margin-left:6px">' + GZ.domain.costTypeLabel(t.cost_type) + '</span>' +
          (!t.active ? U.badge('已停用', 'b-neutral') : '') + '</div>' +
          '<div class="s">' + (t.qty_milli / 1000) + ' ' + GZ.esc(t.unit) +
          ' × ¥' + GZ.money0(t.unit_cost_cents) +
          ' = ¥' + GZ.money0(GZ.domain.lineAmount(t.qty_milli, t.unit_cost_cents)) + '</div></div>' +
          '<button class="btn btn--sm btn--ghost" type="button" data-act="edit-cost-tpl" data-arg="' + t.id + '">改</button>' +
          '<button type="button" class="switch ' + (t.active ? 'switch--on' : '') + '" role="switch" aria-checked="' + !!t.active +
          '" data-act="toggle-cost-tpl" data-arg="' + t.id + '" aria-label="启用' + GZ.esc(t.name) + '"></button></div>';
      }).join('') : '<p class="t12 muted" style="padding:12px 0">这个工序还没有标准成本项</p>') + '</section>';
      html += '<p class="note">标准成本项是模板：套用到项目预算后，数量与单价按项目实际情况再改。</p>';
      html += '</main><div class="dock"><div class="actionbar"><button class="btn btn--primary" type="button" data-act="add-cost-tpl" data-arg="' + pr.id + '">' +
        U.ic('plus', 'ic--18') + '新增标准成本项</button></div></div>';
      return { html: html, title: pr.name };
    }
  });

  GZ.action('open-process', function (el) { GZ.go('process-items/' + el.getAttribute('data-arg')); });

  GZ.action('toggle-process', function (el) {
    var id = el.getAttribute('data-arg');
    var p = (GZ.store.get().processes || []).filter(function (x) { return x && x.id === id; })[0];
    if (!p) return;
    p.active = p.active ? 0 : 1;
    GZ.store.save();
    U.toast((p.active ? '已启用「' : '已停用「') + p.name + '」');
    GZ.reload();
  });

  /* 改工序名称与备注（GZ-RB-028c）。改名后所有项目的预算分组名同步变化，金额不动。 */
  GZ.action('edit-process', function (el) {
    var id = el.getAttribute('data-arg');
    var db = GZ.store.get();
    var p = (db.processes || []).filter(function (x) { return x && x.id === id; })[0];
    if (!p) { U.toast('这道工序不存在了', 'err'); return; }
    var used = (db.budgets || []).filter(function (b) { return b && b.process_id === id; }).length;
    var tplN = (db.costTemplates || []).filter(function (t) { return t && t.process_id === id; }).length;
    U.sheet({
      title: '修改工序类别',
      desc: used
        ? '已有 ' + used + ' 条预算挂在这道工序下，改名后它们的分组名会同步变化，金额不受影响。'
        : '改名后所有项目的预算分组会同步变化。',
      body: '<div class="field"><label class="field-lb" for="pr2-name">工序名称</label>' +
        '<div class="field-in"><input class="inp" id="pr2-name" value="' + GZ.esc(p.name) + '" autocomplete="off"></div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb" for="pr2-note">备注（可选）</label>' +
        '<div class="field-in"><input class="inp" id="pr2-note" value="' + GZ.esc(p.note || '') + '" autocomplete="off"></div></div>',
      actions: [
        {
          key: 'del', label: '删除', cls: 'btn--ghost', run: function () {
            if (used) {
              U.toast('有 ' + used + ' 条预算在用，不能删除；请改成停用', 'err');
              return 'keepOpen';
            }
            U.confirm({
              title: '删除这道工序？',
              desc: '会一并删除它的 ' + tplN + ' 项标准成本。已录入的预算不受影响。',
              ok: '删除', danger: true
            }).then(function (ok2) {
              if (!ok2) return;
              var d = GZ.store.get();
              d.processes = (d.processes || []).filter(function (x) { return x.id !== id; });
              d.costTemplates = (d.costTemplates || []).filter(function (t) { return t.process_id !== id; });
              GZ.store.save(); U.toast('已删除工序'); GZ.reload();
            });
            return 'keepOpen';   /* 确认框已接管弹层 */
          }
        },
        {
          key: 'save', label: '保存', cls: 'ok', run: function () {
            var nameEl = document.getElementById('pr2-name');
            var name = nameEl ? String(nameEl.value).trim() : '';
            if (!name) { U.toast('请填写工序名称', 'err'); return; }
            var d = GZ.store.get();
            var dup = (d.processes || []).some(function (x) {
              return x && x.id !== id && !x.deleted_at && x.name === name;
            });
            if (dup) { U.toast('已有同名工序', 'err'); return; }
            var cur = (d.processes || []).filter(function (x) { return x.id === id; })[0];
            if (!cur) return;
            cur.name = name;
            cur.short = name.slice(0, 4);
            cur.note = (document.getElementById('pr2-note') || {}).value || '';
            GZ.store.save(); U.toast('已保存'); GZ.reload();
          }
        }
      ]
    });
  });

  GZ.action('add-process', function () {
    U.sheet({
      title: '新增工序类别',
      body: '<div class="field"><label class="field-lb" for="pr-name">工序名称</label>' +
        '<div class="field-in"><input class="inp" id="pr-name" placeholder="例如：防水施工" autocomplete="off"></div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb" for="pr-note">备注（可选）</label>' +
        '<div class="field-in"><input class="inp" id="pr-note" placeholder="例如：含闭水试验" autocomplete="off"></div></div>',
      actions: [
        { key: 'cancel', label: '取消', cls: 'btn--ghost' },
        {
          key: 'save', label: '创建', cls: 'ok', run: function () {
            var nameEl = document.getElementById('pr-name');
            var name = nameEl ? String(nameEl.value).trim() : '';
            if (!name) { U.toast('请填写工序名称', 'err'); return; }
            var db = GZ.store.get();
            db.processes = db.processes || [];
            if (db.processes.some(function (p) { return p && p.name === name && !p.deleted_at; })) {
              U.toast('已有同名工序', 'err'); return;
            }
            db.processes.push({
              id: 'pr' + Date.now().toString(36), name: name, short: name.slice(0, 4),
              sort: db.processes.length + 1, active: 1, builtin: 0,
              note: (document.getElementById('pr-note') || {}).value || ''
            });
            GZ.store.save(); U.toast('工序已创建'); GZ.reload();
          }
        }
      ]
    });
  });

  GZ.action('toggle-cost-tpl', function (el) {
    var id = el.getAttribute('data-arg');
    var t = (GZ.store.get().costTemplates || []).filter(function (x) { return x && x.id === id; })[0];
    if (!t) return;
    t.active = t.active ? 0 : 1;
    GZ.store.save();
    U.toast((t.active ? '已启用「' : '已停用「') + t.name + '」');
    GZ.reload();
  });

  function costTplForm(t) {
    var typeOpts = GZ.domain.COST_TYPES.map(function (k) {
      return '<option value="' + k + '"' + ((t ? t.cost_type : 'LABOR') === k ? ' selected' : '') + '>' +
        GZ.domain.costTypeLabel(k) + '</option>';
    }).join('');
    return '<div class="field"><label class="field-lb" for="ct2-name">成本项名称</label>' +
      '<div class="field-in"><input class="inp" id="ct2-name" placeholder="如：防水材料" value="' +
      GZ.esc(t ? t.name : '') + '"></div></div>' +
      '<div class="two"><div class="field"><label class="field-lb">成本类型</label>' +
      '<div class="field-in"><select class="inp" id="ct2-type">' + typeOpts + '</select></div></div>' +
      '<div class="field"><label class="field-lb">单位</label>' +
      '<div class="field-in"><input class="inp" id="ct2-unit" placeholder="项 / ㎡ / 批" value="' +
      GZ.esc(t ? t.unit : '项') + '"></div></div></div>' +
      '<div class="two"><div class="field"><label class="field-lb">标准数量</label>' +
      '<div class="field-in"><input class="inp num" id="ct2-qty" inputmode="decimal" value="' +
      (t ? String(t.qty_milli / 1000) : '1') + '"></div></div>' +
      '<div class="field" style="margin-bottom:0"><label class="field-lb">标准单价（元）</label>' +
      '<div class="field-in"><input class="inp num" id="ct2-price" inputmode="decimal" placeholder="0.00" value="' +
      (t ? GZ.centsToInput(t.unit_cost_cents) : '') + '"></div></div></div>' +
      '<p class="t11 muted" style="margin-top:8px">套用到预算时按「数量 × 单价」自动算金额。</p>';
  }

  function readCostTplForm() {
    var name = ((document.getElementById('ct2-name') || {}).value || '').trim();
    var type = (document.getElementById('ct2-type') || {}).value || 'LABOR';
    var unit = ((document.getElementById('ct2-unit') || {}).value || '').trim() || '项';
    var qtyRaw = (document.getElementById('ct2-qty') || {}).value || '1';
    var qtyMilli = Math.round(parseFloat(String(qtyRaw).replace(/[^\d.]/g, '') || '0') * 1000);
    var priceCents = GZ.parseYuan((document.getElementById('ct2-price') || {}).value || '0');
    if (!name) return { ok: false, msg: '请填写成本项名称' };
    if (!(qtyMilli > 0)) return { ok: false, msg: '数量要大于 0' };
    if (!(priceCents > 0)) return { ok: false, msg: '单价要大于 0' };
    return { ok: true, patch: { name: name, cost_type: type, unit: unit, qty_milli: qtyMilli, unit_cost_cents: priceCents } };
  }

  GZ.action('add-cost-tpl', function (el) {
    var pid = el.getAttribute('data-arg');
    U.sheet({
      title: '新增标准成本项',
      body: costTplForm(null),
      actions: [
        { key: 'cancel', label: '取消', cls: 'btn--ghost' },
        {
          key: 'save', label: '保存', cls: 'ok', run: function () {
            var r = readCostTplForm();
            if (!r.ok) { U.toast(r.msg, 'err'); return; }
            var db = GZ.store.get();
            db.costTemplates = db.costTemplates || [];
            var same = db.costTemplates.filter(function (t) { return t && t.process_id === pid; });
            db.costTemplates.push(Object.assign({
              id: 'ct' + Date.now().toString(36), process_id: pid, note: '',
              sort: same.length + 1, active: 1
            }, r.patch));
            GZ.store.save(); U.toast('已添加标准成本项'); GZ.reload();
          }
        }
      ]
    });
  });

  GZ.action('edit-cost-tpl', function (el) {
    var id = el.getAttribute('data-arg');
    var t = (GZ.store.get().costTemplates || []).filter(function (x) { return x && x.id === id; })[0];
    if (!t) { U.toast('这条标准项不存在了', 'err'); return; }
    U.sheet({
      title: '修改标准成本项',
      body: costTplForm(t),
      actions: [
        {
          key: 'del', label: '删除', cls: 'btn--ghost', run: function () {
            U.confirm({ title: '删除这个标准成本项？', desc: '只删档案里的模板，已套用到项目的预算不受影响。', ok: '删除', danger: true })
              .then(function (ok) {
                if (!ok) return;
                var db = GZ.store.get();
                db.costTemplates = (db.costTemplates || []).filter(function (x) { return x.id !== id; });
                GZ.store.save(); U.toast('已删除'); GZ.reload();
              });
            return 'keepOpen';   /* 确认框已接管弹层 */
          }
        },
        {
          key: 'save', label: '保存', cls: 'ok', run: function () {
            var r = readCostTplForm();
            if (!r.ok) { U.toast(r.msg, 'err'); return; }
            Object.assign(t, r.patch);
            GZ.store.save(); U.toast('已保存'); GZ.reload();
          }
        }
      ]
    });
  });
})(window);
