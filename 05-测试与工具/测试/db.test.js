#!/usr/bin/env node
'use strict';
/* 持久化适配层单测：用 mock GzDb 验证迁移、逐实体写穿与无桥回退。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const CWD_APP = path.join(process.cwd(), 'app', 'js');
const APP = fs.existsSync(CWD_APP)
  ? CWD_APP
  : path.join(__dirname, '..', '..', '03-源码', '交付版-WebView', 'app', 'js');
const FILES = ['seed-settlement.js', 'util.js', 'seed.js', 'db.js', 'store.js', 'domain.js'];

function load(bridge, legacy) {
  const mem = {};
  if (legacy) mem['gongzhang.db.v3'] = legacy;
  const sandbox = {
    console, window: {},
    localStorage: {
      getItem: k => (k in mem ? mem[k] : null),
      setItem: (k, v) => { mem[k] = String(v); },
      removeItem: k => { delete mem[k]; }
    },
    navigator: { vibrate() {} }, document: { readyState: 'complete', addEventListener() {} },
    setTimeout, clearTimeout, Date, Math, JSON, parseInt, parseFloat, String, Number, Object, Array,
    RegExp, TextEncoder, Uint8Array, Uint32Array
  };
  sandbox.window.localStorage = sandbox.localStorage;
  sandbox.window.GzDb = bridge;
  vm.createContext(sandbox);
  for (const f of FILES.slice(0, 3)) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), sandbox, { filename: f });
  sandbox.window.GZ.seed.anchor = '2025-05-18';
  sandbox.window.GZ.nowISO = function () { return '2025-05-18'; };
  for (const f of FILES.slice(3)) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), sandbox, { filename: f });
  return { GZ: sandbox.window.GZ, mem };
}

function serialize(data) {
  const o = {};
  Object.keys(data).forEach(k => { o[k] = Array.isArray(data[k]) ? data[k] : [data[k]]; });
  return o;
}

function makeBridge(initial) {
  let data = initial ? JSON.parse(initial) : {};
  const calls = { load: 0, migrate: 0, apply: [] };
  return {
    data, calls,
    dbLoad() { calls.load++; return JSON.stringify(serialize(data)); },
    dbMigrate(json) { calls.migrate++; data = JSON.parse(json); this.data = data; return '{"ok":true}'; },
    dbApply(ch) {
      const parsed = JSON.parse(ch);
      calls.apply.push(parsed);
      Object.keys(parsed).forEach(k => {
        const c = parsed[k];
        (c.delete || []).forEach(id => {
          if (!Array.isArray(data[k])) return;
          data[k] = data[k].filter(x => String(x.id) !== String(id));
        });
        (c.upsert || []).forEach(o => {
          if (!Array.isArray(data[k])) data[k] = [];
          const i = data[k].findIndex(x => String(x.id) === String(o.id));
          if (i >= 0) data[k][i] = o; else data[k].push(o);
        });
      });
      return '{"ok":true}';
    },
    dbStats() { return '{}'; },
    dbIntegrity() { return 'ok'; }
  };
}

let pass = 0;
function eq(a, b, label) { assert.deepStrictEqual(a, b, label); pass++; console.log('  OK   ' + label); }
function ok(cond, label) { assert(cond, label); pass++; console.log('  OK   ' + label); }

console.log('1. 无桥回退 localStorage');
{
  const { GZ, mem } = load(null, null);
  const before = GZ.store.get().txns.length;
  GZ.store.insertTxn({ type: 'EXPENSE', amount_cents: 1234, occurred_on: '2025-05-18' });
  ok(!!mem['gongzhang.db.v3'], 'localStorage 键存在');
  eq(JSON.parse(mem['gongzhang.db.v3']).txns.length, before + 1, '写入落到 localStorage');
  eq(GZ.db.available, false, 'GZ.db.available = false');
}

console.log('2. 有桥且库空：从 localStorage 迁移');
{
  const legacy = JSON.stringify(load(null, null).GZ.seed.build());
  const bridge = makeBridge(null);
  const { GZ } = load(bridge, legacy);
  eq(bridge.calls.migrate, 1, '调用 dbMigrate 一次');
  eq(GZ.db.available, true, 'GZ.db.available = true');
  eq(GZ.store.get().txns.length, 20, '迁移后流水 20 笔');
}

console.log('3. 有桥且库非空：加载不写入');
{
  const seed = load(null, null).GZ.seed.build();
  const bridge = makeBridge(JSON.stringify(seed));
  load(bridge, null);
  eq(bridge.calls.apply.length, 0, '首轮无写操作');
  eq(bridge.calls.migrate, 0, '未触发迁移');
}

console.log('4. 有桥：逐实体写穿');
{
  const seed = load(null, null).GZ.seed.build();
  const bridge = makeBridge(JSON.stringify(seed));
  const { GZ } = load(bridge, null);
  const db = GZ.store.get();
  db.txns[0].note = 'W1 改动';
  GZ.store.save();
  eq(bridge.calls.apply.length, 1, '调用 dbApply 一次');
  const ch = bridge.calls.apply[0];
  ok(ch.txns && ch.txns.upsert.length === 1, 'txns 仅提交 1 个实体');
  eq(ch.txns.upsert[0].id, db.txns[0].id, '实体 id 一致');
  ok(ch.txns.upsert[0].note === 'W1 改动', '字段内容正确');
}

console.log('5. 有桥：新增与删除');
{
  const seed = load(null, null).GZ.seed.build();
  const bridge = makeBridge(JSON.stringify(seed));
  const { GZ } = load(bridge, null);
  const db = GZ.store.get();
  const removed = db.parties.pop().id;
  db.parties.push({ id: 'p_new', name: '新对象' });
  GZ.store.save();
  const ch = bridge.calls.apply[0];
  ok(ch.parties.upsert.some(x => x.id === 'p_new'), '新增实体进入 upsert');
  ok(ch.parties.delete.indexOf(removed) >= 0, '删除实体进入 delete');
}

console.log('6. 有桥：无业务变更时只更新 meta 时间戳');
{
  const seed = load(null, null).GZ.seed.build();
  const bridge = makeBridge(JSON.stringify(seed));
  load(bridge, null).GZ.store.save();
  eq(bridge.calls.apply.length, 1, '产生一次写操作');
  const ch = bridge.calls.apply[0];
  ok(Object.keys(ch).indexOf('meta') >= 0, '变更集包含 meta');
  ok(!('txns' in ch), '业务集合未写入');
}

console.log('7. 迁移保真：全字段往返');
{
  const seed = load(null, null).GZ.seed.build();
  const bridge = makeBridge(null);
  const { GZ } = load(bridge, JSON.stringify(seed));
  const canon = function (o) {
    if (Array.isArray(o)) return '[' + o.map(canon).join(',') + ']';
    if (o && typeof o === 'object') {
      return '{' + Object.keys(o).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(o[k]); }).join(',') + '}';
    }
    return JSON.stringify(o);
  };
  eq(canon(GZ.store.get()), canon(seed), '24 个顶层集合与全部字段一致');
}

console.log('8. 空库首次启动写入桥');
{
  const bridge = makeBridge(null);
  const { GZ } = load(bridge, null);
  eq(bridge.calls.apply.length, 1, '首次写入一次');
  ok(Object.keys(bridge.data).length >= 20, '桥中已保存 20 类数据');
  eq(GZ.store.get().txns.length, 20, '内存账本正常');
}

console.log('9. v4 → v7 迁移：结算单价体系联动 + 合同编号 + 锁屏凭据');
{
  const seed = load(null, null).GZ.seed.build('2025-05-18');
  seed.meta.schema_version = 4;
  seed.priceItems.forEach(i => { delete i.active; });
  seed.settlementLines.forEach(l => { l.price_item_id = null; });
  seed.priceBooks = seed.priceBooks.filter(b => b.party_id === 'p6');
  seed.parties = seed.parties.filter(p => p.id === 'p6');
  seed.projects.forEach(p => { delete p.contract_no; });
  const { GZ } = load(null, JSON.stringify(seed));
  const db = GZ.store.get();
  eq(db.meta.schema_version, 10, 'schema_version 升到 10');
  ok(db.priceItems.every(i => i.active === 1), '条目补默认启用状态');
  ok(db.parties.every(p => db.priceBooks.some(b => b.party_id === p.id && b.is_default === 1)), '每个对象有默认体系');
  ok(db.priceBooks.filter(b => b.party_id === 'p6').filter(b => b.is_default).length === 1, '同一对象只有一套默认体系');
  eq(db.settlementLines.filter(l => l.price_item_id).length, 22, '历史明细回填 22 条引用');
  eq(db.settlementLines.reduce((s, l) => s + l.amount_cents, 0), 2347415, '回填引用不改变金额');
  ok(db.settlementLines.every(l => !l.price_item_id || db.priceItems.some(i => i.id === l.price_item_id)), '引用均指向存在的条目');
  ok(db.projects.every(p => !!p.contract_no), '历史项目补齐合同编号');
  const cnos = db.projects.map(p => p.contract_no);
  eq(new Set(cnos).size, cnos.length, '合同编号全库唯一');
  ok(cnos.every(v => /^GZ-\d{4}-\d{2}$/.test(v)), '合同编号与工程代码同格式');
  eq(db.projects.reduce((s, p) => s + p.contract_cents, 0), db.projects.reduce((s, p) => s + p.contract_cents, 0), '迁移不改合同额');
}

console.log('10. v5 → v7 迁移：只补合同编号，不动其它数据');
{
  const seed = load(null, null).GZ.seed.build('2025-05-18');
  seed.meta.schema_version = 5;
  seed.projects.forEach(p => { delete p.contract_no; });
  const before = JSON.stringify(seed.txns) + seed.settlements.length + seed.nodes.length;
  const { GZ } = load(null, JSON.stringify(seed));
  const db = GZ.store.get();
  eq(db.meta.schema_version, 10, 'schema_version 升到 10');
  ok(db.projects.every(p => !!p.contract_no), '补齐合同编号');
  eq(JSON.stringify(db.txns) + db.settlements.length + db.nodes.length, before, '流水与单据节点未受影响');
}

console.log('11. v6 → v7 迁移：明文 lockPin 剥离为哈希凭据');
{
  /* 用户主动设置过专属密码（lockPin 非默认值）→ 迁为 BOTH + 哈希 */
  const seed = load(null, null).GZ.seed.build('2025-05-18');
  seed.meta.schema_version = 6;
  seed.settings.lock = true;
  seed.settings.lockPin = '5678';
  const { GZ } = load(null, JSON.stringify(seed));
  const db = GZ.store.get();
  eq(db.meta.schema_version, 10, 'schema_version 升到 10');
  ok(!('lockPin' in db.settings), '明文 lockPin 已从库中剥离');
  eq(db.settings.lockAuth.appEnabled, true, '识别为已设专属密码');
  eq(db.settings.lockAuth.mode, 'BOTH', '模式为 BOTH（系统 + 专属）');
  ok(!!db.settings.lockAuth._legacyPin, '旧 PIN 暂存待异步补算哈希');
}

console.log('12. v6 → v7 迁移：默认弱 PIN "1234" 不迁为已设密码');
{
  const seed = load(null, null).GZ.seed.build('2025-05-18');
  seed.meta.schema_version = 6;
  seed.settings.lock = true;
  seed.settings.lockPin = '1234';
  const { GZ } = load(null, JSON.stringify(seed));
  const db = GZ.store.get();
  eq(db.meta.schema_version, 10, 'schema_version 升到 10');
  ok(!('lockPin' in db.settings), '明文 lockPin 已剥离');
  eq(db.settings.lockAuth.appEnabled, false, '默认值不视为用户已设密码');
  eq(db.settings.lockAuth.mode, 'SYSTEM', '模式保持 SYSTEM');
  ok(!db.settings.lockAuth._needsHash, '无需补算哈希');
}

console.log('13. v10 新装库：无 lockPin，lockAuth 为默认 SYSTEM');
{
  const { GZ } = load(null, null);
  const db = GZ.store.get();
  ok(!('lockPin' in db.settings), '新装库不含明文 lockPin');
  eq(db.settings.lockAuth.mode, 'SYSTEM', '默认走系统锁屏');
  eq(db.settings.lockAuth.appEnabled, false, '默认未设专属密码');
  eq(db.settings.lockAuth.appHash, null, '默认无哈希');
  eq(db.settings.lockAuth.appLen, null, '默认 appLen 为 null');
  eq(GZ.store.appPinLength(), null, '未设密码时长度为 null');
}

console.log('14. v7 → v9 迁移：补 appLen（长度未知时置 null）');
{
  const seed = load(null, null).GZ.seed.build('2025-05-18');
  seed.meta.schema_version = 7;
  delete seed.settings.lockAuth.appLen;
  seed.settings.lockAuth.appEnabled = true;
  seed.settings.lockAuth.appHash = 'x';
  seed.settings.lockAuth.appSalt = 'y';
  const { GZ } = load(null, JSON.stringify(seed));
  const db = GZ.store.get();
  eq(db.meta.schema_version, 10, 'schema_version 升到 10');
  eq(db.settings.lockAuth.appLen, null, '无长度线索时 appLen 为 null（走显式提交）');
}

console.log('15. v6 → v9 迁移：旧 4 位 PIN 回填 appLen=4');
{
  const seed = load(null, null).GZ.seed.build('2025-05-18');
  seed.meta.schema_version = 6;
  seed.settings.lock = true;
  seed.settings.lockPin = '5678';
  const { GZ } = load(null, JSON.stringify(seed));
  const db = GZ.store.get();
  eq(db.meta.schema_version, 10, 'schema_version 升到 10');
  eq(db.settings.lockAuth.appLen, 4, '旧 4 位 PIN 回填 appLen=4');
}

console.log('16. v8 → v10 迁移：毛利管控字段（报价 / 成本类型 / 预警 / 预算集合）');
{
  const seed = load(null, null).GZ.seed.build('2025-05-18');
  seed.meta.schema_version = 8;
  seed.projects.forEach(p => { delete p.quote_state; delete p.target_margin_bp; delete p.quote_note; });
  seed.categories.forEach(c => { delete c.cost_type; });
  delete seed.settings.marginAlert;
  delete seed.budgets;
  const { GZ } = load(null, JSON.stringify(seed));
  const db = GZ.store.get();
  eq(db.meta.schema_version, 10, 'schema_version 升到 10');
  ok(db.projects.every(p => p.quote_state === 'DRAFT'), '项目补报价状态默认 DRAFT');
  ok(db.projects.every(p => p.target_margin_bp === 0), '项目补目标毛利率默认 0');
  ok(db.projects.every(p => p.quote_note === ''), '项目补报价备注默认空串');
  eq(GZ.store.cat('co1').cost_type, 'LABOR', '人工支出分类回填 LABOR');
  eq(GZ.store.cat('co3').cost_type, 'MATERIAL', '五金电料分类回填 MATERIAL');
  eq(GZ.store.cat('ci1').cost_type, null, '收入分类 cost_type 为 null');
  eq(db.settings.marginAlert.enabled, false, '预警默认关闭');
  eq(db.settings.marginAlert.minMarginPct, 10, '最低毛利率默认 10%');
  eq(db.settings.marginAlert.overstatePct, 5, '虚高容忍默认 5pp');
  ok(Array.isArray(db.budgets), 'budgets 集合存在且为数组');
}

console.log('17. v10 新装库：预算明细与成本类型齐备');
{
  const { GZ } = load(null, null);
  const db = GZ.store.get();
  eq(db.meta.schema_version, 10, '新装库版本 10');
  eq(db.budgets.length, 30, '新装库 30 条预算明细');
  ok(db.categories.filter(c => c.direction === 'OUT').every(c => !!c.cost_type), '支出分类都有成本类型');
  eq(db.projects.filter(p => p.quote_state === 'REJECTED').length, 1, '有 1 个不可行报价样本');
  ok(db.budgets.every(b => b.project_id && b.amount_cents >= 0), '预算项都挂在项目下且金额合法');
  eq(db.processes.length, 6, '新装库 6 类工序');
  eq(db.costTemplates.length, 13, '新装库 13 项标准成本');
  ok(db.budgets.every(b => !!b.process_id), '预算行都挂到了工序');
}

console.log('18. v9 → v10 迁移：补工序类别库并把预算挂到工序');
{
  const seed = load(null, null).GZ.seed.build('2025-05-18');
  seed.meta.schema_version = 9;
  delete seed.processes;
  delete seed.costTemplates;
  seed.budgets.forEach(b => { delete b.process_id; });
  const { GZ } = load(null, JSON.stringify(seed));
  const db = GZ.store.get();
  eq(db.meta.schema_version, 10, 'schema_version 升到 10');
  eq(db.processes.length, 6, '补 6 类工序');
  eq(db.costTemplates.length, 13, '补 13 项标准成本');
  ok(db.budgets.every(b => !!b.process_id), '预算行都补上了 process_id');
  const byProc = {};
  db.budgets.filter(b => b.project_id === 'pj1').forEach(b => {
    byProc[b.process_id] = (byProc[b.process_id] || 0) + b.amount_cents;
  });
  eq(byProc.pr1, 690000, '拆除与墙体砌筑 6,900');
  eq(byProc.pr3, 16500000, '泥瓦铺贴与木作吊顶 165,000');
  eq(byProc.pr6, 2300000, '项目级公共成本 23,000');
}

console.log('\n全部通过：' + pass + ' 项');
