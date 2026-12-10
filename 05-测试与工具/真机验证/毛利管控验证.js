/* GZ-RB-028 毛利管控真机验证（CDP over adb forward）
   用法：
     node 毛利管控验证.js [--shot-dir <目录>]
   前置：adb 设备在线；APK 为 -Debuggable 测试包（正式包不开放 WebView 远程调试）。
   覆盖：数据结构（budgets / cost_type / 报价字段）、三层毛利口径、
        预算页与看板渲染、图表 SVG、毛利虚高提示、预警规则、预算录入与冷启动持久化。 */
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
  return i > 0 ? process.argv[i + 1] : path.join(__dirname, '截图-毛利');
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
  await sleep(wait || 600);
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

function bindWs() {
  ws.addEventListener('message', e => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : e.data.toString());
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(JSON.stringify(m.params.exceptionDetails || {}));
    }
  });
}

/* 冷启动 = 杀进程 + 重新拉起 + 重建 CDP 连接（验证预算数据真的落库） */
async function coldStart() {
  adb(['shell', 'am', 'force-stop', PKG]);
  await sleep(1500);
  try {
    execFileSync(ADB, ['shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1'],
      { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'ignore', 'ignore'] });
  } catch (e) { /* monkey 退出码不参与判定 */ }
  await sleep(5000);
  const pid = adb(['shell', 'pidof', PKG]);
  try { adb(['forward', '--remove', 'tcp:' + PORT]); } catch (e) {}
  adb(['forward', 'tcp:' + PORT, 'localabstract:webview_devtools_remote_' + pid]);
  await sleep(1500);
  const list = await httpJSON('/json');
  const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url));
  if (!page) throw new Error('冷启动后没有可调试的页面');
  ws.close();
  ws = new WebSocketImpl(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  bindWs();
  await send('Runtime.enable');
  await send('Page.enable');
  return pid;
}

async function main() {
  const list = await httpJSON('/json');
  const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url));
  if (!page) throw new Error('没有可调试的页面，先启动 App 并 adb forward');
  ws = new WebSocketImpl(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  bindWs();
  await send('Runtime.enable');
  await send('Page.enable');

  console.log('\n== 准备：重置到种子账本（数值可复算） ==');
  await ev("try{sessionStorage.clear()}catch(e){};GZ.store.reset();GZ.store.save();GZ.go('home',true);return 1");
  await sleep(700);
  {
    const st = JSON.parse(await ev("var d=GZ.store.get();return JSON.stringify({v:d.meta.schema_version,budgets:d.budgets.length,projects:d.projects.length})"));
    ok(st.v === 10, 'P0.1 账本版本为 10', 'v=' + st.v);
    ok(st.budgets === 30, 'P0.2 预算明细 30 条', 'budgets=' + st.budgets);
    ok(st.projects === 4, 'P0.3 4 个项目', 'projects=' + st.projects);
  }

  console.log('\n== M1 数据结构落地 ==');
  {
    const o = JSON.parse(await ev(
      "var d=GZ.store.get(),p=d.projects[0],c=d.categories;" +
      "var cat=function(id){var x=c.filter(function(y){return y.id===id})[0];return x?x.cost_type:'missing';};" +
      "return JSON.stringify({quote:p.quote_state,target:p.target_margin_bp,note:p.quote_note," +
      "labor:cat('co1'),material:cat('co2'),income:cat('ci1')," +
      "alert:!!d.settings.marginAlert,budgetKeys:Object.keys(d.budgets[0])})"));
    ok(o.quote === 'ACCEPTED', 'M1.1 项目带报价状态', o.quote);
    ok(o.target === 2000, 'M1.2 目标毛利率 20%', o.target);
    ok(o.labor === 'LABOR', 'M1.3 人工分类 cost_type=LABOR', o.labor);
    ok(o.material === 'MATERIAL', 'M1.4 材料分类 cost_type=MATERIAL', o.material);
    ok(o.income === null, 'M1.5 收入分类 cost_type=null', String(o.income));
    ok(o.alert === true, 'M1.6 预警配置存在');
    ok(o.budgetKeys.indexOf('amount_cents') >= 0 && o.budgetKeys.indexOf('node_id') >= 0,
      'M1.7 预算项含金额与工序字段', o.budgetKeys.join(','));
  }

  console.log('\n== M2 三层毛利口径 ==');
  {
    const m = JSON.parse(await ev("return JSON.stringify(GZ.domain.projectMargin('pj1'))"));
    ok(m.contract === 38000000, 'M2.1 合同额 380,000', m.contract);
    ok(m.budgetCost === 29690000, 'M2.2 预算成本 296,900', m.budgetCost);
    ok(Math.round(m.budgetMargin * 10000) === 2187, 'M2.3 预算毛利率 21.87%', (m.budgetMargin * 100).toFixed(2));
    ok(m.cashCost === 1492755, 'M2.4 已付现金 14,927.55', m.cashCost);
    ok(m.unsettledCost === 1310000, 'M2.5 未结清应付 13,100', m.unsettledCost);
    ok(m.billUnpaidCost === 1924660, 'M2.6 未付结算单 19,246.60', m.billUnpaidCost);
    ok(m.incurredCost === 4727415, 'M2.7 发生成本 47,274.15', m.incurredCost);
    ok(Math.round(m.actualMargin * 10000) === 8756, 'M2.8 执行毛利率 87.6%', (m.actualMargin * 100).toFixed(2));
    ok(m.overstateCents === 3234660, 'M2.9 毛利虚高 32,346.60', m.overstateCents);
    ok(Math.round(m.overstatePp * 10) === 85, 'M2.10 虚高 8.5pp', m.overstatePp.toFixed(2));
    const v = JSON.parse(await ev("return JSON.stringify(GZ.domain.quoteVerdict('pj1'))"));
    ok(v.verdict === 'FEASIBLE', 'M2.11 pj1 报价可行', v.verdict);
    const v4 = JSON.parse(await ev("return JSON.stringify(GZ.domain.quoteVerdict('pj4'))"));
    ok(v4.verdict === 'INFEASIBLE', 'M2.12 pj4 标记不可行', v4.verdict);
    const lu = await ev("return GZ.domain.laborUnsettled('pj1')");
    ok(lu === 2454660, 'M2.13 人工未结账 24,546.60', lu);
  }

  console.log('\n== M3 预算页渲染 ==');
  {
    await go('project-budget/pj1', 800);
    const o = JSON.parse(await ev(
      "var t=document.body.innerText||'';var h=document.getElementById('app').innerHTML;" +
      "return JSON.stringify({hasBudget:t.indexOf('预算成本')>=0,hasMargin:t.indexOf('预算毛利率')>=0," +
      "hasTarget:t.indexOf('目标毛利率')>=0,rows:document.querySelectorAll('[data-act=\"budget-edit\"]').length," +
      "hasAdd:!!document.querySelector('[data-act=\"budget-new\"]')," +
      "hasReject:!!document.querySelector('[data-act=\"set-quote-state\"]')})"));
    ok(o.hasBudget, 'M3.1 显示预算成本');
    ok(o.hasMargin, 'M3.2 显示预算毛利率');
    ok(o.hasTarget, 'M3.3 可设目标毛利率');
    ok(o.rows === 13, 'M3.4 pj1 渲染 13 条预算明细', 'rows=' + o.rows);
    ok(o.hasAdd, 'M3.5 有新增成本项入口');
    ok(o.hasReject, 'M3.6 有标记不可行报价入口');
    await shot('M3-预算明细');
  }

  console.log('\n== M4 毛利看板与图表 ==');
  {
    await go('project-margin/pj1?tab=budget', 800);
    const b = JSON.parse(await ev(
      "var h=document.getElementById('app').innerHTML;var t=document.body.innerText||'';" +
      "return JSON.stringify({svg:document.querySelectorAll('.chart-svg').length," +
      "circles:document.querySelectorAll('.chart-svg circle').length," +
      "legend:document.querySelectorAll('.chart-legend li').length," +
      "verdict:t.indexOf('可行')>=0})"));
    ok(b.svg >= 1, 'M4.1 预算层渲染环形图', 'svg=' + b.svg);
    ok(b.circles >= 4, 'M4.2 环形图按成本类型分段', 'circles=' + b.circles);
    ok(b.legend >= 4, 'M4.3 图例列出成本类型', 'legend=' + b.legend);
    ok(b.verdict, 'M4.4 显示报价判定');
    await shot('M4-预算层');

    await go('project-margin/pj1?tab=exec', 800);
    const e = JSON.parse(await ev(
      "var t=document.body.innerText||'';var h=document.getElementById('app').innerHTML;" +
      "return JSON.stringify({segs:document.querySelectorAll('.chart-seg').length," +
      "donut:document.querySelectorAll('.chart-svg--donut').length," +
      "bars:document.querySelectorAll('.chart-bar').length," +
      "nodeRows:h.indexOf('按工序的成本')>=0," +
      "overstate:t.indexOf('高估毛利')>=0})"));
    ok(e.segs === 3, 'M4.5 成本三段堆叠（已付/未结清/未付结算）', 'segs=' + e.segs);
    ok(e.donut >= 1, 'M4.6 成本类型环形图');
    ok(e.bars >= 3, 'M4.7 按对象（分包单位）贡献条形', 'bars=' + e.bars);
    ok(e.nodeRows, 'M4.8 显示按工序的成本');
    ok(e.overstate, 'M4.9 显示毛利虚高提示');
    await shot('M4-执行层');

    await go('project-margin/pj1?tab=review', 800);
    const r = JSON.parse(await ev(
      "var t=document.body.innerText||'';" +
      "return JSON.stringify({rects:document.querySelectorAll('.chart-svg--cols rect').length," +
      "diff:t.indexOf('成本差异')>=0,rate:t.indexOf('差异率')>=0})"));
    ok(r.rects >= 4, 'M4.10 结项层预算/实际柱状图', 'rects=' + r.rects);
    ok(r.diff && r.rate, 'M4.11 显示成本差异与差异率');
    await shot('M4-结项层');
  }

  console.log('\n== M5 首页毛利预警 ==');
  {
    /* 先关掉：不应出现预警 */
    await ev("var s=GZ.store.get().settings;s.marginAlert.enabled=false;GZ.store.save();GZ.go('home',true);return 1");
    await sleep(700);
    const off = await ev("return (document.body.innerText||'').indexOf('毛利预警')>=0");
    ok(off === false, 'M5.1 关闭时不显示预警卡');
    /* 再开启并把下限调到 95%：pj1/pj3/pj4 都会命中 */
    await ev("var s=GZ.store.get().settings;s.marginAlert.enabled=true;s.marginAlert.minMarginPct=95;GZ.store.save();GZ.go('home',true);return 1");
    await sleep(700);
    const o = JSON.parse(await ev(
      "var t=document.body.innerText||'';var h=document.getElementById('app').innerHTML;" +
      "return JSON.stringify({has:t.indexOf('毛利预警')>=0," +
      "items:document.querySelectorAll('a[href*=\"project-margin\"]').length," +
      "low:t.indexOf('毛利率低于下限')>=0})"));
    ok(o.has, 'M5.2 开启后首页出现预警卡');
    ok(o.items >= 1, 'M5.3 预警项可点进毛利看板', 'items=' + o.items);
    ok(o.low, 'M5.4 命中「毛利率低于下限」规则');
    await shot('M5-首页预警');
    /* 恢复默认，避免污染后续与用户使用 */
    await ev("var s=GZ.store.get().settings;s.marginAlert.enabled=false;s.marginAlert.minMarginPct=10;GZ.store.save();return 1");
  }

  console.log('\n== M6 预算录入走真实界面 ==');
  {
    await go('project-budget/pj1', 800);
    const before = await ev("return GZ.store.get().budgets.length");
    await ev("var b=document.querySelector('[data-act=\"budget-new\"]');if(b)b.click();return 1");
    await sleep(500);
    const form = JSON.parse(await ev(
      "return JSON.stringify({hasName:!!document.getElementById('bz-name')," +
      "hasType:!!document.getElementById('bz-type'),hasProcess:!!document.getElementById('bz-process')," +
      "hasQty:!!document.getElementById('bz-qty'),hasPrice:!!document.getElementById('bz-price')})"));
    ok(form.hasName && form.hasType && form.hasProcess && form.hasQty && form.hasPrice, 'M6.1 新增弹层字段完整');
    await ev(
      "document.getElementById('bz-name').value='真机测试项';" +
      "document.getElementById('bz-qty').value='2';" +
      "document.getElementById('bz-price').value='1000';" +
      "var n=document.getElementById('bz-process');if(n)n.selectedIndex=0;return 1");
    await ev("var b=document.querySelector('[data-sheet-act=\"save\"]');if(b)b.click();return 1");
    await sleep(900);
    const after = JSON.parse(await ev(
      "var d=GZ.store.get();var x=d.budgets.filter(function(b){return b.name==='真机测试项'})[0];" +
      "return JSON.stringify({n:d.budgets.length,found:!!x,amount:x?x.amount_cents:0,type:x?x.cost_type:''})"));
    ok(after.n === before + 1, 'M6.2 预算项已新增', before + ' → ' + after.n);
    ok(after.found, 'M6.3 新项已落库');
    ok(after.amount === 200000, 'M6.4 金额 = 2 × 1000 = 2,000', after.amount);
    await shot('M6-新增预算');
  }

  console.log('\n== M7 冷启动后预算仍在 ==');
  {
    const pid = await coldStart();
    ok(!!pid, 'M7.1 冷启动完成', 'PID=' + pid);
    const o = JSON.parse(await ev(
      "var d=GZ.store.get();var x=d.budgets.filter(function(b){return b.name==='真机测试项'})[0];" +
      "return JSON.stringify({v:d.meta.schema_version,n:d.budgets.length,found:!!x," +
      "amount:x?x.amount_cents:0,alert:!!d.settings.marginAlert})"));
    ok(o.v === 10, 'M7.2 冷启动后版本仍为 10', o.v);
    ok(o.found, 'M7.3 冷启动后预算项仍在');
    ok(o.amount === 200000, 'M7.4 冷启动后金额未变', o.amount);
    ok(o.alert === true, 'M7.5 冷启动后预警配置仍在');
    /* 清理测试项，保持账本干净 */
    await ev("var d=GZ.store.get();d.budgets=d.budgets.filter(function(b){return b.name!=='真机测试项'});GZ.store.save();return 1");
    const cleaned = await ev("return GZ.store.get().budgets.length");
    ok(cleaned === 30, 'M7.6 测试项已清理，恢复 30 条', cleaned);
  }

  console.log('\n== M8 工序类别与标准成本项（基础业务档案） ==');
  {
    const s = JSON.parse(await ev(
      "var d=GZ.store.get();" +
      "return JSON.stringify({v:d.meta.schema_version,procs:d.processes.length,tpls:d.costTemplates.length," +
      "noProc:d.budgets.filter(function(b){return !b.process_id}).length})"));
    ok(s.v === 10, 'M8.1 账本版本为 10', s.v);
    ok(s.procs === 6, 'M8.2 出厂 6 类工序', s.procs);
    ok(s.tpls === 13, 'M8.3 出厂 13 项标准成本', s.tpls);
    ok(s.noProc === 0, 'M8.4 预算行都挂到了工序', s.noProc);

    await go('processes', 900);
    const o = JSON.parse(await ev(
      "var t=document.body.innerText||'';" +
      "return JSON.stringify({hasName:t.indexOf('拆除与墙体砌筑')>=0," +
      "hasCount:t.indexOf('项标准成本')>=0," +
      "switches:document.querySelectorAll('[data-act=\"toggle-process\"]').length})"));
    ok(o.hasName, 'M8.5 档案页列出工序名称');
    ok(o.hasCount, 'M8.6 显示每个工序的标准成本项数');
    ok(o.switches === 6, 'M8.7 6 个工序各带启用开关', 'switches=' + o.switches);
    await shot('M8-工序档案');

    await go('process-items/pr1', 900);
    const p = JSON.parse(await ev(
      "var t=document.body.innerText||'';" +
      "return JSON.stringify({hasLabor:t.indexOf('拆除人工')>=0,hasClear:t.indexOf('垃圾清运')>=0," +
      "rows:document.querySelectorAll('[data-act=\"edit-cost-tpl\"]').length})"));
    ok(p.hasLabor && p.hasClear, 'M8.8 拆除工序含拆除人工与垃圾清运');
    ok(p.rows === 2, 'M8.9 拆除工序 2 项标准成本', 'rows=' + p.rows);
    await shot('M8-标准成本项');
  }

  console.log('\n== M9 工序改名与预算套用 ==');
  {
    /* 改档案里的工序名 → 预算页分组名应同步 */
    await ev("var d=GZ.store.get();d.processes.filter(function(p){return p.id==='pr1'})[0].name='拆除与墙面砌筑（改）';GZ.store.save();return 1");
    await go('project-budget/pj1', 900);
    const renamed = await ev("return (document.body.innerText||'').indexOf('拆除与墙面砌筑（改）')>=0");
    ok(renamed, 'M9.1 档案改名后预算页分组同步');

    const g = JSON.parse(await ev(
      "var t=document.body.innerText||'';" +
      "return JSON.stringify({apply:document.querySelectorAll('[data-act=\"budget-apply-tpl\"]').length," +
      "hasProjectLevel:t.indexOf('项目级公共成本')>=0," +
      "hasStdHint:(document.body.innerText||'').indexOf('套用标准项')>=0})"));
    ok(g.hasProjectLevel, 'M9.2 含项目级公共成本分组');
    ok(g.apply >= 5, 'M9.3 各工序都有套用标准项入口', 'apply=' + g.apply);
    ok(g.hasStdHint, 'M9.4 按钮文案为「套用标准项」');

    /* 删一条预算，套用应补回，总额回到 296,900 */
    await ev("var d=GZ.store.get();d.budgets=d.budgets.filter(function(b){return !(b.project_id==='pj1'&&b.name==='垃圾清运')});GZ.store.save();GZ.reload();return 1");
    await sleep(900);
    const before = await ev("return GZ.store.get().budgets.filter(function(b){return b.project_id==='pj1'}).length");
    await ev("var b=document.querySelector('[data-act=\"budget-apply-tpl\"][data-process=\"pr1\"]');if(b)b.click();return 1");
    await sleep(1000);
    const after = JSON.parse(await ev(
      "var d=GZ.store.get();var x=d.budgets.filter(function(b){return b.project_id==='pj1'});" +
      "return JSON.stringify({n:x.length,has:x.some(function(b){return b.name==='垃圾清运'})," +
      "total:x.reduce(function(s,b){return s+b.amount_cents},0)})"));
    ok(after.n === before + 1, 'M9.5 套用补回被删的标准项', before + ' → ' + after.n);
    ok(after.has, 'M9.6 垃圾清运已重新加入');
    ok(after.total === 29690000, 'M9.7 套用后预算总额回到 296,900', after.total);
    await shot('M9-预算按工序分组');

    /* 恢复工序名，避免污染后续运行 */
    await ev("var d=GZ.store.get();d.processes.filter(function(p){return p.id==='pr1'})[0].name='拆除与墙体砌筑';GZ.store.save();return 1");

    /* 冷启动：基础档案必须落库 */
    const pid = await coldStart();
    ok(!!pid, 'M9.8 冷启动完成', 'PID=' + pid);
    const persisted = JSON.parse(await ev(
      "var d=GZ.store.get();" +
      "return JSON.stringify({procs:d.processes.length,tpls:d.costTemplates.length," +
      "name:d.processes.filter(function(p){return p.id==='pr1'})[0].name," +
      "v:d.meta.schema_version})"));
    ok(persisted.procs === 6 && persisted.tpls === 13, 'M9.9 冷启动后工序库与标准项仍在',
      persisted.procs + ' / ' + persisted.tpls);
    ok(persisted.name === '拆除与墙体砌筑', 'M9.10 冷启动后工序名保持原值', persisted.name);
    ok(persisted.v === 10, 'M9.11 冷启动后版本仍为 10', persisted.v);
  }

  console.log('\n== M10 工序改名与删除 ==');
  {
    await go('processes', 900);
    const hasEdit = await ev("return !!document.querySelector('[data-act=\"edit-process\"]')");
    ok(hasEdit, 'M10.1 档案每行有「改」按钮');

    await ev("var b=document.querySelector('[data-act=\"edit-process\"][data-arg=\"pr4\"]');if(b)b.click();return 1");
    await sleep(600);
    const form = JSON.parse(await ev(
      "return JSON.stringify({hasName:!!document.getElementById('pr2-name')," +
      "hasNote:!!document.getElementById('pr2-note')," +
      "value:(document.getElementById('pr2-name')||{}).value||''})"));
    ok(form.hasName && form.hasNote, 'M10.2 改名弹层含名称与备注');
    ok(form.value === '油漆乳胶漆涂刷', 'M10.3 弹层预填当前名称', form.value);

    await ev("document.getElementById('pr2-name').value='油漆与乳胶漆';" +
      "var b=document.querySelector('[data-sheet-act=\"save\"]');if(b)b.click();return 1");
    await sleep(900);
    const renamed = JSON.parse(await ev(
      "var p=GZ.store.get().processes.filter(function(x){return x.id==='pr4'})[0];" +
      "return JSON.stringify({name:p.name,short:p.short})"));
    ok(renamed.name === '油漆与乳胶漆', 'M10.4 工序名称已改', renamed.name);
    ok(renamed.short === '油漆与乳', 'M10.5 短名同步更新', renamed.short);

    await go('project-budget/pj1', 900);
    const inBudget = await ev("return (document.body.innerText||'').indexOf('油漆与乳胶漆')>=0");
    ok(inBudget, 'M10.6 预算页分组名同步');

    /* 有预算在用的工序不能删 */
    await go('processes', 800);
    await ev("var b=document.querySelector('[data-act=\"edit-process\"][data-arg=\"pr4\"]');if(b)b.click();return 1");
    await sleep(600);
    await ev("var b=document.querySelector('[data-sheet-act=\"del\"]');if(b)b.click();return 1");
    await sleep(600);
    const stillThere = await ev("return GZ.store.get().processes.filter(function(p){return p.id==='pr4'}).length");
    ok(stillThere === 1, 'M10.7 有预算在用时拒绝删除');
    await ev("GZ.ui.closeSheet();return 1");

    /* 新建无引用的工序再删：验证确认框不会被弹层机制吞掉 */
    await ev("var d=GZ.store.get();d.processes.push({id:'prtest',name:'临时工序',short:'临时',sort:99,active:1,builtin:0,note:''});GZ.store.save();GZ.reload();return 1");
    await sleep(900);
    await ev("var b=document.querySelector('[data-act=\"edit-process\"][data-arg=\"prtest\"]');if(b)b.click();return 1");
    await sleep(600);
    await ev("var b=document.querySelector('[data-sheet-act=\"del\"]');if(b)b.click();return 1");
    await sleep(700);
    const confirmShown = await ev(
      "var w=document.getElementById('gz-sheet');" +
      "return !!(w && !w.hidden && (w.innerText||'').indexOf('删除这道工序')>=0)");
    ok(confirmShown, 'M10.8 删除确认框正常弹出（弹层机制修复）');
    await ev("var b=document.querySelector('[data-sheet-act=\"yes\"]');if(b)b.click();return 1");
    await sleep(1000);
    const gone = await ev("return GZ.store.get().processes.filter(function(p){return p.id==='prtest'}).length");
    ok(gone === 0, 'M10.9 确认后工序已删除');
    await shot('M10-工序改名');

    /* 恢复被改名的工序，避免污染后续运行 */
    await ev("var p=GZ.store.get().processes.filter(function(x){return x.id==='pr4'})[0];" +
      "p.name='油漆乳胶漆涂刷';p.short='油漆';GZ.store.save();return 1");
  }

  console.log('\n== M11 崩溃与 JS 错误扫描 ==');
  {
    await go('home', 500);
    function countInLog(pattern, extraArgs) {
      try {
        /* GZ-RB-031：Android 17 的 adbd 会把 shell 命令写进主缓冲区，
           命令文本含 grep 模式会自匹配；排除 adbd 行并要求完整包名。 */
        const head = (extraArgs && extraArgs.length ? extraArgs : ['logcat -d']).join(' ');
        const cmd = head + " | grep -v ' adbd ' | grep -c '" + pattern.replace(/'/g, '') + "'";
        const r = execFileSync(ADB, ['shell', cmd], { encoding: 'utf8', timeout: 60000 }).trim();
        const n = parseInt(r, 10);
        return isNaN(n) ? 0 : n;
      } catch (e) { return 0; }
    }
    /* GZ-RB-030：按 Process: 包名过滤，避免把系统进程（如 com.huawei.iaware）的
       历史崩溃算到本应用头上。 */
    const fatal = countInLog('Process: com.gongzhang.app, PID:');
    const anr = countInLog('ANR in com.gongzhang.app');
    ok(fatal === 0, 'M11.1 本应用无 FATAL EXCEPTION', fatal);
    ok(anr === 0, 'M11.2 无 ANR', anr);
    ok(consoleErrors.length === 0, 'M11.3 无 WebView JS 异常', consoleErrors.length);
    if (consoleErrors.length) consoleErrors.slice(0, 3).forEach(e => console.log('    ' + e.slice(0, 200)));
  }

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
    total: results.length, pass, fail,
    results,
    consoleErrors,
    at: new Date().toISOString()
  };
  fs.writeFileSync(path.join(__dirname, '毛利测试结果.json'), JSON.stringify(out, null, 2));
  console.log('结果已写入 毛利测试结果.json');
  ws.close();
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error('执行失败：' + e.message); process.exit(1); });
