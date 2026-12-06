package com.gongzhang.core.domain

import com.gongzhang.core.model.GzDate

/** 快照保留：最多 7 份，超出按时间淘汰最旧的。 */
data class SnapshotRef(val id: String, val createdAtEpoch: Long)

object SnapshotRetention {
    const val MAX = 7

    /** 返回需要删除的快照（超过 max 的最旧部分）。 */
    fun expired(existing: List<SnapshotRef>, max: Int = MAX): List<SnapshotRef> {
        require(max > 0) { "保留份数必须大于 0" }
        return existing.sortedByDescending { it.createdAtEpoch }.drop(max)
    }
}

/** 回收站：软删后保留 30 天，到期可清理。 */
object TrashRetention {
    const val DAYS = 30

    fun purgeBefore(today: GzDate, days: Int = DAYS): GzDate {
        require(days > 0) { "保留天数必须大于 0" }
        return GzDate(today.epochDay - days)
    }

    /** 删除日 <= 截止日（含边界）即可清理。 */
    fun shouldPurge(deletedOn: GzDate, today: GzDate, days: Int = DAYS): Boolean =
        deletedOn <= purgeBefore(today, days)
}

enum class ImportReject {
    WRONG_EXTENSION,
    MISSING_MANIFEST,
    BAD_CHECKSUM,
    NEWER_SCHEMA,
    NEWER_FORMAT,
    ENCRYPTED_WITHOUT_PASSWORD,
}

sealed interface ImportCheck {
    data object Ok : ImportCheck
    data class Reject(val reason: ImportReject) : ImportCheck
}

/** 导入前的格式/版本/完整性校验；不碰文件与加密实现。 */
object BackupGuard {
    const val FORMAT_VERSION = 2
    const val CURRENT_SCHEMA = 1

    fun check(
        fileName: String,
        fileFormatVersion: Int = FORMAT_VERSION,
        fileSchemaVersion: Int = CURRENT_SCHEMA,
        currentSchemaVersion: Int = CURRENT_SCHEMA,
        hasManifest: Boolean = true,
        checksumValid: Boolean = true,
        encrypted: Boolean = false,
        passwordProvided: Boolean = false,
    ): ImportCheck {
        val lower = fileName.lowercase()
        if (!lower.endsWith(".gzj") && !lower.endsWith(".gzjx")) {
            return ImportCheck.Reject(ImportReject.WRONG_EXTENSION)
        }
        if (!hasManifest) return ImportCheck.Reject(ImportReject.MISSING_MANIFEST)
        if (!checksumValid) return ImportCheck.Reject(ImportReject.BAD_CHECKSUM)
        if (fileFormatVersion > FORMAT_VERSION) return ImportCheck.Reject(ImportReject.NEWER_FORMAT)
        if (fileSchemaVersion > currentSchemaVersion) return ImportCheck.Reject(ImportReject.NEWER_SCHEMA)
        if (encrypted && !passwordProvided) return ImportCheck.Reject(ImportReject.ENCRYPTED_WITHOUT_PASSWORD)
        return ImportCheck.Ok
    }
}
