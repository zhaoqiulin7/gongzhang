# 备份文件格式 v2（`.gzj` / `.gzjx`）

> 配套 `07-离线同步与备份.md`。这份规范的目的：**十年后换个团队、换种语言，也能把用户的老备份读出来。**

- `.gzj`：**默认格式，不加密**（Q7 已确认）。就是 ZIP + 头部信息，谁拿到都能打开。
- `.gzjx`：可选格式，密码加密（AES-256-GCM 分块）。
- MIME：`application/x-gongzhang-backup`
- 字节序：小端（little-endian）
- `formatVersion = 2`（v1 只有加密变体，读取端兼容）

---

## 1. 为什么默认不加密

| 方案 | 问题 |
| --- | --- |
| 只做加密 | 密码忘了就永久读不了。对工长来说，「换机打不开」比「被人看到」更可怕 |
| 只做明文 | 在意隐私的用户没有选择 |
| **默认明文 + 可选加密（选定）** | 99% 的人一键导出、直接发微信；在意的人勾「加密」 |

代价必须说清楚：**不加密的备份，任何人拿到都能看到全部账目**。所以：

- 导出页第一行就写这句提示；
- 加密是可选项，勾选后要求两次输入密码；
- 数据库本身在设备内始终加密；备份文件不含设备密钥、不含账号令牌。

---

## 2. 字节布局

```
┌──────────────────────────────────────────────────────────────┐
│ 0   magic            4 B    "GZJ1"（0x47 0x5A 0x4A 0x31）     │
│ 4   formatVersion    2 B    u16 = 2                          │
│ 6   headerLength     2 B    u16，header JSON 字节数（≤ 4096）  │
│ 8   header           N B    UTF-8 JSON，明文（含 encrypted）   │
├──────────────────────────────────────────────────────────────┤
│ 8+N  载荷                                                     │
│                                                              │
│  A. encrypted = false（.gzj）                                 │
│     剩余全部字节 = ZIP 明文                                   │
│                                                              │
│  B. encrypted = true（.gzjx）                                 │
│     数据块 1 … k：                                             │
│       plainLength   4 B  u32（≤ chunkSize）                   │
│       cipherLength  4 B  u32（= 明文长度 + 16）                │
│       nonce        12 B  4 B 随机前缀 + 8 B 块序号（大端）      │
│       ciphertext    C B  AES-256-GCM(明文块)                  │
│     结束标记      4 B  0xFFFFFFFF                             │
└──────────────────────────────────────────────────────────────┘
```

**规则**：

- `header` 的原始字节作为**附加认证数据（AAD）**参与 GCM 计算（仅加密变体），篡改 header 会导致解密失败。
- 明文变体：载荷从 header 之后一直到文件末尾，长度不限；**末尾不得有多余字节**。
- 加密变体：块序号从 0 连续递增；结束标记之后不得有多余字节。
- 两种变体的 `plainSha256`（见下）都是对**载荷（ZIP 字节）**计算的 SHA-256。

---

## 3. Header

```json
{
  "encrypted": false,
  "cipher": null,
  "kdf": null,
  "iterations": null,
  "salt": null,
  "chunkSize": null,
  "plainSha256": "9f2c…",
  "createdAt": "2025-11-29T06:30:00Z",
  "appVersion": "1.4.0",
  "schemaVersion": 1,
  "backupId": "0b0f6c1e-…"
}
```

加密时：

```json
{
  "encrypted": true,
  "cipher": "AES-256-GCM",
  "kdf": "PBKDF2-HMAC-SHA256",
  "iterations": 210000,
  "salt": "q83vJ0mRk1sT9x2LpQ==",
  "chunkSize": 1048576,
  "plainSha256": "9f2c…",
  "createdAt": "2025-11-29T06:30:00Z",
  "appVersion": "1.4.0",
  "schemaVersion": 1,
  "backupId": "0b0f6c1e-…"
}
```

| 字段 | 说明 |
| --- | --- |
| `encrypted` | 读取端**先看这个**，决定走哪条解析路径 |
| `plainSha256` | 载荷 SHA-256，用于完整性校验（两种变体都有） |
| `backupId` | 备份唯一 id，云端用它去重与列备份点 |
| `iterations` | 读取时必须 ≥ 100,000，过低视为可疑并拒绝 |
| `chunkSize` | 1–4 MiB；明文变体为 
ull` |

---

## 4. 载荷（ZIP）

ZIP 内固定三部分，按此顺序写入：

```
manifest.json
db.sqlite
attachments/2025/05/<uuid>.webp
attachments/2025/05/<uuid>_t.webp
attachments/2025/05/<uuid>_o.jpg     # 仅开启「保留原图」时
```

- `manifest.json` 是**第一个**条目：读取端读完它就能做版本判断与预览。
- 图片用 `STORE`（不压缩，WebP/JPEG 已压过）；JSON 与数据库用 `DEFLATE`。
- 文件名统一 UTF-8；不写 ZIP 注释。

---

## 5. manifest.json

```json
{
  "format": "gongzhang.backup",
  "formatVersion": 2,
  "appVersion": "1.4.0",
  "schemaVersion": 1,
  "createdAt": "2025-11-29T06:30:00Z",
  "timezone": "Asia/Shanghai",
  "encrypted": false,
  "device": { "model": "HUAWEI Mate 60", "android": "15", "manufacturer": "HUAWEI" },
  "ledgerStartMonth": "2025-01",
  "counts": {
    "txn": 9, "project": 2, "projectNode": 5, "party": 6,
    "category": 14, "account": 4, "settlement": 1,
    "settlementLine": 47, "priceItem": 3, "attachment": 1
  },
  "totals": {
    "balanceCents": 18605000,
    "contractCents": 64000000,
    "grossCents": 60000000,
    "unsettledCents": 2055000,
    "settlementUnpaidCents": 1924660
  },
  "attachments": [
    { "path": "attachments/2025/05/9c1e….webp", "sha256": "b7d1…", "sizeBytes": 118420, "txnId": "t1" }
  ],
  "note": "手动导出"
}
```

**导入后一致性校验**：`counts` 与 `totals` 是最后一道闸——文件能打开但数据残缺时，靠它拦下来并回滚。

- `settlementUnpaidCents` 反映「已确认但未付」的应付，导入后应一致。
- 金额全部是**分**为单位的整数。

---

## 6. 版本兼容矩阵

| 备份 formatVersion | 备份 schemaVersion | 当前 App | 行为 |
| --- | --- | --- | --- |
| 2 | = 当前 | 支持 | 直接导入 |
| 2 | < 当前（差 ≤ 3） | 支持 | 导入后跑迁移链 |
| 2 | < 当前（差 > 3） | 支持 | 拒绝：提示先安装中间版本导出 |
| 2 | > 当前 | 支持 | 拒绝：提示升级 App |
| 1（仅加密） | 任意 | 支持 | 按 v1 规则解密后导入 |
| 3+ | 任意 | formatVersion=2 | 拒绝：「备份文件版本过新，请升级」 |
| 任意 | header 非法 | — | 拒绝：「不是有效的工账备份文件」 |

**兼容约定**：

- 读取端必须**忽略**未知 JSON 字段，不得因多一个字段报错。
- 未知 ZIP 条目跳过，不报错（便于未来加 `reports/`）。
- 未知 `cipher` / `kdf` 必须明确拒绝，不能猜。
- 明文变体的扩展名是 `.gzj`，加密是 `.gzjx`；但**以 header 的 `encrypted` 为准**，扩展名只作提示。

---

## 7. 导出实现要点（Kotlin）

```kotlin
fun export(out: OutputStream, mode: Mode, password: CharArray?, progress: (Int) -> Unit) {
    val zipTmp = File(cacheDir, "export.zip")
    ZipOutputStream(zipTmp.outputStream().buffered()).use { zip ->
        zip.putNextEntry(ZipEntry("manifest.json")); zip.write(manifestBytes); zip.closeEntry()
        zip.putNextEntry(ZipEntry("db.sqlite")); copy(dbSnapshotFile, zip); zip.closeEntry()
        attachments.forEach { a -> zip.putNextEntry(ZipEntry(a.path)); copy(a.file, zip); zip.closeEntry() }
    }
    val sha = sha256(zipTmp)
    val header = headerJson(encrypted = mode == Mode.ENCRYPTED, sha, salt, iterations)
    out.write("GZJ1".toByteArray()); out.writeU16(2); out.writeU16(header.size); out.write(header)

    when (mode) {
        Mode.PLAIN -> zipTmp.inputStream().use { it.copyTo(out, 1 shl 20) }
        Mode.ENCRYPTED -> {
            val key = pbkdf2(password, salt, 210_000, 256)
            ChunkedGcmEncryptor(key, aad = header).use { enc ->
                zipTmp.inputStream().buffered().use { input ->
                    val buf = ByteArray(1 shl 20); var idx = 0
                    while (true) {
                        val n = input.read(buf); if (n < 0) break
                        out.write(enc.encryptChunk(buf, 0, n, idx++)); progress(...)
                    }
                }
            }
            out.writeU32(0xFFFFFFFF)
        }
    }
    zipTmp.delete()
}
```

**内存上限**：1 MiB 缓冲 + 单块密文 ≈ 2 MiB，与库大小无关。

---

## 8. 导入实现要点

1. `ContentResolver.openInputStream(uri)` 流式读，**不整文件读入内存**。
2. 读 8 字节头，校验 magic、`formatVersion ∈ {1,2}`、header 长度 ≤ 4096。
3. 解析 header：`encrypted`、`iterations ≥ 100_000`、`chunkSize ∈ [64 KiB, 4 MiB]`、`schemaVersion` 合法。
4. `encrypted=false`：计算剩余字节的 SHA-256，与 `plainSha256` 比对（**先比对再解压**，防大文件解压炸弹）。
5. `encrypted=true`：先解首块验证密码，再流式解密并同步计算 SHA-256。
6. `ZipInputStream` 顺序读：先读 manifest → 版本判断 → 给用户预览。
7. 解压 `db.sqlite` 到临时目录，`PRAGMA integrity_check`。
8. 建 `PRE_IMPORT` 快照 → 迁移 → 校验 `counts`/`totals` → 原子替换。
9. 成功才删临时文件；失败清理并回滚。

**安全**：

- 明文变体没有密码保护，**不承诺机密性**；只保证完整性与可解析。
- 防路径穿越（`../`）、防 zip bomb（单条目 ≤ 500 MB、总解压 ≤ 2 GB）。
- 不执行 ZIP 内任何脚本/宏；只读 JSON 与 SQLite。

---

## 9. 示例：最小合法文件（明文）

```
00000000  47 5A 4A 31 02 00 9A 01 7B 22 65 6E 63 72 79 70  GZJ1....{"encryp
00000010  74 65 64 22 3A 66 61 6C 73 65 2C 22 70 6C 61 69  ted":false,"plai
...
000001AA  [ZIP 字节] 50 4B 03 04 ...                         PK\x03\x04
末尾      08 A7 ...  （ZIP 结束记录，无额外字节）
```

---

## 10. 与其它导出格式的关系

| 格式 | 用途 | 是否加密 | 谁生成 |
| --- | --- | --- | --- |
| `.gzj` | 完整备份 / 换机 / 发微信（默认） | 否 | DATA-10 / DATA-17 |
| `.gzjx` | 完整备份（可选加密） | 是（用户密码） | DATA-10 |
| 云端备份 | 手机丢了也能找回 | 传输 TLS + 服务端加密 | SYNC-02 |
| `.xlsx` | **默认导出**：给会计/老板/甲方看的 4 张表 | 否 | DATA-09 |
| `.csv` | 单表、兼容老工具 | 否 | DATA-09 / RPT-05 |
| `.pdf` | 对账单、月度报表，发微信 | 否 | RPT-06 |
| 诊断包 `.gzlog` | 客服排障 | 否，但字段脱敏 | DATA-16 |

`.gzj` / `.gzjx` 是唯一能「完整还原」的格式；CSV/PDF 是单向输出，不能导入。这一点要在导出界面上写明，避免用户以为 CSV 也能恢复。
