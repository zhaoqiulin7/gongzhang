package com.gongzhang.core.data

import com.gongzhang.core.database.AccountDao
import com.gongzhang.core.database.CategoryDao
import com.gongzhang.core.database.PartyDao
import com.gongzhang.core.database.TradeDao
import com.gongzhang.core.database.TxnDao
import com.gongzhang.core.domain.LedgerEngine
import com.gongzhang.core.model.Account
import com.gongzhang.core.model.Money
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map

data class AccountWithBalance(val account: Account, val balance: Money)

data class MasterCounts(val parties: Int, val categories: Int, val trades: Int)

class MasterRepository(
    private val accountDao: AccountDao,
    private val txnDao: TxnDao,
    private val partyDao: PartyDao,
    private val categoryDao: CategoryDao,
    private val tradeDao: TradeDao,
) {
    fun observeAccounts(): Flow<List<AccountWithBalance>> = combine(
        accountDao.observeAll(),
        txnDao.observeAll(),
    ) { accountEntities, txnEntities ->
        val accounts = accountEntities.map { it.toDomain() }
        val sheet = LedgerEngine.balances(accounts, txnEntities.map { it.toDomain() })
        accounts.map { AccountWithBalance(it, sheet.accounts[it.id] ?: Money.ZERO) }
    }

    suspend fun counts(): MasterCounts = MasterCounts(
        parties = partyDao.count(),
        categories = categoryDao.count(),
        trades = tradeDao.count(),
    )
}
