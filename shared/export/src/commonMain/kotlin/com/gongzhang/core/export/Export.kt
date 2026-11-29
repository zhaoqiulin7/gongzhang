package com.gongzhang.core.export

import com.gongzhang.core.model.GzDate

/** 账表结构：谁、什么顺序、什么格式；平台只负责写文件。 */
data class SheetColumn(val key: String, val title: String, val isMoney: Boolean = false)

data class SheetSpec(
    val name: String,
    val columns: List<SheetColumn>,
    val rows: List<Map<String, String>>,
)

object CsvWriter {
    fun write(spec: SheetSpec): String {
        val sb = StringBuilder()
        sb.append(spec.columns.joinToString(",") { escape(it.title) }).append("\r\n")
        spec.rows.forEach { row ->
            sb.append(spec.columns.joinToString(",") { escape(row[it.key].orEmpty()) }).append("\r\n")
        }
        return sb.toString()
    }

    private fun escape(v: String): String =
        if (v.contains(',') || v.contains('"') || v.contains('\n')) "\"" + v.replace("\"", "\"\"") + "\"" else v
}

/** 完整备份的清单：与 .gzj 容器一一对应，双端共用。 */
data class BackupManifest(
    val formatVersion: Int = 2,
    val schemaVersion: Int = 1,
    val createdAt: String,
    val appVersion: String,
    val counts: Map<String, Int>,
    val encrypted: Boolean,
    val sha256: String,
)

object ExportNaming {
    fun backupFile(now: GzDate, encrypted: Boolean): String =
        "工账备份_" + now.toString().replace("-", "") + if (encrypted) ".gzjx" else ".gzj"

    fun excelFile(now: GzDate): String =
        "工账账表_" + now.toString().replace("-", "") + ".xlsx"

    fun csvFile(now: GzDate): String =
        "工账账表_" + now.toString().replace("-", "") + ".csv"
}
