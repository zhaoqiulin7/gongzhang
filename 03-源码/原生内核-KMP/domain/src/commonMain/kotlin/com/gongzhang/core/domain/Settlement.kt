package com.gongzhang.core.domain

import com.gongzhang.core.model.*

enum class SettlementStatus { DRAFT, CONFIRMED, PAID, VOID }

data class SettlementLineInput(
    val zone: String,
    val name: String,
    val unit: String,
    val qtyMilli: Long,
    val unitPriceCents: Long,
)

data class SettlementLine(
    val zone: String,
    val name: String,
    val unit: String,
    val qtyMilli: Long,
    val unitPriceCents: Long,
    val amount: Money,
)

data class Settlement(
    val id: String,
    val projectId: String,
    val partyId: String,
    val title: String,
    val status: SettlementStatus,
    val issuedOn: GzDate,
    val lines: List<SettlementLine>,
    val adjustment: Money = Money.ZERO,
    val paid: Money = Money.ZERO,
) {
    val subtotal: Money get() = Money(lines.sumOf { it.amount.cents })
    val total: Money get() = subtotal + adjustment
    val unpaid: Money get() = total - paid
    val paidRatio: Double? get() = Money.ratio(paid, total)
}

object SettlementCalculator {
    fun build(inputs: List<SettlementLineInput>): List<SettlementLine> = inputs.map {
        SettlementLine(
            zone = it.zone,
            name = it.name,
            unit = it.unit,
            qtyMilli = it.qtyMilli,
            unitPriceCents = it.unitPriceCents,
            amount = Money(Pricing.lineAmount(it.qtyMilli, it.unitPriceCents)),
        )
    }

    fun subtotal(lines: List<SettlementLine>): Money = Money(lines.sumOf { it.amount.cents })

    fun zoneSubtotals(lines: List<SettlementLine>): Map<String, Money> =
        lines.groupBy { it.zone }.mapValues { (_, v) -> Money(v.sumOf { it.amount.cents }) }

    fun total(lines: List<SettlementLine>, adjustment: Money = Money.ZERO): Money =
        subtotal(lines) + adjustment


}

sealed interface PaymentOutcome {
    data class Ok(val settlement: Settlement, val txn: Txn) : PaymentOutcome
    data class Rejected(val reason: String) : PaymentOutcome
}

object SettlementService {
    /** 付款生成一条带 settlement_id 的支出流水，并推进结算单状态。 */
    fun recordPayment(
        settlement: Settlement,
        amount: Money,
        date: GzDate,
        accountId: String,
        txnId: String = "pay-" + settlement.id + "-" + date.toString(),
    ): PaymentOutcome {
        if (settlement.status == SettlementStatus.DRAFT) return PaymentOutcome.Rejected("草稿不能付款，请先确认结算单")
        if (settlement.status == SettlementStatus.VOID) return PaymentOutcome.Rejected("已作废的结算单不能付款")
        if (amount.cents <= 0) return PaymentOutcome.Rejected("付款金额必须大于 0")
        if (amount > settlement.unpaid) return PaymentOutcome.Rejected("付款超过未付金额 " + settlement.unpaid.yuan())

        val newPaid = settlement.paid + amount
        val updated = settlement.copy(
            paid = newPaid,
            status = if (newPaid.cents >= settlement.total.cents) SettlementStatus.PAID else SettlementStatus.CONFIRMED,
        )
        val txn = Txn(
            id = txnId,
            type = TxnType.EXPENSE,
            amount = amount,
            occurredOn = date,
            categoryId = "c1",
            accountId = accountId,
            projectId = settlement.projectId,
            partyId = settlement.partyId,
            settlementId = settlement.id,
            countedInBalance = true,
            settleState = SettleState.SETTLED,
            dueOn = date,
        )
        return PaymentOutcome.Ok(updated, txn)
    }

    fun confirmedUnpaid(settlements: List<Settlement>): List<Settlement> =
        settlements.filter { it.status == SettlementStatus.CONFIRMED && it.unpaid.cents > 0 }

    fun totalUnpaid(settlements: List<Settlement>): Money =
        Money(confirmedUnpaid(settlements).sumOf { it.unpaid.cents })
}
