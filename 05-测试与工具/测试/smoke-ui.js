#!/usr/bin/env node
'use strict';
/* UI 冒烟基线：校验屏幕注册、预览页、核心资源与文件指纹。
   不依赖浏览器，可在 CI 直接跑；--update 用于确认变更后重写基线。 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TESTS = __dirname;
const ROOT = path.resolve(TESTS, '..', '..');
const APP = path.join(ROOT, '03-源码', '交付版-WebView', 'app');
const SCREENS_DIR = path.join(APP, 'js', 'screens');
const BASELINE = path.join(TESTS, 'baseline', 'ui-baseline.json');
const UPDATE = process.argv.includes('--update');

const EXPECTED_SCREENS = [
  'home', 'ledger', 'projects', 'project', 'project-form', 'recon', 'txn', 'profile',
  'entry', 'settlement', 'pricebook', 'pricebook-item', 'parties', 'party-form',
  'accounts', 'account-form', 'categories', 'trades', 'pickers', 'project-nodes',
  'cloud', 'cloud-restore', 'export', 'snapshots', 'trash', 'diagnostics',
  'settings', 'login', 'unlock', 'about', 'search',
  'project-margin', 'project-budget', 'processes', 'process-items'
];
const CORE_SCRIPTS = ['util.js', 'seed-settlement.js', 'seed.js', 'db.js', 'store.js', 'domain.js', 'xlsx.js', 'icons.js', 'ui.js', 'router.js'];
const CORE_FILES = ['index.html', 'tokens.css', 'app.css', 'screens.css', 'js/domain.js', 'js/router.js', 'js/store.js', 'js/db.js'];

let failed = 0;
function check(ok, label) {
  console.log((ok ? '  OK   ' : '  FAIL ') + label);
  if (!ok) failed++;
}
function sha256(file) {
  // 归一化换行：Windows core.autocrlf 与 Linux checkout 的 CRLF/LF 差异不应触发告警
  var text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

if (!fs.existsSync(APP)) {
  console.error('找不到应用目录：' + APP);
  process.exit(1);
}

console.log('UI 冒烟基线');

const registered = new Set();
for (const f of fs.readdirSync(SCREENS_DIR).filter(x => x.endsWith('.js'))) {
  const text = fs.readFileSync(path.join(SCREENS_DIR, f), 'utf8');
  for (const m of text.matchAll(/GZ\.screen\(['"]([^'"]+)['"]/g)) registered.add(m[1]);
}
for (const name of EXPECTED_SCREENS) check(registered.has(name), '屏幕已注册: ' + name);
check(registered.size >= EXPECTED_SCREENS.length, '注册屏幕数 ' + registered.size + ' >= ' + EXPECTED_SCREENS.length);

const index = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
for (const s of CORE_SCRIPTS) check(index.includes('js/' + s), 'index.html 引用 ' + s);

const previews = fs.readdirSync(APP).filter(x => /^preview-.*\.html$/.test(x));
check(previews.length >= 30, '预览页 ' + previews.length + ' >= 30');
for (const f of CORE_FILES) check(fs.existsSync(path.join(APP, f)), '核心文件存在: ' + f);

const hashes = {};
for (const f of CORE_FILES) hashes[f] = sha256(path.join(APP, f));
const payload = { version: 1, screens: Array.from(registered).sort(), previews: previews.length, hashes };

if (!fs.existsSync(BASELINE) || UPDATE) {
  fs.mkdirSync(path.dirname(BASELINE), { recursive: true });
  fs.writeFileSync(BASELINE, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log('  INFO 基线已' + (UPDATE ? '更新' : '创建') + '：' + path.relative(ROOT, BASELINE));
} else {
  const old = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  check(old.previews === payload.previews, '预览页数量与基线一致');
  check(JSON.stringify(old.screens) === JSON.stringify(payload.screens), '屏幕清单与基线一致');
  for (const f of CORE_FILES) check(old.hashes[f] === hashes[f], '指纹一致: ' + f);
}

console.log(failed ? '\nUI 冒烟失败：' + failed + ' 项' : '\nUI 冒烟通过：' + registered.size + ' 个屏幕');
process.exit(failed ? 1 : 0);
