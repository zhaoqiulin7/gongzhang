# 工账 GONGZHANG

工长、项目经理在工地上用的「工程账本」：记一笔、按单价体系出结算单、看项目毛利、对账结清；**无网也能用，联网后自动云备份**。

- 平台：Android 手机（竖屏优先），Kotlin + Jetpack Compose，本地 SQLite（加密）
- 设计：9 屏高保真稿，400×890，深松绿 / 朱红 / 米白纸感
- 状态：架构基线 **v1.1**（2026-11-29），Q1–Q9 / S1–S6 已确认，进入 M0

---

## 仓库结构

```
工账APP/
├── design/              高保真设计稿（9 屏 6 状态）+ 品牌图标 + 设计变量
├── logo标准/            品牌源文件（Logo 构造、色板、图标）
├── ojo-prototype/       原始参考原型（功能来源，已本地化）
└── docs/architecture/   ★ 架构文档集
```

## 架构文档（从这一份开始）

| 文件 | 内容 |
| --- | --- |
| [总览](docs/architecture/00-总览.md) | 一页看懂：分层、十个域、六个决策 |
| [产品与范围](docs/architecture/01-产品与范围.md) | 用户、场景、MVP 边界、指标 |
| [功能架构](docs/architecture/02-功能架构.md) | 117 条功能编号 + 优先级 + 屏追溯 |
| [信息架构与导航](docs/architecture/03-信息架构与导航.md) | 32 页路由、跳转矩阵、状态矩阵、深链 |
| [业务规则与口径](docs/architecture/04-业务规则与口径.md) | 双口径、四套状态机、结算单规则、15 处修订 |
| [数据模型](docs/architecture/05-数据模型.md) | 19 张表、9 个视图、字段字典、迁移策略 |
| [技术架构](docs/architecture/06-技术架构.md) | 技术栈、14 个模块、关键流程、性能预算 |
| [离线与云备份](docs/architecture/07-离线同步与备份.md) | 本地导出/微信分享、云备份、恢复、换机 |
| [Android 适配与发布](docs/architecture/08-Android适配与发布.md) | 尺寸/权限/通知/合规/上架清单 |
| [路线图与验收](docs/architecture/09-路线图与验收.md) | M0–M5、验收标准、风险 |
| [术语与决策](docs/architecture/10-术语与决策记录.md) | 术语表、20 条 ADR、决策索引 |
| [决策记录](docs/architecture/11-待确认清单.md) | ★ Q1–Q9 / S1–S6 的结论与落地 |
| [变更记录](docs/architecture/CHANGELOG.md) | 每轮改了什么 |
| [架构总图](docs/architecture/architecture.html) | 功能域 / 技术分层 / 记账数据流（可视化） |
| [schema.sql](docs/architecture/schema/schema.sql) | 可执行 SQLite DDL（已实测复算） |
| [备份格式](docs/architecture/schema/backup-format.md) | `.gzj` 明文 / `.gzjx` 加密 容器规范 v2 |
| [演示数据 seed](docs/architecture/schema/seed.json) | 可复算的演示账本 |
| [M0 进度](docs/architecture/M0-进度.md) | 页面设计清单、自检与已知问题 |
| [演示数据口径](docs/architecture/12-演示数据口径.md) | 唯一数据源、闭合等式、前后对照 |
| [平台策略](docs/architecture/13-平台策略.md) | Android 优先、iOS 低成本适配 |

## 四个关键数字

- 示例账本：本月已收 **77,000**、已支 **30,250**、结余 **46,750**、可用余额 **186,050**
- 未结清：4 笔 **20,550**；结算单待付 **19,246.60**；今日待办 6 项
- 项目毛利：合同 **380,000** − 实支 **28,027.55** = **351,972.45**（92.6%）
- 真实结算单：47 行明细合计 **23,474.15**（`云顶壹品泥工工资清单.xlsx`，逐行复算一致）

以上数字已用 `schema/schema.sql` 建库重算验证，见第 04 份第 10 节的 19 条单测。

## 先看哪份

- 判断靠不靠谱：总览 → 功能架构第 1、3 节 → 路线图的里程碑
- 准备写代码：技术架构 → 数据模型 + schema.sql → 业务规则 → 路由表
- 评审设计一致性：业务规则第 8 节（15 处修订 + 5 条补充）→ 导航的跳转矩阵
- 准备上架：Android 适配第 11 节清单
