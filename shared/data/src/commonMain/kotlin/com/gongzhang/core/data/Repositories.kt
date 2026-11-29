package com.gongzhang.core.data

import com.gongzhang.core.database.Account as AccountEntity
import com.gongzhang.core.database.AccountDao
import com.gongzhang.core.database.Category
import com.gongzhang.core.database.CategoryDao
import com.gongzhang.core.database.TxnDao
import com.gongzhang.core.model.Account
import com.gongzhang.core.model.Txn
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

class AccountRepository(
    private val dao: AccountDao,
    private val dates: DateProvider,
) {
    fun observe(): Flow<List<Account>> = dao.observeAll().map { list -> list.map { it.toDomain() } }
    suspend fun count(): Int = dao.count()
    suspend fun add(account: Account) = dao.upsert(
        AccountEntity(
            id = account.id, name = account.name, kind = account.kind,
            openingCents = account.opening.cents, openingOn = "2025-01-01",
            sort = 0, closedAt = null, createdAt = dates.nowIso(), updatedAt = dates.nowIso(),
            deletedAt = null, rev = 1,
        )
    )
}

class CategoryRepository(private val dao: CategoryDao) {
    fun observe(): Flow<List<Category>> = dao.observeAll()
    suspend fun ensureDefaults() {
        if (dao.count() > 0) return
        dao.upsertAll(
            listOf(
                c("c1", "OUT", "工人工费"), c("c2", "OUT", "泥工辅材"), c("c3", "OUT", "五金电料"),
                c("c4", "OUT", "油漆涂料"), c("c5", "OUT", "木工材料"), c("c6", "OUT", "运输杂费"),
                c("c7", "OUT", "现场水电"), c("c8", "OUT", "其他支出"),
                c("c9", "IN", "工程进度款"), c("c10", "IN", "预付材料款"),
                c("c11", "IN", "结算尾款"), c("c12", "IN", "其他收入"),
                c("c13", "TRANSFER", "账户互转"), c("c14", "TRANSFER", "提备用金"),
            )
        )
    }
    private fun c(id: String, dir: String, name: String) = Category(
        id = id, direction = dir, name = name, iconKey = "tag", sort = 0, builtin = 1, active = 1, deletedAt = null,
    )
}

class TxnRepository(
    private val dao: TxnDao,
    private val dates: DateProvider,
) {
    fun observeAll(): Flow<List<Txn>> = dao.observeAll().map { list -> list.map { it.toDomain() } }
    fun observeRecent(limit: Int = 5): Flow<List<Txn>> = dao.observeRecent(limit).map { list -> list.map { it.toDomain() } }
    fun observeMonth(month: com.gongzhang.core.model.GzMonth): Flow<List<Txn>> {
        val from = month.atDay(1).toString()
        val to = month.atEndOfMonth().toString()
        return dao.observeRange(from, to).map { list -> list.map { it.toDomain() } }
    }
    suspend fun save(txn: Txn) = dao.insert(txn.toEntity(dates.nowIso()))
    suspend fun remove(id: String) = dao.softDelete(id, dates.nowIso())
}
