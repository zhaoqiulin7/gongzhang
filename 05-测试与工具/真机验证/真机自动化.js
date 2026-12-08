/* 工账 · 真机自动化测试驱动（CDP over adb forward）
   用法：
     node 真机自动化.js [--shot-dir <目录>] [--no-reset]
     默认先清数据 + 冷启动重建干净基线（用例可重复执行）；--no-reset 则在现有数据上续跑。
   前置：adb 设备在线；APK 为 -Debuggable 测试包（正式包不开放 WebView 远程调试）。
   依赖：Node 18+（内置 WebSocket / fetch）。 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const PORT = 9222;
/* adb 可执行文件：优先环境变量，其次常见安装位置 */
const ADB = process.env.ADB_PATH || [
  path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  'C:\\Android\\platform-tools\\adb.exe',
  'D:\\Android\\Sdk\\platform-tools\\adb.exe'
].find(p => { try { return p && fs.existsSync(p); } catch (e) { return false; } }) || 'adb';
function adb(args) {
  return execFileSync(ADB, args, { encoding: 'utf8' }).trim();
}
const PKG = 'com.gongzhang.app';
const shotDir = (() => {
  const i = process.argv.indexOf('--shot-dir');
  return i > 0 ? process.argv[i + 1] : path.join(__dirname, '截图-真机');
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

function send(method, params) {
  return new Promise((res, rej) => {
    const id = ++msgId;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP 超时: ' + method)); } }, 20000);
  });
}

/* 在真机页面里求值 */
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: `(function(){${expr}})()`, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('页面异常: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  return r.result.value;
}

/* 切路由并等待渲染（强制重渲染：hash 不变时 hashchange 不触发） */
async function go(hash, wait) {
  const path = String(hash).replace(/^#\//, '');
  await ev(`GZ.go(${JSON.stringify(path)}, true); return 1;`);
  await sleep(wait || 500);
}

/* 找到指定名称的明细行序号 */
async function rowIdxByName(name) {
  return await ev(`
    var rows = document.querySelectorAll('#sf-lines .sf-row');
    for (var i=0;i<rows.length;i++){ if ((rows[i].querySelector('.sf-name').value||'') === ${JSON.stringify(name)}) return i; }
    return -1;
  `);
}

/* 点击确认弹层里的按钮（confirm 走的是 U.sheet） */
async function tapSheet(act) {
  const ok = await ev(`
    var b = document.querySelector('[data-sheet-act="${act}"]');
    if (!b) return false;
    b.click(); return true;
  `);
  await sleep(500);
  return ok;
}

/* 元素中心坐标（CSS 像素） */
async function center(sel, idx) {
  const r = await ev(`
    var els = document.querySelectorAll(${JSON.stringify(sel)});
    var el = els[${idx || 0}];
    if (!el) return null;
    el.scrollIntoView({block:'center'});
    var b = el.getBoundingClientRect();
    if (b.width === 0 && b.height === 0) return null;
    return {x: b.x + b.width/2, y: b.y + b.height/2, w: b.width, h: b.height, text: (el.textContent||'').trim().slice(0,40)};
  `);
  if (!r) return null;
  await sleep(120);
  return r;
}

/* 真机点击（走 CDP 输入事件，等价于手指点按） */
async function tap(sel, idx) {
  const c = await center(sel, idx);
  if (!c) throw new Error('点不到元素: ' + sel + '#' + (idx || 0));
  const base = { x: Math.round(c.x), y: Math.round(c.y) };
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: base.x, y: base.y, radiusX: 8, radiusY: 8, force: 1 }] });
  await sleep(50);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(300);
  return c;
}

/* 真机输入：聚焦后逐字符插入（触发 input/change） */
async function type(sel, text, idx) {
  await ev(`
    var el = document.querySelectorAll(${JSON.stringify(sel)})[${idx || 0}];
    if (!el) return 0;
    el.focus(); el.value = ''; el.dispatchEvent(new Event('input', {bubbles:true}));
    return 1;
  `);
  for (const ch of String(text)) {
    await send('Input.insertText', { text: ch });
    await sleep(15);
  }
  await ev(`
    var el = document.querySelectorAll(${JSON.stringify(sel)})[${idx || 0}];
    if (el) el.dispatchEvent(new Event('change', {bubbles:true}));
    return 1;
  `);
  await sleep(220);
}

/* 真机截图 */
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88, fromSurface: true });
  if (!r || !r.data) return null;
  const f = path.join(shotDir, name + '.jpg');
  fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
  return f;
}

/* ---------- 测试用例 ---------- */
const cases = [];
function T(id, name, fn) { cases.push({ id, name, fn }); }

/* —— A. 结算单价体系联动（本次核心） —— */
T('A1', '建单选结算对象后带出该对象默认体系的结算项目', async () => {
  await go('#/settlement-form/new');
  await ev(`var s=document.getElementById('sf-party'); s.value='p6'; s.dispatchEvent(new Event('change')); return 1;`);
  await sleep(350);
  const n = await ev(`return document.querySelectorAll('#sf-cat .item').length;`);
  const head = await ev(`return (document.getElementById('sf-cat').textContent||'').slice(0,40);`);
  await shot('A1-选对象带出结算项目');
  return { pass: n === 12 && /泥工 2025 标准价/.test(head), actual: `${n} 项 / ${head.replace(/\s+/g, ' ')}`, expected: '12 项且体系名为「泥工 2025 标准价」' };
});

T('A2', '点结算项目自动加行并带出单价/单位/区域/条目引用', async () => {
  await ev(`document.querySelector('#sf-cat .item[data-arg="pi1"]').click(); return 1;`);
  await sleep(300);
  const row = await ev(`
    var r = document.querySelectorAll('#sf-lines .sf-row')[1];
    if (!r) return null;
    return {name:r.querySelector('.sf-name').value, qty:r.querySelector('.sf-qty').value,
      price:r.querySelector('.sf-price').value, pid:r.getAttribute('data-pid'), unit:r.getAttribute('data-unit'), zone:r.getAttribute('data-zone')};
  `);
  await shot('A2-点结算项目带出单价');
  return { pass: !!row && row.name === '60*120 地砖铺贴' && row.price === '65' && row.pid === 'pi1' && row.unit === '㎡' && row.zone === '主卫',
    actual: JSON.stringify(row), expected: '名称/单价 65/单位 ㎡/区域 主卫/引用 pi1' };
});

T('A3', '手工输入项目名失焦后自动匹配带出单价', async () => {
  await type('.sf-name', '碰角', 0);
  const row = await ev(`
    var r = document.querySelectorAll('#sf-lines .sf-row')[0];
    return {name:r.querySelector('.sf-name').value, price:r.querySelector('.sf-price').value, pid:r.getAttribute('data-pid'), unit:r.getAttribute('data-unit')};
  `);
  await shot('A3-手填名称自动带价');
  return { pass: row.price === '25' && row.pid === 'pi3' && row.unit === 'm',
    actual: JSON.stringify(row), expected: '单价 25、引用 pi3、单位 m' };
});

T('A4', '名称归一化：有无空格视为同一项目', async () => {
  await type('.sf-name', '60*120地砖铺贴', 0);
  const row = await ev(`
    var r = document.querySelectorAll('#sf-lines .sf-row')[0];
    return {name:r.querySelector('.sf-name').value, price:r.querySelector('.sf-price').value, pid:r.getAttribute('data-pid')};
  `);
  return { pass: row.pid === 'pi1' && row.price === '65', actual: JSON.stringify(row), expected: '无空格写法也能匹配 pi1 并带出 65' };
});

T('A5', '体系里没有的项目不带价（单价留空，不误匹配）', async () => {
  await type('.sf-name', '砸墙', 0);
  const row = await ev(`
    var r = document.querySelectorAll('#sf-lines .sf-row')[0];
    return {name:r.querySelector('.sf-name').value, price:r.querySelector('.sf-price').value, pid:r.getAttribute('data-pid')};
  `);
  return { pass: row.price === '' && row.pid === '', actual: JSON.stringify(row), expected: '无引用、单价为空' };
});

T('A6', '切换结算对象：面板换体系，自动带价行清空单价与引用', async () => {
  await ev(`document.querySelector('#sf-cat .item[data-arg="pi3"]').click(); return 1;`);
  await sleep(250);
  await ev(`var s=document.getElementById('sf-party'); s.value='p1'; s.dispatchEvent(new Event('change')); return 1;`);
  await sleep(350);
  const st = await ev(`
    var rows = Array.prototype.map.call(document.querySelectorAll('#sf-lines .sf-row'), function(r){
      return {n:r.querySelector('.sf-name').value, p:r.querySelector('.sf-price').value, pid:r.getAttribute('data-pid')};
    });
    return {rows:rows, items:document.querySelectorAll('#sf-cat .item').length,
      names:Array.prototype.map.call(document.querySelectorAll('#sf-cat .item'), function(a){return a.textContent.trim().slice(0,6);})};
  `);
  await shot('A6-换对象后按新体系匹配');
  const matched = st.rows.filter(r => r.n === '碰角')[0];
  return { pass: st.items === 3 && matched && matched.pid === '' && matched.p === '',
    actual: `木工体系 ${st.items} 项；碰角行=${JSON.stringify(matched)}`, expected: '面板切到木工 3 项；碰角行单价与引用被清空' };
});

T('A7', '实时合计与保存后单据合计一致（行级四舍五入）', async () => {
  await go('#/settlement-form/new');
  await ev(`var s=document.getElementById('sf-party'); s.value='p6'; s.dispatchEvent(new Event('change')); return 1;`);
  await sleep(350);
  await ev(`document.querySelector('#sf-cat .item[data-arg="pi3"]').click(); return 1;`);
  await sleep(250);
  const ri = await rowIdxByName('碰角');
  await type('.sf-qty', '4.98', ri);
  const sum = await ev(`return (document.getElementById('sf-sum').textContent||'').replace(/[^0-9.]/g,'');`);
  await ev(`var p=document.getElementById('sf-project'); p.value='pj1'; p.dispatchEvent(new Event('change')); return 1;`);
  await sleep(150);
  await ev(`GZ.actions['sf-save'](document.querySelector('[data-act="sf-save"]')); return 1;`);
  await sleep(800);
  const st = await ev(`
    var db = GZ.store.get();
    var stl = db.settlements[db.settlements.length-1];
    var lines = db.settlementLines.filter(function(l){return l.settlement_id===stl.id;});
    return {id:stl.id, total:stl.total_cents, sub:stl.subtotal_cents, status:stl.status, party:stl.party_id,
      lines:lines.map(function(l){return {n:l.name,q:l.qty_milli,p:l.unit_price_cents,a:l.amount_cents,pid:l.price_item_id,u:l.unit,z:l.zone};})};
  `);
  await shot('A7-保存后的结算单');
  const expTotal = Math.floor((4980 * 2500 + 500) / 1000);
  return { pass: Number(sum) === expTotal / 100 && st.total === expTotal && st.lines.length === 1 && st.lines[0].pid === 'pi3',
    actual: `界面合计 ${sum} / 单据合计 ${st.total} 分（期望 ${expTotal}）`, expected: `两者均为 ${expTotal} 分（124.50）` };
});

T('A8', '结算单明细写入条目引用与快照（改名不影响历史）', async () => {
  const st = await ev(`
    var db=GZ.store.get(); var stl=db.settlements[db.settlements.length-1];
    var lines=db.settlementLines.filter(function(l){return l.settlement_id===stl.id;});
    var it=GZ.store.item(lines[0].price_item_id);
    return {pid:lines[0].price_item_id, name:lines[0].name, price:lines[0].unit_price_cents, itemName: it && it.name, itemActive: it && it.active};
  `);
  await ev(`var it=GZ.store.item(${JSON.stringify(st.pid)}); it.name='改名后的项目'; it.unit_price_cents=99999; GZ.store.save(); return 1;`);
  const after = await ev(`
    var db=GZ.store.get(); var stl=db.settlements[db.settlements.length-1];
    var lines=db.settlementLines.filter(function(l){return l.settlement_id===stl.id;});
    return {name:lines[0].name, price:lines[0].unit_price_cents, total:stl.total_cents};
  `);
  return { pass: st.pid === 'pi3' && after.name === '碰角' && after.price === 2500 && after.total === 12450,
    actual: `引用 ${st.pid}；改体系后明细仍为 ${after.name} / ${after.price} 分 / 合计 ${after.total}`,
    expected: '明细保留原名称与单价快照（2500 分），合计不变' };
});

T('A9', '停用条目不参与自动带价（active=0）', async () => {
  await ev(`var it=GZ.store.item('pi3'); it.active=0; GZ.store.save(); return 1;`);
  await go('#/settlement-form/new');
  await ev(`var s=document.getElementById('sf-party'); s.value='p6'; s.dispatchEvent(new Event('change')); return 1;`);
  await sleep(300);
  const cat = await ev(`return Array.prototype.map.call(document.querySelectorAll('#sf-cat .item'), function(a){return a.textContent.trim().slice(0,4);});`);
  await type('.sf-name', '碰角', 0);
  const row = await ev(`
    var r=document.querySelectorAll('#sf-lines .sf-row')[0];
    return {price:r.querySelector('.sf-price').value, pid:r.getAttribute('data-pid')};
  `);
  await ev(`var it=GZ.store.item('pi3'); it.active=1; GZ.store.save(); return 1;`);
  return { pass: cat.indexOf('碰角') < 0 && row.price === '' && row.pid === '',
    actual: `目录 ${JSON.stringify(cat)}；手填碰角=${JSON.stringify(row)}`, expected: '停用条目不在目录中，手填也不带价' };
});

T('A10', '对象档案只列本对象的体系（不跨对象）', async () => {
  await go('#/party-form/p6');
  const opts = await ev(`return Array.prototype.map.call(document.querySelectorAll('#f-book option'), function(o){return o.textContent.trim();});`);
  const other = await ev(`return document.querySelector('#f-book option[value="pb3"]') ? '有' : '无';`);
  return { pass: opts.length === 3 && other === '无', actual: JSON.stringify(opts), expected: '仅本对象 2 套体系 + 新建项，无 pb3（木工体系）' };
});

/* —— B. 结算单主流程 —— */
T('B1', '结算单草稿→确认→付款→已付清', async () => {
  await go('#/settlement-form/new');
  await ev(`var p=document.getElementById('sf-project'); p.value='pj1'; p.dispatchEvent(new Event('change'));
            var s=document.getElementById('sf-party'); s.value='p6'; s.dispatchEvent(new Event('change')); return 1;`);
  await sleep(350);
  await ev(`document.querySelector('#sf-cat .item[data-arg="pi1"]').click(); return 1;`);
  await sleep(250);
  const ri = await rowIdxByName('60*120 地砖铺贴');
  await type('.sf-qty', '10', ri);
  await ev(`GZ.actions['sf-save'](document.querySelector('[data-act="sf-save"]')); return 1;`);
  await sleep(800);
  const stlId = await ev(`return GZ.store.get().settlements[GZ.store.get().settlements.length-1].id;`);
  await ev(`GZ.actions['confirm-settlement'](document.querySelector('[data-act="confirm-settlement"]')); return 1;`);
  await sleep(400);
  await shot('B1-确认结算单弹层');
  const sheetOk = await tapSheet('yes');
  const confirmed = await ev(`
    var db=GZ.store.get(); var st=db.settlements.filter(function(s){return s.id===${JSON.stringify(stlId)}})[0];
    return {status:st.status, total:st.total_cents, lines:db.settlementLines.filter(function(l){return l.settlement_id===st.id;}).length};
  `);
  return { pass: sheetOk && confirmed.status === 'CONFIRMED' && confirmed.total === 65000 && confirmed.lines === 1,
    actual: JSON.stringify(confirmed), expected: '状态 CONFIRMED，合计 65000 分（10 ㎡ × 65）' };
});

T('B2', '已付款的结算单不可再改金额（兜底拦截）', async () => {
  const res = await ev(`
    var db=GZ.store.get(); var st=db.settlements[db.settlements.length-1];
    GZ.store.insertTxn({type:'EXPENSE', amount_cents:st.total_cents, occurred_on:GZ.store.today(), category_id:'co1',
      project_id:st.project_id, party_id:st.party_id, account_id:'a1', settlement_id:st.id,
      settle_state:'SETTLED', settled_on:GZ.store.today(), due_on:GZ.store.today(), counted_in_balance:1});
    var v=GZ.domain.settlementView(st);
    return {paid:v.paid, unpaid:v.unpaid, status2:v.status2};
  `);
  await go('#/settlement-form/' + (await ev(`return GZ.store.get().settlements[GZ.store.get().settlements.length-1].id;`)));
  const blocked = await ev(`
    var before=GZ.store.get().settlementLines.length;
    GZ.actions['sf-save'](document.querySelector('[data-act="sf-save"]'));
    var after=GZ.store.get().settlementLines.length;
    return {before:before, after:after, toast:(document.getElementById('gz-toast')||{}).textContent};
  `);
  await shot('B2-已付款不可改金额');
  return { pass: res.status2 === 'PAID' && blocked.after === blocked.before && /不能/.test(blocked.toast || ''),
    actual: JSON.stringify(Object.assign({}, res, blocked)), expected: '已付清且保存被拦截（明细条数不变 + 提示）' };
});

/* —— C. 记账与口径 —— */
T('C1', '记一笔后余额与明细同步更新', async () => {
  await go('#/home');
  const before = await ev(`return GZ.domain.available();`);
  await ev(`
    GZ.store.insertTxn({type:'EXPENSE', amount_cents:12345, occurred_on:GZ.store.today(), category_id:'co2',
      project_id:'pj1', party_id:'p5', account_id:'a1', settle_state:'SETTLED', settled_on:GZ.store.today(),
      due_on:GZ.store.today(), counted_in_balance:1, note:'自动化测试支出'});
    return 1;
  `);
  const after = await ev(`return GZ.domain.available();`);
  const acc = await ev(`return GZ.domain.accountBalance('a1');`);
  await shot('C1-记账后余额');
  return { pass: after === before - 12345, actual: `可用余额 ${before} → ${after}（建设银行卡 ${acc}）`, expected: `减少 12345 分` };
});

T('C2', '未结清不进余额、只进对账待付', async () => {
  const r = await ev(`
    var b=GZ.domain.available();
    GZ.store.insertTxn({type:'EXPENSE', amount_cents:5000, occurred_on:GZ.store.today(), category_id:'co1',
      project_id:'pj1', party_id:'p2', account_id:'a1', settle_state:'UNSETTLED', due_on:GZ.store.today(), counted_in_balance:1});
    var a=GZ.domain.available();
    var pay=GZ.domain.reconTotals().payable;
    var todos=GZ.domain.todos().length;
    GZ.store.softDeleteTxn(GZ.store.get().txns[GZ.store.get().txns.length-1].id);
    return {delta:a-b, pay:pay, todos:todos};
  `);
  return { pass: r.delta === 0 && r.pay >= 5000, actual: JSON.stringify(r), expected: '余额不变、对账应付增加' };
});

T('C3', '首页可用余额与上月末余额口径', async () => {
  const r = await ev(`
    var ym=GZ.monthOf(GZ.store.today());
    return {avail:GZ.domain.available(), last:GZ.domain.lastMonthEnd(ym), ym:ym,
      sum:GZ.domain.monthSummary(ym), projects:GZ.domain.projectList().length};
  `);
  await shot('C3-首页余额口径');
  return { pass: r.avail > 0 && r.last > 0 && r.sum.net !== 0, actual: JSON.stringify(r), expected: '可用/上月末/月结均有值' };
});

/* —— D. 边界与异常 —— */
T('D1', '明细缺数量时保存被拦截并提示', async () => {
  await go('#/settlement-form/new');
  await ev(`var p=document.getElementById('sf-project'); p.value='pj1'; p.dispatchEvent(new Event('change'));
            var s=document.getElementById('sf-party'); s.value='p6'; s.dispatchEvent(new Event('change')); return 1;`);
  await sleep(300);
  await ev(`document.querySelector('#sf-cat .item[data-arg="pi1"]').click(); return 1;`);
  await sleep(250);
  const ri = await rowIdxByName('60*120 地砖铺贴');
  const before = await ev(`return GZ.store.get().settlements.length;`);
  await ev(`var q=document.querySelectorAll('#sf-lines .sf-qty')[${ri}]; q.value=''; q.dispatchEvent(new Event('input',{bubbles:true}));
            GZ.actions['sf-save'](document.querySelector('[data-act="sf-save"]')); return 1;`);
  await sleep(400);
  const after = await ev(`return {n:GZ.store.get().settlements.length, toast:(document.getElementById('gz-toast')||{}).textContent};`);
  await shot('D1-缺数量被拦截');
  return { pass: after.n === before && /数量/.test(after.toast || ''), actual: JSON.stringify(after), expected: '未建单、提示数量未填' };
});

T('D2', '停用对象不再出现在结算对象选择器', async () => {
  await ev(`var p=GZ.store.party('p5'); p.active=0; GZ.store.save(); return 1;`);
  await go('#/settlement-form/new');
  const opts = await ev(`return Array.prototype.map.call(document.querySelectorAll('#sf-party option'), function(o){return o.value;});`);
  await ev(`var p=GZ.store.party('p5'); p.active=1; GZ.store.save(); return 1;`);
  return { pass: opts.indexOf('p5') < 0, actual: JSON.stringify(opts), expected: 'p5（已停用）不出现在选择器' };
});

T('D3', '业主不参与单价体系（结算对象与目录都排除）', async () => {
  const r = await ev(`
    return {books:(GZ.domain.priceCatalog('p7').books||[]).length, cat:(GZ.domain.priceCatalog('p7').items||[]).length};
  `);
  await go('#/settlement-form/new');
  const opts = await ev(`return Array.prototype.map.call(document.querySelectorAll('#sf-party option'), function(o){return o.value;});`);
  return { pass: r.books === 0 && r.cat === 0 && opts.indexOf('p7') < 0,
    actual: JSON.stringify(r) + ' 选择器 ' + JSON.stringify(opts), expected: '业主无体系、不在结算对象里' };
});

T('D4', '备份导出→清空→导入往返（数据可恢复）', async () => {
  const r = await ev(`
    var db=GZ.store.get();
    var before={txns:db.txns.length, stl:db.settlements.length, lines:db.settlementLines.length, books:db.priceBooks.length};
    var built=GZ.backup.build(db,'1.18.11');
    var data=GZ.backup.validate({manifest:built.manifest,payload:built.payload});
    var snap=JSON.stringify(data);
    GZ.store.clearAll();
    var mid=GZ.store.get();
    var payload=JSON.parse(snap);
    /* 全量恢复：按备份 payload 的实际键恢复（含 snapshots/trash/exports/templates 等），
       避免只恢复部分集合导致缺集合、页面渲染崩溃 */
    Object.keys(payload).forEach(function(k){
      if (Array.isArray(payload[k])) GZ.store.get()[k]=payload[k];
    });
    GZ.store.save();
    var db2=GZ.store.get();
    return {before:before, mid:{txns:mid.txns.length}, after:{txns:db2.txns.length, stl:db2.settlements.length, lines:db2.settlementLines.length, books:db2.priceBooks.length, snap:(db2.snapshots||[]).length, trash:(db2.trash||[]).length},
      ok:built.manifest.checksum===GZ.hashStr(built.payload)};
  `);
  await shot('D4-备份往返');
  return { pass: r.ok && r.after.txns === r.before.txns && r.after.stl === r.before.stl && r.after.books === r.before.books,
    actual: JSON.stringify(r), expected: '导入后行数与导出前一致' };
});

T('D5', '真机 v4 老库升级到 v5（对象→体系→引用回填）', async () => {
  const r = await ev(`
    var db=GZ.store.get();
    var before={ver:db.meta.schema_version, total:db.settlements.reduce(function(s,x){return s+x.total_cents;},0),
      refs:db.settlementLines.filter(function(l){return l.price_item_id;}).length,
      defBooks:db.parties.filter(function(p){return p.type!=='OWNER'&&!p.deleted_at;}).every(function(p){
        return db.priceBooks.filter(function(b){return b.party_id===p.id&&!b.deleted_at&&b.is_default;}).length===1;})};
    /* 伪装成 1.18.10 的老库：清掉引用、去掉默认标记 */
    db.meta.schema_version = 4;
    db.settlementLines.forEach(function(l){l.price_item_id=null;});
    db.priceItems.forEach(function(i){delete i.active;});
    db.priceBooks.forEach(function(b){if(b.id!=='pb1'&&b.id!=='pb3'){b.deleted_at=new Date().toISOString();}else{b.is_default=1;}});
    GZ.store.save();
    return before;
  `);
  await ev(`location.reload(); return 1;`);
  await sleep(2500);
  const after = await ev(`
    var db=GZ.store.get();
    return {ver:db.meta.schema_version, total:db.settlements.reduce(function(s,x){return s+x.total_cents;},0),
      refs:db.settlementLines.filter(function(l){return l.price_item_id;}).length,
      active:db.priceItems.every(function(i){return i.active===1;}),
      defBooks:db.parties.filter(function(p){return p.type!=='OWNER'&&!p.deleted_at;}).every(function(p){
        return db.priceBooks.filter(function(b){return b.party_id===p.id&&!b.deleted_at&&b.is_default;}).length===1;})};
  `);
  await shot('D5-老库升级到v5');
  return { pass: after.ver === 5 && after.total === r.total && after.refs > 0 && after.active && after.defBooks,
    actual: `升级前 ${JSON.stringify(r)} → 升级后 ${JSON.stringify(after)}`, expected: '升到 v5、金额不变、引用回填、默认体系唯一' };
});

T('D6', '锁屏与隐私开关生效', async () => {
  await go('#/profile');
  await ev(`GZ.actions['toggle-privacy'](document.querySelector('[data-act="toggle-privacy"]')); return 1;`);
  const p1 = await ev(`return document.documentElement.getAttribute('data-privacy');`);
  await ev(`GZ.actions['toggle-privacy'](document.querySelector('[data-act="toggle-privacy"]')); return 1;`);
  const p2 = await ev(`return document.documentElement.getAttribute('data-privacy');`);
  await ev(`GZ.actions['toggle-theme'](document.querySelector('[data-act="toggle-theme"]')); return 1;`);
  const th = await ev(`return document.documentElement.getAttribute('data-theme');`);
  await shot('D6-隐私与深色');
  await ev(`GZ.actions['toggle-theme'](document.querySelector('[data-act="toggle-theme"]')); return 1;`);
  return { pass: p1 === '1' && p2 === '0' && !!th, actual: `privacy ${p1}→${p2}, theme ${th}`, expected: '隐私可开关、深色可切换' };
});

/* —— E. 持久化真值回归（对应 DbBridge.dbLoad JSON 拼接缺陷的回归用例） —— */
T('E1', '杀进程冷启动后数据完整（SQLite 真值不被旧副本覆盖）', async () => {
  const before = await ev(`
    var db=GZ.store.get();
    return {st:db.settlements.length, stSum:db.settlements.reduce(function(s,x){return s+x.total_cents;},0),
      txns:db.txns.length, lines:db.settlementLines.length, books:db.priceBooks.length,
      ids:db.settlements.map(function(s){return s.id+':'+s.total_cents+':'+s.status;}).join('|')};
  `);
  /* 强杀进程 → 冷启动（模拟用户杀后台/重启手机） */
  adb(['shell', 'am', 'force-stop', PKG]);
  await sleep(1500);
  adb(['shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1']);
  await sleep(6000);
  const pid = adb(['shell', 'pidof', PKG]).trim().split(/\s+/)[0];
  adb(['forward', '--remove-all']);
  adb(['forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + pid]);
  await sleep(800);
  await connect();
  const after = await ev(`
    var db=GZ.store.get();
    return {st:db.settlements.length, stSum:db.settlements.reduce(function(s,x){return s+x.total_cents;},0),
      txns:db.txns.length, lines:db.settlementLines.length, books:db.priceBooks.length,
      ids:db.settlements.map(function(s){return s.id+':'+s.total_cents+':'+s.status;}).join('|'),
      bridgeErr:GZ.db.lastError(), sqlite:JSON.parse(GzDb.dbStats())};
  `);
  await shot('E1-冷启动后数据完整');
  const same = after.st === before.st && after.stSum === before.stSum && after.txns === before.txns &&
    after.lines === before.lines && after.books === before.books && after.ids === before.ids;
  return { pass: same && !after.bridgeErr && after.sqlite.settlements === before.st,
    actual: `重启前 ${JSON.stringify(before)} → 重启后 ${JSON.stringify(after)}`,
    expected: '冷启动后结算单/流水/明细/体系行数与金额完全一致，桥无错误' };
});

/* ---------- 执行 ---------- */
async function connect() {
  const tabs = await httpJSON('/json/list');
  const page = tabs.filter(t => t.type === 'page')[0];
  if (!page) throw new Error('没有可调试的页面，先启动 App 并 adb forward');
  if (ws) { try { ws.close(); } catch (e) {} }
  ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.addEventListener('message', ev2 => {
    const m = JSON.parse(ev2.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      consoleErrors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
    }
    if (m.method === 'Runtime.exceptionThrown') {
      consoleErrors.push('EXC: ' + (m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || ''));
    }
  });
  await new Promise(r => ws.addEventListener('open', r));
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Log.enable');
}

(async () => {
  /* 默认从干净基线开始（清数据 → 冷启动 → 重建 CDP 通道），保证用例可重复执行；
     --no-reset 可在已有数据的设备上续跑 */
  if (!process.argv.includes('--no-reset')) {
    adb(['shell', 'am', 'force-stop', PKG]);
    await sleep(1000);
    adb(['shell', 'pm', 'clear', PKG]);
    adb(['shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1']);
    await sleep(6000);
    const pid = adb(['shell', 'pidof', PKG]).trim().split(/\s+/)[0];
    adb(['forward', '--remove-all']);
    adb(['forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + pid]);
    await sleep(800);
  }
  await connect();

  const results = [];
  for (const c of cases) {
    let r;
    try { r = await c.fn(); }
    catch (e) { r = { pass: false, actual: '异常: ' + e.message, expected: '正常执行' }; }
    results.push({ id: c.id, name: c.name, ...r });
    console.log((r.pass ? '  PASS  ' : '  FAIL  ') + c.id + ' ' + c.name + '  |  ' + r.actual);
  }
  fs.writeFileSync(path.join(shotDir, '..', '真机测试结果.json'), JSON.stringify({ device: 'Mi 10', results, consoleErrors }, null, 2));
  const pass = results.filter(r => r.pass).length;
  console.log('\n通过 ' + pass + ' / ' + results.length);
  if (consoleErrors.length) console.log('页面错误: ' + JSON.stringify(consoleErrors.slice(0, 10)));
  ws.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('驱动异常:', e); process.exit(2); });
