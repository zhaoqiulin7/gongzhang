package com.gongzhang.android.core.data

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import com.gongzhang.core.data.DateProvider
import com.gongzhang.core.export.BackupManifest
import com.gongzhang.core.export.ExportNaming
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import javax.inject.Inject
import javax.inject.Singleton

/**
 * .gzj v2：manifest.json + SQLite 主库（含 -wal/-shm）。
 * 当前只做“导出并分享”，恢复需要重启替换数据库，单独实现。
 */
@Singleton
class BackupService @Inject constructor(
    @ApplicationContext private val context: Context,
    private val dates: DateProvider,
) {
    suspend fun createBackup(): File = withContext(Dispatchers.IO) {
        val db = context.getDatabasePath("gongzhang.db")
        require(db.exists()) { "数据库尚未创建" }
        val files = listOf(db, File(db.path + "-wal"), File(db.path + "-shm")).filter { it.exists() }
        val manifest = BackupManifest(
            formatVersion = 2,
            schemaVersion = 1,
            createdAt = dates.nowIso(),
            appVersion = "1.0.0",
            counts = mapOf("dbBytes" to db.length().toInt()),
            encrypted = false,
            sha256 = sha256(db),
        )
        val target = File(context.filesDir, ExportNaming.backupFile(dates.today(), encrypted = false))
        ZipOutputStream(target.outputStream().buffered()).use { zip ->
            zip.putNextEntry(ZipEntry("manifest.json"))
            zip.write(manifestJson(manifest).toByteArray(Charsets.UTF_8))
            zip.closeEntry()
            files.forEach { f ->
                zip.putNextEntry(ZipEntry("db/" + f.name))
                f.inputStream().use { it.copyTo(zip) }
                zip.closeEntry()
            }
        }
        target
    }

    fun share(file: File) {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "application/octet-stream"
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "发送备份").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    private fun manifestJson(m: BackupManifest): String = buildString {
        append("{")
        append("\"formatVersion\":").append(m.formatVersion).append(",")
        append("\"schemaVersion\":").append(m.schemaVersion).append(",")
        append("\"createdAt\":\"").append(m.createdAt).append("\",")
        append("\"encrypted\":").append(m.encrypted).append(",")
        append("\"sha256\":\"").append(m.sha256).append("\"")
        append("}")
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(8192)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
