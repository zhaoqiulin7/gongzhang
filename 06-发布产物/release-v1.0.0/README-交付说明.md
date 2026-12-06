# 工账 APK 交付说明 · v1.0.0（内部验收包）

> 构建日期：2026-11-30　｜　构建机：本机 Windows + JDK 21 + Android SDK 36 + Gradle 8.14.3
> 验收基准：`工账-交付包-v1.0/01-架构文档/08-Android适配与发布.md` §11 + `06-验收与交付/验收清单.md` H3

---

## 一、产物

| 文件 | 大小 | 说明 |
| --- | --- | --- |
| `gongzhang-v1.0.0-1000000-release.apk` | 8,466,931 B（8.07 MiB） | release 构建、v2+v3 签名、未开 R8 |
| `gongzhang-v1.0.0-1000000-release.apk.sha256` | — | 直接分发用校验值（08 §11.1） |
| `store/icon-512.png` | 512×512 | 商店图标（由 adaptive foreground/background 合成） |
| `screenshots/smoke-home.png` | 1080×1920 | 装到模拟器后的首屏实拍 |
| `screenshots/launcher-icon.png` | 1080×1920 | 启动图标实拍（自适应遮罩下正常） |

```text
SHA-256   976f93d49eebc87b1a8f7913978c6af61be8caa3e1fdb22bf1532d55acf6c47c
size      8,466,931 bytes
package   com.gongzhang.app
version   1.0.0 (versionCode 1000000)
minSdk 26 · targetSdk 36 · compileSdk 36
签名证书   CN=GONGZHANG, OU=Mobile, O=Gongzhang, L=Hangzhou, ST=Zhejiang, C=CN
证书 SHA-256  ab391e1fb4cf77e15fae27dd52f5443484bd42e1b5c113f6edc62ebce3583d3d
证书 SHA-1    2028573181504fecad4cd051a172af46fb83162f
密钥        RSA 4096 · 有效期 10000 天
```

**签名验证（apksigner 实测）**：v1 false / **v2 true** / **v3 true** / v3.1 false / v4 false —— 与 08 §11.1「v2 + v3」一致；v1 在 minSdk 26 上无用，v4 需要额外 `.idsig`，均按规范关闭。

---

## 二、本次为出包改了什么（代码）

| 文件 | 改动 | 对应要求 |
| --- | --- | --- |
| `android/app/build.gradle.kts` | 加 release signingConfig（读 `keystore/keystore.properties`）、`buildTypes.release`、`versionCode=1_000_000`、显式 v2/v3 签名；debug 加 `.debug` 后缀 | 08 §11.1、11.4；06 §11 |
| `android/build.gradle.kts` | 统一 Kotlin `jvmTarget = 17`（原各模块只声明 Java 17，JDK 21 下 Kotlin 默认 21 → AGP 一致性检查失败，构建根本跑不起来） | 可构建性（H3） |
| `android/gradle.properties` | 加 `android.overridePathCheck=true`（仓库路径含中文，AGP 默认拒绝） | 可构建性（H3） |
| `android/app/src/main/AndroidManifest.xml` | 声明 INTERNET / ACCESS_NETWORK_STATE / CAMERA / POST_NOTIFICATIONS / USE_BIOMETRIC；相机 feature 设 `required=false`；加 `icon/roundIcon`、`resizeableActivity`、`enableOnBackInvokedCallback`、`forceDarkAllowed=false`、`supportsRtl`；Activity 加 `configChanges` + `adjustResize` | 08 §4、§1、§7、§10 |
| `android/app/src/main/res/`（新增） | `drawable/ic_launcher_foreground.xml`（由 `gz-logo-adaptive-foreground.svg` 转矢量）、`values/ic_launcher_background.xml`、`mipmap-anydpi-v26/ic_launcher(.round).xml` | 08 §11.2 第 8 项；验收 G4 |
| `android/gradlew(.bat)` + `gradle/wrapper/*` | 补上 wrapper（原仓库没有，`./gradlew` 不存在）；distributionUrl 指向华为云镜像（本机 Java 直连 services.gradle.org 超时） | 验收 H3 |
| `.gitignore` | 原来那行 `*.keystoredist/` 是坏的（`*.keystore` 与 `dist/` 粘连），拆开并补 `*.jks`、`android/keystore/`、构建日志 | 08 §11.1「.jks 不进仓库」 |
| `android/app/proguard-rules.pro` | 新增占位（release 未开 R8） | 06 §11 |

**签名材料**：`android/keystore/gongzhang-release.jks` + `keystore.properties`（均已被 `.gitignore` 排除）。口令见 `android/keystore/keystore.properties`；该文件与 jks 必须离线备份——**丢失后无法升级已发布版本**（08 §11.1）。

---

## 三、逐条核对（交付包要求 → 实测）

| # | 要求（出处） | 结果 | 证据 |
| --- | --- | --- | --- |
| 1 | release 产物用 `assembleRelease`（08 §11.1） | ✅ | `BUILD SUCCESSFUL in 3m39s` |
| 2 | v2 + v3 签名（08 §11.1） | ✅ | apksigner：v2 true / v3 true |
| 3 | `.jks` 与密码不进仓库（08 §11.1 / 06 §11） | ✅ | `.gitignore` 已排除 `*.jks`、`android/keystore/` |
| 4 | versionCode = major\*1e6+minor\*1e3+patch（08 §11.4） | ✅ | 1.0.0 → **1000000** |
| 5 | 16 KB 页对齐（08 §11.1） | ✅ | `zipalign -c -P 16` → Verification successful；4 个 ABI 的 `libandroidx.graphics.path.so` LOAD `p_align=16384` |
| 6 | APK ≤ 20 MB（06 §9 性能预算） | ✅ | 8.07 MiB |
| 7 | 不含 debuggable（08 §11.5） | ✅ | aapt2 badging 无 `application-debuggable` |
| 8 | 应用名「工账」、adaptive 图标（08 §11.2 / 验收 G4） | ✅ | 启动器实拍见 `screenshots/launcher-icon.png` |
| 9 | 权限最小化，仅 3 个运行时权限（08 §4） | ✅ 声明层 | CAMERA / POST_NOTIFICATIONS / USE_BIOMETRIC + 2 个普通权限；不申请存储、不申请 READ_MEDIA_IMAGES |
| 10 | 可安装可启动（验收 H3 延伸） | ✅ | 模拟器安装成功，`Displayed +942ms`，logcat 无 FATAL |
| 11 | 源码可构建（验收 H3） | ✅ | wrapper 已补齐，release 全链路可复现 |
| 12 | release 开 R8 + 资源压缩（06 §11） | ⚠️ **本轮按决策未开** | `isMinifyEnabled=false`；R8 需单独一轮冒烟验证（Room/Hilt 反射） |
| 13 | flavor dev/prod（06 §11） | ❌ 未实现 | 仓库无 productFlavors |
| 14 | 安装包不含测试数据（08 §11.5） | ❌ | APK 内含 `assets/settlement-mudong.json`（47 行结算夹具）；且首启 `DemoSeeder.seedIfEmpty()` 写入演示账本 |
| 15 | AAB（可选，Google Play） | — 未出 | 本轮只要 APK |
| 16 | 数据口径 A1/A8（验收清单） | ❌ **不符** | 实机首页为 **186,050 / 77,000 / 30,250**（旧口径）；验收要求 **181,822.45** |

---

## 四、发现的问题与处理方式

### 4.1 交付包自身的文档冲突（打包前已存在）

| 冲突 | 双方 | 处理 |
| --- | --- | --- |
| 交付包是否含源码/APK | `00-README` §一说「不是源码仓库、不是可发布包」；`06-交付清单` §四明列「不含源码、不含 APK」 | 按「交付包＝验收规范、仓库源码＝构建对象」执行，本说明即差距披露 |
| 包名 | `06-已知差异` 建议 `com.gongzhang.app`；`11-待确认清单` Q9 建议 `com.<域名反写>.gongzhang` 并先做商标检索 | **未改包名**（一旦上架不可改）。沿用现名，上架前必须拍板 |
| 演示数据 | `08` §11.5 要求「不含测试数据」；`16-实现对照` 把「首启写入演示账本」列为 ✅ 能力 | 本轮保留（否则验收看不到数据），**上架包前必须用 dev/prod flavor 隔离** |
| 数据口径 | `12-演示数据口径`（旧：186,050/30,250）vs `02-数据口径`（新：181,822.45） | 权威顺序以 `02` 为准 → APK 当前**未达标** |
| 页面覆盖 | `16` 自评 ✅9 / ⚠️9 / ❌12（30 页） | 内部验收包按现状交付，12 页缺失计入已知差异 |

### 4.2 本轮构建暴露的工程问题

1. **Kotlin/Java 目标版本不一致**：所有模块注释写着「jvmTarget 见文件末尾 kotlin.compilerOptions」，但文件里没有这个块 → JDK 21 下 release 直接编译失败。已在根 `build.gradle.kts` 统一钉死 17。
2. **路径含中文**：AGP 默认拒绝（`D:\deepseek工作区域\工账APP`），已用 `android.overridePathCheck=true` 放行；aapt2/KSP 实测正常，但换 CI（Linux）更稳。
3. **无 wrapper**：原仓库没有 `gradlew`，H3 无法自证。已补齐，并把 distributionUrl 指向华为云镜像（本机 Java 直连官方源超时；能直连的环境可改回官方 URL）。
4. **依赖下载**：Google Maven / Maven Central 本机可达（此前 README 记的 SSL 失败已不复现），Compose BOM 2025.10.01 / Room 2.8.3 / Hilt 2.57.2 / KSP 2.2.20-2.0.2 均解析成功。
5. **UI 观察**（不阻塞出包，但不符合验收 B）：首页底部 Tab 指示条是 Material 默认紫，不是品牌深松绿；首页数字仍是旧口径。建议下一轮先修主题色与 seed。

---

## 五、复现命令

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
cd android
.\gradlew.bat :android:app:assembleRelease      # 产物 app\build\outputs\apk\release\app-release.apk

# 校验
$bt = "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0"
& "$bt\apksigner.bat" verify --verbose --print-certs <apk>
& "$bt\zipalign.exe" -c -P 16 -v 4 <apk>
& "$bt\aapt2.exe" dump badging <apk>
```

> 本地无 `ANDROID_HOME` 时读 `android/local.properties` 的 `sdk.dir`（已生成，未入库）。

---

## 六、待确认 / 下一步

1. **包名**：是否维持 `com.gongzhang.app`？Q9 要求先商标检索，上架后不可改。
2. **R8**：下一轮是否开启混淆 + 资源压缩，并跑「记一笔→详情→结清→导出→导入」冒烟。
3. **演示数据隔离**：用 `productFlavors`（dev/prod）把 `settlement-mudong.json` 与 `DemoSeeder` 移出 prod。
4. **口径修正**：seed 改为 181,822.45 一套数字（A1/A8 硬门槛）。
5. **签名备份**：`.jks` + 口令离线保存两份；丢失即无法升级。
6. **上架资质**（08 §11.2）：App 备案、软著、隐私政策 URL、权限说明、个人信息清单、测试账号——均未准备。
7. **云备份 / 登录**：交付包留了两种方案，M1 前需定归属（影响权限与隐私政策文本）。
8. **加密 SQLite**：README 与 `06-技术架构` 要求 SQLCipher，当前依赖里没有；本次 16 KB 校验只覆盖 `libandroidx.graphics.path.so`。
