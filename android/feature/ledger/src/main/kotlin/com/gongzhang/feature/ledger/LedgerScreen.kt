package com.gongzhang.feature.ledger

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.gongzhang.core.data.TxnRepository
import com.gongzhang.core.designsystem.*
import com.gongzhang.core.domain.LedgerEngine
import com.gongzhang.core.model.MonthSummary
import com.gongzhang.core.model.Txn
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import com.gongzhang.core.data.DateProvider
import javax.inject.Inject

data class LedgerUiState(val month: String = "", val summary: MonthSummary? = null, val items: List<Txn> = emptyList())

@HiltViewModel
class LedgerViewModel @Inject constructor(repo: TxnRepository, dates: DateProvider) : ViewModel() {
    private val month = dates.today().toMonth()
    val state: StateFlow<LedgerUiState> = repo.observeAll()
        .map { all ->
            val ofMonth = all.filter { it.occurredOn.toMonth() == month }
            LedgerUiState(month.toString(), LedgerEngine.monthSummary(all, month), ofMonth)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), LedgerUiState())
}

@Composable
fun LedgerScreen(viewModel: LedgerViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    Scaffold(containerColor = GzColors.Canvas) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                Spacer(Modifier.height(16.dp))
                Text("流水", style = GzType.Title)
                Spacer(Modifier.height(8.dp))
                GzCard {
                    Text(state.month, style = GzType.Label, color = GzColors.Muted)
                    state.summary?.let {
                        Text("结余 " + it.net.yuan(), style = GzType.CardTitle)
                        Text("收 ${it.income.yuan()} · 支 ${it.expense.yuan()}", style = GzType.Caption, color = GzColors.Muted)
                    }
                }
            }
            items(state.items, key = { it.id }) { txn ->
                GzRow(
                    title = txn.amount.yuan(),
                    subtitle = txn.type.name + " · " + txn.occurredOn,
                    trailing = if (txn.settleState.name == "SETTLED") "已结清" else "未结清",
                )
            }
            if (state.items.isEmpty()) item { GzEmptyState("本月还没有流水", "记一笔后会按日归到这里。") }
            item { Spacer(Modifier.height(80.dp)) }
        }
    }
}
