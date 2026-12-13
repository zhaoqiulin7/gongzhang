/* 记一笔 · 键盘 / 分类 / 关联字段 / 保存两条路径 / 模板与预填 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  var draft = null;

  /* GZ-RB-018 最多 9 张凭证：九宫格缩略图 + 单张删除。回滚：恢复单图版本 */
  function voucherSlotHTML() {
    var list = (draft && draft.attachments) || [];
    var cells = list.map(function (a, i) {
      var src = a.thumb || (/^(data:|assets\/)/.test(a.ref || '') ? a.ref : '');
      return '<span class="vouch-cell"><button class="vouch-thumb" type="button" data-act="view-draft-voucher" data-arg="' + i + '" aria-label="查看第 ' + (i + 1) + ' 张凭证">' +
        (src ? '<img src="' + src + '" alt="凭证照片">' : '<span class="t11 muted">已添加</span>') + '</button>' +
        '<button class="vouch-x" type="button" data-act="remove-voucher" data-arg="' + i + '" aria-label="移除这张凭证">×</button></span>';
    }).join('');
    if (list.length < 9) cells += '<button class="vouchbtn" type="button" data-act="add-voucher">' +
      GZ.ui.ic('camera', 'ic--14') + (list.length ? '再加' : '加凭证') + '</button>';
    return '<span class="vouch-grid">' + cells + '</span>';
  }

  function today() { return GZ.store.today(); }

  /* P0 UX-301：键盘可收起，收起后露出备注 / 往来款 / 凭证 */
  function applyPadState() {
    var h = document.documentElement;
    if (draft && draft.padCollapsed) h.setAttribute('data-kb', 'off'); else h.removeAttribute('data-kb');
    var b = document.querySelector('.pad-toggle');
    if (b) {
      b.textContent = draft && draft.padCollapsed ? '展开' : '收起';
      b.setAttribute('aria-expanded', draft && draft.padCollapsed ? 'false' : 'true');
    }
  }

  GZ.action('toggle-pad', function () {
    if (!draft) return;
    draft.padCollapsed = !draft.padCollapsed;
    applyPadState();
    GZ.haptic(8);
  });

  /* P1-12：分类按最近 5 次使用置顶，其余仍按 sort；只读本地流水，不改账 */
  function recentCatOrder(list) {
    var seen = {}, order = [];
    (GZ.store.get().txns || []).filter(function (t) { return t && !t.deleted_at && t.category_id; })
      .sort(function (a, b) {
        var ak = String(a.created_at || a.occurred_on || ''), bk = String(b.created_at || b.occurred_on || '');
        return ak < bk ? 1 : ak > bk ? -1 : 0;
      })
      .forEach(function (t) {
        if (order.length >= 5 || seen[t.category_id]) return;
        seen[t.category_id] = 1; order.push(t.category_id);
      });
    return list.slice().sort(function (a, b) {
      var ia = order.indexOf(a.id), ib = order.indexOf(b.id);
      if (ia !== ib) {
        if (ia < 0) return 1;
        if (ib < 0) return -1;
        return ia - ib;
      }
      return (a.sort || 0) - (b.sort || 0);
    });
  }

  function initDraft(q) {
    var db = GZ.store.get();
    var type = (q.type || q.state || 'expense').toUpperCase();
    if (type !== 'EXPENSE' && type !== 'INCOME' && type !== 'TRANSFER') type = 'EXPENSE';
    var dir = type === 'INCOME' ? 'IN' : type === 'TRANSFER' ? 'TRANSFER' : 'OUT';
    var cats = db.categories.filter(function (c) { return c.direction === dir && c.active; });
    /* 分类、项目、往来对象、账户、日期、结清状态由领域层按最近习惯推导；
       下面只处理深链 / 模板 / 复制草稿带来的显式覆盖。 */
    var dft = GZ.domain.entryDefaults(type);
    var cat = dft.category, proj = dft.project, party = dft.party, acc = dft.account, to = dft.toAccount;
    if (q.cat) {
      var byName = cats.filter(function (c) { return c.name === q.cat; })[0];
      if (byName) cat = byName;
    }
    if (q.project) proj = GZ.store.proj(q.project) || proj;
    else if (q.proj) proj = db.projects.filter(function (p) { return p.name.indexOf(q.proj) === 0 || p.name === q.proj; })[0] || proj;
    if (q.partyId) party = GZ.store.party(q.partyId) || party;
    else if (q.party) party = db.parties.filter(function (p) { return p.name === q.party; })[0] || party;
    if (q.acct) {
      var a2 = db.accounts.filter(function (a) { return a.name === q.acct; })[0];
      if (a2) acc = a2;
    }
    if (acc && to && to.id === acc.id) {
      to = db.accounts.filter(function (a) { return !a.closed_at && !a.deleted_at && a.id !== acc.id; })[0] || null;
    }
    draft = {
      type: type, catId: cat ? cat.id : null, projectId: proj ? proj.id : (q.project || null),
      partyId: party ? party.id : null, accountId: acc ? acc.id : 'a1', toAccountId: to ? to.id : 'a2',
      date: q.date || dft.date, amountRaw: q.amt ? String(q.amt).replace(/,/g, '') : '',
      note: q.note || '', settled: q.settled === '0' ? false : dft.settled,
      bill: q.bill || null, settlementId: q.settlement || null, attachments: [], count: 0, total: 0, flashUntil: 0, padCollapsed: false, completed: false
    };
    if (!proj && q.project) draft.projectId = q.project;
    /* P1-12：从流水复制为草稿——保留类型/分类/项目/对象/账户/备注，金额与日期清空 */
    if (q.from) {
      var src = GZ.store.txn(q.from);
      if (src && !src.deleted_at) {
        draft.type = src.type;
        draft.catId = src.category_id || draft.catId;
        draft.projectId = src.project_id || null;
        draft.partyId = src.party_id || null;
        draft.accountId = src.account_id || draft.accountId;
        draft.toAccountId = src.to_account_id || draft.toAccountId;
        draft.amountRaw = '';
        draft.date = today();
        draft.note = src.note || '';
        draft.settled = src.settle_state === 'SETTLED';
        draft.attachments = [];
        draft.bill = src.settlement_id || null;
        draft.settlementId = src.settlement_id || null;
        draft.fromTxnId = src.id;
      }
    }
  }

  function amtCents() { return GZ.parseYuan(draft.amountRaw); }

  GZ.screen('entry', {
    render: function (ctx) {
      var q = ctx.query;
      var wantType = (q.type || q.state || 'expense').toUpperCase();
      if (q.edit) {
        var tx = GZ.store.txn(q.edit);
        if (tx && (!draft || draft.editId !== tx.id)) {
          draft = {
            type: tx.type, catId: tx.category_id, projectId: tx.project_id, partyId: tx.party_id,
            accountId: tx.account_id, toAccountId: tx.to_account_id || 'a2', date: tx.occurred_on,
            amountRaw: GZ.centsToInput(tx.amount_cents), note: tx.note || '',
            settled: tx.settle_state === 'SETTLED', bill: tx.settlement_id || null, settlementId: tx.settlement_id || null,
            attachments: GZ.attList(tx), count: 0, total: 0, flashUntil: 0, editId: tx.id, completed: false
          };
        }
      } else if (!draft || draft.completed || q.fresh === '1' || (!q.from && wantType && draft.type !== wantType) || q.bill || q.amt ||
        (q.from && draft.fromTxnId !== q.from) ||
        (q.party && !draft.partyId) || (q.acct && !draft.accountId) || q.proj) {
        initDraft(q);
      }
      var db = GZ.store.get();
      var type = draft.type;
      var dir = type === 'INCOME' ? 'IN' : type === 'TRANSFER' ? 'TRANSFER' : 'OUT';
      var cats = recentCatOrder(db.categories.filter(function (c) { return c.direction === dir && c.active; }));
      var proj = GZ.store.proj(draft.projectId);
      var party = GZ.store.party(draft.partyId);
      var acc = GZ.store.acc(draft.accountId);
      var to = GZ.store.acc(draft.toAccountId);
      var billHint = draft.bill ? '来自结算单 ' + draft.bill + ' · 已预填，金额可改后保存' : '';
      var monthLabel = GZ.monthLabel(GZ.monthOf(draft.date));
      var dateText = GZ.md(draft.date) + (draft.date === today() ? ' 今天' : ' ' + GZ.week(draft.date));
      var last = GZ.lastEntry();
      var amt = amtCents();

      var html = '<div class="top top--paper entrytop"><div class="statusbar" aria-hidden="true"></div>' +
        '<header class="entryhd"><button class="back" type="button" data-act="entry-close" aria-label="关闭">' + U.ic('close', 'ic--22') + '</button>' +
        '<h1>记一笔</h1><div class="hd-acts"><a class="hd-tpl" href="#/pickers/template?type=' + type + '">' +
        U.ic('copy', 'ic--14') + '模板</a><button class="r" type="button" data-act="entry-clear">' + U.ic('trash', 'ic--14') + '清空</button></div></header></div>';

      html += '<main class="entry-main">';
      html += '<div style="padding:0 var(--pad) var(--s3)"><div class="seg seg-3">' +
        '<a class="seg-i seg-exp" href="#/entry?type=expense">支出</a>' +
        '<a class="seg-i seg-inc" href="#/entry?type=income">收入</a>' +
        '<a class="seg-i seg-tr" href="#/entry?type=transfer">账户调账</a></div></div>';

      html += '<div class="amtbox"><div class="k"><span class="only-expense">支出金额</span>' +
        '<span class="inl only-income">收入金额</span><span class="inl only-transfer">调账金额</span>' +
        '</div>' +
        '<div class="amount"><span class="cur">¥</span>' +
        '<span class="int ' + (type === 'INCOME' ? 'plus' : type === 'EXPENSE' ? 'minus' : '') + '" data-amt-int>0</span>' +
        '<span class="dec" data-amt-dec>.00</span><span class="caret" aria-hidden="true"></span>' +
        '<span class="ok-flash" aria-hidden="true">' + U.ic('check', 'ic--18') + '已记账</span></div>' +
        '<div class="hint" data-hint>' + (billHint || ('项目、对象、账户已按上次习惯填好 · 保存后计入 ' + monthLabel + '流水')) + '</div></div>';

      /* 分类 */
      if (type !== 'TRANSFER') {
        html += '<div class="cats only-expense">' + cats.map(function (c) {
          return '<button class="cat' + (draft.catId === c.id ? ' cat--on' : '') + '" type="button" data-act="pick-cat" data-arg="' + c.id + '">' + GZ.esc(c.name) + '</button>';
        }).join('') + '</div>';
        html += '<div class="cats only-income">' + cats.map(function (c) {
          return '<button class="cat' + (draft.catId === c.id ? ' cat--on' : '') + '" type="button" data-act="pick-cat" data-arg="' + c.id + '">' + GZ.esc(c.name) + '</button>';
        }).join('') + '</div>';
      } else {
        html += '<div class="only-transfer"><div class="cats" style="grid-template-columns:1fr 1fr">' + cats.map(function (c) {
          return '<button class="cat' + (draft.catId === c.id ? ' cat--on' : '') + '" style="height:46px" type="button" data-act="pick-cat" data-arg="' + c.id + '">' + GZ.esc(c.name) + '</button>';
        }).join('') + '</div></div>';
        html += '<div class="fields2 only-transfer" style="padding-top:6px">' +
          '<a class="f2" href="#/pickers/account?role=from"><div class="k">转出账户</div><div class="v"><span class="minus">' +
          (acc ? acc.name : '未选择') + '</span>' + U.ic('chd', 'ic--16') + '</div></a>' +
          '<a class="f2" href="#/pickers/account?role=to"><div class="k">转入账户</div><div class="v"><span class="plus">' +
          (to ? to.name : '未选择') + '</span>' + U.ic('chd', 'ic--16') + '</div></a></div>';
      }

      /* 关联字段 */
      html += '<div class="fields2">' +
        (type !== 'TRANSFER' ? '<a class="f2" href="#/pickers/project"><div class="k">归属项目</div><div class="v">' +
          (proj ? GZ.esc(proj.name.split(' ').slice(0, 2).join(' ')) : '不选项目') + U.ic('chd', 'ic--16') + '</div></a>' : '') +
        '<a class="f2" href="#/pickers/party"><div class="k">往来对象</div><div class="v">' +
        (party ? GZ.esc(party.name) : '不选对象') + U.ic('chd', 'ic--16') + '</div></a>' +
        (type !== 'TRANSFER' ? '<a class="f2" href="#/pickers/account?role=main"><div class="k">结算账户</div><div class="v">' +
          (acc ? GZ.esc(acc.name) : '未选择') + U.ic('chd', 'ic--16') + '</div></a>' : '') +
        '<a class="f2" href="#/pickers/date"><div class="k">发生日期</div><div class="v">' + dateText + U.ic('chd', 'ic--16') + '</div></a>' +
        '</div>';

      /* 备注 + 凭证 */
      html += '<div class="notebar"><input id="entry-note" type="text" value="' + GZ.esc(draft.note) + '" placeholder="备注：施工内容 / 结算说明" aria-label="备注">' +
        '<span id="voucher-slot" class="voucher-slot">' + voucherSlotHTML() + '</span>' +
        '<input type="file" id="voucher-file" accept="image/*" multiple style="display:none"></div>';

      /* 往来款开关 */
      html += '<div class="settle"><span>往来款</span>' +
        '<span class="switch ' + (draft.settled ? 'switch--on' : '') + '" role="switch" aria-checked="' + !!draft.settled + '" data-act="toggle-settled" id="settle-sw"></span>' +
        '<b id="settle-lb">' + (draft.settled ? '已结清' : '未结清') + '</b>' +
        '<span style="margin-left:auto">未结清会在对账页形成待办</span></div>';

      html += '</main>';

      /* 键盘 */
      html += '<div class="pad"><button class="pad-toggle" type="button" data-act="toggle-pad" aria-expanded="' + (draft.padCollapsed ? 'false' : 'true') + '">' + (draft.padCollapsed ? '展开' : '收起') + '</button>' +
        '<div class="quick-amt" aria-label="常用金额">' +
        [500, 1000, 3000].map(function (n) { return '<button type="button" data-quick="' + (n * 100) + '">¥' + GZ.money0(n * 100) + '</button>'; }).join('') +
        '<button type="button" data-quick="' + (last ? last.amount : 530000) + '">上次 ' + GZ.money0(last ? last.amount : 530000) +
        '<small class="u">' + GZ.esc(last ? last.cat : '工费') + '</small></button></div>' +
        '<div class="pad-keys">' + ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'].map(function (k) {
          return '<button class="key" type="button" data-key="' + k + '">' + k + '</button>';
        }).join('') + '<button class="key key--fn" type="button" data-key="back" aria-label="退格">' + U.ic('bs', 'ic--22') + '</button></div>' +
        '<div class="pad-act"><button type="button" class="btn btn--ghost" data-save-again>保存并再记</button>' +
        '<button type="button" class="btn btn--primary" data-save>保存本笔</button></div></div>';

      /* 成功浮层 */
      html += '<div class="save-done" id="save-done" role="dialog" aria-modal="true"><div class="sd-card">' +
        '<span class="sd-check">' + U.ic('check', 'ic--24') + '</span>' +
        '<p class="sd-title" id="sd-title">已记为支出</p><p class="sd-amt num" id="sd-amt">¥0.00</p>' +
        '<p class="sd-meta" id="sd-meta"></p><p class="sd-tally" id="sd-tally"></p>' +
        '<div class="sd-acts"><button type="button" class="btn btn--ghost" data-again>继续记一笔</button>' +
        '<a class="btn btn--primary" href="#/ledger" data-done>完成，看流水</a></div></div></div>';

      return { html: html, state: type.toLowerCase(), title: '记一笔' };
    },
    mount: function (ctx) {
      var db = GZ.store.get();
      var type = draft.type;
      var dir = type === 'INCOME' ? 'IN' : type === 'TRANSFER' ? 'TRANSFER' : 'OUT';
      var cats = db.categories.filter(function (c) { return c.direction === dir && c.active; });
      var pad = GZ.$('.pad');
      applyPadState();

      /* 金额渲染 */
      function renderAmt() {
        var raw = draft.amountRaw;
        var p = raw.split('.');
        var intPart = (p[0] || '0').replace(/^0+(?=\d)/, '') || '0';
        var dec = p.length > 1 ? (p[1] + '00').slice(0, 2) : '00';
        var intEl = GZ.$('[data-amt-int]'), decEl = GZ.$('[data-amt-dec]');
        if (intEl) intEl.textContent = GZ.groupInput(intPart) || '0';
        if (decEl) decEl.textContent = '.' + dec;
        var amtbox = GZ.$('.amtbox');
        if (amtbox && draft.flashUntil > Date.now()) amtbox.classList.add('is-saved');
        else if (amtbox) amtbox.classList.remove('is-saved');
      }
      renderAmt();

      /* 键盘 */
      function key(k) {
        if (k === 'back') {
          draft.amountRaw = draft.amountRaw.slice(0, -1);
        } else if (k === '.') {
          if (draft.amountRaw.indexOf('.') >= 0) return;
          draft.amountRaw = (draft.amountRaw || '0') + '.';
        } else {
          var parts = draft.amountRaw.split('.');
          if (parts[1] && parts[1].length >= 2) return;
          if ((parts[0] || '').replace(/\D/g, '').length >= 9) return;
          if (draft.amountRaw === '0') draft.amountRaw = k; else draft.amountRaw += k;
        }
        GZ.haptic(6);
        renderAmt();
      }
      GZ.$$('.key', pad).forEach(function (b) {
        var k = b.getAttribute('data-key');
        var t;
        b.addEventListener('click', function () { key(k); });
        b.addEventListener('touchstart', function () {
          if (k !== 'back') return;
          t = setTimeout(function () { draft.amountRaw = ''; renderAmt(); GZ.haptic(20); }, 500);
        }, { passive: true });
        b.addEventListener('touchend', function () { clearTimeout(t); });
      });

      GZ.$$('[data-quick]', pad).forEach(function (b) {
        b.addEventListener('click', function () {
          draft.amountRaw = GZ.centsToInput(parseInt(b.getAttribute('data-quick'), 10));
          renderAmt(); GZ.haptic(8);
        });
      });

      /* 分类 */
      GZ.$$('[data-act="pick-cat"]').forEach(function (b) {
        b.addEventListener('click', function () {
          draft.catId = b.getAttribute('data-arg');
          GZ.$$('.cat').forEach(function (x) { x.classList.toggle('cat--on', x === b); });
          GZ.haptic(8);
        });
      });

      /* 备注 */
      var note = document.getElementById('entry-note');
      if (note) {
        note.addEventListener('input', function () { draft.note = note.value; });
        /* GZ-RB-034：备注用系统键盘输入时隐藏自定义金额键盘，避免两层键盘叠在一起遮挡内容 */
        note.addEventListener('focus', function () { document.documentElement.setAttribute('data-ime', '1'); });
        note.addEventListener('blur', function () {
          setTimeout(function () {
            if (document.activeElement !== note) document.documentElement.removeAttribute('data-ime');
          }, 120);
        });
      }

      /* 凭证 */
      var file = document.getElementById('voucher-file');
      GZ.action && (GZ.actions['add-voucher-file'] = function () {});
      document.addEventListener('click', function () {}, { once: true });

      /* 保存 */
      function validate() {
        var cents = amtCents();
        if (/^-/.test(draft.amountRaw || '')) { GZ.ui.toast('金额不能为负数', 'err'); return false; }
        if (!cents) {
          var box = GZ.$('.amtbox');
          if (box) { box.classList.add('shake'); setTimeout(function () { box.classList.remove('shake'); }, 300); }
          GZ.ui.toast('请先输入金额', 'err'); GZ.haptic(30);
          return false;
        }
        if (cents > 99999999999) { GZ.ui.toast('单笔金额不能超过 999,999,999.99', 'err'); return false; }
        if (!draft.catId) { GZ.ui.toast('这个方向还没有可用分类，请先到「分类」里加一个', 'err'); return false; }
        if (!GZ.isRealDate(draft.date)) { GZ.ui.toast('发生日期无效，请重新选择', 'err'); return false; }
        if (draft.type === 'TRANSFER' && draft.accountId === draft.toAccountId) { GZ.ui.toast('转出与转入账户不能相同', 'err'); return false; }
        return true;
      }

      var saving = false;
      function save(again) {
        if (saving || !validate()) return;
        saving = true;
        var btns = [document.querySelector('[data-save]'), document.querySelector('[data-save-again]')];
        btns.forEach(function (b) {
          if (!b) return;
          b.classList.add('is-saving');
          b.setAttribute('disabled', '');
          b.setAttribute('data-old-text', b.textContent);
          b.textContent = '保存中…';
        });
        /* 先让「保存中」上屏，再执行本地写入；写入是同步的，约一帧后完成 */
        setTimeout(function () {
          try { doSave(again); } finally {
            saving = false;
            btns.forEach(function (b) {
              if (!b || !b.parentNode) return;
              b.classList.remove('is-saving');
              b.removeAttribute('disabled');
              b.textContent = b.getAttribute('data-old-text') || '保存';
            });
          }
        }, 40);
      }

      function doSave(again) {
        if (!validate()) return;
        var cents = amtCents();
        var settled = draft.settled;
        var due = GZ.domain.entryDueDate(draft.type, settled, draft.date);
        var data = {
          type: draft.type, amount_cents: cents, occurred_on: draft.date, category_id: draft.catId,
          project_id: draft.type === 'TRANSFER' ? null : (draft.projectId || null),
          party_id: draft.partyId || null, account_id: draft.accountId,
          to_account_id: draft.type === 'TRANSFER' ? draft.toAccountId : null,
          note: (draft.note || '').slice(0, 200),
          counted_in_balance: draft.editId ? (((GZ.store.txn(draft.editId) || {}).counted_in_balance) === 0 ? 0 : 1) : 1,
          settle_state: draft.type === 'TRANSFER' ? 'SETTLED' : (settled ? 'SETTLED' : 'UNSETTLED'),
          settled_on: (draft.type === 'TRANSFER' || settled) ? draft.date : null,
          review_state: draft.editId ? ((GZ.store.txn(draft.editId) || {}).review_state || 'NORMAL') : 'NORMAL',
          due_on: draft.type === 'TRANSFER' ? null : (draft.editId ? ((GZ.store.txn(draft.editId) || {}).due_on || due) : due),
          settlement_id: draft.settlementId || null,
          attachment: (draft.attachments[0] || {}).ref || null,
          attachment_thumb: (draft.attachments[0] || {}).thumb || null,
          attachments: draft.attachments.slice(0, 9)
        };
        /* 收入挂到节点款：由领域层取该项目最早未收满的节点 */
        if (draft.type === 'INCOME' && draft.projectId) {
          var nodeId = GZ.domain.entryNode(draft.projectId);
          if (nodeId) data.project_node_id = nodeId;
        }
        if (draft.editId) {
          var eid = draft.editId;
          GZ.store.updateTxn(eid, data);
          draft = null;
          GZ.ui.toast('流水已更新');
          GZ.go('txn/' + eid, true);
          return;
        }
        var t = GZ.store.insertTxn(data);
        db.meta.lastAmount = cents;
        db.meta.lastCat = (GZ.store.cat(draft.catId) || {}).name || '';
        if (!db.meta.recent) db.meta.recent = [];
        db.meta.recent.unshift({
          type: draft.type.toLowerCase(), cat: (GZ.store.cat(draft.catId) || {}).name,
          party: (GZ.store.party(draft.partyId) || {}).name || '', project: (GZ.store.proj(draft.projectId) || {}).name || '',
          account: (GZ.store.acc(draft.accountId) || {}).name || '', amount: cents, at: Date.now()
        });
        db.meta.recent = db.meta.recent.slice(0, 6);
        GZ.store.save();
        draft.count++;
        draft.total += cents;

        if (again) {
          draft.amountRaw = '';
          draft.note = '';
          draft.flashUntil = Date.now() + 1100;
          if (note) note.value = '';
          renderAmt();
          var hint = GZ.$('[data-hint]');
          if (hint) hint.textContent = '本次已记 ' + draft.count + ' 笔 · 合计 ¥' + GZ.money(draft.total);
          GZ.ui.toast('已记账 ' + GZ.money(cents));
          GZ.haptic(18);
        } else {
          var c = GZ.store.cat(draft.catId) || {};
          var p = GZ.store.proj(draft.projectId);
          var pa = GZ.store.party(draft.partyId);
          document.getElementById('sd-title').textContent = '已记为' + (draft.type === 'EXPENSE' ? '支出' : draft.type === 'INCOME' ? '收入' : '调账');
          document.getElementById('sd-amt').textContent = '¥' + GZ.money(cents);
          var nd = t && t.project_node_id ? GZ.store.node(t.project_node_id) : null;
          document.getElementById('sd-meta').textContent = [c.name, pa ? pa.name : '', p ? p.name.split(' ').slice(0, 2).join(' ') : '',
            nd ? (nd.short || nd.name) + '节点款' : ''].filter(Boolean).join(' · ');
          document.getElementById('sd-tally').textContent = '本次共记 ' + draft.count + ' 笔';
          draft.completed = true;
          document.getElementById('save-done').classList.add('is-on');
          GZ.haptic(18);
        }
      }

      GZ.$('[data-save]').addEventListener('click', function () { save(false); });
      GZ.$('[data-save-again]').addEventListener('click', function () { save(true); });
      GZ.$('[data-again]').addEventListener('click', function () {
        document.getElementById('save-done').classList.remove('is-on');
        draft.amountRaw = ''; draft.note = ''; draft.count = 0; draft.total = 0; draft.flashUntil = 0;
        GZ.reload();
      });
      GZ.$('[data-done]').addEventListener('click', function () {
        draft = null;
      });

      /* 关闭 / 清空 / 往来款 / 凭证 */
      GZ.actions['entry-close'] = function () {
        if (draft && (draft.amountRaw || draft.note)) {
          U.confirm({ title: '放弃这笔记录？', desc: '已填写的金额与备注不会保存。', ok: '放弃', danger: true }).then(function (ok) {
            if (!ok) return;
            draft = null;
            if (history.length > 1) history.back(); else GZ.go('home');
          });
        } else { draft = null; if (history.length > 1) history.back(); else GZ.go('home'); }
      };
      GZ.actions['entry-clear'] = function () {
        draft.amountRaw = ''; draft.note = ''; draft.count = 0; draft.total = 0;
        if (note) note.value = '';
        renderAmt(); GZ.ui.toast('已清空金额与备注');
      };
      var sw = document.getElementById('settle-sw');
      if (sw) sw.addEventListener('click', function () {
        draft.settled = !draft.settled;
        sw.classList.toggle('switch--on', draft.settled);
        sw.setAttribute('aria-checked', draft.settled);
        document.getElementById('settle-lb').textContent = draft.settled ? '已结清' : '未结清';
        GZ.haptic(8);
      });
      function paintVoucher() {
        var slot = document.getElementById('voucher-slot');
        window.__paint = (window.__paint || 0) + 1; window.__slotAtPaint = !!document.getElementById('voucher-slot');
        if (slot) slot.innerHTML = voucherSlotHTML();
      }
      GZ.actions['add-voucher'] = function () { if (file) file.click(); };
      GZ.actions['view-draft-voucher'] = function (el) {
        var i = parseInt(el.getAttribute('data-arg'), 10) || 0;
        var a = draft.attachments[i];
        GZ.attSrc(a && a.ref).then(U.viewPhoto).catch(function (e) { U.toast(e.message || '凭证打不开', 'err'); });
      };
      GZ.actions['remove-voucher'] = function (el) {
        var i = parseInt(el.getAttribute('data-arg'), 10) || 0;
        draft.attachments.splice(i, 1);
        paintVoucher(); U.toast('已移除这张凭证');
      };
      if (file) file.addEventListener('change', function () {
        var files = Array.prototype.slice.call(file.files || []);
        if (!files.length) return;
        var room = 9 - draft.attachments.length;
        if (room <= 0) { U.toast('最多添加 9 张凭证', 'err'); file.value = ''; return; }
        var picked = files.slice(0, room);
        U.toast('正在处理 ' + picked.length + ' 张照片…');
        var chain = Promise.resolve(), added = 0;
        picked.forEach(function (f) {
          chain = chain.then(function () {
            return GZ.savePhoto(f).then(function (p) { draft.attachments.push({ ref: p.ref, thumb: p.thumb }); added++; });
          });
        });
        chain.then(function () {
          paintVoucher();
          U.toast(files.length > room ? '最多 9 张，本次仅添加前 ' + room + ' 张' : '已添加 ' + added + ' 张凭证');
        }).catch(function (e) { paintVoucher(); U.toast(e.message || '照片读取失败', 'err'); });
        file.value = '';
      });

      if (draft.bill) setTimeout(function () { U.toast('来自结算单 ' + draft.bill + ' · 已预填'); }, 120);
    }
  });

  /* 选择器共享的草稿（跨屏保留已填字段） */
  GZ.entryDraft = function () {
    if (!draft) initDraft({ type: 'expense' });
    return draft;
  };
})(window);



