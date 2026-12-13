/* 通过 WebView DevTools 协议在真机页面里执行 JS 并取回结果（仅调试包可用）
   用法：node cdp-eval.js "<expression>"   （表达式需返回可序列化值） */
'use strict';
const http = require('http');

function list() {
  return new Promise((res, rej) => {
    http.get('http://127.0.0.1:9222/json/list', r => {
      let s = '';
      r.on('data', c => (s += c));
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const expr = process.argv[2];
  const pages = await list();
  const page = pages.find(p => /index\.html|file:\/\//.test(p.url)) || pages[0];
  if (!page) throw new Error('没有可用的 WebView 页面');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const result = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP 超时')), 120000);
    ws.onopen = () => ws.send(JSON.stringify({
      id: 1, method: 'Runtime.evaluate',
      params: { expression: expr, awaitPromise: true, returnByValue: true }
    }));
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== 1) return;
      clearTimeout(timer);
      ws.close();
      if (msg.result && msg.result.exceptionDetails) {
        reject(new Error('页面异常: ' + JSON.stringify(msg.result.exceptionDetails.text || msg.result.exceptionDetails)));
      } else {
        resolve(msg.result && msg.result.result ? msg.result.result.value : msg.result);
      }
    };
    ws.onerror = e => { clearTimeout(timer); reject(new Error('WS 错误')); };
  });
  console.log(JSON.stringify(result, null, 2));
})().catch(e => { console.error(e.message); process.exit(1); });
