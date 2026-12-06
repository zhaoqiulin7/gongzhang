package com.gongzhang.core.data

import com.gongzhang.core.database.Settlement as SettlementEntity
import com.gongzhang.core.database.SettlementDao
import com.gongzhang.core.database.SettlementLine as LineEntity
import com.gongzhang.core.database.TxnDao
import com.gongzhang.core.domain.PaymentOutcome
import com.gongzhang.core.domain.Settlement
import com.gongzhang.core.domain.SettlementLine
import com.gongzhang.core.domain.SettlementService
import com.gongzhang.core.domain.SettlementStatus
import com.gongzhang.core.model.GzDate
import com.gongzhang.core.model.Money
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

data class SettlementSummary(
    val id: String,
    val projectId: String,
    val title: String,
    val status: SettlementStatus,
    val total: Money,
    val issuedOn: String?,
)

class SettlementRepository(
    private val settlementDao: SettlementDao,
    private val txnDao: TxnDao,
    private val dates: DateProvider,
) {
    fun observeAll(): Flow<List<SettlementSummary>> =
        settlementDao.observeAll().map { list ->
            list.map {
                SettlementSummary(
                    id = it.id,
                    projectId = it.projectId,
                    title = it.title,
                    status = when (it.status) {
                        "DRAFT" -> SettlementStatus.DRAFT
                        "PAID" -> SettlementStatus.PAID
                        "VOID" -> SettlementStatus.VOID
                        else -> SettlementStatus.CONFIRMED
                    },
                    total = Money(it.totalCents),
                    issuedOn = it.issuedOn,
                )
            }
        }

    fun observeDetail(id: String): Flow<Settlement?> = combine(
        settlementDao.observeById(id),
        settlementDao.observeLines(id),
        settlementDao.observePaid(id),
    ) { entity, lines, paid ->
        entity?.let {
            Settlement(
                id = it.id,
                projectId = it.projectId,
                partyId = it.partyId.orEmpty(),
                title = it.title,
                status = when (it.status) {
                    "DRAFT" -> SettlementStatus.DRAFT
                    "PAID" -> SettlementStatus.PAID
                    "VOID" -> SettlementStatus.VOID
                    else -> SettlementStatus.CONFIRMED
                },
                issuedOn = it.issuedOn?.let(GzDate::parse) ?: dates.today(),
                lines = lines.map { l ->
                    SettlementLine(
                        zone = l.zone.orEmpty(),
                        name = l.name,
                        unit = l.unit,
                        qtyMilli = l.qtyMilli,
                        unitPriceCents = l.unitPriceCents,
                        amount = Money(l.amountCents),
                    )
                },
                adjustment = Money(it.adjustmentCents),
                paid = Money(paid),
            )
        }
    }

    /** 全额付清：生成一条带 settlement_id 的支出流水并更新状态。 */
    suspend fun payRemaining(id: String, accountId: String = "a1"): PaymentOutcome {
        val detail = observeDetail(id).first() ?: return PaymentOutcome.Rejected("结算单不存在")
        val outcome = SettlementService.recordPayment(detail, detail.unpaid, dates.today(), accountId)
        if (outcome is PaymentOutcome.Ok) {
            txnDao.insert(outcome.txn.toEntity(dates.nowIso()))
            settlementDao.upsert(
                SettlementEntity(
                    id = id,
                    projectId = detail.projectId,
                    partyId = detail.partyId.ifBlank { null },
                    title = detail.title,
                    subtotalCents = detail.subtotal.cents,
                    adjustmentCents = detail.adjustment.cents,
                    totalCents = detail.total.cents,
                    status = outcome.settlement.status.name,
                    issuedOn = detail.issuedOn.toString(),
                    note = null,
                    createdAt = dates.nowIso(),
                    updatedAt = dates.nowIso(),
                    deletedAt = null,
                    rev = 1,
                )
            )
        }
        return outcome
    }
}
