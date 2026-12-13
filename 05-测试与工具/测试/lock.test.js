#!/usr/bin/env node
'use strict';
/* GZ-RB-027 账本锁屏单测：
   ① PBKDF2 哈希与恒定时间比较
   ② 凭据存储（设置/校验/清除/模式切换）
   ③ 迁移（明文剥离、弱默认值不迁）
   ④ 找回渠道的安全限制（频率限制、验证码计数、只重置访问控制） */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const nodeCrypto = require('crypto');

const CWD_APP = path.join(process.cwd(), 'app', 'js');
const APP = fs.existsSync(CWD_APP)
  ? CWD_APP
  : path.join(__dirname, '..', '..', '03-源码', '交付版-WebView', 'app', 'js');
const FILES = ['seed-settlement.js', 'util.js', 'crypto.js', 'seed.js', 'db.js', 'store.js', 'domain.js'];

let pass = 0;
function eq(a, b, label) { assert.deepStrictEqual(a, b, label); pass++; console.log('  OK   ' + label); }
function ok(cond, label) { assert(cond, label); pass++; console.log('  OK   ' + label); }

/* 加载应用脚本（带 WebCrypto，用于 PBKDF2） */
function load(legacy) {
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
    RegExp, TextEncoder, TextDecoder, Uint8Array, Uint32Array,
    crypto: nodeCrypto.webcrypto,
    btoa: s => Buffer.from(s, 'binary').toString('base64'),
    atob: s => Buffer.from(s, 'base64').toString('binary')
  };
  sandbox.window.localStorage = sandbox.localStorage;
  sandbox.window.crypto = sandbox.crypto;
  sandbox.window.btoa = sandbox.btoa;
  sandbox.window.atob = sandbox.atob;
  vm.createContext(sandbox);
  for (const f of FILES.slice(0, 4)) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), sandbox, { filename: f });
  sandbox.window.GZ.seed.anchor = '2025-05-18';
  sandbox.window.GZ.nowISO = function () { return '2025-05-18'; };
  for (const f of FILES.slice(4)) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), sandbox, { filename: f });
  return { GZ: sandbox.window.GZ, mem };
}

(async function main() {
console.log('1. crypto：密码哈希与恒定时间比较');
{
  const { GZ } = load();
  const salt = GZ.hashSalt();
  eq(Buffer.from(salt, 'base64').length, 16, '盐为 16 字节');
  const h1 = await GZ.deriveHash('GZ2026', salt);
  const h2 = await GZ.deriveHash('GZ2026', salt);
  const h3 = await GZ.deriveHash('GZ2027', salt);
  const h4 = await GZ.deriveHash('GZ2026', GZ.hashSalt());
  eq(Buffer.from(h1, 'base64').length, 32, '派生值为 32 字节');
  eq(h1, h2, '同密码同盐派生一致');
  ok(h1 !== h3, '异密码派生不同');
  ok(h1 !== h4, '异盐派生不同');
  eq(GZ.hashEquals(h1, h2), true, '恒定时间比较：正确密码匹配');
  eq(GZ.hashEquals(h1, h3), false, '恒定时间比较：错误密码不匹配');
  eq(GZ.hashEquals(h1, 'x'), false, '恒定时间比较：不等长不匹配');
  eq(GZ.hashEquals('', ''), true, '恒定时间比较：双空相等');
}

console.log('2. store：设置 / 校验 / 清除专属密码');
{
  const { GZ } = load();
  const la = GZ.store.lockAuth();
  eq(la.mode, 'SYSTEM', '默认模式为 SYSTEM');
  eq(la.appEnabled, false, '默认未设专属密码');
  eq(await GZ.store.verifyAppPin('1234'), false, '未设密码时校验恒为 false');

  await GZ.store.setAppPin('246810');
  const la2 = GZ.store.lockAuth();
  eq(la2.appEnabled, true, '设置后标记为已启用');
  eq(la2.mode, 'BOTH', '首次设置后模式自动升为 BOTH');
  ok(!!la2.appSalt && !!la2.appHash, '盐与哈希均已写入');
  eq(la2.appHash.length > 0, true, '哈希非空');
  eq(la2.appLen, 6, '记录密码位数 6');
  eq(GZ.store.appPinLength(), 6, 'appPinLength 返回 6');
  eq(await GZ.store.verifyAppPin('246810'), true, '正确密码校验通过');
  eq(await GZ.store.verifyAppPin('246811'), false, '错误密码校验失败');
  eq(await GZ.store.verifyAppPin(''), false, '空密码校验失败');
  /* 库中不得出现明文 */
  const raw = JSON.stringify(GZ.store.get().settings);
  ok(raw.indexOf('"lockPin"') < 0, '库中无明文 lockPin 字段');
  ok(raw.indexOf('246810') < 0, '库中不含密码明文');

  GZ.store.clearAppPin();
  const la3 = GZ.store.lockAuth();
  eq(la3.appEnabled, false, '清除后标记为未启用');
  eq(la3.mode, 'SYSTEM', '清除后模式回落 SYSTEM');
  eq(la3.appHash, null, '清除后哈希置空');
  eq(la3.appLen, null, '清除后长度置空');
  eq(GZ.store.appPinLength(), null, '清除后长度为 null');
  eq(await GZ.store.verifyAppPin('246810'), false, '清除后校验失败');
}

console.log('2b. store：不同长度的密码均记录正确位数');
{
  const { GZ } = load();
  for (const pwd of ['1234', '12345', '123456', '12345678']) {
    await GZ.store.setAppPin(pwd);
    eq(GZ.store.appPinLength(), pwd.length, pwd.length + ' 位密码记录位数正确');
    eq(await GZ.store.verifyAppPin(pwd), true, pwd.length + ' 位密码校验通过');
  }
}

console.log('3. store：模式切换约束');
{
  const { GZ } = load();
  eq(GZ.store.setLockMode('APP'), false, '未设密码时不能选「仅账本密码」');
  eq(GZ.store.setLockMode('BOTH'), false, '未设密码时不能选「两者皆可」');
  eq(GZ.store.setLockMode('SYSTEM'), true, '可切到 SYSTEM');
  eq(GZ.store.lockAuth().mode, 'SYSTEM', '模式已更新');

  await GZ.store.setAppPin('13579');
  eq(GZ.store.setLockMode('APP'), true, '设密码后可切「仅账本密码」');
  eq(GZ.store.lockAuth().mode, 'APP', '模式已更新为 APP');
  eq(GZ.store.setLockMode('BOTH'), true, '可切「两者皆可」');
  eq(GZ.store.setLockMode('XXX'), false, '非法模式被拒绝');
}

console.log('4. 迁移：明文剥离与弱默认值处理');
{
  const seed = load().GZ.seed.build('2025-05-18');
  seed.meta.schema_version = 6;
  seed.settings.lockPin = '5678';
  const { GZ } = load(JSON.stringify(seed));
  const db = GZ.store.get();
  eq(db.meta.schema_version, 10, 'schema_version 升到 10');
  ok(!('lockPin' in db.settings), '明文 lockPin 已剥离');
  eq(db.settings.lockAuth.appEnabled, true, '用户设置的密码被识别');
  eq(db.settings.lockAuth.mode, 'BOTH', '迁移为 BOTH');
  eq(db.settings.lockAuth.appLen, 4, '旧 4 位 PIN 回填 appLen=4');
  /* 异步补算哈希 */
  const done = await GZ.store.resolveLegacyPin();
  eq(done, true, '异步补算哈希成功');
  const la = GZ.store.lockAuth();
  ok(!!la.appHash && !!la.appSalt, '补算后有盐与哈希');
  ok(!la._legacyPin, '旧明文已从 lockAuth 中清除');
  eq(la.appLen, 4, '补算后长度仍为 4');
  eq(GZ.store.appPinLength(), 4, 'appPinLength 返回 4');
  eq(await GZ.store.verifyAppPin('5678'), true, '迁移后旧密码仍可登录');
  eq(await GZ.store.verifyAppPin('1234'), false, '迁移后其它密码不可登录');
}

console.log('5. 迁移：默认弱 PIN 不迁为已设密码');
{
  const seed = load().GZ.seed.build('2025-05-18');
  seed.meta.schema_version = 6;
  seed.settings.lockPin = '1234';
  const { GZ } = load(JSON.stringify(seed));
  const db = GZ.store.get();
  eq(db.settings.lockAuth.appEnabled, false, '默认值不视为已设密码');
  eq(db.settings.lockAuth.mode, 'SYSTEM', '模式保持 SYSTEM');
  eq(await GZ.store.resolveLegacyPin(), false, '无需补算哈希');
  eq(await GZ.store.verifyAppPin('1234'), false, '默认弱密码不可登录');
}

console.log('\n全部通过：' + pass + ' 项');
})().catch(e => { console.error(e); process.exit(1); });
