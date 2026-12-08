/* 结算单 · 单据头 / 47 行明细 / 付款记录 / 确认与付款闭环 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  var expanded = false;
  /* GZ-RB-041：单据号在导出/打印动作里也要用，提到模块级（原先只在 render 内可见） */
  function serialOf(x) { return x.serial_no || ('JS-' + String(x.issued_on || '').replace(/-/g, '') + '-' + String(x.id || '').slice(-4).toUpperCase()); }

  GZ.screen('settlement', {
    render: function (ctx) {
      /* GZ-RB-012 不再兜底到种子单 st1；无 id 即视为不存在。回滚：恢复 ctx.seg[1] || 'st1' */
      var st = ctx.seg[1] ? GZ.store.stl(ctx.seg[1]) : null;
      if (!st) return { html: U.top({ title: '结算单不存在', back: true }) + '<main class="main"><div class="card">' + U.empty('snaps', '记录不存在或已删除', '请从项目详情进入该项目的结算单', U.btn('返回项目', { href: '#/projects', primary: true })) + '</div></main>' };
      var v = GZ.domain.settlementView(st);
      var p = GZ.store.proj(v.project_id);
      var party = GZ.store.party(v.party_id);
      var paidState = v.status2 === 'PAID' || v.unpaid <= 0;
      var state = paidState ? 'paid' : 'confirmed';
      var all = ctx.query.all === '1';
      var visibleLines = v.lines.filter(function (l) { return l.visible; });
      var restCount = v.lines.length - visibleLines.length;
      var zones = [];
      (all ? v.lines : visibleLines).forEach(function (l) { if (zones.indexOf(l.zone) < 0) zones.push(l.zone); });
      if (!all) zones = zones.slice(0, 3);

      function qty(l) {
        var n = l.qty_milli / 1000;
        return String(Number(n.toFixed(3)));
      }
      function price(l) { return GZ.money0(l.unit_price_cents); }

      var html = U.top({
        variant: 'paper', back: true, title: '结算单',
        /* GZ-RB-012d 已付款/作废不可再编辑金额；回滚：恢复无条件显示“编辑” */
        right: (v.paid > 0 || v.status === 'VOID')
          ? ''
          : '<a class="btn btn--sm btn--ghost" href="#/settlement-form/' + v.id + '">' + U.ic('edit','ic--14') + '编辑</a>'
      }).replace('</h1>', '</h1><span class="badge ' + (paidState ? 'b-ok' : 'b-warn') + ' b-lg">' +
        (paidState ? '已付清' : v.status === 'DRAFT' ? '草稿' : '已确认') + '</span>');

      html += '<main class="main main--withdock" style="padding-bottom:calc(150px + var(--safe-bottom))">';
      html += '<section class="card"><div class="sc-head"><div class="sc-party">' + GZ.esc(party ? party.name : '项目负责人') +
        U.badge((party && party.trade_id) ? '泥工' : '项目负责人', 'b-neutral') + '</div>' +
        '<div class="sc-sub">' + GZ.esc(p ? p.name.split(' ').slice(0, 2).join(' ') : '') + ' · 建单 ' + v.issued_on + '</div></div>' +
        '<div class="sc-meta"><div><div class="k">单据编号</div><div class="v">' + GZ.esc(serialOf(st)) + '</div></div>' +
        '<div><div class="k">明细</div><div class="v">' + v.lineCount + ' 项 · ' + v.zoneCount + ' 区域</div></div>' +
        '<div><div class="k">已付</div><div class="v">' + GZ.yuan(v.paid) + '</div></div></div></section>';

      html += '<div class="tbl-hd" style="margin-top:var(--s4)"><span>施工项目</span><span>数量</span><span>单价</span><span>小计</span></div>';
      html += '<section class="card tbl"><div class="tbl-note">共 ' + v.lineCount + ' 项 · ' + v.zoneCount + ' 个区域，' +
        (all ? '已展开全部' : '以下为前 3 个区域') + '</div>';
      zones.forEach(function (z) {
        var zl = (all ? v.lines : visibleLines).filter(function (l) { return l.zone === z; });
        var zsum = zl.reduce(function (s, l) { return s + l.amount_cents; }, 0);
        html += '<div class="zone"><b>' + GZ.esc(z) + '</b><span>' + zl.length + ' 项</span><span class="zsum">小计 <b>' +
          GZ.yuan(zsum) + '</b></span></div>';
        zl.forEach(function (l) {
          html += '<div class="trow"><span class="tn">' + GZ.esc(l.name) + '<small>' + GZ.esc(l.unit) + '</small></span>' +
            '<span class="tq num">' + qty(l) + '</span><span class="tp num">' + price(l) + '</span>' +
            '<span class="ta num">' + GZ.money(l.amount_cents) + '</span></div>';
        });
      });
      if (!all) {
        html += '<a class="more" href="#/settlement/' + v.id + '?all=1">展开其余 ' + restCount + ' 项</a>';
      } else {
        html += '<a class="more" href="#/settlement/' + v.id + '">收起明细</a>';
      }
      html += '</section>';

      if (!paidState) {
        /* GZ-RB-012c 文案随状态变化；回滚：恢复固定“已确认…”文案 */
        html += '<div class="locknote">' + (v.status === 'DRAFT'
          ? '草稿可继续「编辑」明细；确认后进入待付款，付款后金额不可改。'
          : '已确认的结算单明细已锁定。要改金额或数量，先「撤销确认」；付款后金额不可改，只能作废重开。') + '</div>';
      }

      html += '<div class="sec-hd"><div class="sec-t">付款记录<span class="n">' + v.pays.length + ' 笔</span></div>' +
        '<span class="sec-meta">' + (paidState ? '已付清 ' + GZ.yuan(v.total_cents) : '累计已付 ' + GZ.yuan(v.paid)) + '</span></div>';
      html += '<section class="card">' + v.pays.map(function (t, i) {
        return '<a class="accrow" href="#/txn/' + t.id + '"><span class="idx">' + (18 + i) + '</span>' +
          '<div class="grow"><div class="t">工人工费 · 结算单付款</div><div class="s">' +
          GZ.esc((GZ.store.acc(t.account_id) || {}).name || '') + ' · ' + GZ.md(t.occurred_on) + '</div></div>' +
          '<div class="v"><div class="a num minus">-' + GZ.money(t.amount_cents) + '</div>' + U.badge('已入账', 'b-ok') + '</div></a>';
      }).join('') +
        (paidState
          ? '<div class="accrow"><span class="idx">—</span><div class="grow"><div class="t">已结清</div>' +
            '<div class="s">付款已入账，单据归档</div></div><div class="v"><div class="a num">¥0.00</div>' + U.badge('已付清', 'b-ok') + '</div></div>'
          : '<div class="accrow"><span class="idx">—</span><div class="grow"><div class="t">待付余额</div>' +
            '<div class="s">在对账待办里继续付，付完自动结清</div></div><div class="v"><div class="a num">' + GZ.yuan(v.unpaid) +
            '</div>' + U.badge('待付', 'b-warn') + '</div></div>') +
        '</section>';
      html += '<p class="t11 muted" style="text-align:center;padding:var(--s3) 0 0">明细单价为建单时手填快照，后续调价不影响本单。</p>';
      html += '</main>';

      html += '<div class="dock"><div class="sum-bar"><span class="sum-k">合计 <small style="color:var(--muted)">含调整 ' +
        (v.adjustment_cents >= 0 ? '+' : '') + GZ.money(v.adjustment_cents) + '</small></span>' +
        '<span class="sum-v"><small>¥</small>' + GZ.money(v.total_cents) + '</span></div>' +
        (paidState
          ? '<div class="actionbar"><a class="btn btn--ghost" href="#/ledger">查看付款流水</a>' +
            '<button class="btn btn--primary" type="button" data-act="print-settlement" data-arg="' + v.id + '">' +
            U.ic('export', 'ic--18') + '导出结算单</button></div>'
          : '<div class="actionbar">' +
            (v.status === 'DRAFT'
              ? '<button class="btn btn--ghost" type="button" data-act="confirm-settlement" data-arg="' + v.id + '">确认结算单</button>'
              : '<button class="btn btn--ghost" type="button" data-act="revoke-settlement" data-arg="' + v.id + '">撤销确认</button>') +
            '<a class="btn btn--primary" href="#/entry?type=expense&cat=工人工费&party=' + encodeURIComponent(party ? party.name : '') +
            '&proj=' + encodeURIComponent(p ? p.name.split(' ').slice(0, 2).join(' ') : '') +
            '&acct=建设银行卡&amt=' + (v.unpaid / 100) + '&bill=' + encodeURIComponent(serialOf(st)) + '&settlement=' + v.id + '">' +
            U.ic('arr', 'ic--18') + '继续付款</a></div>') +
        '</div>';
      return { html: html, state: state, title: '结算单' };
    }
  });

  GZ.action('revoke-settlement', function (el) {
    var st = GZ.store.stl(el.getAttribute('data-arg'));
    U.confirm({ title: '撤销确认？', desc: '撤销后结算单回到草稿，可修改明细；已付款流水保留。', ok: '撤销确认' }).then(function (ok) {
      if (!ok) return;
      st.status = 'DRAFT';
      GZ.store.save(); U.toast('已撤销确认，回到草稿'); GZ.reload();
    });
  });

  /* GZ-RB-041：WebView 内 window.open / window.print 均不可用（静默失败）。
     改为「导出结算单」：PDF 走原生 PrintManager（系统打印对话框可另存为 PDF），
     Excel / CSV 走文件桥保存，三条出口都有可见反馈。 */
  var exportCtx = null;

  function receiptHTML(c) {
    var v = c.v, p = c.p, party = c.party, serial = c.serial;
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>' + GZ.esc(serial) + '</title>' +
      '<style>@page{size:A4;margin:14mm}body{font-family:"Microsoft YaHei",sans-serif;max-width:720px;margin:0 auto;color:#23302A}' +
      'h1{font-size:20px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:16px;font-size:12px}' +
      'th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left}td:nth-child(n+2),th:nth-child(n+2){text-align:right}' +
      '.t{display:flex;justify-content:space-between;margin-top:10px;font-weight:700}' +
      '.hd{font-size:12px;color:#555;margin:2px 0}.ft{margin-top:28px;font-size:11px;color:#666}</style></head><body>' +
      '<h1>' + GZ.esc(party ? party.name : '') + ' 结算单</h1>' +
      '<div class="hd">单据号：' + GZ.esc(serial) + '</div>' +
      '<div class="hd">' + GZ.esc(p ? p.name : '') + ' · 建单 ' + v.issued_on + ' · 共 ' + v.lineCount + ' 项</div>' +
      '<table><thead><tr><th>施工项目</th><th>数量</th><th>单价</th><th>小计</th></tr></thead><tbody>' +
      v.lines.map(function (l) {
        return '<tr><td>' + GZ.esc(l.name) + '（' + l.unit + '）</td><td>' + (l.qty_milli / 1000) + '</td><td>' +
          (l.unit_price_cents / 100) + '</td><td>' + GZ.money(l.amount_cents) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="t"><span>合计</span><span>¥' + GZ.money(v.total_cents) + '</span></div>' +
      '<div class="t"><span>已付</span><span>¥' + GZ.money(v.paid) + '</span></div>' +
      '<div class="t"><span>待付</span><span>¥' + GZ.money(v.unpaid) + '</span></div>' +
      '<p class="ft">工账 GONGZHANG · 单价写入时已存快照</p></body></html>';
  }

  function exportRows(c) {
    var v = c.v, p = c.p, party = c.party, serial = c.serial;
    var rows = [
      ['结算单', serial],
      ['对象', party ? party.name : ''],
      ['项目', p ? p.name : ''],
      ['建单日', v.issued_on],
      ['状态', v.status2 || ''],
      [],
      ['施工项目', '数量', '单位', '单价(元)', '小计(元)']
    ];
    v.lines.forEach(function (l) {
      rows.push([l.name, l.qty_milli / 1000, l.unit, l.unit_price_cents / 100, l.amount_cents / 100]);
    });
    rows.push([], ['合计(元)', v.total_cents / 100], ['已付(元)', v.paid / 100], ['待付(元)', v.unpaid / 100]);
    return rows;
  }

  function fileBase(c) {
    var party = c.party ? String(c.party.name).replace(/[\\/:*?"<>|\s]+/g, '_') : '结算单';
    return '结算单_' + party + '_' + c.serial;
  }

  function downloadFile(name, blob) {
    if (window.AndroidBridge && window.AndroidBridge.saveFile && blob.arrayBuffer) {
      blob.arrayBuffer().then(function (buf) {
        var bytes = new Uint8Array(buf), bin = '', step = 0x8000;
        for (var i = 0; i < bytes.length; i += step) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
        }
        window.AndroidBridge.saveFile(name, btoa(bin), blob.type || 'application/octet-stream');
        U.toast('已保存到下载目录：' + name);
      });
      return;
    }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
    U.toast('已导出：' + name);
  }

  function printReceipt() {
    if (!exportCtx) return;
    var html = receiptHTML(exportCtx);
    if (window.AndroidBridge && window.AndroidBridge.printHtml) {
      try {
        var ok = window.AndroidBridge.printHtml(html, fileBase(exportCtx));
        if (ok) U.toast('已调起系统打印，可选择打印机或「另存为 PDF」');
        else U.toast('打印服务不可用，请改用 Excel / CSV 导出', 'err');
      } catch (e) { U.toast('打印失败：' + e.message, 'err'); }
      return;
    }
    /* 浏览器预览环境：保留 window.print 回退（WebView 里不会走到这里） */
    var w = window.open('', '_blank');
    if (!w) { U.toast('当前环境不支持打印，请改用 Excel / CSV 导出', 'err'); return; }
    w.document.write(html); w.document.close();
    setTimeout(function () { try { w.print(); } catch (e) {} }, 300);
  }

  function exportXlsx() {
    if (!exportCtx) return;
    try {
      var bytes = GZ.xlsx.build([{ name: '结算单', rows: exportRows(exportCtx) }]);
      downloadFile(fileBase(exportCtx) + '.xlsx', new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } catch (e) { U.toast('Excel 导出失败：' + e.message, 'err'); }
  }

  function exportCsv() {
    if (!exportCtx) return;
    try {
      var rows = exportRows(exportCtx);
      var csv = '\ufeff' + rows.map(function (r) {
        return r.map(function (c) {
          var s = c == null ? '' : String(c);
          return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        }).join(',');
      }).join('\r\n');
      downloadFile(fileBase(exportCtx) + '.csv', new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    } catch (e) { U.toast('CSV 导出失败：' + e.message, 'err'); }
  }

  GZ.onPrintFail = function () { U.toast('打印服务不可用，请改用 Excel / CSV 导出', 'err'); };

  GZ.action('print-settlement', function (el) {
    var st = GZ.store.stl(el.getAttribute('data-arg'));
    if (!st) { U.toast('结算单不存在', 'err'); return; }
    var v = GZ.domain.settlementView(st);
    exportCtx = { v: v, p: GZ.store.proj(v.project_id), party: GZ.store.party(v.party_id), serial: serialOf(st) };
    var opt = function (key, title, sub) {
      return '<button class="btn btn--ghost" type="button" data-sheet-act="' + key + '" ' +
        'style="justify-content:flex-start;text-align:left;display:block;padding:12px 14px">' +
        '<b style="display:block">' + title + '</b><span class="t11 muted">' + sub + '</span></button>';
    };
    U.sheet({
      title: '导出结算单',
      desc: 'PDF 走系统打印（可另存为 PDF）；Excel / CSV 直接保存到下载目录。',
      body: '<div style="display:grid;gap:8px;margin-top:14px">' +
        opt('pdf', '打印 / 另存为 PDF', 'A4 排版，含明细、合计与已付/待付') +
        opt('xlsx', '导出 Excel', '.xlsx，一行一项，可直接对账') +
        opt('csv', '导出 CSV', 'UTF-8，Excel / WPS 可直接打开') +
        '</div>',
      actions: [{ key: 'no', label: '取消', cls: 'btn--ghost', run: function () {} }],
      onAction: function (key) {
        if (key === 'pdf') printReceipt();
        else if (key === 'xlsx') exportXlsx();
        else if (key === 'csv') exportCsv();
      }
    });
  });
})(window);
