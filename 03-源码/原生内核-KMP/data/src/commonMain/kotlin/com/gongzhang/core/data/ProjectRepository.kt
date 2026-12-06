package com.gongzhang.core.data

import com.gongzhang.core.database.NodeDao
import com.gongzhang.core.database.Project as ProjectEntity
import com.gongzhang.core.database.ProjectDao
import com.gongzhang.core.database.ProjectNode as NodeEntity
import com.gongzhang.core.domain.ProjectCreation
import com.gongzhang.core.domain.ProjectDraft
import com.gongzhang.core.domain.ProjectFactory
import com.gongzhang.core.model.GzDate
import com.gongzhang.core.model.Money
import com.gongzhang.core.model.Project
import com.gongzhang.core.model.ProjectNode
import com.gongzhang.core.model.ProjectStatus
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

fun ProjectEntity.toDomain() = Project(
    id = id,
    code = code,
    name = name,
    contract = Money(contractCents),
    status = when (status) {
        "DONE" -> ProjectStatus.DONE
        "CLOSED" -> ProjectStatus.CLOSED
        else -> ProjectStatus.ACTIVE
    },
)

fun NodeEntity.toDomain() = ProjectNode(
    id = id,
    projectId = projectId,
    seq = seq.toInt(),
    name = name,
    amount = Money(amountCents),
    dueOn = dueOn?.let(GzDate::parse),
)

class ProjectRepository(
    private val projectDao: ProjectDao,
    private val nodeDao: NodeDao,
    private val dates: DateProvider,
) {
    fun observeAll(): Flow<List<Project>> =
        projectDao.observeAll().map { list -> list.map { it.toDomain() } }

    fun observeNodes(projectId: String): Flow<List<ProjectNode>> =
        nodeDao.observeByProject(projectId).map { list -> list.map { it.toDomain() } }

    suspend fun create(draft: ProjectDraft): ProjectCreation {
        val code = "GZ-" + dates.today().year() + "-" + (System.currentTimeMillis() % 1000).toString().padStart(3, '0')
        val result = ProjectFactory.create(draft, "p" + System.currentTimeMillis(), code)
        if (result is ProjectCreation.Ok) {
            val now = dates.nowIso()
            projectDao.upsert(
                ProjectEntity(
                    id = result.project.id,
                    code = result.project.code,
                    name = result.project.name,
                    ownerName = null,
                    ownerPhone = null,
                    address = null,
                    manager = null,
                    contractCents = result.project.contract.cents,
                    startOn = draft.startOn.toString(),
                    durationDays = 0,
                    workdayMode = 0,
                    plannedEndOn = draft.endOn.toString(),
                    status = "ACTIVE",
                    archivedAt = null,
                    note = null,
                    createdAt = now,
                    updatedAt = now,
                    deletedAt = null,
                    rev = 1,
                )
            )
            nodeDao.upsertAll(
                result.nodes.map { n ->
                    NodeEntity(
                        id = n.id,
                        projectId = n.projectId,
                        seq = n.seq.toLong(),
                        name = n.name,
                        ratioBp = 0,
                        amountCents = n.amount.cents,
                        dueOn = n.dueOn?.toString(),
                        state = "PENDING",
                        completedOn = null,
                    )
                }
            )
        }
        return result
    }
}
