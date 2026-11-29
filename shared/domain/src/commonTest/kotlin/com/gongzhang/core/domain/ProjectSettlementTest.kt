package com.gongzhang.core.domain

import com.gongzhang.core.model.*
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ProjectSettlementTest {

    private fun d(s: String) = GzDate.parse(s)

    private val pj1 = Project("pj1", "GZ-2025-01", "保利天悦 12-201", Money(38_000_000), ProjectStatus.ACTIVE)

    private val nodes = listOf(
        ProjectNode("n1", "pj1", 1, "拆除与墙体砌筑", Money(5_700_000), d("2025-04-22")),
        ProjectNode("n2", "pj1", 2, "水电开槽排管完工", Money(9_500_000), d("2025-05-12")),
        ProjectNode("n3", "pj1", 3, "泥瓦铺贴与木作吊顶", Money(11_400_000), d("2025-05-24")),
        ProjectNode("n4", "pj1", 4, "油漆乳胶漆涂刷", Money(7_600_000), d("2025-06-20")),
        ProjectNode("n5", "pj1", 5, "设备安装与竣工验收", Money(3_800_000), d("2025-07-15")),
    )

    private fun txn(
        id: String, cents: Long, date: String, type: TxnType = TxnType.EXPENSE,
        node: String? = null, settle: SettleState = SettleState.SETTLED, due: String? = null,
    ) = Txn(
        id = id, type = type, amount = Money(cents), occurredOn = d(date),
        categoryId = "c1", accountId = "a1", projectId = "pj1", projectNodeId = node,
        settleState = settle, dueOn = due?.let(::d),
    )

    private val txns = listOf(
        txn("t10", 5_700_000, "2025-04-28", TxnType.INCOME, "n1"),
        txn("t2", 4_200_000, "2025-05-18", TxnType.INCOME, "n2"),
        txn("t1", 530_000, "2025-05-18", settle = SettleState.UNSETTLED, due = "2025-05-18"),
        txn("t3", 285_000, "2025-05-18", settle = SettleState.UNSETTLED, due = "2025-05-18"),
        txn("t6", 780_000, "2025-05-15", settle = SettleState.UNSETTLED, due = "2025-05-15"),
        txn("t9", 650_000, "2025-05-05"),
        txn("t11", 135_000, "2025-04-12"),
        txn("t16", 422_755, "2025-04-25", due = "2025-04-25"),
    )

    @Test fun `16 项目毛利与设计稿一致`() {
        val pnl = ProjectService.summary(pj1, txns)
        assertEquals(2_802_755, pnl.expense.cents)
        assertEquals(35_197_245, pnl.gross.cents)
        assertEquals(0.9262, pnl.marginRate!!, 0.00005)
        assertEquals(28_100_000, pnl.unreceived.cents)
        assertEquals(7_097_245, pnl.cashNet.cents)
    }

    @Test fun `17 工期工作日与进度`() {
        val s = ProjectService.schedule(d("2025-04-10"), d("2025-07-15"), nodes, setOf("n1", "n2"))
        assertEquals(69, s.workdays)
        assertEquals(2, s.completedNodes)
        assertEquals(5, s.totalNodes)
        assertEquals(40, s.progressPercent)
    }

    @Test fun `18 节点分摊合计等于合同额`() {
        val parts = NodeService.allocate(Money(38_000_000), listOf(1500, 2500, 3000, 2000, 1000))
        assertEquals(38_000_000, parts.sumOf { it.cents })
        assertEquals(listOf(5_700_000L, 9_500_000L, 11_400_000L, 7_600_000L, 3_800_000L), parts.map { it.cents })
    }

    @Test fun `19 节点已收与待收`() {
        val progress = NodeService.progress(nodes, txns, d("2025-05-18"))
        assertEquals(9_900_000, progress.sumOf { it.received.cents })
        assertEquals(28_100_000, progress.sumOf { it.remaining.cents })
        assertEquals(NodeState.RECEIVED, progress[0].state)
        assertEquals(NodeState.PARTIAL, progress[1].state)
        assertEquals(NodeState.PENDING, progress[2].state)
    }

    @Test fun `20 单价行金额四舍五入`() {
        assertEquals(81_250, Pricing.lineAmount(12_500, 6_500))
        assertEquals(500, Pricing.lineAmount(1_500, 333))
        assertEquals(0, Pricing.lineAmount(0, 6_500))
    }

    @Test fun `21 单价库按区域取价`() {
        val items = listOf(
            PriceItem("pi1", "pb1", "主卫", "60*120 地砖铺贴", "㎡", Money(6_500)),
            PriceItem("pi2", "pb1", "主卫", "碰角", "m", Money(2_500)),
        )
        assertEquals("pi1", Pricing.resolve(items, "主卫", "60*120 地砖铺贴")!!.id)
        assertEquals("pi2", Pricing.resolve(items, "屋顶", "碰角")!!.id)
    }

    private val settlement = Settlement(
        id = "st1", projectId = "pj1", partyId = "p7", title = "泥工工资结算单",
        status = SettlementStatus.CONFIRMED, issuedOn = d("2025-04-20"),
        lines = SettlementCalculator.build(
            listOf(
                SettlementLineInput("主卫", "60*120 地砖铺贴", "㎡", 12_500, 6_500),
                SettlementLineInput("主卫", "碰角", "m", 3_000, 2_500),
                SettlementLineInput("屋顶", "地面找平", "㎡", 7_000, 2_000),
            )
        ),
        paid = Money(40_000),
    )

    @Test fun `22 结算单小计与区域合计`() {
        assertEquals(81_250 + 7_500 + 14_000, settlement.subtotal.cents)
        val zones = SettlementCalculator.zoneSubtotals(settlement.lines)
        assertEquals(88_750, zones.getValue("主卫").cents)
        assertEquals(14_000, zones.getValue("屋顶").cents)
        assertEquals(62_750, settlement.unpaid.cents)
    }

    @Test fun `23 部分付款生成带结算单的流水`() {
        val outcome = SettlementService.recordPayment(settlement, Money(2_000), d("2025-05-20"), "a1")
        assertTrue(outcome is PaymentOutcome.Ok)
        val ok = outcome as PaymentOutcome.Ok
        assertEquals(42_000, ok.settlement.paid.cents)
        assertEquals(SettlementStatus.CONFIRMED, ok.settlement.status)
        assertEquals("st1", ok.txn.settlementId)
        assertEquals(TxnType.EXPENSE, ok.txn.type)
        assertEquals(SettleState.SETTLED, ok.txn.settleState)
        assertEquals(d("2025-05-20"), ok.txn.dueOn)
    }

    @Test fun `24 付满转已付款且超额被拒`() {
        val full = SettlementService.recordPayment(settlement, settlement.unpaid, d("2025-05-21"), "a1")
        assertEquals(SettlementStatus.PAID, (full as PaymentOutcome.Ok).settlement.status)
        val over = SettlementService.recordPayment(settlement, Money(settlement.unpaid.cents + 1), d("2025-05-21"), "a1")
        assertTrue(over is PaymentOutcome.Rejected)
    }

    @Test fun `25 草稿不能付款`() {
        val draft = settlement.copy(status = SettlementStatus.DRAFT)
        assertTrue(SettlementService.recordPayment(draft, Money(100), d("2025-05-20"), "a1") is PaymentOutcome.Rejected)
    }

    @Test fun `26 待办包含流水节点与结算单`() {
        val todos = TodoService.build(txns, nodes, listOf(settlement), d("2025-05-18"))
        assertEquals(3, todos.count { it.kind == TodoKind.UNSETTLED_TXN })
        assertEquals(2, todos.count { it.kind == TodoKind.NODE_DUE })
        assertEquals(1, todos.count { it.kind == TodoKind.SETTLEMENT_UNPAID })
        assertEquals(6, todos.size)
        assertTrue(todos.any { it.refId == "n2" && it.amount.cents == 5_300_000L })
        val settlementTodo = todos.first { it.kind == TodoKind.SETTLEMENT_UNPAID }
        assertEquals(62_750, settlementTodo.amount.cents)
    }
}
