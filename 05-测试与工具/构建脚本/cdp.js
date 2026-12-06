/* 通过 CDP 读取页面几何/样式（调试用）
   用法：node tools/cdp.js <url> [selector...]
   输出每个选择器的 rect 与关键样式。 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe']
  .find(p => fs.existsSync(p));
const PORT = 9333;
const url = process.argv[2] || 'http://127.0.0.1:4173/';
const sels = process.argv.slice(3);

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const profile = path.join(require('os').tmpdir(), 'gz-cdp-profile');
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--window-size=400,890', 'about:blank'], { stdio: 'ignore' });
  let tabs;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try { tabs = await getJSON('/json'); break; } catch (e) {}
  }
  if (!tabs) { console.error('chrome not ready'); chrome.kill(); process.exit(1); }
  let tab = tabs.find(t => t.type === 'page');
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
  await send('Emulation.setDeviceMetricsOverride', { width: +(process.env.W||400), height: +(process.env.H||890), deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url });
  await sleep(1500);
  if (process.env.EVAL) {
    const r = await send('Runtime.evaluate', { expression: process.env.EVAL, returnByValue: true, awaitPromise: true });
    console.log(JSON.stringify(r && r.result ? r.result.value : r, null, 2));
    ws.close(); chrome.kill(); process.exit(0);
  }
  const expr = `(() => {
    const sels = ${JSON.stringify(sels)};
    function pick(el){
      if(!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {rect:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],
        font: cs.fontSize+'/'+cs.lineHeight+' '+cs.fontWeight, pad: cs.padding, margin: cs.margin, cls: el.className,
        text: (el.textContent||'').trim().slice(0,40)};
    }
    if(!sels.length){
      return {title: document.title, html: document.documentElement.getAttribute('data-state'), bodyH: document.body.scrollHeight,
        items: ['.top','.card--todo','.card--todo .card-hd','.todo','.balance','.card-link','.tabbar','.footer'].map(s=>({s, ...pick(document.querySelector(s))}))};
    }
    return sels.map(s=>{ const [sel,idx] = s.split('@@'); const els=document.querySelectorAll(sel); const el=els[idx?+idx:0]; return {s, ...pick(el)}; });
  })()`;
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 2));
  ws.close(); chrome.kill();
  process.exit(0);
})();

