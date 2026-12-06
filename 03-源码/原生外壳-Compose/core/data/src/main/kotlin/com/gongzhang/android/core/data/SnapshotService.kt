package com.gongzhang.android.core.data

import android.content.Context
import com.gongzhang.core.data.DateProvider
import com.gongzhang.core.database.Snapshot
import com.gongzhang.core.database.SnapshotDao
import com.gongzhang.core.database.TxnDao
import com.gongzhang.core.domain.SnapshotRef
import com.gongzhang.core.domain.SnapshotRetention
import com.gongzhang.core.model.Money
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

data class TrashItem(val id: String, val amount: Money, val date: String)

@Singleton
class SnapshotService @Inject constructor(
    @ApplicationContext private val context: Context,
    private val snapshotDao: SnapshotDao,
    private val txnDao: TxnDao,
    private val dates: DateProvider,
) {
    fun observeSnapshots(): Flow<List<Snapshot>> = snapshotDao.observeAll()

    fun observeTrash(): Flow<List<TrashItem>> = txnDao.observeDeleted().map { list ->
        list.map { TrashItem(it.id, Money(it.amountCents), it.occurredOn) }
    }

    suspend fun createSnapshot(label: String? = null): Snapshot = withContext(Dispatchers.IO) {
        val db = context.getDatabasePath("gongzhang.db")
        require(db.exists()) { "数据库尚未创建" }
        val dir = File(context.filesDir, "snapshots").apply { mkdirs() }
        val id = "snap-" + UUID.randomUUID().toString().take(8)
        val target = File(dir, id + ".db")
        db.inputStream().use { input -> target.outputStream().use { input.copyTo(it) } }
        val snapshot = Snapshot(
            id = id,
            label = label,
            kind = "MANUAL",
            createdAt = dates.nowIso(),
            schemaVersion = 1,
            appVersion = "1.0.0",
            rowCountsJson = null,
            sizeBytes = target.length(),
            checksum = "",
            payloadPath = target.absolutePath,
        )
        snapshotDao.insert(snapshot)

        // 保留 7 份
        val all = snapshotDao.observeAll().first()
        val refs = all.map { SnapshotRef(it.id, it.createdAt.hashCode().toLong()) }
        val expired = SnapshotRetention.expired(refs)
        expired.forEach { ref ->
            all.firstOrNull { it.id == ref.id }?.let {
                File(it.payloadPath).delete()
                snapshotDao.delete(it.id)
            }
        }
        snapshot
    }

    suspend fun restoreTxn(id: String) = txnDao.restore(id)
}
