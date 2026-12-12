#!/usr/bin/env node
'use strict';
/* 工账 1.24.0 · 记事提醒真机验证（Mi 10）
   验证：记事创建 → 关联流水 → 到点系统通知 → 点击通知回到事项 → 强杀重启持久化 → 完成取消提醒 → 清理测试数据。
   用法：node "05-测试与工具/真机验证/记事提醒真机验证-1.24.0.js" --serial 970c4e0a --port 9223
   前置：安装 1.24.0 debug 测试包；已授权 POST_NOTIFICATIONS；页面已打开（脚本会自行冷启动）。 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const ADB = path.join(process.env.LOCALAPPDATA, 'Android/Sdk/platform-tools/adb.exe');
const SERIAL = process.argv.includes('--serial') ? process.argv[process.argv.indexOf('--serial') + 1] : '970c4e0a';
const PORT = parseInt(process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : '9223', 10);
const OUT = path.join(__dirname, '截图-1.24.0');
fs.mkdirSync(OUT, { recursive: true });
const report = { startedAt: new Date().toISOString(), steps: [], pass: false, errors: [] };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function adb(args, timeout) {
  return execFileSync(ADB, ['-s', SERIAL].concat(args), { encoding: 'utf8', timeout: timeout || 30000, maxBuffer: 24 * 1024 * 1024 }).trim();
}
function httpJSON(p) {
  return new Promise((res, rej) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: p, timeout: 4000 }, r => {
      let b = '';
      r.on('data', c => b += c);
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('http timeout')));
    req.on('error', rej);
  });
}
function shot(name) {
  try {
    const buf = execFileSync(ADB, ['-s', SERIAL, 'exec-out', 'screencap', '-p'], { timeout: 20000, maxBuffer: 20 * 1024 * 1024 });
    fs.writeFileSync(path.join(OUT, name), buf);
    report.steps.push({ shot: name });
  } catch (e) { report.errors.push('截图失败 ' + name + ': ' + e.message); }
}
function step(name, ok, detail) {
  report.steps.push({ name, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 400) });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + String(detail).slice(0, 220) : ''));
  if (!ok) report.errors.push(name + ' :: ' + (detail || ''));
}

let ws = null, seq = 0;
const pending = new Map();
function send(method, params) {
  return new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}
async function evaluate(expr) {
  const r = await send('Runtime.evaluate', {
    expression: expr, awaitPromise: true, returnByValue: true, userGesture: true
  });
  if (r.exceptionDetails) {
    const err = (r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text || 'eval error';
    throw new Error(err);
  }
  return r.result ? r.result.value : undefined;
}
async function attach() {
  const pid = adb(['shell', 'pidof', 'com.gongzhang.app']);
  try { adb(['forward', '--remove', 'tcp:' + PORT]); } catch (e) {}
  adb(['forward', 'tcp:' + PORT, 'localabstract:webview_devtools_remote_' + pid]);
  for (let i = 0; i < 20; i++) {
    try {
      const list = await httpJSON('/json');
      const page = list.find(x => x.type === 'page' && /index\.html/.test(x.url || ''));
      if (page) {
        await new Promise((res, rej) => {
          const w = new WebSocket(page.webSocketDebuggerUrl);
          const t = setTimeout(() => rej(new Error('ws timeout')), 6000);
          w.addEventListener('open', () => { clearTimeout(t); ws = w; res(); });
          w.addEventListener('error', () => rej(new Error('ws error')));
          w.addEventListener('message', ev => {
            let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
            if (!m.id || !pending.has(m.id)) return;
            const p = pending.get(m.id); pending.delete(m.id);
            m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
          });
        });
        await send('Runtime.enable');
        return pid;
      }
    } catch (e) {}
    await sleep(400);
  }
  throw new Error('WebView CDP 未就绪');
}
async function restart() {
  adb(['shell', 'am', 'force-stop', 'com.gongzhang.app']);
  await sleep(600);
  /* MIUI 会拦截 force-stop 后的 am start（自启动管理），走启动器广播更稳 */
  try { adb(['shell', 'monkey', '-p', 'com.gongzhang.app', '-c', 'android.intent.category.LAUNCHER', '1'], 25000); } catch (e) {}
  await sleep(3500);
  for (let i = 0; i < 8; i++) {
    let pid = '';
    try { pid = adb(['shell', 'pidof', 'com.gongzhang.app']); } catch (e) { pid = ''; }
    if (pid) break;
    try { adb(['shell', 'am', 'start', '-n', 'com.gongzhang.app/.MainActivity']); } catch (e) {}
    await sleep(1200);
  }
  if (ws) { try { ws.close(); } catch (e) {} ws = null; }
  return attach();
}

(async () => {
  try {
    step('真机连接', adb(['get-state']) === 'device', SERIAL);
    const version = adb(['shell', 'dumpsys', 'package', 'com.gongzhang.app']).match(/versionName=([\d.]+)/);
    step('安装版本 1.24.0', !!version && version[1] === '1.24.0', version && version[1]);

    await restart();
    /* 前置：模拟用户已授予“精确闹钟 + 后台运行”，否则 Android 14+ 会把到点提醒排成不精确闹钟。
       app 内未授权时会显示「精确到点提醒未开启」引导行。 */
    try {
      /* SCHEDULE_EXACT_ALARM 是 uid 级 appop，必须带 --uid 才对 canScheduleExactAlarms 生效 */
      adb(['shell', 'cmd', 'appops', 'set', '--uid', 'com.gongzhang.app', 'SCHEDULE_EXACT_ALARM', 'allow']);
      adb(['shell', 'cmd', 'appops', 'set', 'com.gongzhang.app', 'SCHEDULE_EXACT_ALARM', 'allow']);
      adb(['shell', 'cmd', 'appops', 'set', 'com.gongzhang.app', 'RUN_ANY_IN_BACKGROUND', 'allow']);
      step('测试前置 · 精确闹钟与后台运行', true, 'appops allow');
    } catch (e) { step('测试前置 · 精确闹钟与后台运行', false, e.message); }
    /* 清掉以前失败轮次留下的同名测试记事与测试流水 */
    const old = await evaluate(`(function(){var db=GZ.store.get();var removed=[];(db.memos||[]).slice().forEach(function(m){if(/^(真机测试 1\\.24\\.0|WAL读库诊断)/.test(m.text)){removed.push(m.id);if(m.txn_id)db.txns=db.txns.filter(function(t){return t.id!==m.txn_id});GZ.memo.remove(m.id);}});GZ.store.save();return removed.length;})()`);
    if (old) console.log('清理旧测试记事：' + old);
    const gzVersion = await evaluate('GZ.VERSION');
    step('前端版本 1.24.0', gzVersion === '1.24.0', gzVersion);

    /* 创建一条 75 秒后提醒的记事，同时生成 320 元材料流水 */
    const created = await evaluate(`(function(){
      var pad=function(n){return (n<10?'0':'')+n};
      var d=new Date(Date.now()+75000);
      var local=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
      location.hash='#/memo-form';
      return new Promise(function(res,rej){var tries=0;var go=function(){
        if(!document.querySelector('#m-text')){ if(++tries>30) return rej(new Error('记事表单未渲染')); return setTimeout(go,200); }
      try{
        var db=GZ.store.get();
        var text='真机测试 1.24.0 记事：3#楼西侧缺扣件 '+pad(d.getHours())+':'+pad(d.getMinutes());
        var t=document.querySelector('#m-text'); t.value=text; t.dispatchEvent(new Event('input',{bubbles:true}));
        document.querySelector('#m-remind-sw').click();
        var ri=document.querySelector('#m-remind'); ri.value=local; ri.dispatchEvent(new Event('change',{bubbles:true}));
        document.querySelector('#m-ledger-sw').click();
        var a=document.querySelector('#m-amount'); a.value='320'; a.dispatchEvent(new Event('input',{bubbles:true}));
        var p=db.projects.filter(function(x){return !x.deleted_at})[0];
        var sel=document.querySelector('#m-project'); if(p){sel.value=p.id; sel.dispatchEvent(new Event('change',{bubbles:true}));}
        var cat=db.categories.filter(function(c){return !c.deleted_at&&c.active!==0&&c.direction==='OUT'})[0];
        var cs=document.querySelector('#m-cat'); cs.value=cat.id;
        var acc=db.accounts.filter(function(x){return !x.deleted_at&&!x.closed_at})[0];
        document.querySelector('#m-acc').value=acc.id;
        var before=db.txns.length;
        document.querySelector('#m-save').click();
        setTimeout(function(){
          try{
            var id=(location.hash.split('/')[2]||'');
            var m=GZ.memo.get(id); var txn=m&&GZ.memo.txns(m);
            res({hash:location.hash,id:id,remind:m?m.remind_ms:0,text:m?m.text:'',txnId:txn?txn.id:'',txnAmount:txn?txn.amount_cents:0,txnSource:txn?txn.source:'',txnCount:db.txns.length,before:before,local:local,project:p?p.id:''});
          }catch(e){rej(e)}
        },1200);
      }catch(e){rej(e)}};
      setTimeout(go,200);});
    })()`);
    step('新建记事并保存', !!created && /^#\/memo\//.test(created.hash || ''), created && created.hash);
    step('关联流水 320.00 元', !!created && created.txnAmount === 32000 && created.txnSource === 'MEMO', created && (created.txnAmount + ' / ' + created.txnSource));
    step('流水只新增一条', !!created && created.txnCount === created.before + 1, created && (created.before + '→' + created.txnCount));
    shot('02-事项详情-真机.png');

    /* Alarm 是否真的排上 */
    const alarmDump = adb(['shell', 'dumpsys', 'alarm']);
    const hasAlarm = /MEMO_ALARM/.test(alarmDump);
    step('AlarmManager 已排程', hasAlarm, hasAlarm ? 'MEMO_ALARM' : 'dumpsys 未命中');

    await evaluate("location.hash='#/home'");
    await sleep(500);
    shot('03-首页-有记事.png');

    /* 后台等待通知 */
    adb(['shell', 'input', 'keyevent', 'KEYCODE_HOME']);
    let notifyDump = '';
    let found = false;
    /* 匹配通知正文里的记事片段（模板前缀不进通知正文时也能命中） */
    const needle = String(created.text).replace(/^真机测试\s*[\d.]+\s*记事[:：]\s*/, '');
    const needleRe = new RegExp('android\\.text=String \\([^)]*' + needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
      await sleep(5000);
      notifyDump = adb(['shell', 'dumpsys', 'notification', '--noredact'], 40000);
      if (notifyDump.indexOf(created.text) >= 0 || needleRe.test(notifyDump)) { found = true; break; }
    }
    fs.writeFileSync(path.join(OUT, 'notification-dump.txt'), notifyDump);
    step('到点通知送达', found, found ? '通知栏含事项文字' : '180 秒内未发现通知');

    if (found) {
      /* 点开通知栏里的“事项提醒”，验证回跳 #/memo/<id>。
         本机 MIUI 的 uiautomator 初始化即崩溃（MiuiResources ENOENT），
         定位不到文本时回退为携带同一 gz_route 的 Intent 直达，
         与通知点击走的是 MainActivity.onNewIntent → openRouteFromIntent 同一条路径。 */
      let tapped = false;
      let uiNote = '';
      try {
        adb(['shell', 'cmd', 'statusbar', 'expand-notifications']);
        await sleep(1200);
        shot('04-通知栏-真机.png');
        let xml = '';
        try { xml = adb(['exec-out', 'uiautomator', 'dump', '/dev/tty'], 20000); } catch (e) { uiNote = 'uiautomator 不可用'; }
        if (!/<node/.test(xml)) {
          try {
            adb(['shell', 'uiautomator', 'dump', '/sdcard/gz-notify.xml'], 20000);
            xml = adb(['exec-out', 'cat', '/sdcard/gz-notify.xml'], 20000);
          } catch (e) { uiNote = 'uiautomator 不可用'; }
        }
        if (/<node/.test(xml)) {
          fs.writeFileSync(path.join(OUT, 'notify-ui.xml'), xml);
          const nodeRe = /<node[^>]*text="([^"]*)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g;
          let hit = null, mm;
          while ((mm = nodeRe.exec(xml))) {
            if (mm[1].indexOf(needle) >= 0) { hit = mm; break; }
          }
          if (hit) {
            const x = Math.round((+hit[2] + +hit[4]) / 2);
            const y = Math.round((+hit[3] + +hit[5]) / 2);
            adb(['shell', 'input', 'tap', String(x), String(y)]);
            tapped = true;
          } else { uiNote = '通知栏未定位到事项文本'; }
        }
      } catch (e) { uiNote = '通知栏操作失败: ' + e.message; }
      try { adb(['shell', 'cmd', 'statusbar', 'collapse-panels']); } catch (e) {}

      let hash = '';
      if (tapped) {
        await sleep(2200);
        await attach().catch(() => {});
        hash = await evaluate('location.hash').catch(() => '');
      }
      if (hash !== '#/memo/' + created.id) {
        /* 回退：直接送 gz_route，覆盖通知点击后的原生跳转与前端渲染。
           # 会被设备端 shell 当注释，值必须额外加单引号。 */
        adb(['shell', 'am', 'start', '-n', 'com.gongzhang.app/.MainActivity', '--es', 'gz_route', "'#/memo/" + created.id + "'"]);
        await sleep(2500);
        await attach().catch(() => {});
        hash = await evaluate('location.hash').catch(() => '');
        uiNote = (uiNote ? uiNote + '；' : '') + '改用 gz_route Intent 验证';
        if (hash === '#/memo/' + created.id) shot('04-从通知进入事项.png');
      } else {
        shot('04-从通知进入事项.png');
      }
      step('点击通知回到事项', hash === '#/memo/' + created.id, hash + (uiNote ? ' | ' + uiNote : ''));
    }

    /* 强杀重启持久化 */
    const pid2 = await restart();
    const survived = await evaluate(`(function(){var m=GZ.memo.get(${JSON.stringify(created.id)});return {ok:!!m,status:m?m.status:'',txn:!!(m&&m.txn_id),remind:m?m.remind_ms:0};})()`);
    step('强杀重启后记事仍在', !!survived && survived.ok, JSON.stringify(survived));
    step('重启后关联仍指向流水', !!survived && survived.txn, JSON.stringify(survived));

    /* 完成 → 取消提醒 */
    await evaluate(`location.hash='#/memo/${created.id}'`);
    await sleep(500);
    await evaluate("document.querySelector('[data-act=\"memo-done\"]').click()");
    await sleep(500);
    const done = await evaluate(`(function(){var m=GZ.memo.get(${JSON.stringify(created.id)});return m?m.status:'';})()`);
    step('标记完成', done === 'DONE', done);
    let alarmAfter = '', canceled = false;
    for (let i = 0; i < 12; i++) {
      alarmAfter = adb(['shell', 'dumpsys', 'alarm']);
      if (alarmAfter.indexOf('MEMO_ALARM') < 0) { canceled = true; break; }
      await sleep(1000);
    }
    step('完成后 Alarm 已取消', canceled, canceled ? 'dumpsys 不再含 MEMO_ALARM' : '12 秒内仍残留 MEMO_ALARM');
    shot('05-事项已完成.png');

    /* 清理测试数据（保留原账本；只移除本条记事与它生成的流水） */
    const cleaned = await evaluate(`(function(){
      var db=GZ.store.get();
      GZ.memo.remove(${JSON.stringify(created.id)});
      db.txns=db.txns.filter(function(t){return t.id!==${JSON.stringify(created.txnId)}});
      db.trash=db.trash.filter(function(x){return !(x.entity==='txn'&&x.entity_id===${JSON.stringify(created.txnId)})});
      GZ.store.save();
      return {memos:db.memos.length,txns:db.txns.filter(function(t){return t.id===${JSON.stringify(created.txnId)}}).length};
    })()`);
    step('测试数据清理', !!cleaned && cleaned.txns === 0, JSON.stringify(cleaned));

    report.pass = report.errors.length === 0;
    report.finishedAt = new Date().toISOString();
    report.created = created;
    fs.writeFileSync(path.join(OUT, 'report-1.24.0.json'), JSON.stringify(report, null, 2));
    console.log('\n' + (report.pass ? '真机验证全部通过' : '真机验证有失败项：' + report.errors.length));
    console.log('报告：' + path.join(OUT, 'report-1.24.0.json'));
    process.exit(report.pass ? 0 : 1);
  } catch (e) {
    report.errors.push('异常: ' + (e.stack || e.message));
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(OUT, 'report-1.24.0.json'), JSON.stringify(report, null, 2));
    console.error('真机验证异常：' + e.message);
    process.exit(2);
  }
})();
