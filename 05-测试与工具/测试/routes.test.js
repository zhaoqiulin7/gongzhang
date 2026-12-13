/* 全路由冒烟测试：每条路由渲染、无 JS 异常、图标全部内联、状态栏完整 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe']
  .find(p => fs.existsSync(p));
const PORT = 9340;
const APP_DIR = path.resolve(__dirname, '..', '..', '03-源码', '交付版-WebView', 'app');
const BASE = 'file:///' + APP_DIR.replace(/\\/g, '/') + '/index.html#/';
const routes = [
  'home', 'ledger', 'projects', 'project/pj1', 'project-form/new', 'recon', 'recon/todo',
  'txn/t16', 'profile', 'entry?type=expense', 'settlement/st1', 'pricebook/pb1',
  'pricebook-item/pi1', 'parties', 'party-form/p6', 'accounts', 'account-form/a1',
  'categories', 'trades', 'pickers/project', 'project-nodes/pj1', 'cloud', 'cloud-restore',
  'export', 'snapshots', 'trash', 'diagnostics', 'settings/display', 'login', 'unlock',
  'about', 'search?q=保利', 'project-margin/pj1', 'project-budget/pj1',
  'processes', 'process-items/pr1', 'memo', 'memo-form', 'reminder-help', 'settlement-io', 'settlements'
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
  const profile = path.join(require('os').tmpdir(), 'gz-routes-profile-' + process.pid);
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--window-size=400,890', 'about:blank'], { stdio: 'ignore' });
  let tabs;
  for (let i = 0; i < 40; i++) { await sleep(250); try { tabs = await getJSON('/json'); break; } catch (e) {} }
  if (!tabs) { console.error('chrome not ready'); chrome.kill(); process.exit(1); }
  const tab = tabs.find(t => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  let id = 0; const pending = new Map(); const errors = [];
  const send = (method, params) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || 'error');
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 400, height: 890, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: BASE + 'home' });
  await sleep(1200);

  let failed = 0;
  for (const route of routes) {
    errors.length = 0;
    await send('Runtime.evaluate', { expression: `location.hash = '#/${route}'` });
    await sleep(130);
    const r = await send('Runtime.evaluate', {
      expression: `({main:document.querySelectorAll('main').length,icons:document.querySelectorAll('i.ic').length,status:document.querySelectorAll('.statusbar .sb-signal svg').length,gtab:document.querySelectorAll('.gtab').length})`,
      returnByValue: true
    });
    const v = r.result.value || {};
    const ok = errors.length === 0 && v.icons === 0 && (v.main > 0 || route === 'unlock') && (v.status === 3 || route === 'unlock');
    if (!ok) failed++;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + route.padEnd(24) + ' main=' + (v.main || 0) + ' icons=' + (v.icons || 0) + ' status=' + (v.status || 0) + ' gtab=' + (v.gtab || 0) + (errors.length ? '  ERR=' + errors[0].slice(0, 120) : ''));
  }

  // 行为断言：快速金额 / 搜索
  await send('Runtime.evaluate', { expression: `location.hash = '#/entry?type=expense&fresh=1'` });
  await sleep(150);
  const quick = await send('Runtime.evaluate', {
    expression: `(function(){document.querySelector('[data-quick="50000"]').click();return {int:document.querySelector('[data-amt-int]').textContent,dec:document.querySelector('[data-amt-dec]').textContent};})()`,
    returnByValue: true
  });
  const q = quick.result.value || {};
  const quickOk = q.int === '500' && q.dec === '.00';
  if (!quickOk) failed++;
  console.log((quickOk ? 'PASS' : 'FAIL') + '  quick-500                ' + JSON.stringify(q));

  // 行为断言：收付款待办内容可见（曾被对账容器嵌套导致整页空白）
  await send('Runtime.evaluate', { expression: `location.hash = '#/recon/todo'` });
  await sleep(220);
  const td = await send('Runtime.evaluate', {
    expression: `(function(){var t=document.querySelector('.only-todo');return {h:t?t.offsetHeight:0,rows:document.querySelectorAll('.tk').length,nested:!!(t&&t.closest('.only-default'))};})()`,
    returnByValue: true
  });
  const tdV = td.result.value || {};
  const tdOk = tdV.h > 0 && tdV.rows > 0 && !tdV.nested;
  if (!tdOk) failed++;
  console.log((tdOk ? 'PASS' : 'FAIL') + '  recon-todo-visible      ' + JSON.stringify(tdV));

  // 行为断言：新建项目负责人默认本机账号
  await send('Runtime.evaluate', { expression: `location.hash = '#/project-form/new'` });
  await sleep(220);
  const mgr = await send('Runtime.evaluate', {
    expression: `(function(){var el=document.getElementById('f-manager');var n=el&&el.tagName==='SELECT'?((el.options[el.selectedIndex]||{}).getAttribute('data-name')||''):(el?el.value:'');return {tag:el?el.tagName:'',manager:n,profile:GZ.store.get().profile.name};})()`,
    returnByValue: true
  });
  const mgrV = mgr.result.value || {};
  const mgrOk = !!mgrV.profile && mgrV.manager === mgrV.profile;
  if (!mgrOk) failed++;
  console.log((mgrOk ? 'PASS' : 'FAIL') + '  project-manager-default ' + JSON.stringify(mgrV));

  // 行为断言：项目详情主指标为成本执行率 + 收款进度（Q1 口径）
  await send('Runtime.evaluate', { expression: `location.hash = '#/project/pj1'` });
  await sleep(220);
  const q1 = await send('Runtime.evaluate', {
    expression: `(function(){var ks=Array.from(document.querySelectorAll('.stat .k')).map(function(x){return x.textContent;}).join('|');return {costExec:ks.indexOf('成本执行率')>=0,collect:ks.indexOf('收款进度')>=0,old:document.body.textContent.indexOf('毛利润')>=0};})()`,
    returnByValue: true
  });
  const q1V = q1.result.value || {};
  const q1Ok = q1V.costExec && q1V.collect && !q1V.old;
  if (!q1Ok) failed++;
  console.log((q1Ok ? 'PASS' : 'FAIL') + '  project-q1-metrics      ' + JSON.stringify(q1V));

  // 行为断言：项目卡与顶部三卡金额不溢出（UX-101）
  await send('Runtime.evaluate', { expression: `location.hash = '#/projects'` });
  await sleep(220);
  const ell = await send('Runtime.evaluate', {
    expression: `(function(){var vs=Array.from(document.querySelectorAll('.pj-fig .v,.sum3 .v'));return {n:vs.length,over:vs.filter(function(v){return v.scrollWidth>v.clientWidth+1;}).length};})()`,
    returnByValue: true
  });
  const ellV = ell.result.value || {};
  const ellOk = ellV.n > 0 && ellV.over === 0;
  if (!ellOk) failed++;
  console.log((ellOk ? 'PASS' : 'FAIL') + '  amount-no-ellipsis      ' + JSON.stringify(ellV));

  // 行为断言：对账标题随 Tab 切换（UX-209）
  const titleFor = async h => {
    await send('Runtime.evaluate', { expression: `location.hash = '${h}'` });
    await sleep(200);
    return (await send('Runtime.evaluate', { expression: `({h:(document.querySelector('.rchd .tt')||{}).textContent,t:document.title})`, returnByValue: true })).result.value || {};
  };
  const tParty = await titleFor('#/recon');
  const tTodo = await titleFor('#/recon/todo');
  const titleOk = tParty.h === '往来对账' && tTodo.h === '收付款待办' && tParty.t.indexOf('往来对账') === 0 && tTodo.t.indexOf('收付款待办') === 0;
  if (!titleOk) failed++;
  console.log((titleOk ? 'PASS' : 'FAIL') + '  recon-title-sync        ' + JSON.stringify({ party: tParty, todo: tTodo }));

  // 行为断言：记一笔键盘可收起、两保存按钮同高（UX-301）
  await send('Runtime.evaluate', { expression: `location.hash = '#/entry?type=expense&fresh=1'` });
  await sleep(220);
  const pad = await send('Runtime.evaluate', {
    expression: `(function(){var b=document.querySelector('[data-act="toggle-pad"]');if(b)b.click();var acts=Array.from(document.querySelectorAll('.pad-act .btn')).map(function(x){return x.offsetHeight;});return {kb:document.documentElement.getAttribute('data-kb'),label:(document.querySelector('.pad-toggle')||{}).textContent,acts:acts};})()`,
    returnByValue: true
  });
  const padV = pad.result.value || {};
  const padOk = padV.kb === 'off' && padV.label === '展开' && padV.acts.length === 2 && padV.acts[0] === padV.acts[1];
  if (!padOk) failed++;
  console.log((padOk ? 'PASS' : 'FAIL') + '  entry-pad-collapse      ' + JSON.stringify(padV));

  // 行为断言：账户/单价计数为「在用 N（共 M）」（Q11）
  await send('Runtime.evaluate', { expression: `location.hash = '#/profile'` });
  await sleep(220);
  const cnt = await send('Runtime.evaluate', {
    expression: `(function(){var t=Array.from(document.querySelectorAll('.arch .a-n')).map(function(x){return x.textContent.trim();});return {all:t,ok:t.filter(function(s){return /^在用 \\d+（共 \\d+）$/.test(s);}).length};})()`,
    returnByValue: true
  });
  const cntV = cnt.result.value || {};
  const cntOk = cntV.ok >= 2;
  if (!cntOk) failed++;
  console.log((cntOk ? 'PASS' : 'FAIL') + '  count-inuse-total       ' + JSON.stringify(cntV));

  // 行为断言：首页已取消 FAB（UX 请求）
  await send('Runtime.evaluate', { expression: `location.hash = '#/home'` });
  await sleep(250);
  const fab = await send('Runtime.evaluate', { expression: `!!document.querySelector('.fab')`, returnByValue: true });
  const fabV = { exists: !!fab.result.value };
  const fabOk = fabV.exists === false;
  if (!fabOk) failed++;
  console.log((fabOk ? 'PASS' : 'FAIL') + '  home-no-fab             ' + JSON.stringify(fabV));

  // 行为断言：流水汇总卡吸顶并收成细条（UX-308）
  await send('Runtime.evaluate', { expression: `GZ.go('ledger?month=2026-12', true)` });
  await sleep(400);
  const lgr = await send('Runtime.evaluate', {
    expression: `new Promise(function(r){var el=document.getElementById('lgr-sum');var h0=el?el.offsetHeight:0;window.scrollTo(0,650);setTimeout(function(){r({stuck:!!(el&&el.classList.contains('is-stuck')),h0:h0,h1:el?el.offsetHeight:0,sub:(document.querySelector('.lgr-sum .monthbar-2')?getComputedStyle(document.querySelector('.lgr-sum .monthbar-2')).display:'')});},350);})`,
    awaitPromise: true, returnByValue: true
  });
  const lgrV = lgr.result.value || {};
  const lgrOk = lgrV.stuck && lgrV.h1 < lgrV.h0 && lgrV.sub === 'none';
  if (!lgrOk) failed++;
  console.log((lgrOk ? 'PASS' : 'FAIL') + '  ledger-sum-sticky      ' + JSON.stringify(lgrV));

  // 行为断言：对账筛选收进一行（UX-309）
  await send('Runtime.evaluate', { expression: `location.hash = '#/recon'` });
  await sleep(250);
  const rcf = await send('Runtime.evaluate', {
    expression: `(function(){var b=document.querySelector('[data-act="filter-type"]');var card=b?b.closest('.card'):null;return {typeBtn:!!b,chips:card?card.querySelectorAll('.chips').length:0,h:card?Math.round(card.offsetHeight):0};})()`,
    returnByValue: true
  });
  const rcfV = rcf.result.value || {};
  const rcfOk = rcfV.typeBtn && rcfV.chips === 0 && rcfV.h > 0 && rcfV.h <= 90;
  if (!rcfOk) failed++;
  console.log((rcfOk ? 'PASS' : 'FAIL') + '  recon-filter-one-row   ' + JSON.stringify(rcfV));

  // 行为断言：项目卡高度 ≤150dp（Q2）
  await send('Runtime.evaluate', { expression: `location.hash = '#/projects'` });
  await sleep(250);
  const pj = await send('Runtime.evaluate', {
    expression: `(function(){var a=Array.from(document.querySelectorAll('.pj')).map(function(x){return Math.round(x.getBoundingClientRect().height);});return {n:a.length,max:Math.max.apply(null,a.concat([0]))};})()`,
    returnByValue: true
  });
  const pjV = pj.result.value || {};
  const pjOk = pjV.n > 0 && pjV.max <= 150;
  if (!pjOk) failed++;
  console.log((pjOk ? 'PASS' : 'FAIL') + '  project-card-150       ' + JSON.stringify(pjV));

  // 行为断言：首页页头压缩、流水筛选入口、结算进度与底栏、危险操作降权（UX-208/307/313/315/317）
  await send('Runtime.evaluate', { expression: `location.hash = '#/home'` });
  await sleep(250);
  const hd = await send('Runtime.evaluate', { expression: `({h:Math.round(document.querySelector('.top').offsetHeight),bar:Math.round(document.querySelector('.appbar').offsetHeight)})`, returnByValue: true });
  const hdV = hd.result.value || {};
  const hdOk = hdV.bar > 0 && hdV.bar <= 56;
  if (!hdOk) failed++;
  console.log((hdOk ? 'PASS' : 'FAIL') + '  home-header-56          ' + JSON.stringify(hdV));

  await send('Runtime.evaluate', { expression: `GZ.go('ledger', true)` });
  await sleep(300);
  const lgf = await send('Runtime.evaluate', {
    expression: `(function(){var b=document.querySelector('[data-act="ledger-filter"]');if(b)b.click();return new Promise(function(r){setTimeout(function(){r({btn:!!b,sheet:!!document.querySelector('#gz-sheet .gz-sheet'),noRange:!document.querySelector('.lgrange'),nav:document.querySelectorAll('.hdr-ic').length,text:(document.querySelector('.hdr-filter')||{}).textContent});},200);});})()`,
    awaitPromise: true, returnByValue: true
  });
  const lgfV = lgf.result.value || {};
  const lgfOk = lgfV.btn && lgfV.sheet && lgfV.noRange && lgfV.nav >= 2 && String(lgfV.text || '').indexOf('筛选') === 0;
  if (!lgfOk) failed++;
  console.log((lgfOk ? 'PASS' : 'FAIL') + '  ledger-project-filter   ' + JSON.stringify(lgfV));

  await send('Runtime.evaluate', { expression: `GZ.ui.closeSheet(); GZ.go('settlement/st1', true)` });
  await sleep(300);
  const stl = await send('Runtime.evaluate', {
    expression: `({prog:!!document.querySelector('.sc-prog .bar'),dock:Math.round((document.querySelector('.dock')||{offsetHeight:0}).offsetHeight)})`,
    returnByValue: true
  });
  const stlV = stl.result.value || {};
  const stlOk = stlV.prog && stlV.dock > 0 && stlV.dock <= 110;
  if (!stlOk) failed++;
  console.log((stlOk ? 'PASS' : 'FAIL') + '  settlement-progress     ' + JSON.stringify(stlV));

  await send('Runtime.evaluate', { expression: `GZ.go('txn/t16', true)` });
  await sleep(300);
  const del = await send('Runtime.evaluate', {
    expression: `(function(){var b=document.querySelector('[data-act="txn-del"]');var acts=Array.from(document.querySelectorAll('.actionbar .btn'));return {iconOnly:!!b&&!b.textContent.trim(),last:!!b&&acts[acts.length-1]===b};})()`,
    returnByValue: true
  });
  const delV = del.result.value || {};
  const delOk = delV.iconOnly && delV.last;
  if (!delOk) failed++;
  console.log((delOk ? 'PASS' : 'FAIL') + '  txn-delete-deemph       ' + JSON.stringify(delV));

  // 行为断言：流水行常驻「⋯」菜单（UX-319）
  await send('Runtime.evaluate', { expression: `GZ.go('ledger?month=2026-12', true)` });
  await sleep(300);
  const fm = await send('Runtime.evaluate', {
    expression: `(function(){var b=document.querySelector('[data-act="flow-more"]');if(!b)return {n:0};b.click();return new Promise(function(r){setTimeout(function(){var s=document.querySelector('#gz-sheet .gz-sheet');r({n:document.querySelectorAll('[data-act="flow-more"]').length,sheet:!!s,hasCopy:!!(s&&s.textContent.indexOf('复制为草稿')>=0)});},200);});})()`,
    awaitPromise: true, returnByValue: true
  });
  const fmV = fm.result.value || {};
  const fmOk = fmV.n > 0 && fmV.sheet && fmV.hasCopy;
  if (!fmOk) failed++;
  console.log((fmOk ? 'PASS' : 'FAIL') + '  flow-more-menu          ' + JSON.stringify(fmV));

  // 行为断言：新建项目草稿恢复（UX-318）
  await send('Runtime.evaluate', { expression: `GZ.ui.closeSheet(); localStorage.setItem('gz-pj-draft-v1', JSON.stringify({name:'草稿项目', 'f-name':'草稿项目'}))` });
  await send('Runtime.evaluate', { expression: `GZ.go('project-form/new', true)` });
  await sleep(300);
  const dr = await send('Runtime.evaluate', {
    expression: `(function(){var el=document.getElementById('f-name');var v=el?el.value:'';localStorage.removeItem('gz-pj-draft-v1');return {v:v};})()`,
    returnByValue: true
  });
  const drV = dr.result.value || {};
  const drOk = drV.v === '草稿项目';
  if (!drOk) failed++;
  console.log((drOk ? 'PASS' : 'FAIL') + '  project-draft-restore   ' + JSON.stringify(drV));

  // 行为断言：重复设置页收敛、导出页独立标题（UX-204/205）
  await send('Runtime.evaluate', { expression: `location.hash = '#/display-hub'` });
  await sleep(300);
  const hub = await send('Runtime.evaluate', {
    expression: `({hash:location.hash,title:(document.querySelector('h1')||{}).textContent})`,
    returnByValue: true
  });
  const hubV = hub.result.value || {};
  const hubOk = hubV.hash.indexOf('#/settings') >= 0 && hubV.title === '显示与提醒';
  if (!hubOk) failed++;
  console.log((hubOk ? 'PASS' : 'FAIL') + '  settings-consolidated   ' + JSON.stringify(hubV));

  await send('Runtime.evaluate', { expression: `GZ.go('export', true)` });
  await sleep(250);
  const ex = await send('Runtime.evaluate', { expression: `({title:(document.querySelector('h1')||{}).textContent})`, returnByValue: true });
  const exV = ex.result.value || {};
  const exOk = exV.title === '导出与分享';
  if (!exOk) failed++;
  console.log((exOk ? 'PASS' : 'FAIL') + '  export-title            ' + JSON.stringify(exV));

  // 行为断言：保存按钮进入「保存中」并防连点（UX-501）
  await send('Runtime.evaluate', { expression: `GZ.go('entry?type=expense&fresh=1', true)` });
  await sleep(250);
  const sv = await send('Runtime.evaluate', {
    expression: `(function(){document.querySelector('[data-quick="50000"]').click();var b=document.querySelector('[data-save]');b.click();return {label:b.textContent,off:b.hasAttribute('disabled'),cls:b.classList.contains('is-saving')};})()`,
    returnByValue: true
  });
  const svV = sv.result.value || {};
  const svOk = svV.label === '保存中…' && svV.off && svV.cls;
  if (!svOk) failed++;
  console.log((svOk ? 'PASS' : 'FAIL') + '  save-state              ' + JSON.stringify(svV));

  // 行为断言：导入备份出现分阶段进度（UX-502）
  await send('Runtime.evaluate', { expression: `GZ.go('export', true)` });
  await sleep(250);
  const imp = await send('Runtime.evaluate', {
    expression: `(function(){try{var p=GZ.ui.taskProgress('测试导入');p.set(50,'第二阶段');var g=document.getElementById('gz-progress');var ok=!g.hidden&&g.querySelector('.prg-p').textContent==='50%';p.done();return {ok:ok,hidden:g.hidden};}catch(e){return {err:String(e&&e.message||e)};}})()`,
    awaitPromise: true, returnByValue: true
  });
  const impV = imp.result.value || {};
  const pgOk = impV.ok === true && impV.hidden === true;
  if (!pgOk) failed++;
  console.log((pgOk ? 'PASS' : 'FAIL') + '  progress-overlay        ' + JSON.stringify(impV));

  // 行为断言：工种页只有一个新增入口（UX-203）
  await send('Runtime.evaluate', { expression: `GZ.go('trades', true)` });
  await sleep(250);
  const ad = await send('Runtime.evaluate', { expression: `({n:document.querySelectorAll('[data-act="add-trade"]').length})`, returnByValue: true });
  const adV = ad.result.value || {};
  const adOk = adV.n === 1;
  if (!adOk) failed++;
  console.log((adOk ? 'PASS' : 'FAIL') + '  single-add-entry        ' + JSON.stringify(adV));

  // 行为断言：二级页页头统一 52、选择框无内边框、分类行密度（UX-403/407/408）
  await send('Runtime.evaluate', { expression: `GZ.go('export', true)` });
  await sleep(250);
  const ph = await send('Runtime.evaluate', { expression: `({h:Math.round(document.querySelector('.top .appbar').offsetHeight)})`, returnByValue: true });
  const phV = ph.result.value || {};
  const phOk = phV.h === 52;
  if (!phOk) failed++;
  console.log((phOk ? 'PASS' : 'FAIL') + '  paper-header-52         ' + JSON.stringify(phV));

  await send('Runtime.evaluate', { expression: `GZ.go('memo-form', true)` });
  await sleep(250);
  const sel = await send('Runtime.evaluate', {
    expression: `(function(){var s=document.querySelector('.field-in select.inp');return {n:!!s,border:s?getComputedStyle(s).borderTopWidth:'-'};})()`,
    returnByValue: true
  });
  const selV = sel.result.value || {};
  const selOk = selV.n && selV.border === '0px';
  if (!selOk) failed++;
  console.log((selOk ? 'PASS' : 'FAIL') + '  select-single-border    ' + JSON.stringify(selV));

  await send('Runtime.evaluate', { expression: `GZ.go('categories', true)` });
  await sleep(250);
  const cr = await send('Runtime.evaluate', {
    expression: `(function(){var a=Array.from(document.querySelectorAll('.cat-row')).map(function(x){return Math.round(x.offsetHeight);});return {n:a.length,max:Math.max.apply(null,a.concat([0]))};})()`,
    returnByValue: true
  });
  const crV = cr.result.value || {};
  const crOk = crV.n > 0 && crV.max <= 54;
  if (!crOk) failed++;
  console.log((crOk ? 'PASS' : 'FAIL') + '  category-density        ' + JSON.stringify(crV));

  // 行为断言：金额正数用财务绿，深绿只做操作（UX-401）
  await send('Runtime.evaluate', { expression: `GZ.go('home', true)` });
  await sleep(250);
  const col = await send('Runtime.evaluate', {
    expression: `(function(){var p=document.querySelector('.plus');var k=document.querySelector('.stat--key');return {plus:p?getComputedStyle(p).color:'',keyBg:k?getComputedStyle(k).backgroundColor:'',brand:getComputedStyle(document.documentElement).getPropertyValue('--world-800').trim()};})()`,
    returnByValue: true
  });
  const colV = col.result.value || {};
  const colOk = !!colV.plus && colV.plus !== 'rgb(30, 74, 56)' && (!colV.keyBg || colV.keyBg !== 'rgb(30, 74, 56)');
  if (!colOk) failed++;
  console.log((colOk ? 'PASS' : 'FAIL') + '  money-color             ' + JSON.stringify(colV));

  // 行为断言：首页模块顺序（收支概览 → 今日三件事 → 现场记事 → 最近流水）
  await send('Runtime.evaluate', { expression: `GZ.go('home', true)` });
  await sleep(300);
  const ord = await send('Runtime.evaluate', {
    expression: `(function(){var h=document.querySelector('main').innerHTML;return {ov:h.indexOf('收支概览'),todo:h.indexOf('今日三件事'),memo:h.indexOf('现场记事'),recent:h.indexOf('最近收支流水')};})()`,
    returnByValue: true
  });
  const ordV = ord.result.value || {};
  const ordOk = ordV.ov >= 0 && ordV.ov < ordV.todo && ordV.todo < ordV.memo && ordV.memo < ordV.recent;
  if (!ordOk) failed++;
  console.log((ordOk ? 'PASS' : 'FAIL') + '  home-module-order       ' + JSON.stringify(ordV));

  // 行为断言：连续无流水月份合并（相邻空月最多 1 行）
  await send('Runtime.evaluate', { expression: `GZ.go('ledger?year=2026', true)` });
  await sleep(300);
  const eg = await send('Runtime.evaluate', {
    expression: `(function(){var rows=Array.from(document.querySelectorAll('.monthrow'));var run=0,max=0,empty=0;rows.forEach(function(r){if(r.classList.contains('is-empty')){run++;empty++;if(run>max)max=run;}else run=0;});return {rows:rows.length,empty:empty,maxRun:max,text:rows.filter(function(r){return r.classList.contains('is-empty');}).map(function(r){return r.textContent.trim();})};})()`,
    returnByValue: true
  });
  const egV = eg.result.value || {};
  const egOk = egV.maxRun <= 1 && egV.empty < 12;
  if (!egOk) failed++;
  console.log((egOk ? 'PASS' : 'FAIL') + '  empty-months-merged     ' + JSON.stringify(egV));

  // 行为断言：底栏改为「记事」，且首页 4 个快捷操作（UX 请求）
  await send('Runtime.evaluate', { expression: `GZ.go('memo', true)` });
  await sleep(300);
  const nav = await send('Runtime.evaluate', {
    expression: `(function(){var lbs=Array.from(document.querySelectorAll('.tab-lb')).map(function(x){return x.textContent;});var on=document.querySelector('.tab.on .tab-lb');return {lbs:lbs,on:on?on.textContent:''};})()`,
    returnByValue: true
  });
  const navV = nav.result.value || {};
  const navOk = navV.lbs.join('|') === '首页|记事|项目|对账|我的' && navV.on === '记事';
  if (!navOk) failed++;
  console.log((navOk ? 'PASS' : 'FAIL') + '  tabbar-memo             ' + JSON.stringify(navV));

  await send('Runtime.evaluate', { expression: `GZ.go('home', true)` });
  await sleep(300);
  const qa = await send('Runtime.evaluate', {
    expression: `(function(){
      var a=Array.from(document.querySelectorAll('.quick .qbtn'));
      function isDark(el){var m=(getComputedStyle(el).backgroundColor.match(/\\d+/g)||[]).map(Number);return m.length>2&&m[0]<70&&m[1]<95&&m[2]<75;}
      return {n:a.length,primary:a.filter(function(x){return x.classList.contains('qbtn--primary');}).length,
        dark:a.filter(isDark).length,hrefs:a.map(function(x){return x.getAttribute('href');}),
        titles:a.map(function(x){return x.querySelector('.qt').textContent;}),
        h:a[0]?a[0].offsetHeight:0,icons:a.map(function(x){return !!x.querySelector('.qi .ic')||!!x.querySelector('.qi svg');})};
    })()`,
    returnByValue: true
  });
  const qaV = qa.result.value || {};
  const qaOk = qaV.n === 4 && qaV.primary === 0 && qaV.dark === 0 && qaV.h >= 56
    && (qaV.icons || []).every(Boolean)
    && (qaV.titles || []).join('|') === '记一笔支出|记一笔收入|记一笔结算|记一笔记事'
    && (qaV.hrefs || []).join('|') === '#/entry?type=expense|#/entry?type=income|#/settlement-form/new|#/memo-form';
  if (!qaOk) failed++;
  console.log((qaOk ? 'PASS' : 'FAIL') + '  home-quick-4            ' + JSON.stringify(qaV));

  // 行为断言：流水图表（年视图柱图 / 月视图环形图）
  await send('Runtime.evaluate', { expression: `GZ.go('ledger?year=2026', true)` });
  await sleep(350);
  const chY = await send('Runtime.evaluate', {
    expression: `({cols:!!document.querySelector('.chart--cols'),bars:document.querySelectorAll('.chart--cols rect').length,ax:Array.from(document.querySelectorAll('.chart--cols .chart-ax')).map(function(x){return x.textContent}).join('|')})`,
    returnByValue: true
  });
  const chYV = chY.result.value || {};
  const chYOk = chYV.cols && chYV.bars > 0 && chYV.ax.indexOf('undefined') < 0 && chYV.ax.indexOf('月') >= 0;
  if (!chYOk) failed++;
  console.log((chYOk ? 'PASS' : 'FAIL') + '  ledger-chart-year       ' + JSON.stringify(chYV));

  await send('Runtime.evaluate', { expression: `GZ.go('ledger?month=2026-12', true)` });
  await sleep(350);
  const chM = await send('Runtime.evaluate', {
    expression: `({donut:!!document.querySelector('.chart--donut'),on:(document.querySelector('.tab.on .tab-lb')||{}).textContent,labels:Array.from(document.querySelectorAll('.chart--donut .chart-lg-lb')).map(function(x){return x.textContent}).join('|')})`,
    returnByValue: true
  });
  const chMV = chM.result.value || {};
  const chMOk = chMV.donut === true && chMV.on === '首页' && chMV.labels.length > 2;
  if (!chMOk) failed++;
  console.log((chMOk ? 'PASS' : 'FAIL') + '  ledger-chart-month      ' + JSON.stringify(chMV));

  // 行为断言：结算单批量导入导出页（模板 13 列、入口、无底栏）
  await send('Runtime.evaluate', { expression: `GZ.go('settlement-io', true)` });
  await sleep(300);
  const io = await send('Runtime.evaluate', {
    expression: `(function(){
      var cols=Array.from(document.querySelectorAll('.io-col .io-k')).map(function(x){return x.textContent.replace(/(必填|可空)$/,'');});
      var acts=Array.from(document.querySelectorAll('[data-act^="stl-"]')).map(function(b){return b.getAttribute('data-act')+':'+(b.getAttribute('data-arg')||'');});
      return {cols:cols.length,match:cols.join('|')===GZ.stlIO.TITLES.join('|'),
        file:!!document.getElementById('stl-file'),gtab:document.querySelectorAll('.gtab').length,
        acts:acts.join(','),fields:document.querySelectorAll('.io-fields').length};
    })()`,
    returnByValue: true
  });
  const ioV = io.result.value || {};
  const ioOk = ioV.cols === 13 && ioV.match && ioV.file && ioV.gtab === 0 && ioV.fields === 1
    && ioV.acts.indexOf('stl-tpl:xlsx') >= 0 && ioV.acts.indexOf('stl-import:') >= 0
    && ioV.acts.indexOf('stl-export:xlsx:all') >= 0;
  if (!ioOk) failed++;
  console.log((ioOk ? 'PASS' : 'FAIL') + '  stl-io-page             ' + JSON.stringify(ioV));

  // 行为断言：导入校验（正常归组 + 逐行报错 + 表头缺失 + 调整重复）
  const stlIo = await send('Runtime.evaluate', {
    expression: `(function(){
      var db=GZ.store.get();
      var p=db.projects.filter(function(x){return !x.deleted_at;})[0];
      var party=db.parties.filter(function(x){return !x.deleted_at&&x.active!==0&&x.type!=='OWNER';})[0];
      var head=GZ.stlIO.TITLES.slice();
      var ok=GZ.stlIO.parse([head,
        ['JS-T-0001',p.name,party.name,'2026-12-01','',0,'3 层','墙砖铺贴','㎡',10,100,1000,''],
        ['JS-T-0001','','','','','','3 层','地砖铺贴','㎡',5,200,1000,'']]);
      var bad=GZ.stlIO.parse([head,
        ['',p.name,'查无此人','2026-12-01','',0,'','墙砖','㎡',10,100,1000,''],
        ['',p.name,party.name,'2026-12-01','',0,'','地砖','㎡','十',100,1000,''],
        ['',p.name,party.name,'2026-12-01','',0,'','找平','㎡',2,100,300,''],
        ['',p.name,party.name,'2026-02-30','',0,'','踢脚','m',2,100,200,'']]);
      var hdr=GZ.stlIO.parse([['结算单号','项目'],['','']]);
      var adj=GZ.stlIO.parse([head,
        ['JS-T-0002',p.name,party.name,'2026-12-01','',5,'','墙砖','㎡',1,100,100,''],
        ['JS-T-0002','','','','',8,'','地砖','㎡',1,100,100,'']]);
      return {okG:ok.groups.length,okL:ok.okRows,okE:ok.errors.length,
        badE:bad.errors.length,badMsg:bad.errors.map(function(e){return e.msg;}).join(' / '),
        hdrE:hdr.headerErrors.length,hdrMsg:(hdr.headerErrors[0]||''),
        adjE:adj.errors.length,adjMsg:(adj.errors[0]||{}).msg||''};
    })()`,
    returnByValue: true
  });
  const stlIoV = stlIo.result.value || {};
  const stlIoOk = stlIoV.okG === 1 && stlIoV.okL === 2 && stlIoV.okE === 0
    && stlIoV.badE >= 4 && stlIoV.badMsg.indexOf('结算对象') >= 0 && stlIoV.badMsg.indexOf('数量') >= 0
    && stlIoV.badMsg.indexOf('小计') >= 0 && stlIoV.badMsg.indexOf('日期') >= 0
    && stlIoV.hdrE === 1 && stlIoV.hdrMsg.indexOf('表头不符合模板') >= 0
    && stlIoV.adjE >= 1 && stlIoV.adjMsg.indexOf('调整') >= 0;
  if (!stlIoOk) failed++;
  console.log((stlIoOk ? 'PASS' : 'FAIL') + '  stl-io-validate         ' + JSON.stringify(stlIoV));

  // 行为断言：模板可读回、导出可再导入（草稿覆盖）、已确认单拒绝覆盖
  const rt = await send('Runtime.evaluate', {
    expression: `(function(){
      var tpl=GZ.xlsx.read(GZ.xlsx.build(GZ.stlIO.templateSheets()));
      var db=GZ.store.get();
      var p=db.projects.filter(function(x){return !x.deleted_at;})[0];
      var party=db.parties.filter(function(x){return !x.deleted_at&&x.active!==0&&x.type!=='OWNER';})[0];
      var head=GZ.stlIO.TITLES.slice();
      var parsed=GZ.stlIO.parse([head,
        ['JS-T-9001',p.name,party.name,'2026-12-05','批量导入测试',0,'3 层','墙砖铺贴','㎡',4,250,1000,''],
        ['JS-T-9001','','','','','','3 层','地砖铺贴','㎡',2,300,600,'']]);
      var out=GZ.stlIO.apply(parsed);
      var st=GZ.store.stl(out.ids[0]);
      var again=GZ.stlIO.parse(GZ.stlIO.buildRows());
      var mine=again.groups.filter(function(g){return g.serial===st.serial_no;})[0]||null;
      var confirmed=db.settlements.filter(function(s){return !s.deleted_at&&s.status==='CONFIRMED';})[0];
      var guard='';
      if(confirmed){
        var cp=GZ.store.proj(confirmed.project_id),cpa=GZ.store.party(confirmed.party_id);
        var g2=GZ.stlIO.parse([head,[GZ.stlIO.serialOf(confirmed),cp?cp.name:'',cpa?cpa.name:'',confirmed.issued_on,'',0,'','项','项',1,1,1,'']]);
        guard=(g2.errors[0]||{}).msg||'no-error';
      }
      return {sheet:tpl.sheet,tplRows:tpl.rows.length,tplCols:(tpl.rows[0]||[]).length,
        created:out.created,updated:out.updated,lines:out.lines,total:st?st.total_cents:0,status:st?st.status:'',
        expRows:again.totalRows,mine:!!mine,mineMode:mine?mine.mode:'',guard:guard};
    })()`,
    returnByValue: true
  });
  const rtV = rt.result.value || {};
  const rtOk = rtV.sheet === '结算单' && rtV.tplRows === 1 && rtV.tplCols === 13
    && rtV.created === 1 && rtV.lines === 2 && rtV.total === 160000 && rtV.status === 'DRAFT'
    && rtV.expRows >= 2 && rtV.mine === true && rtV.mineMode === 'update'
    && rtV.guard.indexOf('不能导入覆盖') >= 0;
  if (!rtOk) failed++;
  console.log((rtOk ? 'PASS' : 'FAIL') + '  stl-io-roundtrip        ' + JSON.stringify(rtV));

  // 行为断言：事项到点，App 开着也弹层提醒（不依赖系统通知）
  await send('Runtime.evaluate', { expression: `GZ.go('memo', true)` });
  await sleep(250);
  const memoWatch = await send('Runtime.evaluate', {
    expression: `new Promise(function(res){
      var m=GZ.memo.insert({text:'到点提醒测试事项', remind_ms:Date.now()+450});
      setTimeout(function(){
        var sh=document.getElementById('gz-sheet');
        var open=!!(sh && !sh.hidden);
        var t=(document.querySelector('#gz-sheet .gz-sheet h3')||{}).textContent||'';
        var body=((document.querySelector('#gz-sheet .memo-ring')||{}).textContent||'');
        if(open){var b=document.querySelector('[data-sheet-act="ok"]'); if(b)b.click();}
        GZ.memo.remove(m.id);
        res({open:open,title:t,body:body,watch:!!GZ.memo.nextDue()});
      }, 1200);
    })`,
    awaitPromise: true, returnByValue: true
  });
  const memoV = memoWatch.result.value || {};
  const memoOk = memoV.open === true && memoV.title === '事项到点' && memoV.body.indexOf('到点提醒测试事项') >= 0;
  if (!memoOk) failed++;
  console.log((memoOk ? 'PASS' : 'FAIL') + '  memo-remind-inapp       ' + JSON.stringify(memoV));

  // 行为断言：事项页不再常驻通知权限提示（只在打开提醒/保存时弹系统框）
  const noNag = await send('Runtime.evaluate', {
    expression: `(function(){
      var m=GZ.memo.insert({text:'不常驻提示验证', remind_ms:Date.now()+3600000});
      GZ.go('memo/'+m.id, true);
      return new Promise(function(res){ setTimeout(function(){
        var t=document.body.textContent||'';
        var bad=/系统通知未开启|系统通知被关闭|通知已开启|精确提醒未授权|测试提醒|提醒守护未开/.test(t);
        GZ.memo.remove(m.id);
        res({detailNag:bad});
      }, 260); });
    })()`,
    awaitPromise: true, returnByValue: true
  });
  const noNagV = noNag.result.value || {};
  const noNagOk = noNagV.detailNag === false;
  if (!noNagOk) failed++;
  console.log((noNagOk ? 'PASS' : 'FAIL') + '  memo-no-permission-nag  ' + JSON.stringify(noNagV));

  // 行为断言：对账页标签旁有结算单直达按钮
  await send('Runtime.evaluate', { expression: `GZ.go('recon', true)` });
  await sleep(250);
  const stlEntry = await send('Runtime.evaluate', {
    expression: `(function(){
      var a=document.querySelector('.rc-segrow a.rc-shortcut');
      var seg=document.querySelector('.rc-segrow .seg');
      return {has:!!a,href:a?a.getAttribute('href'):'',label:a?a.textContent.trim():'',sameRow:!!(a&&seg&&Math.abs(a.getBoundingClientRect().top-seg.getBoundingClientRect().top)<4)};
    })()`,
    returnByValue: true
  });
  const stlEntryV = stlEntry.result.value || {};
  const stlEntryOk = stlEntryV.has && stlEntryV.href === '#/settlements' && stlEntryV.label.indexOf('结算单') >= 0 && stlEntryV.sameRow;
  if (!stlEntryOk) failed++;
  console.log((stlEntryOk ? 'PASS' : 'FAIL') + '  settlements-entry       ' + JSON.stringify(stlEntryV));

  // 行为断言：结算单列表的数量与三种筛选（项目 / 工人 / 状态）
  const stlList = await send('Runtime.evaluate', {
    expression: `(function(){
      var db=GZ.store.get();
      var sup=db.parties.filter(function(p){return !p.deleted_at&&p.type==='SUPPLIER';})[0];
      var pj2=db.projects.filter(function(p){return !p.deleted_at;})[1];
      var extraLines=[];
      if(sup&&pj2){
        db.settlements.push({id:'test-sup',project_id:pj2.id,party_id:sup.id,title:'结算单',subtotal_cents:200000,adjustment_cents:0,total_cents:200000,status:'DRAFT',issued_on:'2026-12-12',note:'测试',deleted_at:null,serial_no:'JS-TEST-SUP'});
        db.settlementLines.push({id:'test-sup-l1',settlement_id:'test-sup',seq:1,zone:'现场',name:'材料',unit:'项',qty_milli:1000,unit_price_cents:200000,amount_cents:200000,note:'',visible:true,price_item_id:null});
        db.txns.push({id:'test-sup-pay',type:'EXPENSE',amount_cents:200000,occurred_on:'2026-12-12',category_id:'c1',account_id:'a1',project_id:pj2.id,party_id:sup.id,settlement_id:'test-sup',deleted_at:null,created_at:'2026-12-12',settle_state:'SETTLED',counted_in_balance:1});
      }
      var all=GZ.domain.settlementList().filter(function(v){return v.status!=='VOID';});
      var worker=all.filter(function(v){var p=GZ.store.party(v.party_id);return p&&p.type==='WORKER';}).length;
      var pj1=all.filter(function(v){return v.project_id==='pj1';}).length;
      var unpaid=all.filter(function(v){return v.unpaid>0&&v.status!=='DRAFT';}).length;
      var paid=all.filter(function(v){return v.unpaid<=0;}).length;
      var drafts=all.filter(function(v){return v.status==='DRAFT';}).length;
      GZ.go('settlements', true);
      var n0=document.querySelectorAll('.accrow').length;
      var sum0=(document.querySelector('.card .t11')||{}).textContent||'';
      GZ.go('settlements?type=WORKER', true);
      var n1=document.querySelectorAll('.accrow').length;
      GZ.go('settlements?project=pj1', true);
      var n2=document.querySelectorAll('.accrow').length;
      GZ.go('settlements?status=unpaid', true);
      var n3=document.querySelectorAll('.accrow').length;
      GZ.go('settlements?status=paid', true);
      var n4=document.querySelectorAll('.accrow').length;
      GZ.go('settlements?status=draft', true);
      var n5=document.querySelectorAll('.accrow').length;
      var chips=document.querySelectorAll('.chip').length;
      db.settlements=db.settlements.filter(function(x){return x.id!=='test-sup';});
      db.settlementLines=db.settlementLines.filter(function(x){return x.settlement_id!=='test-sup';});
      db.txns=db.txns.filter(function(x){return x.id!=='test-sup-pay';});
      return {total:all.length,worker:worker,pj1:pj1,unpaid:unpaid,paid:paid,drafts:drafts,n0:n0,n1:n1,n2:n2,n3:n3,n4:n4,n5:n5,chips:chips,sum:sum0};
    })()`,
    returnByValue: true
  });
  const stlListV = stlList.result.value || {};
  const cap = n => Math.min(30, n);
  const stlListOk = stlListV.total === 3 && stlListV.worker === 2 && stlListV.pj1 === 2
    && stlListV.unpaid === 1 && stlListV.paid === 1 && stlListV.drafts === 2
    && stlListV.n0 === 3 && stlListV.n1 === 2 && stlListV.n2 === 2
    && stlListV.n3 === 1 && stlListV.n4 === 1 && stlListV.n5 === 2
    && stlListV.chips >= 4 && String(stlListV.sum).indexOf('待付') >= 0
    && String(stlListV.sum).indexOf('草稿') >= 0;
  if (!stlListOk) failed++;
  console.log((stlListOk ? 'PASS' : 'FAIL') + '  settlements-filter      ' + JSON.stringify(stlListV));

  // 行为断言：结算单按月分组 + 长按/右滑快捷动作（付款 / 确认）
  const gestSetup = await send('Runtime.evaluate', {
    expression: `(function(){
      var db=GZ.store.get();
      var p=db.projects[0], party=db.parties.filter(function(x){return x.type==='WORKER';})[0];
      function mk(id,date,total,status){
        db.settlements.push({id:id,project_id:p.id,party_id:party.id,title:'结算单',subtotal_cents:total,adjustment_cents:0,total_cents:total,status:status,issued_on:date,note:'',deleted_at:null,serial_no:'JS-'+id});
        db.settlementLines.push({id:id+'-l',settlement_id:id,seq:1,zone:'现场',name:'项',unit:'项',qty_milli:1000,unit_price_cents:total,amount_cents:total,note:'',visible:true,price_item_id:null});
      }
      mk('act-draft','2026-12-12',50000,'DRAFT');
      mk('act-conf','2026-11-05',100000,'CONFIRMED');
      GZ.go('settlements', true);
      return {months:Array.from(document.querySelectorAll('.stl-month')).map(function(d){
          var s=d.querySelector('summary');
          return {m:d.getAttribute('data-m'),open:d.open,t:s?s.textContent.replace(/\s+/g,' ').trim():''};
        }),
        hasDraft:!!document.querySelector('.accrow[data-arg="act-draft"]'),
        hasConf:!!document.querySelector('.accrow[data-arg="act-conf"]')};
    })()`,
    returnByValue: true
  });
  const draftRowExpr = `document.querySelector('.accrow[data-arg="act-draft"]')`;
  const confRowExpr = `document.querySelector('.accrow[data-arg="act-conf"]')`;
  const pressExpr = n => `(function(){var r=${n};if(!r)return 'no-row';r.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:120,clientY:300,pointerType:'touch',isPrimary:true}));return 'ok';})()`;
  const swipeExpr = n => `(function(){var r=${n};if(!r)return 'no-row';r.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:100,clientY:300,pointerType:'touch',isPrimary:true}));r.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:186,clientY:302,pointerType:'touch',isPrimary:true}));return 'ok';})()`;
  const readSheetExpr = `(function(){var el=document.getElementById('gz-sheet');var open=!!(el&&!el.hidden);var t=((document.querySelector('#gz-sheet .gz-sheet')||{}).textContent||'');GZ.ui.closeSheet();return {open:open,text:t};})()`;

  await sleep(120);
  await send('Runtime.evaluate', { expression: pressExpr(draftRowExpr), returnByValue: true });
  await sleep(700);
  const longRes = await send('Runtime.evaluate', { expression: readSheetExpr, returnByValue: true });
  const longV = longRes.result.value || {};
  await send('Runtime.evaluate', { expression: swipeExpr(confRowExpr), returnByValue: true });
  await sleep(220);
  const swipeRes = await send('Runtime.evaluate', { expression: readSheetExpr, returnByValue: true });
  const swipeV = swipeRes.result.value || {};

  /* 长按 → 确认这条草稿，验证动作真的落库 */
  await send('Runtime.evaluate', { expression: pressExpr(draftRowExpr), returnByValue: true });
  await sleep(700);
  await send('Runtime.evaluate', { expression: `(function(){var b=document.querySelector('[data-sheet-act="confirm"]');if(b)b.click();return !!b;})()`, returnByValue: true });
  await sleep(260);
  await send('Runtime.evaluate', { expression: `(function(){var b=document.querySelector('[data-sheet-act="yes"]');if(b)b.click();return !!b;})()`, returnByValue: true });
  await sleep(420);
  const gestDone = await send('Runtime.evaluate', {
    expression: `(function(){
      var db=GZ.store.get();
      var status=GZ.store.stl('act-draft')?GZ.store.stl('act-draft').status:'gone';
      db.settlements=db.settlements.filter(function(x){return x.id!=='act-draft'&&x.id!=='act-conf';});
      db.settlementLines=db.settlementLines.filter(function(x){return x.settlement_id!=='act-draft'&&x.settlement_id!=='act-conf';});
      GZ.go('settlements', true);
      return {status:status};
    })()`,
    returnByValue: true
  });
  const gestSetupV = gestSetup.result.value || {};
  const gestV = {
    months: gestSetupV.months || [],
    hasDraft: gestSetupV.hasDraft, hasConf: gestSetupV.hasConf,
    longOpen: longV.open, longHasConfirm: String(longV.text || '').indexOf('确认结算单') >= 0,
    swipeOpen: swipeV.open, swipeHasPay: String(swipeV.text || '').indexOf('继续付款') >= 0,
    status: (gestDone.result.value || {}).status
  };
  const monthsOk = gestV.months.length >= 2
    && gestV.months.some(function (m) { return m.m === '2026-12' && m.t.indexOf('张') >= 0; })
    && gestV.months.some(function (m) { return m.m === '2026-11'; });
  const gestOk = monthsOk && gestV.hasDraft && gestV.hasConf
    && gestV.longOpen && gestV.longHasConfirm && gestV.swipeOpen && gestV.swipeHasPay
    && gestV.status === 'CONFIRMED';
  if (!gestOk) failed++;
  console.log((gestOk ? 'PASS' : 'FAIL') + '  settlements-gesture     ' + JSON.stringify(gestV));

  ws.close(); chrome.kill();
  console.log('\n' + (failed ? failed + ' 项失败' : '全部通过：' + routes.length + ' 条路由 + 快速金额 + 40 项行为'));
  process.exit(failed ? 1 : 0);
})();
