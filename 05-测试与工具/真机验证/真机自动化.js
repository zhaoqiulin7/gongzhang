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
    var built=GZ.backup.build(db,GZ.VERSION);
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

T('D5', '真机 v4 老库升级到当前版本（v5 体系/引用回填 + v6 合同编号与负责人回填）', async () => {
  const r = await ev(`
    var db=GZ.store.get();
    var before={ver:db.meta.schema_version, total:db.settlements.reduce(function(s,x){return s+x.total_cents;},0),
      refs:db.settlementLines.filter(function(l){return l.price_item_id;}).length,
      defBooks:db.parties.filter(function(p){return p.type!=='OWNER'&&!p.deleted_at;}).every(function(p){
        return db.priceBooks.filter(function(b){return b.party_id===p.id&&!b.deleted_at&&b.is_default;}).length===1;})};
    /* 伪装成 1.18.10 的老库：清掉引用、去掉默认标记，并清掉 v6 新增字段 */
    db.meta.schema_version = 4;
    db.settlementLines.forEach(function(l){l.price_item_id=null;});
    db.priceItems.forEach(function(i){delete i.active;});
    db.priceBooks.forEach(function(b){if(b.id!=='pb1'&&b.id!=='pb3'){b.deleted_at=new Date().toISOString();}else{b.is_default=1;}});
    db.projects.forEach(function(p){delete p.contract_no; delete p.manager_party_id;});
    GZ.store.save();
    return before;
  `);
  await ev(`location.reload(); return 1;`);
  await sleep(2500);
  const after = await ev(`
    var db=GZ.store.get();
    var nos = db.projects.map(function(p){return p.contract_no;});
    return {ver:db.meta.schema_version, total:db.settlements.reduce(function(s,x){return s+x.total_cents;},0),
      refs:db.settlementLines.filter(function(l){return l.price_item_id;}).length,
      active:db.priceItems.every(function(i){return i.active===1;}),
      defBooks:db.parties.filter(function(p){return p.type!=='OWNER'&&!p.deleted_at;}).every(function(p){
        return db.priceBooks.filter(function(b){return b.party_id===p.id&&!b.deleted_at&&b.is_default;}).length===1;}),
      allContract: nos.length>0 && nos.every(function(v){return !!v && /^GZ-\\d{4}-\\d{2}$/.test(v);}),
      contractUnique: nos.filter(function(v){return !!v;}).length === new Set(nos.filter(function(v){return !!v;})).size};
  `);
  await shot('D5-老库升级到当前版本');
  return { pass: after.ver === 6 && after.total === r.total && after.refs > 0 && after.active && after.defBooks &&
      after.allContract && after.contractUnique,
    actual: `升级前 ${JSON.stringify(r)} → 升级后 ${JSON.stringify(after)}`,
    expected: '升到 v6、金额不变、引用回填、默认体系唯一、合同编号回填且全库唯一' };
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

/* —— F. GZ-RB-021 工程进度改造（完工确认入口 / 节点可编辑 / 合同编号 / 项目负责人） —— */

/* 找到工程进度模块中某个节点的行内元素 */
async function nodeRowSel(nodeId) {
  return `[data-node="${nodeId}"]`;
}

/* 读取某节点在 store 里的当前状态 */
async function nodeState(nodeId) {
  return await ev(`
    var n = GZ.store.node(${JSON.stringify(nodeId)});
    if (!n) return null;
    return {id:n.id, name:n.name, short:n.short, due_on:n.due_on, completed_on:n.completed_on, state:n.state, seq:n.seq};
  `);
}

/* 工程进度模块里点击某节点的某个按钮（confirm-node / edit-node） */
async function tapNodeBtn(nodeId, act) {
  const c = await ev(`
    var el = document.querySelector('[data-node="${nodeId}"] [data-act="${act}"]');
    if (!el) return null;
    el.scrollIntoView({block:'center'});
    var b = el.getBoundingClientRect();
    if (b.width === 0 && b.height === 0) return null;
    return {x: b.x + b.width/2, y: b.y + b.height/2, text: (el.textContent||'').trim()};
  `);
  if (!c) throw new Error('点不到节点按钮: ' + nodeId + '/' + act);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(c.x), y: Math.round(c.y), radiusX: 8, radiusY: 8, force: 1 }] });
  await sleep(50);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(320);
  return c;
}

T('F1', '工程进度模块内标记完工 / 退回未开始（完工确认入口唯一）', async () => {
  await go('#/project/pj1');
  /* 找一个未完工节点（seed 里 n4/n5 为 PLANNED） */
  const target = await ev(`
    var db = GZ.store.get();
    var ns = db.nodes.filter(function(n){return n.project_id==='pj1' && n.state!=='DONE';});
    return ns.length ? {id:ns[0].id, name:ns[0].name, state:ns[0].state} : null;
  `);
  if (!target) return { pass: false, actual: 'pj1 没有未完工节点', expected: '存在可标记完工的节点' };
  /* 真机点「标记完工」 */
  const btn = await tapNodeBtn(target.id, 'confirm-node');
  await shot('F1-标记完工确认弹层');
  const sheetText = await ev(`var s=document.getElementById('gz-sheet'); return s && !s.hidden ? (s.textContent||'').replace(/\\s+/g,' ') : '';`);
  const ok = await tapSheet('yes');
  await sleep(400);
  const done = await nodeState(target.id);
  await shot('F1-已标记完工');
  /* 再退回未开始 */
  const btn2 = await tapNodeBtn(target.id, 'confirm-node');
  await tapSheet('yes');
  await sleep(400);
  const back = await nodeState(target.id);
  await shot('F1-已退回未开始');
  return { pass: btn.text === '标记完工' && ok && done.state === 'DONE' && !!done.completed_on &&
      btn2.text === '退回未开始' && back.state === 'PLANNED' && !back.completed_on,
    actual: `弹层「${sheetText.slice(0, 40)}」→ 完工 ${done.state}/${done.completed_on} → 退回 ${back.state}/${back.completed_on}`,
    expected: '标记完工写入完成时间并置 DONE；退回后清空完成时间并回 PLANNED' };
});

T('F2', '节点三字段可编辑且状态与实际完成时间一致', async () => {
  await go('#/project/pj1');
  const nid = await ev(`
    var db = GZ.store.get();
    var n = db.nodes.filter(function(x){return x.project_id==='pj1' && x.state!=='DONE';})[0];
    return n ? n.id : null;
  `);
  if (!nid) return { pass: false, actual: 'pj1 无可编辑节点', expected: '存在可编辑节点' };
  await tapNodeBtn(nid, 'edit-node');
  const hasForm = await ev(`
    var row = document.querySelector('[data-node="${nid}"]');
    return !!(row && row.querySelector('[data-f="name"]') && row.querySelector('[data-f="due_on"]') && row.querySelector('[data-f="completed_on"]'));
  `);
  await shot('F2-节点行内编辑');
  /* 真机输入名称 */
  await type(`[data-node="${nid}"] [data-f="name"]`, '真机改名节点', 0);
  /* 日期用 DOM 赋值模拟选择器取值（真机 date input 在 CDP 下不好直接驱动） */
  await ev(`
    var row = document.querySelector('[data-node="${nid}"]');
    row.querySelector('[data-f="due_on"]').value = '2026-12-20';
    row.querySelector('[data-f="due_on"]').dispatchEvent(new Event('change', {bubbles:true}));
    row.querySelector('[data-f="completed_on"]').value = '2026-12-05';
    row.querySelector('[data-f="completed_on"]').dispatchEvent(new Event('change', {bubbles:true}));
    return 1;
  `);
  await tap(`[data-node="${nid}"] [data-act="save-node"]`);
  await sleep(500);
  const after = await nodeState(nid);
  await shot('F2-节点已保存');
  /* 清空完成时间 → 应退回 PLANNED */
  await tapNodeBtn(nid, 'edit-node');
  await ev(`
    var row = document.querySelector('[data-node="${nid}"]');
    row.querySelector('[data-f="completed_on"]').value = '';
    row.querySelector('[data-f="completed_on"]').dispatchEvent(new Event('change', {bubbles:true}));
    return 1;
  `);
  await tap(`[data-node="${nid}"] [data-act="save-node"]`);
  await sleep(500);
  const cleared = await nodeState(nid);
  await shot('F2-清空完成时间后退回未开始');
  return { pass: hasForm && after.name === '真机改名节点' && after.due_on === '2026-12-20' &&
      after.completed_on === '2026-12-05' && after.state === 'DONE' && after.short === '真机改名' &&
      !cleared.completed_on && cleared.state === 'PLANNED',
    actual: `保存后 ${JSON.stringify(after)}；清空后 ${JSON.stringify(cleared)}`,
    expected: '名称/约定交付/实际完成三字段可编辑；填完成时间⇒DONE，清空⇒PLANNED，short 随名称同步' };
});

T('F3', '节点名称为空时保存被拦截', async () => {
  const nid = await ev(`
    var db = GZ.store.get();
    var n = db.nodes.filter(function(x){return x.project_id==='pj1' && x.state!=='DONE';})[0];
    return n ? n.id : null;
  `);
  await go('#/project/pj1');
  await tapNodeBtn(nid, 'edit-node');
  const before = await nodeState(nid);
  await ev(`
    var row = document.querySelector('[data-node="${nid}"]');
    row.querySelector('[data-f="name"]').value = '   ';
    return 1;
  `);
  await tap(`[data-node="${nid}"] [data-act="save-node"]`);
  await sleep(400);
  const after = await nodeState(nid);
  const toast = await ev(`return (document.getElementById('gz-toast')||{}).textContent || '';`);
  await shot('F3-名称为空被拦截');
  return { pass: after.name === before.name && /名称/.test(toast),
    actual: `名称仍为「${after.name}」，提示「${toast}」`,
    expected: '名称留空时保存被拦截、原值不变并提示' };
});

T('F4', '合同编号默认生成、可自行更改，重复时提示占用项目并拦截保存', async () => {
  await go('#/project-form/new');
  const form = await ev(`
    var code = document.getElementById('f-code');
    var cno = document.getElementById('f-contract-no');
    return {
      codeType: code ? code.type : null,
      codeHidden: code ? (code.type === 'hidden') : false,
      cnoValue: cno ? cno.value : '',
      cnoVisible: cno ? (cno.type !== 'hidden' && cno.offsetParent !== null) : false,
      labels: Array.prototype.map.call(document.querySelectorAll('label.field-lb'), function(l){return l.textContent.trim();}),
      hint: (document.getElementById('f-contract-no-hint')||{}).textContent || ''
    };
  `);
  /* 默认号应符合工程代码同规则 GZ-年份-序号 */
  const defOk = /^GZ-\d{4}-\d{2}$/.test(form.cnoValue);
  /* 填一个已占用的编号：取 pj1 的合同编号 */
  const used = await ev(`return GZ.store.get().projects.filter(function(p){return p.contract_no;})[0] || null;`);
  const dupNo = used ? used.contract_no : 'GZ-2026-01';
  await type('#f-contract-no', dupNo, 0);
  await ev(`
    var c = document.getElementById('f-contract-no');
    c.dispatchEvent(new Event('blur', {bubbles:true}));
    return 1;
  `);
  await sleep(400);
  const dup = await ev(`
    return {hint: (document.getElementById('f-contract-no-hint')||{}).textContent || '',
      toast: (document.getElementById('gz-toast')||{}).textContent || ''};
  `);
  await shot('F4-合同编号重复提示');
  /* 填必填项并尝试保存，应被拦截 */
  await ev(`
    document.getElementById('f-name').value = '真机重复编号测试项目';
    document.getElementById('c-name').value = '王先生';
    document.getElementById('c-tel').value = '13800000000';
    document.getElementById('f-amount').value = '100000';
    return 1;
  `);
  const cntBefore = await ev(`return GZ.store.get().projects.length;`);
  await ev(`GZ.actions['save-project'](document.querySelector('[data-act="save-project"]')); return 1;`);
  await sleep(600);
  const cntAfter = await ev(`return GZ.store.get().projects.length;`);
  const toast2 = await ev(`return (document.getElementById('gz-toast')||{}).textContent || '';`);
  await shot('F4-重复编号保存被拦截');
  return { pass: form.codeHidden && form.cnoVisible && defOk &&
      /合同编号/.test(form.labels.join('|')) && !/工程代码/.test(form.labels.join('|')) &&
      dup.hint.indexOf('已被') >= 0 && dup.hint.indexOf(used ? used.name : '') >= 0 &&
      cntAfter === cntBefore && /已被/.test(toast2),
    actual: `工程代码 hidden=${form.codeHidden}；合同编号默认 ${form.cnoValue}（规则符合=${defOk}）；` +
      `重复提示「${dup.hint}」；保存后项目数 ${cntBefore}→${cntAfter}，提示「${toast2}」`,
    expected: '工程代码隐藏不可改；合同编号默认按工程代码规则生成且可见可改；重复时提示「该合同编号已被X项目使用」并拦截保存' };
});

T('F5', '改用不重复的合同编号可建档成功（工程代码隐藏、负责人指向班组对象）', async () => {
  const free = await ev(`
    var used = {};
    GZ.store.get().projects.forEach(function(p){ if (p.contract_no) used[String(p.contract_no).toUpperCase()] = 1; });
    for (var i = 1; i < 99; i++) {
      var v = 'GZ-2026-' + String(i).padStart(2, '0');
      if (!used[v]) return v;
    }
    return 'GZ-2099-99';
  `);
  await go('#/project-form/new');
  await ev(`
    document.getElementById('f-name').value = '真机建档测试项目';
    document.getElementById('c-name').value = '李女士';
    document.getElementById('c-tel').value = '13900000000';
    document.getElementById('f-amount').value = '120000';
    document.getElementById('f-contract-no').value = ${JSON.stringify(free)};
    return 1;
  `);
  const mgr = await ev(`
    var sel = document.getElementById('f-manager');
    if (!sel) return {tag:null};
    var opts = Array.prototype.map.call(sel.options, function(o){return {v:o.value, n:o.textContent.trim()};});
    var crews = GZ.store.get().parties.filter(function(p){return p.type==='CREW' && !p.deleted_at;});
    var crewIds = crews.map(function(c){return c.id;});
    var allCrew = opts.every(function(o){return crewIds.indexOf(o.v) >= 0;});
    if (sel.options.length) sel.selectedIndex = 0;
    return {tag:sel.tagName, count:opts.length, allCrew:allCrew, opts:opts};
  `);
  await ev(`GZ.actions['save-project'](document.querySelector('[data-act="save-project"]')); return 1;`);
  await sleep(900);
  const saved = await ev(`
    var db = GZ.store.get();
    var p = db.projects.filter(function(x){return x.name==='真机建档测试项目';})[0];
    if (!p) return null;
    var nodes = db.nodes.filter(function(n){return n.project_id===p.id;});
    var party = p.manager_party_id ? GZ.store.party(p.manager_party_id) : null;
    return {id:p.id, code:p.code, contract_no:p.contract_no, manager:p.manager, manager_party_id:p.manager_party_id,
      managerPartyType: party ? party.type : null, nodes:nodes.length,
      codeInForm: (document.getElementById('f-code')||{}).type};
  `);
  await shot('F5-建档成功');
  return { pass: !!saved && saved.contract_no === free && saved.manager_party_id &&
      saved.managerPartyType === 'CREW' && saved.nodes === 5 && saved.code && saved.code !== saved.contract_no,
    actual: JSON.stringify({saved: saved, mgrOpts: mgr}),
    expected: `合同编号 ${free} 建档成功、负责人关联 CREW 对象、默认 5 期节点、工程代码与合同编号各自独立` };
});

T('F6', '节点款项约定与节点款管理页不再提供完工确认入口', async () => {
  await go('#/project/pj1');
  const detail = await ev(`
    var txt = document.body.textContent || '';
    var nodeActs = Array.prototype.map.call(document.querySelectorAll('[data-act="confirm-node"]'), function(b){return b.textContent.trim();});
    var agreeTxt = '';
    var cards = document.querySelectorAll('.card');
    for (var i=0;i<cards.length;i++){
      var t = cards[i].textContent || '';
      if (t.indexOf('节点款项约定') >= 0) { agreeTxt = t.replace(/\\s+/g,' '); break; }
    }
    return {hasConfirmInAgree: /标记完工|退回未开始/.test(agreeTxt),
      agreeHint: /完工确认请在「2 工程进度」模块操作/.test(agreeTxt),
      progressNotice: /完工确认入口：/.test(txt),
      btnCount: nodeActs.length, btns: nodeActs.slice(0,3)};
  `);
  await go('#/project-nodes/pj1');
  const menu = await ev(`
    document.querySelector('[data-act="node-menu"]').click();
    var s = document.getElementById('gz-sheet');
    var acts = Array.prototype.map.call(s.querySelectorAll('[data-sheet-act]'), function(b){return b.textContent.trim();});
    var desc = (s.querySelector('p')||{}).textContent || '';
    return {acts: acts, desc: desc.replace(/\\s+/g,' ')};
  `);
  await shot('F6-节点款管理菜单');
  return { pass: !detail.hasConfirmInAgree && detail.agreeHint && detail.progressNotice &&
      menu.acts.indexOf('标记完工') < 0 && menu.acts.indexOf('退回未开始') < 0 &&
      menu.acts.indexOf('改比例') >= 0 && menu.acts.indexOf('删除这一期') >= 0 &&
      /工程进度/.test(menu.desc),
    actual: `约定卡含完工确认=${detail.hasConfirmInAgree}；菜单项 ${JSON.stringify(menu.acts)}；desc「${menu.desc.slice(0,40)}」`,
    expected: '节点款项约定与节点款管理页都不再有完工确认，入口只在工程进度模块' };
});

T('F7', '全 app「班组」文案改称「项目负责人」', async () => {
  await go('#/parties');
  /* 界面文案检查：只看去掉「对象实名」后的类型标签/按钮文案，
     seed 里的对象实名「泥工老李班组」是业务名称，不属于界面文案范畴 */
  const parties = await ev(`
    var labels = Array.prototype.map.call(document.querySelectorAll('.chip, .seg .item, button, .badge'), function(e){
      return (e.textContent||'').trim();
    });
    var uiTxt = labels.join(' | ');
    return {hasRenamed: uiTxt.indexOf('项目负责人') >= 0,
      hasCrew: /(^|[^\\u9879\\u76ee\\u8d1f\\u8d23\\u4eba])班组/.test(uiTxt),
      uiTxt: uiTxt.slice(0, 160)};
  `);
  await shot('F7-往来对象页文案');
  await go('#/project/pj1');
  const hero = await ev(`
    var h = document.querySelector('.hero-info');
    return h ? (h.textContent||'').replace(/\\s+/g,' ') : '';
  `);
  /* 工程代码不出现在建档表单标签里 */
  await go('#/project-form/new');
  const formLabels = await ev(`
    return Array.prototype.map.call(document.querySelectorAll('label.field-lb'), function(l){return l.textContent.trim();});
  `);
  return { pass: parties.hasRenamed && !parties.hasCrew && /项目负责人/.test(hero) && !/班组/.test(hero) &&
      !formLabels.some(function(l){return /工程代码/.test(l);}),
    actual: `往来对象页类型标签含「项目负责人」=${parties.hasRenamed}、含「班组」=${parties.hasCrew}；详情 hero「${hero.slice(0,40)}」；表单标签 ${JSON.stringify(formLabels)}`,
    expected: '界面文案统一为「项目负责人」，不再出现「班组」；建档表单不暴露工程代码字段' };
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
