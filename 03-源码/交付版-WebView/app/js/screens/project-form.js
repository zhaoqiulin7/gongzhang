/* 新建 / 编辑项目 · 合同额大写 / 工期推算 / 生命周期 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;
  var HOLIDAYS = ['2025-01-01', '2025-01-28', '2025-01-29', '2025-01-30', '2025-01-31', '2025-02-01', '2025-02-02', '2025-04-04', '2025-05-01', '2025-05-02', '2025-05-03', '2025-05-05', '2025-06-02', '2025-10-01', '2025-10-02', '2025-10-03', '2025-10-06', '2025-10-07'];

  function addWorkdays(start, days) {
    var d = GZ.parseISO(start), c = 0, guard = 0;
    while (c < days && guard < 1000) {
      var iso = GZ.iso(d);
      if (d.getDay() !== 0 && d.getDay() !== 6 && HOLIDAYS.indexOf(iso) < 0) c++;
      if (c >= days) break;
      d.setDate(d.getDate() + 1); guard++;
    }
    return { end: GZ.iso(d), span: GZ.diffDays(GZ.iso(d), start) + 1, excluded: GZ.diffDays(GZ.iso(d), start) + 1 - days };
  }

  /* 日历日排期：工期 N 天即开工日起第 N 个自然日 */
  function addCalendarDays(start, days) {
    var d = GZ.parseISO(start);
    d.setDate(d.getDate() + Math.max(0, days - 1));
    return { end: GZ.iso(d), span: days, excluded: 0 };
  }

  function estimate(start, days, workday) {
    return workday ? addWorkdays(start, days) : addCalendarDays(start, days);
  }

  function estNote(e, workday) {
    return workday
      ? '总日历跨度 <b>' + e.span + ' 天</b>，已自动顺延排除 <b>' + e.excluded + ' 天</b>（周末与法定假期）。'
      : '按日历日 <b>' + e.span + ' 天</b>计算，不排除周末与法定假期。';
  }

  GZ.screen('project-form', {
    render: function (ctx) {
      var id = ctx.seg[1];
      var editing = id && id !== 'new';
      var p = editing ? GZ.store.proj(id) : null;
      if (editing && !p) return { html: U.top({ title: '项目不存在', back: true }) + '<main class="main"><div class="card">' + U.empty('project', '记录不存在或已删除', '', U.btn('返回项目列表', { href: '#/projects', primary: true })) + '</div></main>' };
      var year = GZ.parseISO(GZ.store.today()).getFullYear();
      var nextCode = 'GZ-' + year + '-' + String(GZ.store.get().projects.filter(function (x) { return x.code.indexOf('GZ-' + year) === 0; }).length + 1).padStart(2, '0');
      /* GZ-RB-021 合同编号：默认按工程代码同规则生成，可自行更改，全库唯一 */
      var nextContractNo = p ? (p.contract_no || GZ.domain.nextContractNo(year)) : GZ.domain.nextContractNo(year);
      /* GZ-RB-021 项目负责人指向原「班组」字段（往来对象 CREW），保留自填兜底 */
      var crews = GZ.store.get().parties.filter(function (x) { return x.type === 'CREW' && !x.deleted_at; });
      var curManager = p ? (p.manager || '') : '';
      var curManagerId = p ? (p.manager_party_id || '') : '';
      /* 新建项目时负责人默认本机账号；账号名若已登记为项目负责人对象，则直接选中该对象 */
      var profileName = (GZ.store.get().profile || {}).name || '';
      var defManager = curManager || (p ? '' : profileName);
      var defManagerId = curManagerId;
      if (!defManagerId && defManager) {
        var matchedCrew = crews.filter(function (c) { return c.name === defManager; })[0];
        if (matchedCrew) defManagerId = matchedCrew.id;
      }
      var managerInCrews = crews.some(function (c) { return c.name === defManager; });
      var managerIsProfile = !p && !!profileName && defManager === profileName;
      var title = editing ? '编辑项目档案' : '新建项目建档';
      var status = p ? p.status : 'ACTIVE';
      statusSel = status;
      var start = p ? p.start_on : GZ.store.today();
      var days = p ? p.duration_days : 60;
      var wdInit = !p || !!p.workday_mode;
      var est = estimate(start, days, wdInit);

      var html = U.top({
        variant: 'paper', back: true,
        title: title, sub: '工程合同 · 工期推算 · 结算规则',
        right: '<span class="badge b-warn b-lg">' + (status === 'ACTIVE' ? '进行中' : status === 'DONE' ? '已完工' : '已结清') + '</span>'
      });
      /* 顶部副标题 */
      html = html.replace('</h1>', '</h1>');
      html += '<main class="main main--withdock">';

      html += '<section class="card"><div class="card-hd"><h2>' + U.ic('e-project', 'ic--18') + '工程基本档案</h2>' +
        '<span class="r">必填项按合同填报</span></div><div class="card-bd card-bd--form">' +
        '<div class="field"><label class="field-lb" for="f-name">项目全称 <span class="req">*</span></label>' +
        '<div class="field-in field-in--lg"><input id="f-name" type="text" value="' + GZ.esc(p ? p.name : '') + '" placeholder="例如：保利天悦 12-201"></div></div>' +
        /* GZ-RB-021 工程代码改为隐藏字段：系统生成且用户不可更改 */
        '<input id="f-code" type="hidden" value="' + GZ.esc(p ? p.code : nextCode) + '">' +
        '<div class="two">' +
        '<div class="field"><label class="field-lb" for="f-contract-no">合同编号 <span class="req">*</span></label>' +
        '<div class="field-in"><input id="f-contract-no" type="text" value="' + GZ.esc(nextContractNo) + '" placeholder="例如：GZ-2026-01">' +
        '<span class="suf" style="color:var(--muted);font-weight:600">可改</span></div>' +
        '<div class="field-hint" id="f-contract-no-hint">默认按工程代码规则自动生成，可自行更改；全库唯一。</div></div>' +
        '<div class="field"><label class="field-lb" for="f-manager">项目负责人</label>' +
        (crews.length
          ? '<div class="field-in"><select id="f-manager" class="inp">' +
            (defManager && !managerInCrews
              ? '<option value="" data-name="' + GZ.esc(defManager) + '" selected>' +
                GZ.esc(defManager) + (managerIsProfile ? '（本机账号）' : '') + '</option>'
              : '') +
            crews.map(function (c) {
              return '<option value="' + c.id + '" data-name="' + GZ.esc(c.name) + '"' + ((defManagerId && defManagerId === c.id) || (!defManagerId && defManager === c.name) ? ' selected' : '') + '>' +
                GZ.esc(c.name) + (c.trade_id ? '（' + GZ.esc((GZ.store.trade(c.trade_id) || {}).name || '') + '）' : '') + '</option>';
            }).join('') + '</select></div>' +
            '<div class="field-hint">来自往来对象中的项目负责人，建档后可调整。</div>'
          : '<div class="field-in"><input id="f-manager" type="text" value="' + GZ.esc(curManager || GZ.store.get().profile.name) + '" placeholder="填写负责人姓名"></div>' +
            '<div class="field-hint">尚未登记项目负责人，可先填写姓名。</div>') +
        '</div></div>' +
        '<div class="field"><label class="field-lb" for="f-addr">施工地点 / 地址</label>' +
        '<div class="field-in"><input id="f-addr" type="text" value="' + GZ.esc(p ? p.address : '') + '" placeholder="例如：滨江区闻涛路 12 幢"></div></div>' +
        '</div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>' + U.ic('tab-me', 'ic--18') + '业主客户信息</h2>' +
        '<span class="r">用于收款催告与对账</span></div><div class="card-bd card-bd--form"><div class="two">' +
        '<div class="field"><label class="field-lb" for="c-name">业主姓名 <span class="req">*</span></label>' +
        '<div class="field-in"><input id="c-name" type="text" value="' + GZ.esc(p ? p.owner_name : '') + '" placeholder="例如：王先生"></div></div>' +
        '<div class="field"><label class="field-lb" for="c-tel">联系电话 <span class="req">*</span></label>' +
        '<div class="field-in">' + U.ic('phone', 'ic--18') + '<input id="c-tel" type="tel" value="' + GZ.esc(p ? p.owner_phone : '') + '" placeholder="13800000000" style="font-size:var(--t-14)"></div></div>' +
        '</div></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>' + U.ic('e-book', 'ic--18') + '合同工程总价</h2>' +
        '<span class="r"></span></div><div class="card-bd card-bd--form">' +
        '<div class="notice"><i class="ic ic--16 ic-bell"></i>' +
        '<span><b>合同金额：</b>用于计算项目毛利（合同额 − 实际支出），与日常流水分开记录。</span></div>' +
        '<div class="field mt3"><label class="field-lb" for="f-amount">装修合同签约总金额（元）<span class="req">*</span></label>' +
        '<div class="field-in field-in--lg bigamt"><span class="pre">¥</span>' +
        '<input id="f-amount" type="text" inputmode="decimal" value="' + GZ.esc(p ? GZ.centsToInput(p.contract_cents) : '') + '"></div></div>' +
        '<div class="field-in" style="background:var(--surface-2);border-style:dashed"><span class="t12 muted">大写金额确认</span>' +
        '<span class="suf" id="f-capital" style="margin-left:auto;font-size:var(--t-14);font-weight:700;color:var(--ink)">' +
        (p ? GZ.capital(p.contract_cents) : '待填写') + '</span></div>' +
        '</div></section>';

      /* GZ-RB-007 开工日期改用系统日期选择器；回滚：input type 改回 text */
      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>' + U.ic('e-clock', 'ic--18') + '施工工期与竣工推算</h2>' +
        '<span class="r"><span class="badge ' + (wdInit ? 'b-ok' : 'b-neutral') + '" id="f-wd-badge">' + (wdInit ? '智能跳过节假日' : '按日历日排期') + '</span></span></div><div class="card-bd card-bd--form">' +
        '<div class="two"><div class="field"><label class="field-lb" for="f-start">计划开工日期 <span class="req">*</span></label>' +
        '<div class="field-in"><input id="f-start" type="date" value="' + start + '">' + U.ic('e-cal', 'ic--18') + '</div></div>' +
        '<div class="field"><label class="field-lb" for="f-days">施工工期（天）<span class="req">*</span></label>' +
        '<div class="field-in"><input id="f-days" type="text" inputmode="numeric" value="' + days + '"><span class="suf">天</span></div></div></div>' +
        '<div style="margin-bottom:var(--s3)"><div class="t12 muted" style="margin-bottom:2px">预设周期</div>' +
        '<div class="chips" style="padding:0;gap:6px;overflow:visible">' +
        [30, 45, 60, 75, 90].map(function (n) { return '<a class="chip' + (days === n ? ' chip--on' : '') + '" href="javascript:void 0" data-act="set-days" data-arg="' + n + '">' + n + '天</a>'; }).join('') +
        '</div></div>' +
        '<div class="row" style="justify-content:space-between;align-items:flex-start;padding-top:2px"><div>' +
        '<div class="t14 b6">工作日排期模式</div><div class="t11 muted" style="margin-top:2px">开启后自动规避周六日与中国法定假期</div></div>' +
        '<span class="switch ' + (wdInit ? 'switch--on' : '') + '" role="switch" id="f-workday" aria-checked="' + (wdInit ? 'true' : 'false') + '"></span></div>' +
        '<div class="est"><div class="k">' + U.ic('e-clock', 'ic--16') + '系统联动预计竣工日</div>' +
        '<div class="v" id="f-est">' + est.end + '</div>' +
        '<div class="n" id="f-est-note">' + estNote(est, wdInit) + '</div></div>' +
        '</div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>' + U.ic('e-snaps', 'ic--18') + '工程生命周期与结清风控</h2>' +
        '<span class="r"><span class="t11" style="color:var(--accent);font-weight:600">防坏账漏账</span></span></div>' +
        '<div class="card-bd card-bd--form"><div class="field-lb" style="margin-bottom:8px">当前工程状态</div><div class="life">' +
        [['ACTIVE', '进行中', '正常施工记账'], ['DONE', '已完工', '工序完毕待结'], ['CLOSED', '已结清', '款项两清归档']].map(function (s) {
          return '<a href="javascript:void 0" data-act="set-status" data-arg="' + s[0] + '" class="' + (status === s[0] ? 'on' : '') + '"><b>' + s[1] + '</b><span>' + s[2] + '</span></a>';
        }).join('') + '</div></div></section>';

      html += '<a class="card" style="margin-top:var(--s3);display:flex;align-items:center;gap:var(--s2);padding:14px var(--s4)" href="#/project-nodes/' + (p ? p.id : '') + '" data-act="nodes-link">' +
        U.ic('e-snaps', 'ic--18') + '<span class="t14 b7">合同节点款计划</span>' +
        '<span class="badge b-neutral">' + (p ? GZ.domain.projectNodes(p.id).length : 5) + ' 期里程碑</span>' +
        '<span class="t12 muted hide-narrow" style="margin-left:auto">展开查看</span>' + U.ic('chr', 'ic--18') + '</a>';

      html += '</main><div class="dock"><div class="actionbar">' +
        '<a class="btn btn--ghost" href="#/' + (editing ? 'project/' + p.id : 'projects') + '" style="flex:0 0 116px">取消返回</a>' +
        '<button class="btn btn--primary" type="button" data-act="save-project" data-arg="' + (editing ? p.id : 'new') + '">' +
        U.ic('check', 'ic--18') + (editing ? '保存修改' : '确认建档并保存') + '</button></div></div>';
      return { html: html, title: title };
    },
    mount: function (ctx) {
      var amount = document.getElementById('f-amount');
      /* UX-318：新建项目草稿，输入即存本机；建档成功后清除 */
      var DKEY = 'gz-pj-draft-v1';
      var isNew = !ctx.seg[1] || ctx.seg[1] === 'new';
      var draftFields = ['f-name', 'f-contract-no', 'f-addr', 'f-start', 'f-days', 'f-amount'];
      if (isNew) {
        var dd = null;
        try { dd = JSON.parse(localStorage.getItem(DKEY) || 'null'); } catch (e) { dd = null; }
        if (dd && dd.name) {
          draftFields.forEach(function (id) {
            var el = document.getElementById(id);
            if (el && dd[id] != null && dd[id] !== '') el.value = dd[id];
          });
          U.toast('已恢复上次未保存的草稿');
        }
        var persist = function () {
          var o = {};
          draftFields.forEach(function (id) {
            var el = document.getElementById(id);
            if (el) o[id] = el.value;
          });
          try { localStorage.setItem(DKEY, JSON.stringify(o)); } catch (e) {}
        };
        draftFields.forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.addEventListener('input', persist);
        });
        if (amount && dd && dd['f-amount']) {
          var c0 = GZ.parseYuan(amount.value);
          document.getElementById('f-capital').textContent = c0 ? GZ.capital(c0) : '待填写';
        }
      }
      function updateCapital() {
        var c = GZ.parseYuan(amount.value);
        document.getElementById('f-capital').textContent = c ? GZ.capital(c) : '待填写';
      }
      if (amount) {
        amount.addEventListener('input', updateCapital);
        amount.addEventListener('blur', function () {
          var c = GZ.parseYuan(amount.value);
          if (c) amount.value = GZ.centsToInput(c);
          updateCapital();
        });
      }
      var days = document.getElementById('f-days'), start = document.getElementById('f-start');
      var wdEl = document.getElementById('f-workday');
      /* GZ-RB-021 合同编号：失焦即校验唯一性，重复时提示占用项目 */
      var cno = document.getElementById('f-contract-no');
      var cnoHint = document.getElementById('f-contract-no-hint');
      if (cno) {
        var selfId = (ctx.seg[1] && ctx.seg[1] !== 'new') ? ctx.seg[1] : null;
        cno.addEventListener('blur', function () {
          var v = (cno.value || '').trim();
          if (!v) {
            if (cnoHint) { cnoHint.textContent = '默认按工程代码规则自动生成，可自行更改；全库唯一。'; cnoHint.style.color = ''; }
            return;
          }
          var msg = GZ.domain.contractNoConflictMsg(v, selfId);
          if (cnoHint) {
            cnoHint.textContent = msg || '默认按工程代码规则自动生成，可自行更改；全库唯一。';
            cnoHint.style.color = msg ? 'var(--danger, #c0392b)' : '';
          }
          if (msg) U.toast(msg, 'err');
        });
      }
      function workdayOn() { return !!(wdEl && wdEl.classList.contains('switch--on')); }
      function syncWdBits() {
        var on = workdayOn(), b = document.getElementById('f-wd-badge');
        if (b) {
          b.textContent = on ? '智能跳过节假日' : '按日历日排期';
          b.className = 'badge ' + (on ? 'b-ok' : 'b-neutral');
        }
      }
      function updateEst() {
        var n = parseInt(days.value.replace(/[^\d]/g, ''), 10) || 0;
        var s = start.value.replace(/\//g, '-');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !n) return;
        var e = estimate(s, n, workdayOn());
        document.getElementById('f-est').textContent = e.end;
        document.getElementById('f-est-note').innerHTML = estNote(e, workdayOn());
      }
      if (days) { days.addEventListener('input', updateEst); start.addEventListener('change', updateEst); }
      if (wdEl) wdEl.addEventListener('click', function () {
        wdEl.classList.toggle('switch--on');
        wdEl.setAttribute('aria-checked', workdayOn() ? 'true' : 'false');
        GZ.haptic(8);
        syncWdBits();
        updateEst();
        U.toast(workdayOn() ? '已开启工作日排期' : '已改为按日历日排期');
      });
    }
  });

  var statusSel = 'ACTIVE';
  GZ.action('set-status', function (el) { statusSel = el.getAttribute('data-arg'); GZ.reload(); });
  GZ.action('set-days', function (el) {
    var v = el.getAttribute('data-arg');
    var d = document.getElementById('f-days'); if (d) { d.value = v; d.dispatchEvent(new Event('input')); }
    GZ.$$('.chips .chip[data-act="set-days"]').forEach(function (c) { c.classList.toggle('chip--on', c === el); });
  });
  GZ.action('nodes-link', function (el) {
    if (!el.getAttribute('href') || el.getAttribute('href') === '#/project-nodes/') {
      GZ.ui.toast('先保存项目，再配置节点款计划');
    }
  });
  GZ.action('save-project', function (el) {
    var id = el.getAttribute('data-arg');
    var name = (document.getElementById('f-name').value || '').trim();
    var owner = (document.getElementById('c-name').value || '').trim();
    var phone = (document.getElementById('c-tel').value || '').trim();
    var amountRaw = (document.getElementById('f-amount').value || '').trim();
    var amount = GZ.parseYuan(amountRaw);
    var start = (document.getElementById('f-start').value || '').replace(/\//g, '-');
    var days = parseInt((document.getElementById('f-days').value || '').replace(/[^\d]/g, ''), 10) || 0;
    var wd = document.getElementById('f-workday').classList.contains('switch--on');
    if (!name) { GZ.ui.toast('请填写项目全称', 'err'); return; }
    if (!owner) { GZ.ui.toast('请填写业主姓名', 'err'); return; }
    if (!phone) { GZ.ui.toast('请填写联系电话', 'err'); return; }
    if (!/^1\d{10}$/.test(phone.replace(/\s/g, ''))) { GZ.ui.toast('请输入 11 位有效手机号', 'err'); return; }
    if (!amount) { GZ.ui.toast('请填写合同金额', 'err'); return; }
    if (/^-/.test(amountRaw)) { GZ.ui.toast('合同金额不能为负数', 'err'); return; }
    if (amount > 99999999999) { GZ.ui.toast('金额超出上限', 'err'); return; }
    if (!GZ.isRealDate(start)) { GZ.ui.toast('开工日期无效，请重新选择', 'err'); return; }
    if (!days) { GZ.ui.toast('请填写施工工期', 'err'); return; }
    /* GZ-RB-021 合同编号：必填 + 全库唯一（重复时指出占用项目） */
    var contractNo = ((document.getElementById('f-contract-no') || {}).value || '').trim();
    if (!contractNo) { GZ.ui.toast('请填写合同编号', 'err'); return; }
    var selfId = id === 'new' ? null : id;
    var conflictMsg = GZ.domain.contractNoConflictMsg(contractNo, selfId);
    if (conflictMsg) { GZ.ui.toast(conflictMsg, 'err'); return; }
    /* GZ-RB-021 项目负责人指向原班组字段：select 取对象名与 id，input 取文本 */
    var mgrEl = document.getElementById('f-manager');
    var manager = '', managerPartyId = null;
    if (mgrEl && mgrEl.tagName === 'SELECT') {
      var opt = mgrEl.options[mgrEl.selectedIndex];
      manager = opt ? (opt.getAttribute('data-name') || opt.textContent) : '';
      managerPartyId = mgrEl.value || null;
    } else if (mgrEl) {
      manager = (mgrEl.value || '').trim();
    }
    var db = GZ.store.get();
    var code;
    if (id === 'new') {
      var yy = GZ.parseISO(start).getFullYear();
      var seq = db.projects.filter(function (x) { return x.code && x.code.indexOf('GZ-' + yy) === 0; }).length + 1;
      code = 'GZ-' + yy + '-' + String(seq).padStart(2, '0');
    } else {
      code = (GZ.store.proj(id) || {}).code;
    }
    var est = estimate(start, days, wd);
    var status = statusSel;
    if (id === 'new') {
      var p = {
        id: GZ.uid('pj'), code: code, contract_no: contractNo,
        name: name, short: name.split(' ').slice(-1)[0], owner_name: owner, owner_phone: phone,
        address: (document.getElementById('f-addr').value || '').trim(),
        manager: manager, manager_party_id: managerPartyId,
        contract_cents: amount, start_on: start, duration_days: days, workday_mode: wd ? 1 : 0,
        planned_end_on: est.end, status: status, archived_at: null, note: '', deleted_at: null
      };
      db.projects.push(p);
      /* 默认 5 期节点款 */
      [[15, '拆除与墙体砌筑'], [25, '水电开槽排管完工'], [30, '泥瓦铺贴与木作吊顶'], [20, '油漆乳胶漆涂刷'], [10, '设备安装与竣工验收']].forEach(function (n, i) {
        db.nodes.push({
          id: GZ.uid('n'), project_id: p.id, seq: i + 1, name: n[1], short: n[1].slice(0, 4),
          ratio_bp: n[0] * 100, amount_cents: Math.round(amount * n[0] / 100),
          due_on: GZ.addDays(est.end, -(4 - i) * 20), state: 'PLANNED', completed_on: null
        });
      });
      GZ.store.audit('project', 'CREATE', null, p);
      GZ.store.save();
      try { localStorage.removeItem('gz-pj-draft-v1'); } catch (e) {}
      GZ.ui.toast('项目已建档');
      GZ.go('project/' + p.id);
    } else {
      var old = GZ.store.proj(id);
      if (old) {
        Object.assign(old, {
          name: name, code: code, contract_no: contractNo,
          owner_name: owner, owner_phone: phone,
          address: (document.getElementById('f-addr').value || '').trim(),
          manager: manager, manager_party_id: managerPartyId,
          contract_cents: amount, start_on: start, duration_days: days,
          workday_mode: wd ? 1 : 0, planned_end_on: est.end, status: status
        });
        GZ.store.audit('project', 'UPDATE', null, old);
        GZ.store.save();
      }
      GZ.ui.toast('项目已更新');
      GZ.go('project/' + id);
    }
  });
})(window);
