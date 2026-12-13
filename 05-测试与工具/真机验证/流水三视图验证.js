/* GZ-RB-029 流水三视图真机验证（CDP over adb forward）
   用法：node 流水三视图验证.js [--shot-dir <目录>]
   覆盖：默认全年按月汇总、点月进入月度明细、月/年翻页、
        自定义日期范围（系统日期选择器）、范围汇总与筛选、空区间空态。 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const PORT = 9222;
const ADB = process.env.ADB_PATH || [
  path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  'C:\\Android\\platform-tools\\adb.exe'
].find(p => { try { return p && fs.existsSync(p); } catch (e) { return false; } }) || 'adb';
function adb(args) { return execFileSync(ADB, args, { encoding: 'utf8', timeout: 60000 }).trim(); }
const PKG = 'com.gongzhang.app';
const shotDir = (() => {
  const i = process.argv.indexOf('--shot-dir');
  return i > 0 ? process.argv[i + 1] : path.join(__dirname, '截图-流水');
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
  await sleep(wait || 700);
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

async function main() {
  const list = await httpJSON('/json');
  const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url));
  if (!page) throw new Error('没有可调试的页面，先启动 App 并 adb forward');
  ws = new WebSocketImpl(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', e => {
    const m = JSON.parse(typeof e.data === 'string' ? e.data : e.data.toString());
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(JSON.stringify(m.params.exceptionDetails || {}));
    }
  });
  await send('Runtime.enable');
  await send('Page.enable');

  console.log('\n== 准备：重置到种子账本 ==');
  await ev("try{sessionStorage.clear()}catch(e){};GZ.store.reset();GZ.store.save();return 1");
  await sleep(500);
  const meta = JSON.parse(await ev(
    "var d=GZ.store.get();var ds=d.txns.filter(function(t){return !t.deleted_at}).map(function(t){return t.occurred_on}).sort();" +
    "return JSON.stringify({today:GZ.store.today(),first:ds[0],last:ds[ds.length-1],n:ds.length})"));
  ok(meta.n === 20, 'P0.1 种子 20 笔流水', meta.n);
  ok(!!meta.today, 'P0.2 账本时点可取', meta.today);
  const curYear = meta.today.slice(0, 4);
  const lastDay = meta.last;

  console.log('\n== L1 默认进入全年视图 ==');
  {
    await go('ledger', 900);
    const o = JSON.parse(await ev(
      "var segs=document.querySelectorAll('.seg-i--on');" +
      "var t=document.body.innerText||'';" +
      "return JSON.stringify({on:segs.length?segs[0].textContent.trim():''," +
      "rows:document.querySelectorAll('.monthrow').length," +
      "emptyRows:document.querySelectorAll('.monthrow.is-empty').length," +
      "hasYearSummary:t.indexOf('年全年总汇')>=0," +
      "hasPrompt:t.indexOf('点月份进入该月明细')>=0," +
      "hasChips:document.querySelectorAll('.chip').length," +
      "hash:location.hash})"));
    ok(o.on === '全年', 'L1.1 默认高亮「全年」', o.on);
    ok(o.rows === 12, 'L1.2 列出 12 个月汇总行', 'rows=' + o.rows);
    ok(o.emptyRows >= 1, 'L1.3 无流水的月份淡化显示', 'empty=' + o.emptyRows);
    ok(o.hasYearSummary, 'L1.4 显示年度汇总卡');
    ok(o.hasPrompt, 'L1.5 提示可点月份进入明细');
    ok(o.hasChips === 0, 'L1.6 全年视图不显示类型筛选（避免口径混淆）', 'chips=' + o.hasChips);
    ok(/\/ledger/.test(o.hash) && o.hash.indexOf('month=') < 0, 'L1.7 URL 无 month 参数', o.hash);
    await shot('L1-全年视图');
  }

  console.log('\n== L2 点某月进入月度明细 ==');
  {
    /* 取最后一笔流水所在月：有数据、必然可验证 */
    const lastYM = lastDay.slice(0, 7);
    await go('ledger?month=' + lastYM, 900);
    const o = JSON.parse(await ev(
      "var segs=document.querySelectorAll('.seg-i--on');var t=document.body.innerText||'';" +
      "return JSON.stringify({on:segs.length?segs[0].textContent.trim():''," +
      "days:document.querySelectorAll('.daygrp').length," +
      "flows:document.querySelectorAll('.gz-swipe').length," +
      "chips:document.querySelectorAll('.chip').length," +
      "hasMonthSum:t.indexOf('当月收支总汇')>=0," +
      "lbl:(document.querySelector('.lgrange .lbl')||{}).textContent||''})"));
    ok(o.on === '按月', 'L2.1 高亮「按月」', o.on);
    ok(o.days >= 1, 'L2.2 按日分组渲染', 'days=' + o.days);
    ok(o.flows >= 1, 'L2.3 渲染流水行', 'flows=' + o.flows);
    ok(o.hasMonthSum, 'L2.4 显示当月收支总汇');
    ok(o.chips >= 5, 'L2.5 月度视图提供类型筛选', 'chips=' + o.chips);
    ok(o.lbl.indexOf('月') >= 0, 'L2.6 范围条显示月份', o.lbl);
    await shot('L2-月度视图');

    /* 从全年列表点月份应等价 */
    await go('ledger', 800);
    const jumped = await ev(
      "var a=document.querySelectorAll('.monthrow')[0];if(!a)return '';" +
      "var href=a.getAttribute('href');location.hash=href.replace(/^#/,'');GZ.render();return href");
    await sleep(700);
    const after = JSON.parse(await ev("return JSON.stringify({hash:location.hash,segs:document.querySelectorAll('.seg-i--on')[0].textContent.trim()})"));
    ok(/month=/.test(after.hash) && after.segs === '按月', 'L2.7 点月份行进入该月明细', after.hash);
  }

  console.log('\n== L3 月份翻页 ==');
  {
    const yms = await ev("var a=[].slice.call(document.querySelectorAll('.monthrow'));return a.length");
    await go('ledger?month=' + lastDay.slice(0, 7), 800);
    const prevHref = await ev("var a=document.querySelector('.lgrange a[aria-label=\"上一月\"]');return a?a.getAttribute('href'):''");
    ok(!!prevHref, 'L3.1 有「上一月」入口', prevHref);
    if (prevHref) {
      await go(prevHref.replace(/^#\//, ''), 700);
      const m2 = await ev("return (document.querySelector('.lgrange .lbl')||{}).textContent||''");
      ok(m2.indexOf('月') >= 0, 'L3.2 翻到上一个月', m2);
    }
  }

  console.log('\n== L4 自定义日期范围（系统日期选择器） ==');
  {
    await go('ledger', 800);
    await ev("var b=document.querySelector('[data-act=\"pick-range\"]');if(b)b.click();return 1");
    await sleep(600);
    const form = JSON.parse(await ev(
      "return JSON.stringify({hasFrom:!!document.getElementById('rg-from')," +
      "hasTo:!!document.getElementById('rg-to')," +
      "type1:(document.getElementById('rg-from')||{}).type||''," +
      "type2:(document.getElementById('rg-to')||{}).type||''})"));
    ok(form.hasFrom && form.hasTo, 'L4.1 弹层含起止日期输入');
    ok(form.type1 === 'date' && form.type2 === 'date', 'L4.2 输入类型为 date（调起系统日期选择器）', form.type1 + '/' + form.type2);
    await shot('L4-日期选择弹层');

    /* 用最后一笔流水当天做区间：应恰好 1 天、笔数与该日一致 */
    const dayCount = await ev(
      "return GZ.store.get().txns.filter(function(t){return !t.deleted_at && t.occurred_on==='" + lastDay + "'}).length");
    await ev("document.getElementById('rg-from').value='" + lastDay + "';" +
      "document.getElementById('rg-to').value='" + lastDay + "';" +
      "var b=document.querySelector('[data-sheet-act=\"apply\"]');if(b)b.click();return 1");
    await sleep(1000);
    const r = JSON.parse(await ev(
      "var segs=document.querySelectorAll('.seg-i--on');var t=document.body.innerText||'';" +
      "return JSON.stringify({on:segs.length?segs[0].textContent.trim():''," +
      "hash:location.hash,days:document.querySelectorAll('.daygrp').length," +
      "flows:document.querySelectorAll('.gz-swipe').length," +
      "hasRangeSum:t.indexOf('所选区间收支')>=0," +
      "lbl:(document.querySelector('.lgrange .lbl')||{}).textContent||''})"));
    ok(r.on === '自定义', 'L4.3 高亮「自定义」', r.on);
    ok(/from=/.test(r.hash) && /to=/.test(r.hash), 'L4.4 URL 带 from/to', r.hash);
    ok(r.hasRangeSum, 'L4.5 显示所选区间收支汇总');
    ok(r.days === 1, 'L4.6 单日区间只有 1 个日分组', 'days=' + r.days);
    ok(r.flows === dayCount, 'L4.7 单日区间笔数与该日一致', r.flows + ' vs ' + dayCount);
    ok(r.lbl.indexOf('月') >= 0 && r.lbl.indexOf('日') >= 0, 'L4.8 范围条显示起止日期', r.lbl);
    await shot('L4-日期范围视图');
  }

  console.log('\n== L5 范围汇总与月汇总口径一致 ==');
  {
    const ym = lastDay.slice(0, 7);
    const o = JSON.parse(await ev(
      "var a=GZ.domain.rangeSummary('" + ym + "-01','" + ym + "-31');" +
      "var b=GZ.domain.monthSummary('" + ym + "');" +
      "return JSON.stringify({ri:a.income,re:a.expense,rn:a.net,mi:b.income,me:b.expense,mn:b.net})"));
    ok(o.ri === o.mi && o.re === o.me && o.rn === o.mn, 'L5.1 整月范围 = 月度汇总',
      o.ri + '/' + o.mi + ' · ' + o.re + '/' + o.me);

    /* 范围内类型筛选应生效 */
    await go('ledger?from=' + ym + '-01&to=' + ym + '-31', 900);
    const before = await ev("return document.querySelectorAll('.gz-swipe').length");
    await ev("var c=document.querySelector('[href*=\"filter=expense\"]');if(c)c.click();return 1");
    await sleep(800);
    const after = JSON.parse(await ev(
      "var t=document.body.innerText||'';return JSON.stringify({n:document.querySelectorAll('.gz-swipe').length," +
      "on:!!document.querySelector('.chip--on')})"));
    ok(after.n <= before && after.n > 0, 'L5.2 范围视图内「支出」筛选生效', before + ' → ' + after.n);
    ok(after.on, 'L5.3 筛选 chip 高亮');
  }

  console.log('\n== L6 空区间空态 ==');
  {
    const future = await ev("return GZ.addDays(GZ.store.today(), 3)");
    await go('ledger?from=' + future + '&to=' + future, 900);
    const o = JSON.parse(await ev(
      "var t=document.body.innerText||'';" +
      "return JSON.stringify({hasEmpty:t.indexOf('这段日期没有流水')>=0,state:document.documentElement.getAttribute('data-state')})"));
    ok(o.hasEmpty, 'L6.1 空区间显示空态文案');
    ok(o.state === 'empty', 'L6.2 页面 state=empty', o.state);
    await shot('L6-空区间');
  }

  console.log('\n== L7 回到全年 ==');
  {
    await go('ledger?from=' + lastDay + '&to=' + lastDay, 800);
    await ev(
      "var b=[].slice.call(document.querySelectorAll('.lgrange a'))" +
      ".filter(function(x){return (x.textContent||'').indexOf('回到全年')>=0})[0];" +
      "if(b)b.click();return 1");
    await sleep(900);
    const o = JSON.parse(await ev(
      "var segs=document.querySelectorAll('.seg-i--on');return JSON.stringify({on:segs.length?segs[0].textContent.trim():''," +
      "rows:document.querySelectorAll('.monthrow').length})"));
    ok(o.on === '全年', 'L7.1 「回到全年」返回全年视图', o.on);
    ok(o.rows === 12, 'L7.2 月份行恢复 12 个', o.rows);
  }

  console.log('\n== L8 崩溃与 JS 错误扫描 ==');
  {
    function countInLog(pattern, extraArgs) {
      try {
        /* GZ-RB-031：Android 17 的 adbd 会把 shell 命令写进主缓冲区，
           命令文本含 grep 模式会自匹配；排除 adbd 行并要求完整包名。 */
        const head = (extraArgs && extraArgs.length ? extraArgs : ['logcat -d']).join(' ');
        const cmd = head + " | grep -v ' adbd ' | grep -c '" + pattern.replace(/'/g, "") + "'";
        const r = execFileSync(ADB, ['shell', cmd], { encoding: 'utf8', timeout: 60000 }).trim();
        const n = parseInt(r, 10);
        return isNaN(n) ? 0 : n;
      } catch (e) { return 0; }
    }
    /* GZ-RB-030：按 Process: 包名过滤，避免把系统进程的历史崩溃算到本应用头上 */
    ok(countInLog('Process: com.gongzhang.app, PID:') === 0, 'L8.1 本应用无 FATAL EXCEPTION');
    ok(countInLog('ANR in com.gongzhang.app') === 0, 'L8.2 无 ANR');
    ok(consoleErrors.length === 0, 'L8.3 无 WebView JS 异常', consoleErrors.length);
    if (consoleErrors.length) consoleErrors.slice(0, 3).forEach(e => console.log('    ' + e.slice(0, 200)));
    await go('home', 400);
  }

  const pass = results.filter(r => r.pass).length;
  const fail = results.filter(r => !r.pass).length;
  console.log('\n== 汇总 ==');
  console.log('通过 ' + pass + ' / ' + results.length + '，失败 ' + fail);
  fs.writeFileSync(path.join(__dirname, '流水测试结果.json'), JSON.stringify({
    device: (() => {
      try {
        return {
          model: adb(['shell', 'getprop', 'ro.product.model']),
          android: adb(['shell', 'getprop', 'ro.build.version.release']),
          sdk: adb(['shell', 'getprop', 'ro.build.version.sdk'])
        };
      } catch (e) { return {}; }
    })(),
    total: results.length, pass, fail, results, consoleErrors, at: new Date().toISOString()
  }, null, 2));
  console.log('结果已写入 流水测试结果.json');
  ws.close();
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error('执行失败：' + e.message); process.exit(1); });
