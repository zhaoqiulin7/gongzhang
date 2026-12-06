# M1 · 工程骨架与记账闭环

> 范围：Gradle 多模块 + Hilt + Room（19 表 / 9 视图）+ Compose 主题与 8 个基础组件 + 记账闭环 + 15 条口径单测。

## 1. 环境结论（先看）

- 本机 **Maven 仓库不可达**（SSL 失败），Gradle 缓存里只有 AGP 8.13 / Kotlin 2.2.20 / JUnit，**没有 Compose、Room、KSP、Hilt**。
- 因此：**纯 Kotlin 的 `:core:domain` 已真实编译并跑通 15 条单测**；`app`、`core:database`、`core:data`、`feature:*`、`designsystem` 的源码与构建文件已交付，但**需联网在 Android Studio 中构建验证**。
- 可离线复现的校验：`tools/run-domain-tests.ps1`、`tools/check_schema.py`（均通过）。

## 2. 模块与依赖方向

```
:app
 └── :feature:home / :feature:entry / :feature:ledger
       └── :core:designsystem  :core:data  :core:domain
                                     └── :core:database (Room)
                                           └── :core:model
:core:domain ── :core:model（纯 Kotlin，不依赖 Android）
```

- `feature` 之间不互相依赖；`domain` 不 import `android.*`；`data` 实现 `database` 的 DAO 与 Hilt 注入。

## 3. 包结构

```
com.gongzhang
├── app/                 GongzhangApp、MainActivity、NavHost
├── core/model/          Money、Txn、Account、Project、枚举
├── core/domain/         LedgerEngine、WorkdayCalculator、TxnValidator
├── core/database/       Entities.kt（19）、ViewsSql.kt（9）、Dao.kt、GongzhangDatabase
├── core/data/           Mappers、Repositories、DatabaseModule（Hilt）
├── core/designsystem/   Theme、Components（8 个）
└── feature/{home,entry,ledger}/  Screen + ViewModel
```

## 4. 8 个基础组件

`GzAmountText`、`GzBadge`、`GzCard`、`GzRow`、`GzSectionHeader`、`GzChip`、`GzEmptyState`、`GzNumberPad`。
取值来自 `design/tokens.css`：深松绿 `#1E4A38`、朱红 `#C0392B`、米白 `#FDFAF3`、圆角 24/16/12/10、字号 12/12.5/14.5/17/19/30。

## 5. 构建与运行

```bash
cd android
gradle wrapper --gradle-version 8.14.3     # 首次生成 wrapper（需联网）
./gradlew :app:assembleDebug               # 构建 APK
./gradlew :core:domain:test                # 15 条口径单测
python3 tools/check_schema.py              # 19 表 / 9 视图对照
```

Android Studio：打开 `android/` 目录即可，JDK 17、compileSdk 36、minSdk 26。

## 6. Room schema 导出与迁移

- `@Database(version = 1, exportSchema = true)`，导出到 `core/database/schemas/1.json`（首次构建生成，需提交）。
- 视图不交给 `@DatabaseView`（字段映射成本高），改由 `DatabaseModule` 的 `onCreate` 执行 `ViewsSql.ALL`；`schema.sql` 仍是唯一结构基准。
- 迁移：每升一版提供 `Migration` + `MigrationTestHelper`，禁止 `fallbackToDestructiveMigration`。
- **必要变更（需单列）**：`schema.sql` 里的 partial index（`WHERE deleted_at IS NULL`）Room 不支持，实体里建成整列索引；视图不进 Room schema 导出。这两点已在 `check_schema.py` 与文档中标注。

## 7. 已跑通的结果

```
JUnit 4.13.2 · 15 tests · OK (0.125s)
schema: 19 tables / 19 entities / 9 views / 9 view SQL · PASS
```

覆盖：月度收支、未结清、转账、项目毛利与毛利率、合同为 0、超收、节点分摊、不计余额、已结清、删除、工作日、约定结算日必填、金额精度、跨月、注销账户。

## 8. 下一步（项目与结算）顺序

1. `:feature:project` 列表/建档 + `:core:domain` 的 `ProjectPnl`、`WorkdayCalculator` 接入。
2. 节点款与单价体系（`price_book/price_item` DAO）。
3. 结算单明细（`settlement_line`）+ 47 行夹具回归 23,474.15。
4. 付款生成流水（`settlement_id`）+ 对账待办聚合。
5. 每步先补单测，再接 UI。

## 9. P0 已执行（共享内核）

- 新增 `shared/model`、`shared/domain`、`shared/data-api`（KMP：`jvm + androidTarget + iosArm64 + iosSimulatorArm64`）。
- `core/model`、`core/domain` 已迁入 `shared` 并删除；Android 模块改为依赖 `:shared:model` / `:shared:domain`。
- 时间类型改为平台无关的 `GzDate`（epochDay）/`GzMonth`，核心层不再 import `java.time`、`java.math`；Android 侧只在 `Mappers.kt` 桥接系统时钟。
- 15 条口径单测在共享源码上重新跑通（`tools/run-domain-tests.ps1`）。
- 偏离策略一处：用零依赖的 `GzDate` 替代 `kotlinx-datetime`（离线环境无该依赖，且核心零依赖更稳）；接口不变，后续可平滑替换。
## 10. 项目 / 结算（P1 业务层，真实跑通）

- 新增 `Projects.kt`（工期工作日、节点进度/分摊）、`Pricing.kt`（单价库、行金额）、`Settlement.kt`（明细、小计/区域合计、付款生成流水）、`Reconciliation.kt`（待办聚合）。
- 新增 DAO：`ProjectDao`、`NodeDao`、`PriceDao`、`SettlementDao`（Room，需联网编译）。
- 单测：27 条通过（15 口径 + 11 项目/结算 + 1 夹具），47 行夹具合计 **23,474.15**，7 个区域。
- UI 未接：`feature:project`、`feature:settlement` 待联网后按设计稿实现。
- 待确认缺口：节点 2（已完工、部分收款、约定 05-12）按现规则会进待办，导致 7 项，与设计稿 6 项不一致；需明确“临期节点”是否只算未完工节点。
## 11. 模块按 13 §7 重排（当前结构）

```
:android:app
 ├── :android:feature:home / entry / ledger      （feature 之间不互相依赖）
 ├── :android:core:designsystem                  （Compose 主题 + 8 组件）
 └── :android:core:data                          （Hilt + Room 构建 + DateProvider actual）

:shared:data        ← :shared:domain / data-api / database / model
:shared:database    ← :shared:model（Room KMP；唯一允许 androidx.room 的 shared 模块）
:shared:domain      ← :shared:model
:shared:data-api    ← :shared:model
:shared:export      ← :shared:model（SheetSpec / CSV / 备份清单）
:shared:model       ← 无
```

- `shared:database` 的 19 实体 / 9 视图 / 7 DAO 从 `android:core:database` 迁入；视图仍由 `ViewsSql` 在 `onCreate` 执行，不进 schema 导出。
- iOS：`shared/database/src/iosMain` 已放 `platformDatabaseName()` 的 actual 占位；`ios/` 仅说明，**需 macOS + Xcode**。
- 纯度检查：`android/tools/check_purity.py`（shared 无 android/androidx/UIKit/Foundation，仅 `shared:database` 豁免 `androidx.room`）。
- 本轮结果：27 条单测 + schema 19/19/9 PASS；Android/Compose/Room 仍「需联网构建」。
## 12. 构建与 CI 门禁（2026-11-29 定）

- **本地开发机构建 + 云端 CI 门禁**：本地负责日常编译与导 schema，CI 只做提交门禁。
- CI 已移到仓库根 `.github/workflows/ci.yml`（原来放在 `android/.github` 不会被触发）。
- 门禁内容：`:shared:domain:jvmTest` → `:android:app:assembleDebug`（顺带导 schema）→ 校验 `schemas/.../1.json`（version=1、19 entities、无 views）→ lint → detekt → 纯度/schema/演示数据。
- 本地门禁：`android/tools/ci_local.ps1`（单测 + 纯度 + schema + 数据），完全离线可跑，已通过。
- 待联网：Gradle 依赖、Android 编译、真实 schema 导出；ECS 构建机待用户名/IP。

### 决策：Android 编译交给 GitHub Actions（2026-11-29）

- ECS 仅 1 GB 内存，`kspDebugKotlinAndroid` 阶段 swap 抖动、SSH 失联，不适合跑 Android 编译。
- 因此：Android/Compose/Room 编译与 `schemas/1.json` 导出全部由 GitHub Actions（ubuntu-latest，16 GB）执行；ECS 只保留 KMP `jvmTest`。
- CI 产物：`debug-apk-and-schema`（APK、`schemas/**`、lint 报告），在 Actions 运行页下载。

## 13. release 出包（2026-11-30 打通）

本机已能完整跑 release（此前「Maven 不可达」不再复现）：

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\gradlew.bat :android:app:assembleRelease
```

- **签名**：`keystore/keystore.properties` + `keystore/gongzhang-release.jks`（均被 `.gitignore` 排除，见 `keystore/README-签名材料.md`）。无该文件时 release 会以未签名产物落地，不会报错。
- **版本**：`versionCode = 1_000_000`、`versionName = 1.0.0`（08 §11.4 公式）。
- **v2/v3 签名已显式开启**，v1/v4 关闭（minSdk 26 不需要）。
- **未开 R8**：`isMinifyEnabled = false`，首次上混淆需单独一轮冒烟。
- **构建前置条件**：
  - `local.properties` 的 `sdk.dir`（或不设则读 `ANDROID_HOME`）；
  - `gradle.properties` 里 `android.overridePathCheck=true`（仓库路径含中文，AGP 默认拒绝）；
  - 根 `build.gradle.kts` 统一 Kotlin `jvmTarget = 17`——各模块只声明了 Java 17，JDK 21 下 Kotlin 会默认 21 并触发 AGP 一致性检查失败。
- **wrapper**：`distributionUrl` 指向华为云镜像（本机 Java 直连 `services.gradle.org` 超时），能直连官方源的环境可换回。
- 产物与核对结果见 `../dist/release/README-交付说明.md`。