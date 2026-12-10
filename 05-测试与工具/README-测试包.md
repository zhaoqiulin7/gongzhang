# 测试包目录（build 产物，不入库）

> 只存放**真机测试包**，正式发布包在 `06-发布产物/release-vX/`。
> 文件名只是标签，**版本以包内 badging 为准**（历史上出现过文件名 1.22.23、实际 1.19.0 的情况）。

## 规则

1. 正式包：`build-apk.ps1` 不加 `-Debuggable`，必须用发布 keystore 签名；缺 keystore 会直接失败（不会偷偷用 debug 签名）。
2. 测试包：加 `-Debuggable -OutName ...-test.apk`，签名是 `CN=Android Debug`，`debuggable=true`，**不得对外发布**。
3. 每次构建同时生成 `<apk>.sha256`。
4. 只保留当前版本测试包，旧包清理，避免与正式包混淆。

## 当前内容

| 文件 | 版本 | 签名 | 用途 |
|---|---|---|---|
| `gongzhang-webview-1.23.0-test.apk` | 1.23.0 / 1230000 | debug + debuggable | Mi 10 / 小米 15 真机验证 |

## 核对命令

```bash
"C:/Users/zhaoqiulin7/AppData/Local/Android/Sdk/build-tools/36.0.0/aapt2.exe" dump badging <apk> | head -1
"C:/Users/zhaoqiulin7/AppData/Local/Android/Sdk/build-tools/36.0.0/apksigner.bat" verify --print-certs <apk>
```
