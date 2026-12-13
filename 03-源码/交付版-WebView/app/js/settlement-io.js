/* 结算单 · 标准模板导入导出
   一张结算单 = 多行明细：用「结算单号」把同一张单的多行归到一起，
   留空则按「项目 + 结算对象 + 建单日期 + 单据备注」自动归组。
   字段与 settlements / settlement_lines 对齐，导出的文件可以原样改完再导入。 */
(function (root) {
  'use strict';
  var GZ = root.GZ;

  /* once: 整张单只取第一处填写；req: 必填 */
  var COLUMNS = [
    { key: 'serial', title: '结算单号', width: 20, desc: '可留空。留空按「项目+对象+日期」自动归组；填 App 里已有的草稿单号＝覆盖那张草稿。' },
    { key: 'project', title: '项目', width: 28, req: true, desc: '项目全名，必须和「项目」列表里一致。' },
    { key: 'party', title: '结算对象', width: 16, req: true, desc: '工人 / 供应商 / 项目负责人的姓名或单位名。' },
    { key: 'issued_on', title: '建单日期', width: 14, req: true, desc: 'YYYY-MM-DD，例如 2026-12-13。Excel 里的日期格式也认。' },
    { key: 'note', title: '单据备注', width: 22, desc: '可留空，例如「4 月至 5 月现场」。' },
    { key: 'adjust', title: '调整(元)', width: 12, once: true, desc: '可留空。正数加、负数减，每张单只取一处，不填＝0。' },
    { key: 'zone', title: '区域', width: 14, desc: '可留空，默认「现场」，例如「3 层卫生间」。' },
    { key: 'name', title: '施工项目', width: 24, desc: '一项一行；名称与该对象单价体系里的一致时自动带出引用。' },
    { key: 'unit', title: '单位', width: 10, desc: '可留空，默认「项」，例如 ㎡ / m / 套。' },
    { key: 'qty', title: '数量', width: 12, req: true, desc: '大于 0 的数字，最多 3 位小数。' },
    { key: 'price', title: '单价(元)', width: 12, req: true, desc: '大于 0 的数字，最多 2 位小数。' },
    { key: 'amount', title: '小计(元)', width: 12, desc: '可留空。填了会和「数量 × 单价」核对，差 1 分以上会报错。' },
    { key: 'line_note', title: '明细备注', width: 22, desc: '可留空，一格一行说明。' }
  ];
  /* 明细字段（导出时逐行写；req 只对导入校验生效） */
  COLUMNS.filter(function (c) { return ['name', 'qty', 'price'].indexOf(c.key) >= 0; })
    .forEach(function (c) { c.req = true; });

  var TITLES = COLUMNS.map(function (c) { return c.title; });
  var WIDTHS = COLUMNS.map(function (c) { return c.width; });

  function norm(v) { return String(v == null ? '' : v).replace(/\u00a0/g, ' ').replace(/^\s+|\s+$/g, ''); }
  function keyOf(v) { return norm(v).replace(/（/g, '(').replace(/）/g, ')').replace(/\s+/g, ''); }
  function squash(v) { return norm(v).replace(/\s+/g, '').toLowerCase(); }

  function toNum(v) {
    if (v == null) return null;
    var s = String(v).replace(/[\s,，￥¥元]/g, '');
    if (!s) return null;
    if (!/^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return NaN;
    return Number(s);
  }

  /* 日期：字符串按 YYYY-MM-DD / YYYY/M/D / 2026年12月13日；数字按 Excel 序列号 */
  function toDate(v) {
    var s = norm(v);
    if (!s) return null;
    if (/^\d+(\.\d+)?$/.test(s)) {
      var n = Number(s);
      if (n > 20000 && n < 80000) {
        var d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
        return d.toISOString().slice(0, 10);
      }
      return '';
    }
    var m = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(s);
    if (!m) return '';
    var p = function (x) { return (String(x).length < 2 ? '0' : '') + x; };
    var iso = m[1] + '-' + p(m[2]) + '-' + p(m[3]);
    return GZ.isRealDate(iso) ? iso : '';
  }

  function findProject(db, name) {
    var t = squash(name);
    if (!t) return null;
    var list = db.projects.filter(function (p) { return p && !p.deleted_at; });
    return list.filter(function (p) {
      return squash(p.name) === t || squash(p.short || '') === t || (p.code && squash(p.code) === t);
    })[0] || null;
  }
  function findParty(db, name) {
    var t = squash(name);
    if (!t) return null;
    var list = db.parties.filter(function (p) { return p && !p.deleted_at && p.active !== 0; });
    return list.filter(function (p) { return squash(p.name) === t; })[0] || null;
  }
  function findSettlement(db, serial) {
    var t = squash(serial);
    if (!t) return null;
    /* 老单据没有 serial_no，按界面里同一个派生单号也认：导出的单号能导回来 */
    return db.settlements.filter(function (s) {
      return s && !s.deleted_at && (squash(s.serial_no) === t || squash(serialOf(s)) === t);
    })[0] || null;
  }
  function statusText(st, paid) {
    if (st.status === 'VOID') return '已作废';
    if (paid > 0) return '已付款';
    return st.status === 'CONFIRMED' ? '已确认' : '草稿';
  }
  function serialOf(st) {
    return st.serial_no || ('JS-' + String(st.issued_on || '').replace(/-/g, '') + '-' + String(st.id || '').slice(-4).toUpperCase());
  }

  /* ── 模板 / 导出共用的表头与样式 ───────────────── */
  function sheetHead() { return TITLES.slice(); }

  function guideRows() {
    return [
      ['工账 · 结算单导入模板说明'],
      ['1. 只填「结算单」这一页：第 1 行表头不要改，从第 2 行开始，一行填一项明细。'],
      ['2. 同一张结算单的多行明细：填相同的「结算单号」；或者把「结算单号 + 项目 + 对象 + 日期」留空，直接接着上一行写。'],
      ['3. 导入前会逐行校验：项目、结算对象必须和 App 里已有的名称一致；数量、单价必须是大于 0 的数字。'],
      ['4. 结算单号与 App 里的草稿单相同 → 覆盖那张草稿（明细按表里的重写）；已确认或已付款的单不能覆盖。'],
      ['5. 导入的单据都是草稿：确认、付款仍在 App 里操作，避免批量导入把已经付过的钱改掉。'],
      ['6. 空行会跳过；「调整(元)」每张单只取一处；「小计(元)」可留空，填了会和数量 × 单价核对。'],
      [],
      ['示例（照这个格式填）：'],
      sheetHead(),
      ['JS-20261213-0001', '保利天汇 3-1201', '王师傅', '2026-12-13', '4 月至 5 月现场', 0, '3 层卫生间', '墙砖铺贴', '㎡', 12.5, 380, 4750, '含搬运'],
      ['JS-20261213-0001', '', '', '', '', '', '3 层卫生间', '地砖铺贴', '㎡', 8, 420, 3360, '含找平'],
      ['', '保利天汇 3-1201', '李工', '2026-11-30', '材料款', '', '全屋', '腻子粉', '袋', 30, 68, 2040, '']
    ];
  }

  function templateSheets() {
    return [
      { name: '结算单', rows: [sheetHead()], widths: WIDTHS },
      { name: '填写说明', rows: guideRows(), widths: [26, 18, 16, 14, 22, 12, 14, 24, 10, 12, 12, 12, 22] }
    ];
  }

  /* 导出：一行一项，表头与模板完全一致，可直接改完再导入 */
  function buildRows(projectId) {
    var db = GZ.store.get();
    var list = GZ.domain.settlementList(projectId || null)
      .filter(function (s) { return s.status !== 'VOID'; });
    list.sort(function (a, b) {
      if (a.issued_on !== b.issued_on) return a.issued_on < b.issued_on ? 1 : -1;
      return serialOf(a) < serialOf(b) ? -1 : 1;
    });
    var rows = [sheetHead()];
    list.forEach(function (v) {
      var p = GZ.store.proj(v.project_id), party = GZ.store.party(v.party_id);
      var serial = serialOf(v);
      v.lines.forEach(function (l, i) {
        rows.push([
          serial, p ? p.name : '', party ? party.name : '', v.issued_on, v.note || '',
          i === 0 ? v.adjustment_cents / 100 : '',
          l.zone || '', l.name || '', l.unit || '',
          l.qty_milli / 1000, l.unit_price_cents / 100, l.amount_cents / 100, l.note || ''
        ]);
      });
    });
    return rows;
  }

  /* ── 读取文件：.xlsx / .csv ───────────────────── */
  function decodeCsv(buf) {
    var bytes = new Uint8Array(buf);
    if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      return new TextDecoder('utf-8').decode(bytes.subarray(3));
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) {
      try { return new TextDecoder('gbk').decode(bytes); } catch (e2) { return new TextDecoder('utf-8').decode(bytes); }
    }
  }

  function readTable(file) {
    return new Promise(function (resolve, reject) {
      var name = String((file && file.name) || '').toLowerCase();
      if (/\.xls$/.test(name)) { reject(new Error('旧版 .xls 读不了：请在 Excel / WPS 里「另存为 .xlsx」再导入')); return; }
      if (!/\.(xlsx|csv|txt)$/.test(name)) { reject(new Error('只支持 .xlsx 或 .csv 文件')); return; }
      if (!file) { reject(new Error('没有选中文件')); return; }
      if (file.size > 20 * 1024 * 1024) { reject(new Error('文件超过 20 MB，请只保留本批要导入的结算明细')); return; }
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('文件读取失败，请重新选择')); };
      if (/\.(csv|txt)$/.test(name)) {
        fr.onload = function () {
          try { resolve({ sheet: 'CSV', rows: GZ.xlsx.readCsv(decodeCsv(fr.result)), file: file.name }); }
          catch (e) { reject(e); }
        };
        fr.readAsArrayBuffer(file);
      } else {
        fr.onload = function () {
          try {
            var out = GZ.xlsx.read(new Uint8Array(fr.result));
            out.file = file.name;
            resolve(out);
          } catch (e) { reject(e); }
        };
        fr.readAsArrayBuffer(file);
      }
    });
  }

  /* ── 校验 ─────────────────────────────────────── */
  function parse(rows) {
    var db = GZ.store.get();
    var res = {
      headerRow: -1, headerErrors: [], notices: [], errors: [],
      groups: [], totalRows: 0, okRows: 0, skippedRows: 0
    };
    rows = rows || [];

    var hi = -1, i, HEAD_KEYS = TITLES.map(keyOf);
    for (i = 0; i < Math.min(rows.length, 6); i++) {
      var probe = (rows[i] || []).map(keyOf);
      /* 命中 2 个以上模板列名就当表头：既能跳过用户加的标题行，也能对残缺表头报「不符合模板」 */
      var hit = probe.filter(function (v) { return HEAD_KEYS.indexOf(v) >= 0; }).length;
      if (hit >= 2) { hi = i; break; }
    }
    if (hi < 0) {
      res.headerErrors.push('没找到表头：第 1 行必须是模板表头（' + TITLES.join('、') + '）。请下载标准模板，不要在表头上方插标题行。');
      return res;
    }
    res.headerRow = hi;
    var head = (rows[hi] || []).map(keyOf);
    var idx = {}, missingOpt = [];
    COLUMNS.forEach(function (c) {
      var at = head.indexOf(keyOf(c.title));
      if (at >= 0) idx[c.key] = at;
      else if (!c.req) missingOpt.push(c.title);
    });
    var missing = COLUMNS.filter(function (c) { return c.req && idx[c.key] == null; });
    if (missing.length) {
      res.headerErrors.push('表头不符合模板：缺少「' + missing.map(function (c) { return c.title; }).join('」「') +
        '」。请下载标准模板，不要修改第 ' + (hi + 1) + ' 行的列名。');
      return res;
    }
    if (missingOpt.length) {
      res.notices.push('模板里没有「' + missingOpt.join('」「') + '」列，按留空处理。');
    }

    /* 同一结算单号的续行可以只填明细：表头字段从该单第一处填写继承。
       预扫一遍，顺便记下「同一单号却写了不同项目/对象/日期」的冲突。 */
    var serialHeads = {}, serialConflict = {};
    for (var pr = hi + 1; pr < rows.length; pr++) {
      var prow = rows[pr] || [];
      if (!prow.some(function (c) { return norm(c) !== ''; })) continue;
      var sSerial = idx.serial == null ? '' : norm(prow[idx.serial]);
      if (!sSerial) continue;
      var sk = squash(sSerial);
      var sh = serialHeads[sk] = serialHeads[sk] || { row: pr + 1 };
      ['project', 'party', 'issued_on', 'note'].forEach(function (f) {
        if (idx[f] == null) return;
        var v = norm(prow[idx[f]]);
        if (!v) return;
        if (sh[f] == null) { sh[f] = v; sh[f + 'Row'] = pr + 1; return; }
        if (squash(sh[f]) !== squash(v)) serialConflict[sk] = sh[f + 'Row'];
      });
    }

    var byKey = {}, keyOrder = [], badKeys = {}, badCount = {}, lastHead = {};
    for (var r = hi + 1; r < rows.length; r++) {
      var raw = rows[r] || [];
      var hasAny = raw.some(function (c) { return norm(c) !== ''; });
      if (!hasAny) continue;
      res.totalRows++;
      var rowNo = r + 1;
      function cell(key) {
        var at = idx[key];
        return at == null ? '' : norm(raw[at]);
      }
      var serial = cell('serial');
      var shd = serial ? serialHeads[squash(serial)] : null;
      var projectName = cell('project') || (shd && shd.project) || '';
      var partyName = cell('party') || (shd && shd.party) || '';
      var dateRaw = cell('issued_on') || (shd && shd.issued_on) || '';
      var noteText = cell('note') || (shd && shd.note) || '';
      /* 没填单号的续行（表头四列都空着）接着上一行走：表格里常见的「下面几行还是上一张单」 */
      if (!projectName && !partyName && !dateRaw) {
        projectName = lastHead.project || '';
        partyName = lastHead.party || '';
        dateRaw = lastHead.date || '';
        if (!noteText) noteText = lastHead.note || '';
      }
      lastHead = { project: projectName, party: partyName, date: dateRaw, note: noteText };
      var name = cell('name');
      var project = projectName ? findProject(db, projectName) : null;
      var party = partyName ? findParty(db, partyName) : null;
      var date = dateRaw ? toDate(dateRaw) : null;
      var qty = toNum(cell('qty')), price = toNum(cell('price'));
      var amount = toNum(cell('amount')), adjust = toNum(cell('adjust'));
      var bad = [];

      if (!projectName) bad.push('「项目」没填');
      else if (!project) bad.push('「项目」找不到「' + projectName + '」，名称要和项目列表里的一致');
      if (!partyName) bad.push('「结算对象」没填');
      else if (!party) bad.push('「结算对象」找不到「' + partyName + '」，请先在对象档案里添加');
      if (!dateRaw) bad.push('「建单日期」没填');
      else if (!date) bad.push('「建单日期」不是有效日期（要 YYYY-MM-DD，如 2026-12-13）：' + dateRaw);
      if (!name) bad.push('「施工项目」没填');

      var numOk = true;
      if (qty == null) { bad.push('「数量」没填'); numOk = false; }
      else if (isNaN(qty) || qty <= 0) { bad.push('「数量」要填大于 0 的数字：' + cell('qty')); numOk = false; }
      if (price == null) { bad.push('「单价(元)」没填'); numOk = false; }
      else if (isNaN(price) || price <= 0) { bad.push('「单价(元)」要填大于 0 的数字：' + cell('price')); numOk = false; }
      /* 存的是千分位数量与分，超出精度的数会被舍入：先拦住，别让金额悄悄变 */
      if (numOk && Math.abs(qty * 1000 - Math.round(qty * 1000)) > 1e-6) {
        bad.push('「数量」最多 3 位小数：' + cell('qty')); numOk = false;
      }
      if (numOk && Math.abs(price * 100 - Math.round(price * 100)) > 1e-6) {
        bad.push('「单价(元)」最多 2 位小数：' + cell('price')); numOk = false;
      }
      if (adjust != null && isNaN(adjust)) bad.push('「调整(元)」不是数字：' + cell('adjust'));
      if (amount != null && isNaN(amount)) bad.push('「小计(元)」不是数字：' + cell('amount'));

      var qtyMilli = numOk ? Math.round(qty * 1000) : 0;
      var priceCents = numOk ? Math.round(price * 100) : 0;
      var lineAmount = numOk ? GZ.domain.lineAmount(qtyMilli, priceCents) : 0;
      if (numOk && amount != null && !isNaN(amount) && Math.abs(amount * 100 - lineAmount) > 1) {
        bad.push('「小计(元)」对不上：数量 × 单价 = ¥' + (lineAmount / 100).toFixed(2) + '，表里填的是 ¥' + amount.toFixed(2));
      }
      if (serial && serialConflict[squash(serial)]) {
        bad.push('同一个结算单号的行，「项目 / 结算对象 / 建单日期 / 单据备注」必须一致（和第 ' +
          serialConflict[squash(serial)] + ' 行不一样）');
      }

      var gkey = serial
        ? 'S:' + squash(serial)
        : 'K:' + [project ? project.id : '?' + squash(projectName), party ? party.id : '?' + squash(partyName),
          date || '?' + squash(dateRaw), squash(noteText)].join('|');

      if (bad.length) {
        badKeys[gkey] = badKeys[gkey] || rowNo;
        badCount[gkey] = (badCount[gkey] || 0) + bad.length;
        bad.forEach(function (msg) { res.errors.push({ row: rowNo, msg: msg }); });
        continue;
      }

      var rec = {
        row: rowNo, gkey: gkey, serial: serial,
        projectId: project.id, partyId: party.id, date: date,
        note: noteText, adjustCents: adjust == null ? null : Math.round(adjust * 100),
        zone: cell('zone') || '现场', name: name, unit: cell('unit') || '项',
        qtyMilli: qtyMilli, priceCents: priceCents, amountCents: lineAmount, lineNote: cell('line_note')
      };
      (byKey[gkey] = byKey[gkey] || []).push(rec);
      if (keyOrder.indexOf(gkey) < 0) keyOrder.push(gkey);
    }

    if (!res.totalRows) {
      res.headerErrors.push('表里还没有数据：第 ' + (hi + 1) + ' 行是表头，请从第 ' + (hi + 2) + ' 行开始填明细。');
      return res;
    }

    keyOrder.forEach(function (k) {
      if (badKeys[k]) {
        res.errors.push({
          row: badKeys[k], group: true,
          msg: '这张结算单（起于第 ' + badKeys[k] + ' 行）还有 ' + badCount[k] + ' 处问题，整张单不导入；改好再提交'
        });
        return;
      }
      var list = byKey[k], head0 = list[0], bad = null;

      /* 续行继承了表头字段，冲突在逐行校验里已经拦下；这里只看调整值是否重复。 */
      var adjMarks = {};
      list.forEach(function (x) { if (x.adjustCents != null) adjMarks[x.adjustCents] = 1; });
      if (Object.keys(adjMarks).length > 1) {
        bad = bad || '「调整(元)」每张单只能填一处，现在有多处不同的值';
        res.errors.push({ row: list[0].row, msg: '「调整(元)」每张单只能填一处，现在有多处不同的值' });
      }
      if (bad) {
        res.skippedRows += list.length;
        return;
      }

      var existing = head0.serial ? findSettlement(db, head0.serial) : null;
      if (existing) {
        var v = GZ.domain.settlementView(existing);
        var stt = statusText(existing, v.paid);
        if (existing.status === 'VOID' || v.paid > 0 || existing.status !== 'DRAFT') {
          res.errors.push({
            row: head0.row, group: true,
            msg: '结算单号「' + head0.serial + '」在 App 里已存在，状态是「' + stt +
              '」，不能导入覆盖。请先在 App 里撤销确认 / 作废，或换一个结算单号'
          });
          res.skippedRows += list.length;
          return;
        }
      }

      var adjustCents = null;
      list.forEach(function (x) { if (adjustCents == null && x.adjustCents != null) adjustCents = x.adjustCents; });
      if (adjustCents == null) adjustCents = existing ? (existing.adjustment_cents || 0) : 0;

      res.groups.push({
        key: k, serial: head0.serial, projectId: head0.projectId, partyId: head0.partyId,
        date: head0.date, note: head0.note, adjustCents: adjustCents,
        mode: existing ? 'update' : 'create', existingId: existing ? existing.id : null,
        rows: list.map(function (x) { return x.row; }),
        lines: list.map(function (x) {
          var hit = GZ.domain.priceMatch(x.partyId, x.name, x.zone, x.unit);
          return {
            zone: x.zone, name: x.name, unit: x.unit,
            qty_milli: x.qtyMilli, unit_price_cents: x.priceCents, amount_cents: x.amountCents,
            note: x.lineNote, visible: true, price_item_id: hit ? hit.price_item_id : null
          };
        })
      });
      res.okRows += list.length;
    });

    return res;
  }

  /* ── 落库：新建草稿 / 覆盖草稿 ─────────────────── */
  function apply(parsed) {
    var db = GZ.store.get();
    var out = { created: 0, updated: 0, lines: 0, ids: [] };
    (parsed.groups || []).forEach(function (g) {
      var subtotal = g.lines.reduce(function (s, l) { return s + l.amount_cents; }, 0);
      var total = subtotal + (g.adjustCents || 0);
      var id = g.existingId;
      if (id) {
        var st = GZ.store.stl(id);
        if (!st) return;
        st.project_id = g.projectId; st.party_id = g.partyId;
        st.issued_on = g.date; st.note = g.note;
        st.subtotal_cents = subtotal; st.adjustment_cents = g.adjustCents || 0; st.total_cents = total;
        db.settlementLines = db.settlementLines.filter(function (l) { return l.settlement_id !== id; });
        out.updated++;
      } else {
        id = GZ.uid('st');
        db.settlements.push({
          id: id, project_id: g.projectId, party_id: g.partyId, title: '结算单',
          subtotal_cents: subtotal, adjustment_cents: g.adjustCents || 0, total_cents: total,
          status: 'DRAFT', issued_on: g.date, note: g.note, deleted_at: null,
          serial_no: g.serial || ('JS-' + g.date.replace(/-/g, '') + '-' + id.slice(-4).toUpperCase())
        });
        out.created++;
      }
      g.lines.forEach(function (l, i) {
        l.id = GZ.uid('sl');
        l.settlement_id = id;
        l.seq = i + 1;
        db.settlementLines.push(l);
      });
      out.lines += g.lines.length;
      out.ids.push(id);
    });
    if (out.created || out.updated) GZ.store.save();
    return out;
  }

  function resultText(out) {
    var parts = [];
    if (out.created) parts.push('新建 ' + out.created + ' 张');
    if (out.updated) parts.push('覆盖草稿 ' + out.updated + ' 张');
    return parts.join('，') + '，共 ' + out.lines + ' 行明细';
  }

  /* ── 导出文件 ─────────────────────────────────── */
  function todayStamp() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function csvText(rows) {
    return '\ufeff' + rows.map(function (r) {
      return r.map(function (c) {
        var s = c == null ? '' : String(c);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
  }
  function fileName(projectId, ext) {
    var p = projectId ? GZ.store.proj(projectId) : null;
    var tag = p ? String(p.name).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 18) : '全部';
    return '结算单_' + tag + '_' + todayStamp() + '.' + ext;
  }

  var XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var CSV_TYPE = 'text/csv;charset=utf-8';

  function saveTemplate(kind, viaShare) {
    try {
      if (kind === 'csv') {
        var blob = new Blob([csvText([sheetHead()])], { type: CSV_TYPE });
        offer('结算单导入模板_' + todayStamp() + '.csv', blob, CSV_TYPE, viaShare);
      } else {
        var bytes = GZ.xlsx.build(templateSheets());
        offer('结算单导入模板_' + todayStamp() + '.xlsx', new Blob([bytes], { type: XLSX_TYPE }), XLSX_TYPE, viaShare);
      }
      return true;
    } catch (e) {
      GZ.ui.toast('模板生成失败：' + e.message, 'err');
      return false;
    }
  }

  function saveExport(projectId, kind, viaShare) {
    try {
      var rows = buildRows(projectId);
      if (rows.length < 2) { GZ.ui.toast('还没有可导出的结算单', 'err'); return false; }
      if (kind === 'csv') {
        var blob = new Blob([csvText(rows)], { type: CSV_TYPE });
        offer(fileName(projectId, 'csv'), blob, CSV_TYPE, viaShare);
      } else {
        var bytes = GZ.xlsx.build([
          { name: '结算单', rows: rows, widths: WIDTHS },
          { name: '填写说明', rows: guideRows(), widths: [26, 18, 16, 14, 22, 12, 14, 24, 10, 12, 12, 12, 22] }
        ]);
        offer(fileName(projectId, 'xlsx'), new Blob([bytes], { type: XLSX_TYPE }), XLSX_TYPE, viaShare);
      }
      return true;
    } catch (e) {
      GZ.ui.toast('导出失败：' + e.message, 'err');
      return false;
    }
  }

  function offer(name, blob, type, viaShare) {
    if (viaShare) GZ.file.share(name, blob, type);
    else GZ.file.save(name, blob, type);
  }

  GZ.stlIO = {
    COLUMNS: COLUMNS,
    TITLES: TITLES,
    templateSheets: templateSheets,
    readTable: readTable,
    parse: parse,
    apply: apply,
    resultText: resultText,
    buildRows: buildRows,
    saveTemplate: saveTemplate,
    saveExport: saveExport,
    fileName: fileName,
    serialOf: serialOf
  };
})(window);
