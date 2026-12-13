/* 工账 GONGZHANG · 演示账本（与交付包 05-设计稿 对齐）
   业务时点：2025-05-18（周日）；账本主人：陈工长。
   金额全部为「分」。本文件只造数据，不做计算。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  function C(y) { return Math.round(y * 100); }

  /* GZ-RB-028 毛利管控 v9：支出分类补 cost_type（LABOR/MATERIAL/MACHINE/SUBCONTRACT/OTHER），
     流水通过 category_id 继承成本类型，不给 txns 加字段（避免原生 24 列变 25 列）。
     收入/转账分类不属于成本，cost_type 置 null。 */
  var categories = [
    { id: 'co1', direction: 'OUT', name: '工人工费', icon_key: 'labor', sort: 1, builtin: 1, active: 1, cost_type: 'LABOR' },
    { id: 'co2', direction: 'OUT', name: '泥工辅材', icon_key: 'material', sort: 2, builtin: 1, active: 1, cost_type: 'MATERIAL' },
    { id: 'co3', direction: 'OUT', name: '五金电料', icon_key: 'hardware', sort: 3, builtin: 1, active: 1, cost_type: 'MATERIAL' },
    { id: 'co4', direction: 'OUT', name: '油漆涂料', icon_key: 'paint', sort: 4, builtin: 1, active: 1, cost_type: 'MATERIAL' },
    { id: 'co5', direction: 'OUT', name: '木工材料', icon_key: 'wood', sort: 5, builtin: 1, active: 0, cost_type: 'MATERIAL' },
    { id: 'co6', direction: 'OUT', name: '运输杂费', icon_key: 'car', sort: 6, builtin: 1, active: 1, cost_type: 'OTHER' },
    { id: 'co7', direction: 'OUT', name: '现场水电', icon_key: 'power', sort: 7, builtin: 1, active: 1, cost_type: 'OTHER' },
    { id: 'co8', direction: 'OUT', name: '其他支出', icon_key: 'tag', sort: 8, builtin: 1, active: 1, cost_type: 'OTHER' },
    { id: 'ci1', direction: 'IN', name: '工程进度款', icon_key: 'in', sort: 1, builtin: 1, active: 1, cost_type: null },
    { id: 'ci2', direction: 'IN', name: '预付材料款', icon_key: 'in', sort: 2, builtin: 1, active: 1, cost_type: null },
    { id: 'ci3', direction: 'IN', name: '结算尾款', icon_key: 'in', sort: 3, builtin: 1, active: 1, cost_type: null },
    { id: 'ci4', direction: 'IN', name: '其他收入', icon_key: 'in', sort: 4, builtin: 1, active: 1, cost_type: null },
    { id: 'ct1', direction: 'TRANSFER', name: '账户互转', icon_key: 'swap', sort: 1, builtin: 1, active: 1, cost_type: null },
    { id: 'ct2', direction: 'TRANSFER', name: '提备用金', icon_key: 'swap', sort: 2, builtin: 1, active: 1, cost_type: null }
  ];

  var trades = [
    { id: 'tr1', name: '木工', sort: 1, active: 1 },
    { id: 'tr2', name: '瓦工', sort: 2, active: 1 },
    { id: 'tr3', name: '油漆', sort: 3, active: 1 },
    { id: 'tr4', name: '水电', sort: 4, active: 1 },
    { id: 'tr5', name: '拆除', sort: 5, active: 0 },
    { id: 'tr6', name: '安装', sort: 6, active: 1 }
  ];

  var accounts = [
    { id: 'a1', name: '建设银行卡', kind: 'BANK', opening_cents: C(20000), opening_on: '2025-01-01', sort: 1, closed_at: null, deleted_at: null },
    { id: 'a2', name: '微信零钱', kind: 'WECHAT', opening_cents: C(12877.55), opening_on: '2025-01-01', sort: 2, closed_at: null, deleted_at: null },
    { id: 'a3', name: '招商银行卡', kind: 'BANK', opening_cents: C(15000), opening_on: '2025-01-01', sort: 3, closed_at: null, deleted_at: null },
    { id: 'a4', name: '现金', kind: 'CASH', opening_cents: 0, opening_on: '2025-01-01', sort: 4, closed_at: null, deleted_at: null },
    { id: 'a5', name: '旧工资卡', kind: 'BANK', opening_cents: 0, opening_on: '2024-11-01', sort: 5, closed_at: '2025-03-05T02:00:00Z', deleted_at: null }
  ];

  var parties = [
    { id: 'p1', type: 'WORKER', name: '木工老张', phone: '138 0000 0001', trade_id: 'tr1', note: '木工', active: 1 },
    { id: 'p2', type: 'WORKER', name: '水电赵师傅', phone: '138 0000 0005', trade_id: 'tr4', note: '水电', active: 1 },
    { id: 'p6', type: 'WORKER', name: '泥工师傅', phone: '138 0000 0007', trade_id: 'tr2', note: '泥工 · 有单价体系 · 47 项', active: 1 },
    { id: 'p3', type: 'CREW', name: '泥工老李班组', phone: '138 0000 0002', trade_id: 'tr2', note: '瓦工 · 6 人', active: 1 },
    { id: 'p4', type: 'SUPPLIER', name: '金牌管业供销部', phone: '138 0000 0003', trade_id: null, note: '五金电料', active: 1 },
    { id: 'p5', type: 'SUPPLIER', name: '瓷砖东哥', phone: '138 0000 0004', trade_id: null, note: '泥工辅材', active: 1 },
    { id: 'p7', type: 'OWNER', name: '业主王先生', phone: '138 1122 3344', trade_id: null, note: '保利天悦 12-201', active: 1 }
  ];

  /* GZ-RB-028 v9：项目补报价字段（预算毛利阶段的接单判断依据）。
     quote_state: DRAFT 草稿 / QUOTED 已报价 / ACCEPTED 已接单 / REJECTED 标记不可行报价
     target_margin_bp: 报价目标毛利率（基点，2000 = 20%） */
  var projects = [
    { id: 'pj1', code: 'GZ-2025-01', name: '保利天悦 12-201 雅苑全案', short: '雅苑全案', owner_name: '王先生', owner_phone: '138 1122 3344', address: '滨江区闻涛路保利天悦 12 幢 201 室', manager: '陈工长', contract_cents: C(380000), start_on: '2025-04-10', duration_days: 75, workday_mode: 1, planned_end_on: '2025-07-15', status: 'ACTIVE', archived_at: null, note: '雅苑全案 · 全包', quote_state: 'ACCEPTED', target_margin_bp: 2000, quote_note: '' },
    { id: 'pj2', code: 'GZ-2025-02', name: '绿城西溪诚园 5-802 现代极简', short: '现代极简', owner_name: '李女士', owner_phone: '139 0000 5566', address: '西湖区西溪诚园 5 幢 802 室', manager: '陈工长', contract_cents: C(260000), start_on: '2025-03-01', duration_days: 60, workday_mode: 1, planned_end_on: '2025-05-25', status: 'ACTIVE', archived_at: null, note: '现代极简', quote_state: 'ACCEPTED', target_margin_bp: 1800, quote_note: '' },
    { id: 'pj3', code: 'GZ-2025-03', name: '万科星光耀 3-1401 旧房翻新', short: '旧房翻新', owner_name: '张总', owner_phone: '136 0000 7788', address: '拱墅区万科星光耀 3 幢 1401 室', manager: '陈工长', contract_cents: C(145000), start_on: '2025-02-15', duration_days: 45, workday_mode: 1, planned_end_on: '2025-04-15', status: 'DONE', archived_at: null, note: '旧房翻新', quote_state: 'ACCEPTED', target_margin_bp: 2000, quote_note: '' },
    { id: 'pj4', code: 'GZ-2024-12', name: '金地翡翠城 8-301 精装局改', short: '精装局改', owner_name: '赵老师', owner_phone: '137 0000 9900', address: '余杭区金地翡翠城 8 幢 301 室', manager: '陈工长', contract_cents: C(68000), start_on: '2024-12-01', duration_days: 30, workday_mode: 1, planned_end_on: '2025-01-10', status: 'CLOSED', archived_at: null, note: '精装局改 · 已结清', quote_state: 'REJECTED', target_margin_bp: 1500, quote_note: '预算毛利率仅 10%，低于 15% 接单底线，已放弃' }
  ];

  function node(id, pj, seq, name, ratio, amount, due, state, completed, short) {
    return { id: id, project_id: pj, seq: seq, name: name, short: short || name, ratio_bp: ratio, amount_cents: C(amount), due_on: due, state: state, completed_on: completed || null };
  }
  var nodes = [
    node('n1', 'pj1', 1, '拆除与墙体砌筑', 1500, 57000, '2025-04-22', 'DONE', '2025-04-20', '拆除'),
    node('n2', 'pj1', 2, '水电开槽排管完工', 2500, 95000, '2025-05-12', 'DONE', '2025-05-08', '水电'),
    node('n3', 'pj1', 3, '泥瓦铺贴与木作吊顶', 3000, 114000, '2025-05-24', 'IN_PROGRESS', null, '泥瓦铺贴'),
    node('n4', 'pj1', 4, '油漆乳胶漆涂刷', 2000, 76000, '2025-06-20', 'PLANNED'),
    node('n5', 'pj1', 5, '设备安装与竣工验收', 1000, 38000, '2025-07-15', 'PLANNED'),
    node('n6', 'pj2', 1, '拆改与水电', 3000, 78000, '2025-03-20', 'DONE', '2025-03-18'),
    node('n7', 'pj2', 2, '泥瓦与防水', 2500, 65000, '2025-04-15', 'DONE', '2025-04-12'),
    node('n8', 'pj2', 3, '木作与油漆', 3000, 78000, '2025-05-10', 'DONE', '2025-05-08'),
    node('n9', 'pj2', 4, '安装与验收', 1500, 39000, '2025-06-10', 'IN_PROGRESS'),
    node('n10', 'pj3', 1, '拆改与水电', 5000, 72500, '2025-02-25', 'DONE', '2025-02-24'),
    node('n11', 'pj3', 2, '泥瓦与木作', 3000, 43500, '2025-03-20', 'DONE', '2025-03-18'),
    node('n12', 'pj3', 3, '油漆与安装', 2000, 29000, '2025-04-15', 'DONE', '2025-04-14'),
    node('n13', 'pj4', 1, '拆改与水电', 6000, 40800, '2024-12-20', 'DONE', '2024-12-18'),
    node('n14', 'pj4', 2, '泥瓦油漆与安装', 4000, 27200, '2025-01-10', 'DONE', '2025-01-08')
  ];

  /* GZ-RB-028 v9：预算毛利明细（按项目 / 工序 / 工程量拆分）。
     node_id 为空 = 项目级公共成本；node_id 非空 = 挂到该工序节点。
     process_id（v10）指向工序类别库，预算页按它分组、可从档案套用标准成本项。
     amount_cents 与 domain.lineAmount 同公式（floor((qty_milli*unit_cost+500)/1000)），保证预算与结算口径一致。 */
  var PROCESS_BY_NODE = {
    n1: 'pr1', n2: 'pr2', n3: 'pr3', n4: 'pr4', n5: 'pr5',
    n6: 'pr2', n7: 'pr3', n8: 'pr3', n9: 'pr5',
    n10: 'pr1', n11: 'pr3', n12: 'pr4', n13: 'pr1', n14: 'pr3'
  };
  function budget(id, pj, nodeId, name, costType, qty, unit, unitPrice, note) {
    var qm = Math.round(qty * 1000);
    var up = C(unitPrice);
    return {
      id: id, project_id: pj, node_id: nodeId || null,
      process_id: PROCESS_BY_NODE[nodeId] || 'pr6',
      name: name, cost_type: costType,
      qty_milli: qm, unit: unit, unit_cost_cents: up,
      amount_cents: Math.floor((qm * up + 500) / 1000), note: note || ''
    };
  }
  var budgets = [
    /* pj1 保利天悦：预算总成本 296,900，预算毛利 83,100 → 毛利率 21.9%（目标 20%） */
    budget('b01', 'pj1', 'n1', '拆除人工', 'LABOR', 120, '㎡', 45),
    budget('b02', 'pj1', 'n1', '垃圾清运', 'OTHER', 1, '项', 1500),
    budget('b03', 'pj1', 'n2', '水电人工', 'LABOR', 1, '项', 28000),
    budget('b04', 'pj1', 'n2', 'PPR 管材与辅料', 'MATERIAL', 1, '批', 16000),
    budget('b05', 'pj1', 'n3', '泥工分包', 'SUBCONTRACT', 1, '项', 95000),
    budget('b06', 'pj1', 'n3', '木作人工', 'LABOR', 1, '项', 38000),
    budget('b07', 'pj1', 'n3', '瓷砖与辅材', 'MATERIAL', 1, '批', 32000),
    budget('b08', 'pj1', 'n4', '油漆材料', 'MATERIAL', 1, '批', 22000),
    budget('b09', 'pj1', 'n4', '油漆人工', 'LABOR', 1, '项', 18000),
    budget('b10', 'pj1', 'n5', '安装人工', 'LABOR', 1, '项', 12000),
    budget('b11', 'pj1', 'n5', '设备辅材', 'MATERIAL', 1, '批', 6000),
    budget('b12', 'pj1', null, '项目管理与杂费', 'OTHER', 1, '项', 15000),
    budget('b13', 'pj1', null, '机械台班', 'MACHINE', 1, '台班', 8000),

    /* pj2 绿城：预算总成本 208,000，预算毛利 52,000 → 20.0%（目标 18%） */
    budget('b14', 'pj2', 'n6', '拆改水电人工', 'LABOR', 1, '项', 32000),
    budget('b15', 'pj2', 'n6', '拆改水电材料', 'MATERIAL', 1, '批', 20000),
    budget('b16', 'pj2', 'n7', '泥瓦分包', 'SUBCONTRACT', 1, '项', 46000),
    budget('b17', 'pj2', 'n7', '泥瓦材料', 'MATERIAL', 1, '批', 18000),
    budget('b18', 'pj2', 'n8', '木作油漆人工', 'LABOR', 1, '项', 40000),
    budget('b19', 'pj2', 'n8', '木作油漆材料', 'MATERIAL', 1, '批', 26000),
    budget('b20', 'pj2', 'n9', '安装人工', 'LABOR', 1, '项', 14000),
    budget('b21', 'pj2', null, '项目管理费', 'OTHER', 1, '项', 12000),

    /* pj3 万科（已完工，作历史对标样本）：预算 116,000，毛利率 20.0% */
    budget('b22', 'pj3', 'n10', '拆改水电人工', 'LABOR', 1, '项', 30000),
    budget('b23', 'pj3', 'n10', '拆改材料', 'MATERIAL', 1, '批', 18000),
    budget('b24', 'pj3', 'n11', '泥瓦木作分包', 'SUBCONTRACT', 1, '项', 34000),
    budget('b25', 'pj3', 'n11', '泥瓦木作材料', 'MATERIAL', 1, '批', 14000),
    budget('b26', 'pj3', 'n12', '油漆安装人工', 'LABOR', 1, '项', 12000),
    budget('b27', 'pj3', 'n12', '油漆安装材料', 'MATERIAL', 1, '批', 8000),

    /* pj4 金地（已结清）：预算 61,200，毛利率仅 10% → 低于 15% 底线，标记不可行报价 */
    budget('b28', 'pj4', 'n13', '拆改水电人工', 'LABOR', 1, '项', 24000),
    budget('b29', 'pj4', 'n13', '拆改材料', 'MATERIAL', 1, '批', 16000),
    budget('b30', 'pj4', 'n14', '泥瓦油漆分包', 'SUBCONTRACT', 1, '项', 21200)
  ];

  /* GZ-RB-028b v10：工序类别库 + 标准成本项库（基础业务档案，跨项目复用）。
     预算明细按工序分组、成本项可从档案一键套用，用户可在「我的 → 基础业务档案」里改名称与标准成本项。
     回滚：删除两个集合与 store 的 ver < 10 分支，预算页回到按项目节点分组。 */
  var processes = [
    { id: 'pr1', name: '拆除与墙体砌筑', short: '拆除', sort: 1, active: 1, builtin: 1, note: '' },
    { id: 'pr2', name: '水电开槽排管完工', short: '水电', sort: 2, active: 1, builtin: 1, note: '' },
    { id: 'pr3', name: '泥瓦铺贴与木作吊顶', short: '泥瓦铺贴', sort: 3, active: 1, builtin: 1, note: '' },
    { id: 'pr4', name: '油漆乳胶漆涂刷', short: '油漆', sort: 4, active: 1, builtin: 1, note: '' },
    { id: 'pr5', name: '设备安装与竣工验收', short: '安装验收', sort: 5, active: 1, builtin: 1, note: '' },
    { id: 'pr6', name: '项目级公共成本', short: '项目级', sort: 6, active: 1, builtin: 1, note: '不分工序的管理费、机械台班等' }
  ];

  /* 标准成本项：挂在工序下，套用到项目预算时按项目实际情况改数量与单价 */
  function costTpl(id, pr, name, type, qty, unit, price, sort) {
    return {
      id: id, process_id: pr, name: name, cost_type: type,
      qty_milli: Math.round(qty * 1000), unit: unit, unit_cost_cents: C(price),
      note: '', sort: sort, active: 1
    };
  }
  var costTemplates = [
    costTpl('ct01', 'pr1', '拆除人工', 'LABOR', 120, '㎡', 45, 1),
    costTpl('ct02', 'pr1', '垃圾清运', 'OTHER', 1, '项', 1500, 2),
    costTpl('ct03', 'pr2', '水电人工', 'LABOR', 1, '项', 28000, 1),
    costTpl('ct04', 'pr2', 'PPR 管材与辅料', 'MATERIAL', 1, '批', 16000, 2),
    costTpl('ct05', 'pr3', '泥工分包', 'SUBCONTRACT', 1, '项', 95000, 1),
    costTpl('ct06', 'pr3', '木作人工', 'LABOR', 1, '项', 38000, 2),
    costTpl('ct07', 'pr3', '瓷砖与辅材', 'MATERIAL', 1, '批', 32000, 3),
    costTpl('ct08', 'pr4', '油漆材料', 'MATERIAL', 1, '批', 22000, 1),
    costTpl('ct09', 'pr4', '油漆人工', 'LABOR', 1, '项', 18000, 2),
    costTpl('ct10', 'pr5', '安装人工', 'LABOR', 1, '项', 12000, 1),
    costTpl('ct11', 'pr5', '设备辅材', 'MATERIAL', 1, '批', 6000, 2),
    costTpl('ct12', 'pr6', '项目管理与杂费', 'OTHER', 1, '项', 15000, 1),
    costTpl('ct13', 'pr6', '机械台班', 'MACHINE', 1, '台班', 8000, 2)
  ];

  function txn(o) {
    return Object.assign({
      id: '', serial_no: '', type: 'EXPENSE', amount_cents: 0, occurred_on: '2025-05-18',
      category_id: 'co1', project_id: null, project_node_id: null, party_id: null,
      account_id: 'a1', to_account_id: null, settlement_id: null, note: '',
      counted_in_balance: 1, settle_state: 'SETTLED', settled_on: null, review_state: 'NORMAL',
      due_on: null, handler_name: '陈工长', source: 'DEMO', created_at: '', updated_at: '',
      deleted_at: null, rev: 1
    }, o);
  }

  var txns = [
    /* ── 4 月及以前（形成期初 139,300） ───────────────── */
    txn({ id: 't01', serial_no: 'TX-20250115-0001', type: 'INCOME', amount_cents: C(68000), occurred_on: '2025-01-15', category_id: 'ci3', project_id: 'pj4', party_id: 'p7', account_id: 'a1', due_on: '2025-01-15', settled_on: '2025-01-15', note: '金地翡翠城结算尾款' }),
    txn({ id: 't02', serial_no: 'TX-20250120-0002', type: 'EXPENSE', amount_cents: C(32000), occurred_on: '2025-01-20', category_id: 'co5', project_id: 'pj4', account_id: 'a1', due_on: '2025-01-20', settled_on: '2025-01-20' }),
    txn({ id: 't03', serial_no: 'TX-20250210-0003', type: 'EXPENSE', amount_cents: C(20000), occurred_on: '2025-02-10', category_id: 'co1', project_id: 'pj4', account_id: 'a1', due_on: '2025-02-10', settled_on: '2025-02-10' }),
    txn({ id: 't04', serial_no: 'TX-20250318-0004', type: 'INCOME', amount_cents: C(120000), occurred_on: '2025-03-18', category_id: 'ci1', project_id: 'pj3', account_id: 'a1', due_on: '2025-03-18', settled_on: '2025-03-18', note: '万科星光耀进度款' }),
    txn({ id: 't05', serial_no: 'TX-20250305-0005', type: 'EXPENSE', amount_cents: C(30000), occurred_on: '2025-03-05', category_id: 'co1', project_id: 'pj3', account_id: 'a1', due_on: '2025-03-05', settled_on: '2025-03-05' }),
    txn({ id: 't06', serial_no: 'TX-20250320-0006', type: 'EXPENSE', amount_cents: C(26000), occurred_on: '2025-03-20', category_id: 'co5', project_id: 'pj3', account_id: 'a1', due_on: '2025-03-20', settled_on: '2025-03-20' }),
    txn({ id: 't07', serial_no: 'TX-20250402-0007', type: 'EXPENSE', amount_cents: C(40000), occurred_on: '2025-04-02', category_id: 'co1', project_id: 'pj3', account_id: 'a1', due_on: '2025-04-02', settled_on: '2025-04-02' }),
    txn({ id: 't08', serial_no: 'TX-20250405-0008', type: 'EXPENSE', amount_cents: C(1350), occurred_on: '2025-04-05', category_id: 'co6', project_id: 'pj1', account_id: 'a2', due_on: '2025-04-05', settled_on: '2025-04-05' }),
    txn({ id: 't09', serial_no: 'TX-20250420-0009', type: 'INCOME', amount_cents: C(57000), occurred_on: '2025-04-20', category_id: 'ci1', project_id: 'pj1', project_node_id: 'n1', party_id: 'p7', account_id: 'a1', due_on: '2025-04-20', settled_on: '2025-04-20', note: '拆除节点款' }),
    txn({ id: 't10', serial_no: 'TX-20250428-0010', type: 'EXPENSE', amount_cents: C(4227.55), occurred_on: '2025-04-28', category_id: 'co8', project_id: null, account_id: 'a1', due_on: '2025-04-28', settled_on: '2025-04-28', note: '现场杂项（期初结转）' }),

    /* ── 5 月（10 笔） ───────────────────────────────── */
    txn({ id: 't11', serial_no: 'TX-20250505-0011', type: 'EXPENSE', amount_cents: C(6500), occurred_on: '2025-05-05', category_id: 'co1', project_id: 'pj1', party_id: 'p2', account_id: 'a2', due_on: '2025-05-05', settled_on: '2025-05-05', note: '水电工费' }),
    txn({ id: 't12', serial_no: 'TX-20250508-0012', type: 'INCOME', amount_cents: C(35000), occurred_on: '2025-05-08', category_id: 'ci1', project_id: 'pj2', party_id: 'p7', account_id: 'a1', due_on: '2025-05-08', settled_on: '2025-05-08', note: '绿城进度款' }),
    txn({ id: 't13', serial_no: 'TX-20250514-0013', type: 'EXPENSE', amount_cents: C(3200), occurred_on: '2025-05-14', category_id: 'co4', project_id: 'pj2', account_id: 'a2', due_on: '2025-05-14', settled_on: '2025-05-14', note: '乳胶漆' }),
    txn({ id: 't14', serial_no: 'TX-20250515-0014', type: 'EXPENSE', amount_cents: C(7800), occurred_on: '2025-05-15', category_id: 'co3', project_id: 'pj1', party_id: 'p4', account_id: 'a3', due_on: '2025-05-15', settle_state: 'UNSETTLED', note: 'PPR 双层管' }),
    txn({ id: 't15', serial_no: 'TX-20250517-0015', type: 'EXPENSE', amount_cents: C(4600), occurred_on: '2025-05-17', category_id: 'co1', project_id: 'pj2', party_id: 'p3', account_id: 'a3', due_on: '2025-05-17', settle_state: 'UNSETTLED', note: '泥工点工 6 人' }),
    txn({ id: 't16', serial_no: 'TX-20250518-0031', type: 'EXPENSE', amount_cents: C(5300), occurred_on: '2025-05-18', category_id: 'co1', project_id: 'pj1', party_id: 'p1', account_id: 'a2', due_on: '2025-05-18', settle_state: 'UNSETTLED', note: '客厅悬浮吊顶工费', attachment: 'assets/img/voucher-1.jpg' }),
    txn({ id: 't17', serial_no: 'TX-20250518-0017', type: 'INCOME', amount_cents: C(42000), occurred_on: '2025-05-18', category_id: 'ci1', project_id: 'pj1', project_node_id: 'n2', party_id: 'p7', account_id: 'a1', due_on: '2025-05-18', settled_on: '2025-05-18', note: '水电节点进度款' }),
    txn({ id: 't18', serial_no: 'TX-20250518-0018', type: 'EXPENSE', amount_cents: C(2850), occurred_on: '2025-05-18', category_id: 'co2', project_id: 'pj1', party_id: 'p5', account_id: 'a1', due_on: '2025-05-15', settle_state: 'UNSETTLED', review_state: 'PENDING', note: '已付款，归属待确认' }),
    txn({ id: 't19', serial_no: 'TX-20250518-0019', type: 'EXPENSE', amount_cents: C(4227.55), occurred_on: '2025-05-18', category_id: 'co1', project_id: 'pj1', party_id: 'p6', account_id: 'a1', settlement_id: 'st1', due_on: '2025-05-18', settled_on: '2025-05-18', note: '结算单首付' }),
    txn({ id: 't20', serial_no: 'TX-20250517-0020', type: 'TRANSFER', amount_cents: C(15000), occurred_on: '2025-05-17', category_id: 'ct2', account_id: 'a1', to_account_id: 'a2', settle_state: 'SETTLED', settled_on: '2025-05-17', note: '提备用金' })
  ];
  txns.forEach(function (t) {
    t.created_at = t.occurred_on + 'T02:24:00Z';
    t.updated_at = t.created_at;
  });

  var priceBooks = [
    { id: 'pb1', party_id: 'p6', name: '泥工 2025 标准价', trade_id: 'tr2', is_default: 1, note: '用于结算单自动带价 · 最近更新 2025-05-10', updated_on: '2025-05-10' },
    { id: 'pb2', party_id: 'p6', name: '泥工 2024 老价', trade_id: 'tr2', is_default: 0, note: '历史价，仅供对账参考', updated_on: '2024-08-01' },
    { id: 'pb3', party_id: 'p1', name: '木工 2025 标准价', trade_id: 'tr1', is_default: 1, note: '木作按展开面积', updated_on: '2025-04-18' }
  ];

  function pi(id, book, zone, name, unit, price, sort) {
    return { id: id, book_id: book, zone_hint: zone, name: name, unit: unit, unit_price_cents: C(price), note: '', sort: sort, active: 1 };
  }
  var priceItems = [
    pi('pi1', 'pb1', '主卫', '60*120 地砖铺贴', '㎡', 65, 1),
    pi('pi2', 'pb1', '主卫', '60*120 墙砖铺贴', '㎡', 65, 2),
    pi('pi3', 'pb1', '主卫', '碰角', 'm', 25, 3),
    pi('pi4', 'pb1', '主卫', '墙面归方找平', '㎡', 15, 4),
    pi('pi5', 'pb1', '主卫', '防水二次找平', '项', 100, 5),
    pi('pi6', 'pb1', '屋顶', '地砖拼花', '㎡', 50, 6),
    pi('pi7', 'pb1', '屋顶', '地面找平', '㎡', 20, 7),
    pi('pi8', 'pb1', '屋顶', '楼梯踏步', '步', 100, 8),
    pi('pi9', 'pb1', '屋顶', '墙面砖铺贴', '㎡', 50, 9),
    pi('pi10', 'pb1', '客餐厅', '地面 70*150 地砖铺贴', '㎡', 65, 10),
    pi('pi11', 'pb1', '客餐厅', '地暖保护垫层', '㎡', 12, 11),
    pi('pi12', 'pb1', '客餐厅', '地脚线', 'm', 20, 12),
    pi('pi13', 'pb3', '客餐厅', '轻钢龙骨石膏板吊顶', '㎡', 95, 1),
    pi('pi14', 'pb3', '卧室', '衣柜柜体', '㎡', 420, 2),
    pi('pi15', 'pb3', '客餐厅', '木饰面安装', '㎡', 160, 3)
  ];

  var settlements = [
    { id: 'st1', project_id: 'pj1', party_id: 'p6', title: '泥工工资结算单', subtotal_cents: 2347415, adjustment_cents: 0, total_cents: 2347415, status: 'CONFIRMED', issued_on: '2025-04-20', note: '泥工班组 4 月至 5 月现场施工', deleted_at: null }
  ];
  var settlementLines = (root.GZ_SETTLEMENT ? root.GZ_SETTLEMENT.lines : []).map(function (l) {
    return { id: 'sl' + l.seq, settlement_id: 'st1', seq: l.seq, zone: l.zone, name: l.name, unit: l.unit, qty_milli: l.qty_milli, unit_price_cents: l.unit_price_cents, amount_cents: l.amount_cents, note: l.note, visible: !!l.visible, price_item_id: null };
  });

  var settings = {
    /* GZ-RB-019 新装默认浅色；回滚：改回 theme: null */
    theme: 'light', wall: false, privacy: false, haptic: true, fontSize: 1,
    remindDays: 7, remindOn: true, dailyRemind: false, dailyRemindAt: '20:30',
    caliber: false, keepOriginal: false, maskDefault: false, lock: false,
    /* GZ-RB-027 锁屏凭据：默认走系统锁屏，专属密码未设置。
       旧版明文 lockPin 已在 store 迁移 v7 中剥离。
       appLen = 已设密码位数（未设置时为 null）。 */
    lockAuth: { mode: 'SYSTEM', appEnabled: false, appSalt: null, appHash: null, appLen: null, appHint: '', updatedAt: null },
    /* GZ-RB-028 毛利预警规则（全局默认，默认关闭避免一开就满屏红条）。
       minMarginPct 最低毛利率 / maxCostRatioPct 成本占合同比上限 /
       cashFloorCents 可用现金安全垫 / overstatePct 虚高容忍（发生成本与现金口径毛利率差）。 */
    marginAlert: { enabled: false, minMarginPct: 10, maxCostRatioPct: 90, cashFloorCents: 500000, overstatePct: 5, inApp: true }
  };

  var cloud = {
    loggedIn: true, phone: '138****3344', enabled: true, auto: true, wifiOnly: true,
    status: 'ok', lastBackupAt: '2025-11-29 09:12', lastSize: '46.2 MB', used: '138 MB',
    backups: [
      { id: 'cb1', at: '2025-11-29 09:12', size: '46.2 MB', kind: '自动', txns: 16, projects: 4, settlements: 1, device: '陈工长的手机', latest: true },
      { id: 'cb2', at: '2025-11-28 21:40', size: '46.1 MB', kind: '自动', txns: 16, projects: 4, settlements: 1, device: '陈工长的手机', latest: false },
      { id: 'cb3', at: '2025-11-27 18:05', size: '45.8 MB', kind: '手动', txns: 15, projects: 4, settlements: 1, device: '陈工长的手机', latest: false }
    ]
  };

  var snapshots = [
    { id: 'sn1', at: '2025-11-29 09:12', kind: '自动', label: '升级前', txns: 16, projects: 4, size: '2.1 MB', checksum_ok: true },
    { id: 'sn2', at: '2025-11-25 18:40', kind: '手动', label: '对账前', txns: 15, projects: 4, size: '2.0 MB', checksum_ok: true }
  ];

  var trash = [
    { id: 'tr_1', entity: 'txn', entity_id: 'tx_del_1', title: '工人工费 · 老张', sub: '保利天悦 12-201 · −¥5,300.00', deleted_on: '2025-05-28', days_left: 28, meta: '流水' },
    { id: 'tr_2', entity: 'project', entity_id: 'pj_del_1', title: '金地翡翠城 8-301', sub: '无流水', deleted_on: '2025-05-16', days_left: 16, meta: '项目' },
    { id: 'tr_3', entity: 'category', entity_id: 'cd_del_1', title: '其他支出', sub: '未被引用', deleted_on: '2025-05-01', days_left: 2, meta: '分类' }
  ];

  var exportsLog = [
    { id: 'ex1', title: '账表已导出', name: '工账账表_2025-05_20251129.xlsx · 38 KB', at: '今天 09:20', meta: '4 张表', kind: 'xlsx' },
    { id: 'ex2', title: '完整备份已保存', name: '工账备份_2025-05_20251129.gzj · 2.1 MB', at: '今天 09:12', meta: '不加密', kind: 'gzj' }
  ];

  var templates = [
    { id: 'tp1', name: '木工老张 · 工费', category: '工人工费', party: '木工老张', project: '保利天悦 12-201', account: '微信零钱', amount: 5300, builtin: 1 },
    { id: 'tp2', name: '瓷砖东哥 · 辅材', category: '泥工辅材', party: '瓷砖东哥', project: '保利天悦 12-201', account: '建设银行卡', amount: 0, builtin: 1 },
    { id: 'tp3', name: '业主进度款', category: '工程进度款', party: '业主王先生', project: '保利天悦 12-201', account: '建设银行卡', amount: 42000, builtin: 1 },
    { id: 'tp4', name: '泥工师傅 · 结算款', category: '工人工费', party: '泥工师傅', project: '保利天悦 12-201', account: '建设银行卡', amount: 0, builtin: 1 }
  ];

  GZ.seed = {
    version: 2,
    /* GZ-RB-028b：工序库与标准成本项库的出厂内容（store 的 v10 迁移直接复用，避免两处各写一份） */
    processSeed: function () { return GZ.clone(processes); },
    costTemplateSeed: function () { return GZ.clone(costTemplates); },
    /* 演示账本锚定在 2025-05-18 的样本；首次生成时整体平移到 anchor（默认设备今天），
       保证示例数据落在本月且相对关系、单号日期一致。 */
    build: function (anchor) {
      var a = anchor || GZ.seed.anchor || GZ.nowISO();
      var delta = GZ.diffDays(a, '2025-05-18');
      var now = new Date().toISOString();
      var db = {
        meta: {
          schema_version: 10, seed_version: 1, demo: true,
          business_date: a, ledger_start: '2025-01-01',
          first_open_at: now, last_check_at: now
        },
        profile: { id: 'me', name: '陈工长', phone: '138 1122 3344', years_experience: 12, team_id: 'team1', avatar_path: '' },
        team: { id: 'team1', name: '杭州天成精工工长组', note: '4 个在施工程 · 100% 验收达标' },
        trades: GZ.clone(trades),
        parties: GZ.clone(parties),
        categories: GZ.clone(categories),
        accounts: GZ.clone(accounts),
        projects: GZ.clone(projects),
        nodes: GZ.clone(nodes),
        budgets: GZ.clone(budgets),
        processes: GZ.clone(processes),
        costTemplates: GZ.clone(costTemplates),
        txns: GZ.clone(txns),
        /* P1-17：种子补 2 条现场记事，首装即可看到「事」与「账」的分工；不改任何金额 */
        memos: [
          { id: 'memo1', text: '周三前把 3 层卫生间防水做完', status: 'OPEN', done_at: null,
            project_id: 'pj1', remind_ms: Date.parse(a + 'T17:00:00'), txn_id: null,
            created_at: a + 'T08:30:00.000Z', updated_at: a + 'T08:30:00.000Z', deleted_at: null },
          { id: 'memo2', text: '提醒王师傅补交 2 张瓷砖收据', status: 'OPEN', done_at: null,
            project_id: 'pj1', remind_ms: null, txn_id: null,
            created_at: a + 'T08:35:00.000Z', updated_at: a + 'T08:35:00.000Z', deleted_at: null }
        ],
        settlements: GZ.clone(settlements),
        settlementLines: GZ.clone(settlementLines),
        priceBooks: GZ.clone(priceBooks),
        priceItems: GZ.clone(priceItems),
        snapshots: GZ.clone(snapshots),
        cloud: GZ.clone(cloud),
        trash: GZ.clone(trash),
        exports: GZ.clone(exportsLog),
        templates: GZ.clone(templates),
        settings: GZ.clone(settings),
        audit: []
      };
      shiftDemoDates(db, delta, a);
      db.meta.ledger_start = shiftISO('2025-01-01', delta, a);
      /* GZ-RB-020 v5 结构：每个非业主对象一套默认体系 + 明细引用单价条目（口径同 store.migrate v5） */
      ensureDefaultBooks(db);
      backfillPriceRefs(db);
      /* GZ-RB-021 v6 结构：项目合同编号（工程代码同规则、全库唯一） */
      ensureContractNos(db);
      /* 平移后可能越过今天，统一把单号日期对齐到实际发生日 */
      (db.txns || []).forEach(function (t) {
        if (/^TX-\d{8}-\d+$/.test(t.serial_no || '') && GZ.isRealDate(t.occurred_on)) {
          t.serial_no = 'TX-' + t.occurred_on.replace(/-/g, '') + '-' + t.serial_no.slice(12);
        }
      });
      return db;
    }
  };

  /* GZ-RB-021：项目合同编号（生成规则与工程代码一致：GZ-年份-序号，全库唯一） */
  function ensureContractNos(db) {
    var ps = db.projects || [];
    ps.forEach(function (p) {
      if (!p || p.deleted_at || p.contract_no) return;
      var yy = GZ.parseISO(p.start_on || (db.meta && db.meta.business_date) || GZ.nowISO()).getFullYear();
      p.contract_no = GZ.genContractNo(ps, yy);
    });
  }

  /* GZ-RB-020：每个非业主对象一套默认单价体系；同一对象有且只有一套 is_default=1 */
  function ensureDefaultBooks(db) {
    var today = (db.meta && db.meta.business_date) || GZ.nowISO();
    (db.parties || []).forEach(function (p) {
      if (!p || p.deleted_at || p.type === 'OWNER') return;
      var mine = db.priceBooks.filter(function (b) { return b.party_id === p.id && !b.deleted_at; });
      if (mine.length) return;
      db.priceBooks.push({
        id: 'pb-' + p.id, party_id: p.id, trade_id: p.trade_id || null,
        name: p.name + ' 标准价', is_default: 1, note: '对象专属单价体系',
        created_at: today, updated_at: today, updated_on: today, deleted_at: null
      });
    });
    (db.parties || []).forEach(function (p) {
      var mine = db.priceBooks.filter(function (b) { return b.party_id === p.id && !b.deleted_at; });
      if (!mine.length) return;
      var def = mine.filter(function (b) { return !!b.is_default; })[0] || mine[0];
      mine.forEach(function (b) { b.is_default = (b === def) ? 1 : 0; });
    });
  }

  /* GZ-RB-020：按结算对象的默认体系回填明细的单价条目引用（只补引用，不改金额与数量） */
  function backfillPriceRefs(db) {
    var stById = {};
    (db.settlements || []).forEach(function (s) { if (s && s.id) stById[s.id] = s; });
    (db.settlementLines || []).forEach(function (l) {
      if (!l || l.price_item_id) return;
      var st = stById[l.settlement_id];
      if (!st || !st.party_id) return;
      var mine = db.priceBooks.filter(function (b) { return b.party_id === st.party_id && !b.deleted_at; });
      var def = mine.filter(function (b) { return !!b.is_default; })[0] || mine[0];
      if (!def) return;
      var pool = db.priceItems.filter(function (i) {
        return i.book_id === def.id && !i.deleted_at && i.active !== 0;
      });
      var hit = GZ.findPriceItem(pool, l.name, l.zone, l.unit);
      if (hit) l.price_item_id = hit.id;
    });
  }

  /* 批量平移演示数据里的日期与单号，保持相对顺序；只处理日期型字段。
     平移后不晚于 cap（默认锚定日），避免示例账出现未来流水。 */
  function shiftDemoDates(node, delta, cap) {
    if (!delta || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(function (x) { shiftDemoDates(x, delta, cap); }); return; }
    Object.keys(node).forEach(function (k) {
      var v = node[k];
      if (typeof v === 'string') {
        if (k === 'serial_no' && /^TX-\d{8}-\d+$/.test(v)) {
          var iso = v.slice(3, 7) + '-' + v.slice(7, 9) + '-' + v.slice(9, 11);
          node[k] = 'TX-' + shiftISO(iso, delta, cap).replace(/-/g, '') + v.slice(11);
        } else if (/(^|_)(on|at)$/.test(k) && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
          node[k] = shiftISO(v, delta, cap);
        } else if (/(^|_)(on|at)$/.test(k) && /^\d{4}-\d{2}-\d{2}T/.test(v)) {
          node[k] = shiftISO(v.slice(0, 10), delta, cap) + v.slice(10);
        }
        return;
      }
      if (v && typeof v === 'object') shiftDemoDates(v, delta, cap);
    });
  }
  function shiftISO(iso, delta, cap) {
    var d = GZ.parseISO(iso);
    d.setDate(d.getDate() + delta);
    var out = GZ.iso(d);
    return cap && out > cap ? cap : out;
  }
})(window);







