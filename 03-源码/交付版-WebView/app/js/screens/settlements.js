/* 结算单列表：从对账页顶部直达，按项目 / 工人 / 供应商 / 状态筛选
   数据来自 domain.settlementList（一次扫流水与明细的索引版），点一行直接进单据详情，
   不再走「项目 → 施工结算单 → 逐张点开」的深层路径。 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  var PAGE = 30, STEP = 30;
  var sig = '', limit = PAGE;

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
        html += '<section class="card" style="margin-top:var(--s3)">' +
          '<div class="card-hd"><h2>' + U.ic('template', 'ic--18') + '结算单</h2>' +
          '<span class="r">按开单日期倒序</span></div>' +
          shown.map(function (v, i) {
            var party = GZ.store.party(v.party_id);
            var p = GZ.store.proj(v.project_id);
            var paid = v.status2 === 'PAID' || v.unpaid <= 0;
            var draft = v.status === 'DRAFT';
            var badge = paid ? U.badge('已付清', 'b-ok') : draft ? U.badge('草稿', 'b-neutral') : U.badge('待付 ¥' + GZ.money0(v.unpaid), 'b-warn');
            return '<a class="accrow" href="#/settlement/' + GZ.esc(v.id) + '">' +
              '<span class="idx">' + (i + 1) + '</span>' +
              '<div class="grow"><div class="t">' + GZ.esc(party ? party.name : '项目负责人') + '</div>' +
              '<div class="s">' + GZ.esc(p ? (p.short || p.name) : '') + ' · ' + GZ.md(v.issued_on) +
              ' · ' + v.lineCount + ' 项' + (v.note ? ' · ' + GZ.esc(String(v.note).slice(0, 12)) : '') + '</div></div>' +
              '<div class="v"><div class="a num">¥' + GZ.money(v.total_cents) + '</div>' + badge + '</div></a>';
          }).join('') +
          (rows.length > limit
            ? '<button class="more" type="button" data-act="stl-list-more" style="width:100%;border:0;background:none">再看 ' +
              Math.min(STEP, rows.length - limit) + ' 张（共 ' + rows.length + ' 张）</button>'
            : '') +
          '<div class="card-ft"><a class="card-link" href="#/settlement-io">批量导入 / 导出结算单' + U.ic('chr-s', 'ic--14') + '</a></div>' +
          '</section>';
      }

      html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0 var(--s2);line-height:1.8">点任意一行直接进单据，付款仍在单据里继续</p>';
      html += '</main>';
      return { html: html, title: title };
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
})(window);
