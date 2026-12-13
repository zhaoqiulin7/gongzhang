/* 工账 GONGZHANG · 本地账本存储
   单机单进程；写入即持久化到 localStorage（WebView / 浏览器同源）。
   结构对齐 05-数据模型：金额分、软删除、派生金额不落库。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  var KEY = 'gongzhang.db.v3';
  var memory = null;
  /* 集合型数据表：读库后必须存在（可为空），否则页面直接读 .length 会崩
     （与 seed 的 24 个顶层键口径一致：19 个数组集合 + 5 个单对象） */
  var COLLECTIONS = ['txns', 'memos', 'projects', 'nodes', 'budgets', 'processes', 'costTemplates',
    'parties', 'categories', 'accounts', 'trades',
    'settlements', 'settlementLines', 'priceBooks', 'priceItems', 'snapshots', 'trash',
    'exports', 'templates', 'audit'];

  /* 补齐缺失集合（脏库 / 老库 / 导入不全时兜底，避免整页渲染崩溃） */
  function ensureCollections(db) {
    if (!db || typeof db !== 'object') return db;
    COLLECTIONS.forEach(function (k) {
      if (!Array.isArray(db[k])) db[k] = [];
    });
    return db;
  }

  function read() {
    try {
      var loaded = GZ.db.load();
      if (loaded) return ensureCollections(loaded);
    } catch (e) { /* 桥接异常时回退 localStorage */ }
    try {
      var s = localStorage.getItem(KEY);
      if (!s) return null;
      return ensureCollections(JSON.parse(s));
    } catch (e) { return memory ? ensureCollections(memory) : memory; }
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
    /* GZ-RB-020 结算单价体系联动：对象 → 默认体系 → 结算项目 → 明细带价
       v5：① 每个非业主对象一套默认体系；② 条目补启用状态；③ 历史明细回填 price_item_id。
       回滚：删除本段并把 meta.schema_version 降回 4。 */
    if (ver < 5) {
      var books = db.priceBooks || (db.priceBooks = []);
      var items = db.priceItems || (db.priceItems = []);
      var parties = db.parties || [];
      var lines = db.settlementLines || [];
      var today = GZ.nowISO();
      /* ① 条目启用状态补默认：停用不参与自动带价 */
      items.forEach(function (i) { if (typeof i.active !== 'number') i.active = 1; });
      /* ② 每个非业主对象一套默认体系（业主不参与单价体系，见 GZ-RB-014） */
      parties.forEach(function (p) {
        if (!p || p.deleted_at || p.type === 'OWNER') return;
        var mine = books.filter(function (b) { return b.party_id === p.id && !b.deleted_at; });
        if (mine.length) return;
        books.push({
          id: GZ.uid('pb'), party_id: p.id, trade_id: p.trade_id || null,
          name: p.name + ' 标准价', is_default: 1, note: '对象专属单价体系',
          created_at: today, updated_at: today, updated_on: today, deleted_at: null
        });
      });
      /* ③ 每个对象有且只有一套默认体系 */
      parties.forEach(function (p) {
        var mine = books.filter(function (b) { return b.party_id === p.id && !b.deleted_at; });
        if (!mine.length) return;
        var def = mine.filter(function (b) { return !!b.is_default; })[0] || mine[0];
        mine.forEach(function (b) { b.is_default = (b === def) ? 1 : 0; });
      });
      /* ④ 历史结算明细按「结算对象的默认体系 + 名称/单位」回填引用（只补引用，不改金额） */
      var stById = {};
      (db.settlements || []).forEach(function (s) { if (s && s.id) stById[s.id] = s; });
      lines.forEach(function (l) {
        if (!l || l.price_item_id) return;
        var st = stById[l.settlement_id];
        if (!st || !st.party_id) return;
        var mine = books.filter(function (b) { return b.party_id === st.party_id && !b.deleted_at; });
        var def = mine.filter(function (b) { return !!b.is_default; })[0] || mine[0];
        if (!def) return;
        var pool = items.filter(function (i) {
          return i.book_id === def.id && !i.deleted_at && i.active !== 0;
        });
        var hit = GZ.findPriceItem(pool, l.name, l.zone, l.unit);
        if (hit) l.price_item_id = hit.id;
      });
      db.meta.schema_version = 5;
      changed = true;
    }
    /* GZ-RB-021 工程进度可编辑 + 合同编号 + 项目负责人指向原班组
       v6：① 历史项目补合同编号（工程代码同规则、全库唯一）；② 项目负责人回填关联对象。
       回滚：删除本段并把 meta.schema_version 降回 5。 */
    if (ver < 6) {
      var ps = db.projects || (db.projects = []);
      var crews = (db.parties || []).filter(function (x) { return x && !x.deleted_at && x.type === 'CREW'; });
      ps.forEach(function (p) {
        if (!p) return;
        if (!p.contract_no) {
          var yy = GZ.parseISO(p.start_on || GZ.nowISO()).getFullYear();
          p.contract_no = GZ.genContractNo(ps, yy);
        }
        if (!p.manager_party_id && p.manager) {
          var hit = crews.filter(function (c) { return c.name === p.manager; })[0];
          if (hit) p.manager_party_id = hit.id;
        }
      });
      db.meta.schema_version = 6;
      changed = true;
    }
    /* GZ-RB-027 账本锁屏：4 位明文 PIN → 哈希存储的专属密码
       v7：① 建立 settings.lockAuth（mode/appEnabled/appSalt/appHash）；
            ② 剥离明文 settings.lockPin；③ 旧 PIN 的哈希补算交给异步任务
            （PBKDF2 是异步的，migrate 本身是同步的，故这里只放占位并置
              _needsHash，旧 PIN 暂存到 lockAuth._legacyPin 供异步补算后再删）。
       旧 PIN 等于默认值 '1234' 时视为「用户从未主动设置」，不迁为已设密码，
       避免把弱默认值当作用户凭据（对应设计文档 §2.3）。
       回滚：删除本段并把 meta.schema_version 降回 6。 */
    if (ver < 7) {
      db.settings = db.settings || {};
      var legacy = String(db.settings.lockPin || '');
      var la = db.settings.lockAuth;
      if (!la || typeof la !== 'object') {
        la = db.settings.lockAuth = { mode: 'SYSTEM', appEnabled: false, appSalt: null, appHash: null, appHint: '', updatedAt: null };
      }
      if (typeof la.mode !== 'string' || ['SYSTEM', 'APP', 'BOTH'].indexOf(la.mode) < 0) la.mode = 'SYSTEM';
      if (typeof la.appEnabled !== 'boolean') la.appEnabled = false;
      if (!/^[0-9]{4}$/.test(legacy) || legacy === '1234') {
        /* 未设置过专属密码：只剥明文，模式保持 SYSTEM */
        la.appEnabled = false;
        la.mode = la.mode === 'APP' ? 'APP' : (la.mode === 'BOTH' ? 'BOTH' : 'SYSTEM');
        if (la.mode !== 'APP' && la.mode !== 'BOTH') la.mode = 'SYSTEM';
        delete la._legacyPin;
        la._needsHash = false;
      } else {
        /* 用户主动设置过：保留旧 PIN 语义（BOTH），待异步补算哈希 */
        la.appEnabled = true;
        la.mode = 'BOTH';
        la._legacyPin = legacy;
        la._needsHash = true;
      }
      delete db.settings.lockPin;
      db.meta.schema_version = 7;
      changed = true;
    }
    /* GZ-RB-027 账本锁屏：持久化密码长度
       v8：补 settings.lockAuth.appLen（已设密码的位数）。
       输入端据此判断「密码已输完」并自动提交；长度未知时退化为显式确认提交。
       v6→v7 迁移暂存的 _legacyPin 必为 4 位，故可据此回填；
       已跑过 v7 的库（开发期版本）无此线索，回填 null 走显式确认。
       回滚：删除本段并把 meta.schema_version 降回 7。 */
    if (ver < 8) {
      var la8 = db.settings && db.settings.lockAuth;
      if (la8 && typeof la8 === 'object') {
        if (typeof la8.appLen !== 'number' || la8.appLen < 4 || la8.appLen > 8) {
          la8.appLen = (la8._legacyPin && /^[0-9]{4}$/.test(la8._legacyPin)) ? 4 : null;
        }
      }
      db.meta.schema_version = 8;
      changed = true;
    }
    /* GZ-RB-028 毛利管控：预算毛利 / 执行毛利 / 结项复盘三层体系
       v9：① 项目补报价字段（quote_state / target_margin_bp / quote_note）；
           ② 支出分类补 cost_type（LABOR/MATERIAL/MACHINE/SUBCONTRACT/OTHER），
              流水通过 category_id 继承成本类型，**不给 txns 加字段**（避免原生 24 列变 25 列）；
           ③ settings.marginAlert 补默认阈值（默认关闭，避免一开就满屏红条）；
           ④ 建立 budgets 预算明细集合（空数组，由界面录入）。
       幂等：已有合法值一律保留，只补缺失项。
       回滚：删除本段并把 meta.schema_version 降回 8。 */
    if (ver < 9) {
      var COST_BY_CAT = {
        co1: 'LABOR', co2: 'MATERIAL', co3: 'MATERIAL', co4: 'MATERIAL', co5: 'MATERIAL',
        co6: 'OTHER', co7: 'OTHER', co8: 'OTHER'
      };
      var COST_VALID = { LABOR: 1, MATERIAL: 1, MACHINE: 1, SUBCONTRACT: 1, OTHER: 1 };
      (db.projects || []).forEach(function (p) {
        if (!p) return;
        if (['DRAFT', 'QUOTED', 'ACCEPTED', 'REJECTED'].indexOf(p.quote_state) < 0) p.quote_state = 'DRAFT';
        if (typeof p.target_margin_bp !== 'number' || p.target_margin_bp < 0 || p.target_margin_bp > 10000) p.target_margin_bp = 0;
        if (typeof p.quote_note !== 'string') p.quote_note = '';
      });
      (db.categories || []).forEach(function (c) {
        if (!c) return;
        if (c.direction !== 'OUT') { if (c.cost_type === undefined) c.cost_type = null; return; }
        if (!COST_VALID[c.cost_type]) c.cost_type = COST_BY_CAT[c.id] || 'OTHER';
      });
      db.settings = db.settings || {};
      var ma = db.settings.marginAlert;
      if (!ma || typeof ma !== 'object') {
        db.settings.marginAlert = { enabled: false, minMarginPct: 10, maxCostRatioPct: 90, cashFloorCents: 500000, overstatePct: 5, inApp: true };
      } else {
        if (typeof ma.enabled !== 'boolean') ma.enabled = false;
        if (typeof ma.minMarginPct !== 'number') ma.minMarginPct = 10;
        if (typeof ma.maxCostRatioPct !== 'number') ma.maxCostRatioPct = 90;
        if (typeof ma.cashFloorCents !== 'number') ma.cashFloorCents = 500000;
        if (typeof ma.overstatePct !== 'number') ma.overstatePct = 5;
        if (typeof ma.inApp !== 'boolean') ma.inApp = true;
      }
      if (!Array.isArray(db.budgets)) db.budgets = [];
      db.meta.schema_version = 9;
      changed = true;
    }
    /* GZ-RB-028b 工序类别库与标准成本项库（基础业务档案，跨项目复用）
       v10：① 建立 processes（工序类别）与 costTemplates（标准成本项）；
            ② 预算明细补 process_id：按原 node_id 找到节点名 → 匹配工序库同名项，
               项目级成本归入「项目级公共成本」；匹配不到时按标准项同名兜底。
       幂等：集合已存在、行已有合法 process_id 一律保留（用户删空工序库也不会被重置）。
       回滚：删除本段并把 meta.schema_version 降回 9。 */
    if (ver < 10) {
      /* 注意：read() 的 ensureCollections 会把缺失集合补成空数组，
         所以这里必须判「空」而不是只判「非数组」，否则老库永远拿不到出厂工序库。 */
      if (!Array.isArray(db.processes) || !db.processes.length) {
        db.processes = (GZ.seed && GZ.seed.processSeed) ? GZ.seed.processSeed() : [];
      }
      if (!Array.isArray(db.costTemplates) || !db.costTemplates.length) {
        db.costTemplates = (GZ.seed && GZ.seed.costTemplateSeed) ? GZ.seed.costTemplateSeed() : [];
      }
      var procByName = {}, procById = {};
      db.processes.forEach(function (p) {
        if (p && p.id) { procByName[p.name] = p.id; procById[p.id] = 1; }
      });
      var nodeById = {};
      (db.nodes || []).forEach(function (n) { if (n && n.id) nodeById[n.id] = n; });
      var tplByName = {};
      db.costTemplates.forEach(function (t) { if (t && t.name && t.process_id) tplByName[t.name] = t.process_id; });
      var defaultProc = procByName['项目级公共成本'] || (db.processes[0] && db.processes[0].id) || '';
      (db.budgets || []).forEach(function (b) {
        if (!b) return;
        if (b.process_id && procById[b.process_id]) return;
        var n = b.node_id ? nodeById[b.node_id] : null;
        var pid = n ? procByName[n.name] : null;
        if (!pid) pid = tplByName[b.name];
        b.process_id = pid || defaultProc;
      });
      db.meta.schema_version = 10;
      changed = true;
    }
    return changed;
  }

  var db = read();
  /* id → 实体 的懒索引：账本变大后，逐行渲染时 proj/cat/party/acc 的线性查找
     会退化成 O(行数 × 项目数)。按数组长度建索引，长度不变即复用；
     replace() 会换成新的 db 对象，因此对象引用变化也会重建。 */
  var LOOK = null, LOOK_DB = null, LOOK_SIG = '';
  function lookup() {
    if (!db) return { p: {}, pa: {}, c: {}, a: {}, t: {}, n: {}, s: {}, b: {}, i: {}, tx: {} };
    var sig = [db.projects, db.parties, db.categories, db.accounts, db.trades,
      db.nodes, db.settlements, db.priceBooks, db.priceItems, db.txns]
      .map(function (a) { return a ? a.length : -1; }).join(',');
    if (LOOK && LOOK_DB === db && LOOK_SIG === sig) return LOOK;
    var m = { p: {}, pa: {}, c: {}, a: {}, t: {}, n: {}, s: {}, b: {}, i: {}, tx: {} };
    function fill(list, map) {
      (list || []).forEach(function (x) { if (x && x.id != null) map[String(x.id)] = x; });
    }
    fill(db.projects, m.p); fill(db.parties, m.pa); fill(db.categories, m.c);
    fill(db.accounts, m.a); fill(db.trades, m.t); fill(db.nodes, m.n);
    fill(db.settlements, m.s); fill(db.priceBooks, m.b); fill(db.priceItems, m.i);
    fill(db.txns, m.tx);
    LOOK = m; LOOK_DB = db; LOOK_SIG = sig;
    return m;
  }

  if (!db) { db = GZ.seed.build(); write(db); GZ.db.init(db); }
  else { GZ.db.init(db); if (migrate(db)) write(db); }

  var S = GZ.store = {
    get: function () { return ensureCollections(db); },
    save: function () { write(db); },
    reload: function () { var fresh = !db; db = read() || GZ.seed.build(); if (fresh) write(db); GZ.db.init(db); if (migrate(db)) write(db); return ensureCollections(db); },    reset: function () {
      db = GZ.seed.build();
      write(db);
      return db;
    },
    replace: function (next) { db = next; write(db); },
    clearAll: function () {
      var keep = GZ.seed.build();
      keep.txns = []; keep.memos = []; keep.projects = []; keep.nodes = []; keep.budgets = []; keep.settlements = []; keep.settlementLines = [];
      keep.parties = []; keep.priceBooks = []; keep.priceItems = []; keep.snapshots = []; keep.trash = [];
      keep.cloud.backups = []; keep.cloud.enabled = false; keep.cloud.loggedIn = false; keep.cloud.lastBackupAt = ''; keep.cloud.used = '0 MB';
      keep.accounts.forEach(function (a) { a.opening_cents = 0; a.closed_at = null; });
      keep.meta.demo = false; keep.meta.business_date = GZ.nowISO(); keep.meta.ledger_start = GZ.nowISO().slice(0, 8) + '01';
      db = keep; write(db); return db;
    },
    /* 账本时点 = 设备当天（旧版本曾固定在演示日期） */
    today: function () { return GZ.nowISO(); },
    nowStamp: function () { return new Date().toISOString(); },

    /* ── GZ-RB-027 账本锁屏凭据 ──────────────────────────
       lockAuth = { mode:'SYSTEM'|'APP'|'BOTH', appEnabled, appSalt, appHash,
                    appLen（已设密码位数 4–8，null 表示未知）, appHint, updatedAt }
       专属密码只存 PBKDF2 派生值 + 独立随机盐；系统凭据不经工账存储。
       appLen 供输入端判断「密码已输完」，长度未知时退化为显式确认提交。 */
    lockAuth: function () {
      var st = db.settings = db.settings || {};
      var la = st.lockAuth;
      if (!la || typeof la !== 'object') {
        la = st.lockAuth = { mode: 'SYSTEM', appEnabled: false, appSalt: null, appHash: null, appLen: null, appHint: '', updatedAt: null };
      }
      if (['SYSTEM', 'APP', 'BOTH'].indexOf(la.mode) < 0) la.mode = 'SYSTEM';
      if (typeof la.appEnabled !== 'boolean') la.appEnabled = false;
      if (typeof la.appLen !== 'number' || la.appLen < 4 || la.appLen > 8) la.appLen = null;
      return la;
    },
    /* 已设密码的位数（未设置或未知时返回 null） */
    appPinLength: function () {
      var la = S.lockAuth();
      if (!la.appEnabled) return null;
      return (typeof la.appLen === 'number' && la.appLen >= 4 && la.appLen <= 8) ? la.appLen : null;
    },
    /* 异步补算旧明文 PIN 的哈希（迁移 v7 遗留任务）。幂等：成功后清 _needsHash/_legacyPin。
       失败时保留 _legacyPin，下次启动重试；不阻断启动。 */
    resolveLegacyPin: function () {
      var la = S.lockAuth();
      if (!la._needsHash || !la._legacyPin) return Promise.resolve(false);
      var pin = la._legacyPin;
      var salt = GZ.hashSalt();
      return GZ.deriveHash(pin, salt).then(function (h) {
        var cur = S.lockAuth();
        if (cur._legacyPin !== pin) return false;  /* 期间已被改写，放弃本次 */
        cur.appSalt = salt;
        cur.appHash = h;
        cur.appEnabled = true;
        cur.mode = 'BOTH';
        cur.appLen = pin.length;   /* 旧 PIN 固定 4 位 */
        cur.updatedAt = GZ.nowISO();
        delete cur._legacyPin;
        cur._needsHash = false;
        S.save();
        return true;
      }).catch(function () { return false; });
    },
    /* 设置/修改专属密码（异步：生成盐 + 派生哈希） */
    setAppPin: function (pin) {
      var la = S.lockAuth();
      var pwd = String(pin == null ? '' : pin);
      la.appSalt = GZ.hashSalt();
      return GZ.deriveHash(pwd, la.appSalt).then(function (h) {
        var cur = S.lockAuth();
        cur.appSalt = la.appSalt;
        cur.appHash = h;
        cur.appEnabled = true;
        cur.appLen = pwd.length;   /* 记录位数：输入端据此判断何时自动提交 */
        cur.updatedAt = GZ.nowISO();
        delete cur._legacyPin;
        cur._needsHash = false;
        if (cur.mode === 'SYSTEM') cur.mode = 'BOTH';
        S.save();
        return true;
      });
    },
    /* 清除专属密码（不删除账本数据） */
    clearAppPin: function () {
      var la = S.lockAuth();
      la.appEnabled = false;
      la.appHash = null;
      la.appSalt = null;
      la.appLen = null;
      la.appHint = '';
      la.updatedAt = GZ.nowISO();
      delete la._legacyPin;
      la._needsHash = false;
      if (la.mode === 'APP' || la.mode === 'BOTH') la.mode = 'SYSTEM';
      S.save();
      return true;
    },
    /* 校验专属密码：返回 Promise<boolean>；无密码或哈希缺失一律 false */
    verifyAppPin: function (pin) {
      var la = S.lockAuth();
      if (!la.appEnabled || !la.appHash || !la.appSalt) return Promise.resolve(false);
      return GZ.deriveHash(String(pin == null ? '' : pin), la.appSalt).then(function (h) {
        return GZ.hashEquals(h, la.appHash);
      }).catch(function () { return false; });
    },
    /* 设置验证模式 */
    setLockMode: function (mode) {
      var la = S.lockAuth();
      if (['SYSTEM', 'APP', 'BOTH'].indexOf(mode) < 0) return false;
      if (mode === 'APP' && !la.appEnabled) return false;   /* 没设专属密码不能选「只用工账密码」 */
      if (mode === 'BOTH' && !la.appEnabled) return false;
      la.mode = mode;
      la.updatedAt = GZ.nowISO();
      S.save();
      return true;
    },

    nextSerial: function (iso) {
      var d = (iso || S.today()).replace(/-/g, '');
      var n = (db.txns || []).filter(function (t) { return t.serial_no && t.serial_no.indexOf('TX-' + d) === 0; }).length + 31;
      return 'TX-' + d + '-' + String(n).padStart(4, '0');
    },
    /* 基础查找（走 id 索引，O(1)） */
    cat: function (id) { return lookup().c[String(id)]; },
    catByName: function (name, dir) {
      return db.categories.filter(function (x) { return x.name === name && (!dir || x.direction === dir); })[0];
    },
    acc: function (id) { return lookup().a[String(id)]; },
    proj: function (id) { return lookup().p[String(id)]; },
    party: function (id) { return lookup().pa[String(id)]; },
    trade: function (id) { return lookup().t[String(id)]; },
    node: function (id) { return lookup().n[String(id)]; },
    stl: function (id) { return lookup().s[String(id)]; },
    book: function (id) { return lookup().b[String(id)]; },
    item: function (id) { return lookup().i[String(id)]; },
    /* 单价体系按结算对象归属：默认体系排最前，其次按更新时间倒序 */
    booksOf: function (partyId) {
      if (!partyId) return [];
      return db.priceBooks.filter(function (b) { return b.party_id === partyId && !b.deleted_at; })
        .sort(function (a, b) {
          var d = (b.is_default ? 1 : 0) - (a.is_default ? 1 : 0);
          if (d) return d;
          return String(b.updated_on || b.updated_at || '').localeCompare(String(a.updated_on || a.updated_at || ''));
        });
    },
    /* 结算对象的默认单价体系（没有标记默认时取最近更新的一套） */
    defaultBookOf: function (partyId) {
      var list = S.booksOf(partyId);
      return list.filter(function (b) { return !!b.is_default; })[0] || list[0] || null;
    },
    /* 体系下的结算项目（按排序号） */
    itemsOfBook: function (bookId) {
      if (!bookId) return [];
      return db.priceItems.filter(function (i) { return i.book_id === bookId && !i.deleted_at; })
        .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
    },
    txn: function (id) { return lookup().tx[String(id)]; },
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
        accounts: db.accounts, memos: db.memos || [], projects: db.projects, nodes: db.nodes, txns: db.txns,
        settlements: db.settlements, settlementLines: db.settlementLines, priceBooks: db.priceBooks,
        priceItems: db.priceItems, parties: db.parties, categories: db.categories, trades: db.trades
      });
    },
    applySnapshot: function (payload) {
      var o = typeof payload === 'string' ? JSON.parse(payload) : payload;
      Object.keys(o).forEach(function (k) { db[k] = o[k]; });
      /* GZ-RB-052：旧快照没有 memos，恢复时清空，避免记事指向已回滚的项目/账目 */
      if (!('memos' in o)) db.memos = [];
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
        /* GZ-RB-052：流水被彻底删除时断开记事引用，避免备份出现悬空 txn_id */
        (db.memos || []).forEach(function (m) { if (m.txn_id === it.entity_id) m.txn_id = null; });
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





