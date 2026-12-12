/* 工账 · 压力测试数据生成器
   生成可直接被 App「从备份导入」接受的 .gzj（明文 v4），用于真机大规模验证。
   用法：
     node gen-stress-fixture.js --txns 3000 --projects 100 --unsettled 1000 --out stress-3000.gzj
   依赖：直接用 App 自己的 util.js / crypto.js / seed.js / backup.js 运行，
   因此生成的 manifest、校验和、引用关系与线上导入校验完全同源。 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const APP_JS = path.resolve(__dirname, '../../03-源码/交付版-WebView/app/js');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const TXNS = parseInt(arg('txns', '3000'), 10);
const PROJECTS = parseInt(arg('projects', '100'), 10);
const UNSETTLED = parseInt(arg('unsettled', '1000'), 10);
const SEED = parseInt(arg('seed', '20261213'), 10);
const OUT = arg('out', `stress-t${TXNS}-p${PROJECTS}-u${UNSETTLED}.gzj`);

/* ---------- 载入 App 代码（同源） ---------- */
const sandbox = {
  console,
  Promise,
  JSON,
  Math,
  Date,
  setTimeout,
  clearTimeout,
  TextEncoder,
  TextDecoder,
  crypto: globalThis.crypto,
  navigator: {},
  location: { href: 'file:///android_asset/app/index.html' },
  document: {
    readyState: 'complete',
    addEventListener() {},
    removeEventListener() {},
    createElement() { return { getContext() { return null; }, style: {}, appendChild() {} }; },
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
  sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const f of ['util.js', 'crypto.js', 'seed.js', 'backup.js']) {
  vm.runInContext(fs.readFileSync(path.join(APP_JS, f), 'utf8'), sandbox, { filename: f });
}
const GZ = sandbox.GZ;

/* ---------- 确定性随机 ---------- */
let s = SEED >>> 0;
function rnd() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
function pick(a) { return a[Math.floor(rnd() * a.length)]; }
function int(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
function pad(n, w) { return String(n).padStart(w, '0'); }

const db = GZ.seed.build('2026-12-13');

/* ---------- 规模：项目 ---------- */
const baseProjects = db.projects.length;
const ownerNames = ['王先生', '李女士', '张总', '赵老师', '周工', '吴姐', '郑先生', '孙女士'];
const places = ['保利天悦', '绿城西溪诚园', '万科星光耀', '金地翡翠城', '融创城', '滨江华府', '龙湖天街', '中南樾府'];
const types = ['全案', '局改', '旧房翻新', '精装', '别墅'];
const statuses = ['ACTIVE', 'ACTIVE', 'ACTIVE', 'DONE'];

for (let i = baseProjects + 1; i <= PROJECTS; i++) {
  const start = `2025-${pad(int(1, 12), 2)}-${pad(int(1, 28), 2)}`;
  const duration = int(30, 120);
  const endDate = new Date(new Date(start + 'T00:00:00').getTime() + duration * 86400000);
  const end = endDate.toISOString().slice(0, 10);
  const contract = int(80, 1200) * 100000; /* 元 → 分 */
  const id = 'sp' + pad(i, 4);
  const no = `GZ-2026-${pad(i, 4)}`;
  (db.projects || (db.projects = [])).push({
    id,
    code: no,
    contract_no: no,
    name: `${pick(places)} ${int(1, 30)}-${int(101, 300)} ${pick(types)}`,
    short: pick(types),
    owner_name: pick(ownerNames),
    owner_phone: '139' + pad(int(0, 99999999), 8),
    address: `杭州市 ${pick(['西湖区', '拱墅区', '滨江区', '余杭区'])} ${int(1, 99)} 号`,
    manager: '陈工长',
    contract_cents: contract,
    start_on: start,
    duration_days: duration,
    workday_mode: 1,
    planned_end_on: end,
    status: pick(statuses),
    archived_at: null,
    note: '压力测试生成项目',
    quote_state: 'ACCEPTED',
    target_margin_bp: int(15, 25) * 100,
    quote_note: '',
    created_at: '2026-01-01 09:00',
    deleted_at: null
  });
  /* 每项目 3 期节点 */
  const ratios = [4000, 3500, 2500];
  ratios.forEach((bp, k) => {
    const due = new Date(new Date(start + 'T00:00:00').getTime() + Math.round(duration * (k + 1) / 3) * 86400000)
      .toISOString().slice(0, 10);
    const state = k === 0 ? 'DONE' : k === 1 ? 'IN_PROGRESS' : 'PLANNED';
    db.nodes.push({
      id: `sn${pad(i, 4)}-${k + 1}`,
      project_id: id,
      seq: k + 1,
      name: ['开工款', '中期款', '竣工款'][k],
      short: ['开工', '中期', '竣工'][k],
      ratio_bp: bp,
      amount_cents: Math.round(contract * bp / 10000),
      due_on: due,
      state,
      completed_on: state === 'DONE' ? due : null,
      deleted_at: null
    });
  });
}

/* ---------- 规模：往来对象（让对账分组有足够分散度） ---------- */
const partyNames = ['泥工师傅', '木工老张', '水电老王', '油漆小刘', '瓷砖东哥', '五金李老板', '砂石场', '铝扣板厂'];
const baseParties = db.parties.length;
for (let i = baseParties + 1; i <= 60; i++) {
  db.parties.push({
    id: 'sp' + 'arty' + i,
    name: `${pick(partyNames)} ${i}`,
    type: pick(['WORKER', 'SUPPLIER', 'CREW']),
    trade_id: pick(db.trades).id,
    phone: '138' + pad(int(0, 99999999), 8),
    note: '压力测试对象',
    active: 1,
    deleted_at: null
  });
}

/* ---------- 规模：流水 ---------- */
const outCats = db.categories.filter(c => c.direction === 'OUT' && c.active);
const inCats = db.categories.filter(c => c.direction === 'IN' && c.active);
const accounts = db.accounts.filter(a => !a.deleted_at);
const projects = db.projects;
const parties = db.parties;
const nodeByProject = {};
db.nodes.forEach(n => { (nodeByProject[n.project_id] || (nodeByProject[n.project_id] = [])).push(n); });

const existing = db.txns.length;
const txns = db.txns;
for (let i = existing + 1; i <= TXNS; i++) {
  const roll = rnd();
  const type = roll < 0.76 ? 'EXPENSE' : roll < 0.96 ? 'INCOME' : 'TRANSFER';
  const y = rnd() < 0.45 ? 2026 : 2025;
  const month = int(1, 12);
  const day = int(1, 28);
  const date = `${y}-${pad(month, 2)}-${pad(day, 2)}`;
  const isUnsettled = type !== 'TRANSFER' && (i - existing) <= UNSETTLED;
  const amount = int(50, 8000) * 100;
  const cat = type === 'EXPENSE' ? pick(outCats) : type === 'INCOME' ? pick(inCats) : db.categories.filter(c => c.direction === 'TRANSFER')[0];
  const proj = type === 'TRANSFER' ? null : pick(projects);
  const party = type === 'TRANSFER' ? null : pick(parties);
  const t = {
    id: 't' + pad(i, 6),
    serial_no: `TX-${date.replace(/-/g, '')}-${pad(i, 4)}`,
    type,
    amount_cents: amount,
    occurred_on: date,
    category_id: cat.id,
    project_id: proj ? proj.id : null,
    party_id: party ? party.id : null,
    account_id: pick(accounts).id,
    to_account_id: type === 'TRANSFER' ? pick(accounts.filter(a => a.id !== (proj && 'a1'))).id : null,
    note: `压力测试流水 #${i}`,
    counted_in_balance: 1,
    settle_state: type === 'TRANSFER' ? 'SETTLED' : (isUnsettled ? 'UNSETTLED' : 'SETTLED'),
    settled_on: type === 'TRANSFER' || !isUnsettled ? date : null,
    review_state: 'NORMAL',
    due_on: type === 'TRANSFER' ? null : (isUnsettled ? GZ.iso(new Date(new Date(date + 'T00:00:00').getTime() + 7 * 86400000)) : date),
    settlement_id: null,
    project_node_id: null,
    attachment: null,
    attachment_thumb: null,
    attachments: [],
    deleted_at: null
  };
  if (type === 'INCOME' && proj && nodeByProject[proj.id]) {
    t.project_node_id = nodeByProject[proj.id][0].id;
  }
  txns.push(t);
}

/* ---------- 规模：记事（少量，避免与本次目标混淆） ---------- */
for (let i = 0; i < 50; i++) {
  db.memos.push({
    id: 'sm' + pad(i + 1, 3),
    text: `压力测试事项 ${i + 1}：核对材料到场数量`,
    status: i % 3 === 0 ? 'DONE' : 'OPEN',
    project_id: pick(projects).id,
    txn_id: null,
    remind_ms: null,
    remind_fired: 0,
    created_at: '2026-12-01 09:00:00.000Z',
    updated_at: '2026-12-01 09:00:00.000Z',
    deleted_at: null
  });
}

/* ---------- 输出 ---------- */
const built = GZ.backup.build(db, '1.24.0');
const file = JSON.stringify({ manifest: built.manifest, payload: built.payload });
const outPath = path.resolve(__dirname, OUT);

/* 用 App 自己的校验器验证，确保导入不会在真机上被拒绝 */
const check = JSON.parse(file);
GZ.backup.validate(check);
const normalized = GZ.backup.normalize(JSON.parse(check.payload));
const liveTxns = normalized.txns.filter(t => !t.deleted_at);
const unsettled = liveTxns.filter(t => t.settle_state === 'UNSETTLED' && t.type !== 'TRANSFER');
const partiesWithUnsettled = new Set(unsettled.map(t => String(t.party_id)));

fs.writeFileSync(outPath, file);
const mb = (Buffer.byteLength(file) / 1048576).toFixed(2);
console.log(JSON.stringify({
  out: outPath,
  size_mb: Number(mb),
  txns: liveTxns.length,
  unsettled: unsettled.length,
  unsettled_parties: partiesWithUnsettled.size,
  projects: normalized.projects.length,
  nodes: normalized.nodes.length,
  parties: normalized.parties.length,
  memos: normalized.memos.length,
  checksum: built.manifest.checksum,
  validate: 'PASS'
}, null, 2));
