package com.gongzhang.core.domain

import com.gongzhang.core.model.*
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LedgerEngineTest {

    private val accounts = listOf(
        Account("a1", "建设银行卡", "BANK", Money(2_000_000)),
        Account("a2", "微信零钱", "WECHAT", Money(1_287_755)),
        Account("a3", "招商银行卡", "BANK", Money(1_500_000)),
        Account("a4", "现金", "CASH", Money.ZERO),
    )

    private fun d(s: String) = GzDate.parse(s)

    private val txns = listOf(
        t("t1", TxnType.EXPENSE, 530_000, "2025-05-18", "a2", project = "pj1", party = "p1", settle = SettleState.UNSETTLED, due = "2025-05-18"),
        t("t2", TxnType.INCOME, 4_200_000, "2025-05-18", "a1", project = "pj1", node = "n2", settle = SettleState.SETTLED, due = "2025-05-18"),
        t("t3", TxnType.EXPENSE, 285_000, "2025-05-18", "a1", project = "pj1", party = "p4", settle = SettleState.UNSETTLED, due = "2025-05-18"),
        t("t4", TxnType.EXPENSE, 460_000, "2025-05-17", "a3", project = "pj2", party = "p2", settle = SettleState.UNSETTLED, due = "2025-05-17"),
        t("t5", TxnType.TRANSFER, 1_500_000, "2025-05-17", "a1", to = "a2", settle = SettleState.SETTLED, due = null),
        t("t6", TxnType.EXPENSE, 780_000, "2025-05-15", "a3", project = "pj1", party = "p3", settle = SettleState.UNSETTLED, due = "2025-05-15"),
        t("t7", TxnType.EXPENSE, 320_000, "2025-05-14", "a2", project = "pj2", settle = SettleState.SETTLED, due = "2025-05-14"),
        t("t8", TxnType.INCOME, 3_500_000, "2025-05-08", "a1", project = "pj2", settle = SettleState.SETTLED, due = "2025-05-08"),
        t("t9", TxnType.EXPENSE, 650_000, "2025-05-05", "a2", project = "pj1", settle = SettleState.SETTLED, due = "2025-05-05"),
        t("t10", TxnType.INCOME, 5_700_000, "2025-04-28", "a1", project = "pj1", node = "n1", settle = SettleState.SETTLED, due = "2025-04-22"),
        t("t11", TxnType.EXPENSE, 135_000, "2025-04-12", "a2", project = "pj1", settle = SettleState.SETTLED, due = "2025-04-12"),
        t("t16", TxnType.EXPENSE, 422_755, "2025-04-25", "a1", project = "pj1", party = "p7", settle = SettleState.SETTLED, due = "2025-04-25", settlement = "st1"),
        t("t12", TxnType.INCOME, 12_000_000, "2025-03-15", "a1", project = "pj3", settle = SettleState.SETTLED, due = "2025-03-15"),
        t("t13", TxnType.EXPENSE, 9_600_000, "2025-03-20", "a1", project = "pj3", settle = SettleState.SETTLED, due = "2025-03-20"),
        t("t14", TxnType.INCOME, 6_800_000, "2024-12-20", "a1", project = "pj4", settle = SettleState.SETTLED, due = "2024-12-20"),
        t("t15", TxnType.EXPENSE, 5_200_000, "2025-01-05", "a1", project = "pj4", settle = SettleState.SETTLED, due = "2025-01-05"),
    )

    private fun t(
        id: String, type: TxnType, cents: Long, date: String, account: String,
        to: String? = null, project: String? = null, node: String? = null,
        party: String? = null, settle: SettleState = SettleState.UNSETTLED,
        due: String? = null, settlement: String? = null, counted: Boolean = true,
        deleted: Boolean = false,
    ) = Txn(
        id = id, type = type, amount = Money(cents), occurredOn = d(date),
        categoryId = "c1", accountId = account, toAccountId = to, projectId = project,
        projectNodeId = node, partyId = party, settlementId = settlement,
        countedInBalance = counted, settleState = settle, dueOn = due?.let(::d), deleted = deleted,
    )

    private val pj1 = Project("pj1", "GZ-2025-01", "保利天悦 12-201", Money(38_000_000), ProjectStatus.ACTIVE)

    @Test fun `01 五月收支与结余`() {
        val s = LedgerEngine.monthSummary(txns, GzMonth.of(2025, 5))
        assertEquals(7_700_000, s.income.cents)
        assertEquals(3_025_000, s.expense.cents)
        assertEquals(4_675_000, s.net.cents)
    }

    @Test fun `02 未结清四笔合计`() {
        val u = LedgerEngine.unsettled(txns)
        assertEquals(4, u.size)
        assertEquals(2_055_000, LedgerEngine.unsettledTotal(txns).cents)
    }

    @Test fun `03 转账不改变总余额`() {
        val sheet = LedgerEngine.balances(accounts, txns)
        val withoutTransfer = LedgerEngine.balances(accounts, txns.filter { it.id != "t5" })
        assertEquals(withoutTransfer.total.cents, sheet.total.cents)
        assertEquals(18_605_000, sheet.total.cents)
    }

    @Test fun `04 项目一毛利与毛利率`() {
        val pnl = LedgerEngine.projectPnl(pj1, txns)
        assertEquals(2_802_755, pnl.expense.cents)
        assertEquals(35_197_245, pnl.gross.cents)
        assertEquals(0.9262, pnl.marginRate!!, 0.00005)
        assertEquals(7_097_245, pnl.cashNet.cents)
    }

    @Test fun `05 合同为零时毛利率为空`() {
        val p = Project("p0", "GZ-0", "无合同", Money.ZERO, ProjectStatus.ACTIVE)
        assertNull(LedgerEngine.projectPnl(p, emptyList()).marginRate)
    }

    @Test fun `06 超收显示负未收`() {
        val p = Project("p1", "GZ-1", "超收", Money(100_000), ProjectStatus.ACTIVE)
        val over = t("x", TxnType.INCOME, 120_000, "2025-05-01", "a1", project = "p1", settle = SettleState.SETTLED, due = "2025-05-01")
        assertEquals(-20_000, LedgerEngine.projectPnl(p, listOf(over)).unreceived.cents)
    }

    @Test fun `07 节点比例分摊尾差补最后一期`() {
        val parts = LedgerEngine.allocateNodes(Money(38_000_000), listOf(1500, 2500, 3000, 2000, 1000))
        assertEquals(38_000_000, parts.sumOf { it.cents })
        assertEquals(5_700_000, parts[0].cents)
        assertEquals(11_400_000, parts[2].cents)
    }

    @Test fun `08 不计入余额的流水被排除`() {
        val hidden = t("h", TxnType.EXPENSE, 100_000, "2025-05-18", "a1", counted = false, due = "2025-05-18")
        val s = LedgerEngine.monthSummary(txns + hidden, GzMonth.of(2025, 5))
        assertEquals(3_025_000, s.expense.cents)
        assertEquals(18_605_000, LedgerEngine.balances(accounts, txns + hidden).total.cents)
    }

    @Test fun `09 已结清仍计入当月收支`() {
        val s = LedgerEngine.monthSummary(txns, GzMonth.of(2025, 5))
        assertTrue(s.expense.cents > 0)
        assertEquals(2_055_000, LedgerEngine.unsettledTotal(txns).cents)
    }

    @Test fun `10 删除的流水不计入任何聚合`() {
        val deleted = t("d", TxnType.EXPENSE, 999_900, "2025-05-18", "a1", due = "2025-05-18", deleted = true)
        val s = LedgerEngine.monthSummary(txns + deleted, GzMonth.of(2025, 5))
        assertEquals(3_025_000, s.expense.cents)
        assertEquals(18_605_000, LedgerEngine.balances(accounts, txns + deleted).total.cents)
    }

    @Test fun `11 工作日推算跳过周末与假日`() {
        val end = WorkdayCalculator.addWorkdays(
            GzDate.parse("2025-05-30"), 3,
            holidays = setOf(GzDate.parse("2025-06-02")),
        )
        assertEquals(GzDate.parse("2025-06-05"), end)
    }

    @Test fun `12 收付流水必须填约定结算日`() {
        val noDue = t("nd", TxnType.EXPENSE, 100, "2025-05-18", "a1")
        assertTrue(TxnValidator.validate(noDue).contains("约定结算日必填"))
        val ok = t("ok", TxnType.EXPENSE, 100, "2025-05-18", "a1", due = "2025-05-18")
        assertTrue(TxnValidator.validate(ok).isEmpty())
    }

    @Test fun `13 金额用分计算没有浮点误差`() {
        val a = Money.yuan("0.10")
        val b = Money.yuan("0.20")
        assertEquals(30, (a + b).cents)
        assertEquals("¥0.30", (a + b).yuan())
    }

    @Test fun `14 跨月改日期两端同时重算`() {
        val moved = txns.map { if (it.id == "t9") it.copy(occurredOn = d("2025-04-30")) else it }
        val may = LedgerEngine.monthSummary(moved, GzMonth.of(2025, 5))
        val apr = LedgerEngine.monthSummary(moved, GzMonth.of(2025, 4))
        assertEquals(2_375_000, may.expense.cents)
        assertEquals(1_207_755, apr.expense.cents)
    }

    @Test fun `15 已注销账户不计入总余额`() {
        val closed = accounts + Account("a5", "旧工资卡", "BANK", Money.ZERO, closed = true)
        val sheet = LedgerEngine.balances(closed, txns)
        assertEquals(18_605_000, sheet.total.cents)
    }
}
