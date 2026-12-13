# Schema 索引

> 项目中数据库结构有三处定义，用途不同，**不要各改各的**。

---

## 一、三处定义

| # | 位置 | 形态 | 角色 |
|---|---|---|---|
| 1 | `01-文档/架构文档/schema/schema.sql` | 可执行 SQLite DDL | **逻辑基准**。19 表 + 9 视图，`PRAGMA user_version = 1`，已用 47 行真实结算单验证 |
| 2 | `03-源码/原生内核-KMP/database/Entities.kt` + `ViewsSql.kt` | Room `@Entity` / `CREATE VIEW` 字符串 | **原生线实现**。Room 不建视图，由 `DatabaseModule` 的 `onCreate` 执行 9 条视图 SQL |
| 3 | `04-数据与Schema/room-schema-v1.json` | 导出的 JSON（51KB） | **Room 编译产物**。version=1，19 entities，0 views，用于迁移比对 |

WebView 交付版当前**没有 SQL schema**，数据在 `app/js/store.js` 的 localStorage JSON 里，结构对齐文档但无约束。
W1 阶段将用第 1 处 `schema.sql` 建库，使交付版也落到同一结构上。

---

## 二、19 张表

| 分组 | 表 | 说明 |
|---|---|---|
| 主体 | `team`、`profile` | 团队与账本主人（单行） |
| 基础档案 | `trade`、`party`、`category`、`account` | 工种、往来对象、分类（14 内置）、账户（期初/注销） |
| 项目 | `project`、`project_node` | 合同额、工期、节点款；节点不存 `received_cents` |
| 记账 | `txn` | 原子事实，只追加不物理删；三个正交状态 |
| 结算 | `settlement`、`settlement_line`、`price_book`、`price_item` | 单价体系与结算单；单价写行时快照 |
| 附件 | `attachment` | 文件路径与元数据，文件本体在 `files/attachments/` |
| 支撑 | `audit_log`、`snapshot`、`tombstone`、`change_log`、`app_meta` | 审计、快照、删除墓碑、变更日志、元信息 |

## 三、9 个视图

| 视图 | 用途 |
|---|---|
| `v_txn_alive` | 未删除流水 |
| `v_account_balance` | 账户余额 = 期初 + 收 − 支 + 转入 − 转出（仅 `counted=1` 且未删） |
| `v_total_balance` | 总可用余额（排除已注销账户） |
| `v_month_summary` | 月度收支汇总 |
| `v_project_pnl` | 项目损益：毛利 = 合同额 − 实际支出 |
| `v_node_progress` | 节点收款进度 |
| `v_party_unsettled` | 往来未结 |
| `v_unsettled_txn` | 未结清流水 |
| `v_settlement_summary` | 结算单已付/待付（`paid = Σ expense(settlement_id=…)`） |

> **「待办」故意不建视图**，由 `TodoService` / `domain.js` 现算，便于注入固定日期做单测。

---

## 四、设计约定（改结构前必读）

| 约定 | 内容 |
|---|---|
| 主键 | UUID 文本 |
| 金额 | 一律 `_cents` INTEGER（整数分），禁止 REAL |
| 软删 | `deleted_at` 时间戳，不做物理删除 |
| 冗余 | 不存合计。账户余额、月结、项目损益、节点已收、结算单已付全部派生 |
| 日期 | 业务日期 `*_on`（DATE）与系统时间 `*_at`（ISO）两套 |
| 枚举 | TEXT + CHECK 约束 |
| 并发 | `rev` 乐观锁 |
| 分页/时长 | 不强依赖 STRICT 表（minSdk 26 的 SQLite 3.18 不支持） |

---

## 五、一致性校验

```powershell
# 原生线：19 表 / 9 视图对照
python android/tools/check_schema.py

# Room 导出 schema 断言（CI 已内置）
#   version == 1 且 entities == 19 且 views == 0

# 演示数据闭合
python 01-文档/架构文档/schema/verify_demo_data.py
```

改表结构时，**三处必须同步**：`schema.sql` → `Entities.kt`/`ViewsSql.kt` → 重新导出 `room-schema-v1.json`，并升版本号 + 补迁移。

### 5.1 只在 WebView 侧的字段与集合（不触发 check_schema）

以下内容仅存在于 WebView 交付版本地账本（`app/js/store.js` 的 JSON），原生 Room 表结构**未同步**，
因此 `check_schema.py` 的 19 表 / 19 列对照不受影响：

| 项 | 引入版本 | 内容 |
|---|---|---|
| 项目扩展字段 | 1.19.0 | `contract_no`、`manager_party_id`、`short` |
| 报价字段 | 1.21.0 | `project.quote_state`、`target_margin_bp`、`quote_note` |
| 成本类型 | 1.21.0 | `category.cost_type`（LABOR / MATERIAL / MACHINE / SUBCONTRACT / OTHER） |
| 预算明细集合 | 1.21.0 | `budgets[]`（项目 / 工序 / 工程量三维拆分） |
| 预警配置 | 1.21.0 | `settings.marginAlert` |
| 工序类别库 | 1.21.1 | `processes[]`（基础业务档案，预算按它分组） |
| 标准成本项库 | 1.21.1 | `costTemplates[]`（挂在工序下，可一键套用到预算） |

> 原生线若要读取这些数据，必须先补 `Migration` 基建（当前仓库无任何 Migration 实现）再按三处同步流程加列，
> 并同步 `check_schema.py` 的列数与 `05-测试与工具/CI/ci.yml` 的实体数断言。登记见 `00-总览/1.0-后续开发清单.md` 第二十二节。
