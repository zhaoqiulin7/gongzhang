package com.gongzhang.feature.master

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.gongzhang.core.data.AccountWithBalance
import com.gongzhang.core.data.MasterCounts
import com.gongzhang.core.data.MasterRepository
import com.gongzhang.core.designsystem.*
import com.gongzhang.core.domain.LedgerEngine
import com.gongzhang.core.model.Money
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

data class MasterState(
    val accounts: List<AccountWithBalance> = emptyList(),
    val counts: MasterCounts = MasterCounts(0, 0, 0),
    val total: Money = Money.ZERO,
)

@HiltViewModel
class MasterViewModel @Inject constructor(
    private val repo: MasterRepository,
) : ViewModel() {
    private val counts = MutableStateFlow(MasterCounts(0, 0, 0))

    val state: StateFlow<MasterState> = combine(repo.observeAccounts(), counts) { accounts, c ->
        val total = accounts.sumOf { it.balance.cents }
        MasterState(accounts, c, Money(total))
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), MasterState())

    init {
        viewModelScope.launch { counts.value = repo.counts() }
    }
}

@Composable
fun MasterScreen(onData: () -> Unit = {}, onSettings: () -> Unit = {}, viewModel: MasterViewModel = hiltViewModel()) {
    val s by viewModel.state.collectAsState()
    Scaffold(containerColor = GzColors.Canvas) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                Spacer(Modifier.height(16.dp))
                Text("我的", style = GzType.Title)
                Spacer(Modifier.height(8.dp))
                GzCard {
                    Text("账户总余额", style = GzType.Caption, color = GzColors.Muted)
                    GzAmountText(s.total)
                    Text("${s.accounts.size} 个账户（含已注销）", style = GzType.Caption, color = GzColors.Muted)
                }
            }
            item { GzSectionHeader("结算账户") }
            items(s.accounts, key = { it.account.id }) { a ->
                GzRow(
                    title = a.account.name + if (a.account.closed) "（已注销）" else "",
                    subtitle = a.account.kind,
                    trailing = a.balance.yuan(),
                )
            }
            item { GzSectionHeader("设置") }
            item { GzRow("设置与提醒", "显示、提醒、安全、关于", "进入", onClick = onSettings) }
            item { GzSectionHeader("数据") }
            item { GzRow("数据与备份", "导出 CSV / 备份 / 快照 / 回收站", "进入", onClick = onData) }
            item { GzSectionHeader("档案") }
            item {
                GzRow("往来对象", "工人 / 班组 / 供应商 / 业主", "${s.counts.parties} 个")
                GzRow("收支分类", "支出 8 / 收入 4 / 调账 2", "${s.counts.categories} 个")
                GzRow("工种库", "拆除 / 水电 / 泥瓦 / 木工 / 油漆 / 安装", "${s.counts.trades} 个")
            }
            item { Spacer(Modifier.height(80.dp)) }
        }
    }
}
