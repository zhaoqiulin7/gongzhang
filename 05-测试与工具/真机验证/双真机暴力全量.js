#!/usr/bin/env node
'use strict';
/* 双真机暴力全量测试（GZ-RB-040）
   用法：
     node 双真机暴力全量.js --serial 970c4e0a --mode usb --port 9222 --rounds 100 --out 05-测试与工具/真机验证/暴力全量-USB
     node 双真机暴力全量.js --serial adb-xxx --mode wifi --port 9223 --rounds 100 --out 05-测试与工具/真机验证/暴力全量-WLAN
   每轮：冷启动 → 重置种子账本 → 遍历全部已注册页面 → 执行核心读写链路 → 崩溃扫描 → 落一行 JSONL。
   失败轮必须留下截图、DOM、logcat 片段，禁止静默跳过。 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const ADB = path.join(process.env.LOCALAPPDATA, 'Android/Sdk/platform-tools/adb.exe');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const SERIAL = arg('serial');
const MODE = arg('mode', 'usb');
const PORT = parseInt(arg('port', '9222'), 10);
const ROUNDS = parseInt(arg('rounds', '100'), 10);
const START = parseInt(arg('start', '1'), 10);
const OUT = path.resolve(ROOT, arg('out', '05-测试与工具/真机验证/暴力全量-' + MODE));
if (!SERIAL) { console.error('缺少 --serial'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const JSONL = path.join(OUT, 'rounds-' + MODE + '.jsonl');
const SUMMARY = path.join(OUT, 'summary-' + MODE + '.json');

function adb(args, timeout) {
  return execFileSync(ADB, ['-s', SERIAL].concat(args), { encoding: 'utf8', timeout: timeout || 60000 }).trim();
}
function httpJSON(p) {
  return new Promise((res, rej) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: p, timeout: 5000 }, r => {
      let b = '';
      r.on('data', c => b += c);
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    });
    req.on('timeout', () => { req.destroy(new Error('http timeout')); });
    req.on('error', rej);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ── 页面清单：全部 38 个已注册页面（带种子参数） ── */
const SCREENS = [
  ['home', '#/home'], ['ledger', '#/ledger'], ['projects', '#/projects'],
  ['project', '#/project/pj1'], ['project-form', '#/project-form/new'],
  ['project-nodes', '#/project-nodes/pj1'], ['project-margin', '#/project-margin/pj1'],
  ['project-budget', '#/project-budget/pj1'], ['recon', '#/recon'],
  ['entry', '#/entry?type=expense'], ['settlement', '#/settlement/new'],
  ['pricebook', '#/pricebook'], ['pricebook-item', '#/pricebook-item/pi1'],
  ['parties', '#/parties'], ['party-form', '#/party-form/new'],
  ['accounts', '#/accounts'], ['account-form', '#/account-form/new'],
  ['categories', '#/categories'], ['trades', '#/trades'],
  ['processes', '#/processes'], ['process-items', '#/process-items/pr1'],
  ['cloud', '#/cloud'], ['cloud-restore', '#/cloud-restore'], ['export', '#/export'],
  ['snapshots', '#/snapshots'], ['trash', '#/trash'], ['diagnostics', '#/diagnostics'],
  ['settings', '#/settings'], ['about', '#/about'], ['search', '#/search'],
  ['pickers-project', '#/pickers/project'], ['pickers-party', '#/pickers/party'],
  ['login', '#/login'], ['unlock', '#/unlock'], ['forget', '#/forget'],
  ['txn', '#/txn/t1'], ['profile', '#/profile'], ['profile-edit', '#/profile-edit'],
  ['memo', '#/memo'], ['memo-form', '#/memo-form']
];
const REDIRECT_OK = new Set(['login', 'unlock', 'forget', 'settlement', 'cloud-restore']);

let ws = null, seq = 0;
const pending = new Map();
function send(method, params) {
  return new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}
async function ev(expr, userGesture) {
  const r = await send('Runtime.evaluate', {
    expression: expr, awaitPromise: true, returnByValue: true,
    userGesture: !!userGesture
  });
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || 'eval error');
  return r.result.value;
}
function evaluate(expr) { return ev(expr, true); }

function connectWS(onEvent) {
  return new Promise((resolve, reject) => {
    /* 必须用本轮 attach() 刚取到的 URL；不能沿用上一轮的（页面 id 会变） */
    const target = currentWsUrl || onEvent.url;
    if (!target) { reject(new Error('无调试 URL')); return; }
    const w = new WebSocket(target);
    const timer = setTimeout(() => reject(new Error('ws timeout')), 8000);
    w.addEventListener('open', () => { clearTimeout(timer); resolve(w); });
    w.addEventListener('error', () => { clearTimeout(timer); reject(new Error('ws error')); });
    w.addEventListener('message', e => {
      let m; try { m = JSON.parse(e.data); } catch (_) { return; }
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
        return;
      }
      if (onEvent.emit) onEvent.emit(m);
    });
    w.addEventListener('close', () => { onEvent.closed = true; });
  });
}
let currentWsUrl = '';

async function attach() {
  const list = await httpJSON('/json');
  /* GZ-RB-042：PDF 离屏 WebView 也会出现在目标列表里，必须选真正的 index.html 页面 */
  const page = list.find(x => x.type === 'page' && /index\.html/.test(x.url || '')) ||
               list.find(x => x.type === 'page' && !/^JS-/.test(x.title || ''));
  if (!page) throw new Error('未找到页面');
  currentWsUrl = page.webSocketDebuggerUrl;
  return currentWsUrl;
}

async function ensureApp() {
  adb(['shell', 'am', 'force-stop', 'com.gongzhang.app']);
  adb(['shell', 'am', 'start', '-n', 'com.gongzhang.app/.MainActivity']);
  let pid = '';
  for (let i = 0; i < 20; i++) {
    await sleep(400);
    try { pid = adb(['shell', 'pidof', 'com.gongzhang.app']); } catch (e) { pid = ''; }
    if (pid) break;
  }
  if (!pid) throw new Error('进程未启动');
  await sleep(400);
  try { adb(['forward', '--remove', 'tcp:' + PORT]); } catch (e) {}
  adb(['forward', 'tcp:' + PORT, 'localabstract:webview_devtools_remote_' + pid]);
  for (let i = 0; i < 15; i++) {
    try {
      const list = await httpJSON('/json');
      if (list && list.length) return pid;
    } catch (e) {}
    await sleep(400);
  }
  throw new Error('CDP 未就绪');
}

function searchMonth(off) {
  const d = new Date();
  d.setMonth(d.getMonth() + off);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

const errors = [];
async function runRound(round, meta) {
  const t0 = Date.now();
  const rec = {
    round, mode: MODE, serial: SERIAL, device: meta,
    startedAt: new Date().toISOString(), screens: { total: SCREENS.length, ok: 0, failed: [] },
    flows: {}, jsErrors: [], crash: null, pass: false, failReasons: []
  };
  errors.length = 0;
  let pid;
  try { pid = await ensureApp(); } catch (e) { rec.failReasons.push('启动失败: ' + e.message); return rec; }

  const handler = {
    url: currentWsUrl,
    emit(m) {
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push('exception: ' + ((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text || '').slice(0, 300));
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        errors.push('console.error: ' + (m.params.args || []).map(a => a.value || a.description || '').join(' ').slice(0, 300));
      }
    }
  };
  try {
    let connected = false, lastErr = null;
    for (let i = 0; i < 4 && !connected; i++) {
      try {
        await attach();
        await sleep(150);
        ws = await connectWS(handler);
        connected = true;
      } catch (e) {
        lastErr = e;
        try { if (ws) { ws.close(); ws = null; } } catch (_) {}
        await sleep(450);
      }
    }
    if (!connected) throw lastErr || new Error('CDP 连接失败');
    await send('Runtime.enable');
    await send('Page.enable');
    await evaluate("(function(){GZ.store.reset();sessionStorage.removeItem('gz.unlocked');document.querySelectorAll('.gz-toast,.gz-sheet-wrap').forEach(function(e){e.hidden=true;});location.hash='#/home';GZ.render();return 1})()");
    await sleep(250);
  } catch (e) {
    rec.failReasons.push('CDP 连接失败: ' + e.message);
    try { if (ws) { ws.close(); ws = null; } } catch (_) {}
    return rec;
  }

  /* 页面遍历 */
  for (const [name, hash] of SCREENS) {
    try {
      const before = errors.length;
      await evaluate("location.hash=" + JSON.stringify(hash) + ";0");
      await sleep(name === 'home' || name === 'ledger' ? 220 : 160);
      const info = await evaluate(`(function(){
        var app=document.getElementById('app');
        var main=document.querySelector('main,.lock');
        var sb=document.querySelectorAll('.statusbar').length;
        var sbKid=document.querySelector('.statusbar');
        var kidHidden=!sbKid||[...sbKid.children].every(function(x){return getComputedStyle(x).display==='none'});
        return JSON.stringify({hash:location.hash,appKids:app?app.children.length:0,hasMain:!!main,
          sw:document.documentElement.scrollWidth,iw:innerWidth,scrollX:scrollX,sb:sb,kidHidden:kidHidden,
          title:document.title});
      })()`);
      const o = JSON.parse(info);
      const problems = [];
      if (!o.appKids) problems.push('页面空白');
      if (!o.hasMain) problems.push('缺少 main/.lock');
      if (o.sw > o.iw + 1 || o.scrollX > 0) problems.push('横向溢出 sw=' + o.sw + ' iw=' + o.iw);
      if (!o.kidHidden) problems.push('假状态栏可见');
      if (!REDIRECT_OK.has(name) && !/^\d{2,4}年/.test(o.title || '') && !o.title) problems.push('标题为空');
      if (errors.length > before) problems.push('运行时错误');
      if (problems.length) {
        rec.screens.failed.push({ screen: name, hash, problems, hashNow: o.hash });
        await dumpEvidence(round, name, pid);
      } else rec.screens.ok++;
    } catch (e) {
      rec.screens.failed.push({ screen: name, hash, problems: ['异常: ' + e.message] });
      await dumpEvidence(round, name, pid);
    }
  }

  /* 核心链路 */
  async function flow(key, fn) {
    try {
      const r = await fn();
      rec.flows[key] = r;
    } catch (e) { rec.flows[key] = 'FAIL: ' + e.message; rec.failReasons.push('flow ' + key + ': ' + e.message); }
  }

  await flow('entry-save', async () => {
    const before = await evaluate("GZ.store.get().txns.length");
    await evaluate("location.hash='#/entry?type=expense';0");
    await sleep(300);
    await evaluate("document.querySelector('[data-quick=\"50000\"]').click();0");
    await sleep(120);
    await evaluate("document.querySelector('[data-save]').click();0");
    await sleep(500);
    const after = await evaluate("GZ.store.get().txns.length");
    const last = await evaluate("(GZ.store.get().txns[GZ.store.get().txns.length-1]||{}).amount_cents");
    if (after !== before + 1) throw new Error('流水未新增 ' + before + '→' + after);
    return { txns: before + '→' + after, amount: last };
  });

  await flow('ledger-views', async () => {
    await evaluate("location.hash='#/ledger';0"); await sleep(280);
    const months = await evaluate("document.querySelectorAll('.monthrow').length");
    await evaluate("location.hash='#/ledger?month=" + searchMonth(-1) + "';0"); await sleep(280);
    const dayGroups = await evaluate("document.querySelectorAll('.daygrp').length");
    const m = searchMonth(-1);
    await evaluate("location.hash='#/ledger?from=" + m + "-01&to=" + m + "-28';0"); await sleep(280);
    const rangeRows = await evaluate("document.querySelectorAll('.daygrp').length");
    await evaluate("location.hash='#/ledger?year=2025';0"); await sleep(280);
    const y2025 = await evaluate("document.querySelector('.lgrange .lbl').textContent");
    if (months !== 12) throw new Error('全年月行数=' + months);
    return { months, dayGroups, rangeRows, y2025 };
  });

  await flow('margin-charts', async () => {
    await evaluate("location.hash='#/project-margin/pj1';0"); await sleep(350);
    const svg = await evaluate("document.querySelectorAll('#app svg').length");
    const hasChart = await evaluate("document.querySelectorAll('.chart-seg,.chart-bar,.chart-gauge').length");
    if (!svg || !hasChart) throw new Error('图表缺失 svg=' + svg + ' chart=' + hasChart);
    return { svg, chartNodes: hasChart };
  });

  await flow('recon', async () => {
    await evaluate("location.hash='#/recon';0"); await sleep(300);
    const tabs = await evaluate("document.querySelectorAll('.seg .seg-i').length");
    const rows = await evaluate("document.querySelectorAll('.tk,.todo,.recon-row').length");
    if (tabs < 2) throw new Error('对账分段按钮缺失');
    return { tabs, rows };
  });

  await flow('search', async () => {
    await evaluate("location.hash='#/search';0"); await sleep(300);
    const n = await evaluate(`(function(){
      var i=document.getElementById('search-input')||document.querySelector('.searchbar input');
      if(!i) return -1;
      i.value='保利';
      i.dispatchEvent(new Event('input',{bubbles:true}));
      return 1;
    })()`);
    await sleep(350);
    const results = await evaluate("document.querySelectorAll('#app a[href*=\"#/project\"],#app .sr-item,.srch-item').length");
    if (n !== 1) throw new Error('搜索输入不存在');
    return { results };
  });

  await flow('lock-guard', async () => {
    await evaluate(`(function(){
      var db=GZ.store.get();db.settings.lock=true;GZ.store.replace(db);
      sessionStorage.removeItem('gz.unlocked');
      GZ.render();
      return 1;
    })()`);
    await sleep(200);
    const locked = await evaluate('location.hash');
    await evaluate(`(function(){
      sessionStorage.setItem('gz.unlocked','1');
      var db=GZ.store.get();db.settings.lock=false;GZ.store.replace(db);
      location.hash='#/home';GZ.render();
      return 1;
    })()`);
    await sleep(150);
    if (locked.indexOf('unlock') < 0) throw new Error('未跳锁屏 ' + locked);
    return { locked, restored: await evaluate('location.hash') };
  });

  await flow('backup', async () => {
    const r = await evaluate(`(function(){
      var b=GZ.backup.build(GZ.store.get(),GZ.VERSION);
      return JSON.stringify({txns:b.manifest.row_counts.txns,bytes:b.manifest.bytes,check:b.manifest.checksum.length});
    })()`);
    const o = JSON.parse(r);
    if (!o.txns || o.bytes < 1000) throw new Error('备份内容异常 txns=' + o.txns + ' bytes=' + o.bytes);
    return o;
  });

  /* 崩溃扫描（排除 adbd 自匹配） */
  try {
    const crash = adb(['shell', "logcat -d | grep -v ' adbd ' | grep -c 'Process: com.gongzhang.app, PID:'"]).trim();
    const anr = adb(['shell', "logcat -d | grep -v ' adbd ' | grep -c 'ANR in com.gongzhang.app'"]).trim();
    rec.crash = { fatal: parseInt(crash, 10) || 0, anr: parseInt(anr, 10) || 0 };
    if (rec.crash.fatal || rec.crash.anr) rec.failReasons.push('崩溃扫描 fatal=' + rec.crash.fatal + ' anr=' + rec.crash.anr);
  } catch (e) { rec.crash = { error: e.message }; }

  rec.jsErrors = errors.slice(0, 10);
  if (errors.length) rec.failReasons.push('JS 错误 ' + errors.length + ' 条');
  if (rec.screens.failed.length) rec.failReasons.push('页面失败 ' + rec.screens.failed.length + ' 个');
  rec.durationMs = Date.now() - t0;
  rec.pass = rec.failReasons.length === 0 && rec.flows && Object.values(rec.flows).every(v => typeof v !== 'string' || v.indexOf('FAIL') !== 0);

  try { if (ws) { ws.close(); ws = null; } } catch (e) {}
  /* 等 DevTools 会话彻底释放，否则下一轮冷启动会连不上（实测 ws error） */
  await sleep(800);
  return rec;
}

async function dumpEvidence(round, screen, pid) {
  try {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, 'fail-' + MODE + '-r' + round + '-' + screen + '.png'), Buffer.from(shot.data, 'base64'));
  } catch (e) {}
  try {
    const dom = await evaluate("document.documentElement.outerHTML.slice(0,4000)");
    fs.writeFileSync(path.join(OUT, 'fail-' + MODE + '-r' + round + '-' + screen + '.html'), dom || '');
  } catch (e) {}
  try {
    const log = adb(['shell', "logcat -d | grep -v ' adbd ' | grep -E 'FATAL EXCEPTION|ANR in com.gongzhang.app|Process: com.gongzhang.app' | tail -20"]);
    fs.appendFileSync(path.join(OUT, 'fail-logcat-' + MODE + '.log'), '\n--- round ' + round + ' / ' + screen + ' ---\n' + log + '\n');
  } catch (e) {}
}

(async () => {
  const meta = {
    model: adb(['shell', 'getprop ro.product.model']),
    android: adb(['shell', 'getprop ro.build.version.release']),
    sdk: adb(['shell', 'getprop ro.build.version.sdk']),
    abi: adb(['shell', 'getprop ro.product.cpu.abi'])
  };
  let pass = 0, fail = 0, durSum = 0, durMax = 0;
  const failRounds = [];
  let cur = 0;
  console.log('[暴力全量] ' + MODE + ' / ' + SERIAL + ' ' + JSON.stringify(meta) + ' 轮数=' + ROUNDS);
  for (cur = START; cur < START + ROUNDS; cur++) {
    const rec = await runRound(cur, meta);
    fs.appendFileSync(JSONL, JSON.stringify(rec) + '\n');
    durSum += rec.durationMs || 0;
    if (rec.durationMs > durMax) durMax = rec.durationMs;
    if (rec.pass) pass++; else { fail++; failRounds.push(cur); }
    const summary = {
      mode: MODE, serial: SERIAL, device: meta, rounds: ROUNDS, done: cur - START + 1,
      pass, fail, avgMs: Math.round(durSum / (cur - START + 1)), maxMs: durMax,
      failRounds, lastRound: rec, updatedAt: new Date().toISOString()
    };
    fs.writeFileSync(SUMMARY, JSON.stringify(summary, null, 2));
    console.log('[' + MODE + '] 第 ' + cur + ' 轮 ' + (rec.pass ? 'PASS' : 'FAIL ' + rec.failReasons.join('; ')) +
      ' ' + Math.round(rec.durationMs / 1000) + 's 页面 ' + rec.screens.ok + '/' + rec.screens.total +
      ' 已通过 ' + pass + ' 失败 ' + fail);
    if (!rec.pass && rec.screens.failed.length) {
      console.log('   失败页面: ' + rec.screens.failed.map(x => x.screen + '(' + x.problems.join(',') + ')').join(' | ').slice(0, 500));
    }
  }
  console.log('[' + MODE + '] 完成：通过 ' + pass + ' / 失败 ' + fail + '，平均 ' + Math.round(durSum / ROUNDS / 1000) + 's/轮');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('[暴力全量] 致命错误: ' + e.message); process.exit(2); });
