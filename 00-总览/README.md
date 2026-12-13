# 工账 GONGZHANG · 资料总览

> 工长、项目经理在工地上用的「工程账本」：记一笔、按单价体系出结算单、看项目毛利、对账结清；无网也能用，联网后云备份。
>
> **本目录是从 `D:\deepseek工作区域\工账APP` 去重归档的资料库，不是可直接编译的工程树。** 需要运行/打包时，先用本文末尾的「组装可运行工作区」。

---

## 一、当前状态（2026-12-12 校订）

源码与测试版本为 **1.24.0**（44 屏、SQLite 写穿持久化、AES 备份、锁屏、毛利三层、流水三视图、启动页与图标、今日待办通知、现场记事与到点提醒）；门禁 388 项单测 + 44 屏冒烟 + 38 条路由 + 19 表对照全绿。

- 交付形态：WebView 混合应用（HTML/CSS/原生 ES5 JS + Java 外壳）
- 包名 `com.gongzhang.app`，minSdk 26 / targetSdk 36
- 测试包（debug，仅内测）：`05-测试与工具/dist/gongzhang-webview-1.24.0-test.apk`
- **正式发布包：`06-发布产物/release-v1.24.0/gongzhang-webview-1.24.0.apk`**（1.24.0 / 1240000，`CN=GONGZHANG`，与 1.19.0 同签名）
- 真机：Mi 10（Android 13）与 24129PN74C（Android 17）记事提醒 14 项全通过
- 未完成：备案/软著/隐私 URL、多机矩阵（现有 API 33 与 37 两台）、性能基线；云备份已明确标注未开通
- 另有一条 KMP+Compose 示范线：按 `01-文档/规范与决策/ADR-001-原生KMP线定位.md`，**参考线，不发布**

---

## 二、目录地图

```
工账app/
├─ 00-总览/                    本目录：导航、文件清单、开发计划、归档说明
├─ 01-文档/
│   ├─ 架构文档/               19 份编号架构文档 + schema/ + CHANGELOG + M0 进度
│   ├─ 产品与设计/             数据口径（唯一金额基准）、交互规格、页面清单
│   ├─ 交付与验收/             验收清单、已知差异与待办、交付清单
│   ├─ 当前实现/               README、交付说明、真机验收、真机修复、UI 优化建议
│   ├─ 财务审查/               金额逻辑财务审查（21 项问题，高/中/低）与机器可读清单
│   └─ 规范与决策/             交付包 README：冲突时的权威顺序
├─ 02-设计/
│   ├─ 设计稿/                 30 屏高保真 HTML + 30 张 PNG + 总览 + 说明
│   ├─ UI标准/                 设计规范、组件清单、tokens.css、app.css、图标
│   ├─ 品牌与图标/             Logo V3 全变体 + 43 个产品图标
│   └─ 导出PDF/                30 页定稿 PDF（给外部评审）
├─ 03-源码/
│   ├─ 交付版-WebView/         当前交付正体：app/（125 文件）+ android-shell/
│   ├─ 原生内核-KMP/           shared/：口径引擎、Room 实体、DAO、导出（41 文件）
│   └─ 原生外壳-Compose/       android/：Gradle 多模块 + 8 个 feature（135 文件）
├─ 04-数据与Schema/            Room 导出 schema + 逻辑 schema 索引 + 口径版本说明
├─ 05-测试与工具/              89 项口径单测、构建脚本、质量门禁、CI
├─ 06-发布产物/                当前 APK、原生 v1.0.0 release、31 屏实拍、图标
└─ 07-配置/                    .gitignore、构建机初始化脚本
```

---

## 三、资料权威顺序（出现冲突时按此裁决）

1. `02-设计/设计稿/截图` 与 `02-设计/设计稿/*.html` 的最终渲染
2. `01-文档/产品与设计/页面清单.csv`（30 页 × 状态 × 路由）
3. `01-文档/产品与设计/数据口径.md` —— **所有金额数字的唯一定义**
4. `01-文档/架构文档/` 的编号文档
5. `01-文档/当前实现/交付说明.md` —— 当前实现事实

> 架构文档 `04/09/12` 中的旧数字（已支 30,250 / 结余 46,750 / 余额 186,050）早于「结算单付款 4,227.55」这笔流水，**已被数据口径.md 取代**。详见 `04-数据与Schema/口径版本说明.md`。

---

## 四、快速开始

### 1. 只看设计稿（无需任何环境）

直接用浏览器打开 `02-设计/设计稿/设计稿总览.html`，或 `02-设计/导出PDF/工账-2.pdf`。

### 2. 查文档

从 `01-文档/架构文档/00-总览.md` 开始；功能编号看 `02-功能架构.md`；算账规则看 `04-业务规则与口径.md`。

### 3. 运行 / 打包（需要 Node 或 JDK）

```powershell
# 先组装出可运行目录（%TEMP%\gz-work）
pwsh -File .\00-总览\assemble-worktree.ps1

# 预览（浏览器打开 http://127.0.0.1:4173/index.html）
node "$env:TEMP\gz-work\tools\server.js" 4173

# 口径单测（89 项断言）
node "$env:TEMP\gz-work\tests\domain.test.js"

# 重新打包 APK（需 JDK 17 + Android SDK）
pwsh -File "$env:TEMP\gz-work\tools\build-apk.ps1"
```

### 4. 原生内核单测（可选）

```powershell
cd .\03-源码\原生外壳-Compose
.\gradlew.bat :shared:domain:jvmTest
```

---

## 五、开发环境

一键自检：

```powershell
pwsh -File .\00-总览\check-env.ps1
```

| 项 | 状态 | 说明 |
|---|---|---|
| git 2.54 + git-lfs 3.7 | 已就绪 | 仓库已推送到 GitHub，`main` 分支 |
| Node.js v24 | 已就绪 | 跑 89 项口径单测与本地预览 |
| JDK 21 | 已就绪 | `javac -source 8` 可编译外壳；Gradle 亦可用 |
| Android SDK | 已就绪 | build-tools 36.0.0、platform android-36、adb |
| 模拟器 | 已就绪 | AVD `Pixel_10` |
| **Python** | **缺失** | 当前是 Microsoft Store 占位符，`build-apk.ps1` 依赖它保留 `resources.arsc` 不压缩，**打包会失败** |
| **ANDROID_HOME** | **未设置** | Gradle 需要；`build-apk.ps1` 走硬编码路径可绕过，但原生线构建需要 |

补装命令：

```powershell
winget install Python.Python.3.12
# 安装后打开「设置 → 应用 → 应用执行别名」，关闭 python.exe / python3.exe 的 Store 别名

[Environment]::SetEnvironmentVariable('ANDROID_HOME', "$env:LOCALAPPDATA\Android\Sdk", 'User')
```

签名密钥、SSH 私钥**不在仓库内**（`.gitignore` 已排除）。打 release 包时手动放到组装工作区的 `android\keystore\` 下，用完即可删除。

---

## 六、两条技术线的关系

| | 交付版（主线） | 原生骨架（参考） |
|---|---|---|
| 代码 | `03-源码/交付版-WebView/` | `03-源码/原生内核-KMP/` + `原生外壳-Compose/` |
| 界面 | 30 屏全部实现，与设计稿像素差 4.3% | Compose 骨架，14 个路由，信息密度远低于设计稿 |
| 数据层 | `app/js/db.js` → 原生 SQLite（逐实体事务写穿）；浏览器无桥时回退 localStorage | Room 19 实体 / 9 视图 + 8 个 Repository |
| 口径 | `app/js/domain.js`（JS） | `shared/domain`（Kotlin，39 条单测） |
| 状态 | **可安装、可验收** | 可编译，未投产 |

后续开发以交付版为主线，把存储层换成原生 SQLite；原生线保留为 2.0 迁移的参考实现与「口径金标准」。

---

## 七、版本库

| 项 | 值 |
|---|---|
| 远程 | https://github.com/zhaoqiulin7/gongzhang |
| 分支 | `main`（远程与本地一致） |
| 二进制 | `*.apk` / `*.pdf` / `*.jpg` / `*.png` / `*.woff2` 走 Git LFS，克隆前先 `git lfs install` |
| 不入库 | `*.jks`、`keystore.properties`、`.ssh/`、`local.properties` |

```powershell
git lfs install
git clone https://github.com/zhaoqiulin7/gongzhang.git
```

日常提交：

```powershell
git add -A
git commit -m "feat(w1): ..."
git push
```

> 该仓库此前是空的；早期原生骨架的 21 条提交仍只存在于 `D:\deepseek工作区域\工账APP\.git`，未推送。如需保留那段历史，可另行作为 `legacy` 分支推送。

---

## 八、下一步

阅读 `00-总览/开发计划.md`：当前进度评估、待开发模块优先级、W0–W6 里程碑、技术架构确认、风险与协作方式。
