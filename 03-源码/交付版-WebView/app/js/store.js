/* 工账 GONGZHANG · 本地账本存储
   单机单进程；写入即持久化到 localStorage（WebView / 浏览器同源）。
   结构对齐 05-数据模型：金额分、软删除、派生金额不落库。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  var KEY = 'gongzhang.db.v3';
  var memory = null;

  function read() {
    try {
      var loaded = GZ.db.load();
      if (loaded) return loaded;
    } catch (e) { /* 桥接异常时回退 localStorage */ }
    try {
      var s = localStorage.getItem(KEY);
      if (!s) return null;
      return JSON.parse(s);
    } catch (e) { return memory; }
  }
  function write(db) {
    memory = db;
    try { if (!db.meta) db.meta = {}; db.meta.last_saved_at = new Date().toISOString(); } catch (e) {}
    try { GZ.db.save(db); } catch (e) { /* 写入失败不阻断界面，由自检提示 */ }
  }


  /* 结构迁移：只补默认字段，不改业务数据 */
  function migrate(db) {
    if (!db || typeof db !== 'object') return false;
    if (!db.meta) db.meta = {};
    var ver = db.meta.schema_version || 1;
    var changed = false;
    if (ver < 2) {
      db.settings = db.settings || {};
      if (typeof db.settings.lock !== 'boolean') db.settings.lock = false;
      if (typeof db.settings.caliber !== 'boolean') db.settings.caliber = false;
      changed = true;
    }
    if (ver < 3) {
      db.settings = db.settings || {};
      if (!/[0-9]{4}/.test(String(db.settings.lockPin || ''))) db.settings.lockPin = '1234';
      changed = true;
    }
    if (ver < 4) {
      db.settings = db.settings || {};
      /* 旧版默认 theme='light' 并非用户手动选择：升级后回到“跟随系统”(null)；
         用户手动选择的 'dark' 保持不变。 */
      if (db.settings.theme === 'light') db.settings.theme = null;
      changed = true;
    }
    if (ver < 4) db.meta.schema_version = 4;
    return changed;
  }

  var db = read();
  if (!db) { db = GZ.seed.build(); write(db); GZ.db.init(db); }
  else { GZ.db.init(db); if (migrate(db)) write(db); }

  var S = GZ.store = {
    get: function () { return db; },
    save: function () { write(db); },
    reload: function () { var fresh = !db; db = read() || GZ.seed.build(); if (fresh) write(db); GZ.db.init(db); if (migrate(db)) write(db); return db; },
    reset: function () {
      db = GZ.seed.build();
      write(db);
      return db;
    },
    replace: function (next) { db = next; write(db); },
    clearAll: function () {
      var keep = GZ.seed.build();
      keep.txns = []; keep.projects = []; keep.nodes = []; keep.settlements = []; keep.settlementLines = [];
      keep.parties = []; keep.priceBooks = []; keep.priceItems = []; keep.snapshots = []; keep.trash = [];
      keep.cloud.backups = []; keep.cloud.enabled = false; keep.cloud.loggedIn = false; keep.cloud.lastBackupAt = ''; keep.cloud.used = '0 MB';
      keep.accounts.forEach(function (a) { a.opening_cents = 0; a.closed_at = null; });
      keep.meta.demo = false; keep.meta.business_date = GZ.nowISO(); keep.meta.ledger_start = GZ.nowISO().slice(0, 8) + '01';
      db = keep; write(db); return db;
    },
    /* 账本时点 = 设备当天（旧版本曾固定在演示日期） */
    today: function () { return GZ.nowISO(); },
    nowStamp: function () { return new Date().toISOString(); },
    nextSerial: function (iso) {
      var d = (iso || S.today()).replace(/-/g, '');
      var n = (db.txns || []).filter(function (t) { return t.serial_no && t.serial_no.indexOf('TX-' + d) === 0; }).length + 31;
      return 'TX-' + d + '-' + String(n).padStart(4, '0');
    },
    /* 基础查找 */
    cat: function (id) { return db.categories.filter(function (x) { return x.id === id; })[0]; },
    catByName: function (name, dir) {
      return db.categories.filter(function (x) { return x.name === name && (!dir || x.direction === dir); })[0];
    },
    acc: function (id) { return db.accounts.filter(function (x) { return x.id === id; })[0]; },
    proj: function (id) { return db.projects.filter(function (x) { return x.id === id; })[0]; },
    party: function (id) { return db.parties.filter(function (x) { return x.id === id; })[0]; },
    trade: function (id) { return db.trades.filter(function (x) { return x.id === id; })[0]; },
    node: function (id) { return db.nodes.filter(function (x) { return x.id === id; })[0]; },
    stl: function (id) { return db.settlements.filter(function (x) { return x.id === id; })[0]; },
    book: function (id) { return db.priceBooks.filter(function (x) { return x.id === id; })[0]; },
    item: function (id) { return db.priceItems.filter(function (x) { return x.id === id; })[0]; },
    txn: function (id) { return db.txns.filter(function (x) { return x.id === id; })[0]; },
    snap: function (id) { return db.snapshots.filter(function (x) { return x.id === id; })[0]; },
    backup: function (id) { return db.cloud.backups.filter(function (x) { return x.id === id; })[0]; },
    trashItem: function (id) { return db.trash.filter(function (x) { return x.id === id; })[0]; },
    live: function () { return db.txns.filter(function (t) { return !t.deleted_at; }); },
    liveSettlements: function () { return db.settlements.filter(function (s) { return !s.deleted_at; }); },
    liveProjects: function () { return db.projects.filter(function (p) { return !p.deleted_at; }); },
    liveParties: function () { return db.parties.filter(function (p) { return !p.deleted_at; }); },
    activeAccounts: function () { return db.accounts.filter(function (a) { return !a.deleted_at && !a.closed_at; }); },
    /* 写审计 */
    audit: function (entity, action, before, after, note) {
      db.audit = db.audit || [];
      db.audit.push({
        id: GZ.uid('au'), entity: entity, action: action, before: before || null,
        after: after || null, at: new Date().toISOString(), actor: db.profile.name, note: note || ''
      });
      if (db.audit.length > 500) db.audit = db.audit.slice(-500);
    },
    /* 流水写库（新增） */
    insertTxn: function (data) {
      var t = Object.assign({
        id: GZ.uid('t'), serial_no: S.nextSerial(data.occurred_on), type: 'EXPENSE',
        amount_cents: 0, occurred_on: S.today(), category_id: 'co1', project_id: null,
        project_node_id: null, party_id: null, account_id: 'a1', to_account_id: null,
        settlement_id: null, note: '', counted_in_balance: 1, settle_state: 'UNSETTLED',
        settled_on: null, review_state: 'NORMAL', due_on: null, handler_name: db.profile.name,
        source: 'MANUAL', created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        deleted_at: null, rev: 1, attachment: null, attachment_thumb: null, attachments: []
      }, data);
      db.txns.push(t);
      S.audit('txn', 'CREATE', null, t);
      S.save();
      return t;
    },
    updateTxn: function (id, patch) {
      var t = S.txn(id); if (!t) return null;
      var before = GZ.clone(t);
      Object.assign(t, patch, { updated_at: new Date().toISOString(), rev: (t.rev || 1) + 1 });
      S.audit('txn', 'UPDATE', before, t);
      S.save();
      return t;
    },
    softDeleteTxn: function (id, daysLeft) {
      var t = S.txn(id); if (!t) return;
      t.deleted_at = new Date().toISOString();
      S.audit('txn', 'DELETE', null, { id: id });
      db.trash.unshift({
        id: GZ.uid('tr'), entity: 'txn', entity_id: id, title: (S.cat(t.category_id) || {}).name || '流水',
        sub: (t.type === 'EXPENSE' ? '−' : t.type === 'INCOME' ? '+' : '') + '¥' + GZ.money(t.amount_cents) + ' · ' + t.occurred_on,
        deleted_on: S.today(), days_left: daysLeft == null ? 30 : daysLeft, meta: '流水'
      });
      S.save();
    },
    restoreTxn: function (id) {
      var t = S.txn(id); if (!t) return;
      t.deleted_at = null;
      db.trash = db.trash.filter(function (x) { return !(x.entity === 'txn' && x.entity_id === id); });
      S.audit('txn', 'RESTORE', null, { id: id });
      S.save();
    },
    /* 快照 */
    serialize: function () {
      return JSON.stringify({
        accounts: db.accounts, projects: db.projects, nodes: db.nodes, txns: db.txns,
        settlements: db.settlements, settlementLines: db.settlementLines, priceBooks: db.priceBooks,
        priceItems: db.priceItems, parties: db.parties, categories: db.categories, trades: db.trades
      });
    },
    applySnapshot: function (payload) {
      var o = typeof payload === 'string' ? JSON.parse(payload) : payload;
      Object.keys(o).forEach(function (k) { db[k] = o[k]; });
      S.save();
    },
    createSnapshot: function (kind, label) {
      var payload = S.serialize();
      var snap = {
        id: GZ.uid('sn'), at: GZ.nowText(), kind: kind || '手动', label: label || '',
        txns: db.txns.filter(function (t) { return !t.deleted_at; }).length,
        projects: db.projects.filter(function (p) { return !p.deleted_at; }).length,
        size: (payload.length / 1024).toFixed(1) + ' KB',
        checksum: GZ.hashStr(payload), checksum_ok: true, payload: payload
      };
      db.snapshots.unshift(snap);
      db.snapshots = db.snapshots.slice(0, 7);
      S.save();
      return snap;
    },
    restoreSnapshot: function (id) {
      var s = S.snap(id); if (!s) return false;
      var payload = s.payload;
      if (!payload) return false;
      if (s.checksum && GZ.hashStr(payload) !== s.checksum) {
        s.checksum_ok = false;
        S.save();
        return false;
      }
      S.createSnapshot('自动', '恢复前');
      S.applySnapshot(payload);
      return true;
    },
    /* 回收站 */
    purgeTrash: function (id) {
      var it = S.trashItem(id); if (!it) return;
      if (it.entity === 'txn') {
        db.txns = db.txns.filter(function (t) { return t.id !== it.entity_id; });
      } else if (it.entity === 'project') {
        db.projects = db.projects.filter(function (p) { return p.id !== it.entity_id; });
      } else if (it.entity === 'category') {
        db.categories = db.categories.filter(function (c) { return c.id !== it.entity_id; });
      }
      db.trash = db.trash.filter(function (x) { return x.id !== id; });
      S.audit('trash', 'PURGE', it, null);
      S.save();
    },
    restoreTrash: function (id) {
      var it = S.trashItem(id); if (!it) return false;
      if (it.entity === 'txn') {
        var t = S.txn(it.entity_id);
        if (t) t.deleted_at = null;
      }
      db.trash = db.trash.filter(function (x) { return x.id !== id; });
      S.audit('trash', 'RESTORE', it, null);
      S.save();
      return true;
    }
  };
  /* 上次记账（快捷金额用） */
  GZ.lastEntry = function () {
    var db = GZ.store.get();
    if (!db.meta || !db.meta.lastAmount) return null;
    return { amount: db.meta.lastAmount, cat: db.meta.lastCat || '工费' };
  };
})(window);





