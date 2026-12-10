/* 商店截图生成器：360×640 CSS @3x → 1080×1920 PNG
   用法：node 05-测试与工具/构建脚本/shoot-store.js [输出目录]
   依赖：本机 Chrome；无需 npm 包（Node 22+ 自带 WebSocket）。 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = path.join(ROOT, '03-源码', '交付版-WebView', 'app');
const OUT = process.argv[2] || path.join(ROOT, '06-发布产物', '商店截图-1.23.0');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => fs.existsSync(p));
const PORT = 4180, CDP = 9444;

if (!CHROME) { console.error('找不到 Chrome'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript;charset=utf-8', '.css': 'text/css;charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(APP, p);
  if (!f.startsWith(APP)) { res.writeHead(403); res.end('403'); return; }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    res.end(d);
  });
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: CDP, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
});

/* 每屏取景滚动量：把悬浮「记一笔」按钮避开标题与金额主视觉（不改 UI，只调取景） */
const SHOTS = [
  ['01-home', 'home', 'light', 110],
  ['02-ledger-year', 'ledger', 'light', 130],
  ['03-entry', 'entry?type=expense', 'light', 0],
  ['04-project', 'project/pj1', 'light', 90],
  ['05-project-margin', 'project-margin/pj1', 'light', 90],
  ['06-recon', 'recon', 'light', 100],
  ['07-settlement', 'settlement/st1', 'light', 0],
  ['08-profile', 'profile', 'light', 80],
  ['09-home-dark', 'home', 'dark', 110],
  ['10-ledger-dark', 'ledger', 'dark', 130],
  ['11-margin-dark', 'project-margin/pj1', 'dark', 90],
  ['12-recon-dark', 'recon', 'dark', 100],
  ['13-home-wall', 'home', 'wall', 110],
  ['14-ledger-wall', 'ledger', 'wall', 130]
];

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const profile = path.join(require('os').tmpdir(), 'gz-store-shot-profile');
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--remote-debugging-port=' + CDP, '--user-data-dir=' + profile, '--window-size=360,640', 'about:blank'], { stdio: 'ignore' });

  let tabs;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try { tabs = await getJSON('/json'); break; } catch (e) {}
  }
  if (!tabs) throw new Error('Chrome CDP 未就绪');
  const tab = tabs.find(t => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  await new Promise(r => ws.addEventListener('open', r));
  const send = (method, params) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expr => {
    const m = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return m.result && m.result.result ? m.result.result.value : null;
  };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 3, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html#/home` });
  await sleep(2600);   /* 首次加载会写入示例账本 */

  const applyTheme = t => ev(`(function(t){var h=document.documentElement;
    if(t==='dark')h.setAttribute('data-theme','dark');else h.removeAttribute('data-theme');
    if(t==='wall')h.setAttribute('data-wall','1');else h.removeAttribute('data-wall');return 1})(\`${t}\`)`);

  for (const [name, route, theme, offset] of SHOTS) {
    await ev(`location.hash='#/${route}'`);
    await sleep(1100);
    await applyTheme(theme);
    await ev(`window.scrollTo(0, ${offset || 0})`);
    await sleep(350);
    const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
    const b64 = shot.result && shot.result.data;
    if (!b64) { console.error('截图失败: ' + name); continue; }
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(b64, 'base64'));
    console.log('  OK   ' + name + '.png  (' + route + ' / ' + theme + ')');
  }

  ws.close();
  chrome.kill();
  server.close();
  console.log('\n输出目录：' + path.relative(ROOT, OUT));
})().catch(e => { console.error('ERR ' + e.message); try { server.close(); } catch (_) {} process.exit(1); });
