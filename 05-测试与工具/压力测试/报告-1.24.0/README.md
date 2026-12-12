# 工账 1.24.0 · 真机超大规模压力测试报告

> 测试时间：2026-12-13 00:13–00:52
> 设备：Mi 10（`umi`，USB `970c4e0a`）· Android 13 / API 33 · 1080×2340 / 440dpi
> 应用：`com.gongzhang.app` **1.24.0（1240000）**，release 签名、非 debuggable
> 方法：adb 推送备份 → App 内「从备份导入」→ 自动化按文本定位点击 → `am start --es gz_route` 逐页压测 → logcat / meminfo / gfxinfo 采样
> 数据：夹具由 App 自己的 `seed.js + backup.js` 生成，并通过 `GZ.backup.validate` 校验（PASS），不是伪造 JSON

---

## 一、结论速览

| 目标档位 | 结果 | 用户可感知 |
|---|---|---|
| **T1：3,000 流水 / 100 项目 / 1,453 待结清**（原始要求） | **通过，未崩溃** | 导入 3.4s；冷启动首帧 0.37s；滚动掉帧 1.09%；内存 209MB |
| **T2：30,000 流水 / 1,000 项目 / 10,082 待结清**（10 倍加压） | **未崩溃，但不可用** | 首页 16–18s、项目 52s、对账 69s、毛利 64s、搜索 80–110s；系统内存抖动，后台应用被杀 |

**一句话**：这套架构在 3,000 / 100 / 1,000 的规模下是稳的；到 10 倍时不会崩，但页面进入「秒级到分钟级」等待，并引发整机内存回收。**瓶颈不是崩溃，而是一次性渲染全部行 + 无分页/虚拟列表。**

**测试过程中未出现**：`FATAL EXCEPTION`、`ANR in com.gongzhang.app`、tombstone、WebView 渲染进程崩溃、OOM 崩溃。crash 缓冲区为空。

---

## 二、测试方法

1. 生成两档 `.gzj`（App 原生备份格式，AES 不加密；字段与 seed 完全同构，含 `code/duration_days/planned_end_on`、节点 `state/due_on`）。
2. 推送到 `/sdcard/Download/`，在 App「数据与备份 → 从备份导入」中选择；导入前 App 会自动存一份快照。
3. 导入完成后用 `am start -n com.gongzhang.app/.MainActivity --es gz_route "<route>"` 直达各页面（外壳 900ms 后设置 `location.hash`）。
4. 采样：
   - 冷启动：`am start -W` 的 `TotalTime`（系统首帧）+ 轮询页面关键文本出现时间（内容就绪，上界）。
   - 流畅度：`dumpsys gfxinfo` 的 `Janky frames` / 分位数。
   - 内存：`dumpsys meminfo` 的 `TOTAL PSS / TOTAL SWAP PSS`。
   - 崩溃：`logcat -b crash`、`logcat | grep FATAL|ANR`、`lowmemorykiller`。
5. 结束后导入测试前的备份 `工账备份_20261213.gzj.json`（63.6KB），恢复为 4 项目 / 9 待办。

> 说明：`uiautomator dump` 在超大 DOM 下自身耗时 1–4s，且 Chromium 报 `Accessibility tree update queue is too big`，所以「页面就绪」是**上界**；但 40–70s 的量级远超该开销，结论不变。

---

## 三、数据档位

| 项 | T1 | T2 |
|---|---|---|
| 流水 | 3,000 | 30,000 |
| 项目 | 100 | 1,000 |
| 节点 | 302 | 3,002 |
| 待结清（对账待办） | 1,453 | 10,082 |
| 往来对象 | 60 | 60 |
| 记事 | 50（33 待办） | 50（33 待办） |
| 备份文件 | 1.77 MB | 17.35 MB |
| 校验和 | `f3540ce1` | `ed4f36dc` |
| 导入结果 | 校验 PASS | 校验 PASS |

---

## 四、结果总表

| 指标 | 基线（恢复后 4 项目） | T1 | T2 |
|---|---|---|---|
| 导入 → 首页可见 | — | **3.4s** | **29.8s** |
| 冷启动首帧（TotalTime） | — | 367 / 364 / 371 ms | 407 / 350 / 354 ms |
| 首页内容就绪 | — | — | **16.1 / 16.3 / 18.2 s** |
| 流水·全年 | — | — | 6.4 s |
| 流水·按月 | — | — | 2.7 s |
| 项目列表 | — | — | **51.7 s** |
| 对账·往来 | — | — | **68.7 s** |
| 对账·待办 | — | — | **41.4 s** |
| 毛利看板 | — | — | **63.5 s** |
| 搜索（29,980 命中） | — | — | **80–110 s** |
| 滚动掉帧率 | — | **1.09%**（1,749 帧，99th 21ms） | **0.20%**（1,993 帧，99th 11ms） |
| 内存 PSS | 268 MB | 157 → 209 MB | 325 → 531 → 557 → **574 MB** |
| Swap PSS | 10 MB | — | **最高 292 MB** |
| 系统内存回收 | 无 | 无 | **lmkd thrashing 92%，连续杀 7+ 后台应用** |
| 崩溃 / ANR | 0 | **0** | **0** |
| Excel 导出 | — | — | **18.57MB，20s 内成功** |

> 流畅度反直觉地好：一旦页面渲染完成，滚动是 60fps 级别（99th 11ms）。**问题是「进入页面」和「生成 DOM」，不是滚动。**

---

## 五、异常现象（按严重度）

### A1 · 页面进入时间达到分钟级（严重）

T2 下 `项目列表 51.7s / 对账 68.7s / 对账待办 41.4s / 毛利 63.5s / 首页 16–18s`。期间界面停留在上一页，无 loading 提示，用户会判定为「卡死」。
证据：`证据/04-projects.png`、`证据/09-recon.png`（最终渲染正确，仅极慢）。

### A2 · 整机内存抖动，后台应用被系统杀死（严重）

T2 峰值 `PSS 574MB + SWAP 292MB`，logcat 现场记录：

```
00:37:53.186 lowmemorykiller: thrashing (92%) old_min_score_adj 0 new_min_score_adj 0
00:37:53.198 lowmemorykiller: Kill 'com.android.calendar:widgetProvider' ... to free 33648kB rss, 45728kB swap
00:37:53.250 lowmemorykiller: Kill 'com.miui.notes:widgetProvider' ... reason: device is in direct reclaim and thrashing
00:37:53.328 lowmemorykiller: Kill 'com.miui.securitycore' ...
00:37:53.380 lowmemorykiller: Kill 'com.miui.touchassistant' ...
00:37:53.443 lowmemorykiller: Kill 'com.miui.accessibility' ...
00:37:53.506 lowmemorykiller: Kill 'com.miui.miinput' ...
```

本应用未被杀（`adj 0`），但把系统输入法、日历、笔记等挤出内存。低端机（4–6GB）风险更高。

### A3 · 大额金额被省略号截断 / 溢出（中）

T2 截图可见：
- 项目列表「工地群资金总览」：`¥637,777...`、`+¥16,054...`、`-¥60,078,...`
- 项目卡金额：`已付 ¥97,266...`、`结余 ¥10,464....`
- 对账「未结清总览」第三格：`¥23,59...` 被卡片右侧裁切

证据：`证据/04-projects.png`、`证据/09-recon.png`。属于排版韧性不足，不是数据错误（金额本身正确）。

### A4 · 导入 30,000 行无进度反馈（中）

点击文件后约 **29.8 秒**才出现首页，期间只有系统文件选择器关闭，没有任何进度/遮罩；用户会重复点击或强杀。
对比：T1 仅 3.4s，尚可接受。

### A5 · 搜索一次性渲染 29,980 条（中）

`#/search?q=压力测试流水` 命中 29,980 笔，页面把所有结果一次性塞进 DOM，实测 80–110s 才可见；期间再次导航会被排队，看起来像「点了没反应」。

### A6 · 首页 DOM 含 10,088 条待办（中）

「今日待办 10088 项」中只有前 3 条可见，但 `home.js` 对全部 `todos` 执行 `map` 生成节点，`.is-extra` 只是 CSS 隐藏。这是首页 16–18s 的主因之一。

### A7 · 测试工具自身的干扰（记录，不计入产品缺陷）

Chromium 在超大 DOM 下反复输出：
`Accessibility tree update queue is too big, updates have been paused` —— 由 `uiautomator dump` 触发，会放大测量耗时；产品正常运行时不产生该日志。

---

## 六、崩溃与 ANR 核查

| 检查 | 命令 | 结果 |
|---|---|---|
| 应用崩溃 | `adb logcat -b crash -d` | **空** |
| FATAL | `adb logcat -d \| grep "FATAL EXCEPTION"` | **0 条** |
| ANR | `adb logcat -d \| grep "ANR in com.gongzhang.app"` | **0 条** |
| OOM | `grep -Ei "OutOfMemory\|LowMemory"` | **0 条** |
| 渲染进程 | `getprop` + `ActivityManager` 日志 | 未出现 `onRenderProcessGone` |
| 前后台 | `dumpsys window` 焦点 | 始终为 `MainActivity`，未闪退 |

> logcat 环形缓冲在恢复数据后被覆盖，A2 的原文按现场输出留档；crash 缓冲区至今为空，可作为「零崩溃」的直接证据。

---

## 七、根因定位（代码层）

| # | 位置 | 问题 |
|---|---|---|
| 1 | `app/js/screens/home.js` | `todos.map(...)` 全量生成待办节点；`.is-extra` 仅 CSS 隐藏 |
| 2 | `app/js/screens/search.js` | 结果 `list.map(...)` 全量渲染，无分页/上限 |
| 3 | `app/js/screens/projects.js` | 项目卡全量渲染（1,000 张卡 ≈ 数十万 DOM 节点） |
| 4 | `app/js/screens/recon.js` | 单位分组 + 全部未结流水行一次性输出 |
| 5 | `app/js/domain.js` | `available() / todos() / monthAgg()` 每次全量扫 `txns`（30k×多次调用） |
| 6 | 全局 | 无虚拟列表、无分页、无 `requestIdleCallback` 分段渲染；`ui.js` 无骨架屏 |

T1 之所以顺畅（1.09% 掉帧），是因为 3,000 行尚在 WebView 舒适区；T2 的 30,000 行直接把 DOM 与内存推到系统回收阈值。

---

## 八、真实上限与建议

**已验证的真实上限（诚实结论）**

- 3,000 / 100 / 1,000：**可用**（导入 3.4s、首页秒开、滚动流畅、内存 209MB）。
- 30,000 / 1,000 / 10,000：**不崩但不可用**（16–69s 页面、系统级内存回收）。
- 因此真实工程上限在 **3k–30k 之间**；不改造的话，建议对外承诺「万笔以内」。

**改造优先级**

| 优先级 | 动作 | 预期 |
|---|---|---|
| P0 | 首页待办只渲染前 20 条（其余「展开」再渲染）；对账/流水/搜索分页（每页 50） | 首页回到秒级，DOM 降 2 个数量级 |
| P0 | 项目列表分批渲染（首屏 30 张 + 滚动加载） | 项目页 52s → < 1s |
| P1 | `domain` 聚合结果缓存（按 `meta.last_saved_at` 失效），或改用 SQL 视图 | 页面计算从 O(N) 降到 O(1) |
| P1 | 金额自适应：`font-size` 缩放 / 万·亿单位 / 中间省略，`tabular-nums` | 消除 A3 截断 |
| P1 | 导入/导出进度遮罩 + 分片提交 | 30s 导入可感知 |
| P2 | 搜索上限 200 条 + 「结果过多，请加关键词」 | 避免 29,980 行渲染 |
| P2 | 性能门禁：10k 数据下 冷启动→首屏 < 2s、切页 < 500ms、PSS < 300MB | 可回归 |

---

## 九、证据清单（`证据/`）

| 文件 | 内容 |
|---|---|
| `01-home-T1-100项目.png` | T1 首页：100 项目、979 待办 |
| `04-projects.png` | T2 项目列表：1000/1000、金额省略号截断 |
| `09-recon.png` | T2 对账：未结 60 家、10088 待办、未结净额被裁切 |
| `10-recon-todo.png` | T2 收付款待办 |
| `07-margin.png` | T2 毛利看板 |
| `15-search-29980.png` | 搜索「压力测试流水」命中 29,980 笔 |
| `25-export-after-tap.png` | 3 万行下导出页正常 |
| `home.png` / `ledger-year.png` / `ledger-month.png` / `projects.png` / `recon.png` / `recon-todo.png` | T1 各页（初始 3,000 档） |
| `logcat-关键行.txt` | 过滤后的 logcat（缓冲已滚动，crash 为空） |
| `meminfo-恢复后.txt` / `gfxinfo-恢复后.txt` | 恢复后基线采样 |

导出产物（设备上）：`/sdcard/Download/工账账表_2026-12.xlsx`（18,570,178 B）。

---

## 十、复现

```bash
# 1) 生成夹具（与 App 同源校验）
cd 05-测试与工具/压力测试
node gen-stress-fixture.js --txns 30000 --projects 1000 --unsettled 10500 --out stress-t30000-p1000-u10500.gzj

# 2) 推送并导入（App 内：数据与备份 → 从备份导入）
adb push stress-t30000-p1000-u10500.gzj /sdcard/Download/gz-stress-30000.txt

# 3) 采样
adb shell am start -W -n com.gongzhang.app/.MainActivity
adb shell dumpsys gfxinfo com.gongzhang.app | grep -E "Total frames|Janky|99th"
adb shell dumpsys meminfo com.gongzhang.app | grep -E "TOTAL PSS|TOTAL SWAP"
adb logcat -b crash -d
```

> 大文件 `stress-*.gzj` 未入库（17MB 级），用上面的命令即可确定性重建（种子固定 `--seed 20261213`）。

---

## 十一、P0 改造后复测（2026-12-13，同日）

> 改动：首页待办分段渲染、项目/流水/搜索/对账分段加载、`projectList/projectTotals/nodeView` 改单次遍历、`store` 增加 id 索引。
> 构建：`gongzhang-webview-1.24.1-perf-test.apk`（debug 签名、debuggable，用于开启 WebView CDP 计时）；数据仍为 30,000 流水 / 1,000 项目 / 10,082 待结清。
> 计时方式：`location.hash` 切换 → 连续两次 `requestAnimationFrame` 的时间差（含渲染与首帧布局）。

| 页面 / 指标 | 改造前 | 改造后 | 提升 |
|---|---|---|---|
| 项目列表 | 51,700 ms | **259 ms** | ≈200× |
| 对账·往来 | 68,700 ms | **472 ms** | ≈145× |
| 对账·待办 | 41,400 ms | **275 ms** | ≈150× |
| 毛利看板 | 63,500 ms | **183 ms** | ≈347× |
| 首页 | 16,100–18,200 ms | **299 ms** | ≈55× |
| 搜索（29,980 命中） | 80,000–110,000 ms | **328 ms** | ≈300× |
| 冷启动 → 首页内容 | 16,100–18,200 ms | **5,400–5,800 ms** | ≈3× |
| PSS | 325 → 574 MB | **183–193 MB** | 降 2/3 |
| Swap PSS | 最高 292 MB | **67–110 MB** | 降 3/4 |
| 滚动掉帧（1,354 帧） | 0.20% | **0.89%**（P99 19ms） | 仍流畅 |
| 系统 lmkd 回收 | thrashing 92%，杀 7+ 应用 | **0 次** | 消除 |
| FATAL / ANR | 0 | **0** | — |

**仍未解决（不在 P0 范围）**

- 3 万行导入仍需 **~24–30s**，且无进度提示（A4，P1）。
- 冷启动剩余 5.5s 主要花在 **SQLite → JSON → WebView 解析 17MB**，不是渲染；要继续压需要改数据装载（分表/懒加载），属 P1。
- 大额金额截断（A3）未改，属样式韧性，P1。

截图：`证据-p0-after/`（30k 档首页、项目、对账、对账待办、流水月视图）。

