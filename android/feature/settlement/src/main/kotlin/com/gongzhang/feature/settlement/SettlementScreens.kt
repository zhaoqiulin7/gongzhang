@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.gongzhang.feature.settlement

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.gongzhang.core.data.SettlementRepository
import com.gongzhang.core.data.SettlementSummary
import com.gongzhang.core.designsystem.*
import com.gongzhang.core.domain.PaymentOutcome
import com.gongzhang.core.domain.Settlement
import com.gongzhang.core.model.Money
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class SettlementListViewModel @Inject constructor(repo: SettlementRepository) : ViewModel() {
    val state: StateFlow<List<SettlementSummary>> =
        repo.observeAll().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
}

@Composable
fun SettlementListScreen(onOpen: (String) -> Unit, onPriceBooks: () -> Unit = {}, viewModel: SettlementListViewModel = hiltViewModel()) {
    val list by viewModel.state.collectAsState()
    Scaffold(containerColor = GzColors.Canvas) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                Spacer(Modifier.height(16.dp))
                Text("结算单", style = GzType.Title)
                TextButton(onClick = onPriceBooks) { Text("单价体系") }
                Spacer(Modifier.height(8.dp))
            }
            items(list, key = { it.id }) { s ->
                GzCard(Modifier.padding(vertical = 6.dp)) {
                    Text(s.title, style = GzType.CardTitle)
                    Spacer(Modifier.height(4.dp))
                    Text("建单 ${s.issuedOn ?: "-"} · ${s.status.name}", style = GzType.Caption, color = GzColors.Muted)
                    Spacer(Modifier.height(8.dp))
                    Text("合计 ${s.total.yuan()}", style = GzType.Label)
                    Spacer(Modifier.height(8.dp))
                    TextButton(onClick = { onOpen(s.id) }) { Text("查看明细") }
                }
            }
            if (list.isEmpty()) item { GzEmptyState("还没有结算单", "在项目详情里新建结算单后会出现在这里。") }
            item { Spacer(Modifier.height(80.dp)) }
        }
    }
}

data class SettlementDetailState(
    val settlement: Settlement? = null,
    val paying: Boolean = false,
    val message: String? = null,
)

@HiltViewModel
class SettlementDetailViewModel @Inject constructor(
    private val repo: SettlementRepository,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {
    private val id: String = savedStateHandle.get<String>("id").orEmpty()
    private val _extra = MutableStateFlow(SettlementDetailState())
    val state: StateFlow<SettlementDetailState> = combine(repo.observeDetail(id), _extra) { s, extra ->
        extra.copy(settlement = s)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), SettlementDetailState())

    fun pay() {
        viewModelScope.launch {
            _extra.value = _extra.value.copy(paying = true, message = null)
            val r = repo.payRemaining(id)
            _extra.value = _extra.value.copy(
                paying = false,
                message = if (r is PaymentOutcome.Rejected) r.reason else "已付清，流水已生成",
            )
        }
    }
}

@Composable
fun SettlementDetailScreen(onBack: () -> Unit, viewModel: SettlementDetailViewModel = hiltViewModel()) {
    val s by viewModel.state.collectAsState()
    val detail = s.settlement
    Scaffold(
        containerColor = GzColors.Canvas,
        topBar = {
            TopAppBar(
                title = { Text(detail?.title ?: "结算单", style = GzType.Title) },
                navigationIcon = { TextButton(onClick = onBack) { Text("返回") } },
            )
        },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            item {
                Spacer(Modifier.height(8.dp))
                GzCard {
                    GzAmountText(detail?.total ?: com.gongzhang.core.model.Money.ZERO)
                    Text(
                        "已付 ${detail?.paid?.yuan() ?: "-"} · 未付 ${detail?.unpaid?.yuan() ?: "-"}",
                        style = GzType.Caption, color = GzColors.Muted,
                    )
                    Text("共 ${detail?.lines?.size ?: 0} 项", style = GzType.Caption, color = GzColors.Muted)
                }
            }
            item { GzSectionHeader("明细") }
            items(detail?.lines ?: emptyList()) { line ->
                GzRow(
                    title = "${line.zone.ifBlank { "其他" }} · ${line.name}",
                    subtitle = "${line.qtyMilli / 1000.0} ${line.unit} × ${Money(line.unitPriceCents).yuan()}",
                    trailing = line.amount.yuan(),
                )
            }
            item {
                Spacer(Modifier.height(16.dp))
                s.message?.let { Text(it, style = GzType.Caption, color = GzColors.Muted); Spacer(Modifier.height(8.dp)) }
                Button(
                    onClick = viewModel::pay,
                    enabled = detail != null && detail.unpaid.cents > 0 && !s.paying,
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                ) { Text(if (s.paying) "付款中…" else "付清剩余 ${detail?.unpaid?.yuan() ?: ""}") }
                Spacer(Modifier.height(80.dp))
            }
        }
    }
}
