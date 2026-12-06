/* 30 屏 400×890 截图（JPEG），输出到 dist/screens */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe']
  .find(p => fs.existsSync(p));
const PORT = 9334;
const BASE = 'file:///D:/deepseek工作区域/工账APP/app/index.html#/';
const W = +(process.env.W || 400), H = +(process.env.H || 890);
const outDir = path.resolve(__dirname, '..', 'dist', process.env.OUT || 'screens-new');
fs.mkdirSync(outDir, { recursive: true });
const shots = [
  ['01-home', 'home'], ['02-transactions', 'ledger'], ['03-projects', 'projects'],
  ['04-project-detail', 'project/pj1'], ['05-project-form', 'project-form/new'],
  ['06-reconciliation', 'recon'], ['07-transaction-detail', 'txn/t16'], ['08-profile', 'profile'],
  ['09-entry', 'entry?type=expense'], ['10-settlement', 'settlement/st1'],
  ['11-pricebook', 'pricebook/pb1'], ['12-pricebook-item', 'pricebook-item/pi1'],
  ['13-parties', 'parties'], ['14-party-form', 'party-form/p6'], ['15-accounts', 'accounts'],
  ['16-account-form', 'account-form/a1'], ['17-categories', 'categories?state=out'],
  ['18-trades', 'trades'], ['19-pickers', 'pickers/project'], ['20-project-nodes', 'project-nodes/pj1'],
  ['21-cloud', 'cloud'], ['22-cloud-restore', 'cloud-restore'], ['23-export', 'export'],
  ['24-snapshots', 'snapshots'], ['25-trash', 'trash'], ['26-diagnostics', 'diagnostics'],
  ['27-settings-display', 'settings/display'], ['28-login', 'login'], ['29-unlock', 'unlock'], ['30-about', 'about'], ['31-search', 'search?q=保利']
];

const sleep = ms => new Promise(r => setTimeout(r, ms));
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const profile = path.join(require('os').tmpdir(), 'gz-shot-profile');
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--window-size=' + W + ',' + H + '', 'about:blank'], { stdio: 'ignore' });
  let tabs;
  for (let i = 0; i < 40; i++) { await sleep(250); try { tabs = await getJSON('/json'); break; } catch (e) {} }
  if (!tabs) { console.error('chrome not ready'); chrome.kill(); process.exit(1); }
  const tab = tabs.find(t => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  const send = (method, params) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: BASE + 'home' });
  await sleep(1200);
  const list = process.env.ONLY ? shots.filter(s => s[0] === process.env.ONLY) : shots;
  for (const [name, route] of list) {
    await send('Runtime.evaluate', { expression: `location.hash = '#/${route}'` });
    await sleep(450);
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true, captureBeyondViewport: false });
    if (!r || !r.data) { console.error('fail', name); continue; }
    fs.writeFileSync(path.join(outDir, name + '.jpg'), Buffer.from(r.data, 'base64'));
    console.log('shot', name);
  }
  ws.close(); chrome.kill(); process.exit(0);
})();
