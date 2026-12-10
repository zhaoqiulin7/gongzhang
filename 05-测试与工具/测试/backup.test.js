#!/usr/bin/env node
'use strict';
/* 工账 · 备份加密与导入校验单测
   覆盖：AES-256-GCM 往返 / 错误口令 / 旧版 XOR 兼容 / manifest 校验和 / 版本 / 结构 / 外键 / 金额 / 行数 / 快照校验。 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert');
const nodeCrypto = require('crypto');

const CWD_APP = path.join(process.cwd(), 'app', 'js');
const APP = fs.existsSync(CWD_APP)
  ? CWD_APP
  : path.join(__dirname, '..', '..', '03-源码', '交付版-WebView', 'app', 'js');
const mem = {};
const sandbox = {
  console, btoa, atob, TextEncoder, TextDecoder, unescape, escape,
  crypto: nodeCrypto.webcrypto,
  localStorage: {
    getItem: k => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: k => { delete mem[k]; }
  },
  navigator: { vibrate() {} },
  document: { readyState: 'complete', addEventListener() {} },
  setTimeout, clearTimeout, Date, Math, JSON, parseInt, parseFloat, String, Number, Object, Array, RegExp,
  Uint8Array, Uint32Array, Buffer
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

for (const f of ['seed-settlement.js', 'util.js', 'crypto.js', 'backup.js', 'seed.js', 'db.js', 'store.js', 'domain.js']) {
  vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), sandbox, { filename: f });
}

const GZ = sandbox.window.GZ;
let pass = 0;
function ok(cond, label) { assert.ok(cond, label); pass++; console.log('  OK   ' + label); }
function throws(fn, re, label) {
  let msg = '';
  try { fn(); } catch (e) { msg = e.message || String(e); }
  assert.ok(re.test(msg), label + ' → ' + msg);
  pass++; console.log('  OK   ' + label);
}
async function main() {
  console.log('备份加密与导入校验');
  const db = GZ.store.get();
  const built = GZ.backup.build(db, '1.13.6');
  ok(built.manifest.version === 4, 'manifest 版本为 4');
  ok(built.manifest.format === 'gongzhang.backup', '含格式标识');
  ok(built.manifest.checksum === GZ.hashStr(built.payload), '清单校验和与 payload 一致');
  ok(built.manifest.row_counts.txns === db.txns.filter(t => !t.deleted_at).length, '行数与账本一致');
  ok(built.manifest.bytes > 0, '记录字节数');
  ok(built.manifest.attachment_count === 0, '无附件时计数为 0');

  /* 加密往返 */
  const plain = built.payload;
  const token = await GZ.seal(plain, 'abc123456');
  ok(token.indexOf('gzjx2:') === 0, '密文带 gzjx2 前缀');
  const back = await GZ.open(token, 'abc123456');
  ok(back === plain, 'AES-256-GCM 解密还原一致');
  let err = '';
  try { await GZ.open(token, 'wrong-password'); } catch (e) { err = e.message; }
  ok(/密码不正确/.test(err), '错误口令被拒绝');

  /* 旧版 XOR 兼容 */
  function xorEnc(text, pwd) {
    let out = '', key = pwd + '#gongzhang';
    for (let i = 0; i < text.length; i++) out += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    return Buffer.from(unescape(encodeURIComponent(out)), 'binary').toString('base64');
  }
  ok(GZ.legacyOpen(xorEnc(plain, 'x'), 'x') === plain, '旧版 XOR 密文仍可解密');

  /* 导入校验 */
  const good = { manifest: built.manifest, payload: built.payload };
  ok(GZ.backup.validate(good).txns.length === db.txns.length, '合法备份通过五级校验');

  const bad = JSON.parse(JSON.stringify(good));
  bad.payload = bad.payload.replace('"txns"', '"txnz"');
  throws(() => GZ.backup.validate(bad), /校验失败/, '篡改 payload 被校验和拦截');

  throws(() => GZ.backup.validate({ manifest: { version: 99, format: 'gongzhang.backup' }, payload: built.payload }),
    /更新版本/, '高版本备份被拒绝');

  const miss = JSON.parse(built.payload);
  delete miss.categories;
  throws(() => GZ.backup.validate({ manifest: {}, payload: JSON.stringify(miss) }), /缺少 categories/, '缺少集合被拒绝');

  const dangling = JSON.parse(built.payload);
  dangling.txns[0].account_id = 'not-exist';
  throws(() => GZ.backup.validate({ manifest: {}, payload: JSON.stringify(dangling) }), /引用/, '悬空外键被拒绝');

  const badAmt = JSON.parse(built.payload);
  badAmt.txns[1].amount_cents = -1;
  throws(() => GZ.backup.validate({ manifest: {}, payload: JSON.stringify(badAmt) }), /金额或日期/, '非法金额被拒绝');

  const mismatch = { manifest: Object.assign({}, built.manifest, { row_counts: { txns: 99 } }), payload: built.payload };
  throws(() => GZ.backup.validate(mismatch), /条数/, '行数不一致被拒绝');

  /* 旧版 v1 清单（无 row_counts / bytes）仍可导入 */
  const v1 = { manifest: { format: 'gongzhang.backup', container: 'gzj', version: 1, checksum: GZ.hashStr(built.payload) }, payload: built.payload };
  ok(GZ.backup.validate(v1).txns.length > 0, '旧版 v1 清单兼容导入');

  throws(() => GZ.backup.validate({ manifest: { format: 'other.app', version: 2 }, payload: built.payload }),
    /不是工账/, '非工账格式被拒绝');

  /* 附件随备份走：_attachments 计入校验和，导入时摘出并重新落盘 */
  const ref = 'file:attachments/2025/05/abc.jpg';
  const withAtt = GZ.backup.build(db, '1.13.6', (() => { const m = {}; m[ref] = 'QUJD'; return m; })());
  ok(withAtt.manifest.version === 4 && withAtt.manifest.attachment_count === 1, 'v4 清单记录附件数');
  ok(JSON.parse(withAtt.payload)._attachments[ref] === 'QUJD', '附件内容进入 payload');
  ok(GZ.backup.validate(withAtt).txns.length === db.txns.length, '含附件的备份通过校验');
  const attData = JSON.parse(withAtt.payload);
  const attMap = GZ.backup.takeAttachments(attData);
  ok(!('_attachments' in attData) && attMap[ref] === 'QUJD', '导入前摘出附件并清理保留键');
  attData.txns[0].attachment = ref;
  const remap = GZ.backup.remapAttachments(attData, attMap, () => 'file:attachments/2025/06/new.jpg');
  ok(remap.restored === 1 && attData.txns[0].attachment === 'file:attachments/2025/06/new.jpg', '附件重新落盘并改写引用');
  const remapFail = GZ.backup.remapAttachments(attData, attMap, () => '');
  ok(remapFail.failed === 1, '落盘失败时计数上报');
  const twoRefs = {}; twoRefs[ref] = 'QUJD'; twoRefs['file:attachments/2025/05/def.jpg'] = 'REVG';
  const multi = GZ.backup.build(db, '1.17.1', twoRefs);
  ok(multi.manifest.attachment_count === 2, '多附件计数');
  const md = JSON.parse(multi.payload);
  md.txns[0].attachments = [{ ref: ref, thumb: '' }, { ref: 'file:attachments/2025/05/def.jpg', thumb: '' }];
  const mremap = GZ.backup.remapAttachments(md, GZ.backup.takeAttachments(md), (b64) => 'file:attachments/2025/06/' + b64 + '.jpg');
  ok(mremap.restored === 2 && md.txns[0].attachments[1].ref.indexOf('REVG') > 0, '多附件逐个重映射');
  ok(md.txns[0].attachment === md.txns[0].attachments[0].ref, '首张同步到兼容字段');

  /* GZ-RB-028：预算集合必须进备份清单与导入归一化，否则换机会丢预算 */
  ok(built.manifest.row_counts.budgets === db.budgets.length, '备份清单含预算行数');
  ok(built.manifest.row_counts.budgets === 30, '新装库 30 条预算进入清单');
  ok(built.manifest.row_counts.processes === db.processes.length, '备份清单含工序类别数');
  ok(built.manifest.row_counts.cost_templates === db.costTemplates.length, '备份清单含标准成本项数');
  const parsedBk = JSON.parse(built.payload);
  ok(Array.isArray(parsedBk.budgets) && parsedBk.budgets.length === db.budgets.length, '预算明细进入备份 payload');
  const emptyNorm = GZ.backup.normalize({});
  ok(Array.isArray(emptyNorm.budgets), '导入归一化补齐 budgets 空数组');
  ok(Array.isArray(emptyNorm.trades), '导入归一化补齐 trades（历史遗漏已补）');
  const okRefs = GZ.backup.normalize(JSON.parse(JSON.stringify(parsedBk)));
  ok(okRefs.budgets.length === db.budgets.length, '含预算的备份导入后条数不变');

  /* 快照校验和 */
  const snap = GZ.store.createSnapshot('手动', '单测');
  ok(!!snap.checksum && snap.checksum === GZ.hashStr(snap.payload), '快照写入校验和');
  GZ.store.snap(snap.id).payload = snap.payload.replace('"txns"', '"txnz"');
  ok(GZ.store.restoreSnapshot(snap.id) === false, '快照被篡改后拒绝恢复');
  ok(GZ.store.snap(snap.id).checksum_ok === false, '快照标记校验失败');

  console.log('\n全部通过：' + pass + ' 项');
}
main().catch(e => { console.error('\n失败：' + (e && e.message ? e.message : e)); process.exit(1); });
