/* 单价体系 / 单价条目 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  var UNITS = ['㎡', 'm', '个', '项', '步', '根', '工天', '套'];
  var ZONES = ['主卫', '屋顶', '客餐厅', '厨房'];

  GZ.screen('pricebook', {
    render: function (ctx) {
      var book = GZ.store.book(ctx.seg[1] || 'pb1');
      if (!book) return { html: U.top({ title: '单价体系', back: true }) + '<main class="main"><div class="card">' + U.empty('e-book', '还没有单价体系', '', U.btn('返回', { href: '#/profile', primary: true })) + '</div></main>' };
      var party = GZ.store.party(book.party_id);
      var items = GZ.store.get().priceItems.filter(function (i) { return i.book_id === book.id && !i.deleted_at; });
      var empty = items.length === 0;
      var zone = ctx.query.zone || 'ALL';
      var shown = items.filter(function (i) { return zone === 'ALL' || i.zone_hint === zone; });
      var zones = {};
      shown.sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); }).forEach(function (i) {
        (zones[i.zone_hint || '未分区'] = zones[i.zone_hint || '未分区'] || []).push(i);
      });
      var other = GZ.store.get().priceBooks.filter(function (b) { return b.party_id === book.party_id && b.id !== book.id; })[0];

      var html = U.top({
        title: '单价体系', back: true, badge: { text: items.length + ' 项', cls: 'b-neutral' },
        right: '<a class="btn btn--sm btn--ghost" href="#/pricebook-item/new?book=' + book.id + '">' + U.ic('plus','ic--14') + '新增</a>'
      });
      html += '<main class="main main--withdock">';
      html += '<section class="card"><div class="pb-head"><div class="pb-name">' + GZ.esc(party ? party.name : '工人') +
        U.badge(party && party.trade_id === 'tr2' ? '泥工' : '班组', 'b-neutral') + '</div>' +
        '<div class="pb-sub">' + GZ.esc(book.note || '') + '</div>' +
        '<div class="pb-meta"><span class="pb-tag">默认价：' + GZ.esc(book.name) + '</span>' +
        (other ? '<span class="pb-tag">另一个体系：' + GZ.esc(other.name.replace(/^泥工\s*/, '')) + '</span>' : '') +
        '</div></div></section>';

      html += '<div class="chips only-data" style="margin-top:var(--s3)">' +
        '<a class="chip' + (zone === 'ALL' ? ' chip--on' : '') + '" href="#/pricebook/' + book.id + '">全部 <span class="c">' + items.length + '</span></a>' +
        ZONES.map(function (z) {
          var n = items.filter(function (i) { return i.zone_hint === z; }).length;
          return '<a class="chip' + (zone === z ? ' chip--on' : '') + '" href="#/pricebook/' + book.id + '?zone=' + encodeURIComponent(z) + '">' + z + (n ? ' <span class="c">' + n + '</span>' : '') + '</a>';
        }).join('') + '</div>';

      Object.keys(zones).forEach(function (z) {
        html += '<section class="card only-data" style="margin-top:var(--s3)"><div class="zone"><b>' + GZ.esc(z) + '</b><span>常用区域</span><span class="n">' + zones[z].length + ' 项</span></div>' +
          zones[z].map(function (i) {
            return '<a class="item" href="#/pricebook-item/' + i.id + '"><span class="it-n">' + GZ.esc(i.name) +
              '<span class="it-u">按' + GZ.esc(i.unit) + '</span></span><span class="it-p">' + GZ.money0(i.unit_price_cents) +
              '<small>元/' + GZ.esc(i.unit) + '</small></span><span class="it-go">' + U.ic('chr-s', 'ic--16') + '</span></a>';
          }).join('') + '</section>';
      });

      html += '<button class="addrow only-data" type="button" data-act="new-item" data-arg="' + book.id + '">' + U.ic('plus', 'ic--16') + '新增单价条目</button>';
      html += '<p class="tips only-data">单价是「参考价」：填进结算单时会存一份快照，之后改这里不会改动已建的单据。<br>长按条目可拖动排序；被结算单引用过的条目只能停用，不能删除。</p>';

      html += '<section class="only-empty"><div class="card" style="margin-top:var(--s4)">' +
        U.empty('e-book', '还没有这个师傅的单价', '建好单价后，结算单里填数量就能自动算钱。也可以从常用模板一次导入。',
          U.btn('新增第一条', { href: '#/pricebook-item/new?book=' + book.id, primary: true, icon: 'plus' }) +
          U.btn('从模板导入', { act: 'import-template', arg: book.id, ghost: true })) + '</div></section>';
      html += '</main>';
      html += '<div class="dock"><div class="actionbar"><button class="btn btn--ghost" type="button" data-act="import-template" data-arg="' + book.id + '">从模板导入</button>' +
        '<a class="btn btn--primary" href="#/pricebook-item/new?book=' + book.id + '">' + U.ic('plus', 'ic--18') + '新增条目</a></div></div>';
      return { html: html, state: empty ? 'empty' : 'default', title: '单价体系' };
    }
  });

  GZ.action('import-template', function (el) {
    var book = GZ.store.book(el.getAttribute('data-arg'));
    if (!book) return;
    var tpl = [
      ['主卫', '60*120 地砖铺贴', '㎡', 65], ['主卫', '60*120 墙砖铺贴', '㎡', 65],
      ['主卫', '碰角', 'm', 25], ['主卫', '墙面归方找平', '㎡', 15], ['主卫', '防水二次找平', '项', 100],
      ['屋顶', '地砖拼花', '㎡', 50], ['屋顶', '地面找平', '㎡', 20], ['屋顶', '楼梯踏步', '步', 100],
      ['客餐厅', '地面 70*150 地砖铺贴', '㎡', 65], ['客餐厅', '地暖保护垫层', '㎡', 12], ['客餐厅', '地脚线', 'm', 20]
    ];
    var db = GZ.store.get();
    var n = 0;
    tpl.forEach(function (t) {
      var exists = db.priceItems.filter(function (i) { return i.book_id === book.id && i.name === t[1]; })[0];
      if (exists) return;
      db.priceItems.push({
        id: GZ.uid('pi'), book_id: book.id, zone_hint: t[0], name: t[1], unit: t[2],
        unit_price_cents: Math.round(t[3] * 100), note: '', sort: db.priceItems.length + 1, active: 1
      });
      n++;
    });
    GZ.store.save();
    U.toast(n ? '已导入 ' + n + ' 条常用单价' : '常用单价都已存在');
    GZ.reload();
  });

  /* GZ-RB-015 修复“新增单价条目”无响应；回滚：删除本动作 */
  GZ.action('new-item', function (el) {
    var bid = el.getAttribute('data-arg') || 'pb1';
    GZ.go('pricebook-item/new?book=' + bid);
  });
  GZ.screen('pricebook-item', {
    render: function (ctx) {
      var id = ctx.seg[1];
      var isNew = !id || id === 'new';
      var item = isNew ? null : GZ.store.item(id);
      if (!isNew && !item) return { html: U.top({ title: '条目不存在', back: true }) + '<main class="main"><div class="card">' + U.empty('e-book', '记录不存在', '', U.btn('返回', { href: '#/pricebook/pb1', primary: true })) + '</div></main>' };
      var bookId = item ? item.book_id : (ctx.query.book || 'pb1');
      var book = GZ.store.book(bookId);
      var party = book ? GZ.store.party(book.party_id) : null;
      var zone = item ? item.zone_hint : '主卫';
      var unit = item ? item.unit : '㎡';

      var html = '<div class="top top--paper"><div class="statusbar" aria-hidden="true"></div>' +
        '<header class="appbar"><button class="back" type="button" data-back aria-label="返回">' + U.ic('back', 'ic--24') + '</button>' +
        '<div class="grow"><h1>单价条目</h1><div class="appsub">' + GZ.esc(party ? party.name : '') + ' · ' +
        GZ.esc(book ? book.name : '') + '</div></div>' +
        '<span class="badge b-neutral b-lg">' + (isNew ? '新增' : '编辑') + '</span></header></div>';
      html += '<main class="main main--withdock">';
      html += '<section class="card"><div class="card-bd">' +
        '<div class="field"><label class="field-lb" for="f-name">施工项目名称 <span class="req">*</span></label>' +
        '<div class="field-in field-in--lg"><input id="f-name" type="text" value="' + GZ.esc(item ? item.name : '') + '" placeholder="例如：60*120 地砖铺贴"></div></div>' +
        '<div class="field"><label class="field-lb" for="f-zone">常用区域</label>' +
        '<div class="field-in"><input id="f-zone" type="text" value="' + GZ.esc(zone) + '" placeholder="可空；填单时会默认带出"></div>' +
        '<div class="chips" style="padding:8px 0 0;gap:6px">' + ZONES.map(function (z) {
          return '<button class="chip' + (zone === z ? ' chip--on' : '') + '" type="button" data-act="set-zone" data-arg="' + z + '">' + z + '</button>';
        }).join('') + '</div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb">计量单位 <span class="req">*</span></label>' +
        '<div class="unit-grid">' + UNITS.map(function (u) {
          return '<button class="unit' + (unit === u ? ' unit--on' : '') + '" type="button" data-act="set-unit" data-arg="' + u + '">' + u + '</button>';
        }).join('') + '</div></div></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-bd"><div class="field" style="margin-bottom:0">' +
        '<label class="field-lb" for="f-price">单价 <span class="req">*</span></label>' +
        '<div class="field-in field-in--lg price-in"><span class="pre">¥</span>' +
        '<input id="f-price" type="text" inputmode="decimal" value="' + (item ? GZ.money(item.unit_price_cents) : '') + '">' +
        '<span class="suf" id="f-unit-suf">元 / ' + GZ.esc(unit) + '</span></div></div></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-bd">' +
        '<div class="field"><label class="field-lb" for="f-note">备注</label>' +
        '<div class="field-in"><input id="f-note" type="text" value="' + GZ.esc(item ? item.note : '') + '" placeholder="含找平？不含阴阳角？"></div></div>' +
        '<div class="row" style="justify-content:space-between;align-items:flex-start;padding-top:2px"><div>' +
        '<div class="t14 b6">启用</div><div class="t11 muted" style="margin-top:2px">停用后不出现在结算单的选择里，历史单据不受影响</div></div>' +
        '<button type="button" class="switch ' + (!item || item.active ? 'switch--on' : '') + '" id="f-active" role="switch" aria-checked="' +
        (!item || item.active ? 'true' : 'false') + '" aria-label="启用该条目"></button></div></div></section>';

      html += '<p class="note">单价是参考价。填进结算单时会存一份快照，之后改这里不会改动已建的单据；被引用过的条目只能停用，不能删除。</p>';
      html += '</main><div class="dock"><div class="actionbar">' +
        (isNew ? '<a class="btn btn--ghost del" href="#/pricebook/' + bookId + '" style="flex:0 0 96px">取消</a>'
          : '<button class="btn btn--ghost del" type="button" data-act="del-item" data-arg="' + item.id + '" style="flex:0 0 96px">删除</button>') +
        '<button class="btn btn--primary" type="button" data-act="save-item" data-arg="' + (item ? item.id : 'new') + '@@' + bookId + '">' +
        U.ic('check', 'ic--18') + '保存条目</button></div></div>';
      return { html: html, title: '单价条目' };
    },
    mount: function () {
      var sw = document.getElementById('f-active');
      if (sw) sw.addEventListener('click', function () {
        sw.classList.toggle('switch--on');
        sw.setAttribute('aria-checked', sw.classList.contains('switch--on') ? 'true' : 'false');
      });
    }
  });

  GZ.action('set-zone', function (el) {
    document.getElementById('f-zone').value = el.getAttribute('data-arg');
    GZ.$$('.chips .chip[data-act="set-zone"]').forEach(function (c) { c.classList.toggle('chip--on', c === el); });
  });
  GZ.action('set-unit', function (el) {
    GZ.$$('.unit').forEach(function (x) { x.classList.toggle('unit--on', x === el); });
    document.getElementById('f-unit-suf').textContent = '元 / ' + el.getAttribute('data-arg');
  });
  GZ.action('save-item', function (el) {
    var a = el.getAttribute('data-arg').split('@@');
    var id = a[0], bookId = a[1];
    var name = document.getElementById('f-name').value.trim();
    var price = GZ.parseYuan(document.getElementById('f-price').value);
    var unitEl = document.querySelector('.unit.unit--on');
    var unit = unitEl ? unitEl.getAttribute('data-arg') : '㎡';
    var active = document.getElementById('f-active').classList.contains('switch--on');
    if (!name) { U.toast('请填写施工项目名称', 'err'); return; }
    if (!price) { U.toast('请填写单价', 'err'); return; }
    var db = GZ.store.get();
    if (id === 'new') {
      db.priceItems.push({
        id: GZ.uid('pi'), book_id: bookId, zone_hint: document.getElementById('f-zone').value.trim(),
        name: name, unit: unit, unit_price_cents: price, note: document.getElementById('f-note').value.trim(),
        sort: db.priceItems.length + 1, active: active ? 1 : 0
      });
    } else {
      var it = GZ.store.item(id);
      Object.assign(it, {
        zone_hint: document.getElementById('f-zone').value.trim(), name: name, unit: unit,
        unit_price_cents: price, note: document.getElementById('f-note').value.trim(), active: active ? 1 : 0
      });
    }
    GZ.store.save();
    U.toast('单价条目已保存');
    GZ.go('pricebook/' + bookId);
  });
  GZ.action('del-item', function (el) {
    var it = GZ.store.item(el.getAttribute('data-arg'));
    var used = GZ.store.get().settlementLines.filter(function (l) { return l.price_item_id === it.id; }).length;
    if (used) { U.toast('该条目已被结算单引用，只能停用', 'err'); return; }
    U.confirm({ title: '删除这个单价条目？', desc: '删除后不再出现在结算单的带价列表里。', ok: '删除', danger: true }).then(function (ok) {
      if (!ok) return;
      it.deleted_at = new Date().toISOString();
      GZ.store.save();
      GZ.go('pricebook/' + it.book_id);
    });
  });
})(window);
