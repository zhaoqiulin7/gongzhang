/* 工账 · 持久化适配层（W1）
   Android WebView 下走 GzDb（SQLite 逐实体事务写穿）；
   浏览器 / Node 单测下无桥，自动回退 localStorage，保证原行为不变。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  var KEY = 'gongzhang.db.v3';
  var SINGLETONS = { meta: 1, profile: 1, team: 1, cloud: 1, settings: 1 };
  var bridge = null;
  var snapshot = null;
  var bridgeBroken = false;
  var lastError = null;
  var integrity = 'not-checked';

  try {
    if (root.GzDb && typeof root.GzDb.dbLoad === 'function' &&
        typeof root.GzDb.dbApply === 'function' && typeof root.GzDb.dbMigrate === 'function') {
      bridge = root.GzDb;
    }
  } catch (e) { bridge = null; }

  function asArray(v) { return v == null ? [] : (Array.isArray(v) ? v : [v]); }
  function idOf(o) { return (o && o.id != null) ? String(o.id) : '__singleton__'; }

  function snap(db) {
    var out = {};
    Object.keys(db).forEach(function (k) {
      var m = {};
      asArray(db[k]).forEach(function (o) { m[idOf(o)] = JSON.stringify(o); });
      out[k] = m;
    });
    return out;
  }

  function diff(before, after) {
    var changes = {};
    Object.keys(after).forEach(function (k) {
      var old = (before && before[k]) || {}, cur = after[k] || {};
      var upsert = [], del = [];
      Object.keys(cur).forEach(function (id) {
        if (old[id] !== cur[id]) upsert.push(JSON.parse(cur[id]));
      });
      Object.keys(old).forEach(function (id) {
        if (!(id in cur)) del.push(id);
      });
      if (upsert.length || del.length) changes[k] = { upsert: upsert, delete: del };
    });
    Object.keys(before || {}).forEach(function (k) {
      if (!(k in after)) changes[k] = { upsert: [], delete: Object.keys(before[k]) };
    });
    return changes;
  }

  function fromBridge() {
    var raw = bridge.dbLoad();
    var o = JSON.parse(raw || '{}');
    var db = {};
    Object.keys(o).forEach(function (k) {
      var arr = o[k] || [];
      db[k] = SINGLETONS[k] ? (arr[0] || {}) : arr;
    });
    return db;
  }

  function migrateLegacy() {
    var s = root.localStorage ? root.localStorage.getItem(KEY) : null;
    if (!s) return null;
    var r = bridge.dbMigrate(s);
    var res = JSON.parse(r || '{}');
    if (!res.ok) throw new Error('SQLite 迁移失败：' + (res.error || '未知错误'));
    if (root.localStorage) root.localStorage.setItem(KEY + '.migrated', '1');
    return JSON.parse(s);
  }

  function checkIntegrity() {
    if (!bridge || !bridge.dbIntegrity) return 'no-bridge';
    try { integrity = bridge.dbIntegrity(); } catch (e) { integrity = 'error'; }
    return integrity;
  }

  function load() {
    if (bridge && !bridgeBroken) {
      try {
        checkIntegrity();
        var db = fromBridge();
        if (!Object.keys(db).length) db = migrateLegacy();
        return db;
      } catch (e) {
        bridgeBroken = true;
        lastError = String(e && e.message ? e.message : e);
      }
    }
    try {
      var s = root.localStorage ? root.localStorage.getItem(KEY) : null;
      return s ? JSON.parse(s) : null;
    } catch (e) { return null; }
  }

  function save(db) {
    if (bridge && !bridgeBroken) {
      try {
        var cur = snap(db);
        var changes = diff(snapshot, cur);
        var n = 0;
        Object.keys(changes).forEach(function (k) {
          n += changes[k].upsert.length + changes[k].delete.length;
        });
        if (n) {
          var res = JSON.parse(bridge.dbApply(JSON.stringify(changes)) || '{}');
          if (!res.ok) throw new Error(res.error || '未知错误');
        }
        snapshot = cur;
        return true;
      } catch (e) {
        bridgeBroken = true;
        lastError = String(e && e.message ? e.message : e);
        return false;
      }
    }
    try { root.localStorage.setItem(KEY, JSON.stringify(db)); return true; }
    catch (e) { return false; }
  }

  GZ.db = {
    available: !!bridge,
    load: load,
    save: save,
    init: function (db) { snapshot = snap(db || {}); },
    integrity: checkIntegrity,
    lastError: function () { return lastError; }
  };
})(window);
