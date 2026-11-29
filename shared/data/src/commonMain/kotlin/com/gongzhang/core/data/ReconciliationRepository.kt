package com.gongzhang.core.data

import com.gongzhang.core.database.NodeDao
import com.gongzhang.core.database.SettlementDao
import com.gongzhang.core.database.TxnDao
import com.gongzhang.core.domain.Settlement
import com.gongzhang.core.domain.SettlementStatus
import com.gongzhang.core.domain.TodoItem
import com.gongzhang.core.domain.TodoService
import com.gongzhang.core.model.Money
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

class ReconciliationRepository(
    private val txnDao: TxnDao,
    private val nodeDao: NodeDao,
    private val settlementDao: SettlementDao,
    private val dates: DateProvider,
) {
    fun observeTodos(): Flow<List<TodoItem>> = combine(
        txnDao.observeAll(),
        nodeDao.observeAllNodes(),
        settlementDao.observeWithPaid(),
    ) { txnEntities, nodeEntities, settlementRows ->
        val txns = txnEntities.map { it.toDomain() }
        val nodes = nodeEntities.map { it.toDomain() }
        val settlements = settlementRows.map { row ->
            val e = row.settlement
            Settlement(
                id = e.id,
                projectId = e.projectId,
                partyId = e.partyId.orEmpty(),
                title = e.title,
                status = when (e.status) {
                    "DRAFT" -> SettlementStatus.DRAFT
                    "PAID" -> SettlementStatus.PAID
                    "VOID" -> SettlementStatus.VOID
                    else -> SettlementStatus.CONFIRMED
                },
                issuedOn = dates.today(),
                lines = listOf(
                    com.gongzhang.core.domain.SettlementLine(
                        zone = "", name = "合计", unit = "项",
                        qtyMilli = 1, unitPriceCents = e.totalCents - e.adjustmentCents,
                        amount = Money(e.totalCents - e.adjustmentCents),
                    )
                ),
                adjustment = Money(e.adjustmentCents),
                paid = Money(row.paidCents),
            )
        }
        TodoService.build(txns, nodes, settlements, dates.today())
    }

    suspend fun settle(txnId: String) = txnDao.markSettled(txnId, dates.nowIso())
}
