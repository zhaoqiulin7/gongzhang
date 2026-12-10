# 工账 GONGZHANG · 权限与第三方 SDK 说明

> 用途：商店提审「权限说明 / SDK 清单」附件；必须与 `AndroidManifest.xml`、隐私政策逐条一致。
> 版本：1.23.0（`com.gongzhang.app`，`versionCode 1230000`）
> 核对命令：`aapt2 dump badging <apk> | findstr uses-permission`

---

## 一、权限清单

| # | 权限 | 保护级别 | 声明目的 | 触发时机 | 用户可控方式 | 拒绝/关闭后的行为 |
|---|---|---|---|---|---|---|
| 1 | `android.permission.INTERNET` | 普通 | 供系统 WebView 加载应用内置的本地页面与资源（`file:///android_asset/app`） | 启动 | 无（普通权限） | 不影响；本应用不上传业务数据 |
| 2 | `android.permission.VIBRATE` | 普通 | 待办通知到达时振动提示 | 通知推送 | 系统通知设置 | 无振动，通知仍显示 |
| 3 | `android.permission.POST_NOTIFICATIONS` | 危险（API 33+） | 在系统状态栏推送「今日待办」提醒 | 首次开启「今日待办提醒」时弹窗申请 | 应用内开关 / 系统通知设置 | 不推送通知；记账、导出等全部正常 |
| 4 | `android.permission.SCHEDULE_EXACT_ALARM` | 特殊（API 31+） | 在你设定的时间（8/12/18/20 点）准时触发每日提醒 | 开启提醒时 | 系统「闹钟和提醒」设置 | 退化为非精确提醒，可能延后 |
| 5 | `android.permission.RECEIVE_BOOT_COMPLETED` | 普通 | 设备重启后恢复每日提醒的定时任务 | 开机 | 无（普通权限） | 重启后当日提醒可能不触发 |
| 6 | `android.permission.USE_BIOMETRIC` | 普通 | 使用系统指纹/人脸解锁账本 | 选择生物识别解锁时 | 应用内改用密码 / 系统设置 | 改用专属密码或系统锁屏密码 |
| 7 | `android.permission.USE_FINGERPRINT` | 普通（兼容旧系统） | 同上，Android 8–9 兼容声明 | 同上 | 同上 | 同上 |

> 相册/文件选择未申请 `READ_MEDIA_IMAGES` / `READ_EXTERNAL_STORAGE`：凭证添加走系统照片选择器（`ACTION_PICK_IMAGES` / `ACTION_GET_CONTENT`），导入导出走系统文件选择器与 `ShareProvider`，应用只获得你选中的单个文件访问权。

## 二、权限与功能对照（提审问答备用）

| 商店常见问题 | 回答 |
|---|---|
| 为什么需要通知权限？ | 用户主动开启「今日待办提醒」后，用于状态栏推送待办数量与分类摘要，通知内容不含金额；可随时在应用内关闭 |
| 为什么需要精确闹钟？ | 用户设定的每日提醒时间需要准时触发；未授权时应用自动降级为非精确提醒，不影响使用 |
| 是否读取通讯录/位置/短信？ | 否，未声明相关权限 |
| 是否收集设备标识符？ | 否 |
| 是否需要登录？ | 不需要，无账号体系 |
| 数据存放在哪里？ | 仅本机应用私有目录；不上传服务器 |

## 三、第三方 SDK 清单

**本应用未集成任何第三方 SDK**（无统计、无广告、无推送、无社交、无支付、无地图、无崩溃上报）。

使用的均为 Android 系统能力：

| 组件 | 来源 | 用途 |
|---|---|---|
| WebView | Android System WebView | 渲染应用内置的本地界面 |
| SQLite / SQLiteOpenHelper | Android Framework | 账本数据本地持久化（经自研 `DbBridge`） |
| NotificationManager / NotificationChannel | Android Framework | 待办通知 |
| AlarmManager / BroadcastReceiver | Android Framework | 每日提醒定时与开机恢复 |
| BiometricPrompt / KeyguardManager | Android Framework（AndroidX 由系统提供） | 账本锁屏 |
| PdfDocument / PrintManager | Android Framework | 导出 PDF 与系统打印 |
| ShareProvider（自研 ContentProvider） | 本应用 | 导出文件通过 `content://` 授权分享 |
| Storage Access Framework | Android Framework | 导入/导出文件选择 |

## 四、数据收集声明（提审填写模板）

```
本应用不收集、不上传任何个人信息与业务数据。
账本、凭证、设置仅保存在设备本地应用私有目录。
应用内无账号体系、无统计分析、无广告、无第三方 SDK。
仅在用户主动导出/分享时，通过系统分享面板把文件交给用户选择的应用。
```

## 五、核对记录

| 日期 | 核对人 | 结论 | 备注 |
|---|---|---|---|
| 2026-12-09 | AI | 与 1.23.0 Manifest 一致（7 项权限） | 相册/文件走系统选择器，无存储权限 |

---

### 定稿前检查表

- [ ] 与最终 APK 的 `aapt2 dump badging` 一致
- [ ] 与隐私政策第三节一致
- [ ] 商店后台「权限说明」逐项粘贴
- [ ] SDK 清单与商店「第三方 SDK 披露」一致
