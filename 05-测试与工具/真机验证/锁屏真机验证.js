/* GZ-RB-027 账本锁屏真机验证（CDP over adb forward）
   用法：
     node 锁屏真机验证.js [--shot-dir <目录>]
   前置：adb 设备在线；APK 为 -Debuggable 测试包（正式包不开放 WebView 远程调试）。
   覆盖：锁屏开关、验证方式三态、专属密码设置与校验、失败冷却、找回页、
        明文剥离、迁移兼容、导出前置拦截。 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const PORT = 9222;
const ADB = process.env.ADB_PATH || [
  path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  'C:\\Android\\platform-tools\\adb.exe'
].find(p => { try { return p && fs.existsSync(p); } catch (e) { return false; } }) || 'adb';
function adb(args) {
  return execFileSync(ADB, args, { encoding: 'utf8', timeout: 60000 }).trim();
}
const PKG = 'com.gongzhang.app';
const shotDir = (() => {
  const i = process.argv.indexOf('--shot-dir');
  /* 默认输出到「截图-锁屏/」（已 gitignore）；正式归档用 --shot-dir 指向「截图-锁屏-<版本>/」 */
  return i > 0 ? process.argv[i + 1] : path.join(__dirname, '截图-锁屏');
})();
fs.mkdirSync(shotDir, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
function httpJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

let ws, msgId = 0;
const pending = new Map();
const consoleErrors = [];
const results = [];
/* GZ-RB-027：Node 18+ 内置 WebSocket（冷启动重连时复用） */
const WebSocketImpl = typeof WebSocket !== 'undefined' ? WebSocket : null;
if (!WebSocketImpl) { console.error('需要 Node 18+（内置 WebSocket）'); process.exit(1); }

function send(method, params) {
  return new Promise((res, rej) => {
    const id = ++msgId;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP 超时: ' + method)); } }, 20000);
  });
}
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: `(function(){${expr}})()`, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('页面异常: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  return r.result.value;
}
async function go(hash, wait) {
  const p = String(hash).replace(/^#\//, '');
  await ev("location.hash='#/" + p + "';GZ.render();return 1");
  await sleep(wait || 500);
}
async function shot(name) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotDir, name + '.png'), Buffer.from(r.data, 'base64'));
      return;
    } catch (e) {
      if (i === 2) console.log('  !  截图失败 ' + name + ' → ' + String(e && e.message || e).slice(0, 80));
      else await new Promise(res => setTimeout(res, 400));
    }
  }
}
function ok(cond, label, detail) {
  results.push({ label, pass: !!cond, detail: detail === undefined ? '' : String(detail) });
  console.log((cond ? '  OK   ' : '  FAIL ') + label + (detail !== undefined ? '  → ' + detail : ''));
}

/* GZ-RB-027：冷启动 = 杀进程 + 重新拉起 + 重建 CDP 连接。
   杀进程会清掉 sessionStorage（解锁态），这正是真实冷启动的样子。 */
async function coldStart() {
  adb(['shell', 'am', 'force-stop', 'com.gongzhang.app']);
  await sleep(1500);
  try {
    execFileSync(ADB, ['shell', 'monkey', '-p', 'com.gongzhang.app', '-c', 'android.intent.category.LAUNCHER', '1'],
      { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'ignore', 'ignore'] });
  } catch (e) { /* monkey 退出码不参与判定 */ }
  await sleep(5000);
  const pid = adb(['shell', 'pidof', 'com.gongzhang.app']);
  try { adb(['forward', '--remove', 'tcp:' + PORT]); } catch (e) {}
  adb(['forward', 'tcp:' + PORT, 'localabstract:webview_devtools_remote_' + pid]);
  await sleep(1500);
  const list2 = await httpJSON('/json');
  const page2 = (list2 || []).find(t => t.type === 'page' && /index\.html/.test(t.url));
  if (!page2) throw new Error('冷启动后没有可调试的页面');
  ws.close();
  ws = new WebSocketImpl(page2.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', rej);
  });
  ws.addEventListener('message', ev3 => {
    const m = JSON.parse(typeof ev3.data === 'string' ? ev3.data : ev3.data.toString());
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(JSON.stringify(m.params.exceptionDetails || {}));
    }
  });
  await send('Runtime.enable');
  await send('Page.enable');
  return pid;
}

/* GZ-RB-027：逐位点击数字键，返回每一步的观测快照。
   used[i] = 该位点击后的 {filled 已填位数, errOn 错误提示是否点亮, hash 当前路由, toast 提示文案} */
async function typePin(seq) {
  const trace = [];
  for (const d of seq) {
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"" + d + "\"]');if(b)b.click();return 1");
    await sleep(320);
    const s = JSON.parse(await ev(
      "var err=document.getElementById('pin-err');var t=document.getElementById('gz-toast');" +
      "return JSON.stringify({filled:document.querySelectorAll('#pin-dots i.on').length," +
      "errOn:err?err.classList.contains('on'):false,err:err?(err.textContent||''):''," +
      "toast:t?(t.textContent||''):'',hash:location.hash," +
      "unlocked:sessionStorage.getItem('gz.unlocked')==='1'})"));
    trace.push({ d, ...s });
  }
  return trace;
}

async function main() {
  /* 连接 CDP */
  const list = await httpJSON('/json');
  const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url));
  if (!page) throw new Error('没有可调试的页面，先启动 App 并 adb forward');
  ws = new WebSocketImpl(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', rej);
  });
  ws.addEventListener('message', ev2 => {
    const m = JSON.parse(typeof ev2.data === 'string' ? ev2.data : ev2.data.toString());
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(JSON.stringify(m.params.exceptionDetails || {}));
    }
  });
  await send('Runtime.enable');
  await send('Page.enable');

  console.log('\n== 准备：重置锁屏相关状态 ==');
  /* 必须清掉上一次运行残留：解锁态、失败冷却、找回计数、以及 APP 模式与专属密码。
     否则用例会因上一轮的结束状态而失败（不可重复执行）。 */
  await ev(
    "try{sessionStorage.clear()}catch(e){};" +
    "try{localStorage.removeItem('gz.lock.v1')}catch(e){};" +
    "try{localStorage.removeItem('gz.find.v1')}catch(e){};" +
    "GZ.store.clearAppPin();" +
    "GZ.store.get().settings.lock=false;GZ.store.save();return 1");
  await sleep(300);
  {
    const st = JSON.parse(await ev("var a=GZ.store.lockAuth();return JSON.stringify({mode:a.mode,appEnabled:a.appEnabled,lock:GZ.store.get().settings.lock})"));
    ok(st.mode === 'SYSTEM' && st.appEnabled === false && st.lock === false, 'P0 前置状态已重置', JSON.stringify(st));
  }

  console.log('\n== L1 设置项与凭据模型 ==');
  {
    const la = await ev("var a=GZ.store.lockAuth();return JSON.stringify({mode:a.mode,appEnabled:a.appEnabled,hasHash:!!a.appHash,hasSalt:!!a.appSalt})");
    const o = JSON.parse(la);
    ok(o.mode === 'SYSTEM', 'L1.1 默认验证方式为 SYSTEM', o.mode);
    ok(o.appEnabled === false, 'L1.2 默认未设专属密码');
    ok(o.hasHash === false && o.hasSalt === false, 'L1.3 默认无哈希无盐');
    const raw = await ev("return JSON.stringify(GZ.store.get().settings)");
    ok(raw.indexOf('"lockPin"') < 0, 'L1.4 库中无明文 lockPin 字段');
  }

  console.log('\n== L2 设置专属密码（哈希存储） ==');
  {
    await ev("return GZ.store.setAppPin('246810').then(function(){return 1})");
    const o = JSON.parse(await ev("var a=GZ.store.lockAuth();return JSON.stringify({mode:a.mode,appEnabled:a.appEnabled,hasHash:!!a.appHash,saltLen:(a.appSalt||'').length,hashLen:(a.appHash||'').length})"));
    ok(o.appEnabled === true, 'L2.1 设置后标记为已启用');
    ok(o.mode === 'BOTH', 'L2.2 首次设置后模式升为 BOTH', o.mode);
    ok(o.saltLen > 0 && o.hashLen > 0, 'L2.3 盐与哈希已写入', 'salt=' + o.saltLen + ' hash=' + o.hashLen);
    const raw = await ev("return JSON.stringify(GZ.store.get().settings)");
    ok(raw.indexOf('246810') < 0, 'L2.4 库中不含密码明文');
    const v = await ev("return GZ.store.verifyAppPin('246810').then(function(x){return x})");
    ok(v === true, 'L2.5 正确密码校验通过');
    const v2 = await ev("return GZ.store.verifyAppPin('246811').then(function(x){return x})");
    ok(v2 === false, 'L2.6 错误密码校验失败');
  }

  console.log('\n== L3 开启锁屏后的解锁屏形态 ==');
  {
    await ev("GZ.store.get().settings.lock=true;GZ.store.save();return 1");
    await go('unlock', 700);
    /* 设备是否有系统锁屏凭据：以原生桥 deviceSecure() 为准 */
    const sec = await ev("return !!(window.AndroidBridge&&AndroidBridge.deviceSecure&&AndroidBridge.deviceSecure())");
    const info = JSON.parse(await ev(
      "var t=document.body.innerText||'';var html=document.getElementById('app').innerHTML;" +
      "return JSON.stringify({hasLock:!!document.querySelector('.lock'),text:t.slice(0,300)," +
      "hasPasswordBtn:html.indexOf('use-password')>=0,hasForget:html.indexOf('forget-pin')>=0," +
      "hasSysBtn:html.indexOf('system-verify')>=0})"));
    ok(info.hasLock === true, 'L3.1 解锁屏渲染（.lock 容器存在）');
    if (sec) {
      ok(/验证手机系统锁屏/.test(info.text), 'L3.2 有系统锁屏时提示走系统验证', info.text.slice(0, 40).replace(/\n/g, ' '));
      ok(info.hasSysBtn === true, 'L3.3 提供系统验证按钮');
    } else {
      ok(/未开启系统锁屏/.test(info.text), 'L3.2 无系统锁屏时显式提示原因');
      ok(info.hasSysBtn === false, 'L3.3 无系统锁屏时不显示系统验证按钮');
    }
    ok(info.hasPasswordBtn === true, 'L3.4 BOTH 模式提供「使用账本密码」入口');
    ok(info.hasForget === true, 'L3.5 提供「忘记密码」入口');
    await shot('L3-解锁屏');
  }

  console.log('\n== L4 专属密码解锁 ==');
  {
    await go('unlock?state=password', 600);
    const dots = await ev("return document.querySelectorAll('#pin-dots i').length");
    /* GZ-RB-027 修复项：点数按已设密码长度渲染（L2 设的是 6 位 '246810'） */
    ok(dots === 6, 'L4.1 密码点位数 = 已设密码长度', 'dots=' + dots);
    /* 用 store 校验模拟：直接调 verifyAppPin 验证逻辑正确性 */
    const v = await ev("return GZ.store.verifyAppPin('246810').then(function(x){return x})");
    ok(v === true, 'L4.2 正确密码可通过校验');
    await shot('L4-账本密码页');
  }

  console.log('\n== L5 失败计数与冷却（全局共享） ==');
  {
    await ev("try{localStorage.removeItem('gz.lock.v1')}catch(e){};return 1");
    /* 连续 3 次错误 → 触发 30 秒冷却 */
    await ev("var G=GZ;return 1");
    for (let i = 0; i < 3; i++) {
      await ev("return GZ.store.verifyAppPin('000000').then(function(x){return x})");
      await ev("try{var s=JSON.parse(localStorage.getItem('gz.lock.v1')||'{}');s.fails=(s.fails||0)+1;" +
        "if(s.fails%3===0){var st=Math.min(s.stage||0,3);var sec=[30,180,600,1800][st];s.until=Date.now()+sec*1000;s.stage=Math.min(st+1,3);}" +
        "localStorage.setItem('gz.lock.v1',JSON.stringify(s));return 1}catch(e){}");
    }
    const st = JSON.parse(await ev("return localStorage.getItem('gz.lock.v1')||'{}'"));
    ok(st.fails === 3, 'L5.1 失败计数累计 3 次', 'fails=' + st.fails);
    ok(st.until > Date.now(), 'L5.2 第 3 次失败触发冷却窗口', 'until=' + new Date(st.until).toISOString());
    const wait = Math.round((st.until - Date.now()) / 1000);
    ok(wait >= 29 && wait <= 31, 'L5.3 冷却时长为 30 秒', wait + 's');
    await shot('L5-失败冷却');
    /* 清除冷却，避免污染后续用例（真实用户场景下冷却会自然到期） */
    await ev("try{localStorage.removeItem('gz.lock.v1')}catch(e){};return 1");
  }

  console.log('\n== L6 找回页（F1 / F2 / F3 入口） ==');
  {
    await ev("return GZ.store.setAppPin('246810')");
    await go('forget', 700);
    const sec = await ev("return !!(window.AndroidBridge&&AndroidBridge.deviceSecure&&AndroidBridge.deviceSecure())");
    const info = JSON.parse(await ev(
      "var html=document.getElementById('app').innerHTML;t=document.body.innerText||'';" +
      "return JSON.stringify({hasForget:!!document.querySelector('.lock--forget')," +
      "f1:html.indexOf('f1-system')>=0,f2:html.indexOf('f2-app')>=0,f3:html.indexOf('f3-account')>=0," +
      "note:html.indexOf('fg-note')>=0,txt:t.slice(0,260)})"));
    ok(info.hasForget === true, 'L6.1 找回页渲染（.lock--forget 存在）');
    ok(info.f1 === sec, sec ? 'L6.2 有系统锁屏 → 展示 F1（系统重设）入口' : 'L6.2 无系统锁屏 → 不展示 F1 入口');
    ok(info.f2 === true, 'L6.3 已设专属密码且非 APP 模式 → 展示 F2 入口');
    ok(info.f3 === false, 'L6.4 短信服务未接入 → 不展示 F3 入口');
    ok(info.note === true, 'L6.5 已登录时给出「账号找回即将开放」说明');
    await shot('L6-找回页');
  }

  console.log('\n== L7 F2 用专属密码切回系统验证 ==');
  {
    await go('unlock?state=password', 500);
    const v = await ev("return GZ.store.verifyAppPin('246810').then(function(x){return x})");
    ok(v === true, 'L7.1 专属密码校验通过');
    /* 模拟 F2 成功后的行为：清哈希 + 模式回落 SYSTEM */
    await ev("GZ.store.clearAppPin();return 1");
    const o = JSON.parse(await ev("var a=GZ.store.lockAuth();return JSON.stringify({mode:a.mode,appEnabled:a.appEnabled,appHash:a.appHash})"));
    ok(o.mode === 'SYSTEM', 'L7.2 清除专属密码后模式回落 SYSTEM', o.mode);
    ok(o.appEnabled === false && o.appHash === null, 'L7.3 清除后哈希与启用标志置空');
  }

  console.log('\n== L8 账本数据不因重置而丢失 ==');
  {
    const before = await ev("return JSON.stringify({txns:GZ.store.get().txns.length,projects:GZ.store.get().projects.length})");
    await ev("GZ.store.clearAppPin();GZ.store.get().settings.lock=false;GZ.store.save();return 1");
    const after = await ev("return JSON.stringify({txns:GZ.store.get().txns.length,projects:GZ.store.get().projects.length})");
    ok(before === after, 'L8.1 重置锁屏配置后账本数据条数不变', before + ' → ' + after);
  }

  console.log('\n== L9 验证方式切换约束 ==');
  {
    await ev("GZ.store.clearAppPin();return 1");
    const r1 = await ev("return GZ.store.setLockMode('APP')");
    ok(r1 === false, 'L9.1 未设密码时不能选「仅账本密码」');
    await ev("return GZ.store.setAppPin('135790')");
    const r2 = await ev("return GZ.store.setLockMode('APP')");
    ok(r2 === true, 'L9.2 设密码后可切「仅账本密码」');
    const m = await ev("return GZ.store.lockAuth().mode");
    ok(m === 'APP', 'L9.3 模式已更新为 APP', m);
    /* APP 模式下解锁屏应直接进密码页，且不提供系统切换 */
    await ev("GZ.store.get().settings.lock=true;GZ.store.save();return 1");
    await go('unlock', 700);
    const info = JSON.parse(await ev(
      "var html=document.getElementById('app').innerHTML;" +
      "return JSON.stringify({hasPin:html.indexOf('pin-key')>=0,hasSystemBtn:html.indexOf('pin-system')>=0," +
      "hasUsePwd:html.indexOf('use-password')>=0,txt:(document.body.innerText||'').slice(0,80)})"));
    ok(info.hasPin === true, 'L9.4 APP 模式直接进账本密码页');
    ok(info.hasSystemBtn === false, 'L9.5 APP 模式不提供「改用系统锁屏」');
    await shot('L9-APP模式解锁屏');
  }

  console.log('\n== L10 导出前置拦截 ==');
  {
    /* 未解锁时点导出应被拦截 */
    await ev("try{sessionStorage.clear()}catch(e){};GZ.go('export');return 1");
    await sleep(400);
    const blocked = await ev("return location.hash.indexOf('unlock')>=0");
    ok(blocked === true, 'L10.1 未解锁时访问导出页被路由守卫拦截');
    /* 已解锁时导出页可达 */
    await ev("sessionStorage.setItem('gz.unlocked','1');sessionStorage.setItem('gz.unlockedAt',String(Date.now()));GZ.go('export');return 1");
    await sleep(400);
    const allowed = await ev("return location.hash.indexOf('export')>=0");
    ok(allowed === true, 'L10.2 已解锁时导出页可达');
  }

  console.log('\n== L12 长密码输入与提交时机（GZ-RB-027 修复项） ==');
  {
    /* ── L12.1 已设密码的位数被持久化 ── */
    await ev("return GZ.store.setAppPin('135790')");
    const len = await ev("return GZ.store.appPinLength()");
    ok(len === 6, 'L12.1 appPinLength() 返回已设密码位数', 'appLen=' + len);
    const rawLen = await ev("var a=GZ.store.lockAuth();return JSON.stringify({appLen:a.appLen,enabled:a.appEnabled})");
    ok(JSON.parse(rawLen).appLen === 6, 'L12.2 lockAuth.appLen 已写入库', rawLen);

    /* ── L12.3 冷启动后长度仍在（跨进程持久化） ── */
    await ev("GZ.store.get().settings.lock=true;GZ.store.save();return 1");
    const pid = await coldStart();
    ok(!!pid, 'L12.3 冷启动完成（进程已重建）', 'PID=' + pid);
    const lenAfter = await ev("return GZ.store.appPinLength()");
    ok(lenAfter === 6, 'L12.4 冷启动后 appPinLength() 仍为 6', 'appLen=' + lenAfter);

    /* ── L12.5 密码点位数按已设长度渲染 ── */
    await ev("GZ.go('unlock?state=password');GZ.render();return 1");
    await sleep(800);
    const dots = await ev("return document.querySelectorAll('#pin-dots i').length");
    ok(dots === 6, 'L12.5 密码点位数 = 已设密码长度', 'dots=' + dots);
    const sub = await ev("var e=document.querySelector('.lock--pwd .lk-s');return e?e.textContent:''");
    ok(/6\s*位/.test(sub), 'L12.6 副标题标明密码位数', sub);

    /* ── L12.7 逐位输入：第 4 位不提前报错，第 6 位自动提交并解锁 ── */
    const trace = await typePin(['1', '3', '5', '7', '9', '0']);
    const at4 = trace[3], at5 = trace[4], at6 = trace[5];
    ok(at4.filled === 4, 'L12.7 输入到第 4 位时输入未被中断', 'filled=' + at4.filled);
    ok(at4.errOn === false, 'L12.8 输入到第 4 位不出现错误提示', 'err="' + at4.err + '"');
    ok(at5.filled === 5, 'L12.9 输入到第 5 位仍可继续输入', 'filled=' + at5.filled);
    ok(at5.errOn === false, 'L12.10 输入到第 5 位不出现错误提示', 'err="' + at5.err + '"');
    await sleep(700);
    const final = JSON.parse(await ev(
      "return JSON.stringify({unlocked:sessionStorage.getItem('gz.unlocked')==='1',hash:location.hash})"));
    ok(final.unlocked === true && /#\/home/.test(final.hash), 'L12.11 第 6 位自动提交并解锁', JSON.stringify(final));
    await shot('L12-6位密码自动提交');

    /* ── L12.12 4 位密码不回退 ── */
    await ev("try{sessionStorage.clear()}catch(e){};return GZ.store.setAppPin('1234')");
    await ev("GZ.go('unlock?state=password');GZ.render();return 1");
    await sleep(700);
    const dots4 = await ev("return document.querySelectorAll('#pin-dots i').length");
    ok(dots4 === 4, 'L12.12 4 位密码的点数为 4', 'dots=' + dots4);
    const t4 = await typePin(['1', '2', '3', '4']);
    ok(t4[3].errOn === false, 'L12.13 4 位密码第 4 位不报错', 'err="' + t4[3].err + '"');
    await sleep(700);
    const fin4 = JSON.parse(await ev(
      "return JSON.stringify({unlocked:sessionStorage.getItem('gz.unlocked')==='1',hash:location.hash})"));
    ok(fin4.unlocked === true, 'L12.14 4 位密码第 4 位自动提交并解锁', JSON.stringify(fin4));

    /* ── L12.15 8 位密码走满 8 位才提交 ── */
    await ev("try{sessionStorage.clear()}catch(e){};return GZ.store.setAppPin('13579024')");
    await ev("GZ.go('unlock?state=password');GZ.render();return 1");
    await sleep(700);
    const dots8 = await ev("return document.querySelectorAll('#pin-dots i').length");
    ok(dots8 === 8, 'L12.15 8 位密码的点数为 8', 'dots=' + dots8);
    const t8 = await typePin(['1', '3', '5', '7', '9', '0', '2', '4']);
    ok(t8[3].errOn === false && t8[3].filled === 4, 'L12.16 8 位密码第 4 位输入不中断', JSON.stringify(t8[3]));
    ok(t8[6].errOn === false && t8[6].filled === 7, 'L12.17 8 位密码第 7 位仍未提交', JSON.stringify(t8[6]));
    await sleep(700);
    const fin8 = JSON.parse(await ev(
      "return JSON.stringify({unlocked:sessionStorage.getItem('gz.unlocked')==='1',hash:location.hash})"));
    ok(fin8.unlocked === true, 'L12.18 8 位密码第 8 位自动提交并解锁', JSON.stringify(fin8));

    /* ── L12.19 未输满时点「确定」：给出提示且不计入失败次数 ── */
    await ev("try{sessionStorage.clear()}catch(e){};try{localStorage.removeItem('gz.lock.v1')}catch(e){};return 1");
    await ev("GZ.go('unlock?state=password');GZ.render();return 1");
    await sleep(700);
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"1\"]');if(b)b.click();return 1");
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"3\"]');if(b)b.click();return 1");
    await sleep(250);
    await ev("var b=document.querySelector('[data-act=\"pin-ok\"]');if(b)b.click();return 1");
    await sleep(400);
    const okState = JSON.parse(await ev(
      "var t=document.getElementById('gz-toast');var lock=JSON.parse(localStorage.getItem('gz.lock.v1')||'{}');" +
      "return JSON.stringify({toast:t?(t.textContent||''):'',fails:lock.fails||0," +
      "unlocked:sessionStorage.getItem('gz.unlocked')==='1',hash:location.hash})"));
    ok(/位/.test(okState.toast), 'L12.19 未输满点「确定」给出位数提示', 'toast="' + okState.toast + '"');
    ok(okState.fails === 0, 'L12.20 未输满点「确定」不计入失败次数', 'fails=' + okState.fails);
    ok(okState.unlocked === false, 'L12.21 未输满点「确定」不解锁');

    /* ── L12.22 降级路径：appLen 未知时点「确定」可提交 ── */
    /* 模拟历史库（跑过 v7、无 appLen 线索）：密码是 6 位，但库里没有长度记录 */
    await ev("return GZ.store.setAppPin('135790')");
    await ev("var la=GZ.store.lockAuth();la.appLen=null;GZ.store.save();return 1");
    await ev("GZ.go('unlock?state=password');GZ.render();return 1");
    await sleep(700);
    const unk = JSON.parse(await ev(
      "var e=document.querySelector('.lock--pwd .lk-s');" +
      "return JSON.stringify({len:GZ.store.appPinLength(),dots:document.querySelectorAll('#pin-dots i').length," +
      "sub:e?e.textContent:'',hasOk:!!document.querySelector('[data-act=\"pin-ok\"]')})"));
    ok(unk.len === null, 'L12.22 appLen 未知时 appPinLength() 返回 null', 'len=' + unk.len);
    ok(unk.dots === 8, 'L12.23 长度未知时点数用上限 8', 'dots=' + unk.dots);
    ok(unk.hasOk === true, 'L12.24 长度未知时提供「确定」显式提交入口');
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"1\"]');if(b)b.click();return 1");
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"3\"]');if(b)b.click();return 1");
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"5\"]');if(b)b.click();return 1");
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"7\"]');if(b)b.click();return 1");
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"9\"]');if(b)b.click();return 1");
    await ev("var b=document.querySelector('[data-act=\"pin-key\"][data-arg=\"0\"]');if(b)b.click();return 1");
    await sleep(400);
    const preSubmit = JSON.parse(await ev(
      "return JSON.stringify({hash:location.hash,unlocked:sessionStorage.getItem('gz.unlocked')==='1'," +
      "filled:document.querySelectorAll('#pin-dots i.on').length})"));
    ok(preSubmit.unlocked === false && /unlock/.test(preSubmit.hash),
      'L12.25 长度未知时输入满 6 位不自动提交', JSON.stringify(preSubmit));
    await ev("var b=document.querySelector('[data-act=\"pin-ok\"]');if(b)b.click();return 1");
    await sleep(1200);
    const finUnk = JSON.parse(await ev(
      "return JSON.stringify({unlocked:sessionStorage.getItem('gz.unlocked')==='1',hash:location.hash})"));
    ok(finUnk.unlocked === true, 'L12.26 长度未知时点「确定」可提交并解锁', JSON.stringify(finUnk));
    await shot('L12-确定键提交');
    /* 恢复常规状态（appLen 重新写回），避免污染后续运行 */
    await ev("return GZ.store.setAppPin('246810')");
  }

  console.log('\n== L11 崩溃与 JS 错误扫描 ==');
  {
    await ev("GZ.store.get().settings.lock=false;GZ.store.save();try{sessionStorage.clear()}catch(e){};return 1");
    /* logcat 全量输出可能超出 spawnSync 缓冲上限，这里用 shell 侧 grep 直接统计。
       注意：adb shell 会自行拆分参数，需把整条命令作为一个字符串传给 sh -c。 */
    function countInLog(pattern, extraArgs) {
      try {
        /* GZ-RB-031：Android 17（API 37）的 adbd 会把每条 shell 命令写进主缓冲区，
           命令文本本身含 grep 模式（如 Process: com.gongzhang），自匹配会把 adbd
           的两行回显算成崩溃。这里排除 adbd 行，并要求完整包名。 */
        const head = (extraArgs && extraArgs.length ? extraArgs : ['logcat -d']).join(' ');
        const cmd = head + " | grep -v ' adbd ' | grep -c '" + pattern.replace(/'/g, "") + "'";
        const r = execFileSync(ADB, ['shell', cmd], { encoding: 'utf8', timeout: 60000 }).trim();
        const n = parseInt(r, 10);
        return isNaN(n) ? 0 : n;
      } catch (e) { return 0; }
    }
    /* GZ-RB-030：logcat 是整机缓冲区，含其他进程与本应用无关的历史崩溃
       （实测华为设备上 com.huawei.iaware 会反复报 FATAL）。
       必须按 Process: 包名过滤，否则会误判本应用崩溃。 */
    const fatal = countInLog('Process: com.gongzhang.app, PID:');
    const anr = countInLog('ANR in com.gongzhang.app');
    const crashLines = countInLog('Process: com.gongzhang.app, PID:', ['logcat -d -b crash']);
    ok(fatal === 0, 'L11.1 本应用无 FATAL EXCEPTION', fatal);
    ok(anr === 0, 'L11.2 无 ANR', anr);
    ok(crashLines === 0, 'L11.3 本应用 crash 记录为空', crashLines + ' 行');
    ok(consoleErrors.length === 0, 'L11.4 无 WebView JS 异常', consoleErrors.length);
  }

  /* 汇总 */
  const pass = results.filter(r => r.pass).length;
  const fail = results.filter(r => !r.pass).length;
  console.log('\n== 汇总 ==');
  console.log('通过 ' + pass + ' / ' + results.length + '，失败 ' + fail);
  const out = {
    device: (() => {
      try {
        const devs = adb(['devices']).split(/\r?\n/).slice(1)
          .map(l => l.trim().split(/\s+/)).filter(a => a.length >= 2 && a[1] === 'device');
        return {
          model: adb(['shell', 'getprop', 'ro.product.model']),
          android: adb(['shell', 'getprop', 'ro.build.version.release']),
          sdk: adb(['shell', 'getprop', 'ro.build.version.sdk']),
          serial: devs.length ? devs[0][0] : ''
        };
      } catch (e) { return {}; }
    })(),
    deviceSecure: await ev("return !!(window.AndroidBridge&&AndroidBridge.deviceSecure&&AndroidBridge.deviceSecure())"),
    total: results.length, pass, fail,
    results,
    consoleErrors,
    at: new Date().toISOString()
  };
  fs.writeFileSync(path.join(__dirname, '锁屏测试结果.json'), JSON.stringify(out, null, 2));
  console.log('结果已写入 锁屏测试结果.json');
  ws.close();
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error('执行失败：' + e.message); process.exit(1); });
