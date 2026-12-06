package com.gongzhang.core.domain

import com.gongzhang.core.model.*

enum class TodoKind { UNSETTLED_TXN, NODE_DUE, SETTLEMENT_UNPAID }

data class TodoItem(
    val kind: TodoKind,
    val refId: String,
    val title: String,
    val amount: Money,
    val dueOn: GzDate?,
    val overdueDays: Int,
)

/** 对账待办：未结清流水 + 临期/逾期节点 + 已确认未付结算单。 */
object TodoService {
    fun build(
        txns: List<Txn>,
        nodes: List<ProjectNode>,
        settlements: List<Settlement>,
        today: GzDate,
        reminderDays: Int = 7,
    ): List<TodoItem> {
        val items = mutableListOf<TodoItem>()

        LedgerEngine.unsettled(txns).forEach { t ->
            val due = t.dueOn
            val overdue = if (due != null && due < today) (today.epochDay - due.epochDay).toInt() else 0
            items += TodoItem(
                kind = TodoKind.UNSETTLED_TXN,
                refId = t.id,
                title = if (t.type == TxnType.INCOME) "待收 · " + t.amount.yuan() else "待付 · " + t.amount.yuan(),
                amount = t.amount,
                dueOn = due,
                overdueDays = overdue,
            )
        }

        nodes.forEach { node ->
            val received = LedgerEngine.nodeReceived(node.id, txns)
            val remaining = node.amount - received
            val due = node.dueOn
            if (remaining.cents > 0 && due != null) {
                val within = due.epochDay - today.epochDay <= reminderDays
                if (within) {
                    items += TodoItem(
                        kind = TodoKind.NODE_DUE,
                        refId = node.id,
                        title = "节点待收 · " + node.name,
                        amount = remaining,
                        dueOn = due,
                        overdueDays = if (due < today) (today.epochDay - due.epochDay).toInt() else 0,
                    )
                }
            }
        }

        SettlementService.confirmedUnpaid(settlements).forEach { s ->
            items += TodoItem(
                kind = TodoKind.SETTLEMENT_UNPAID,
                refId = s.id,
                title = "结算单待付 · " + s.title,
                amount = s.unpaid,
                dueOn = null,
                overdueDays = 0,
            )
        }

        return items.sortedWith(compareByDescending<TodoItem> { it.overdueDays }.thenBy { it.dueOn })
    }

    fun total(todos: List<TodoItem>): Money = Money(todos.sumOf { it.amount.cents })
}
