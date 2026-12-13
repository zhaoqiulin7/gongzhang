/* 流水详情 · 金额 / 核账开关 / 单据字段 / 凭证 / 删除与编辑 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  GZ.screen('txn', {
    render: function (ctx) {
      var t = GZ.store.txn(ctx.seg[1]);
      if (!t) return { html: U.top({ title: '流水不存在', back: true }) + '<main class="main"><div class="card">' + U.empty('book', '记录不存在或已删除', '可能已移入回收站。', U.btn('返回流水', { href: '#/ledger', primary: true })) + '</div></main>' };
      var c = GZ.store.cat(t.category_id) || {};
      var p = GZ.store.proj(t.project_id);
      var party = GZ.store.party(t.party_id);
      var acc = GZ.store.acc(t.account_id);
      var to = GZ.store.acc(t.to_account_id);
      var isExp = t.type === 'EXPENSE', isInc = t.type === 'INCOME', isTr = t.type === 'TRANSFER';
      var typeText = isExp ? '支出' : isInc ? '收入' : '调账';
      var sign = isExp ? '-' : isInc ? '+' : '';
      var stateText = t.type === 'TRANSFER' ? '调账' :
        (t.review_state === 'PENDING' ? '待确认' : t.settle_state === 'SETTLED' ? '已结清' : '未结清');
      var stateCls = t.type === 'TRANSFER' ? 'b-transfer' : t.review_state === 'PENDING' ? 'b-warn' : t.settle_state === 'SETTLED' ? 'b-ok' : 'b-warn';

      /* GZ-RB-006 移除鸡肋的分享入口；回滚：恢复上一提交中带 data-act="txn-share" 的 U.top 调用与动作 */
      var atts = GZ.attList(t);
      if (!atts.length && t.id === 't16') atts = [{ ref: 'assets/img/voucher-1.jpg', thumb: 'assets/img/voucher-1.jpg' }];
      var html = U.top({ title: '流水详情', back: true });
      html += '<main class="main main--withdock">';

      html += '<section class="card"><div class="amtcard"><div class="ac-top">' +
        '<span class="badge ' + (isExp ? 'b-accent' : isInc ? 'b-ok' : 'b-transfer') + ' b-lg">' + typeText + '</span>' +
        '<span class="ac-cat">' + GZ.esc(c.name || '') + '</span>' +
        '<span class="badge b-neutral" style="margin-left:auto">' + (isTr ? '账户调账' : (t.counted_in_balance ? '计入余额' : '不计余额')) + '</span>' +
        '<span class="badge ' + stateCls + '">' + stateText + '</span></div>' +
        '<div class="ac-k">交易金额</div>' +
        '<div class="ac-v ' + (isExp ? 'minus' : isInc ? 'plus' : '') + '">' + sign + GZ.yuan(t.amount_cents) + '</div>' +
        '<div class="ac-foot"><span>发生日期 <span class="num">' + t.occurred_on + '</span></span>' +
        '<span style="margin-left:auto">单号 <span class="num">' + GZ.esc(t.serial_no) + '</span></span></div></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd">' +
        '<h2>' + U.ic('check', 'ic--18') + '现场核账与结算控制</h2><span class="r">优化不改账 · 实时联动</span></div>' +
        (isTr ? '' : '<div class="ckrow"><div class="b"><div class="t">确认计入现金余额 <span class="badge ' +
        (t.counted_in_balance ? 'b-ok' : 'b-warn') + '">' + (t.counted_in_balance ? '已计入' : '不计入') + '</span></div>' +
        '<div class="s">计入后参与余额、月结与对账待办；关闭则该笔只留档，不进任何合计</div></div>' +
        '<button type="button" class="switch ' + (t.counted_in_balance ? 'switch--on' : '') + '" data-act="toggle-counted" data-arg="' + t.id +
        '" role="switch" aria-checked="' + !!t.counted_in_balance + '" aria-label="确认计入现金余额" style="margin-top:2px"></button></div>') +
        (isTr ? '' : '<div class="ckrow"><div class="b"><div class="t">往来款结清状态 <span class="badge ' + stateCls + '">' +
          (t.review_state === 'PENDING' ? '待确认' : t.settle_state === 'SETTLED' ? '已结清' : '未结清待对账') + '</span></div>' +
          '<div class="s">' + (t.settle_state === 'SETTLED' ? '资金已结清，不再进入对账待办' : '计入对账单［未结应收 / 应付］，可在对账页批量处理') + '</div></div>' +
          (t.settle_state === 'SETTLED'
            ? '<button class="btn btn--sm btn--ghost" type="button" data-act="unsettle" data-arg="' + t.id + '" style="margin-top:2px;flex-shrink:0">反结清</button>'
            : '<button class="btn btn--sm btn--accent" type="button" data-act="settle-now" data-arg="' + t.id + '" style="margin-top:2px;flex-shrink:0">立即结清</button>') +
          '</div>') +
        '</section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd">' +
        '<h2>' + U.ic('e-book', 'ic--18') + '单据明细字段</h2><span class="r">建单 ' + GZ.nowText(new Date(t.created_at || Date.now())).slice(0, 16) + '</span></div>' +
        '<div class="card-bd--flush">' +
        kv('tab-me', '往来对象', (party ? GZ.esc(party.name) + U.badge(party.type === 'WORKER' ? '工人' : party.type === 'CREW' ? '项目负责人' : party.type === 'SUPPLIER' ? '供应商' : '业主', 'b-neutral') : '—')) +
        kv('copy', '收支分类', GZ.esc(c.name || '')) +
        kv('export', isTr ? '转出账户' : '结算账户', GZ.esc(acc ? acc.name : '—') + (isTr ? ' → ' + GZ.esc(to ? to.name : '') : '')) +
        (p ? '<a class="kv" href="#/project/' + p.id + '"><span class="k">' + U.ic('e-project', 'ic--16') + '归属项目</span>' +
          '<span class="v" style="color:var(--link)">' + GZ.esc(p.name) + U.ic('chr-s', 'ic--16') + '</span></a>' : kv('e-project', '归属项目', '未归属项目')) +
        (t.settlement_id ? '<a class="kv" href="#/settlement/' + t.settlement_id + '"><span class="k">' + U.ic('e-book', 'ic--16') + '关联结算单</span>' +
          '<span class="v" style="color:var(--link)">JS-20250420' + U.ic('chr-s', 'ic--16') + '</span></a>' : '') +
        (isTr ? '' : kv('e-cal', '约定结算日', t.due_on || '—')) +
        kv('check', '经手人', GZ.esc(t.handler_name || '陈工长')) +
        '</div><div style="padding-top:var(--s3)"><div style="padding:0 var(--s4);font-size:var(--t-11);color:var(--muted);font-weight:600;margin-bottom:5px">备注与施工说明</div>' +
        '<div class="note-box">' + GZ.esc(t.note || '（无备注）') + '</div></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd">' +
        '<h2>' + U.ic('camera', 'ic--18') + '单据凭证照片</h2><button class="linkbtn" type="button" data-act="view-txn-voucher" data-arg="' + t.id + '">全屏比对' + U.ic('chr-s', 'ic--14') + '</button></div>' +
        '<div style="padding:0 var(--s4) var(--s4)">' + (atts.length
          ? '<div class="vouch-grid vouch-grid--detail">' + atts.map(function (a, i) {
              var src = a.thumb || (/^(data:|assets\/)/.test(a.ref || '') ? a.ref : 'assets/img/voucher-1.jpg');
              return '<button class="vouch-mini" type="button" data-act="view-txn-voucher" data-arg="' + t.id + '" data-idx="' + i + '"><img src="' + src + '" alt="凭证 ' + (i + 1) + '"></button>';
            }).join('') + '</div><div class="vtag" style="margin-top:8px">现场纸质单据留底 · ' + atts.length + ' 份 · 点击查看原图</div>'
          : '<a class="vouch vouch--empty" href="#/entry?edit=' + t.id + '">暂无凭证 · 点击补拍</a>') +
        '</div></section>';

      html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0 var(--s1)">修改流水不影响已生成的快照 · 可在回收站 30 天内恢复</p>';
      html += '</main><div class="dock"><div class="actionbar">' +
        '<a class="btn btn--ghost" href="#/entry?from=' + t.id + '">' + U.ic('copy', 'ic--18') + '复制为草稿</a>' +
        '<a class="btn btn--primary" href="#/entry?edit=' + t.id + '">' + U.ic('edit', 'ic--18') + '编辑</a>' +
        '<button class="btn btn--ghost btn--icon" type="button" data-act="txn-del" data-arg="' + t.id +
        '" style="color:var(--accent);border-color:transparent" aria-label="删除这笔流水" title="删除">' +
        U.ic('e-clear', 'ic--18') + '</button></div></div>';
      return { html: html, title: '流水详情' };
    }
  });

  function kv(icon, k, v) {
    return '<div class="kv"><span class="k"><i class="ic ic--16 ic-' + icon + '"></i>' + k + '</span>' +
      '<span class="v">' + v + '</span></div>';
  }

  GZ.action('toggle-counted', function (el) {
    var t = GZ.store.txn(el.getAttribute('data-arg'));
    if (!t || t.type === 'TRANSFER') return;
    GZ.store.updateTxn(t.id, { counted_in_balance: t.counted_in_balance ? 0 : 1 });
    GZ.ui.toast(t.counted_in_balance ? '已不计入现金余额' : '已计入现金余额');
    GZ.reload();
  });
  GZ.action('settle-now', function (el) {
    var id = el.getAttribute('data-arg');
    GZ.store.updateTxn(id, { settle_state: 'SETTLED', settled_on: GZ.store.today() });
    GZ.ui.toast('已结清');
    GZ.reload();
  });
  GZ.action('unsettle', function (el) {
    var id = el.getAttribute('data-arg');
    GZ.ui.confirm({ title: '反结清这笔流水？', desc: '反结清后会重新进入对账待办，并写入审计。', ok: '反结清' }).then(function (ok) {
      if (!ok) return;
      GZ.store.updateTxn(id, { settle_state: 'UNSETTLED', settled_on: null });
      GZ.ui.toast('已反结清');
      GZ.reload();
    });
  });
  GZ.action('txn-del', function (el) {
    var id = el.getAttribute('data-arg');
    U.confirm({ title: '移入回收站？', desc: '30 天内可恢复，余额与月结立即重算。', ok: '移入回收站', danger: true }).then(function (ok) {
      if (!ok) return;
      GZ.store.softDeleteTxn(id);
      GZ.ui.toast('已移入回收站 · 30 天内可恢复');
      GZ.go('ledger', true);
    });
  });
})(window);


  GZ.action('view-txn-voucher', function (el) {
    var t = GZ.store.txn(el.getAttribute('data-arg'));
    var list = GZ.attList(t);
    if (!list.length && t && t.id === 't16') list = [{ ref: 'assets/img/voucher-1.jpg' }];
    var idx = parseInt(el.getAttribute('data-idx'), 10) || 0;
    var ref = (list[idx] || list[0] || {}).ref || 'assets/img/voucher-1.jpg';
    GZ.attSrc(ref).then(GZ.ui.viewPhoto).catch(function (e) { GZ.ui.toast(e.message || '凭证打不开', 'err'); });
  });
