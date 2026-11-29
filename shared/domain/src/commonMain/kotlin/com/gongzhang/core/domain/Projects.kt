package com.gongzhang.core.domain

import com.gongzhang.core.model.*

/** 项目工期：工作日数、已完成节点、进度百分比。 */
data class ProjectSchedule(
    val start: GzDate,
    val end: GzDate,
    val workdays: Int,
    val completedNodes: Int,
    val totalNodes: Int,
) {
    val progressPercent: Int get() = if (totalNodes == 0) 0 else completedNodes * 100 / totalNodes
}

/** 闭区间工作日计数（含首尾），用于工期。 */
fun WorkdayCalculator.countWorkdays(
    start: GzDate,
    end: GzDate,
    holidays: Set<GzDate> = emptySet(),
    makeUpWorkdays: Set<GzDate> = emptySet(),
): Int {
    require(end >= start) { "结束日期不能早于开始日期" }
    var day = start
    var count = 0
    while (day <= end) {
        val dow = day.dayOfWeek()
        val working = when {
            day in makeUpWorkdays -> true
            day in holidays -> false
            else -> dow < 6
        }
        if (working) count++
        day = day.plusDays(1)
    }
    return count
}

object ProjectService {
    fun schedule(
        start: GzDate,
        end: GzDate,
        nodes: List<ProjectNode>,
        completedNodeIds: Set<String>,
        holidays: Set<GzDate> = emptySet(),
        makeUpWorkdays: Set<GzDate> = emptySet(),
    ): ProjectSchedule = ProjectSchedule(
        start = start,
        end = end,
        workdays = WorkdayCalculator.countWorkdays(start, end, holidays, makeUpWorkdays),
        completedNodes = nodes.count { it.id in completedNodeIds },
        totalNodes = nodes.size,
    )

    fun summary(project: Project, txns: List<Txn>): ProjectPnl = LedgerEngine.projectPnl(project, txns)
}

/** 节点收款进度：已收、待收、状态。 */
enum class NodeState { PENDING, PARTIAL, RECEIVED, OVERDUE }

data class NodeProgress(
    val node: ProjectNode,
    val received: Money,
    val remaining: Money,
    val state: NodeState,
)

object NodeService {
    fun progress(nodes: List<ProjectNode>, txns: List<Txn>, today: GzDate): List<NodeProgress> =
        nodes.sortedBy { it.seq }.map { node ->
            val received = LedgerEngine.nodeReceived(node.id, txns)
            val remaining = node.amount - received
            val due = node.dueOn
            val state = when {
                remaining.cents <= 0 -> NodeState.RECEIVED
                received.cents > 0 -> NodeState.PARTIAL
                due != null && due < today -> NodeState.OVERDUE
                else -> NodeState.PENDING
            }
            NodeProgress(node, received, remaining, state)
        }

    fun allocate(contract: Money, ratiosBp: List<Int>): List<Money> = LedgerEngine.allocateNodes(contract, ratiosBp)

    fun receivedTotal(nodes: List<ProjectNode>, txns: List<Txn>): Money =
        Money(nodes.sumOf { LedgerEngine.nodeReceived(it.id, txns).cents })

    fun remainingTotal(nodes: List<ProjectNode>, txns: List<Txn>): Money =
        Money(nodes.sumOf { (it.amount - LedgerEngine.nodeReceived(it.id, txns)).cents })
}
