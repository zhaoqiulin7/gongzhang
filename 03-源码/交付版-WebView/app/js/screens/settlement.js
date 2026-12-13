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

      html += '<main class="main main--withdock" style="padding-bottom:calc(120px + var(--safe-bottom))">';
      html += '<section class="card"><div class="sc-head"><div class="sc-party">' + GZ.esc(party ? party.name : '项目负责人') +
        U.badge((party && party.trade_id) ? '泥工' : '项目负责人', 'b-neutral') + '</div>' +
        '<div class="sc-sub">' + GZ.esc(p ? p.name.split(' ').slice(0, 2).join(' ') : '') + ' · 建单 ' + v.issued_on + '</div></div>' +
        '<div class="sc-meta"><div><div class="k">单据编号</div><div class="v">' + GZ.esc(serialOf(st)) + '</div></div>' +
        '<div><div class="k">明细</div><div class="v">' + v.lineCount + ' 项 · ' + v.zoneCount + ' 区域</div></div>' +
        '<div><div class="k">已付</div><div class="v">' + GZ.yuan(v.paid) + '</div></div></div>' +
        '<div class="sc-prog"><div class="l"><span>付款进度</span><span class="num">' +
        (v.total_cents ? Math.round(v.paid / v.total_cents * 100) : 0) + '%</span></div>' +
        '<div class="bar"><i style="width:' + (v.total_cents ? Math.min(v.paid / v.total_cents * 100, 100) : 0) + '%"></i></div></div></section>';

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
          : '已确认的结算单明细已锁定。未付款可「撤销确认」再改；付款后金额不可改。') + '</div>';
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
    if (!st) return;
    var v = GZ.domain.settlementView(st);
    /* FIN-02：已有付款时撤销确认会让未付余额从成本与应付里消失；先禁止，红冲另做。 */
    if (v.paid > 0) {
      U.toast('已有付款，不能撤销确认；未付余额会从应付中消失', 'err');
      return;
    }
    U.confirm({ title: '撤销确认？', desc: '撤销后结算单回到草稿，可修改明细；尚未付款，不影响余额与成本。', ok: '撤销确认' }).then(function (ok) {
      if (!ok) return;
      st.status = 'DRAFT';
      GZ.store.save(); U.toast('已撤销确认，回到草稿'); GZ.reload();
    });
  });

  /* GZ-RB-041：WebView 内 window.open / window.print 均不可用（静默失败）。
     改为「导出结算单」：PDF 走原生 PrintManager（系统打印对话框可另存为 PDF），
     Excel / CSV 走文件桥保存，三条出口都有可见反馈。 */
  var exportCtx = null;

  function pdfVersion() {
    try {
      if (window.AndroidBridge && AndroidBridge.appVersion) return AndroidBridge.appVersion();
    } catch (e) {}
    return GZ.VERSION;
  }
  function nowStamp() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* GZ-RB-042：A4 分页，每页都带页眉（左上导出时间 / 居中 工账APP + 版本 / 右上页码），
     最后一页在页脚区显示签名栏。整页高度固定，避免 WebView 分页把表格切断。 */
  var ROWS_PER_PAGE = 28;
  function receiptPages(c) {
    var v = c.v, p = c.p, party = c.party;
    var ver = pdfVersion(), stamp = nowStamp();
    var rows = v.lines.slice();
    var chunks = [];
    for (var i = 0; i < rows.length; i += ROWS_PER_PAGE) chunks.push(rows.slice(i, i + ROWS_PER_PAGE));
    if (!chunks.length) chunks.push([]);
    var total = chunks.length;
    var head = function (idx) {
      return '<div class="ph"><span class="l">导出时间 ' + GZ.esc(stamp) + '</span>' +
        '<span class="c">工账APP <small>v' + GZ.esc(ver) + '</small></span>' +
        '<span class="r">第 ' + idx + ' / ' + total + ' 页</span></div>' +
        '<h1>' + GZ.esc(party ? party.name : '') + ' 结算单</h1>' +
        '<div class="hd">单据号：' + GZ.esc(c.serial) + '</div>' +
        '<div class="hd">' + GZ.esc(p ? p.name : '') + ' · 建单 ' + v.issued_on + ' · 共 ' + v.lineCount + ' 项</div>';
    };
    var tableHead = '<table><thead><tr><th>施工项目</th><th>数量</th><th>单价</th><th>小计</th></tr></thead><tbody>';
    var css = 'html,body{margin:0;padding:0;background:#fff}' +
      '.pg{width:794px;height:1123px;box-sizing:border-box;padding:34px 48px 30px;position:relative;' +
      'overflow:hidden;font:12px/1.5 "Microsoft YaHei",sans-serif;color:#23302A}' +
      '.ph{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;font-size:10px;color:#555;' +
      'border-bottom:1px solid #cfd8d2;padding-bottom:7px;margin-bottom:12px}' +
      '.ph .c{font-weight:700;font-size:12px;color:#1E4A38;text-align:center;white-space:nowrap}' +
      '.ph .c small{font-weight:600;font-size:10px;color:#555}' +
      '.ph .l{text-align:left}.ph .r{text-align:right}' +
      'h1{font-size:19px;margin:0 0 2px}.hd{font-size:10.5px;color:#555;margin:1px 0}' +
      'table{width:100%;border-collapse:collapse;margin-top:10px;font-size:10.5px}' +
      'th,td{border-bottom:1px solid #dfe5e1;padding:5px 6px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      'td:nth-child(n+2),th:nth-child(n+2){text-align:right}' +
      '.t{display:flex;justify-content:space-between;margin-top:8px;font-weight:700;font-size:11px}' +
      '.sign{position:absolute;left:48px;right:48px;bottom:44px;border-top:1px solid #cfd8d2;padding-top:10px;font-size:10.5px;color:#444}' +
      '.sign div{margin:18px 0 0;display:flex;justify-content:space-between}' +
      '.ft{position:absolute;left:48px;right:48px;bottom:20px;font-size:9px;color:#888;display:flex;justify-content:space-between}' +
      '.ft .c{text-align:center}';
    return chunks.map(function (chunk, pi) {
      var last = pi === total - 1;
      var body = '<section class="pg">' + head(pi + 1) + tableHead +
        chunk.map(function (l) {
          return '<tr><td>' + GZ.esc(l.name) + '（' + l.unit + '）</td><td>' + (l.qty_milli / 1000) + '</td><td>' +
            (l.unit_price_cents / 100) + '</td><td>' + GZ.money(l.amount_cents) + '</td></tr>';
        }).join('') + '</tbody></table>';
      if (last) {
        body += '<div class="t"><span>合计</span><span>¥' + GZ.money(v.total_cents) + '</span></div>' +
          '<div class="t"><span>已付</span><span>¥' + GZ.money(v.paid) + '</span></div>' +
          '<div class="t"><span>待付</span><span>¥' + GZ.money(v.unpaid) + '</span></div>' +
          '<div class="sign"><div><span>施工方签字：____________________</span><span>日期：______年____月____日</span></div>' +
          '<div><span>业主/负责人签字：________________</span><span>日期：______年____月____日</span></div></div>';
      }
      body += '<div class="ft"><span>工账 GONGZHANG · 单价写入时已存快照</span>' +
        '<span class="c">' + GZ.esc(party ? party.name : '') + '</span>' +
        '<span>第 ' + (pi + 1) + ' / ' + total + ' 页</span></div></section>';
      return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=794"><title>' + GZ.esc(c.serial) + '</title>' +
        '<style>' + css + '</style></head><body>' + body + '</body></html>';
    });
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

  function toBase64(blob) {
    return blob.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf), bin = '', step = 0x8000;
      for (var i = 0; i < bytes.length; i += step) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
      }
      return btoa(bin);
    });
  }

  function downloadFile(name, blob) {
    if (window.AndroidBridge && window.AndroidBridge.saveFile && blob.arrayBuffer) {
      toBase64(blob).then(function (b64) {
        window.AndroidBridge.saveFile(name, b64, blob.type || 'application/octet-stream');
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

  /* GZ-RB-043：优先分享（微信/QQ/短信等由系统选择器列出）；无分享能力时回退保存 */
  function shareOrSave(name, blob) {
    if (window.AndroidBridge && window.AndroidBridge.shareFile && blob.arrayBuffer) {
      toBase64(blob).then(function (b64) {
        var ok = false;
        try { ok = window.AndroidBridge.shareFile(name, b64, blob.type || 'application/octet-stream'); } catch (e) {}
        if (ok) U.toast('已打开分享：' + name);
        else downloadFile(name, blob);
      });
      return;
    }
    downloadFile(name, blob);
  }

  function printReceipt() {
    if (!exportCtx) return;
    var docs = receiptPages(exportCtx);
    var name = fileBase(exportCtx) + '.pdf';
    if (window.AndroidBridge && window.AndroidBridge.sharePdf) {
      try {
        U.toast('正在生成 PDF…');
        var ok = window.AndroidBridge.sharePdf(docs.join('\u0001'), name, docs.length);
        if (!ok) U.toast('分享服务不可用', 'err');
      } catch (e) { U.toast('PDF 生成失败：' + e.message, 'err'); }
      return;
    }
    if (window.AndroidBridge && window.AndroidBridge.savePdf) {
      try {
        var ok2 = window.AndroidBridge.savePdf(docs.join('\u0001'), name, docs.length);
        if (!ok2) U.toast('PDF 服务不可用', 'err');
      } catch (e) { U.toast('PDF 导出失败：' + e.message, 'err'); }
      return;
    }
    /* 浏览器预览环境：无原生桥时退回打印对话框 */
    var w = window.open('', '_blank');
    if (!w) { U.toast('当前环境不支持 PDF 导出', 'err'); return; }
    var merged = docs.map(function (h) {
      return h.replace(/^[\s\S]*<body>/, '').replace(/<\/body>[\s\S]*$/, '');
    }).join('');
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><style>' +
      '.pg{page-break-after:always}.pg:last-child{page-break-after:auto}</style></head><body>' + merged + '</body></html>');
    w.document.close();
    setTimeout(function () { try { w.print(); } catch (e) {} }, 300);
  }

  function exportXlsx() {
    if (!exportCtx) return;
    try {
      var bytes = GZ.xlsx.build([{ name: '结算单', rows: exportRows(exportCtx) }]);
      shareOrSave(fileBase(exportCtx) + '.xlsx', new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } catch (e) { U.toast('Excel 生成失败：' + e.message, 'err'); }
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
      shareOrSave(fileBase(exportCtx) + '.csv', new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    } catch (e) { U.toast('CSV 生成失败：' + e.message, 'err'); }
  }

  GZ.onPdfShared = function () { U.toast('已打开分享，可发送到微信 / QQ / 短信'); };
  GZ.onPdfSaved = function (path) { U.toast('PDF 已保存到 ' + path); };
  GZ.onPdfFail = function (msg) { U.toast('PDF 生成失败：' + msg, 'err'); };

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
      desc: '生成后打开系统分享，可发送到微信、QQ、短信等；PDF 含页眉、页码与末页签名栏。',
      body: '<div style="display:grid;gap:8px;margin-top:14px">' +
        opt('pdf', '导出并分享 PDF', 'A4 分页，每页页眉，最后一页带签名栏；图片式排版，文字不可复制') +
        opt('xlsx', '导出并分享 Excel', '.xlsx，一行一项，可直接对账') +
        opt('csv', '导出并分享 CSV', 'UTF-8，Excel / WPS 可直接打开') +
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
