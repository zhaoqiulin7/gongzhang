@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.gongzhang.feature.reconciliation

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.gongzhang.core.data.ReconciliationRepository
import com.gongzhang.core.designsystem.*
import com.gongzhang.core.domain.TodoItem
import com.gongzhang.core.domain.TodoKind
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class ReconciliationViewModel @Inject constructor(
    private val repo: ReconciliationRepository,
) : ViewModel() {
    val state: StateFlow<List<TodoItem>> =
        repo.observeTodos().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun settle(id: String) {
        viewModelScope.launch { repo.settle(id) }
    }
}

@Composable
fun ReconciliationScreen(viewModel: ReconciliationViewModel = hiltViewModel()) {
    val todos by viewModel.state.collectAsState()
    val payable = todos.filter { it.kind != TodoKind.NODE_DUE }.sumOf { it.amount.cents }
    val receivable = todos.filter { it.kind == TodoKind.NODE_DUE }.sumOf { it.amount.cents }

    Scaffold(containerColor = GzColors.Canvas) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                Spacer(Modifier.height(16.dp))
                Text("对账", style = GzType.Title)
                Spacer(Modifier.height(8.dp))
                Row(Modifier.fillMaxWidth()) {
                    Column(Modifier.weight(1f)) {
                        Text("待付", style = GzType.Caption, color = GzColors.Muted)
                        Text(com.gongzhang.core.model.Money(payable).yuan(), style = GzType.CardTitle, color = GzColors.Accent)
                    }
                    Column(Modifier.weight(1f)) {
                        Text("待收", style = GzType.Caption, color = GzColors.Muted)
                        Text(com.gongzhang.core.model.Money(receivable).yuan(), style = GzType.CardTitle, color = GzColors.Ok)
                    }
                }
                Spacer(Modifier.height(8.dp))
                Text("共 ${todos.size} 项待办", style = GzType.Caption, color = GzColors.Muted)
            }
            items(todos, key = { it.kind.name + it.refId }) { t ->
                GzCard(Modifier.padding(vertical = 5.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(t.title, style = GzType.Label)
                            Text(
                                buildString {
                                    append(
                                        when (t.kind) {
                                            TodoKind.NODE_DUE -> "节点待收"
                                            TodoKind.SETTLEMENT_UNPAID -> "结算单未付"
                                            else -> "往来未结"
                                        }
                                    )
                                    t.dueOn?.let { append(" · 约定 $it") }
                                    if (t.overdueDays > 0) append(" · 逾期 ${t.overdueDays} 天")
                                },
                                style = GzType.Caption, color = GzColors.Muted,
                            )
                        }
                        Text(t.amount.yuan(), style = GzType.Label, color = if (t.kind == TodoKind.NODE_DUE) GzColors.Ok else GzColors.Accent)
                    }
                    if (t.kind == TodoKind.UNSETTLED_TXN) {
                        TextButton(onClick = { viewModel.settle(t.refId) }) { Text("结清") }
                    }
                }
            }
            if (todos.isEmpty()) item { GzEmptyState("没有待办", "所有往来都已结清。") }
            item { Spacer(Modifier.height(80.dp)) }
        }
    }
}
