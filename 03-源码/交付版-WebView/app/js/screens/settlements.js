/* 结算单列表：从对账页顶部直达，按项目 / 工人 / 供应商 / 状态筛选
   数据来自 domain.settlementList（一次扫流水与明细的索引版），点一行直接进单据详情，
   不再走「项目 → 施工结算单 → 逐张点开」的深层路径。 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  var PAGE = 30, STEP = 30;
  var sig = '', limit = PAGE;
  var collapsed = {};   /* 月份折叠状态，本次会话内记住 */

  function monthOf(iso) { return String(iso || '').slice(0, 7); }
  function monthLabel(key) {
    if (!/^\d{4}-\d{2}$/.test(key)) return '未填日期';
    return key.slice(0, 4) + ' 年 ' + String(parseInt(key.slice(5), 10)) + ' 月';
  }
  function serialOf(st) {
    return st.serial_no || ('JS-' + String(st.issued_on || '').replace(/-/g, '') + '-' +
      String(st.id || '').slice(-4).toUpperCase());
  }

  var TYPE_LABEL = { ALL: '全部对象', WORKER: '工人', CREW: '项目负责人', SUPPLIER: '供应商' };
  var STATUS_LABEL = { ALL: '全部', unpaid: '待付', paid: '已付清', draft: '草稿' };

  function buildQuery(over) {
    var c = GZ.parse().query || {};
    var o = { type: c.type || 'ALL', project: c.project || '', status: c.status || 'ALL' };
    Object.keys(over || {}).forEach(function (k) { o[k] = over[k]; });
    var parts = [];
    if (o.type && o.type !== 'ALL') parts.push('type=' + o.type);
    if (o.project) parts.push('project=' + encodeURIComponent(o.project));
    if (o.status && o.status !== 'ALL') parts.push('status=' + o.status);
    return 'settlements' + (parts.length ? '?' + parts.join('&') : '');
  }

  GZ.screen('settlements', {
    render: function (ctx) {
      var q = ctx.query || {};
      var type = TYPE_LABEL[q.type] ? q.type : 'ALL';
      var pid = q.project || '';
      var status = STATUS_LABEL[q.status] ? q.status : 'ALL';
      var rows = GZ.domain.settlementList().filter(function (v) {
        if (v.status === 'VOID') return false;
        if (pid && v.project_id !== pid) return false;
        if (type !== 'ALL') {
          var party = GZ.store.party(v.party_id);
          if (!party || party.type !== type) return false;
        }
        /* 「待付」= 已确认未付清；草稿还没确认，单列一个筛选，避免把草稿算进应付 */
        if (status === 'unpaid' && !(v.unpaid > 0 && v.status !== 'DRAFT')) return false;
        if (status === 'paid' && v.unpaid > 0) return false;
        if (status === 'draft' && v.status !== 'DRAFT') return false;
        return true;
      });
      rows.sort(function (a, b) {
        if (a.issued_on !== b.issued_on) return a.issued_on < b.issued_on ? 1 : -1;
        var sa = String(a.serial_no || a.id), sb = String(b.serial_no || b.id);
        return sa < sb ? 1 : -1;
      });

      var sk = type + '|' + pid + '|' + status + '|' + rows.length;
      if (sk !== sig) { sig = sk; limit = PAGE; }
      var shown = rows.slice(0, Math.min(limit, rows.length));

      var unpaidSum = rows.reduce(function (s, v) { return s + (v.status === 'DRAFT' ? 0 : v.unpaid); }, 0);
      var draftRows = rows.filter(function (v) { return v.status === 'DRAFT'; });
      var draftSum = draftRows.reduce(function (s, v) { return s + v.unpaid; }, 0);
      var totalSum = rows.reduce(function (s, v) { return s + v.total_cents; }, 0);
      var proj = pid ? GZ.store.proj(pid) : null;
      var title = proj ? ((proj.short || proj.name) + ' 结算单') : '结算单';

      var html = U.top({
        title: title, back: true,
        right: '<a class="btn btn--sm btn--ghost" href="#/settlement-form/new' + (pid ? '?project=' + encodeURIComponent(pid) : '') + '">' +
          U.ic('plus', 'ic--14') + '新建</a>'
      }).replace('</h1>', '</h1><span class="badge b-neutral b-lg">' + rows.length + ' 张</span>');

      html += '<main class="main">';
      html += '<section class="card" style="margin-top:var(--s2);padding:var(--s3) var(--s4)">' +
        '<div class="row" style="gap:var(--s2)">' +
        '<button class="field-in" type="button" data-act="stl-list-type" style="flex:0 0 128px;min-height:44px;border:1px solid var(--line);background:var(--surface)">' +
        '<span class="t14 b6" style="flex:1;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
        (type === 'ALL' ? '全部对象' : TYPE_LABEL[type]) + '</span>' + U.ic('chd', 'ic--16') + '</button>' +
        '<button class="field-in" type="button" data-act="stl-list-project" style="flex:1;min-width:0;min-height:44px;border:1px solid var(--line);background:var(--surface)">' +
        '<span class="t14 b6" style="flex:1;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
        GZ.esc(proj ? (proj.short || proj.name) : '全部项目') + '</span>' + U.ic('chd', 'ic--16') + '</button></div>' +
        '<div class="chips" style="padding:10px 0 0">' +
        ['ALL', 'unpaid', 'paid', 'draft'].map(function (k) {
          return '<a class="chip' + (status === k ? ' chip--on' : '') + '" href="#/' + buildQuery({ status: k }) + '">' +
            STATUS_LABEL[k] + '</a>';
        }).join('') + '</div>' +
        '<div class="t11 muted" style="margin-top:10px;line-height:1.6">合计 ¥' + GZ.money(totalSum) +
        ' · 待付 <b class="minus">¥' + GZ.money(unpaidSum) + '</b>' +
        (draftRows.length ? ' · 草稿 ' + draftRows.length + ' 张 ¥' + GZ.money(draftSum) + '（未确认不计入待付）' : '') +
        (proj ? ' · ' + GZ.esc(proj.short || proj.name) : '') + '</div></section>';

      if (!rows.length) {
        html += '<section class="card" style="margin-top:var(--s3)">' +
          U.empty('template', '没有符合条件的结算单',
            status !== 'ALL' || type !== 'ALL' || pid ? '换个筛选条件看看，或直接新建一张' : '给工人 / 供应商建一张结算单，到点付款会自动进待办',
            U.btn('新建结算单', { href: '#/settlement-form/new' + (pid ? '?project=' + encodeURIComponent(pid) : ''), primary: true, icon: 'plus' })) +
          '</section>';
      } else {
        /* 按开单月份分组折叠：单量上百后先按月收，找单更快 */
        var groups = [], byMonth = {};
        shown.forEach(function (v) {
          var k = monthOf(v.issued_on);
          if (!byMonth[k]) { byMonth[k] = { key: k, rows: [], unpaid: 0 }; groups.push(byMonth[k]); }
          byMonth[k].rows.push(v);
          byMonth[k].unpaid += v.status === 'DRAFT' ? 0 : v.unpaid;
        });
        html += '<section class="card" style="margin-top:var(--s3)" id="stl-groups">' +
          '<div class="card-hd"><h2>' + U.ic('template', 'ic--18') + '结算单</h2>' +
          '<span class="r">按开单月份分组</span></div>' +
          groups.map(function (g) {
            var open = !collapsed[g.key];
            return '<details class="stl-month" data-m="' + GZ.esc(g.key) + '"' + (open ? ' open' : '') + '>' +
              '<summary class="stl-month-hd"><b>' + monthLabel(g.key) + '</b>' +
              '<span class="c">' + g.rows.length + ' 张</span>' +
              '<span class="u num' + (g.unpaid ? ' minus' : ' muted') + '">' +
              (g.unpaid ? '待付 ¥' + GZ.money(g.unpaid) : '无待付') + '</span>' +
              U.ic('chd', 'ic--16') + '</summary><div class="stl-month-bd">' +
              g.rows.map(function (v, i) {
                var party = GZ.store.party(v.party_id);
                var p = GZ.store.proj(v.project_id);
                var paid = v.status2 === 'PAID' || v.unpaid <= 0;
                var draft = v.status === 'DRAFT';
                var badge = paid ? U.badge('已付清', 'b-ok') : draft ? U.badge('草稿', 'b-neutral') : U.badge('待付 ¥' + GZ.money0(v.unpaid), 'b-warn');
                return '<a class="accrow" href="#/settlement/' + GZ.esc(v.id) + '" data-arg="' + GZ.esc(v.id) + '">' +
                  '<span class="idx">' + (i + 1) + '</span>' +
                  '<div class="grow"><div class="t">' + GZ.esc(party ? party.name : '项目负责人') + '</div>' +
                  '<div class="s">' + GZ.esc(p ? (p.short || p.name) : '') + ' · ' + GZ.md(v.issued_on) +
                  ' · ' + v.lineCount + ' 项' + (v.note ? ' · ' + GZ.esc(String(v.note).slice(0, 12)) : '') + '</div></div>' +
                  '<div class="v"><div class="a num">¥' + GZ.money(v.total_cents) + '</div>' + badge + '</div></a>';
              }).join('') + '</div></details>';
          }).join('') +
          (rows.length > limit
            ? '<button class="more" type="button" data-act="stl-list-more" style="width:100%;border:0;background:none">再看 ' +
              Math.min(STEP, rows.length - limit) + ' 张（共 ' + rows.length + ' 张）</button>'
            : '') +
          '<div class="card-ft"><a class="card-link" href="#/settlement-io">批量导入 / 导出结算单' + U.ic('chr-s', 'ic--14') + '</a></div>' +
          '</section>';
      }

      html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0 var(--s2);line-height:1.8">点一行进单据；长按或右滑一行可直接付款 / 确认</p>';
      html += '</main>';
      return { html: html, title: title };
    },
    /* 长按 / 右滑一行：直接付款或确认，少进一次详情；月份头的折叠状态也在这里记住 */
    mount: function () {
      var box = document.getElementById('stl-groups');
      if (!box) return;
      var timer = null, start = null, fired = false, moved = false;

      function clearPress() { if (timer) { clearTimeout(timer); timer = null; } }
      function openFor(row) {
        if (!row) return;
        fired = true;
        try { GZ.haptic(16); } catch (e) {}
        showRowActions(row.getAttribute('data-arg'));
      }

      box.addEventListener('pointerdown', function (e) {
        var row = e.target.closest ? e.target.closest('.accrow[data-arg]') : null;
        if (!row) return;
        start = { x: e.clientX, y: e.clientY };
        moved = false; fired = false;
        clearPress();
        timer = setTimeout(function () { if (!moved) openFor(row); }, 460);
      }, { passive: true });

      box.addEventListener('pointermove', function (e) {
        if (!start) return;
        if (Math.abs(e.clientX - start.x) > 10 || Math.abs(e.clientY - start.y) > 10) {
          moved = true;
          clearPress();
        }
      }, { passive: true });

      box.addEventListener('pointerup', function (e) {
        clearPress();
        if (!start) return;
        var dx = e.clientX - start.x, dy = e.clientY - start.y;
        start = null;
        if (!fired && dx > 56 && Math.abs(dy) < 40) openFor(e.target.closest ? e.target.closest('.accrow[data-arg]') : null);
      });
      box.addEventListener('pointercancel', function () { clearPress(); start = null; });
      /* 长按/滑动已经弹层，就别让这次 click 再跳详情 */
      box.addEventListener('click', function (e) {
        if (!fired) return;
        fired = false;
        e.preventDefault();
        e.stopPropagation();
      }, true);

      GZ.$$('.stl-month', box).forEach(function (d) {
        d.addEventListener('toggle', function () {
          collapsed[d.getAttribute('data-m')] = !d.open;
        });
      });
    }
  });

  GZ.action('stl-list-type', function () {
    U.sheet({
      title: '按对象筛选',
      desc: '只看某一类结算对象',
      body: '<div class="sheet-pick">' + ['ALL', 'WORKER', 'CREW', 'SUPPLIER'].map(function (k) {
        return '<button type="button" data-sheet-act="type:' + k + '">' + TYPE_LABEL[k] + '</button>';
      }).join('') + '</div>',
      actions: [],
      onAction: function (key) {
        if (key.indexOf('type:') !== 0) return;
        GZ.go(buildQuery({ type: key.slice(5) }), true);
      }
    });
  });

  GZ.action('stl-list-project', function () {
    var db = GZ.store.get();
    var body = '<div class="sheet-pick"><button type="button" data-sheet-act="all">全部项目</button>' +
      db.projects.filter(function (p) { return !p.deleted_at; }).map(function (p) {
        return '<button type="button" data-sheet-act="' + p.id + '">' + GZ.esc(p.name) + '</button>';
      }).join('') + '</div>';
    U.sheet({
      title: '按项目筛选',
      desc: '只看这个项目的结算单',
      body: body,
      actions: [],
      onAction: function (key) {
        GZ.go(buildQuery({ project: key === 'all' ? '' : key }), true);
      }
    });
  });

  GZ.action('stl-list-more', function () {
    limit += STEP;
    GZ._keepScrollNext = true;
    GZ.reload();
  });

  /* 一行的快捷动作：继续付款 / 确认结算单 / 查看明细 */
  function showRowActions(id) {
    var st = GZ.store.stl(id);
    if (!st) return;
    var v = GZ.domain.settlementView(st);
    var party = GZ.store.party(v.party_id);
    var p = GZ.store.proj(v.project_id);
    var draft = st.status === 'DRAFT';
    var payable = v.unpaid > 0 && !draft;
    var opts = [];
    if (payable) opts.push('<button type="button" data-sheet-act="pay">继续付款 · 待付 ¥' + GZ.money(v.unpaid) + '</button>');
    if (draft) opts.push('<button type="button" data-sheet-act="confirm">确认结算单</button>');
    opts.push('<button type="button" data-sheet-act="open">查看明细</button>');
    U.sheet({
      title: party ? party.name : '结算单',
      desc: (p ? (p.short || p.name) : '') + ' · ' + GZ.md(v.issued_on) + ' · ' +
        (payable ? '待付 ¥' + GZ.money(v.unpaid) : draft ? '草稿未确认' : '已付清'),
      body: '<div class="sheet-pick">' + opts.join('') + '</div>',
      actions: [],
      onAction: function (key) {
        if (key === 'pay') goPay(st, v, party, p);
        else if (key === 'confirm') confirmSettlement(st);
        else GZ.go('settlement/' + st.id);
      }
    });
  }

  /* 与结算单详情页「继续付款」同参数：预填对象 / 项目 / 账户 / 金额 / 单号 */
  function goPay(st, v, party, p) {
    GZ.go('entry?type=expense&cat=' + encodeURIComponent('工人工费') +
      '&party=' + encodeURIComponent(party ? party.name : '') +
      '&proj=' + encodeURIComponent(p ? p.name.split(' ').slice(0, 2).join(' ') : '') +
      '&acct=' + encodeURIComponent('建设银行卡') +
      '&amt=' + (v.unpaid / 100) +
      '&bill=' + encodeURIComponent(serialOf(st)) + '&settlement=' + st.id);
  }

  function confirmSettlement(st) {
    var n = GZ.store.get().settlementLines.filter(function (l) { return l.settlement_id === st.id; }).length;
    if (!n) { U.toast('这张单还没有明细，先补明细再确认', 'err'); return; }
    U.confirm({
      title: '确认结算单？',
      desc: '确认后进入待付款，可继续付款；如需修改可撤销确认。',
      ok: '确认'
    }).then(function (ok) {
      if (!ok) return;
      st.status = 'CONFIRMED';
      GZ.store.save();
      U.toast('结算单已确认');
      GZ.reload();
    });
  }
})(window);
