package com.gongzhang.core.domain

import com.gongzhang.core.model.*

/** 新建项目的草稿：UI 只填这些，金额与节点由 domain 生成。 */
data class ProjectDraft(
    val name: String,
    val contract: Money,
    val startOn: GzDate,
    val endOn: GzDate,
    val nodeNames: List<String>,
    val ratiosBp: List<Int>,
    val nodeDueDates: List<GzDate?> = emptyList(),
    val workdays: Int? = null,
)

sealed interface ProjectCreation {
    data class Ok(val project: Project, val nodes: List<ProjectNode>) : ProjectCreation
    data class Invalid(val errors: List<String>) : ProjectCreation
}

object ProjectFactory {
    fun create(
        draft: ProjectDraft,
        id: String,
        code: String,
        status: ProjectStatus = ProjectStatus.ACTIVE,
    ): ProjectCreation {
        val errors = mutableListOf<String>()
        if (draft.name.isBlank()) errors += "项目名称必填"
        if (draft.contract.cents <= 0) errors += "合同额必须大于 0"
        if (draft.endOn < draft.startOn) errors += "结束日期不能早于开始日期"
        if (draft.nodeNames.isEmpty()) errors += "至少需要一个节点"
        if (draft.nodeNames.size != draft.ratiosBp.size) errors += "节点数量与比例数量不一致"
        if (draft.ratiosBp.any { it <= 0 }) errors += "节点比例必须大于 0"
        if (draft.ratiosBp.sum() != 10000) errors += "节点比例合计必须为 100%"
        if (draft.nodeDueDates.isNotEmpty() && draft.nodeDueDates.size != draft.nodeNames.size) {
            errors += "节点日期数量不一致"
        }
        if (draft.workdays != null && draft.workdays <= 0) errors += "工天必须大于 0"

        if (errors.isNotEmpty()) return ProjectCreation.Invalid(errors)

        val amounts = NodeService.allocate(draft.contract, draft.ratiosBp)
        val nodes = draft.nodeNames.mapIndexed { index, name ->
            ProjectNode(
                id = "$id-n${index + 1}",
                projectId = id,
                seq = index + 1,
                name = name,
                amount = amounts[index],
                dueOn = draft.nodeDueDates.getOrNull(index),
            )
        }
        val project = Project(
            id = id,
            code = code,
            name = draft.name.trim(),
            contract = draft.contract,
            status = status,
        )
        return ProjectCreation.Ok(project, nodes)
    }
}
