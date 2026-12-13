# 操作指令 · USB 真机测试

> 适用：Windows + Git Bash / PowerShell，Android 真机通过 **USB 数据线**连接（也可改用 **WLAN 无线调试**，见 4.1），对「工账」WebView 交付版做自动化真机验证。
> 目标：从插线到出报告全程可复现，结论可追溯。
> 最近一次执行：2026-12-08 / Xiaomi 24129PN74C（Android 17 / API 37，WLAN 无线调试），189/189 通过。

---

## 0. 前置条件（人工确认，一次性）

| 项 | 要求 | 怎么确认 |
|---|---|---|
| 数据线 | **可传输数据**的线（纯充电线不行） | 插上后手机出现「USB 连接方式」提示 |
| 开发者选项 | 已开启 | 设置 → 关于手机 → 连点版本号 7 次 |
| USB 调试 | 已开启 | 开发者选项 → USB 调试 |
| USB 连接方式 | **传输文件 / MTP**（不是「仅充电」） | 下拉通知栏 → 点 USB 通知 → 选文件传输 |
| USB 调试授权 | 弹窗点「允许」（建议勾选「一律允许」） | 首次连接时手机弹窗 |
| 屏幕解锁 | 保持解锁状态 | 锁屏状态下部分命令会被拒 |
| 测试包 | `-Debuggable` 构建（正式包不开放 WebView 调试） | 见第 3 步 |

> 厂商差异：小米/Redmi 需额外开「USB 安装」；华为/荣耀安装时会弹「继续安装」，`install-helper.js` 会自动点掉；OPPO/vivo 可能要求登录账号。

---

## 1. 环境准备

```bash
# Git Bash 下先关掉路径转换，避免 /data/local/tmp 被改写成 Windows 路径
export MSYS_NO_PATHCONV=1

# adb 路径（按本机实际情况改）
ADB="$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"
# PowerShell 用：$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'

"$ADB" version
```

期望：`Android Debug Bridge version 1.0.41`（版本号不限，能跑即可）。

---

## 2. 设备识别

```bash
"$ADB" kill-server && "$ADB" start-server
"$ADB" devices -l
```

**期望输出**（`device` 是唯一可用的状态）：

```
List of devices attached
UJN0221727003641   device product:OCE-AN10 model:OCE_AN10 transport_id:3
```

| 状态 | 含义 | 处置 |
|---|---|---|
| `device` | 正常 | 继续 |
| `unauthorized` | 未授权 | 手机上点「允许 USB 调试」；不行就「撤销 USB 调试授权」后重插 |
| `offline` | 握手失败 | 换线/换 USB 口；`adb reconnect`；必要时重启 adb server |
| 无任何设备 | 未识别 | 检查是否选了「仅充电」；装厂商 USB 驱动 |
| 多个 `device` | 多机在线 | 后续所有命令加 `-s <序列号>` 指定设备 |

**多设备时必须显式指定**，否则 `adb forward` 与截图会串机：

```bash
export ANDROID_SERIAL=UJN0221727003641
```

### 2.1 采集设备指纹（写进报告用）

```bash
"$ADB" shell "getprop ro.product.brand; getprop ro.product.model; \
  getprop ro.build.version.release; getprop ro.build.version.sdk; getprop ro.product.cpu.abi"
"$ADB" shell wm size
"$ADB" shell wm density
"$ADB" shell "dumpsys webviewupdate | grep -E 'Current WebView package' | head -1"
"$ADB" shell "dumpsys trust | grep -E 'deviceLocked' | head -1"
```

最后一项决定锁屏用例走「有系统锁屏」还是「无系统锁屏」分支——`deviceLocked=0` 只表示**当前没锁屏**，不代表没设锁屏；以 App 内 `AndroidBridge.deviceSecure()` 返回值为准（脚本会自己读）。

---

## 3. 安装测试包

```bash
# 构建（已有产物可跳过）
pwsh -File "05-测试与工具/构建脚本/build-apk.ps1" -Debuggable -OutName "gongzhang-webview-<版本>-test.apk"

# 安装（自动处理 MIUI / EMUI 的「继续安装」弹窗）
node "05-测试与工具/真机验证/install-helper.js" "05-测试与工具/dist/gongzhang-webview-<版本>-test.apk"

# 校验安装结果与包版本
"$ADB" shell "dumpsys package com.gongzhang.app | grep -E 'versionName|versionCode|debuggable' | head -3"
```

**必须满足**：输出含 `debuggable`（否则 CDP 连不上），且 `versionCode` 与预期一致。

> **安全红线**：`-Debuggable` 包**不得对外发布**。发布请用不带该参数、且放入正式 keystore 的构建。

---

## 4. 建立调试通道（CDP over adb forward）

```bash
"$ADB" shell am force-stop com.gongzhang.app
"$ADB" shell am start -n com.gongzhang.app/.MainActivity
sleep 5

# WebView 调试 socket 名带的是「App 进程 PID」，不是设备序列号
PID=$("$ADB" shell pidof com.gongzhang.app | tr -d '\r')
"$ADB" forward --remove-all
"$ADB" forward tcp:9222 localabstract:webview_devtools_remote_$PID
curl -s http://127.0.0.1:9222/json | head -20
```

**期望**：JSON 里有 `"url": "file:///android_asset/app/index.html"` 的 page。

| 现象 | 原因 | 处置 |
|---|---|---|
| `curl` 无输出 | forward 指错 PID | 重新取 `pidof` 再 forward |
| `json` 为空数组 | App 没起来 / 不是 debuggable 包 | 确认已启动且包含 `debuggable` |
| `Connection refused` | adb server 或 forward 失效 | `adb forward --remove-all` 后重设 |
| 找不到页面 | 停在启动页或崩溃 | `adb logcat -d | grep com.gongzhang` 看原因 |

> **每跑完一个会冷启动 App 的脚本，都要重新 forward**（PID 变了）。脚本内部只在自身 `coldStart()` 时重连。

### 4.1 无线调试（WLAN）替代 USB

手机与电脑需在同一网段（同一路由器，且未开 AP 隔离）。无线调试的 **配对端口**与**调试接入端口**不是同一个，配对码每次生成、弹窗关闭即失效。

1. 手机：开发者选项 → **无线调试** → 开启 → 点「**使用配对码配对设备**」，弹窗保持打开；
2. 电脑端配对（端口与配对码用弹窗里显示的）：

```bash
"$ADB" pair 192.168.31.168:46001 657860      # 期望：Successfully paired to ... [guid=adb-<序列号>-xxxx]
```

3. 配对成功后 adb 通常通过 mDNS 自动上线；若没有，先发现接入端口再连：

```bash
"$ADB" mdns services
# adb-<序列号>-xxxx   _adb-tls-connect._tcp   192.168.31.168:44313
"$ADB" connect 192.168.31.168:44313
"$ADB" devices -l
# 期望：adb-<序列号>-xxxx._adb-tls-connect._tcp   device   product:... model:... transport_id:...
```

4. 后续 CDP 通道与 USB 完全一致：`adb forward tcp:9222 localabstract:webview_devtools_remote_$PID`，截图与结果 JSON 不受传输方式影响。

| 现象 | 原因 | 处置 |
|---|---|---|
| `protocol fault (couldn't read status message)` | 用了接入端口去配对，或配对弹窗已关闭 | 重开配对弹窗，用新端口与新配对码 |
| 配对成功但 `adb devices` 为空 | mDNS 未广播 / 电脑网络过滤 | `adb mdns services`；或用 `adb connect` 直连接入端口 |
| `connect` 立即失败 | 尚未配对 | 先 `adb pair` |
| 连接后频繁掉线 | 无线休眠 / 路由器隔离 | 手机保持充电、关闭省电限制；改用 USB 复跑 |

> 无线调试下 `adb devices` 的序列号是 `adb-<序列号>-xxxx._adb-tls-connect._tcp`，脚本写结果 JSON 时会原样记录，报告里注明「无线」即可。

---

## 5. 执行真机验证

三套脚本相互独立，每套开头都会 `GZ.store.reset()` 重置为种子账本，**顺序无关**。

```bash
cd "<仓库根>"
SHOT="05-测试与工具/真机验证/截图-真机-<版本>-<机型>"

# ① 锁屏（含设置、三态验证、找回、失败冷却、长密码提交时机）
node "05-测试与工具/真机验证/锁屏真机验证.js"      --shot-dir "$SHOT/锁屏"

# ② 毛利管控（三层口径、预算/工序档案、图表、预警）
node "05-测试与工具/真机验证/毛利管控验证.js"      --shot-dir "$SHOT/毛利"

# ③ 流水三视图（全年 / 月度 / 日期范围）
node "05-测试与工具/真机验证/流水三视图验证.js"    --shot-dir "$SHOT/流水"
```

每套脚本会：
1. 打印 `OK / FAIL` 逐条结果；
2. 结束时打印 `通过 N / M，失败 K`；
3. 写 `锁屏测试结果.json` / `毛利测试结果.json` / `流水测试结果.json`（含设备型号、系统版本、逐条结果、JS 异常）；
4. 截图落到 `--shot-dir` 指定目录；
5. 有失败时退出码为 1。

**通过判据**：三套 `失败 0`，且每套的崩溃扫描三项（本应用 FATAL / ANR / JS 异常）均为 0。

---

## 6. 结果留存（可追溯的四件套）

每次执行必须留下：

| 物料 | 位置 | 说明 |
|---|---|---|
| 报告 | `05-测试与工具/真机验证/真机测试报告-<版本>-<机型>.md` | 测试项 / 步骤 / 实际表现 / 通过与否 / 发现的问题 |
| 结果 JSON | `05-测试与工具/真机验证/{锁屏,毛利,流水}测试结果-<机型>.json` | 逐条断言，脚本自动生成；跑完必须另归档一份，固定名 `…测试结果.json` 会被下一台设备覆盖 |
| 截图 | `05-测试与工具/真机验证/截图-真机-<版本>-<机型>/` | 按模块分子目录 |
| 产物信息 | 报告内「产物与代码基线」 | APK 文件名、字节数、**SHA-256**、git commit |

```bash
# 产物哈希（写进报告）
sha256sum "05-测试与工具/dist/gongzhang-webview-<版本>-test.apk"
git rev-parse --short HEAD
```

---

## 7. 常见故障速查

| 症状 | 优先排查 |
|---|---|
| 装包卡在「正在安装」 | 手机上是否有点击确认弹窗；`install-helper.js` 是否匹配到按钮文案 |
| 装完打不开（闪退） | `adb logcat -d -b crash | grep -A5 com.gongzhang` |
| 用例大面积失败、页面空白 | CDP 连到了旧 PID 或旧包；重做第 4 步 |
| 崩溃扫描报 FATAL 但应用明明正常 | **logcat 是整机缓冲区**：可能含系统进程历史崩溃（GZ-RB-030），也可能把 adbd 记录的命令原文自匹配进来（GZ-RB-031，Android 17 起）。脚本已内置 `grep -v ' adbd '` 且要求完整包名 |
| 截图全黑 | 设备息屏；`adb shell input keyevent KEYCODE_WAKEUP` 后重跑 |
| 日期选择器用例失败 | 系统日期控件无法被自动化驱动；改用 DOM 赋值验证取值链路，交互留人工（见报告「未覆盖」） |

---

## 8. 收尾

```bash
"$ADB" forward --remove-all
# 测试包可保留（便于复跑）；如需清理：
# "$ADB" uninstall com.gongzhang.app
```

测试数据会被脚本重置为种子账本，**不要在此设备上存真实业务数据**。
