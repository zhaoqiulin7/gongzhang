/* 工账 · 领域层单测（node tests/domain.test.js）
   覆盖交付包 04 第 10 节的核心口径用例。 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert');

const mem = {};
const sandbox = {
  console, window: {}, localStorage: {
    getItem: k => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }
  },
  navigator: { vibrate() {} }, document: { readyState: 'complete', addEventListener() {} },
  setTimeout, clearTimeout, Date, Math, JSON, parseInt, parseFloat, String, Number, Object, Array, RegExp,
  TextEncoder, Uint8Array, Uint32Array
};
sandbox.window.localStorage = sandbox.localStorage;
vm.createContext(sandbox);
const CWD_APP = path.join(process.cwd(), 'app', 'js');
const APP = fs.existsSync(CWD_APP)
  ? CWD_APP
  : path.join(__dirname, '..', '..', '03-源码', '交付版-WebView', 'app', 'js');
for (const f of ['seed-settlement.js', 'util.js', 'seed.js']) {
  vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), sandbox, { filename: f });
}
/* 口径单测锁定在样本原始时点，避免随设备日期漂移 */
sandbox.window.GZ.seed.anchor = '2025-05-18';
sandbox.window.GZ.nowISO = function () { return '2025-05-18'; };
for (const f of ['db.js', 'store.js', 'domain.js']) {
  vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), sandbox, { filename: f });
}
const GZ = sandbox.window.GZ;
const D = GZ.domain;
const S = GZ.store;
let pass = 0;
function eq(actual, expected, label) {
  assert.deepStrictEqual(actual, expected, label);
  pass++;
  console.log('  ✓', label);
}

console.log('1. 示例 5 月数据');
const m = D.monthSummary('2025-05');
eq(m.income, 7700000, '本月已收 77,000.00');
eq(m.expense, 1677755, '本月已支 16,777.55');
eq(m.net, 6022245, '当月结余 60,222.45');
eq(D.available(), 19952245, '可用余额 199,522.45');
eq(D.lastMonthEnd('2025-05'), 13930000, '上月末余额 139,300.00');

console.log('2. 账户');
eq(D.accountBalance('a1'), 16769490, '建设银行卡 167,694.90');
eq(D.accountBalance('a2'), 1682755, '微信零钱 16,827.55');
eq(D.accountBalance('a3'), 1500000, '招商银行卡 15,000.00');
eq(D.accountRows().filter(a => !a.closed_at).reduce((s, a) => s + a.balance, 0), 19952245, '账户合计 = 可用余额');

console.log('3. 项目口径');
const p1 = D.projectPnl('pj1');
eq(p1.contract, 38000000, '合同 380,000');
eq(p1.expense, 1492755, '实支 14,927.55');
eq(p1.income, 9900000, '已收 99,000');
eq(p1.gross, 36507245, '毛利 365,072.45');
eq(Math.round(p1.margin * 1000) / 10, 96.1, '毛利率 96.1%');
eq(p1.cashNet, 8407245, '现场现金净结余 84,072.45');
eq(D.projectTotals().contract, 85300000, '签约总额 853,000');
eq(D.projectTotals().income, 32200000, '实收现金 322,000');
eq(D.projectTotals().expense, 16612755, '实付支出 166,127.55');

console.log('4. 节点款');
const n2 = D.nodeView(S.node('n2'));
eq(n2.received, 4200000, '节点 2 已收 42,000');
eq(n2.unreceived, 5300000, '节点 2 待收 53,000');
eq(n2.overdue, true, '节点 2 逾期');
eq(D.nodeView(S.node('n1')).paid, true, '节点 1 已收满');

console.log('5. 结算单');
const st = D.settlementView(S.stl('st1'));
eq(st.lineCount, 47, '47 行明细');
eq(st.zoneCount, 7, '7 个区域');
eq(st.total_cents, 2347415, '合计 23,474.15');
eq(st.paid, 422755, '已付 4,227.55');
eq(st.unpaid, 1924660, '待付 19,246.60');
eq(st.lines.reduce((s, l) => s + l.amount_cents, 0), 2347415, '逐行合计 = 单据合计');

console.log('6. 对账与待办');
const rt0 = D.reconTotals();
eq(rt0.txnPayable, 2055000, '未结清流水应付 20,550');
eq(rt0.billPayable, 1924660, '未付结算单并入应付 19,246.60');
eq(rt0.payable, 3979660, '对账应付 = 流水 + 结算单');
eq(rt0.nodeReceivable, 48700000, '到期节点应收 487,000');
eq(rt0.nodeFuture, 26700000, '未到期节点单列 267,000，不计应收');
eq(rt0.receivable, 48700000, '对账应收含到期节点');
eq(D.partyRows().length, 5, '未结单位 5 家（含仅有结算单的泥工师傅）');
eq(D.partyRows().filter(g => g.bills.length).length, 1, '结算单进入单位分组');
const todos = D.todos();
eq(todos.length, 7, '待办 7 项');
eq(todos[0].key, 't18', '待确认置顶');
eq(todos[6].source, 'bill', '结算单待付在末尾');

console.log('7. 转账不参与损益');
const before = D.available(), beforeExp = D.monthSummary('2025-05').expense;
S.insertTxn({ id: 't_transfer', type: 'TRANSFER', amount_cents: 100000, occurred_on: '2025-05-18', category_id: 'ct1', account_id: 'a1', to_account_id: 'a2', settle_state: 'SETTLED', settled_on: '2025-05-18', counted_in_balance: 1 });
eq(D.available(), before, '余额不变');
eq(D.monthSummary('2025-05').expense, beforeExp, '月支出不变');
eq(D.accountBalance('a1'), 16769490 - 100000, '转出账户减');
eq(D.accountBalance('a2'), 1682755 + 100000, '转入账户加');

console.log('8. 关闭「计入余额」');
const before2 = D.available();
S.insertTxn({ id: 't_unc', type: 'EXPENSE', amount_cents: 100000, occurred_on: '2025-05-18', category_id: 'co8', account_id: 'a1', counted_in_balance: 0, settle_state: 'SETTLED', settled_on: '2025-05-18', due_on: '2025-05-18' });
eq(D.available(), before2, '余额不含');
eq(D.monthSummary('2025-05').expense, beforeExp, '月支出不含');
const pay0 = D.reconTotals().payable, unc0 = D.unsettledTotals().count;
S.insertTxn({ id: 't_unc2', type: 'EXPENSE', amount_cents: 5000, occurred_on: '2025-05-18', category_id: 'co8', account_id: 'a1', party_id: 'p1', counted_in_balance: 0, settle_state: 'UNSETTLED', due_on: '2025-05-19' });
eq(D.reconTotals().payable, pay0, '对账应付不含不计余额');
eq(D.unsettled().some(t => t.id === 't_unc2'), false, '待办列表不含不计余额');
eq(D.unsettledTotals().count, unc0, '待办计数不含不计余额');
S.softDeleteTxn('t_unc2');

console.log('8.5 结算单按项目归属');
eq(D.settlementList('pj1').length, 1, '保利天悦有 1 份结算单');
eq(D.settlementList('pj2').length, 0, '其他项目没有结算单');
eq(D.settlementList().length, 1, '全量仅 1 份，不串项目');

console.log('9. 删除与恢复');
const before3 = D.available();
S.softDeleteTxn('t_transfer');
eq(D.accountBalance('a1'), 16769490, '删除后账户回到转账前');
eq(D.available(), before3, '转账删除不影响总余额');
S.restoreTxn('t_transfer');
eq(D.available(), before3, '恢复后余额还原');

console.log('10. 结算单付清');
S.insertTxn({ id: 't_pay2', type: 'EXPENSE', amount_cents: 1924660, occurred_on: '2025-05-18', category_id: 'co1', project_id: 'pj1', party_id: 'p6', account_id: 'a1', settlement_id: 'st1', settle_state: 'SETTLED', settled_on: '2025-05-18', due_on: '2025-05-18', counted_in_balance: 1 });
const st2 = D.settlementView(S.stl('st1'));
eq(st2.paid, 2347415, '累计已付 = 合计');
eq(st2.unpaid, 0, '待付 0');
eq(st2.status2, 'PAID', '状态 PAID');

console.log('11. 金额格式与大写');
eq(GZ.money(123456), '1,234.56', '千分位 + 两位小数');
eq(GZ.parseYuan('1,234.56'), 123456, '输入解析');
eq(GZ.parseYuan('0.1') + GZ.parseYuan('0.2'), 30, '0.1 + 0.2 = 0.30（分）');
eq(GZ.capital(38000000), '叁拾捌万元整', '合同额大写');
eq(GZ.capital(123456), '壹仟贰佰叁拾肆元伍角陆分', '角分大写');

console.log('12. 现金口径：未结清不计支出');
S.insertTxn({ id: 't_cash', type: 'EXPENSE', amount_cents: 100000, occurred_on: '2025-05-18', category_id: 'co1', account_id: 'a1', settle_state: 'UNSETTLED', counted_in_balance: 1 });
eq(D.monthSummary('2025-05').expense, 3602415, '未结清不进月支出');
eq(D.available(), 18027585, '未结清不减余额');
eq(D.reconTotals().payable, 2155000, '未结清进对账应付（结算单已在上一步付清）');
S.updateTxn('t_cash', { settle_state: 'SETTLED', settled_on: '2025-05-18' });
eq(D.monthSummary('2025-05').expense, 3702415, '结清后才进支出');
S.softDeleteTxn('t_cash');

console.log('13. 日期真实性与演示锚定');
eq(GZ.isRealDate('2024-02-29'), true, '闰年 2 月 29 日有效');
eq(GZ.isRealDate('2025-02-30'), false, '2 月 30 日无效');
eq(GZ.isRealDate('2025-13-01'), false, '13 月无效');
const demo = GZ.seed.build('2026-12-06');
eq(demo.meta.business_date, '2026-12-06', '演示账本锚定当天');
eq(demo.txns.filter(t => t.occurred_on === '2026-12-06').length > 0, true, '当天有示例流水');
eq(/^TX-20261206-/.test(demo.txns.filter(t => t.occurred_on === '2026-12-06')[0].serial_no), true, '单号随锚定日期重算');
eq(demo.txns.every(t => t.occurred_on <= '2026-12-06'), true, '示例流水不晚于当天');

console.log('14. 结算单价体系联动（对象 → 默认体系 → 结算项目）');
const p6Books = S.booksOf('p6');
eq(p6Books.length, 2, '泥工师傅有 2 套体系');
eq(S.defaultBookOf('p6').id, 'pb1', '默认体系是 pb1');
eq(S.itemsOfBook('pb1').length, 12, '默认体系 12 个结算项目');
const cat6 = D.priceCatalog('p6');
eq(cat6.book.id, 'pb1', '价格目录取默认体系');
eq(cat6.items.length, 12, '目录带出 12 个结算项目');
eq(D.priceCatalog('p7').books.length, 0, '业主不参与单价体系');
eq(S.booksOf('p1').length, 1, '木工老张 1 套体系');
const m1 = D.priceMatch('p6', '60*120地砖铺贴', '主卫', '㎡');
eq(m1 && m1.price_item_id, 'pi1', '按名称+单位匹配到 pi1');
eq(m1 && m1.unit_price_cents, 6500, '带出单价 65.00');
eq(m1 && m1.unit, '㎡', '带出单位 ㎡');
eq(D.priceMatch('p6', '60*120 地砖铺贴', '', '') && D.priceMatch('p6', '60*120 地砖铺贴', '', '').price_item_id, 'pi1', '名称归一化后同样匹配');
eq(D.priceMatch('p6', '砸墙', '主卫', '㎡'), null, '体系里没有的项目不误匹配');
const m2 = D.priceMatch('p1', '衣柜柜体', '', '㎡');
eq(m2 && m2.price_item_id, 'pi14', '不同对象各自匹配本体系的单价');
eq(m2 && m2.unit_price_cents, 42000, '木工单价 420.00');
eq(D.priceMatch('p6', '衣柜柜体', '', '㎡'), null, '不串到别的对象的体系');
eq(D.lineAmount(3330, 6500), 21645, '3.33 ㎡ × 65 元 = 216.45');
eq(D.lineAmount(12500, 6500), 81250, '12.5 ㎡ × 65 元 = 812.50');
eq(D.settlementSubtotal(S.get().settlementLines), 2347415, '逐行金额合计 = 47 行单据合计');
eq(S.get().settlementLines.filter(l => l.price_item_id).length, 22, '历史明细回填 22 条单价条目引用');
eq(S.get().settlementLines.every(l => !l.price_item_id || S.item(l.price_item_id)), true, '引用均指向存在的条目');
eq(S.get().parties.filter(p => p.type !== 'OWNER' && !p.deleted_at).every(p =>
  S.booksOf(p.id).filter(b => b.is_default).length === 1), true, '每个对象有且只有一套默认体系');

/* ---------- GZ-RB-021 工程进度可编辑 / 合同编号 / 项目负责人 ---------- */
const N = S.get().nodes[0];
eq(D.nodeStateOf('2026-01-05', 'PLANNED'), 'DONE', '填实际完成时间即视为完工');
eq(D.nodeStateOf(null, 'DONE'), 'PLANNED', '清空实际完成时间则退回未开始');
eq(D.nodeStateOf(null, 'PLANNED'), 'PLANNED', '未完成保持未开始');
eq(D.nodeStateOf(null, 'IN_PROGRESS'), 'IN_PROGRESS', '进行中不被清空时间改写');
let r = D.nodePatch(N, { name: '  贴砖验收  ', due_on: '2026-03-01', completed_on: '2026-03-05' });
eq(r.ok, true, '节点字段校验通过');
eq(r.patch.name, '贴砖验收', '节点名称去空格');
eq(r.patch.short, '贴砖验收', '短名同步更新');
eq(r.patch.state, 'DONE', '填了实际完成时间即完工');
eq(r.patch.completed_on, '2026-03-05', '实际完成时间写入');
r = D.nodePatch(N, { name: '', due_on: '', completed_on: '' });
eq(r.ok, false, '节点名称为空被拦截');
r = D.nodePatch(N, { name: 'x', due_on: '2026-13-99', completed_on: '' });
eq(r.ok, false, '非法约定交付时间被拦截');
r = D.nodePatch(N, { name: 'x', due_on: '', completed_on: '2026-02-30' });
eq(r.ok, false, '非法实际完成时间被拦截');

eq(D.contractNoConflict(null), null, '空合同编号不冲突');
eq(D.contractNoConflict('GZ-9999-99'), null, '不存在的合同编号不冲突');
const p0 = S.get().projects[0];
eq(D.contractNoConflict(p0.contract_no, p0.id), null, '排除自身不算冲突');
const other = D.contractNoConflict(p0.contract_no);
eq(other && other.id, p0.id, '重复合同编号定位到占用项目');
eq(D.contractNoConflictMsg(p0.contract_no), '该合同编号已被' + p0.name + '项目使用', '冲突提示文案带出项目名');
eq(D.contractNoConflict(p0.contract_no.toUpperCase()), other, '合同编号大小写不敏感');
const cnos = S.get().projects.map(p => p.contract_no);
eq(new Set(cnos).size, cnos.length, '种子项目合同编号全库唯一');
eq(cnos.every(v => /^GZ-\d{4}-\d{2}$/.test(v)), true, '合同编号与工程代码同格式');
eq(D.nextContractNo(2025), 'GZ-2025-07', '合同编号生成跳过已占用号（工程代码与既有合同编号）');
eq(S.get().projects.every(p => typeof p.manager === 'string' && p.manager !== ''), true, '项目负责人均有取值');

/* ── GZ-RB-028 毛利管控：预算 / 执行 / 结项三层口径 ──────────────
   关键点：现金口径只算已付，会把「干了活还没结账」的人工漏掉，
   发生成本口径必须含未结清应付与未付结算单，否则毛利率被系统性高估。 */
console.log('\nGZ-RB-028 毛利管控：三层口径');
/* 前面的用例改过 store（插入流水、改项目状态），这里先回到种子，保证金额可复算 */
S.reset();
{
  const pj1 = D.projectMargin('pj1');
  eq(pj1.contract, 38000000, 'pj1 合同额 380,000');
  eq(pj1.budgetCost, 29690000, 'pj1 预算成本 296,900');
  eq(Math.round(pj1.budgetMargin * 10000), 2187, 'pj1 预算毛利率 21.87%');
  eq(pj1.cashCost, 1492755, 'pj1 已付现金成本 14,927.55');
  eq(pj1.unsettledCost, 1310000, 'pj1 未结清应付 13,100');
  eq(pj1.billUnpaidCost, 1924660, 'pj1 未付结算单 19,246.60');
  eq(pj1.incurredCost, 4727415, 'pj1 发生成本 47,274.15（三段之和）');
  eq(Math.round(pj1.actualMargin * 10000), 8756, 'pj1 执行毛利率 87.6%');
  eq(Math.round(pj1.cashMargin * 10000), 9607, 'pj1 现金口径毛利率 96.1%');
  eq(pj1.overstateCents, 3234660, 'p1 毛利虚高 32,346.60');
  eq(Math.round(pj1.overstatePp * 10), 85, '虚高 8.5 个百分点');
}

console.log('\nGZ-RB-028 预算拆分（按类型 / 按工序）');
{
  const b = D.budgetOf('pj1');
  eq(b.total, 29690000, '预算合计 296,900');
  eq(b.byType.LABOR, 10140000, '预算人工 101,400');
  eq(b.byType.MATERIAL, 7600000, '预算材料 76,000');
  eq(b.byType.SUBCONTRACT, 9500000, '预算分包 95,000');
  eq(b.byType.MACHINE, 800000, '预算机械 8,000');
  eq(b.byType.OTHER, 1650000, '预算其他 16,500');
  eq(b.lines.length, 13, 'pj1 共 13 条预算明细');
  eq(b.lines.filter(l => l.node_id).length, 11, '其中 11 条挂在工序节点');
  eq(b.byNode.n1, 690000, '工序 1 预算 6,900');
  eq(b.byNode.n3, 16500000, '工序 3 预算 165,000');
  eq(b.byNode[''], 2300000, '项目级公共成本 23,000');
}

console.log('\nGZ-RB-028 执行成本三段与成本类型');
{
  const c = D.costOf('pj1');
  eq(c.cash, 1492755, 'cash 段：已付 14,927.55');
  eq(c.unsettled, 1310000, 'unsettled 段：未结清 13,100');
  eq(c.billUnpaid, 1924660, 'billUnpaid 段：未付结算单 19,246.60');
  eq(c.incurred, c.cash + c.unsettled + c.billUnpaid, 'incurred = 三段之和');
  eq(c.byType.LABOR, 1602755, '按类型：人工 16,027.55（含未结清）');
  eq(c.byType.MATERIAL, 1065000, '按类型：材料 10,650');
  eq(c.byType.SUBCONTRACT, 1924660, '按类型：分包含未付结算单');
  const sumType = Object.keys(c.byType).reduce((s, k) => s + c.byType[k], 0);
  eq(sumType, c.incurred, '按类型合计等于发生成本');
}

console.log('\nGZ-RB-028 报价可行性判定');
{
  eq(D.quoteVerdict('pj1').verdict, 'FEASIBLE', 'pj1 预算毛利率达标 → 可行');
  eq(D.quoteVerdict('pj4').verdict, 'INFEASIBLE', 'pj4 标记不可行报价');
  eq(D.quoteVerdictText('TIGHT'), '偏紧', '偏紧文案');
  eq(D.quoteVerdictText('NO_BUDGET'), '未编预算', '未编预算文案');
}

console.log('\nGZ-RB-028 人工未结账（毛利虚高的来源）');
{
  eq(D.laborUnsettled('pj1'), 2454660, 'pj1 人工未结账 24,546.60（含未付结算单）');
  eq(D.laborUnsettled('pj2'), 460000, 'pj2 人工未结账 4,600');
  eq(D.laborUnsettled('pj3'), 0, 'pj3 无人工未结账');
}

console.log('\nGZ-RB-028 按工序分摊成本');
{
  const rows = D.costByNode('pj1');
  eq(rows.length, 6, '5 个工序 + 1 个项目级');
  const sum = rows.reduce((s, r) => s + r.incurredCents, 0);
  eq(Math.abs(sum - 4727415) <= 6, true, '分摊合计≈发生成本（四舍五入误差 ≤6 分）');
  eq(rows.every(r => r.budgetCents >= 0), true, '每行都有预算基数');
}

console.log('\nGZ-RB-028 毛利预警规则');
{
  eq(D.marginAlerts().length, 0, '默认关闭时无预警');
  const cfg = S.get().settings.marginAlert;
  cfg.enabled = true; cfg.minMarginPct = 95;
  const list = D.marginAlerts();
  eq(list.some(a => a.projectId === 'pj1' && a.rule === 'minMargin'), true, '开启后 pj1 命中毛利率下限');
  eq(list.some(a => a.rule === 'overstate'), true, '命中毛利虚高规则');
  cfg.enabled = false; cfg.minMarginPct = 10;
  eq(D.marginAlerts().length, 0, '关闭后恢复为空');
}

console.log('\nGZ-RB-028 全局汇总');
{
  const t = D.marginTotals();
  eq(t.contract, 85300000, '全局合同额 853,000');
  eq(t.budgetCost, 68210000, '全局预算成本 682,100');
  eq(t.incurredCost, 20307415, '全局发生成本 203,074.15');
  eq(t.count, 4, '4 个项目参与汇总');
  eq(Math.round(t.budgetMargin * 10000), 2004, '全局预算毛利率 20.0%');
}

console.log('\nGZ-RB-028b 工序类别库与标准成本项');
{
  const procs = D.processList();
  eq(procs.length, 6, '6 类启用工序');
  eq(procs[0].name, '拆除与墙体砌筑', '工序按 sort 排序');
  eq(D.processName('pr3'), '泥瓦铺贴与木作吊顶', '工序名称可取');
  eq(D.costTemplatesOf('pr1').length, 2, '拆除工序有 2 项标准成本');
  eq(D.costTemplatesOf('pr1')[0].name, '拆除人工', '标准项按 sort 排序');
  eq(D.costTemplateCount('pr3'), 3, '泥瓦工序 3 项标准成本');
  const b = D.budgetOf('pj1');
  eq(b.byProcess.pr1, 690000, 'pj1 按工序汇总：拆除与墙体砌筑 6,900');
  eq(b.byProcess.pr6, 2300000, 'pj1 按工序汇总：项目级公共成本 23,000');
  const sumProc = Object.keys(b.byProcess).reduce((s, k) => s + b.byProcess[k], 0);
  eq(sumProc, b.total, '按工序合计等于预算总额');
  eq(S.get().budgets.every(x => !!x.process_id), true, '所有预算行都挂到了工序');
}

console.log('\nGZ-RB-029 流水三视图取数（全年 / 月 / 日期范围）');
{
  const may = D.rangeTxns('2025-05-01', '2025-05-31');
  eq(may.length, 10, '5 月范围取到 10 笔（含转账与未结清）');
  eq(may[0].occurred_on >= may[may.length - 1].occurred_on, true, '范围流水按日期倒序');
  const rs = D.rangeSummary('2025-05-01', '2025-05-31');
  const ms = D.monthSummary('2025-05');
  eq(rs.income, ms.income, '范围汇总收入与月度汇总一致');
  eq(rs.expense, ms.expense, '范围汇总支出与月度汇总一致');
  eq(rs.net, ms.net, '范围汇总结余与月度汇总一致');
  eq(D.rangeTxns('2025-05-15', '2025-05-18').length, 7, '5/15–5/18 取到 7 笔');
  eq(D.rangeTxns('2025-05-19', '2025-05-31').length, 0, '无流水的区间返回空');
  eq(D.rangeTxns('2025-01-01', '2025-12-31').length, 20, '全年范围取到 20 笔');

  const pj1May = D.monthAgg('2025-05', 'pj1');
  eq(pj1May.income, 4200000, '项目口径 5 月收入 42,000');
  eq(pj1May.expense, 1357755, 'FIN-05：项目口径 5 月支出 13,577.55（现金口径）');
  eq(pj1May.count, 4, '项目口径 5 月 4 笔（不含 2 笔未结清）');
  eq(D.monthAgg('2025-05').expense, ms.expense, '不指定项目时退回现金口径');
  eq(D.rangeSummary('2025-05-01', '2025-05-31', 'pj1').expense, 1357755, '范围汇总项目筛选同样走现金口径');

  const due = D.projectMonthDue('pj1', '2025-05');
  eq(due.receive, 16700000, '本月该收 = 到期节点未收 167,000');
  eq(due.pay, 1595000, '本月该付 = 到期未结清支出 15,950');
  eq(due.receiveCount, 2, '该收 2 笔');

  /* 全年 12 个月：只有 1–5 月有记录，6–12 月为 0 */
  let activeMonths = 0, yearCount = 0;
  for (let m = 1; m <= 12; m++) {
    const agg = D.monthAgg('2025-' + String(m).padStart(2, '0'));
    if (agg.count) activeMonths++;
    yearCount += agg.count;
  }
  eq(activeMonths, 5, '2025 年 1–5 月有流水');
  eq(yearCount, 16, '全年现金口径共 16 笔收支');

  /* GZ-RB-032：导航边界取实际流水范围，不受 ledger_start（账本建立日）限制 */
  const nav = D.txnMonthRange();
  eq(nav.minYM, '2025-01', '导航下界 = 最早流水月');
  eq(nav.maxYM, S.today().slice(0, 7), '导航上界至少覆盖当月');
  S.get().meta.ledger_start = '2026-07-01';
  eq(D.txnMonthRange().minYM, '2025-01', '账本建立日不封锁历史流水');
}

console.log('\n7. 记一笔默认值（专业字段由后端推导）');
{
  const dft = D.entryDefaults('expense');
  eq(dft.type, 'EXPENSE', '默认类型为支出');
  eq(dft.category.direction, 'OUT', '默认分类属于支出方向');
  assert.ok(dft.project && dft.project.id, '默认带出归属项目');
  assert.ok(dft.party && dft.party.id, '默认带出往来对象');
  assert.ok(dft.account && dft.account.id, '默认带出结算账户');
  eq(dft.date, S.today(), '发生日期默认为今天');
  eq(dft.settled, true, '往来款默认已结清');
  assert.ok(dft.toAccount && dft.toAccount.id !== dft.account.id, '调账备选账户与结算账户不同');

  const inc = D.entryDefaults('income');
  eq(inc.category.direction, 'IN', '收入默认分类属于收入方向');
  assert.ok(inc.party && inc.party.type === 'OWNER', '收入默认带出业主');

  const tr = D.entryDefaults('transfer');
  eq(tr.category.direction, 'TRANSFER', '账户调账默认分类属于调账方向');
  assert.ok(tr.toAccount && tr.toAccount.id !== tr.account.id, '调账默认转出与转入不同');

  eq(D.entryDueDate('EXPENSE', false, '2025-05-18'), '2025-05-25', '未结清默认 7 天后到期');
  eq(D.entryDueDate('EXPENSE', true, '2025-05-18'), '2025-05-18', '已结清记当天到期');
  eq(D.entryDueDate('TRANSFER', false, '2025-05-18'), '2025-05-18', '调账不产生到期日');
  assert.ok(D.entryNode('pj1'), '收入自动挂到未收满节点');
  eq(D.entryNode(null), null, '无项目时不挂节点');
}

console.log('\n全部通过：' + pass + ' 项');


