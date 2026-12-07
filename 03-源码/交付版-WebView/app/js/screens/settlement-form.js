/* 结算单建单 / 明细录入（GZ-RB-012b）
   支持手动明细行：名称 / 数量 / 单价，自动小计；新建为草稿，编辑保留原状态。 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  function rowHTML(l) {
    l = l || {};
    var qty = l.qty_milli ? String(l.qty_milli / 1000) : '';
    var price = l.unit_price_cents ? String(l.unit_price_cents / 100) : '';
    return '<div class="sf-row" style="display:grid;grid-template-columns:1fr 64px 84px 32px;gap:6px;margin-top:8px;align-items:center">' +
      '<input class="inp sf-name" type="text" placeholder="项目名称" value="' + GZ.esc(l.name || '') + '">' +
      '<input class="inp sf-qty" type="text" inputmode="decimal" placeholder="数量" value="' + GZ.esc(qty) + '">' +
      '<input class="inp sf-price" type="text" inputmode="decimal" placeholder="单价" value="' + GZ.esc(price) + '">' +
      '<button class="btn btn--sm btn--ghost" type="button" data-act="sf-del-row" aria-label="删除本行">×</button></div>';
  }

  GZ.screen('settlement-form', {
    render: function (ctx) {
      var id = ctx.seg[1], isNew = !id || id === 'new';
      var st = isNew ? null : GZ.store.stl(id);
      if (!isNew && !st) return { html: U.top({ title: '结算单不存在', back: true }) + '<main class="main"><div class="card">' + U.empty('snaps', '记录不存在', '', U.btn('返回', { href: '#/projects', primary: true })) + '</div></main>' };
      var db = GZ.store.get();
      var projectId = (st && st.project_id) || ctx.query.project || '';
      var lines = st ? db.settlementLines.filter(function (l) { return l.settlement_id === st.id; }).sort(function (a, b) { return a.seq - b.seq; }) : [];
      var projects = db.projects.filter(function (p) { return !p.deleted_at; });
      var parties = db.parties.filter(function (p) { return !p.deleted_at && p.active !== 0 && p.type !== 'OWNER'; });

      var html = U.top({ title: isNew ? '新建结算单' : '编辑结算单', back: true });
      html += '<main class="main main--withdock" style="padding-bottom:calc(150px + var(--safe-bottom))">';
      html += '<section class="card"><div class="card-bd">' +
        '<div class="field"><label class="field-lb">所属项目 <span class="req">*</span></label><div class="field-in">' +
        '<select id="sf-project"' + (isNew ? '' : ' disabled') + '>' +
        '<option value="">请选择项目</option>' +
        projects.map(function (p) { return '<option value="' + p.id + '"' + (p.id === projectId ? ' selected' : '') + '>' + GZ.esc(p.name) + '</option>'; }).join('') +
        '</select></div></div>' +
        '<div class="field"><label class="field-lb">结算对象 <span class="req">*</span></label><div class="field-in">' +
        '<select id="sf-party"><option value="">请选择班组 / 供应商 / 工人</option>' +
        parties.map(function (p) { return '<option value="' + p.id + '"' + (st && st.party_id === p.id ? ' selected' : '') + '>' + GZ.esc(p.name) + '</option>'; }).join('') +
        '</select></div></div>' +
        '<div class="two"><div class="field"><label class="field-lb">建单日期</label><div class="field-in">' +
        '<input id="sf-date" type="date" value="' + (st ? st.issued_on : GZ.store.today()) + '"></div></div>' +
        '<div class="field"><label class="field-lb">备注</label><div class="field-in">' +
        '<input id="sf-note" type="text" value="' + GZ.esc(st ? (st.note || '') : '') + '" placeholder="例如：4 月至 5 月现场"></div></div></div>' +
        '</div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>结算明细</h2><span class="r">数量 × 单价</span></div>' +
        '<div class="card-bd"><div id="sf-lines">' + (lines.length ? lines.map(rowHTML).join('') : rowHTML()) + '</div>' +
        '<button class="addrow" type="button" data-act="sf-add-row" style="width:100%;margin-top:10px">' + U.ic('plus', 'ic--16') + '再加一行</button>' +
        '<div id="sf-sum" class="t12 muted" style="margin-top:10px">合计 ¥0.00</div></div></section>';
      html += '</main>';
      html += '<div class="dock"><div class="actionbar">' +
        '<a class="btn btn--ghost" href="' + (st ? '#/settlement/' + st.id : '#/projects') + '">取消</a>' +
        '<button class="btn btn--primary" type="button" data-act="sf-save">' + U.ic('check', 'ic--18') + '保存结算单</button></div></div>';
      return { html: html, title: isNew ? '新建结算单' : '编辑结算单', mount: function () {
        document.getElementById('sf-lines').addEventListener('input', paintSum);
        paintSum();
      } };
    }
  });

  function rows() {
    return Array.prototype.slice.call(document.querySelectorAll('#sf-lines .sf-row'));
  }
  function readRow(r) {
    return {
      name: (r.querySelector('.sf-name').value || '').trim(),
      qty: parseFloat(r.querySelector('.sf-qty').value) || 0,
      price: parseFloat(r.querySelector('.sf-price').value) || 0
    };
  }
  function paintSum() {
    var sum = rows().reduce(function (s, r) { var x = readRow(r); return s + Math.round(x.qty * 1000) * Math.round(x.price * 100) / 1000; }, 0);
    var el = document.getElementById('sf-sum');
    if (el) el.textContent = '合计 ¥' + GZ.money(Math.round(sum));
  }

  GZ.action('sf-add-row', function () {
    var box = document.getElementById('sf-lines');
    box.insertAdjacentHTML('beforeend', rowHTML());
    paintSum();
  });
  GZ.action('sf-del-row', function (el) {
    var r = el.closest('.sf-row');
    if (r && rows().length > 1) { r.parentNode.removeChild(r); paintSum(); }
    else U.toast('至少保留一行', 'err');
  });
  GZ.action('sf-save', function () {
    var pid = document.getElementById('sf-project').value;
    var partyId = document.getElementById('sf-party').value;
    var date = document.getElementById('sf-date').value;
    var note = (document.getElementById('sf-note').value || '').trim();
    if (!pid) { U.toast('请选择项目', 'err'); return; }
    if (!partyId) { U.toast('请选择结算对象', 'err'); return; }
    if (!GZ.isRealDate(date)) { U.toast('建单日期无效', 'err'); return; }
    var db = GZ.store.get();
    var id = null, isNew = true;
    if (location.hash.indexOf('/settlement-form/new') < 0) { id = location.hash.split('/')[2].split('?')[0]; isNew = false; }
    if (!isNew) {
      var cur = GZ.store.stl(id);
      var pv = cur ? GZ.domain.settlementView(cur) : null;
      /* GZ-RB-012d 已付款不可改金额；回滚：删除本段 */
      if (pv && pv.paid > 0) { U.toast('已有付款，不能在原单上改金额；请作废后重开', 'err'); return; }
    }
    var built = [], seq = 0, subtotal = 0;
    rows().forEach(function (r) {
      var x = readRow(r);
      if (!x.name || x.qty <= 0 || x.price <= 0) return;
      var qtyMilli = Math.round(x.qty * 1000);
      var priceCents = Math.round(x.price * 100);
      var amount = Math.round(qtyMilli * priceCents / 1000);
      if (amount <= 0) return;
      seq++;
      built.push({ id: GZ.uid('sl'), settlement_id: id || '', seq: seq, zone: '现场', name: x.name, unit: '项', qty_milli: qtyMilli, unit_price_cents: priceCents, amount_cents: amount, note: '', visible: true, price_item_id: null });
      subtotal += amount;
    });
    if (!built.length) { U.toast('至少填写一条有效明细', 'err'); return; }
    if (isNew) {
      id = GZ.uid('st');
      db.settlements.push({ id: id, project_id: pid, party_id: partyId, title: '结算单', subtotal_cents: subtotal, adjustment_cents: 0, total_cents: subtotal, status: 'DRAFT', issued_on: date, note: note, deleted_at: null, serial_no: 'JS-' + date.replace(/-/g, '') + '-' + id.slice(-4).toUpperCase() });
    } else {
      var st = GZ.store.stl(id);
      if (!st) { U.toast('结算单不存在', 'err'); return; }
      st.party_id = partyId; st.issued_on = date; st.note = note;
      st.subtotal_cents = subtotal; st.total_cents = subtotal + (st.adjustment_cents || 0);
      db.settlementLines = db.settlementLines.filter(function (l) { return l.settlement_id !== id; });
    }
    built.forEach(function (l) { l.settlement_id = id; db.settlementLines.push(l); });
    GZ.store.save();
    U.toast(isNew ? '结算单已创建（草稿）' : '明细已保存');
    GZ.go('settlement/' + id, true);
  });

  GZ.action('confirm-settlement', function (el) {
    var st = GZ.store.stl(el.getAttribute('data-arg'));
    if (!st) return;
    var n = GZ.store.get().settlementLines.filter(function (l) { return l.settlement_id === st.id; }).length;
    if (!n) { U.toast('先录入明细再确认', 'err'); return; }
    U.confirm({ title: '确认结算单？', desc: '确认后进入待付款，可继续付款；如需修改可撤销确认。', ok: '确认' }).then(function (ok) {
      if (!ok) return;
      st.status = 'CONFIRMED'; GZ.store.save(); U.toast('结算单已确认'); GZ.reload();
    });
  });
})(window);
