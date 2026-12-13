#!/usr/bin/env node
'use strict';
/* 工账 · 现场记事与账目关联单测（GZ-RB-052）
   覆盖：memos 集合迁移/增删改、记事不参与账本口径、关联 txn 后只由流水计入、
        备份清单/归一化、旧快照恢复清空 memos、回收站彻底删除时断开引用。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const CWD_APP = path.join(process.cwd(), 'app', 'js');
const APP = fs.existsSync(CWD_APP)
  ? CWD_APP
  : path.join(__dirname, '..', '..', '03-源码', '交付版-WebView', 'app', 'js');
const FILES = ['seed-settlement.js', 'util.js', 'crypto.js', 'backup.js', 'seed.js', 'db.js', 'store.js', 'domain.js', 'memo.js'];

const mem = {};
const sandbox = {
  console, window: {}, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  localStorage: {
    getItem: k => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: k => { delete mem[k]; }
  },
  navigator: { vibrate() {} },
  document: { readyState: 'complete', addEventListener() {} },
  setTimeout, clearTimeout, setInterval, clearInterval, Date, Math, JSON,
  parseInt, parseFloat, String, Number, Object, Array, RegExp, Promise,
  TextEncoder, Uint8Array, Uint32Array
};
sandbox.window.localStorage = sandbox.localStorage;
sandbox.window.sessionStorage = sandbox.sessionStorage;
vm.createContext(sandbox);
for (const f of FILES.slice(0, 5)) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), sandbox, { filename: f });
sandbox.window.GZ.seed.anchor = '2025-05-18';
sandbox.window.GZ.nowISO = function () { return '2025-05-18'; };
for (const f of FILES.slice(5)) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), sandbox, { filename: f });

const GZ = sandbox.window.GZ;
const D = GZ.domain;
let pass = 0;
function ok(cond, label) { assert.ok(cond, label); pass++; console.log('  OK   ' + label); }
function eq(a, b, label) { assert.strictEqual(a, b, label); pass++; console.log('  OK   ' + label); }

console.log('现场记事与账目关联');
const db = GZ.store.get();
ok(Array.isArray(db.memos), '新装账本含 memos 集合');
const seedMemos = db.memos.length;
eq(seedMemos, 2, '新装账本含 2 条示例记事（P1-17）');

const baseOut = D.monthSummary('2025-05').expense;
const baseCount = db.txns.length;

const m1 = GZ.memo.insert({ text: '3#楼西侧缺 12 个扣件，通知材料员下午补', project_id: 'pj1', remind_ms: Date.now() + 3600000 });
eq(GZ.memo.get(m1.id).text, '3#楼西侧缺 12 个扣件，通知材料员下午补', '记事写入成功');
eq(GZ.memo.openCount(), seedMemos + 1, '打开状态计数在示例记事基础上 +1');
eq(D.monthSummary('2025-05').expense, baseOut, '记事本身不改变账本月支出');
eq(db.txns.length, baseCount, '记事本身不新增流水');

const t = GZ.store.insertTxn({
  type: 'EXPENSE', amount_cents: 24000, occurred_on: '2025-05-18',
  category_id: 'co2', project_id: 'pj1', account_id: 'a1',
  note: m1.text, counted_in_balance: 1, settle_state: 'SETTLED',
  settled_on: '2025-05-18', review_state: 'NORMAL', due_on: null, source: 'MEMO'
});
GZ.memo.update(m1.id, { txn_id: t.id });
eq(GZ.memo.get(m1.id).txn_id, t.id, '记事关联流水 txn_id');
eq(GZ.memo.txns(GZ.memo.get(m1.id)).amount_cents, 24000, '关联账目金额取自流水');
eq(D.monthSummary('2025-05').expense, baseOut + 24000, '关联流水计入月支出一次');
eq(db.txns.length, baseCount + 1, '关联账目只生成一条流水');

GZ.memo.setDone(m1.id, true);
eq(GZ.memo.get(m1.id).status, 'DONE', '记事可标记完成');
eq(GZ.memo.openCount(), seedMemos, '完成后回到示例记事数量');
GZ.memo.setDone(m1.id, false);
eq(GZ.memo.openCount(), seedMemos + 1, '可重新打开');

const built = GZ.backup.build(db, '1.24.0');
eq(built.manifest.row_counts.memos, seedMemos + 1, '备份清单含记事条数');
const payload = JSON.parse(built.payload);
eq(payload.memos.length, seedMemos + 1, '备份 payload 含记事');
eq(GZ.backup.validate({ manifest: built.manifest, payload: built.payload }).memos.length, seedMemos + 1, '合法备份通过校验');
ok(Array.isArray(GZ.backup.normalize({}).memos), '旧备份导入补齐 memos 空数组');

const oldSnap = { txns: db.txns, projects: db.projects, accounts: db.accounts, parties: db.parties, categories: db.categories };
GZ.store.applySnapshot(oldSnap);
eq(GZ.store.get().memos.length, 0, '恢复无 memos 的旧快照时清空记事，避免悬空引用');

/* 回收站彻底删除流水：断开记事引用（重新造一条） */
const m2 = GZ.memo.insert({ text: '临时事项 B' });
const t2 = GZ.store.insertTxn({ type: 'EXPENSE', amount_cents: 100, occurred_on: '2025-05-18', category_id: 'co2', account_id: 'a1' });
GZ.memo.update(m2.id, { txn_id: t2.id });
GZ.store.softDeleteTxn(t2.id);
const trash = db.trash.filter(x => x.entity === 'txn' && x.entity_id === t2.id)[0];
ok(!!trash, '流水进入回收站');
GZ.store.purgeTrash(trash.id);
eq(GZ.memo.get(m2.id).txn_id, null, '彻底删除流水后断开记事引用');

console.log('\n全部通过：' + pass + ' 项');
