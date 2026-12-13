/* 工账 · 现场记事 / 事项详情 / 记事表单（GZ-RB-052）
   与账本的关系：记事可以关联项目，也可以在保存时生成一笔普通流水（txn_id 单向引用）；
   账本金额、月结、对账仍只认 txns，记事不复制、不汇总金额。 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  /* ── 列表 / 详情 ───────────────────────────────── */
  GZ.screen('memo', {
    render: function (ctx) {
      if (ctx.seg[1]) return detail(ctx.seg[1]);
      return list(ctx);
    }
  });

  function list(ctx) {
    var filter = ctx.query.filter || 'all';
    var all = GZ.memo.all();
    var items = GZ.memo.list(filter === 'all' ? null : filter);
    var open = all.filter(function (m) { return m.status !== 'DONE'; }).length;
    var remained = GZ.memo.pendingRemindCount();

    var html = U.top({
      title: '现场记事', back: true,
      sub: '事项与提醒 · 与账目共用本机账本',
      right: '<a class="newbtn" href="#/memo-form">' + U.ic('plus', 'ic--14') + '记一条</a>'
    });
    html += '<main class="main">';
    html += '<div class="chips" style="padding:var(--s3) var(--s4) 0">' +
      chip('#/memo', '全部', all.length, filter === 'all') +
      chip('#/memo?filter=open', '待办', open, filter === 'open') +
      chip('#/memo?filter=remind', '有提醒', GZ.memo.list('remind').length, filter === 'remind') +
      chip('#/memo?filter=done', '已完成', all.length - open, filter === 'done') +
      '</div>';

    /* 系统通知关着 / 精确闹钟没授权：先直说，不然到点只会静默丢掉 */
    var nst = GZ.memo.notifyState();
    if (nst.native && (!nst.ok || !nst.exact) && remained) {
      html += '<section class="card" style="margin:var(--s3) var(--s4) 0"><div class="prow">' +
        '<span class="pi pi--warn">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">' + (nst.ok ? '精确提醒未授权' : '系统通知未开启') + '</div>' +
        '<div class="pr-s">' + (nst.ok ? '系统可能延迟几分钟才响，可在「显示与提醒」里按步骤开启' : '到点只在 App 内弹窗，锁屏收不到通知') + '</div></div>' +
        '<button class="btn btn--sm btn--ghost" type="button" data-act="' +
        (nst.ok ? 'memo-exact-guide' : 'memo-notify-fix') + '">去开启</button></div></section>';
    }

    html += '<div class="sec-hd" style="margin-top:var(--s3)"><div class="sec-t">事项清单' +
      '<span class="n">' + items.length + ' 条</span></div>' +
      '<span class="sec-meta">' + (remained ? remained + ' 个待提醒' : '未设提醒') + '</span></div>';

    if (!items.length) {
      html += '<section><div class="card">' + U.empty('book',
        filter === 'done' ? '还没有已完成的事项' : '还没有记事',
        '把临时事项记下来，可关联项目，也可以顺手生成一笔账；到点由系统通知提醒。',
        U.btn('记第一条事项', { href: '#/memo-form', primary: true, icon: 'plus' })) + '</div></section>';
    } else {
      html += '<section class="card memo-list">' + items.map(rowHTML).join('') + '</section>';
    }

    html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) var(--s5);line-height:1.8">' +
      '记事只在本机保存；到点提醒走系统通知，关闭应用也会提醒（需允许通知）。<br>' +
      '关联的账目会出现在「流水」中，金额只记一次。</p>';
    html += '</main>';
    return { html: html, title: '现场记事' };
  }

  function chip(href, label, n, on) {
    return '<a class="chip' + (on ? ' chip--on' : '') + (n === 0 && label !== '全部' ? ' is-zero' : '') + '" href="' + href + '">' + label +
      '<span class="c num">' + n + '</span></a>';
  }

  function rowHTML(m) {
    var due = GZ.memo.isDue(m);
    var t = GZ.memo.txns(m);
    var proj = m.project_id ? GZ.store.proj(m.project_id) : null;
    var done = m.status === 'DONE';
    var meta = [];
    if (m.remind_ms) meta.push((due ? '已到点 · ' : '') + GZ.memo.fmtRemind(m.remind_ms));
    if (proj) meta.push(proj.short || proj.name);
    return '<div class="memo-row' + (done ? ' memo-row--done' : '') + '">' +
      '<button class="memo-check' + (done ? ' is-on' : '') + '" type="button" role="checkbox" aria-checked="' + done +
        '" data-act="memo-toggle" data-arg="' + GZ.esc(m.id) + '" aria-label="' + (done ? '重新打开' : '标记完成') + '">' +
        U.ic('check', 'ic--14') + '</button>' +
      '<a class="memo-main" href="#/memo/' + GZ.esc(m.id) + '">' +
        '<div class="memo-top"><span class="memo-t">' + GZ.esc(m.text) + '</span>' +
        (t ? '<span class="memo-amt num ' + (t.type === 'INCOME' ? 'plus' : 'minus') + '">' + GZ.signed(t.amount_cents, t.type) + '</span>' : '') +
        '</div>' +
        '<div class="memo-meta">' +
        (m.remind_ms
          ? '<span class="memo-remind' + (due ? ' is-due' : '') + '">' + U.ic('clock', 'ic--14') + GZ.esc(meta[0]) + '</span>'
          : '<span class="memo-remind muted">' + U.ic('bell', 'ic--14') + '未设提醒</span>') +
        (proj ? '<span class="memo-dot">·</span><span>' + GZ.esc(proj.short || proj.name) + '</span>' : '') +
        '</div>' +
        (t ? '<div class="memo-link">' + U.ic('e-book', 'ic--14') + '已记入流水' +
          (t.category_id ? ' · ' + GZ.esc((GZ.store.cat(t.category_id) || {}).name || '') : '') + '</div>' : '') +
      '</a>' +
      U.ic('chr-s', 'ic--16 memo-chev') +
      '</div>';
  }

  function detail(id) {
    var m = GZ.memo.get(id);
    if (!m) {
      return {
        html: U.top({ title: '事项详情', back: true }) + '<main class="main"><div class="card">' +
          U.empty('book', '这条记事不存在', '可能已被删除；关联的账目仍保留在流水中。',
            U.btn('返回记事', { href: '#/memo', primary: true })) + '</div></main>',
        title: '事项详情'
      };
    }
    var t = GZ.memo.txns(m);
    var proj = m.project_id ? GZ.store.proj(m.project_id) : null;
    var done = m.status === 'DONE';
    var due = GZ.memo.isDue(m);

    var html = U.top({ title: '事项详情', back: true, sub: m.remind_ms ? GZ.memo.remindMeta(m) : '未设提醒' });
    html += '<main class="main main--withdock">';

    html += '<section class="card memo-detail"><div class="memo-detail-hd">' +
      '<span class="badge ' + (done ? 'b-ok' : due ? 'b-accent' : 'b-warn') + '">' +
      (done ? '已完成' : due ? '已到点' : '待办') + '</span>' +
      '<span class="memo-created">创建于 ' + GZ.esc(GZ.nowText(new Date(m.created_at || Date.now())).slice(0, 16)) + '</span>' +
      '</div><div class="memo-detail-text">' + GZ.esc(m.text) + '</div></section>';

    html += '<section class="card" style="margin-top:var(--s3)">' +
      (m.remind_ms
        ? '<div class="prow"><span class="pi ' + (due ? '' : 'pi--warn') + '">' + U.ic('bell', 'ic--18') + '</span>' +
          '<div class="grow"><div class="pr-t">' + GZ.esc(GZ.memo.fmtRemind(m.remind_ms)) + '</div>' +
          '<div class="pr-s">' + (done ? '事项已完成，提醒已取消' : due ? '已到点；可在系统通知中查看' : '到点由系统通知提醒，关闭应用也会提醒') + '</div></div>' +
          '<span class="badge ' + (done ? 'b-ok' : due ? 'b-accent' : 'b-warn') + '">' +
          (done ? '已结束' : due ? '已到点' : '待提醒') + '</span></div>'
        : '<div class="prow"><span class="pi">' + U.ic('bell', 'ic--18') + '</span>' +
          '<div class="grow"><div class="pr-t">未设置提醒</div><div class="pr-s">编辑事项可以补一个到点提醒</div></div></div>') +
      notifyRows(m, done) +
      (proj
        ? '<a class="prow" href="#/project/' + GZ.esc(proj.id) + '"><span class="pi">' + U.ic('e-project', 'ic--18') + '</span>' +
          '<div class="grow"><div class="pr-t">' + GZ.esc(proj.short || proj.name) + '</div><div class="pr-s">关联项目 · 点开项目详情</div></div>' +
          U.ic('chr-s', 'ic--16') + '</a>'
        : '') +
      '</section>';

    html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>' +
      U.ic('e-book', 'ic--16') + '关联账目</h2><span class="r">金额只记一次</span></div>';
    if (t) {
      var cat = GZ.store.cat(t.category_id) || {};
      var acc = GZ.store.acc(t.account_id);
      html += '<a class="prow" href="#/txn/' + GZ.esc(t.id) + '"><span class="pi pi--warn">' + U.ic('e-book', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">' + (t.type === 'INCOME' ? '收入' : '支出') + ' · ' + GZ.esc(cat.name || '') + '</div>' +
        '<div class="pr-s">' + GZ.esc(t.occurred_on) + ' · ' + GZ.esc(acc ? acc.name : '') + '</div></div>' +
        '<span class="memo-detail-amt num ' + (t.type === 'INCOME' ? 'plus' : 'minus') + '">' + GZ.signed(t.amount_cents, t.type) + '</span>' +
        U.ic('chr-s', 'ic--16') + '</a>';
    } else {
      html += '<div class="prow"><span class="pi">' + U.ic('e-book', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">还没有关联账目</div><div class="pr-s">编辑这条记事，可顺手生成一笔支出或收入</div></div>' +
        U.ic('chr-s', 'ic--16') + '</div>';
    }
    html += '<div class="card-bd--flush"><p class="t11 muted" style="padding:0 var(--s4) var(--s4);line-height:1.7">' +
      '记事的金额不参与月收支与余额；所有账目口径以流水为准，删除记事不会删除已生成的流水。</p></div></section>';

    html += '</main>';
    html += '<div class="dock"><div class="actionbar memo-acts">' +
      '<button class="btn btn--ghost" type="button" data-act="memo-del" data-arg="' + GZ.esc(m.id) + '">删除</button>' +
      '<a class="btn btn--ghost" href="#/memo-form/' + GZ.esc(m.id) + '">' + U.ic('edit', 'ic--18') + '编辑</a>' +
      '<button class="btn btn--primary" type="button" data-act="memo-done" data-arg="' + GZ.esc(m.id) + '">' +
      U.ic(done ? 'check-circle' : 'check', 'ic--18') + (done ? '重新打开' : '标记完成') + '</button>' +
      '</div></div>';
    return { html: html, title: '事项详情' };
  }

  /* ── 表单 ─────────────────────────────────────── */
  GZ.screen('memo-form', {
    render: function (ctx) {
      var id = ctx.seg[1] || null;
      var m = id ? GZ.memo.get(id) : null;
      if (id && !m) {
        return {
          html: U.top({ title: '编辑记事', back: true }) + '<main class="main"><div class="card">' +
            U.empty('book', '这条记事不存在', '可能已被删除。', U.btn('返回记事', { href: '#/memo', primary: true })) + '</div></main>',
          title: '编辑记事'
        };
      }
      var db = GZ.store.get();
      var t = GZ.memo.txns(m);
      var projects = db.projects.filter(function (p) { return p && !p.deleted_at; });
      var accounts = db.accounts.filter(function (a) { return a && !a.deleted_at && !a.closed_at; });
      var ts = GZ.memo.toInput(m && m.remind_ms);

      var html = U.top({ title: m ? '编辑记事' : '记一条事项', back: true,
        sub: m ? '修改文字、项目或提醒' : '临时事项、电话通知，记完可设提醒' });
      html += '<main class="main main--withdock">';

      html += '<section class="card card-bd--form"><div class="field">' +
        '<label class="field-lb" for="m-text">事项内容 <span class="req">*</span></label>' +
        '<div class="field-in memo-ta-wrap"><textarea id="m-text" maxlength="500" placeholder="例如：3#楼西侧脚手架缺 12 个扣件，通知材料员下午补料">' +
        GZ.esc(m ? m.text : '') + '</textarea></div>' +
        '<div class="field-hint">短句即可；保存后自动记录时间，可在列表查看。</div></div>' +
        '<div class="field"><label class="field-lb" for="m-project">关联项目</label><div class="field-in">' +
        U.ic('e-project', 'ic--18') +
        '<select id="m-project" class="inp"><option value="">不关联项目</option>' +
        projects.map(function (p) {
          return '<option value="' + GZ.esc(p.id) + '"' + (m && m.project_id === p.id ? ' selected' : '') + '>' +
            GZ.esc(p.short || p.name) + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field-hint">可选；关联后项目详情与记事可以互相跳转。</div></div>' +
        '</section>';

      /* 提醒 */
      html += '<section class="card" style="margin-top:var(--s3)"><div class="switchrow">' +
        '<span class="pi pi--warn">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">到点提醒</div><div class="pr-s">系统通知 · 关闭应用也会提醒</div></div>' +
        '<button type="button" class="switch' + (m && m.remind_ms ? ' switch--on' : '') + '" id="m-remind-sw" role="switch" aria-checked="' + !!(m && m.remind_ms) + '"></button>' +
        '</div><div id="m-remind-body" style="display:' + (m && m.remind_ms ? 'block' : 'none') + ';padding:0 var(--s4) var(--s4)">' +
        '<div class="chips m-quick">' +
        '<button class="chip" type="button" data-min="30">30 分钟后</button>' +
        '<button class="chip" type="button" data-min="120">2 小时后</button>' +
        '<button class="chip" type="button" data-tomorrow="9">明天 9:00</button>' +
        '</div>' +
        '<div class="field" style="margin-top:var(--s2)"><label class="field-lb" for="m-remind">提醒时间</label>' +
        '<div class="field-in">' + U.ic('clock', 'ic--18') +
        '<input type="datetime-local" id="m-remind" value="' + GZ.esc(ts) + '"></div></div>' +
        '<p class="t11 muted" style="line-height:1.7;margin:var(--s2) 0 0">到点推送系统通知；需在系统里允许「工账」通知。若精确闹钟未授权，系统可能延迟几分钟。</p>' +
        '</div></section>';

      /* 账目 */
      html += '<section class="card" style="margin-top:var(--s3)">';
      if (t) {
        var cat = GZ.store.cat(t.category_id) || {};
        html += '<div class="card-hd"><h2>' + U.ic('e-book', 'ic--16') + '已关联账目</h2><span class="r">账目在流水中维护</span></div>' +
          '<a class="prow" href="#/txn/' + GZ.esc(t.id) + '"><span class="pi pi--warn">' + U.ic('e-book', 'ic--18') + '</span>' +
          '<div class="grow"><div class="pr-t">' + (t.type === 'INCOME' ? '收入' : '支出') + ' · ' + GZ.esc(cat.name || '') + '</div>' +
          '<div class="pr-s">' + GZ.esc(t.occurred_on) + ' · 修改金额或账户请到流水详情</div></div>' +
          '<span class="memo-detail-amt num ' + (t.type === 'INCOME' ? 'plus' : 'minus') + '">' + GZ.signed(t.amount_cents, t.type) + '</span>' +
          U.ic('chr-s', 'ic--16') + '</a>' +
          '<p class="t11 muted" style="padding:0 var(--s4) var(--s4);line-height:1.7">这条记事不会再生成第二笔账；删除记事也不会删除流水。</p>';
      } else {
        html += '<div class="switchrow" style="border-top:1px solid var(--line-soft);margin-top:var(--s2)"><span class="pi pi--warn">' + U.ic('wallet', 'ic--18') + '</span>' +
          '<div class="grow"><div class="pr-t">同时记一笔账</div><div class="pr-s">生成一笔普通流水，金额只记一次</div></div>' +
          '<button type="button" class="switch" id="m-ledger-sw" role="switch" aria-checked="false"></button></div>' +
          '<div id="m-ledger-body" style="display:none;padding:0 var(--s4) var(--s4)">' +
          '<div class="seg seg-2" id="m-dir"><button type="button" class="seg-i seg-i--on" data-dir="EXPENSE">' + U.ic('arr', 'ic--14') + '支出</button>' +
          '<button type="button" class="seg-i" data-dir="INCOME">' + U.ic('arr', 'ic--14') + '收入</button></div>' +
          '<div class="field" style="margin-top:var(--s3)"><label class="field-lb" for="m-amount">金额 <span class="req">*</span></label>' +
          '<div class="field-in field-in--lg"><span class="pre">¥</span><input id="m-amount" inputmode="decimal" placeholder="0.00" autocomplete="off"></div></div>' +
          '<div class="two"><div class="field"><label class="field-lb" for="m-cat">分类</label><div class="field-in">' +
          '<select id="m-cat" class="inp"></select></div></div>' +
          '<div class="field"><label class="field-lb" for="m-acc">结算账户</label><div class="field-in">' +
          '<select id="m-acc" class="inp">' + accounts.map(function (a) {
            return '<option value="' + GZ.esc(a.id) + '">' + GZ.esc(a.name) + '</option>';
          }).join('') + '</select></div></div></div>' +
          '<p class="t11 muted" style="line-height:1.7;margin:0">保存后可在流水详情修改金额/账户；记事的金额只用于关联，不参与余额。</p>' +
          '</div>';
      }
      html += '</section>';

      html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) var(--s5);line-height:1.8">' +
        '记事与账目都保存在本机账本；导出/备份会一起带走。</p>';
      html += '</main>';
      html += '<div class="dock"><div class="actionbar">' +
        '<button class="btn btn--ghost" type="button" data-back>取消</button>' +
        '<button class="btn btn--primary" type="button" id="m-save">' + U.ic('check', 'ic--18') + '保存</button>' +
        '</div></div>';

      return {
        html: html,
        title: m ? '编辑记事' : '记一条事项'
      };
    },
    mount: function (ctx) {
      var id = ctx.seg[1] || null;
      var m = id ? GZ.memo.get(id) : null;
      bindForm(m, m ? GZ.memo.txns(m) : null);
    }
  });

  function bindForm(m, t) {
    var text = GZ.$('#m-text');
    var project = GZ.$('#m-project');
    var remindSw = GZ.$('#m-remind-sw');
    var remindBody = GZ.$('#m-remind-body');
    var remindInput = GZ.$('#m-remind');
    var ledgerSw = GZ.$('#m-ledger-sw');
    var ledgerBody = GZ.$('#m-ledger-body');
    var dir = 'EXPENSE';
    var cats = [];
    var db = GZ.store.get();

    function paintCats() {
      if (!t && !ledgerSw) return;
      var sel = GZ.$('#m-cat');
      if (!sel) return;
      var catDir = dir === 'INCOME' ? 'IN' : 'OUT';
      cats = db.categories.filter(function (c) {
        return c && !c.deleted_at && c.active !== 0 && c.direction === catDir;
      });
      sel.innerHTML = cats.map(function (c) {
        return '<option value="' + GZ.esc(c.id) + '">' + GZ.esc(c.name) + '</option>';
      }).join('');
    }
    paintCats();

    if (remindSw) {
      remindSw.addEventListener('click', function () {
        var on = remindSw.getAttribute('aria-checked') !== 'true';
        remindSw.setAttribute('aria-checked', on ? 'true' : 'false');
        remindSw.classList.toggle('switch--on', on);
        remindBody.style.display = on ? 'block' : 'none';
        if (on && !remindInput.value) {
          var d = new Date(Date.now() + 30 * 60000);
          var p = function (n) { return (n < 10 ? '0' : '') + n; };
          remindInput.value = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
        }
        /* 打开提醒的当下就申请通知权限：等保存时才申请，用户可能已经把时间填完不看了 */
        if (on) GZ.memo.requestNotify();
        GZ.haptic(8);
      });
      GZ.$$('.m-quick .chip').forEach(function (b) {
        b.addEventListener('click', function () {
          var at;
          if (b.hasAttribute('data-tomorrow')) {
            at = new Date(); at.setDate(at.getDate() + 1); at.setHours(parseInt(b.getAttribute('data-tomorrow'), 10), 0, 0, 0);
          } else {
            at = new Date(Date.now() + parseInt(b.getAttribute('data-min'), 10) * 60000);
            at.setSeconds(0, 0);
          }
          remindInput.value = GZ.memo.toInput(at.getTime());
          GZ.$$('.m-quick .chip').forEach(function (x) { x.classList.toggle('chip--on', x === b); });
        });
      });
    }

    if (ledgerSw) {
      ledgerSw.addEventListener('click', function () {
        var on = ledgerSw.getAttribute('aria-checked') !== 'true';
        ledgerSw.setAttribute('aria-checked', on ? 'true' : 'false');
        ledgerSw.classList.toggle('switch--on', on);
        ledgerBody.style.display = on ? 'block' : 'none';
        GZ.haptic(8);
      });
      if (GZ.$('#m-dir')) {
        GZ.$$('#m-dir .seg-i').forEach(function (b) {
          b.addEventListener('click', function () {
            dir = b.getAttribute('data-dir');
            GZ.$$('#m-dir .seg-i').forEach(function (x) { x.classList.toggle('seg-i--on', x === b); });
            paintCats();
          });
        });
      }
    }

    GZ.$('#m-save').addEventListener('click', function () {
      var val = String(text.value || '').trim();
      if (!val) { U.toast('请先写事项内容', 'err'); text.focus(); return; }
      var remindOn = remindSw && remindSw.getAttribute('aria-checked') === 'true';
      var remindMs = remindOn ? GZ.memo.fromInput(remindInput.value) : null;
      if (remindOn && !remindMs) { U.toast('请选择提醒时间', 'err'); remindInput.focus(); return; }
      if (remindOn && remindMs <= Date.now()) { U.toast('提醒时间已过，请选择将来的时间', 'err'); remindInput.focus(); return; }

      var ledgerOn = ledgerSw && ledgerSw.getAttribute('aria-checked') === 'true';
      var amountCents = 0;
      if (ledgerOn) {
        var raw = String((GZ.$('#m-amount') || {}).value || '').replace(/,/g, '').trim();
        var yuan = parseFloat(raw);
        if (!isFinite(yuan) || yuan <= 0) { U.toast('请填写大于 0 的金额', 'err'); GZ.$('#m-amount').focus(); return; }
        if (yuan > 999999999.99) { U.toast('单笔金额过大', 'err'); return; }
        amountCents = Math.round(yuan * 100);
        if (!GZ.$('#m-cat').value) { U.toast('请选择分类', 'err'); return; }
      }

      var projectId = project && project.value ? project.value : null;
      var patch = { text: val, project_id: projectId, remind_ms: remindMs };

      try {
        var memo = m;
        if (!memo && ledgerOn) {
          var tx = createLinkedTxn(val, dir, amountCents, GZ.$('#m-cat').value, GZ.$('#m-acc').value, projectId);
          patch.txn_id = tx.id;
        }
        if (!memo) memo = GZ.memo.insert(patch);
        else {
          if (ledgerOn && !t) {
            var tx2 = createLinkedTxn(val, dir, amountCents, GZ.$('#m-cat').value, GZ.$('#m-acc').value, projectId);
            patch.txn_id = tx2.id;
          }
          memo = GZ.memo.update(memo.id, patch);
        }
        if (remindOn) {
          GZ.memo.requestNotify();
          /* 权限弹窗是异步的：等用户答完再看系统通知到底开没开 */
          setTimeout(function () {
            var nst = GZ.memo.notifyState();
            if (nst.native && !nst.ok) notifyGuideSheet();
          }, 1600);
        }
        GZ.haptic(18);
        U.toast(remindOn ? '已保存 · 到点提醒已排上' : '已保存事项');
        GZ.go('memo/' + memo.id, true);
      } catch (e) {
        console.error(e);
        U.toast('保存失败：' + (e.message || '未知错误'), 'err');
      }
    });
  }

  function createLinkedTxn(text, dir, cents, catId, accId, projectId) {
    var today = GZ.store.today();
    return GZ.store.insertTxn({
      type: dir,
      amount_cents: cents,
      occurred_on: today,
      category_id: catId,
      project_id: projectId || null,
      party_id: null,
      account_id: accId,
      note: String(text || '').slice(0, 200),
      counted_in_balance: 1,
      settle_state: 'SETTLED',
      settled_on: today,
      review_state: 'NORMAL',
      due_on: null,
      source: 'MEMO'
    });
  }

  /* ── 动作 ─────────────────────────────────────── */
  GZ.action('memo-toggle', function (el) {
    var id = el.getAttribute('data-arg');
    var m = GZ.memo.get(id);
    if (!m) return;
    GZ.memo.setDone(id, m.status !== 'DONE');
    GZ.haptic(12);
    U.toast(m.status === 'DONE' ? '已重新打开' : '已完成');
    GZ.reload();
  });

  GZ.action('memo-done', function (el) {
    var id = el.getAttribute('data-arg');
    var m = GZ.memo.get(id);
    if (!m) return;
    GZ.memo.setDone(id, m.status !== 'DONE');
    GZ.haptic(12);
    U.toast(m.status === 'DONE' ? '已重新打开' : '已完成，提醒已取消');
    GZ.reload();
  });

  GZ.action('memo-del', function (el) {
    var id = el.getAttribute('data-arg');
    var m = GZ.memo.get(id);
    if (!m) return;
    U.confirm({
      title: '删除这条记事？',
      desc: '记事会删除；已生成的流水会保留在账本中，不影响收支与余额。',
      ok: '删除', danger: true
    }).then(function (ok) {
      if (!ok) return;
      GZ.memo.remove(id);
      U.toast('记事已删除');
      GZ.go('memo', true);
    });
  });

  /* 提醒能否真的响：权限/通知开关/精确闹钟三件事都摆在详情里，并给一条测试提醒 */
  function notifyRows(m, done) {
    if (!m.remind_ms || done) return '';
    var st = GZ.memo.notifyState();
    if (!st.native) {
      return '<div class="prow"><span class="pi">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">浏览器预览</div><div class="pr-s">网页版没有系统通知；App 打开时会弹窗提醒</div></div></div>';
    }
    var out = '';
    if (!st.ok) {
      out += '<div class="prow"><span class="pi pi--warn">' + U.ic('bell', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">系统通知被关闭</div><div class="pr-s">到点只在 App 内弹窗，锁屏收不到通知</div></div>' +
        '<button class="btn btn--sm btn--ghost" type="button" data-act="memo-notify-fix">去开启</button></div>';
    } else {
      out += '<div class="prow"><span class="pi">' + U.ic('check-circle', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">通知已开启</div><div class="pr-s">发一条测试提醒，确认能听到声音</div></div>' +
        '<button class="btn btn--sm btn--ghost" type="button" data-act="memo-notify-test">测试提醒</button></div>';
    }
    if (!st.exact) {
      out += '<a class="prow" href="#/reminder-help"><span class="pi pi--warn">' + U.ic('clock', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">精确提醒未授权</div><div class="pr-s">系统可能延迟几分钟才响，点开按步骤开启</div></div>' +
        U.ic('chr-s', 'ic--16') + '</a>';
    }
    if (st.guardSupported && !st.guard) {
      out += '<a class="prow" href="#/settings"><span class="pi">' + U.ic('lock', 'ic--18') + '</span>' +
        '<div class="grow"><div class="pr-t">提醒守护未开</div><div class="pr-s">常驻通知关着，息屏后更容易被系统清掉提醒</div></div>' +
        U.ic('chr-s', 'ic--16') + '</a>';
    }
    return out;
  }

  function notifyGuideSheet() {
    U.sheet({
      title: '系统通知没开',
      desc: '通知被关掉后，到点不会有系统通知和声音，只会在 App 里弹窗。',
      body: '<ol class="notify-steps">' +
        '<li>点下面「去开启」，进到「工账」的通知设置</li>' +
        '<li>打开「允许通知」，并确认「事项提醒」这一栏没被静音</li>' +
        '<li>小米 / 华为 / OPPO / vivo 还要允许「自启动」与「后台弹出界面」，否则息屏后系统会清掉提醒</li>' +
        '</ol>',
      actions: [
        { key: 'no', label: '知道了', cls: 'btn--ghost', run: function () {} },
        {
          key: 'go', label: '去开启', cls: 'ok', run: function () {
            if (!GZ.memo.openNotifySettings()) U.toast('请到系统设置 → 应用 → 工账 → 通知里允许', 'err');
          }
        }
      ]
    });
  }

  GZ.action('memo-notify-fix', function () { notifyGuideSheet(); });

  GZ.action('memo-exact-guide', function () { GZ.go('reminder-help'); });

  GZ.action('memo-notify-test', function () {
    var st = GZ.memo.notifyState();
    if (!st.ok) { notifyGuideSheet(); return; }
    if (!GZ.memo.testNotify()) {
      U.toast('发不出去：系统把工账的通知关掉了', 'err');
      notifyGuideSheet();
      return;
    }
    /* 同时放一声页内提示音：系统音被 ROM 静音时也能听出区别 */
    GZ.memo.chime();
    U.toast('已发出测试提醒：看通知栏、听提示音');
  });

  /* 首页紧凑入口：有事项显示前两条，无事项显示一句引导 */
  GZ.memo.homeCard = function () {
    var top = GZ.memo.top(2);
    var n = GZ.memo.openCount();
    var body;
    if (top.length) {
      body = top.map(function (m) {
        var due = GZ.memo.isDue(m);
        return '<a class="memo-line" href="#/memo/' + GZ.esc(m.id) + '">' +
          '<span class="memo-line-ico' + (due ? ' is-due' : '') + '">' + U.ic('clock', 'ic--16') + '</span>' +
          '<span class="grow"><span class="memo-line-t">' + GZ.esc(m.text) + '</span>' +
          '<span class="memo-line-s">' + GZ.esc(m.remind_ms ? GZ.memo.remindMeta(m) : '未设提醒') + '</span></span>' +
          U.ic('chr-s', 'ic--14') + '</a>';
      }).join('');
    } else {
      body = '<a class="memo-line memo-line--empty" href="#/memo-form">' +
        '<span class="memo-line-ico">' + U.ic('plus', 'ic--16') + '</span>' +
        '<span class="grow"><span class="memo-line-t">记一条临时事项</span>' +
        '<span class="memo-line-s">电话通知、材料补料、现场整改，可设到点提醒</span></span>' +
        U.ic('chr-s', 'ic--14') + '</a>';
    }
    return '<section class="card memo-card" aria-labelledby="memo-h">' +
      '<div class="card-hd"><h2 id="memo-h">' + U.ic('bell', 'ic--16') + '现场记事' +
      (n ? '<span class="badge b-neutral">' + n + ' 项</span>' : '') + '</h2>' +
      '<a class="r" href="#/memo">全部' + U.ic('chr-s', 'ic--14') + '</a></div>' +
      body + '</section>';
  };
})(window);
