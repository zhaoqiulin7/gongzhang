# ADB 调试助手（中文）

用于在手机已连接、已开启 USB 调试的情况下，通过 ADB 完成日常调试操作。纯 Python 标准库，无需安装依赖。

## 1. 前置条件

1. 手机开启「开发者选项 → USB 调试」；部分机型还需开启「USB 安装」。
2. 数据线支持数据传输（不是仅充电线）。
3. 首次连接时在手机上点「允许 USB 调试」，建议勾选「始终允许这台计算机」。
4. 电脑已安装 Android SDK Platform-Tools（`adb`）。

`adb` 查找顺序：`--adb` 参数 → 环境变量 `ADB_PATH` → 系统 `PATH` → `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe` → `ANDROID_HOME/ANDROID_SDK_ROOT`。

## 2. 快速开始

```powershell
# 交互菜单
python adb_tool.py

# 查看设备与调试状态
python adb_tool.py status

# 只列设备
python adb_tool.py devices
```

## 3. 命令一览

| 命令 | 说明 | 示例 |
|---|---|---|
| `devices` | 列出设备、型号、状态 | `python adb_tool.py devices` |
| `status` | 型号、Android/API、ABI、`adb_enabled`、USB 配置 | `python adb_tool.py status` |
| `install` | 覆盖安装 APK，`-g` 授予运行时权限 | `python adb_tool.py install app.apk -g` |
| `shell` | 执行一条 Shell 命令 | `python adb_tool.py shell "getprop ro.product.model"` |
| `push` | 推送文件/目录到手机 | `python adb_tool.py push a.txt /sdcard/Download/` |
| `pull` | 从手机拉取文件 | `python adb_tool.py pull /sdcard/Download/a.txt ./a.txt` |
| `logcat` | 实时日志，可带过滤词、可先清空 | `python adb_tool.py logcat AndroidRuntime` |
| `restart` | 重启 adb 服务 | `python adb_tool.py restart` |

多设备时加 `--serial`：

```powershell
python adb_tool.py --serial emulator-5554 install app.apk
```

Git Bash 下 `/sdcard` 可能被自动改写成 `C:/Program Files/Git/sdcard`，工具会自动纠正为 Android 路径；cmd/PowerShell 不受影响。

自定义 adb 路径：

```powershell
python adb_tool.py --adb "D:\Android\platform-tools\adb.exe" devices
```

## 4. 状态提示与退出码

所有输出为中文，格式为 `[成功]/[信息]/[提示]/[失败]`，失败时附「处理建议」。

| 退出码 | 含义 |
|---|---|
| 0 | 成功 |
| 1 | 参数或环境错误（如 APK 不存在、命令为空） |
| 2 | 未检测到设备 / 多设备未指定 |
| 3 | 设备未授权、离线或无权限 |
| 4 | ADB 执行失败（安装失败、推送失败等） |
| 130 | 用户中断（Ctrl+C） |

## 5. 常见错误与处理

| 现象 | 工具提示 | 处理 |
|---|---|---|
| 手机没弹授权框 | 设备未授权 | 解锁手机重插数据线；撤销授权后重新允许；检查「开发者选项」 |
| `adb devices` 显示 offline | 设备离线 | 重新插拔、`restart`、重启手机 |
| 无任何设备 | 未检测到任何设备 | 换数据线、确认 USB 调试、安装驱动；无线调试先 `adb connect` |
| 多台设备 | 检测到多台可用设备 | 用 `--serial` 或在菜单「选择当前设备」 |
| 安装签名冲突 | 新旧包签名不一致 | 先卸载旧版（会清数据）或用同一证书重打包 |
| 安装被系统拦截 | 手机系统限制安装 | 开发者选项允许「USB 安装」，关闭「监控 ADB 安装应用」 |
| 推送失败 | 推送失败 | 确认目标目录存在且有写权限（如 `/sdcard/Download/`） |
| logcat 无输出 | — | 先 `--clear` 再操作应用；或换过滤词 |

## 6. 安全说明

- 工具只执行你输入的命令，不内置任何删除/清空操作。
- `install` 为覆盖安装（`-r`），不会主动卸载应用；签名冲突时需你手动确认卸载。
- `pull` 只读取指定路径，不遍历整机。
- 不要把包含账号、密钥的日志或文件提交到仓库。
