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
  'project-margin', 'project-budget', 'processes', 'process-items',
  'memo', 'memo-form', 'reminder-help', 'settlement-io', 'settlements'
];
const CORE_SCRIPTS = ['util.js', 'seed-settlement.js', 'seed.js', 'db.js', 'store.js', 'domain.js', 'xlsx.js', 'settlement-io.js', 'icons.js', 'ui.js', 'router.js'];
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

/* ── 版本号一致性（A-01）：Manifest 为 Android 侧单一来源，GZ.VERSION 为前端单一来源 ── */
const MANIFEST = path.join(ROOT, '03-源码', '交付版-WebView', 'android-shell', 'AndroidManifest.xml');
const BUILD_PS1 = path.join(ROOT, '05-测试与工具', '构建脚本', 'build-apk.ps1');
const utilSrc = fs.readFileSync(path.join(APP, 'js', 'util.js'), 'utf8');
const gzVer = (utilSrc.match(/GZ\.VERSION\s*=\s*'([^']+)'/) || [])[1];
if (fs.existsSync(MANIFEST)) {
  const mf = fs.readFileSync(MANIFEST, 'utf8');
  const mfName = (mf.match(/android:versionName="([^"]+)"/) || [])[1];
  const mfCode = (mf.match(/android:versionCode="(\d+)"/) || [])[1];
  check(!!mfName && !!mfCode, 'Manifest 含 versionName/versionCode');
  check(!!gzVer, 'util.js 定义 GZ.VERSION');
  check(!!mfName && mfName === gzVer, '版本号一致: Manifest ' + mfName + ' = GZ.VERSION ' + gzVer);
  check(!!mfCode && /^\d+$/.test(mfCode), 'versionCode 为纯数字: ' + mfCode);
  if (gzVer) {
    const parts = gzVer.split('.').map(Number);
    const expectedCode = parts[0] * 1000000 + parts[1] * 10000 + (parts[2] || 0) * 100;
    check(Number(mfCode) === expectedCode, 'versionCode 与 versionName 匹配: ' + mfCode + '（应 ' + expectedCode + '）');
  }
  if (fs.existsSync(BUILD_PS1)) {
    const bd = fs.readFileSync(BUILD_PS1, 'utf8');
    const cmdLines = bd.split(/\r?\n/).filter(l => /aapt2/.test(l) && !/^\s*#/.test(l));
    check(!cmdLines.some(l => /--version-(name|code)\s/.test(l)), '构建脚本不覆盖版本号（单一来源）');
  }
  /* 页面里不得再写死版本号：v1.x.y 或 '1.x.y' 必须等于 GZ.VERSION */
  const stale = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return walk(p);
    if (!e.name.endsWith('.js')) return;
    const text = fs.readFileSync(p, 'utf8');
    for (const re of [/v(1\.\d+\.\d+)/g, /'(1\.\d+\.\d+)'/g, /"(1\.\d+\.\d+)"/g]) {
      for (const m of text.matchAll(re)) if (m[1] !== gzVer) stale.push(path.relative(APP, p) + ':' + m[1]);
    }
  });
  walk(path.join(APP, 'js'));
  check(stale.length === 0, '无写死版本号' + (stale.length ? '：' + stale.slice(0, 5).join(', ') : ''));
}

/* Q1 口径：毛利只允许「预算毛利 / 执行毛利 / 现金口径毛利」三种固定写法 */
const FORBIDDEN_MARGIN_TERMS = ['毛利润', '预估毛利', '预计毛利率', '结项毛利'];
const marginHits = [];
for (const f of fs.readdirSync(SCREENS_DIR).filter(x => x.endsWith('.js'))) {
  const text = fs.readFileSync(path.join(SCREENS_DIR, f), 'utf8');
  for (const w of FORBIDDEN_MARGIN_TERMS) if (text.indexOf(w) >= 0) marginHits.push(f + ':' + w);
}
check(marginHits.length === 0, '毛利口径命名统一' + (marginHits.length ? '：' + marginHits.join(', ') : ''));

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
