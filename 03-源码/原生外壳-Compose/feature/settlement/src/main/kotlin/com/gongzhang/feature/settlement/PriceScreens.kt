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
import com.gongzhang.core.data.PriceRepository
import com.gongzhang.core.designsystem.*
import com.gongzhang.core.domain.PriceBook
import com.gongzhang.core.domain.PriceItem
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import javax.inject.Inject

@HiltViewModel
class PriceBookViewModel @Inject constructor(repo: PriceRepository) : ViewModel() {
    val books: StateFlow<List<PriceBook>> =
        repo.observeBooks().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
}

@Composable
fun PriceBookScreen(onOpen: (String) -> Unit, onBack: () -> Unit, viewModel: PriceBookViewModel = hiltViewModel()) {
    val books by viewModel.books.collectAsState()
    Scaffold(
        containerColor = GzColors.Canvas,
        topBar = {
            TopAppBar(
                title = { Text("单价体系", style = GzType.Title) },
                navigationIcon = { TextButton(onClick = onBack) { Text("返回") } },
            )
        },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            items(books, key = { it.id }) { b ->
                GzCard(Modifier.padding(vertical = 6.dp)) {
                    Text(b.name, style = GzType.CardTitle)
                    Text(if (b.isDefault) "默认价目本" else "价目本", style = GzType.Caption, color = GzColors.Muted)
                    TextButton(onClick = { onOpen(b.id) }) { Text("查看条目") }
                }
            }
            if (books.isEmpty()) item { GzEmptyState("还没有价目本", "在对象详情里新建单价本。") }
            item { Spacer(Modifier.height(80.dp)) }
        }
    }
}

@HiltViewModel
class PriceItemsViewModel @Inject constructor(
    repo: PriceRepository,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {
    private val bookId: String = savedStateHandle.get<String>("bookId").orEmpty()
    val items: StateFlow<List<PriceItem>> =
        repo.observeItems(bookId).stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
}

@Composable
fun PriceItemsScreen(onBack: () -> Unit, viewModel: PriceItemsViewModel = hiltViewModel()) {
    val items by viewModel.items.collectAsState()
    Scaffold(
        containerColor = GzColors.Canvas,
        topBar = {
            TopAppBar(
                title = { Text("单价条目", style = GzType.Title) },
                navigationIcon = { TextButton(onClick = onBack) { Text("返回") } },
            )
        },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).padding(horizontal = 16.dp)) {
            items(items, key = { it.id }) { i ->
                GzRow(
                    title = "${i.zone} · ${i.name}",
                    subtitle = "按 ${i.unit} 计价",
                    trailing = i.unitPrice.yuan(),
                )
            }
            if (items.isEmpty()) item { GzEmptyState("还没有条目", "从常用做法里添加，或手动新建。") }
            item { Spacer(Modifier.height(80.dp)) }
        }
    }
}
