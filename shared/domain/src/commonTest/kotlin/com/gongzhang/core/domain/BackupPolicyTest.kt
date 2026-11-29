package com.gongzhang.core.domain

import com.gongzhang.core.model.GzDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BackupPolicyTest {

    private fun d(s: String) = GzDate.parse(s)

    @Test fun `27 快照最多保留七份`() {
        val list = (1..10).map { SnapshotRef("s$it", it.toLong()) }
        val expired = SnapshotRetention.expired(list)
        assertEquals(3, expired.size)
        assertEquals(listOf("s1", "s2", "s3"), expired.map { it.id }.sorted())
    }

    @Test fun `28 快照不足七份不删除`() {
        val list = (1..7).map { SnapshotRef("s$it", it.toLong()) }
        assertTrue(SnapshotRetention.expired(list).isEmpty())
    }

    @Test fun `29 回收站三十天边界`() {
        val today = d("2025-05-18")
        assertTrue(TrashRetention.shouldPurge(d("2025-04-18"), today))
        assertFalse(TrashRetention.shouldPurge(d("2025-04-19"), today))
    }

    @Test fun `30 回收站清理截止日`() {
        assertEquals(d("2025-04-18"), TrashRetention.purgeBefore(d("2025-05-18")))
    }

    @Test fun `31 正常 gzj 导入通过`() {
        assertEquals(ImportCheck.Ok, BackupGuard.check("工账备份_20250518.gzj"))
    }

    @Test fun `32 更新版本的文件被拒`() {
        val r = BackupGuard.check("a.gzj", fileSchemaVersion = 2, currentSchemaVersion = 1)
        assertEquals(ImportReject.NEWER_SCHEMA, (r as ImportCheck.Reject).reason)
    }

    @Test fun `33 校验和不符与缺清单被拒`() {
        assertEquals(
            ImportReject.BAD_CHECKSUM,
            (BackupGuard.check("a.gzj", checksumValid = false) as ImportCheck.Reject).reason,
        )
        assertEquals(
            ImportReject.MISSING_MANIFEST,
            (BackupGuard.check("a.gzj", hasManifest = false) as ImportCheck.Reject).reason,
        )
    }

    @Test fun `34 加密文件缺密码与错误扩展名被拒`() {
        assertEquals(
            ImportReject.ENCRYPTED_WITHOUT_PASSWORD,
            (BackupGuard.check("a.gzjx", encrypted = true) as ImportCheck.Reject).reason,
        )
        assertEquals(
            ImportReject.WRONG_EXTENSION,
            (BackupGuard.check("a.zip") as ImportCheck.Reject).reason,
        )
        assertEquals(ImportCheck.Ok, BackupGuard.check("a.gzjx", encrypted = true, passwordProvided = true))
    }
}
