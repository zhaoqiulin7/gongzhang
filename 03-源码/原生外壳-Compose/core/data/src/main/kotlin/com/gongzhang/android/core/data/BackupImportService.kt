package com.gongzhang.android.core.data

import android.content.Context
import android.net.Uri
import com.gongzhang.core.export.BackupManifest
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest
import java.util.zip.ZipInputStream
import javax.inject.Inject
import javax.inject.Singleton

sealed interface ImportResult {
    data object Staged : ImportResult
    data class Rejected(val reason: String) : ImportResult
}

/**
 * 导入 .gzj：校验 manifest / schema 版本 / SHA-256，解出 db 到 pending，
 * 下次冷启动前由 GongzhangApp 替换数据库，避免运行中半替换。
 */
@Singleton
class BackupImportService @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    private val pending: File get() = File(context.filesDir, "import/pending.db")

    suspend fun stage(uri: Uri): ImportResult = withContext(Dispatchers.IO) {
        runCatching {
            val dir = File(context.filesDir, "import").apply { mkdirs() }
            var manifestJson: String? = null
            var dbBytes: ByteArray? = null
            context.contentResolver.openInputStream(uri)?.use { input ->
                ZipInputStream(input.buffered()).use { zip ->
                    var entry = zip.nextEntry
                    while (entry != null) {
                        when (entry.name) {
                            "manifest.json" -> manifestJson = zip.readBytes().toString(Charsets.UTF_8)
                            "db/gongzhang.db" -> dbBytes = zip.readBytes()
                        }
                        zip.closeEntry()
                        entry = zip.nextEntry
                    }
                }
            }
            val manifest = manifestJson ?: return@runCatching ImportResult.Rejected("缺少 manifest.json")
            val db = dbBytes ?: return@runCatching ImportResult.Rejected("缺少数据库文件")
            val schema = Regex("\"schemaVersion\"\\s*:\\s*(\\d+)").find(manifest)?.groupValues?.get(1)?.toInt() ?: 0
            if (schema > 1) return@runCatching ImportResult.Rejected("备份来自更高版本，请先升级 App")
            val expected = Regex("\"sha256\"\\s*:\\s*\"([0-9a-f]{64})\"").find(manifest)?.groupValues?.get(1)
            if (expected != null && expected.isNotBlank() && !expected.all { it == '0' }) {
                val actual = MessageDigest.getInstance("SHA-256").digest(db).joinToString("") { "%02x".format(it) }
                if (!actual.equals(expected, ignoreCase = true)) {
                    return@runCatching ImportResult.Rejected("校验和不符，备份可能损坏")
                }
            }
            pending.parentFile?.mkdirs()
            pending.writeBytes(db)
            ImportResult.Staged
        }.getOrElse { ImportResult.Rejected("读取失败：" + (it.message ?: "未知错误")) }
    }

    /** 冷启动前调用；返回是否发生了替换。 */
    fun applyPendingIfAny(): Boolean {
        if (!pending.exists()) return false
        val target = context.getDatabasePath("gongzhang.db")
        target.parentFile?.mkdirs()
        File(target.path + "-wal").delete()
        File(target.path + "-shm").delete()
        pending.copyTo(target, overwrite = true)
        pending.delete()
        return true
    }
}
