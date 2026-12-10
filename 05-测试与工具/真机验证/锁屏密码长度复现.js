/* 复现：锁屏密码长度缺陷（诊断用，不改产品代码）
   用法：node 锁屏密码长度复现.js */
const http = require('http');
const { execFileSync } = require('child_process');
const path = require('path');
const os = require('os');

const PORT = 9222;
const ADB = process.env.ADB_PATH || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe');
function adb(args) { return execFileSync(ADB, args, { encoding: 'utf8', timeout: 60000 }).trim(); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
function httpJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
let ws, msgId = 0; const pending = new Map();
function send(method, params) {
  return new Promise((res, rej) => {
    const id = ++msgId; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP 超时')); } }, 20000);
  });
}
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: `(function(){${expr}})()`, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.exceptionDetails.text));
  return r.result.value;
}

(async () => {
  const list = await httpJSON('/json');
  const page = list.find(t => t.type === 'page' && /index\.html/.test(t.url));
  if (!page) throw new Error('无可调试页面');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', e => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : e.data.toString());
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
  });
  await send('Runtime.enable');

  console.log('=== A. 设置 6 位密码并确认已写入 ===');
  await ev("GZ.store.setAppPin('135790').then(function(){return 1})");
  const st = JSON.parse(await ev("var a=GZ.store.lockAuth();return JSON.stringify({enabled:a.appEnabled,hashLen:(a.appHash||'').length,saltLen:(a.appSalt||'').length,hasLen:('appLen' in a)})"));
  console.log('lockAuth:', JSON.stringify(st));

  console.log('\n=== B. 模拟冷启动：重启 App 进程后读取 ===');
  adb(['shell', 'am', 'force-stop', 'com.gongzhang.app']);
  await sleep(1500);
  adb(['shell', 'monkey', '-p', 'com.gongzhang.app', '-c', 'android.intent.category.LAUNCHER', '1']);
  await sleep(5000);
  const pid2 = adb(['shell', 'pidof', 'com.gongzhang.app']);
  console.log('新 PID:', pid2);
  adb(['forward', '--remove-all']);
  adb(['forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + pid2]);
  await sleep(1500);
  /* 重新连接 CDP */
  const list2 = await httpJSON('/json');
  const page2 = list2.find(t => t.type === 'page' && /index\.html/.test(t.url));
  ws.close();
  ws = new WebSocket(page2.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', e => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : e.data.toString());
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
  });
  await send('Runtime.enable');

  const after = JSON.parse(await ev("var a=GZ.store.lockAuth();return JSON.stringify({enabled:a.appEnabled,hasHash:!!a.appHash,mode:a.mode})"));
  console.log('冷启动后 lockAuth:', JSON.stringify(after));
  const v6 = await ev("return GZ.store.verifyAppPin('135790').then(function(x){return x})");
  console.log('冷启动后 verifyAppPin("135790") =', v6, '→ 存储与校验环节', v6 ? '正常' : '异常');

  console.log('\n=== C. 走真实按键路径，输入 6 位密码 ===');
  await ev("GZ.store.get().settings.lock=true;GZ.store.save();GZ.go('unlock?state=password');GZ.render();return 1");
  await sleep(900);
  const dots = await ev("return document.querySelectorAll('#pin-dots i').length");
  console.log('密码点位数:', dots);
  /* 逐位点击，模拟用户输入 135790 */
  const seq = ['1', '3', '5', '7', '9', '0'];
  for (const d of seq) {
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"" + d + "\"]');if(b)b.click();return 1");
    await sleep(320);
    const s = JSON.parse(await ev(
      "var err=document.getElementById('pin-err');var dts=document.querySelectorAll('#pin-dots i.on').length;" +
      "return JSON.stringify({filled:dts,err:err?(err.textContent||''):'',errOn:err?err.classList.contains('on'):false,hash:location.hash})"));
    console.log(`  输入 "${d}" → 已填=${s.filled} 错误提示="${s.err}" (on=${s.errOn}) hash=${s.hash}`);
    if (s.errOn && /错误/.test(s.err)) {
      console.log('  ⚠ 在第 ' + seq.indexOf(d) + ' 位就触发了错误提示，输入被中断');
      break;
    }
  }

  console.log('\n=== D. 对照：4 位密码 ===');
  await ev("GZ.store.setAppPin('1234').then(function(){return 1})");
  await ev("GZ.go('unlock?state=password');GZ.render();return 1");
  await sleep(700);
  for (const d of ['1', '2', '3', '4']) {
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"" + d + "\"]');if(b)b.click();return 1");
    await sleep(300);
  }
  await sleep(900);
  const r4 = JSON.parse(await ev("return JSON.stringify({unlocked:sessionStorage.getItem('gz.unlocked')==='1',hash:location.hash})"));
  console.log('4 位密码输入后:', JSON.stringify(r4), r4.unlocked ? '→ 解锁成功' : '→ 未解锁');

  console.log('\n=== E. 结论 ===');
  console.log('输入上限(代码常量):', await ev("return 8"));
  ws.close();
})().catch(e => { console.error('失败: ' + e.message); process.exit(1); });
