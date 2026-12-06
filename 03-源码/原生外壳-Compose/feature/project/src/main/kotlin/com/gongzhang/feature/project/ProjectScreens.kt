@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.gongzhang.feature.project

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.foundation.clickable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.gongzhang.core.data.ProjectRepository
import com.gongzhang.core.data.TxnRepository
import com.gongzhang.core.designsystem.*
import com.gongzhang.core.domain.LedgerEngine
import com.gongzhang.core.domain.NodeProgress
import com.gongzhang.core.domain.NodeService
import com.gongzhang.core.domain.ProjectCreation
import com.gongzhang.core.domain.ProjectDraft
import com.gongzhang.core.domain.ProjectSchedule
import com.gongzhang.core.domain.ProjectService
import com.gongzhang.core.model.GzDate
import com.gongzhang.core.model.Money
import com.gongzhang.core.model.Project
import com.gongzhang.core.model.ProjectPnl
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ProjectCardState(val project: Project, val pnl: ProjectPnl)

@HiltViewModel
class ProjectListViewModel @Inject constructor(
    projectRepository: ProjectRepository,
    txnRepository: TxnRepository,
) : ViewModel() {
    val state: StateFlow<List<ProjectCardState>> =
        combine(projectRepository.observeAll(), txnRepository.observeAll()) { projects, txns ->
            projects.map { ProjectCardState(it, LedgerEngine.projectPnl(it, txns)) }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
}

@Composable
fun ProjectListScreen(
    onOpen: (String) -> Unit,
    onCreate: () -> Unit,
    viewModel: ProjectListViewModel = hiltViewModel(),
) {
    val list by viewModel.state.collectAsState()
    Scaffold(
        containerColor = GzColors.Canvas,
        floatingActionButton = {
            FloatingActionButton(onClick = onCreate) { Text("新建") }
        },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                Spacer(Modifier.height(16.dp))
                Text("项目", style = GzType.Title)
                Spacer(Modifier.height(8.dp))
            }
            items(list, key = { it.project.id }) { card ->
                GzCard(Modifier.padding(vertical = 6.dp)) {
                    Text(card.project.name, style = GzType.CardTitle)
                    Spacer(Modifier.height(4.dp))
                    Text(card.project.code, style = GzType.Caption, color = GzColors.Muted)
                    Spacer(Modifier.height(10.dp))
                    Row(Modifier.fillMaxWidth()) {
                        Column(Modifier.weight(1f)) {
                            Text("合同额", style = GzType.Caption, color = GzColors.Muted)
                            Text(card.pnl.contract.yuan(), style = GzType.Label)
                        }
                        Column(Modifier.weight(1f)) {
                            Text("已收", style = GzType.Caption, color = GzColors.Muted)
                            Text(card.pnl.income.yuan(), style = GzType.Label, color = GzColors.Ok)
                        }
                        Column(Modifier.weight(1f)) {
                            Text("毛利", style = GzType.Caption, color = GzColors.Muted)
                            Text(card.pnl.gross.yuan(), style = GzType.Label, color = GzColors.Accent)
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "详情",
                        style = GzType.Label,
                        color = GzColors.World800,
                        modifier = Modifier.padding(top = 4.dp).clickable { onOpen(card.project.id) },
                    )
                }
            }
            if (list.isEmpty()) {
                item { GzEmptyState("还没有项目", "新建第一个项目，合同额与节点会自动生成。", "新建项目", onCreate) }
            }
            item { Spacer(Modifier.height(96.dp)) }
        }
    }
}


data class ProjectDetailState(
    val project: Project? = null,
    val pnl: ProjectPnl? = null,
    val nodes: List<NodeProgress> = emptyList(),
    val schedule: ProjectSchedule? = null,
)

@HiltViewModel
class ProjectDetailViewModel @Inject constructor(
    projectRepository: ProjectRepository,
    txnRepository: TxnRepository,
    savedStateHandle: SavedStateHandle,
    private val dates: com.gongzhang.core.data.DateProvider,
) : ViewModel() {
    private val id: String = savedStateHandle.get<String>("id").orEmpty()

    val state: StateFlow<ProjectDetailState> = combine(
        projectRepository.observeAll(),
        projectRepository.observeNodes(id),
        txnRepository.observeAll(),
    ) { projects, nodes, txns ->
        val project = projects.firstOrNull { it.id == id }
        if (project == null) ProjectDetailState() else {
            val progress = NodeService.progress(nodes, txns, dates.today())
            ProjectDetailState(
                project = project,
                pnl = LedgerEngine.projectPnl(project, txns),
                nodes = progress,
                schedule = ProjectService.schedule(
                    GzDate.parse("2025-04-10"), GzDate.parse("2025-07-15"), nodes, emptySet(),
                ),
            )
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ProjectDetailState())
}


@Composable
fun ProjectDetailScreen(onBack: () -> Unit, onSettlements: () -> Unit = {}, viewModel: ProjectDetailViewModel = hiltViewModel()) {
    val s by viewModel.state.collectAsState()
    Scaffold(
        containerColor = GzColors.Canvas,
        topBar = {
            TopAppBar(
                title = { Text(s.project?.name ?: "项目详情", style = GzType.Title) },
                navigationIcon = { TextButton(onClick = onBack) { Text("返回") } },
            )
        },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                Spacer(Modifier.height(8.dp))
                GzCard {
                    TextButton(onClick = onSettlements) { Text("查看结算单") }
                    Text("合同口径", style = GzType.Caption, color = GzColors.Muted)
                    GzAmountText(s.pnl?.gross ?: Money.ZERO)
                    Text(
                        "合同 ${s.pnl?.contract?.yuan() ?: "-"} · 已收 ${s.pnl?.income?.yuan() ?: "-"} · 实支 ${s.pnl?.expense?.yuan() ?: "-"}",
                        style = GzType.Caption, color = GzColors.Muted,
                    )
                }
            }
            item { GzSectionHeader("节点款", "${s.nodes.count { it.remaining.isZero() }}/${s.nodes.size} 已收") }
            items(s.nodes, key = { it.node.id }) { n ->
                GzRow(
                    title = "${n.node.seq}. ${n.node.name}",
                    subtitle = "应收 ${n.node.amount.yuan()} · 待收 ${n.remaining.yuan()}",
                    trailing = when (n.state.name) {
                        "RECEIVED" -> "已收"
                        "PARTIAL" -> "部分"
                        "OVERDUE" -> "逾期"
                        else -> "待收"
                    },
                )
            }
            item {
                Spacer(Modifier.height(16.dp))
                Text(
                    "工期 ${s.schedule?.workdays ?: 0} 个工作日 · 已完工 ${s.schedule?.completedNodes ?: 0}/${s.schedule?.totalNodes ?: 0}",
                    style = GzType.Caption, color = GzColors.Muted,
                )
                Spacer(Modifier.height(80.dp))
            }
        }
    }
}

data class ProjectFormState(
    val name: String = "",
    val contract: String = "",
    val start: String = "2025-04-10",
    val end: String = "2025-07-15",
    val error: String? = null,
    val saving: Boolean = false,
)

@HiltViewModel
class ProjectFormViewModel @Inject constructor(
    private val repo: ProjectRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(ProjectFormState())
    val state: StateFlow<ProjectFormState> = _state.asStateFlow()

    fun setName(v: String) { _state.value = _state.value.copy(name = v) }
    fun setContract(v: String) { _state.value = _state.value.copy(contract = v.filter { it.isDigit() || it == '.' }) }

    fun save(onDone: () -> Unit) {
        val s = _state.value
        val cents = runCatching { Money.yuan(s.contract).cents }.getOrElse { 0L }
        val draft = ProjectDraft(
            name = s.name,
            contract = Money(cents),
            startOn = GzDate.parse(s.start),
            endOn = GzDate.parse(s.end),
            nodeNames = listOf("拆除与砌筑", "水电", "泥瓦", "油漆", "竣工"),
            ratiosBp = listOf(1500, 2500, 3000, 2000, 1000),
        )
        viewModelScope.launch {
            _state.value = s.copy(saving = true, error = null)
            when (val r = repo.create(draft)) {
                is ProjectCreation.Invalid -> _state.value = s.copy(saving = false, error = r.errors.first())
                is ProjectCreation.Ok -> { _state.value = _state.value.copy(saving = false); onDone() }
            }
        }
    }
}

@Composable
fun ProjectFormScreen(onBack: () -> Unit, viewModel: ProjectFormViewModel = hiltViewModel()) {
    val s by viewModel.state.collectAsState()
    Scaffold(
        containerColor = GzColors.Canvas,
        topBar = {
            TopAppBar(
                title = { Text("新建项目", style = GzType.Title) },
                navigationIcon = { TextButton(onClick = onBack) { Text("返回") } },
            )
        },
    ) { padding ->
        Column(Modifier.padding(padding).padding(16.dp)) {
            OutlinedTextField(s.name, viewModel::setName, label = { Text("项目名称") }, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(s.contract, viewModel::setContract, label = { Text("合同额（元）") }, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(8.dp))
            Text("节点默认按 15/25/30/20/10 分摊，创建后可调。", style = GzType.Caption, color = GzColors.Muted)
            s.error?.let { Spacer(Modifier.height(8.dp)); Text(it, color = GzColors.Accent, style = GzType.Caption) }
            Spacer(Modifier.height(16.dp))
            Button(onClick = { viewModel.save(onBack) }, enabled = !s.saving, modifier = Modifier.fillMaxWidth().height(52.dp)) {
                Text(if (s.saving) "保存中…" else "创建项目")
            }
        }
    }
}
