/* 结算单建单 / 明细录入（GZ-RB-012b · GZ-RB-020）
   结算对象 → 默认单价体系 → 结算项目：选对象带出体系与结算项目，
   加明细时自动匹配该对象名下结算项目的结算单价并写入 price_item_id（不再手填单价）。 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  function rowHTML(l) {
    l = l || {};
    var qty = l.qty_milli != null ? String(l.qty_milli / 1000) : '';
    var price = l.unit_price_cents != null ? String(l.unit_price_cents / 100) : '';
    var unit = l.unit || '';
    return '<div class="sf-row" data-lid="' + GZ.esc(l.id || '') + '" data-pid="' + GZ.esc(l.price_item_id || '') +
      '" data-unit="' + GZ.esc(unit) + '" data-zone="' + GZ.esc(l.zone || '') +
      '" style="display:grid;grid-template-columns:1fr 62px 84px 30px;gap:6px;margin-top:8px;align-items:center">' +
      '<div style="display:flex;align-items:center;gap:6px;min-width:0">' +
      '<input class="inp sf-name" type="text" placeholder="项目名称" value="' + GZ.esc(l.name || '') + '">' +
      '<span class="sf-unit t11 muted" style="flex-shrink:0">' + GZ.esc(unit) + '</span></div>' +
      '<input class="inp sf-qty" type="text" inputmode="decimal" placeholder="数量" value="' + GZ.esc(qty) + '">' +
      '<input class="inp sf-price" type="text" inputmode="decimal" placeholder="单价" value="' + GZ.esc(price) + '">' +
      '<button class="btn btn--sm btn--ghost" type="button" data-act="sf-del-row" aria-label="删除本行">×</button></div>';
  }

  /* 结算对象名下的结算项目（默认体系优先）：点一下即可带出单价 */
  function catalogHTML(partyId) {
    if (!partyId) {
      return '<div class="t11 muted">先选结算对象，这里会列出他名下的结算项目；点一下就能把单价带进明细。</div>';
    }
    var party = GZ.store.party(partyId);
    var cat = GZ.domain.priceCatalog(partyId);
    if (!cat.books.length) {
      return '<div class="t11 muted">「' + GZ.esc(party ? party.name : '') + '」还没有单价体系。' +
        '<a href="#/party-form/' + GZ.esc(partyId) + '">先建一套</a>，结算单就能自动带价。</div>';
    }
    var head = '<div class="t11 muted" style="margin-bottom:6px">单价体系：<b>' + GZ.esc(cat.book ? cat.book.name : '') + '</b>' +
      (cat.books.length > 1 ? '（该对象共 ' + cat.books.length + ' 套，默认用这套）' : '') + '</div>';
    if (!cat.items.length) {
      return head + '<div class="t11 muted">这套体系还没有结算项目。<a href="#/pricebook/' + GZ.esc(cat.book.id) +
        '">去维护</a>，或从常用模板导入一批。</div>';
    }
    var groups = {};
    cat.items.forEach(function (i) {
      var z = i.zone_hint || '常用项目';
      (groups[z] = groups[z] || []).push(i);
    });
    var body = Object.keys(groups).map(function (z) {
      return '<div class="zone"><b>' + GZ.esc(z) + '</b><span>' + groups[z].length + ' 项</span></div>' +
        groups[z].map(function (i) {
          return '<a class="item" href="javascript:void 0" data-act="sf-add-item" data-arg="' + GZ.esc(i.id) + '">' +
            '<span class="it-n">' + GZ.esc(i.name) + '<span class="it-u">按' + GZ.esc(i.unit) + '</span></span>' +
            '<span class="it-p">' + GZ.money0(i.unit_price_cents) + '<small>元/' + GZ.esc(i.unit) + '</small></span>' +
            '<span class="it-go">' + U.ic('plus', 'ic--16') + '</span></a>';
        }).join('');
    }).join('');
    return head + body;
  }

  GZ.screen('settlement-form', {
    render: function (ctx) {
      var id = ctx.seg[1], isNew = !id || id === 'new';
      var st = isNew ? null : GZ.store.stl(id);
      if (!isNew && !st) return { html: U.top({ title: '结算单不存在', back: true }) + '<main class="main"><div class="card">' + U.empty('snaps', '记录不存在', '', U.btn('返回', { href: '#/projects', primary: true })) + '</div></main>' };
      var db = GZ.store.get();
      var projectId = (st && st.project_id) || ctx.query.project || '';
      var partyId = (st && st.party_id) || ctx.query.party || '';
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
        '<select id="sf-party"><option value="">请选择项目负责人 / 供应商 / 工人</option>' +
        parties.map(function (p) { return '<option value="' + p.id + '"' + (partyId === p.id ? ' selected' : '') + '>' + GZ.esc(p.name) + '</option>'; }).join('') +
        '</select></div></div>' +
        '<div class="two"><div class="field"><label class="field-lb">建单日期</label><div class="field-in">' +
        '<input id="sf-date" type="date" value="' + (st ? st.issued_on : GZ.store.today()) + '"></div></div>' +
        '<div class="field"><label class="field-lb">备注</label><div class="field-in">' +
        '<input id="sf-note" type="text" value="' + GZ.esc(st ? (st.note || '') : '') + '" placeholder="例如：4 月至 5 月现场"></div></div></div>' +
        '</div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>结算项目</h2><span class="r">按对象自动带价</span></div>' +
        '<div class="card-bd" id="sf-cat">' + catalogHTML(partyId) + '</div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>结算明细</h2><span class="r">数量 × 单价</span></div>' +
        '<div class="card-bd"><div id="sf-lines">' + (lines.length ? lines.map(rowHTML).join('') : rowHTML()) + '</div>' +
        '<button class="addrow" type="button" data-act="sf-add-row" style="width:100%;margin-top:10px">' + U.ic('plus', 'ic--16') + '再加一行</button>' +
        '<div id="sf-sum" class="t12 muted" style="margin-top:10px">合计 ¥0.00</div></div></section>';
      html += '</main>';
      html += '<div class="dock"><div class="actionbar">' +
        '<a class="btn btn--ghost" href="' + (st ? '#/settlement/' + st.id : '#/projects') + '">取消</a>' +
        '<button class="btn btn--primary" type="button" data-act="sf-save">' + U.ic('check', 'ic--18') + '保存结算单</button></div></div>';
      return { html: html, title: isNew ? '新建结算单' : '编辑结算单' };
    },
    /* GZ-RB-020 挂在屏幕级（原实现放在 render 返回值里，router 只调 def.mount，合计从不刷新） */
    mount: function () {
      var partySel = document.getElementById('sf-party');
      var linesBox = document.getElementById('sf-lines');
      if (partySel) {
        partySel.addEventListener('change', function () {
          var pid = partySel.value;
          var catBox = document.getElementById('sf-cat');
          if (catBox) catBox.innerHTML = catalogHTML(pid);
          rematchRows(pid);
          paintSum();
        });
      }
      if (linesBox) {
        linesBox.addEventListener('input', paintSum);
        linesBox.addEventListener('change', onRowNameChange);
      }
      paintSum();
    }
  });

  function rows() {
    return Array.prototype.slice.call(document.querySelectorAll('#sf-lines .sf-row'));
  }
  function currentPartyId() {
    var sel = document.getElementById('sf-party');
    return sel ? sel.value : '';
  }
  function readRow(r) {
    var nameEl = r.querySelector('.sf-name'), qtyEl = r.querySelector('.sf-qty'), priceEl = r.querySelector('.sf-price');
    return {
      name: (nameEl ? nameEl.value : '').trim(),
      qty: parseFloat(qtyEl ? qtyEl.value : '') || 0,
      price: parseFloat(priceEl ? priceEl.value : '') || 0,
      pid: r.getAttribute('data-pid') || null,
      unit: r.getAttribute('data-unit') || '',
      zone: r.getAttribute('data-zone') || ''
    };
  }
  /* 明细行套用命中的结算项目：单价 / 单位 / 区域 / 引用 id 一起带出 */
  function applyMatch(row, hit) {
    row.setAttribute('data-pid', hit.price_item_id);
    row.setAttribute('data-unit', hit.unit);
    if (hit.zone) row.setAttribute('data-zone', hit.zone);
    var u = row.querySelector('.sf-unit');
    if (u) u.textContent = hit.unit;
    var priceEl = row.querySelector('.sf-price');
    if (priceEl) priceEl.value = String(hit.unit_price_cents / 100);
  }
  /* 手动改项目名时，按结算对象名下的体系自动匹配单价 */
  function onRowNameChange(e) {
    var el = e.target;
    if (!el || !el.classList || !el.classList.contains('sf-name')) return;
    var row = el.closest('.sf-row');
    if (!row) return;
    var partyId = currentPartyId();
    var name = (el.value || '').trim();
    if (!partyId || !name) return;
    var wasAuto = !!row.getAttribute('data-pid');
    var hit = GZ.domain.priceMatch(partyId, name, row.getAttribute('data-zone') || '', row.getAttribute('data-unit') || '');
    if (!hit) {
      /* 原来那份单价是自动带出来的：名称改了又匹配不上，不能把旧单价留在单里 */
      if (wasAuto) clearAutoPrice(row);
      return;
    }
    applyMatch(row, hit);
    paintSum();
    U.toast('已按结算对象带出单价：' + hit.name);
  }
  /* 清掉自动带出的单价与引用（手填单价不动） */
  function clearAutoPrice(row) {
    row.setAttribute('data-pid', '');
    var priceEl = row.querySelector('.sf-price');
    if (priceEl) priceEl.value = '';
    var u = row.querySelector('.sf-unit');
    if (u) u.textContent = '';
  }
  /* 换了结算对象：按新对象的体系重新匹配已有明细行
     原先自动带价的行在新体系里匹配不到时，连带清掉自动带出的单价（手填单价保留） */
  function rematchRows(partyId) {
    if (!partyId) return;
    rows().forEach(function (r) {
      var x = readRow(r);
      if (!x.name) return;
      var hit = GZ.domain.priceMatch(partyId, x.name, x.zone, x.unit);
      if (hit) { applyMatch(r, hit); return; }
      if (x.pid) clearAutoPrice(r);
    });
  }
  /* 合计口径与保存一致：逐行 round(qty_milli × price_cents / 1000) 后求和 */
  function paintSum() {
    var sum = 0;
    rows().forEach(function (r) {
      var x = readRow(r);
      if (!x.name) return;
      sum += GZ.domain.lineAmount(Math.round(x.qty * 1000), Math.round(x.price * 100));
    });
    var el = document.getElementById('sf-sum');
    if (el) el.textContent = '合计 ¥' + GZ.money(sum);
  }

  GZ.action('sf-add-row', function () {
    var box = document.getElementById('sf-lines');
    if (!box) return;
    var tmp = document.createElement('div');
    tmp.innerHTML = rowHTML();
    box.appendChild(tmp.firstChild);
    paintSum();
  });
  /* 从结算对象名下的结算项目加一行：单价、单位、区域自动带出 */
  GZ.action('sf-add-item', function (el) {
    var it = GZ.store.item(el.getAttribute('data-arg'));
    var box = document.getElementById('sf-lines');
    if (!it || !box) return;
    var tmp = document.createElement('div');
    tmp.innerHTML = rowHTML({
      name: it.name, unit: it.unit, unit_price_cents: it.unit_price_cents,
      price_item_id: it.id, zone: it.zone_hint || '', qty_milli: 1000
    });
    box.appendChild(tmp.firstChild);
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
    var old = {};
    db.settlementLines.forEach(function (l) { if (l.settlement_id === id) old[l.id] = l; });
    var built = [], seq = 0, subtotal = 0, err = '';
    rows().forEach(function (r, i) {
      var x = readRow(r);
      if (!x.name) return;
      if (!(x.qty > 0)) { err = '第 ' + (i + 1) + ' 行「' + x.name + '」还没填数量'; return; }
      if (!(x.price > 0)) { err = '第 ' + (i + 1) + ' 行「' + x.name + '」还没填单价'; return; }
      var qtyMilli = Math.round(x.qty * 1000);
      var priceCents = Math.round(x.price * 100);
      var amount = GZ.domain.lineAmount(qtyMilli, priceCents);
      if (amount <= 0) return;
      seq++;
      var src = old[r.getAttribute('data-lid')] || null;
      built.push({
        id: GZ.uid('sl'), settlement_id: id || '', seq: seq,
        zone: x.zone || (src && src.zone) || '现场', name: x.name, unit: x.unit || '项',
        qty_milli: qtyMilli, unit_price_cents: priceCents, amount_cents: amount,
        note: (src && src.note) || '', visible: src ? !!src.visible : true,
        price_item_id: x.pid || null
      });
      subtotal += amount;
    });
    if (err) { U.toast(err, 'err'); return; }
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
      st.status = 'CONFIRMED'; GZ.store.save(); U.toast('结算单已确认');
      GZ.reload();
    });
  });
})(window);
