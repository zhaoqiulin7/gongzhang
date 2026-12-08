/* 结算单 · 单据头 / 47 行明细 / 付款记录 / 确认与付款闭环 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  var expanded = false;

  GZ.screen('settlement', {
    render: function (ctx) {
      /* GZ-RB-012 不再兜底到种子单 st1；无 id 即视为不存在。回滚：恢复 ctx.seg[1] || 'st1' */
      var st = ctx.seg[1] ? GZ.store.stl(ctx.seg[1]) : null;
      if (!st) return { html: U.top({ title: '结算单不存在', back: true }) + '<main class="main"><div class="card">' + U.empty('snaps', '记录不存在或已删除', '请从项目详情进入该项目的结算单', U.btn('返回项目', { href: '#/projects', primary: true })) + '</div></main>' };
      var v = GZ.domain.settlementView(st);
  function serialOf(x) { return x.serial_no || ('JS-' + String(x.issued_on || '').replace(/-/g, '') + '-' + String(x.id || '').slice(-4).toUpperCase()); }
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
            U.ic('export', 'ic--18') + '打印结算单</button></div>'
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

  GZ.action('print-settlement', function (el) {
    var v = GZ.domain.settlementView(GZ.store.stl(el.getAttribute('data-arg')));
    if (!v) return;
    var p = GZ.store.proj(v.project_id), party = GZ.store.party(v.party_id);
    var w = window.open('', '_blank');
    if (!w) { U.toast('当前环境不支持打印，可先导出备份', 'err'); return; }
    w.document.write('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>结算单</title>' +
      '<style>body{font-family:"Microsoft YaHei",sans-serif;max-width:720px;margin:32px auto;color:#23302A}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin-top:16px;font-size:12px}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left}td:nth-child(n+2),th:nth-child(n+2){text-align:right}.t{display:flex;justify-content:space-between;margin-top:24px;font-weight:700}</style></head><body>' +
      '<h1>' + GZ.esc(party ? party.name : '') + ' 结算单</h1>' +
      '<p>' + GZ.esc(p ? p.name : '') + ' · 建单 ' + v.issued_on + ' · 共 ' + v.lineCount + ' 项</p>' +
      '<table><thead><tr><th>施工项目</th><th>数量</th><th>单价</th><th>小计</th></tr></thead><tbody>' +
      v.lines.map(function (l) {
        return '<tr><td>' + GZ.esc(l.name) + '（' + l.unit + '）</td><td>' + (l.qty_milli / 1000) + '</td><td>' +
          (l.unit_price_cents / 100) + '</td><td>' + GZ.money(l.amount_cents) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="t"><span>合计</span><span>¥' + GZ.money(v.total_cents) + '</span></div>' +
      '<div class="t"><span>已付</span><span>¥' + GZ.money(v.paid) + '</span></div>' +
      '<div class="t"><span>待付</span><span>¥' + GZ.money(v.unpaid) + '</span></div>' +
      '<p style="margin-top:32px;font-size:11px;color:#666">工账 GONGZHANG · 单价写入时已存快照</p></body></html>');
    w.document.close();
    setTimeout(function () { w.print(); }, 300);
  });
})(window);
