package com.gongzhang.feature.home

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.compose.runtime.collectAsState
import androidx.lifecycle.viewModelScope
import com.gongzhang.core.data.AccountRepository
import com.gongzhang.core.data.TxnRepository
import com.gongzhang.core.designsystem.*
import com.gongzhang.core.domain.LedgerEngine
import com.gongzhang.core.model.MonthSummary
import com.gongzhang.core.model.Money
import com.gongzhang.core.model.Txn
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import com.gongzhang.core.data.DateProvider
import javax.inject.Inject

data class HomeUiState(
    val loading: Boolean = true,
    val balance: Money = Money.ZERO,
    val month: MonthSummary? = null,
    val recent: List<Txn> = emptyList(),
)

@HiltViewModel
class HomeViewModel @Inject constructor(
    accountRepository: AccountRepository,
    txnRepository: TxnRepository,
    dates: DateProvider,
) : ViewModel() {
    private val month = dates.today().toMonth()
    val state: StateFlow<HomeUiState> = combine(
        accountRepository.observe(),
        txnRepository.observeAll(),
        txnRepository.observeRecent(5),
    ) { accounts, txns, recent ->
        HomeUiState(
            loading = false,
            balance = LedgerEngine.balances(accounts, txns).total,
            month = LedgerEngine.monthSummary(txns, month),
            recent = recent,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), HomeUiState())
}

@Composable
fun HomeScreen(onAdd: () -> Unit, viewModel: HomeViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    Scaffold(
        containerColor = GzColors.Canvas,
        floatingActionButton = {
            FloatingActionButton(onClick = onAdd) { Text("+", style = GzType.Title) }
        },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                Spacer(Modifier.height(16.dp))
                Text("首页", style = GzType.Title)
                Spacer(Modifier.height(12.dp))
                GzCard {
                    Text("可用资金总余额", style = GzType.Label, color = GzColors.Muted)
                    GzAmountText(state.balance)
                    state.month?.let {
                        Spacer(Modifier.height(8.dp))
                        Text("本月已收 ${it.income.yuan()} · 已支 ${it.expense.yuan()}", style = GzType.Caption, color = GzColors.Muted)
                    }
                }
            }
            item {
                GzSectionHeader("最近流水", "查看全部")
            }
            items(state.recent, key = { it.id }) { txn ->
                GzRow(
                    title = txn.type.name + " · " + txn.amount.yuan(),
                    subtitle = txn.occurredOn.toString(),
                    trailing = if (txn.settleState.name == "SETTLED") "已结清" else "未结清",
                )
            }
            if (state.recent.isEmpty() && !state.loading) {
                item { GzEmptyState("还没有流水", "记下第一笔，余额会自动算出来。", "记一笔", onAdd) }
            }
            item { Spacer(Modifier.height(88.dp)) }
        }
    }
}

