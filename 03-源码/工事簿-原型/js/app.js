/* 工事簿 · 主应用 */
(function () {
  'use strict';

  const { $, $$, esc, icon, toast } = UI;
  const view = $('#view');
  const fab = $('#fab');
  const TAGS = ['材料缺失', '安全提醒', '需返工', '待付款', '联系班组', '晨会'];

  let route = '#/home';
  let lastRoute = '';
  let searchTimer = null;
  const state = { range: 'all', type: 'all', status: 'all', q: '', date: null };

  const App = {};

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }

  function online() {
    return navigator.onLine !== false;
  }

  function moduleById(id) {
    return (window.MODULES || []).find((m) => m.id === id) || null;
  }

  function enabledModules() {
    const ids = Store.enabledModules();
    return (window.MODULES || []).filter((m) => m.core || ids.indexOf(m.id) >= 0);
  }

  /* ============================================================
     首页
     ============================================================ */
  function renderHome() {
    const stats = Store.statsToday();
    const due = Store.due();
    const todos = Store.todos().slice(0, 3);
    const recent = Store.items.slice(0, 5);
    const mods = enabledModules();
    const noData = Store.items.length === 0;
    const now = new Date();
    const dateLine = (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()];

    const todoHTML = todos.length
      ? '<div class="todo-list">' + todos.map((it, i) => {
          const remClass = it.reminderAt
            ? (it.reminderAt <= Date.now() ? 'over' : (it.reminderAt - Date.now() < 3600000 ? 'soon' : ''))
            : '';
          return '<div class="todo" data-id="' + it.id + '" role="button" tabindex="0">' +
            '<button class="chk" type="button" data-chk="' + it.id + '" aria-label="标记完成">' + icon('check') + '</button>' +
            '<div class="tinfo"><b>' + esc(it.text || '费用记录') + '</b>' +
              '<span class="' + remClass + '">' +
                icon('clock') + esc(it.reminderAt ? Model.dueStamp(it.reminderAt) + ' · ' + Model.countdown(it.reminderAt) : Model.stamp(it.createdAt)) +
              '</span>' +
            '</div>' +
            (it.expense ? '<span class="ramt ' + it.expense.dir + '" style="font-size:13px">' + (it.expense.dir === 'in' ? '+' : '-') + Model.money(it.expense.amount) + '</span>' : '') +
          '</div>';
        }).join('') + '</div>'
      : '<div class="empty" style="margin:0 16px">' +
          '<div class="eico">' + icon(noData ? 'note' : 'check', 'ic-lg') + '</div>' +
          '<b>' + (noData ? '还没有记录' : '今天没有待办') + '</b>' +
          '<p>' + (noData ? '文字、语音、拍照都能记，还能顺手记一笔费用。' : '现场临时事项，想到就记一条，别靠脑子记。') + '</p>' +
          '<button type="button" data-new>' + (noData ? '记第一件事' : '记一件') + '</button>' +
        '</div>';

    const recentHTML = recent.length
      ? '<div class="todo-list">' + recent.map((it) => recRow(it, { stamp: true })).join('') + '</div>'
      : '';

    const modHTML = mods.map((m) => {
      const href = m.id === 'notes' ? '#/list' : '#/m/' + m.id;
      return '<a class="mod" href="' + href + '">' +
        '<span class="mico">' + icon(m.icon) + '</span>' +
        '<span><b>' + esc(m.name) + '</b><small>' + esc(m.desc) + '</small></span>' +
      '</a>';
    }).join('') +
      '<a class="mod add" href="#/me" data-modmanage>' +
        '<span class="mico">' + icon('plus') + '</span><b>添加板块</b>' +
      '</a>';

    view.innerHTML =
      '<div class="hero">' +
        '<div class="hero-top">' +
          '<div class="site">' + icon('pin') + '<span>' + esc(Store.siteName()) + '</span></div>' +
          '<span class="net ' + (online() ? '' : 'off') + '"><i></i>' + (online() ? '离线可用' : '离线记录中') + '</span>' +
        '</div>' +
        '<h1>现场的事，<em>随手记</em>。</h1>' +
        '<p class="hero-sub">' + dateLine + ' · 文字 / 语音 / 拍照，10 秒记下</p>' +
        '<div class="stats">' +
          '<div class="stat"><b>' + stats.count + '</b><span>今日记录</span></div>' +
          '<div class="stat"><b>' + stats.open + '</b><span>待办事项</span></div>' +
          '<div class="stat"><b>' + Model.money(stats.out) + '</b><span>今日支出</span></div>' +
        '</div>' +
      '</div>' +

      '<div class="quick">' +
        '<button class="qbtn" type="button" data-quick="photo">' +
          '<span class="ico">' + icon('camera') + '</span><b>拍照记事</b><small>拍完自动带时间地点</small>' +
        '</button>' +
        '<button class="qbtn" type="button" data-quick="audio">' +
          '<span class="ico">' + icon('mic') + '</span><b>语音记事</b><small>手脏不方便打字</small>' +
        '</button>' +
        '<button class="qbtn" type="button" data-quick="expense">' +
          '<span class="ico">' + icon('wallet') + '</span><b>记费用</b><small>账和事记在一起</small>' +
        '</button>' +
      '</div>' +

      (due.length
        ? '<div class="due-card" data-due="' + due[0].id + '" role="button" tabindex="0">' +
            '<div class="bicon">' + icon('bell') + '</div>' +
            '<div class="dtext"><b>' + due.length + ' 件到点提醒</b><span>' + esc(due[0].text || '费用记录') + '</span></div>' +
            '<span class="dgo">去处理 ›</span>' +
          '</div>'
        : '') +

      '<div class="section-head"><h2>还要处理</h2>' +
        '<a class="link" href="#/list" data-open-tasks>全部 ' + icon('chevron') + '</a></div>' +
      todoHTML +

      (recent.length
        ? '<div class="section-head"><h2>最近记录</h2><a class="link" href="#/list">全部 ' + icon('chevron') + '</a></div>' + recentHTML
        : '') +

      '<div class="section-head"><h2>现场板块</h2><span class="link">可扩展</span></div>' +
      '<div class="grid2" style="padding-bottom:8px">' + modHTML + '</div>' +
      '<div class="foot-note">数据只存在本机 · 断网也能记 · 通知需手动开启</div>';

    bindHome();
  }

  function bindHome() {
    $$('[data-quick]', view).forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.getAttribute('data-quick');
        if (q === 'photo') quickPhoto();
        else if (q === 'audio') App.openNew({ focus: 'audio' });
        else App.openNew({ expense: true });
      });
    });

    $$('[data-new]', view).forEach((b) => b.addEventListener('click', () => App.openNew()));

    $$('.todo[data-id]', view).forEach((row) => {
      row.addEventListener('click', () => App.openDetail(row.getAttribute('data-id')));
      const chk = row.querySelector('[data-chk]');
      if (chk) {
        chk.addEventListener('click', async (e) => {
          e.stopPropagation();
          await Store.setStatus(row.getAttribute('data-id'), true);
          toast('已完成', 'ok');
          renderHome();
        });
      }
    });

    $$('.rec[data-id]', view).forEach((row) => {
      row.addEventListener('click', () => App.openDetail(row.getAttribute('data-id')));
    });

    const due = $('[data-due]', view);
    if (due) due.addEventListener('click', () => App.openDetail(due.getAttribute('data-due')));

    const tasksLink = $('[data-open-tasks]', view);
    if (tasksLink) {
      tasksLink.addEventListener('click', (e) => {
        e.preventDefault();
        state.status = 'open';
        state.range = 'all';
        state.type = 'all';
        state.q = '';
        state.date = null;
        location.hash = '#/list';
      });
    }

    hydrateThumbs(view);
  }

  /* 拍照记事：在用户手势内直接唤起相机，拍完再打开记事弹层 */
  function quickPhoto() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    document.body.appendChild(input);
    let picked = false;

    input.addEventListener('change', async () => {
      picked = true;
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      try {
        const res = await Capture.compressPhoto(file, 1280, 0.72);
        App.openNew({ photos: [{ id: uuid(), w: res.w, h: res.h, blob: res.blob }] });
      } catch (e) {
        toast('照片处理失败，换一张试试', 'warn');
      }
    });
    input.click();
    setTimeout(() => { if (!picked) input.remove(); }, 120000);
  }

  /* 记录行 */
  function recRow(item, opts) {
    const o = opts || {};
    const done = item.status === 'done';
    const title = item.text || (item.expense ? '费用记录' : '现场记录');
    const time = o.stamp ? Model.stamp(item.createdAt) : Model.timeHM(item.createdAt);
    const tags = [];
    const cat = item.expense ? item.expense.cat : '';
    if (cat) tags.push('<span class="tag ' + (item.expense.dir === 'in' ? 'ok' : '') + '">' + esc(cat) + '</span>');
    (item.tags || []).slice(0, 2).forEach((t) => {
      if (t !== cat) tags.push('<span class="tag brand">' + esc(t) + '</span>');
    });
    if (item.reminderAt) {
      const over = item.reminderAt <= Date.now() && !done;
      tags.push('<span class="tag ' + (over ? 'danger' : 'warn') + '">' + icon('clock') + (over ? '已到点' : Model.dueStamp(item.reminderAt)) + '</span>');
    }
    if (item.photos && item.photos.length > 1) tags.push('<span class="tag">' + icon('image') + item.photos.length + '</span>');
    if (item.audios && item.audios.length) {
      const total = item.audios.reduce((s, a) => s + (a.duration || 0), 0);
      tags.push('<span class="tag">' + icon('mic') + Model.duration(total) + '</span>');
    }

    const sub = item.location && item.location.label
      ? item.location.label
      : (item.expense && item.expense.note ? item.expense.note : '');

    const amt = item.expense
      ? '<div class="ramt ' + item.expense.dir + '">' + (item.expense.dir === 'in' ? '+' : '-') + Model.money(item.expense.amount) + '</div>'
      : '';

    const chk = o.check
      ? '<button class="chk ' + (done ? 'on' : '') + '" type="button" data-chk="' + item.id + '" aria-label="' + (done ? '重新打开' : '标记完成') + '">' + icon('check') + '</button>'
      : '';

    const thumb = item.photos && item.photos.length
      ? '<div class="thumb-s" data-thumb="' + item.photos[0].id + '"></div>'
      : '';

    return '<div class="rec" data-id="' + item.id + '" role="button" tabindex="0">' +
      chk +
      '<div class="rmain">' +
        '<div class="rtop"><span class="rtime">' + esc(time) + '</span></div>' +
        '<div class="rtitle ' + (done ? 'done' : '') + '">' + esc(title) + '</div>' +
        (sub ? '<div class="rsub">' + esc(sub) + '</div>' : '') +
        (tags.length ? '<div class="rmeta">' + tags.join('') + '</div>' : '') +
      '</div>' +
      thumb + amt +
    '</div>';
  }

  async function hydrateThumbs(root) {
    const els = $$('[data-thumb]', root);
    for (const el of els) {
      const url = await DB.blobUrl(el.getAttribute('data-thumb'));
      if (url) el.style.backgroundImage = 'url("' + url + '")';
    }
  }

  /* ============================================================
     清单
     ============================================================ */
  const FILTERS = {
    range: { label: '日期', opts: [['all', '全部'], ['today', '今天'], ['week', '本周'], ['month', '本月'], ['custom', '指定日期']] },
    status: { label: '状态', opts: [['all', '全部'], ['open', '待办'], ['done', '已完成']] },
    type: { label: '类型', opts: [['all', '全部'], ['expense', '含费用'], ['note', '纯记事'], ['reminder', '有提醒']] }
  };

  function filterPill(key) {
    const def = FILTERS[key];
    const val = state[key];
    let text = (def.opts.find((o) => o[0] === val) || def.opts[0])[1];
    if (key === 'range' && val === 'custom' && state.date) {
      const d = new Date(state.date + 'T00:00:00');
      if (!isNaN(d.getTime())) text = (d.getMonth() + 1) + '/' + d.getDate();
    }
    return '<button class="filter-pill ' + (val !== 'all' ? 'on' : '') + '" type="button" data-filter="' + key + '">' +
      '<span>' + def.label + '</span><b>' + esc(text) + '</b>' + icon('chevron') + '</button>';
  }

  function renderList() {
    view.innerHTML =
      '<div class="list-head">' +
        '<div class="list-title"><h1>综合清单</h1><span class="count" id="listCount"></span></div>' +
        '<div class="search" id="searchBox">' +
          icon('search') +
          '<input id="searchInput" type="search" placeholder="搜事项、位置、费用类别" autocomplete="off" value="' + esc(state.q) + '">' +
          '<button class="clear" type="button" id="searchClear" aria-label="清空搜索" style="' + (state.q ? '' : 'display:none') + '">' + icon('close') + '</button>' +
        '</div>' +
        '<div class="filter-row" id="filterRow">' +
          filterPill('range') + filterPill('status') + filterPill('type') +
        '</div>' +
      '</div>' +
      '<div id="listBody"></div>';

    renderListBody();

    const input = $('#searchInput', view);
    input.addEventListener('input', () => {
      state.q = input.value;
      $('#searchClear', view).style.display = state.q ? '' : 'none';
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(renderListBody, 130);
    });
    $('#searchClear', view).addEventListener('click', () => {
      state.q = '';
      input.value = '';
      $('#searchClear', view).style.display = 'none';
      input.focus();
      renderListBody();
    });

    $$('#filterRow .filter-pill', view).forEach((btn) => {
      btn.addEventListener('click', () => openFilterSheet(btn.getAttribute('data-filter')));
    });
  }

  function openFilterSheet(key) {
    const def = FILTERS[key];
    if (!def) return;
    const selected = state[key];
    const datePicker = key === 'range'
      ? '<div class="filter-date" id="filterDateWrap" style="display:' + (selected === 'custom' ? 'block' : 'none') + '">' +
          '<div class="flabel"><b>选择日期</b><span>按创建时间查某一天</span></div>' +
          '<input type="date" class="input" id="filterDate" value="' + esc(state.date || '') + '">' +
          '<button class="row-btn primary" type="button" id="filterDateGo" style="margin-top:9px">查看这一天</button>' +
        '</div>'
      : '';

    const body = '<div class="filter-sheet">' + def.opts.map((o) =>
      '<button class="row" type="button" data-val="' + o[0] + '">' +
        '<span class="rbody"><b>' + o[1] + '</b></span>' +
        (selected === o[0] ? '<span class="rval ok">' + icon('check') + '</span>' : '<span class="rval">' + icon('chevron') + '</span>') +
      '</button>'
    ).join('') + datePicker + '</div>';

    UI.openSheet({
      title: '筛选 · ' + def.label,
      sub: '选择后立即生效',
      body: body,
      foot: '<button class="btn btn-ghost" type="button" id="filterReset" style="width:auto;flex:1">清除这个筛选</button>' +
            '<button class="btn btn-ghost" type="button" data-sheet-close>关闭</button>',
      onReady: (root) => {
        if (key === 'range') {
          const wrap = $('#filterDateWrap', root);
          const dateInput = $('#filterDate', root);
          $$('[data-val]', root).forEach((row) => {
            row.addEventListener('click', () => {
              const v = row.getAttribute('data-val');
              if (v === 'custom') {
                wrap.style.display = 'block';
                dateInput.focus();
                if (dateInput.showPicker) {
                  try { dateInput.showPicker(); } catch (e) { /* 部分浏览器不支持 */ }
                }
                return;
              }
              state.range = v;
              state.date = null;
              UI.closeSheet();
              renderList();
            });
          });
          dateInput.addEventListener('change', () => {
            if (!dateInput.value) return;
            state.range = 'custom';
            state.date = dateInput.value;
            UI.closeSheet();
            renderList();
          });
          $('#filterDateGo', root).addEventListener('click', () => {
            if (!dateInput.value) { toast('请选择日期', 'warn'); return; }
            state.range = 'custom';
            state.date = dateInput.value;
            UI.closeSheet();
            renderList();
          });
        } else {
          $$('[data-val]', root).forEach((row) => {
            row.addEventListener('click', () => {
              state[key] = row.getAttribute('data-val');
              UI.closeSheet();
              renderList();
            });
          });
        }

        $('#filterReset', root).addEventListener('click', () => {
          state[key] = 'all';
          if (key === 'range') state.date = null;
          UI.closeSheet();
          renderList();
        });
      }
    });
  }

  function renderListBody() {
    const body = $('#listBody');
    if (!body) return;
    const items = Store.query(state);
    const out = items.reduce((s, it) => s + (it.expense && it.expense.dir === 'out' ? Number(it.expense.amount) || 0 : 0), 0);
    const inSum = items.reduce((s, it) => s + (it.expense && it.expense.dir === 'in' ? Number(it.expense.amount) || 0 : 0), 0);
    const open = items.filter((x) => x.status === 'open').length;

    const countEl = $('#listCount', view);
    if (countEl) countEl.textContent = '共 ' + items.length + ' 条';

    if (!items.length) {
      body.innerHTML = '<div class="empty">' +
        '<div class="eico">' + icon('search', 'ic-lg') + '</div>' +
        '<b>没有匹配的记录</b><p>换个日期或关键词试试，也可以直接新建一条。</p>' +
        '<button type="button" data-new>随手记一条</button>' +
      '</div>' +
      '<div class="foot-note">记事与账目共用同一份清单，可随时切换筛选。</div>';
      $$('[data-new]', body).forEach((b) => b.addEventListener('click', () => App.openNew()));
      return;
    }

    // 按天分组
    const groups = [];
    items.forEach((it) => {
      const key = Model.dayKey(it.createdAt);
      let g = groups.find((x) => x.key === key);
      if (!g) {
        g = { key: key, day: Model.dayTitle(it.createdAt), items: [] };
        groups.push(g);
      }
      g.items.push(it);
    });

    const html = '<div class="sum-bar">' +
      '<span>共 <b>' + items.length + '</b> 条</span><span class="dot"></span>' +
      '<span>待办 <b>' + open + '</b></span><span class="dot"></span>' +
      '<span>支出 <b>' + Model.money(out) + '</b></span>' +
      (inSum ? '<span class="dot"></span><span>收入 <b>' + Model.money(inSum) + '</b></span>' : '') +
    '</div>' +
    groups.map((g) => {
      const gOut = g.items.reduce((s, it) => s + (it.expense && it.expense.dir === 'out' ? Number(it.expense.amount) || 0 : 0), 0);
      return '<div class="day-group">' +
        '<div class="day-head"><b>' + esc(g.day.main) + '<small>' + esc(g.day.sub) + '</small></b>' +
          (gOut ? '<span>支出 ' + Model.money(gOut) + '</span>' : '<span>' + g.items.length + ' 条</span>') +
        '</div>' +
        '<div class="day-card">' + g.items.map((it) => recRow(it, { check: true })).join('') + '</div>' +
      '</div>';
    }).join('') +
    '<div class="foot-note">点圆圈可快速完成 · 点整条查看详情<br>筛选：' +
      (state.range === 'custom' && state.date ? '指定日期 ' + esc(state.date) : ({ all: '全部日期', today: '今天', week: '本周', month: '本月', custom: '指定日期' })[state.range]) + ' / ' +
      ({ all: '全部状态', open: '待办', done: '已完成' })[state.status] + ' / ' +
      ({ all: '全部类型', expense: '含费用', note: '纯记事', reminder: '有提醒' })[state.type] +
    '</div>';

    body.innerHTML = html;
    bindListRows();
    hydrateThumbs(body);
  }

  function bindListRows() {
    const body = $('#listBody');
    if (!body) return;
    $$('.rec[data-id]', body).forEach((row) => {
      row.addEventListener('click', () => App.openDetail(row.getAttribute('data-id')));
    });
    $$('[data-chk]', body).forEach((chk) => {
      chk.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = chk.getAttribute('data-chk');
        const item = Store.get(id);
        if (!item) return;
        await Store.setStatus(id, item.status !== 'done');
        renderListBody();
        toast(item.status === 'done' ? '已完成' : '已重新打开', 'ok');
      });
    });
  }

  /* ============================================================
     我的
     ============================================================ */
  function renderMe() {
    const mods = enabledModules();
    const photos = Store.items.reduce((s, it) => s + (it.photos ? it.photos.length : 0), 0);
    const audios = Store.items.reduce((s, it) => s + (it.audios ? it.audios.length : 0), 0);

    view.innerHTML =
      '<div class="me-head">' +
        '<div class="avatar">工</div>' +
        '<div class="who"><b>现场负责人</b>' +
          '<span>' + icon('pin') + esc(Store.siteName()) + '</span></div>' +
        '<button class="icon-btn" type="button" id="editSite" aria-label="编辑工地名称">' + icon('edit') + '</button>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><b>提醒与通知</b></div>' +
        '<button class="row" type="button" id="notifRow">' +
          '<span class="rico">' + icon('bell') + '</span>' +
          '<span class="rbody"><b>到点通知</b><span id="notifDesc">检查中…</span></span>' +
          '<span class="rval" id="notifVal">›</span>' +
        '</button>' +
        '<button class="row" type="button" id="testNotif">' +
          '<span class="rico">' + icon('alert') + '</span>' +
          '<span class="rbody"><b>发一条测试提醒</b><span>确认通知能到达通知栏</span></span>' +
          '<span class="rval">' + icon('chevron') + '</span>' +
        '</button>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><b>板块管理</b><span style="font-size:10.5px;color:var(--muted)">共 ' + (window.MODULES || []).length + ' 个</span></div>' +
        (window.MODULES || []).map((m) => {
          const on = m.core || mods.indexOf(m) >= 0;
          return '<button class="row" type="button" data-mod="' + m.id + '">' +
            '<span class="rico">' + icon(m.icon) + '</span>' +
            '<span class="rbody"><b>' + esc(m.name) + (m.core ? ' · 常开' : '') + '</b><span>' + esc(m.desc) + '</span></span>' +
            '<span class="sw ' + (on ? 'on' : '') + '" data-sw="' + m.id + '"></span>' +
          '</button>';
        }).join('') +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><b>数据与本机</b></div>' +
        '<div class="row">' +
          '<span class="rico">' + icon('database') + '</span>' +
          '<span class="rbody"><b>本地记录</b><span id="storageSub">' + photos + ' 张照片 · ' + audios + ' 段语音</span></span>' +
          '<span class="rval">' + Store.items.length + ' 条</span>' +
        '</div>' +
        '<button class="row" type="button" id="exportBtn">' +
          '<span class="rico">' + icon('download') + '</span>' +
          '<span class="rbody"><b>导出数据</b><span>JSON 备份 · 不含照片语音</span></span>' +
          '<span class="rval">' + icon('chevron') + '</span>' +
        '</button>' +
        '<button class="row" type="button" id="seedBtn">' +
          '<span class="rico">' + icon('refresh') + '</span>' +
          '<span class="rbody"><b>重新载入示例数据</b><span>会替换当前全部记录</span></span>' +
          '<span class="rval">' + icon('chevron') + '</span>' +
        '</button>' +
        '<button class="row" type="button" id="clearBtn">' +
          '<span class="rico" style="background:var(--danger-soft);color:var(--danger);border-color:#F2D0D0">' + icon('trash') + '</span>' +
          '<span class="rbody"><b style="color:var(--danger)">清空本机数据</b><span>照片与语音一并删除，不可恢复</span></span>' +
          '<span class="rval">' + icon('chevron') + '</span>' +
        '</button>' +
      '</div>' +

      '<div class="note-box"><b>离线可用：</b>所有记录存在本机浏览器数据库（IndexedDB），断网也能记事、拍照、记账和查看清单；本原型不上传服务器。</div>' +

      '<div class="foot-note">工事簿 0.1.0 · 现场随手记原型<br>为工地临时事项场景设计 · 数据不出本机</div>';

    bindMe();
  }

  function bindMe() {
    $('#editSite', view).addEventListener('click', openSiteEditor);

    $('#notifRow', view).addEventListener('click', async () => {
      if (!UI.notifSupported()) { toast('当前环境不支持系统通知'); return; }
      const p = await UI.requestPermission();
      renderMe();
      toast(p === 'granted' ? '通知已开启' : '通知未开启，可在浏览器设置中允许', p === 'granted' ? 'ok' : 'warn');
    });

    $('#testNotif', view).addEventListener('click', async () => {
      if (!UI.notifSupported()) { toast('当前环境不支持系统通知'); return; }
      let p = Notification.permission;
      if (p !== 'granted') p = await UI.requestPermission();
      if (p !== 'granted') { toast('请先允许通知权限', 'warn'); return; }
      await UI.notify('工事簿 · 测试提醒', '到点提醒会像这样出现在通知栏。');
      toast('已发送测试提醒');
    });

    $$('[data-mod]', view).forEach((row) => {
      row.addEventListener('click', () => {
        const id = row.getAttribute('data-mod');
        const mod = moduleById(id);
        if (!mod) return;
        if (mod.core) { toast('「' + mod.name + '」是核心板块，常开'); return; }
        const ids = Store.enabledModules();
        const on = ids.indexOf(id) >= 0;
        const next = on ? ids.filter((x) => x !== id) : ids.concat(id);
        Store.setEnabledModules(next);
        renderMe();
        toast(on ? '已关闭「' + mod.name + '」' : '已添加「' + mod.name + '」到首页', 'ok');
      });
    });

    $('#exportBtn', view).addEventListener('click', async () => {
      const blob = await Store.exportJSON();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      a.href = url;
      a.download = '工事簿-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('已导出文字与账目（不含照片语音）', 'ok');
    });

    $('#seedBtn', view).addEventListener('click', async () => {
      if (Store.items.length && !confirm('会清空并替换当前全部记录，照片和语音也会删除。确定载入示例？')) return;
      await Store.seed(true);
      render();
      toast('示例数据已载入', 'ok');
    });

    $('#clearBtn', view).addEventListener('click', async () => {
      if (!confirm('清空本机全部记录、照片和语音？此操作不可恢复。')) return;
      await DB.clearAll();
      Store.items = [];
      localStorage.setItem('gsb.seededAt', '0');
      render();
      toast('已清空');
    });

    checkNotifStatus();

    DB.estimate().then((est) => {
      const el = $('#storageSub');
      if (!el || !est) return;
      const p = Store.items.reduce((s, it) => s + (it.photos ? it.photos.length : 0), 0);
      const a = Store.items.reduce((s, it) => s + (it.audios ? it.audios.length : 0), 0);
      const mb = est.usage / 1024 / 1024;
      const size = mb < 1 ? Math.max(1, Math.round(est.usage / 1024)) + ' KB' : mb.toFixed(1) + ' MB';
      el.textContent = p + ' 张照片 · ' + a + ' 段语音 · 占用 ' + size;
    });
  }

  async function checkNotifStatus() {
    const desc = $('#notifDesc');
    const val = $('#notifVal');
    if (!desc || !val) return;
    if (!UI.notifSupported()) {
      desc.textContent = '当前环境不支持系统通知';
      val.textContent = '—';
      return;
    }
    const p = Notification.permission;
    if (p === 'granted') {
      desc.textContent = '已开启 · 到点推送到通知栏';
      val.textContent = '已开启';
      val.className = 'rval ok';
    } else if (p === 'denied') {
      desc.textContent = '被系统拒绝 · 可在浏览器设置中允许';
      val.textContent = '被拒绝';
      val.className = 'rval warn';
    } else {
      desc.textContent = '未开启 · 点击申请权限';
      val.textContent = '去开启';
      val.className = 'rval';
    }
  }

  function openSiteEditor() {
    UI.openSheet({
      title: '工地名称',
      sub: '显示在首页顶部，只存本机',
      body:
        '<div class="field"><div class="flabel"><b>项目 / 楼栋</b><span>例：城东项目部 · 3#楼</span></div>' +
        '<input class="input" id="fSite" maxlength="30" value="' + esc(Store.siteName()) + '" data-autofocus></div>' +
        '<div class="note-box" style="margin:0">建议写“项目名 · 楼栋/工区”，现场一眼能对上。</div>',
      foot: '<button class="btn btn-ghost" type="button" data-sheet-close>取消</button>' +
            '<button class="btn btn-primary" type="button" id="saveSite">保存</button>',
      autofocus: true,
      onReady: (root) => {
        const input = $('#fSite', root);
        const save = () => {
          const v = input.value.trim();
          if (!v) { toast('名称不能为空', 'warn'); input.focus(); return; }
          Store.setSiteName(v);
          UI.closeSheet();
          render();
          toast('已更新工地名称', 'ok');
        };
        $('#saveSite', root).addEventListener('click', save);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
      }
    });
  }

  /* ============================================================
     板块路由
     ============================================================ */
  function renderModule(id) {
    const mod = moduleById(id);
    if (!mod || !mod.mount) {
      toast('板块不存在');
      location.hash = '#/home';
      return;
    }
    view.innerHTML = '';
    view.removeAttribute('data-module');
    view.setAttribute('data-module', id);
    mod.mount(view);
    view.scrollTop = 0;
  }

  /* ============================================================
     详情
     ============================================================ */
  App.openDetail = function (id, opts) {
    const item = Store.get(id);
    if (!item) { toast('记录不存在'); return; }
    const done = item.status === 'done';
    const title = item.text || (item.expense ? '费用记录' : '现场记录');

    const photoHTML = item.photos && item.photos.length
      ? '<div class="detail-photos ' + (item.photos.length === 1 ? 'single' : (item.photos.length === 2 ? 'double' : '')) + '">' + item.photos.map((p, i) =>
          '<button type="button" data-photo="' + p.id + '" aria-label="查看第 ' + (i + 1) + ' 张照片"><span style="display:block;width:100%;height:100%;background:var(--surface-2)"></span></button>'
        ).join('') + '</div>'
      : '';

    const audioHTML = (item.audios || []).map((a) =>
      '<div class="audio-row" data-audio="' + a.id + '">' +
        '<button class="play" type="button" aria-label="播放语音">' + icon('play') + '</button>' +
        '<div class="abar"><i></i></div>' +
        '<span class="adur">' + Model.duration(a.duration || 0) + '</span>' +
      '</div>'
    ).join('');

    const tagHTML = (item.tags || []).length
      ? '<div class="detail-meta">' + item.tags.map((t) => '<span class="tag brand">' + esc(t) + '</span>').join('') +
        (item.expense ? '<span class="tag">' + esc(item.expense.cat) + '</span>' : '') + '</div>'
      : (item.expense ? '<div class="detail-meta"><span class="tag">' + esc(item.expense.cat) + '</span></div>' : '');

    const locHTML = item.location && item.location.label
      ? '<div class="detail-time" style="margin-top:12px">' + icon('pin') +
          esc(item.location.label) + (item.location.lat ? ' · GPS ±' + item.location.acc + 'm' : '') +
        '</div>'
      : '';

    const expHTML = item.expense
      ? '<div class="expense-box">' +
          '<div class="etop"><span>' + (item.expense.dir === 'in' ? '收入' : '支出') + ' · ' + esc(item.expense.cat) + '</span>' +
            '<b>' + (item.expense.dir === 'in' ? '+' : '-') + Model.money(item.expense.amount) + '</b></div>' +
          (item.expense.note ? '<div class="esub">' + icon('wallet', 'ic-sm') + esc(item.expense.note) + '</div>' : '') +
        '</div>'
      : '';

    const remHTML = item.reminderAt
      ? '<div class="rem-box">' + icon('bell') +
          '<span class="rt"><b>' + esc(Model.dueStamp(item.reminderAt)) + '</b> · ' +
          (done ? '已完成' : (item.reminderAt <= Date.now() ? '已到点' : Model.countdown(item.reminderAt))) +
          '</span><span class="tag ' + (item.reminderAt <= Date.now() && !done ? 'danger' : 'warn') + '">' +
          (item.reminderFired ? '已推送' : '待推送') + '</span></div>'
      : '';

    UI.openSheet({
      title: '事项详情',
      sub: Model.stamp(item.createdAt) + (done ? ' · 已完成' : ' · 待办中'),
      replace: !!opts && !!opts.replace,
      body:
        '<div class="detail-text ' + (done ? 'done' : '') + '" style="' + (done ? 'color:var(--muted);text-decoration:line-through' : '') + '">' + esc(title) + '</div>' +
        tagHTML + locHTML + photoHTML + audioHTML + expHTML + remHTML +
        '<div class="detail-actions">' +
          '<button class="btn ' + (done ? 'btn-ghost' : 'btn-primary') + '" type="button" id="dToggle" style="width:auto">' +
            icon(done ? 'refresh' : 'check') + (done ? '重新打开' : '标记完成') +
          '</button>' +
          '<button class="btn btn-ghost" type="button" id="dEdit" style="width:auto">' + icon('edit') + '编辑</button>' +
        '</div>' +
        '<button class="row" type="button" id="dDelete" style="margin-top:12px;border:1px solid #F2D0D0;border-radius:var(--r-md);background:var(--danger-soft)">' +
          '<span class="rico" style="background:#fff;color:var(--danger);border-color:#F2D0D0">' + icon('trash') + '</span>' +
          '<span class="rbody"><b style="color:var(--danger)">删除这条记录</b></span>' +
        '</button>',
      onReady: (root) => {
        hydrateDetailPhotos(root, item);

        $$('.audio-row', root).forEach((row) => {
          const aid = row.getAttribute('data-audio');
          const btn = row.querySelector('.play');
          btn.addEventListener('click', async () => {
            const url = await DB.blobUrl(aid);
            if (!url) { toast('语音文件缺失'); return; }
            $$('.audio-row', root).forEach((r) => {
              r.querySelector('.abar i').style.width = '0%';
              r.querySelector('.play use').setAttribute('href', '#i-play');
            });
            const bar = row.querySelector('.abar i');
            const use = row.querySelector('.play use');
            UI.toggleAudio(url, (p) => {
              bar.style.width = (p * 100) + '%';
              use.setAttribute('href', UI.audioPlaying(url) ? '#i-pause' : '#i-play');
            }, () => {
              use.setAttribute('href', '#i-play');
              bar.style.width = '0%';
            });
            use.setAttribute('href', UI.audioPlaying(url) ? '#i-pause' : '#i-play');
          });
        });

        $('#dToggle', root).addEventListener('click', async () => {
          await Store.setStatus(item.id, !done);
          UI.closeSheet();
          render();
          toast(done ? '已重新打开' : '已完成', 'ok');
        });

        $('#dEdit', root).addEventListener('click', () => {
          openEditor(item, true);
        });

        $('#dDelete', root).addEventListener('click', async () => {
          if (!confirm('删除这条记录？照片和语音会一并删除，不可恢复。')) return;
          await Store.remove(item.id);
          UI.closeSheet();
          render();
          toast('已删除');
        });
      },
      onClose: () => {
        UI.stopAudio();
      }
    });
  };

  function hydrateDetailPhotos(root, item) {
    $$('[data-photo]', root).forEach(async (btn) => {
      const url = await DB.blobUrl(btn.getAttribute('data-photo'));
      if (!url) return;
      btn.innerHTML = '<img alt="现场照片" src="' + url + '">';
      btn.addEventListener('click', () => UI.lightbox(url));
    });
  }

  /* ============================================================
     新建 / 编辑
     ============================================================ */
  App.openNew = function (prefill) {
    const p = prefill || {};
    const draft = {
      editingId: null,
      text: p.text || '',
      tags: p.tags ? p.tags.slice() : [],
      photos: p.photos ? p.photos.slice() : [],
      audios: [],
      droppedPhotos: [],
      droppedAudios: [],
      placeText: p.placeText || '',
      loc: null,
      located: false,
      locState: 'loading',
      expenseOn: !!p.expense,
      amount: '',
      dir: 'out',
      cat: '材料',
      expNote: '',
      reminderOn: false,
      reminderAt: null,
      _urls: []
    };

    if (p.reminderAt) {
      draft.reminderOn = true;
      draft.reminderAt = p.reminderAt;
    }
    openEditorSheet(draft, false, p.focus);
  };

  function openEditor(item, replace) {
    const draft = {
      editingId: item.id,
      text: item.text || '',
      tags: (item.tags || []).slice(),
      photos: (item.photos || []).map((p) => ({ id: p.id, w: p.w, h: p.h })),
      audios: (item.audios || []).map((a) => ({ id: a.id, duration: a.duration })),
      droppedPhotos: [],
      droppedAudios: [],
      placeText: (item.location && item.location.place) ||
        (item.location && item.location.label && !/^GPS/.test(item.location.label) ? item.location.label : ''),
      loc: item.location && item.location.lat ? { lat: item.location.lat, lng: item.location.lng, acc: item.location.acc } : null,
      located: !!(item.location && item.location.lat),
      locState: item.location && item.location.lat ? 'ok' : (item.location && item.location.label ? 'manual' : 'ok'),
      expenseOn: !!item.expense,
      amount: item.expense ? String(item.expense.amount) : '',
      dir: item.expense ? item.expense.dir : 'out',
      cat: item.expense ? item.expense.cat : '材料',
      expNote: item.expense ? (item.expense.note || '') : '',
      reminderOn: !!item.reminderAt,
      reminderAt: item.reminderAt || null,
      _urls: []
    };
    openEditorSheet(draft, !!replace);
  }

  function locHTML(draft) {
    if (draft.located) {
      return icon('pin') +
        '<div class="ltext"><b>' + draft.loc.lat.toFixed(5) + ', ' + draft.loc.lng.toFixed(5) + '</b>' +
        '<span>GPS 精度 ±' + draft.loc.acc + 'm</span></div>' +
        '<button type="button" data-loc-retry>重定位</button>';
    }
    if (draft.locState === 'loading') {
      return icon('pin') + '<div class="ltext"><b class="pulse">正在获取位置…</b><span>工地信号弱时可能较慢</span></div>';
    }
    if (draft.locState === 'fail') {
      return icon('pin') + '<div class="ltext"><b>未获取到位置</b><span>可手动填写位置备注</span></div>' +
        '<button type="button" data-loc-retry>重试</button>';
    }
    return icon('pin') + '<div class="ltext"><b>已手动填写位置</b><span>点重定位可补充 GPS</span></div>' +
      '<button type="button" data-loc-retry>定位</button>';
  }

  function tagHTML(draft) {
    return TAGS.map((t) =>
      '<button class="qtag ' + (draft.tags.indexOf(t) >= 0 ? 'on' : '') + '" type="button" data-tag="' + esc(t) + '">' +
        (draft.tags.indexOf(t) >= 0 ? icon('check', 'ic-sm') : '') + esc(t) +
      '</button>'
    ).join('');
  }

  function formHTML(draft) {
    const quick = [
      { label: '30 分钟后', at: Date.now() + 30 * 60000 },
      { label: '2 小时后', at: Date.now() + 120 * 60000 },
      { label: '明天 9:00', at: tomorrowAt(9, 0) },
      { label: '明天 14:00', at: tomorrowAt(14, 0) }
    ];

    return '' +
      '<div class="field">' +
        '<textarea class="textarea" id="fText" maxlength="600" placeholder="现场记下什么？例：3#楼西侧脚手架缺 12 个扣件，已通知材料员补料">' + esc(draft.text) + '</textarea>' +
        '<div class="tags" id="tagBox">' + tagHTML(draft) + '</div>' +
      '</div>' +

      '<div class="field">' +
        '<div class="flabel"><b>现场照片 / 语音</b><span>自动带时间与位置</span></div>' +
        '<div class="media-row">' +
          '<button class="mbtn" type="button" id="btnPhoto">' + icon('camera') + '拍照</button>' +
          '<button class="mbtn" type="button" id="btnMic">' + icon('mic') + '录音<small id="micHint"></small></button>' +
          '<button class="mbtn" type="button" id="btnLoc">' + icon('pin') + '定位</button>' +
        '</div>' +
        '<input type="file" id="fPhoto" accept="image/*" capture="environment" hidden>' +
        '<div class="attach" id="attachPhotos"></div>' +
        '<div class="attach" id="attachAudios"></div>' +
        '<div class="loc-bar" id="locBar">' + locHTML(draft) + '</div>' +
        '<input class="input" id="fPlace" style="margin-top:7px" maxlength="40" placeholder="位置备注：3#楼 6 层 / 材料堆场" value="' + esc(draft.placeText) + '">' +
      '</div>' +

      '<div class="field">' +
        '<div class="block ' + (draft.expenseOn ? 'on' : '') + '" id="expBlock">' +
          '<button class="block-head" type="button" id="expHead">' +
            '<span class="bico">' + icon('wallet') + '</span>' +
            '<span class="bt"><b>附加费用</b><span>账目与事项关联，自动进清单</span></span>' +
            '<span class="sw ' + (draft.expenseOn ? 'on' : '') + '" id="expSw"></span>' +
          '</button>' +
          '<div class="block-body">' +
            '<div class="seg" id="expDir">' +
              '<button type="button" data-dir="out" class="' + (draft.dir === 'out' ? 'on' : '') + '">支出</button>' +
              '<button type="button" data-dir="in" class="' + (draft.dir === 'in' ? 'on' : '') + '">收入</button>' +
            '</div>' +
            '<div class="amount-wrap" style="margin-top:9px">' +
              '<span class="cur">¥</span>' +
              '<input class="amount-input" id="fAmount" inputmode="decimal" placeholder="0.00" value="' + esc(draft.amount) + '" autocomplete="off">' +
            '</div>' +
            '<div class="cat-row" id="expCats">' +
              Model.CATS.map((c) => '<button class="cat ' + (draft.cat === c ? 'on' : '') + '" type="button" data-cat="' + c + '">' + c + '</button>').join('') +
            '</div>' +
            '<input class="input" id="fExpNote" style="margin-top:9px" maxlength="40" placeholder="费用备注：现金垫付 / 待结清" value="' + esc(draft.expNote) + '">' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="field">' +
        '<div class="block ' + (draft.reminderOn ? 'on' : '') + '" id="remBlock">' +
          '<button class="block-head" type="button" id="remHead">' +
            '<span class="bico">' + icon('bell') + '</span>' +
            '<span class="bt"><b>定时提醒</b><span>到点推通知，事项不会沉底</span></span>' +
            '<span class="sw ' + (draft.reminderOn ? 'on' : '') + '" id="remSw"></span>' +
          '</button>' +
          '<div class="block-body">' +
            '<div class="quick-time" id="quickTime">' +
              quick.map((q) => '<button class="qt" type="button" data-at="' + q.at + '">' + q.label + '</button>').join('') +
            '</div>' +
            '<input class="dt-input" id="fRemind" type="datetime-local" value="' + (draft.reminderAt ? toLocalInput(draft.reminderAt) : '') + '">' +
            '<div class="fnote">到点会推送系统通知（需授权）；应用内也会提示。错过的时间会在下次打开时提醒。</div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function tomorrowAt(h, m) {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  }

  function toLocalInput(ms) {
    const d = new Date(ms);
    const p = (n) => (n < 10 ? '0' + n : String(n));
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function openEditorSheet(draft, replace, focus) {
    let recording = false;
    let sheetEl = null;

    const closeAll = () => {
      Capture.AudioRec.cancel();
      UI.stopAudio();
      draft._urls.forEach((u) => URL.revokeObjectURL(u));
      draft._urls = [];
    };

    UI.openSheet({
      title: draft.editingId ? '编辑事项' : '随手记一下',
      sub: draft.editingId ? '修改后立即保存到本机' : '时间与位置自动记录 · 10 秒记完',
      replace: !!replace,
      body: formHTML(draft),
      foot:
        '<button class="btn btn-ghost" type="button" data-sheet-close>取消</button>' +
        '<button class="btn btn-primary" type="button" id="saveBtn">' + (draft.editingId ? '保存修改' : '保存') + '</button>',
      onReady: (root) => {
        sheetEl = root;
        const text = $('#fText', root);

        text.addEventListener('input', () => { draft.text = text.value; });

        const tagBox = $('#tagBox', root);
        tagBox.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-tag]');
          if (!btn) return;
          const t = btn.getAttribute('data-tag');
          const i = draft.tags.indexOf(t);
          if (i >= 0) draft.tags.splice(i, 1); else draft.tags.push(t);
          tagBox.innerHTML = tagHTML(draft);
        });

        const micBtn = $('#btnMic', root);
        let starting = false;

        async function startRec() {
          if (recording || starting) return;
          if (draft.audios.length >= 3) {
            toast('一条记录最多 3 段语音', 'warn');
            return;
          }
          starting = true;
          try {
            await Capture.AudioRec.start((sec) => {
              const hint = micBtn.querySelector('#micHint');
              if (hint) hint.textContent = Model.duration(sec);
            });
            recording = true;
            micBtn.classList.add('rec');
            micBtn.innerHTML = icon('pause') + '停止<small id="micHint">00:00</small>';
          } catch (e) {
            const msg = e && e.name === 'NotAllowedError'
              ? '未授权麦克风，请在浏览器设置中允许后重试'
              : (e && e.name === 'NotFoundError' ? '没有找到可用的麦克风' : (e && e.message ? e.message : '无法开始录音'));
            toast(msg, 'warn', 3000);
          } finally {
            starting = false;
          }
        }

        async function stopRec() {
          try {
            const res = await Capture.AudioRec.stop();
            if (!res.blob || res.blob.size < 400) {
              toast('录音太短，没保存', 'warn');
            } else {
              draft.audios.push({ id: uuid(), duration: res.duration, blob: res.blob });
              toast('录音已添加', 'ok');
            }
          } catch (e) {
            toast('录音保存失败', 'warn');
          }
          recording = false;
          micBtn.classList.remove('rec');
          micBtn.innerHTML = icon('mic') + '录音<small id="micHint"></small>';
          renderAttach(root, draft);
        }

        micBtn.addEventListener('click', () => {
          if (recording) stopRec(); else startRec();
        });

        $('#btnPhoto', root).addEventListener('click', () => $('#fPhoto', root).click());
        $('#fPhoto', root).addEventListener('change', async (e) => {
          const file = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!file) return;
          if (draft.photos.length >= 4) { toast('一条记录最多 4 张照片', 'warn'); return; }
          try {
            const res = await Capture.compressPhoto(file, 1280, 0.72);
            draft.photos.push({ id: uuid(), w: res.w, h: res.h, blob: res.blob });
            renderAttach(root, draft);
            toast('照片已添加', 'ok');
          } catch (err) {
            toast('照片处理失败，换一张试试', 'warn');
          }
        });

        function locateNow() {
          draft.locState = 'loading';
          draft.located = false;
          const bar = $('#locBar', root);
          if (bar) bar.innerHTML = locHTML(draft);
          Capture.locate().then((pos) => {
            draft.loc = pos;
            draft.located = true;
            draft.locState = 'ok';
            const b = $('#locBar', root);
            if (b) b.innerHTML = locHTML(draft);
          }).catch(() => {
            draft.locState = 'fail';
            draft.located = false;
            const b = $('#locBar', root);
            if (b) b.innerHTML = locHTML(draft);
          });
        }
        $('#btnLoc', root).addEventListener('click', locateNow);
        const locBar = $('#locBar', root);
        locBar.addEventListener('click', (e) => {
          if (e.target.closest('[data-loc-retry]')) locateNow();
        });

        $('#fPlace', root).addEventListener('input', (e) => { draft.placeText = e.target.value; });

        // 费用
        const expBlock = $('#expBlock', root);
        $('#expHead', root).addEventListener('click', () => {
          draft.expenseOn = !draft.expenseOn;
          expBlock.classList.toggle('on', draft.expenseOn);
          $('#expSw', root).classList.toggle('on', draft.expenseOn);
        });
        $$('#expDir button', root).forEach((b) => {
          b.addEventListener('click', () => {
            draft.dir = b.getAttribute('data-dir');
            $$('#expDir button', root).forEach((x) => x.classList.toggle('on', x === b));
          });
        });
        $('#fAmount', root).addEventListener('input', (e) => { draft.amount = e.target.value; });
        $$('#expCats .cat', root).forEach((b) => {
          b.addEventListener('click', () => {
            draft.cat = b.getAttribute('data-cat');
            $$('#expCats .cat', root).forEach((x) => x.classList.toggle('on', x === b));
          });
        });
        $('#fExpNote', root).addEventListener('input', (e) => { draft.expNote = e.target.value; });

        // 提醒
        const remBlock = $('#remBlock', root);
        $('#remHead', root).addEventListener('click', () => {
          draft.reminderOn = !draft.reminderOn;
          remBlock.classList.toggle('on', draft.reminderOn);
          $('#remSw', root).classList.toggle('on', draft.reminderOn);
          if (draft.reminderOn && !draft.reminderAt) {
            draft.reminderAt = Date.now() + 30 * 60000;
            $('#fRemind', root).value = toLocalInput(draft.reminderAt);
          }
        });
        $$('#quickTime .qt', root).forEach((b) => {
          b.addEventListener('click', () => {
            draft.reminderAt = Number(b.getAttribute('data-at'));
            $('#fRemind', root).value = toLocalInput(draft.reminderAt);
            $$('#quickTime .qt', root).forEach((x) => x.classList.toggle('on', x === b));
          });
        });
        $('#fRemind', root).addEventListener('change', (e) => {
          const v = e.target.value;
          draft.reminderAt = v ? new Date(v).getTime() : null;
          $$('#quickTime .qt', root).forEach((x) => x.classList.remove('on'));
        });

        // 保存
        $('#saveBtn', root).addEventListener('click', async () => {
          text.blur();
          if (recording) {
            toast('请先点“停止”结束录音，再保存', 'warn', 2800);
            return;
          }
          draft.text = text.value.trim();
          draft.placeText = $('#fPlace', root).value.trim();
          draft.amount = $('#fAmount', root).value.trim();
          draft.expNote = $('#fExpNote', root).value.trim();
          const remVal = $('#fRemind', root).value;
          if (draft.reminderOn) {
            draft.reminderAt = remVal ? new Date(remVal).getTime() : draft.reminderAt;
          }

          const amount = parseFloat(String(draft.amount).replace(/,/g, ''));
          const hasExpense = draft.expenseOn && amount > 0;
          if (draft.expenseOn && !(amount > 0)) {
            toast('请填写费用金额', 'warn');
            $('#fAmount', root).focus();
            return;
          }
          if (draft.reminderOn && !draft.reminderAt) {
            toast('请选择提醒时间', 'warn');
            return;
          }
          if (!draft.text && !draft.photos.length && !draft.audios.length && !draft.placeText && !hasExpense) {
            toast('写点内容再保存', 'warn');
            text.focus();
            return;
          }

          const btn = $('#saveBtn', root);
          btn.disabled = true;
          btn.textContent = '保存中…';

          try {
            const now = Date.now();
            const existing = draft.editingId ? Store.get(draft.editingId) : null;
            const id = draft.editingId || uuid();

            for (const p of draft.photos) {
              if (p.blob) await DB.putBlob({ id: p.id, blob: p.blob, type: 'photo' });
            }
            for (const a of draft.audios) {
              if (a.blob) await DB.putBlob({ id: a.id, blob: a.blob, type: 'audio', duration: a.duration });
            }
            for (const pid of draft.droppedPhotos) await DB.deleteBlob(pid);
            for (const aid of draft.droppedAudios) await DB.deleteBlob(aid);

            const loc = draft.loc
              ? { label: draft.placeText || 'GPS 定位', lat: draft.loc.lat, lng: draft.loc.lng, acc: draft.loc.acc, place: draft.placeText }
              : (draft.placeText ? { label: draft.placeText, lat: null, lng: null, place: draft.placeText } : null);

            const oldReminder = existing ? existing.reminderAt : null;
            const item = {
              id: id,
              createdAt: existing ? existing.createdAt : now,
              updatedAt: now,
              status: existing ? existing.status : 'open',
              doneAt: existing ? existing.doneAt : null,
              text: draft.text,
              tags: draft.tags.slice(),
              photos: draft.photos.map((p) => ({ id: p.id, w: p.w, h: p.h })),
              audios: draft.audios.map((a) => ({ id: a.id, duration: a.duration })),
              location: loc,
              expense: hasExpense ? {
                amount: Math.round(amount * 100) / 100,
                dir: draft.dir,
                cat: draft.cat,
                note: draft.expNote
              } : null,
              reminderAt: draft.reminderOn ? draft.reminderAt : null,
              reminderFired: draft.reminderOn && oldReminder === draft.reminderAt ? !!(existing && existing.reminderFired) : false
            };

            await Store.save(item);
            closeAll();
            UI.closeSheet();
            render();
            if (!draft.editingId) view.scrollTop = 0;
            if (draft.reminderOn && draft.reminderAt <= Date.now()) setTimeout(checkReminders, 60);
            toast(draft.reminderOn ? '已记录 · 到点会提醒你' : '已记录到本机', 'ok', 2400);
          } catch (e) {
            console.error(e);
            btn.disabled = false;
            btn.textContent = draft.editingId ? '保存修改' : '保存';
            toast('保存失败：' + (e && e.message ? e.message : '未知错误'), 'warn', 3200);
          }
        });

        // 自动定位
        if (!draft.loc && draft.locState !== 'fail') locateNow();
        if (draft.loc) { draft.located = true; $('#locBar', root).innerHTML = locHTML(draft); }

        renderAttach(root, draft);

        // 快捷入口：语音
        if (focus === 'audio') startRec();
      },
      onClose: closeAll
    });
  }

  function renderAttach(root, draft) {
    const pb = $('#attachPhotos', root);
    if (pb) {
      pb.innerHTML = draft.photos.map((p) =>
        '<div class="att photo" data-pid="' + p.id + '"><img alt="" data-img="' + p.id + '"><button type="button" data-delphoto="' + p.id + '" aria-label="移除照片">' + icon('close') + '</button></div>'
      ).join('');
      draft.photos.forEach(async (p) => {
        const el = pb.querySelector('[data-img="' + p.id + '"]');
        if (!el) return;
        let url = null;
        if (p.blob) {
          url = URL.createObjectURL(p.blob);
          draft._urls.push(url);
        } else {
          url = await DB.blobUrl(p.id);
        }
        if (url && el.isConnected) el.src = url;
      });
      $$('[data-delphoto]', pb).forEach((b) => {
        b.addEventListener('click', () => {
          const pid = b.getAttribute('data-delphoto');
          draft.photos = draft.photos.filter((x) => x.id !== pid);
          if (!draft.photos.find((x) => x.id === pid) && draft.editingId) draft.droppedPhotos.push(pid);
          renderAttach(root, draft);
        });
      });
    }

    const ab = $('#attachAudios', root);
    if (ab) {
      ab.innerHTML = draft.audios.map((a) =>
        '<div class="att" data-aid="' + a.id + '">' + icon('mic') +
          '<span>' + Model.duration(a.duration || 0) + '</span>' +
          '<button type="button" data-delaudio="' + a.id + '" aria-label="移除录音">' + icon('close') + '</button>' +
        '</div>'
      ).join('');
      $$('[data-delaudio]', ab).forEach((b) => {
        b.addEventListener('click', () => {
          const aid = b.getAttribute('data-delaudio');
          draft.audios = draft.audios.filter((x) => x.id !== aid);
          if (draft.editingId) draft.droppedAudios.push(aid);
          renderAttach(root, draft);
        });
      });
    }
  }

  /* ============================================================
     提醒引擎
     ============================================================ */
  let checking = false;
  async function checkReminders() {
    if (checking) return;
    checking = true;
    try {
      const due = Store.due();
      for (const it of due) {
        if (it.reminderFired) continue;
        it.reminderFired = true;
        await Store.save(it);
        const body = (it.text || '有一条费用记录需要处理').slice(0, 40) +
          (it.expense ? ' · ' + (it.expense.dir === 'in' ? '收入' : '支出') + Model.money(it.expense.amount) : '');
        const visible = document.visibilityState === 'visible';
        const shown = await UI.notify('工事簿 · 到点提醒', body, it.id);
        if (visible || !shown) {
          toast('到点提醒：' + (it.text || '费用记录').slice(0, 22), 'warn', 3600);
        }
        if (route === '#/home' && !$('#sheetRoot.show')) renderHome();
      }
    } finally {
      checking = false;
    }
  }

  /* ============================================================
     路由与启动
     ============================================================ */
  function render() {
    const hash = location.hash || '#/home';
    route = hash;
    const parts = hash.replace(/^#\//, '').split('/');
    const page = parts[0] || 'home';
    const sub = parts[1] || '';

    view.classList.remove('no-fab');
    view.removeAttribute('data-module');

    if (page === 'list') {
      renderList();
    } else if (page === 'me') {
      renderMe();
    } else if (page === 'm' && sub) {
      renderModule(sub);
    } else {
      renderHome();
    }

    $$('.tab').forEach((t) => {
      const tab = t.getAttribute('data-tab');
      const active = (tab === 'home' && (page === 'home' || page === 'm')) ||
        (tab === 'list' && page === 'list') || (tab === 'me' && page === 'me');
      t.classList.toggle('on', active);
    });

    fab.classList.toggle('hide', page === 'me');
    if (lastRoute !== route) {
      view.scrollTop = 0;
      lastRoute = route;
    }
  }

  function bindGlobal() {
    window.addEventListener('hashchange', render);

    fab.addEventListener('click', () => App.openNew());

    window.addEventListener('online', () => { if (route === '#/home') renderHome(); });
    window.addEventListener('offline', () => { if (route === '#/home') renderHome(); });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkReminders();
    });

    // 每小时刷新一次首页的“已到点”状态
    setInterval(() => {
      if (document.visibilityState === 'visible' && route === '#/home' && !$('#sheetRoot.show')) {
        renderHome();
      }
    }, 60000);
  }

  App.registerModule = function (mod) {
    if (!mod || !mod.id) throw new Error('板块需要 id');
    if (moduleById(mod.id)) return;
    (window.MODULES || (window.MODULES = [])).push(mod);
    if (route === '#/home' || route === '#/me') render();
  };

  window.App = App;

  (async function init() {
    try {
      await Store.load();
    } catch (e) {
      view.innerHTML = '<div class="empty" style="margin-top:60px"><div class="eico">' + icon('alert', 'ic-lg') + '</div>' +
        '<b>本机存储不可用</b><p>请关闭无痕模式或换用手机浏览器打开。</p></div>';
      return;
    }

    if (!localStorage.getItem('gsb.seededAt') && Store.items.length === 0) {
      try {
        await Store.seed();
      } catch (e) {
        console.warn('示例数据载入失败', e);
      }
    }

    if (!location.hash) {
      history.replaceState(null, '', '#/home');
    }

    bindGlobal();
    render();
    checkReminders();

    setInterval(checkReminders, 20000);

    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* 离线缓存可选 */ });
    }
  })();
})();
