/* 节点款管理 · 分期 / 配平 / 完工状态 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  GZ.screen('project-nodes', {
    render: function (ctx) {
      var p = GZ.store.proj(ctx.seg[1]);
      if (!p) return { html: U.top({ title: '项目不存在', back: true }) + '<main class="main"><div class="card">' + U.empty('project', '记录不存在或已删除', '', U.btn('返回项目列表', { href: '#/projects', primary: true })) + '</div></main>' };
      var nodes = GZ.domain.projectNodeViews(p.id);
      var sumAmount = nodes.reduce(function (s, n) { return s + n.amount_cents; }, 0);
      var received = nodes.reduce(function (s, n) { return s + n.received; }, 0);
      var unreceived = nodes.reduce(function (s, n) { return s + n.unreceived; }, 0);
      var done = nodes.filter(function (n) { return n.state === 'DONE'; }).length;
      var empty = nodes.length === 0;
      var balanced = sumAmount === p.contract_cents;

      var html = U.top({
        title: '节点款', back: true, badge: { text: nodes.length + ' 期', cls: 'b-neutral' },
        right: '<button class="btn btn--sm btn--ghost" type="button" data-act="adjust-ratios" data-arg="' + p.id + '">' + U.ic('gear','ic--14') + '调整比例</button>'
      });
      html += '<main class="main" style="padding-bottom:calc(24px + var(--safe-bottom))"><div class="only-data">' +
        '<section class="card"><div class="hero"><div class="pj-name">' + GZ.esc(p.name) + '</div>' +
        '<div class="pj-s">合同 ' + GZ.money0(p.contract_cents) + ' · ' + nodes.length + ' 期合计 ' + GZ.money0(sumAmount) +
        (balanced ? '（已配平）' : '（差 ' + GZ.money0(p.contract_cents - sumAmount) + '）') + '</div>' +
        '<div class="sums"><div><div class="k">已收</div><div class="v plus">¥' + GZ.money0(received) + '</div></div>' +
        '<div><div class="k">待收</div><div class="v minus">¥' + GZ.money0(unreceived) + '</div></div>' +
        '<div><div class="k">已完成</div><div class="v">' + done + ' / ' + nodes.length + '</div></div></div></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)">' + nodes.map(function (n) {
        var badge = n.paid ? U.badge('已收款', 'b-ok') : (n.received > 0 ? U.badge('待收 ' + GZ.money0(n.unreceived), 'b-warn') : U.badge('待收款', 'b-warn'));
        var stateText = n.state === 'DONE' ? '完工 ' + GZ.md(n.completed_on || n.due_on) :
          n.state === 'IN_PROGRESS' ? '进行中' : '未开始';
        return '<div class="nd' + (n.state === 'DONE' ? ' done' : '') + '" data-act="node-menu" data-arg="' + n.id + '">' +
          '<span class="no">' + (n.state === 'DONE' ? U.ic('check', 'ic--14') : n.seq) + '</span>' +
          '<div class="b"><div class="t">' + GZ.esc(n.name) + '<span class="badge b-neutral">' + (n.ratio_bp / 100) + '%</span></div>' +
          '<div class="s">约定 ' + GZ.md(n.due_on) + ' · ' + stateText + (n.received > 0 && !n.paid ? ' · 部分收款' : '') + '</div></div>' +
          '<div class="r"><div class="amt">¥' + GZ.money0(n.amount_cents) + '</div>' + badge + '</div></div>';
      }).join('') +
        '<button class="addrow" type="button" data-act="add-node" data-arg="' + p.id + '">' + U.ic('plus', 'ic--16') + '新增一期</button>' +
        '</section>' +
        '<p class="t11 muted" style="padding:var(--s3) 0 0;line-height:1.75">比例合计必须 100%，取整尾差补到最后一期；也可以直接按金额填，合计必须等于合同额。<br>' +
        '「完工」与「收款」是两件事：完工改状态，收款由挂在节点上的收入流水自动累计。</p></div>';

      html += '<section class="only-empty"><div class="card" style="margin-top:var(--s4)">' +
        U.empty('snaps', '还没有节点款计划', '按施工阶段把合同额拆成几期，到期提醒与待收金额会自动算出来。',
          U.btn('添加第一期', { act: 'add-node', arg: p.id, primary: true, icon: 'plus' })) + '</div></section>';
      html += '</main>';
      return { html: html, state: empty ? 'empty' : 'default', title: '节点款' };
    }
  });

  GZ.action('node-menu', function (el) {
    var n = GZ.store.node(el.getAttribute('data-arg'));
    if (!n) return;
    U.sheet({
      title: n.name,
      desc: '约定 ' + n.due_on + ' · 应收 ¥' + GZ.money0(n.amount_cents) + ' · 已收 ¥' + GZ.money0(GZ.domain.nodeView(n).received),
      actions: [
        { key: 'done', label: n.state === 'DONE' ? '退回未开始' : '标记完工', cls: 'ok', run: function () {
          n.state = n.state === 'DONE' ? 'PLANNED' : 'DONE';
          n.completed_on = n.state === 'DONE' ? GZ.store.today() : null;
          if (n.state === 'DONE' && !n.completed_on) n.completed_on = GZ.store.today();
          GZ.store.save(); GZ.reload();
        } },
        { key: 'ratio', label: '改比例', cls: 'btn--ghost', run: function () {
          U.prompt({ title: '第 ' + n.seq + ' 期比例（%）', value: String(n.ratio_bp / 100) }).then(function (v) {
            if (v == null) return;
            var r = parseFloat(v);
            if (!(r > 0 && r <= 100)) { U.toast('比例需在 0–100 之间', 'err'); return; }
            var p = GZ.store.proj(n.project_id);
            var nodes = GZ.store.get().nodes.filter(function (x) { return x.project_id === n.project_id; }).sort(function (a, b) { return a.seq - b.seq; });
            var others = nodes.filter(function (x) { return x.id !== n.id; }).reduce(function (s, x) { return s + x.ratio_bp; }, 0);
            if (others + r * 100 > 10000) { U.toast('比例合计超过 100%', 'err'); return; }
            n.ratio_bp = Math.round(r * 100);
            n.amount_cents = Math.round(p.contract_cents * n.ratio_bp / 10000);
            GZ.store.save(); GZ.reload();
          });
        } },
        { key: 'del', label: '删除这一期', cls: 'danger', run: function () {
          /* GZ-RB-009 删除后按剩余比例重新配平到 100%，并重算金额；回滚：恢复直接 filter 的旧实现 */
          U.confirm({ title: '删除这一期？', desc: '删除后其余各期比例会自动重新配平到 100%。', ok: '删除' }).then(function (ok) {
            if (!ok) return;
            var db = GZ.store.get();
            db.nodes = db.nodes.filter(function (x) { return x.id !== n.id; });
            var rest = db.nodes.filter(function (x) { return x.project_id === n.project_id; }).sort(function (a, b) { return a.seq - b.seq; });
            var sum = rest.reduce(function (s, x) { return s + (x.ratio_bp || 0); }, 0);
            if (rest.length && sum > 0) {
              var acc = 0;
              rest.forEach(function (x, i) {
                x.ratio_bp = i === rest.length - 1 ? 10000 - acc : Math.round((x.ratio_bp || 0) * 10000 / sum);
                acc += x.ratio_bp;
                x.amount_cents = Math.round((GZ.store.proj(x.project_id).contract_cents || 0) * x.ratio_bp / 10000);
              });
            }
            GZ.store.save(); GZ.reload();
          });
        } }
      ]
    });
  });

  GZ.action('add-node', function (el) {
    var p = GZ.store.proj(el.getAttribute('data-arg'));
    if (!p) return;
    var nodes = GZ.domain.projectNodes(p.id);
    if (nodes.length >= 10) { U.toast('最多 10 期', 'err'); return; }
    U.prompt({ title: '新增一期', desc: '填写本期名称', placeholder: '例如：竣工验收款', value: '' }).then(function (name) {
      if (!name) return;
      var seq = nodes.length + 1;
      GZ.store.get().nodes.push({
        id: GZ.uid('n'), project_id: p.id, seq: seq, name: name, short: name.slice(0, 4),
        ratio_bp: 0, amount_cents: 0, due_on: p.planned_end_on, state: 'PLANNED', completed_on: null
      });
      GZ.store.save();
      U.toast('已新增第 ' + seq + ' 期，请调整比例');
      GZ.reload();
    });
  });

  GZ.action('adjust-ratios', function (el) {
    var p = GZ.store.proj(el.getAttribute('data-arg'));
    var nodes = GZ.domain.projectNodes(p.id);
    if (!nodes.length) return;
    var body = '<div class="ratio-editor" data-pid="' + p.id + '">' +
      '<div class="ratio-sum">合计 <b id="ratio-total">100%</b><span>合同 ' + GZ.money0(p.contract_cents) + '</span></div>' +
      '<div class="ratio-list">' + nodes.map(function (n) {
        return '<div class="ratio-row" data-nid="' + n.id + '" data-orig="' + (n.ratio_bp / 100) + '">' +
          '<div class="rh"><b>' + n.seq + '. ' + GZ.esc(n.name) + '</b><span class="rv">' + (n.ratio_bp / 100) + '%</span></div>' +
          '<input type="range" min="0" max="100" step="1" value="' + (n.ratio_bp / 100) + '" data-ratio oninput="GZ.ratioSlide(this)">' +
          '<div class="ra">¥' + GZ.money0(n.amount_cents) + '</div></div>';
      }).join('') + '</div>' +
      '<div class="ratio-presets"><button type="button" data-act="ratio-even">平均分配</button>' +
      '<button type="button" data-act="ratio-reset">恢复原比例</button></div></div>';
    U.sheet({
      title: '调整节点比例',
      desc: '拖动滑块即可，合计自动保持 100%，不用自己算',
      body: body,
      actions: [
        { key: 'cancel', label: '取消', cls: 'btn--ghost' },
        { key: 'save', label: '保存比例', cls: 'ok', run: saveRatios }
      ]
    });
  });

  function ratioRows() { return Array.prototype.slice.call(document.querySelectorAll('.ratio-editor .ratio-row')); }
  function paintRatio() {
    var rows = ratioRows();
    var total = rows.reduce(function (s, r) { return s + parseFloat(r.querySelector('[data-ratio]').value || 0); }, 0);
    var el = document.getElementById('ratio-total');
    if (el) el.textContent = Math.round(total) + '%';
    rows.forEach(function (r) {
      var v = parseFloat(r.querySelector('[data-ratio]').value || 0);
      r.querySelector('.rv').textContent = Math.round(v) + '%';
      var p = GZ.store.proj(r.closest('.ratio-editor').getAttribute('data-pid'));
      r.querySelector('.ra').textContent = '¥' + GZ.money0(Math.round((p.contract_cents || 0) * v / 100));
    });
  }
  function redistribute(changed) {
    var rows = ratioRows();
    var input = changed.querySelector('[data-ratio]');
    var v = Math.round(parseFloat(input.value) || 0);
    input.value = v;
    var others = rows.filter(function (r) { return r !== changed; });
    var remain = Math.max(0, 100 - v);
    var oldSum = others.reduce(function (s, r) { return s + parseFloat(r.querySelector('[data-ratio]').value || 0); }, 0);
    var acc = 0;
    others.forEach(function (r, i) {
      var x = i === others.length - 1 ? remain - acc : Math.round(remain * (oldSum ? parseFloat(r.querySelector('[data-ratio]').value) / oldSum : 1 / others.length));
      x = Math.max(0, Math.min(remain, x));
      r.querySelector('[data-ratio]').value = x;
      acc += x;
    });
    paintRatio();
  }
  GZ.ratioSlide = function (el) { redistribute(el.closest('.ratio-row')); };
  GZ.action('ratio-even', function () {
    var rows = ratioRows(); if (!rows.length) return;
    var base = Math.floor(100 / rows.length), rem = 100 - base * rows.length;
    rows.forEach(function (r, i) { r.querySelector('[data-ratio]').value = base + (i < rem ? 1 : 0); });
    paintRatio();
  });
  GZ.action('ratio-reset', function () {
    ratioRows().forEach(function (r) { r.querySelector('[data-ratio]').value = r.getAttribute('data-orig') || 0; });
    paintRatio();
  });
  function saveRatios() {
    var ed = document.querySelector('.ratio-editor'); if (!ed) return;
    var p = GZ.store.proj(ed.getAttribute('data-pid'));
    var rows = ratioRows();
    var vals = rows.map(function (r) { return Math.round(parseFloat(r.querySelector('[data-ratio]').value) || 0); });
    var sum = vals.reduce(function (a, b) { return a + b; }, 0);
    if (sum !== 100) { U.toast('比例合计需为 100%，当前 ' + sum + '%', 'err'); return; }
    var acc = 0, amtAcc = 0;
    rows.forEach(function (r, i) {
      var n = GZ.store.node(r.getAttribute('data-nid'));
      var bp = vals[i] * 100;
      n.ratio_bp = bp;
      var amt = i === rows.length - 1 ? p.contract_cents - amtAcc : Math.round(p.contract_cents * bp / 10000);
      n.amount_cents = amt;
      amtAcc += amt;
      acc += bp;
    });
    GZ.store.save(); GZ.reload(); U.toast('节点比例已配平');
  }
})(window);

