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
    return m;
  };

  M.update = function (id, patch) {
    var m = M.get(id);
    if (!m) return null;
    Object.assign(m, patch || {}, { updated_at: stamp() });
    m.text = String(m.text || '').trim().slice(0, 500);
    GZ.store.save();
    M.schedule(m);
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
    return m;
  };

  M.remove = function (id) {
    var db = GZ.store.get();
    db.memos = (db.memos || []).filter(function (m) { return m.id !== id; });
    GZ.store.save();
    M.cancel(id);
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

  /* 浏览器预览：无原生桥时每 20 秒检查一次，只提示一次（真机走原生通知） */
  var fallbackTimer = null;
  M.startFallback = function () {
    if (fallbackTimer || (bridge() && bridge().memoAlarmSet)) return;
    fallbackTimer = setInterval(function () {
      M.open().forEach(function (m) {
        if (!M.isDue(m)) return;
        var key = 'gz.memo.fired.' + m.id + '.' + m.remind_ms;
        try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) {}
        try { GZ.ui.toast('事项提醒：' + String(m.text || '').slice(0, 24), 'err'); } catch (e) {}
        try {
          if (root.Notification && Notification.permission === 'granted') {
            new Notification('工账 · 事项提醒', { body: m.text, tag: 'gz-memo-' + m.id });
          }
        } catch (e) {}
      });
    }, 20000);
  };
})(window);
