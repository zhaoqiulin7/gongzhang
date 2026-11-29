package com.gongzhang.core.domain

import com.gongzhang.core.model.*

/** 唯一的计算入口：余额、月结、项目损益、节点收款、结算单已付。 */
object LedgerEngine {

    fun balances(accounts: List<Account>, txns: List<Txn>): BalanceSheet {
        val map = accounts.associate { it.id to it.opening.cents }.toMutableMap()
        txns.filter { it.alive }.forEach { t ->
            when (t.type) {
                TxnType.INCOME -> if (t.countedInBalance) map.merge(t.accountId, t.amount.cents, Long::plus)
                TxnType.EXPENSE -> if (t.countedInBalance) map.merge(t.accountId, -t.amount.cents, Long::plus)
                TxnType.TRANSFER -> {
                    map.merge(t.accountId, -t.amount.cents, Long::plus)
                    map.merge(t.toAccountId!!, t.amount.cents, Long::plus)
                }
            }
        }
        val byAccount = accounts.associate { it.id to Money(map[it.id] ?: 0L) }
        val total = accounts.filterNot { it.closed }.sumOf { byAccount.getValue(it.id).cents }
        return BalanceSheet(byAccount, Money(total))
    }

    fun monthSummary(txns: List<Txn>, month: GzMonth): MonthSummary {
        var income = 0L
        var expense = 0L
        txns.asSequence()
            .filter { it.alive && it.countedInBalance && it.occurredOn.toMonth() == month }
            .forEach { t ->
                when (t.type) {
                    TxnType.INCOME -> income += t.amount.cents
                    TxnType.EXPENSE -> expense += t.amount.cents
                    TxnType.TRANSFER -> Unit
                }
            }
        return MonthSummary(month, Money(income), Money(expense))
    }

    fun projectPnl(project: Project, txns: List<Txn>): ProjectPnl {
        var income = 0L
        var expense = 0L
        txns.asSequence()
            .filter { it.alive && it.countedInBalance && it.projectId == project.id }
            .forEach { t ->
                when (t.type) {
                    TxnType.INCOME -> income += t.amount.cents
                    TxnType.EXPENSE -> expense += t.amount.cents
                    TxnType.TRANSFER -> Unit
                }
            }
        val inc = Money(income)
        val exp = Money(expense)
        val gross = project.contract - exp
        return ProjectPnl(
            projectId = project.id,
            contract = project.contract,
            income = inc,
            expense = exp,
            gross = gross,
            marginRate = Money.ratio(gross, project.contract),
            unreceived = project.contract - inc,
            cashNet = inc - exp,
        )
    }

    fun nodeReceived(nodeId: String, txns: List<Txn>): Money =
        Money(txns.filter { it.alive && it.countedInBalance && it.projectNodeId == nodeId && it.type == TxnType.INCOME }
            .sumOf { it.amount.cents })

    fun unsettled(txns: List<Txn>): List<Txn> =
        txns.filter { it.alive && it.settleState == SettleState.UNSETTLED && it.type != TxnType.TRANSFER }

    fun unsettledTotal(txns: List<Txn>): Money = Money(unsettled(txns).sumOf { it.amount.cents })

    fun settlementPaid(settlementId: String, txns: List<Txn>): Money =
        Money(txns.filter { it.alive && it.type == TxnType.EXPENSE && it.settlementId == settlementId }
            .sumOf { it.amount.cents })

    /** 节点款按比例分摊；尾差补到最后一期。 */
    fun allocateNodes(contract: Money, ratiosBp: List<Int>): List<Money> {
        require(ratiosBp.isNotEmpty())
        val result = ratiosBp.map { Money(Math.round(contract.cents * it / 10000.0)) }.toMutableList()
        val diff = contract.cents - result.sumOf { it.cents }
        result[result.lastIndex] = Money(result.last().cents + diff)
        return result
    }
}

/** 工作日推算：周末 + 法定假日 + 调休上班日。 */
object WorkdayCalculator {
    fun addWorkdays(
        start: GzDate,
        workdays: Int,
        holidays: Set<GzDate> = emptySet(),
        makeUpWorkdays: Set<GzDate> = emptySet(),
    ): GzDate {
        require(workdays > 0)
        var remaining = workdays
        var day = start
        while (remaining > 0) {
            day = day.plusDays(1)
            val dow = day.dayOfWeek()
            val isWeekend = dow >= 6
            val working = when {
                day in makeUpWorkdays -> true
                day in holidays -> false
                else -> !isWeekend
            }
            if (working) remaining--
        }
        return day
    }
}

/** 记一笔的业务校验；返回空表示可以保存。 */
object TxnValidator {
    fun validate(txn: Txn): List<String> {
        val errors = mutableListOf<String>()
        if (txn.amount.cents <= 0) errors += "金额必须大于 0"
        if (txn.amount.cents > Money.MAX.cents) errors += "金额超过上限"
        when (txn.type) {
            TxnType.TRANSFER -> {
                if (txn.toAccountId == null) errors += "调账必须选择转入账户"
                if (txn.toAccountId == txn.accountId) errors += "转出与转入不能是同一账户"
                if (txn.projectId != null) errors += "调账不能归属项目"
                if (txn.dueOn != null) errors += "调账不填约定结算日"
            }
            TxnType.EXPENSE, TxnType.INCOME -> {
                if (txn.dueOn == null) errors += "约定结算日必填"
                if (txn.toAccountId != null) errors += "收付流水不能有转入账户"
            }
        }
        return errors
    }
}
