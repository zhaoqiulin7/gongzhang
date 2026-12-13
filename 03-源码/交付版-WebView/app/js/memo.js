/* 工账 · 现场记事与到点提醒（GZ-RB-052）
   记事是「事」，账目是「账」：memo 只存文字/项目/提醒与 txn_id 引用，
   金额与收支口径全部由现有 txns 承担，避免两套账。
   提醒：Android 桥存在时走原生 AlarmManager；浏览器预览降级为页内提示。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  var M = GZ.memo = {};

  function bridge() {
    try { return root.AndroidBridge || null; } catch (e) { return null; }
  }
  function stamp() { return new Date().toISOString(); }
  function openList() {
    var db = GZ.store.get();
    return (db.memos || []).filter(function (m) { return m && !m.deleted_at; });
  }
  function sortOpen(list) {
    return list.slice().sort(function (a, b) {
      var ar = a.remind_ms || Infinity, br = b.remind_ms || Infinity;
      if (ar !== br) return ar - br;
      return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
    });
  }

  M.all = function () { return openList().slice().sort(function (a, b) {
    if ((a.status === 'DONE') !== (b.status === 'DONE')) return a.status === 'DONE' ? 1 : -1;
    return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
  }); };
  M.list = function (filter) {
    var arr = M.all();
    if (filter === 'open') arr = arr.filter(function (m) { return m.status !== 'DONE'; });
    else if (filter === 'done') arr = arr.filter(function (m) { return m.status === 'DONE'; });
    else if (filter === 'remind') arr = arr.filter(function (m) { return m.remind_ms && m.status !== 'DONE'; });
    return arr;
  };
  M.get = function (id) { return openList().filter(function (m) { return m.id === id; })[0] || null; };
  M.open = function () { return sortOpen(openList().filter(function (m) { return m.status !== 'DONE'; })); };
  M.openCount = function () { return M.open().length; };
  M.pendingRemindCount = function () {
    var now = Date.now();
    return openList().filter(function (m) { return m.status !== 'DONE' && m.remind_ms && m.remind_ms > now; }).length;
  };
  M.top = function (n) { return M.open().slice(0, n || 2); };
  M.txns = function (m) { var t = m && m.txn_id ? GZ.store.txn(m.txn_id) : null; return t && !t.deleted_at ? t : null; };

  M.insert = function (data) {
    var db = GZ.store.get();
    if (!Array.isArray(db.memos)) db.memos = [];
    var now = stamp();
    var m = Object.assign({
      id: GZ.uid('memo'), text: '', status: 'OPEN', done_at: null,
      project_id: null, remind_ms: null, txn_id: null,
      created_at: now, updated_at: now, deleted_at: null
    }, data || {});
    m.text = String(m.text || '').trim().slice(0, 500);
    m.status = m.status === 'DONE' ? 'DONE' : 'OPEN';
    m.updated_at = now;
    db.memos.unshift(m);
    GZ.store.save();
    M.schedule(m);
    M.startWatch();
    M.refreshGuard();
    return m;
  };

  M.update = function (id, patch) {
    var m = M.get(id);
    if (!m) return null;
    Object.assign(m, patch || {}, { updated_at: stamp() });
    m.text = String(m.text || '').trim().slice(0, 500);
    GZ.store.save();
    M.schedule(m);
    M.startWatch();
    M.refreshGuard();
    return m;
  };

  M.setDone = function (id, done) {
    var m = M.get(id);
    if (!m) return null;
    m.status = done ? 'DONE' : 'OPEN';
    m.done_at = done ? stamp() : null;
    m.updated_at = stamp();
    GZ.store.save();
    if (done) M.cancel(id); else M.schedule(m);
    M.startWatch();
    M.refreshGuard();
    return m;
  };

  M.remove = function (id) {
    var db = GZ.store.get();
    db.memos = (db.memos || []).filter(function (m) { return m.id !== id; });
    GZ.store.save();
    M.cancel(id);
    M.startWatch();
    M.refreshGuard();
  };

  /* ---------- 提醒 ---------- */
  M.schedule = function (m) {
    var b = bridge();
    if (!b || !b.memoAlarmSet) return false;
    try {
      if (!m || m.status === 'DONE' || !m.remind_ms || m.remind_ms <= Date.now()) {
        if (m && b.memoAlarmCancel) b.memoAlarmCancel(m.id);
        return false;
      }
      var p = m.project_id ? GZ.store.proj(m.project_id) : null;
      return !!b.memoAlarmSet(JSON.stringify({
        id: m.id, at: m.remind_ms, text: m.text,
        project: p ? (p.short || p.name) : ''
      }));
    } catch (e) { return false; }
  };
  M.cancel = function (id) {
    var b = bridge();
    if (b && b.memoAlarmCancel) { try { b.memoAlarmCancel(id); } catch (e) {} }
  };
  M.sync = function () {
    var b = bridge();
    if (b && b.memoAlarmSync) { try { b.memoAlarmSync(); } catch (e) {} }
  };
  M.requestNotify = function () {
    var b = bridge();
    if (b && b.todoNotifyRequestPermission) { try { b.todoNotifyRequestPermission(); } catch (e) {} }
  };

  /* ---------- 提醒能不能真的响：权限 / 通知开关 / 精确闹钟 ----------
     系统通知被关掉时原生会静默丢弃，用户只会看到「没有任何提醒」。
     这里把状态暴露给界面，让记事页可以直说原因并给一键去开启。 */
  M.notifyState = function () {
    var b = bridge();
    var st = { native: false, ok: false, exact: true, canTest: false, canFix: false };
    if (!b || !b.memoAlarmSet) return st;
    st.native = true;
    try { if (b.memoNotifyOk) st.ok = !!b.memoNotifyOk(); else st.ok = true; } catch (e) { st.ok = false; }
    try { if (b.memoExactAlarmOk) st.exact = !!b.memoExactAlarmOk(); } catch (e) {}
    st.canTest = !!b.memoNotifyTest;
    st.canFix = !!(b.openNotifySettings || b.openAppSettings);
    st.guardSupported = !!b.memoGuardGet;
    st.guard = true;
    if (b.memoGuardGet) { try { st.guard = !!b.memoGuardGet(); } catch (e) { st.guard = true; } }
    return st;
  };
  M.testNotify = function () {
    var b = bridge();
    if (!b || !b.memoNotifyTest) return false;
    try { return !!b.memoNotifyTest(); } catch (e) { return false; }
  };
  /* 提醒守护（常驻通知）开着时，增删改记事都让原生刷新「下一条」文案 */
  M.refreshGuard = function () {
    var b = bridge();
    if (b && b.memoGuardRefresh) { try { b.memoGuardRefresh(); } catch (e) {} }
  };
  M.openNotifySettings = function () {
    var b = bridge();
    if (!b) return false;
    try {
      if (b.openNotifySettings) { b.openNotifySettings(); return true; }
      if (b.openAppSettings) { b.openAppSettings(); return true; }
    } catch (e) {}
    return false;
  };

  /* 页内提示音：系统通知被 ROM 静音时至少还能听见一声（无手势时可能被浏览器策略拦，静默失败） */
  M.chime = function () {
    try {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return false;
      var ctx = M._ac || (M._ac = new AC());
      if (ctx.state === 'suspended' && ctx.resume) { try { ctx.resume(); } catch (e) {} }
      var t0 = ctx.currentTime + 0.01;
      [0, 0.26].forEach(function (off) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = off ? 1046.5 : 880;
        g.gain.setValueAtTime(0.0001, t0 + off);
        g.gain.exponentialRampToValueAtTime(0.12, t0 + off + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.22);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0 + off); o.stop(t0 + off + 0.24);
      });
      return true;
    } catch (e) { return false; }
  };

  /* 下一条待提醒的事项（只算将来、未完成） */
  M.nextDue = function () {
    var now = Date.now(), best = null;
    openList().forEach(function (m) {
      if (!m || m.status === 'DONE' || !m.remind_ms || m.remind_ms <= 0) return;
      if (m.remind_ms <= now) return;
      if (!best || m.remind_ms < best.remind_ms) best = m;
    });
    return best;
  };

  /* 到点：App 开着时也必须有反馈——弹层 + 震动 + 提示音，
     不依赖系统通知（国产 ROM 会把前台应用的通知静音）。 */
  M.fireInApp = function (id, at) {
    var m = M.get(id);
    if (!m || m.status === 'DONE' || m.remind_ms !== at) return false;
    var key = 'gz.memo.watch.' + id + '.' + at;
    /* 超过 24 小时的旧提醒不再每次开应用都弹（列表里仍显示「已到点」） */
    if (Date.now() - at > 86400000) {
      try { sessionStorage.setItem(key, '1'); } catch (e) {}
      return false;
    }
    try {
      if (sessionStorage.getItem(key)) return false;
      sessionStorage.setItem(key, '1');
      /* 同时标记「已提示过」，回到前台时不再用 toast 重复提醒 */
      sessionStorage.setItem('gz.memo.due.' + id + '.' + at, '1');
    } catch (e) {}
    try { GZ.haptic(60); } catch (e) {}
    M.chime();
    var proj = m.project_id ? GZ.store.proj(m.project_id) : null;
    var desc = M.fmtRemind(at) + (proj ? ' · ' + (proj.short || proj.name) : '');
    try {
      GZ.ui.sheet({
        title: '事项到点',
        desc: desc,
        body: '<div class="memo-ring">' + GZ.esc(m.text) + '</div>',
        actions: [
          { key: 'ok', label: '知道了', cls: 'btn--ghost', run: function () {} },
          { key: 'go', label: '去处理', cls: 'ok', run: function () { GZ.go('memo/' + m.id); } }
        ]
      });
    } catch (e) {}
    return true;
  };

  /* 精确到点的页内看门狗：
     ① 已经到点但还没提示过的事项立刻补提示（息屏 / 后台期间 JS 被冻结，回到前台靠这步补上）；
     ② 再按最近一条待提醒时间排一次定时器，到点后重跑本函数就落进 ①。 */
  var watchTimer = null;
  M.startWatch = function () {
    if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
    var now = Date.now(), next = null, due = null;
    openList().forEach(function (m) {
      if (!m || m.status === 'DONE' || !m.remind_ms || m.remind_ms <= 0) return;
      var key = 'gz.memo.watch.' + m.id + '.' + m.remind_ms, seen = false;
      try { seen = !!sessionStorage.getItem(key); } catch (e) {}
      if (m.remind_ms <= now) {
        if (!seen && (!due || m.remind_ms < due.remind_ms)) due = m;
        return;
      }
      if (!next || m.remind_ms < next.remind_ms) next = m;
    });
    if (due) {
      try { M.fireInApp(due.id, due.remind_ms); } catch (e) {}
      /* 可能还有别的错过事项：隔一会儿再弹一张，别一次糊满屏幕 */
      watchTimer = setTimeout(function () { watchTimer = null; M.startWatch(); }, 1500);
      return;
    }
    if (!next) return;
    var wait = next.remind_ms - Date.now();
    if (wait < 0) wait = 0;
    watchTimer = setTimeout(function () {
      watchTimer = null;
      M.startWatch();
    }, Math.min(wait + 120, 2000000000));
  };

  M.fmtRemind = function (ms) {
    if (!ms) return '';
    var d = new Date(ms), now = new Date();
    var day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var diff = Math.round((day - today) / 86400000);
    var hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    if (diff === 0) return '今天 ' + hm;
    if (diff === 1) return '明天 ' + hm;
    if (diff === -1) return '昨天 ' + hm;
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
  };
  M.remindMeta = function (m) {
    if (!m || !m.remind_ms) return '';
    var ms = m.remind_ms, now = Date.now();
    if (m.status === 'DONE') return M.fmtRemind(ms);
    if (ms <= now) return '已到点 · ' + M.fmtRemind(ms);
    var min = Math.round((ms - now) / 60000);
    if (min <= 60) return M.fmtRemind(ms) + ' · ' + min + ' 分钟后';
    return M.fmtRemind(ms);
  };
  M.isDue = function (m) { return !!(m && m.status !== 'DONE' && m.remind_ms && m.remind_ms <= Date.now()); };

  /* datetime-local 互转（本地时间） */
  M.toInput = function (ms) {
    if (!ms) return '';
    var d = new Date(ms);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  };
  M.fromInput = function (v) {
    if (!v) return null;
    var d = new Date(v);
    return isNaN(d.getTime()) ? null : d.getTime();
  };

  /* 打开应用时把已到点但未处理的事项提示一次（每个会话一次；系统通知负责到点本身） */
  M.noticeDue = function () {
    M.open().forEach(function (m) {
      if (!M.isDue(m)) return;
      var key = 'gz.memo.due.' + m.id + '.' + m.remind_ms;
      try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) {}
      try { GZ.ui.toast('事项已到点：' + String(m.text || '').slice(0, 22), 'err'); } catch (e) {}
    });
  };

  /* 旧入口保留：浏览器与真机统一走页内看门狗（真机另有系统通知兜底） */
  M.startFallback = function () { M.startWatch(); };
})(window);
