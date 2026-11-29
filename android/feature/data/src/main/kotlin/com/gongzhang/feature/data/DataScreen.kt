@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.gongzhang.feature.data

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import com.gongzhang.android.core.data.BackupImportService
import com.gongzhang.android.core.data.BackupService
import com.gongzhang.android.core.data.ImportResult
import com.gongzhang.android.core.data.SnapshotService
import com.gongzhang.android.core.data.TrashItem
import com.gongzhang.core.database.Snapshot
import com.gongzhang.android.core.data.ExportService
import com.gongzhang.core.designsystem.*
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

data class DataUiState(
    val exporting: Boolean = false,
    val message: String? = null,
    val dbSizeKb: Long = 0,
)

@HiltViewModel
class DataViewModel @Inject constructor(
    private val exportService: ExportService,
    private val backupService: BackupService,
    private val snapshotService: SnapshotService,
    private val importService: BackupImportService,
) : ViewModel() {
    val snapshots: StateFlow<List<Snapshot>> =
        snapshotService.observeSnapshots().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
    val trash: StateFlow<List<TrashItem>> =
        snapshotService.observeTrash().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun createSnapshot() {
        viewModelScope.launch {
            runCatching { snapshotService.createSnapshot("手动快照") }
                .onSuccess { _state.value = _state.value.copy(message = "快照已创建") }
                .onFailure { _state.value = _state.value.copy(message = "快照失败：" + it.message) }
        }
    }

    fun restore(id: String) {
        viewModelScope.launch { snapshotService.restoreTxn(id) }
    }

    private val _state = MutableStateFlow(DataUiState(dbSizeKb = exportService.databaseSizeKb()))
    val state: StateFlow<DataUiState> = _state.asStateFlow()

    fun exportCsv() {
        viewModelScope.launch {
            _state.value = _state.value.copy(exporting = true, message = null)
            runCatching { exportService.exportCsv() }
                .onSuccess { _state.value = _state.value.copy(exporting = false, message = "已导出：" + it.name) }
                .onFailure { _state.value = _state.value.copy(exporting = false, message = "导出失败：" + it.message) }
        }
    }

    fun backup() {
        viewModelScope.launch {
            _state.value = _state.value.copy(exporting = true, message = null)
            runCatching { backupService.createBackup() }
                .onSuccess {
                    backupService.share(it)
                    _state.value = _state.value.copy(exporting = false, message = "已生成：" + it.name)
                }
                .onFailure { e -> _state.value = _state.value.copy(exporting = false, message = "备份失败：" + e.message) }
        }
    }

    fun import(uri: Uri) {
        viewModelScope.launch {
            _state.value = _state.value.copy(exporting = true, message = null)
            when (val r = importService.stage(uri)) {
                is ImportResult.Staged -> _state.value = _state.value.copy(exporting = false, message = "已导入，重启 App 后生效")
                is ImportResult.Rejected -> _state.value = _state.value.copy(exporting = false, message = r.reason)
            }
        }
    }

    fun refresh() { _state.value = _state.value.copy(dbSizeKb = exportService.databaseSizeKb()) }
}

@Composable
fun DataScreen(onBack: () -> Unit, viewModel: DataViewModel = hiltViewModel()) {
    val s by viewModel.state.collectAsState()
    LaunchedEffect(Unit) { viewModel.refresh() }
    Scaffold(
        containerColor = GzColors.Canvas,
        topBar = {
            TopAppBar(
                title = { Text("数据与备份", style = GzType.Title) },
                navigationIcon = { TextButton(onClick = onBack) { Text("返回") } },
            )
        },
    ) { padding ->
        Column(Modifier.padding(padding).padding(16.dp)) {
            GzCard {
                Text("导出账表", style = GzType.CardTitle)
                Text("默认导出 CSV（Excel 可打开），只读，不能用来恢复。", style = GzType.Caption, color = GzColors.Muted)
                Spacer(Modifier.height(12.dp))
                Button(onClick = viewModel::exportCsv, enabled = !s.exporting, modifier = Modifier.fillMaxWidth()) {
                    Text(if (s.exporting) "导出中…" else "导出 CSV")
                }
                s.message?.let {
                    Spacer(Modifier.height(8.dp))
                    Text(it, style = GzType.Caption, color = GzColors.Muted)
                }
            }
            Spacer(Modifier.height(12.dp))
            GzCard {
                Text("完整备份 / 导入", style = GzType.CardTitle)
                Text(".gzj 容器含数据库与 manifest，可发微信/QQ；恢复需重启替换数据库，暂未开放。", style = GzType.Caption, color = GzColors.Muted)
                Spacer(Modifier.height(8.dp))
                OutlinedButton(onClick = viewModel::backup, enabled = !s.exporting, modifier = Modifier.fillMaxWidth()) { Text("完整备份 .gzj") }
                Spacer(Modifier.height(8.dp))
                val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
                    if (uri != null) viewModel.import(uri)
                }
                OutlinedButton(
                    onClick = { picker.launch(arrayOf("application/octet-stream", "application/zip", "*/*")) },
                    enabled = !s.exporting,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("从备份导入 .gzj") }
            }
            Spacer(Modifier.height(12.dp))
            GzCard {
                Text("存储自检", style = GzType.CardTitle)
                GzRow("数据库大小", null, "${s.dbSizeKb} KB")
                GzRow("快照", "最多保留 7 份", "0 份")
                GzRow("回收站", "30 天内可恢复", "0 项")
            }
            Spacer(Modifier.height(12.dp))
            GzCard {
                Text("快照", style = GzType.CardTitle)
                Text("最多保留 7 份，用于误操作后回看。", style = GzType.Caption, color = GzColors.Muted)
                val snaps by viewModel.snapshots.collectAsState()
                snaps.take(5).forEach { GzRow(it.createdAt.take(19), it.kind, "${it.sizeBytes / 1024} KB") }
                if (snaps.isEmpty()) GzRow("还没有快照", null, "0 份")
                Spacer(Modifier.height(8.dp))
                OutlinedButton(onClick = viewModel::createSnapshot, modifier = Modifier.fillMaxWidth()) { Text("创建快照") }
            }
            Spacer(Modifier.height(12.dp))
            GzCard {
                Text("回收站", style = GzType.CardTitle)
                Text("删除的流水保留 30 天。", style = GzType.Caption, color = GzColors.Muted)
                val items by viewModel.trash.collectAsState()
                items.take(5).forEach { item ->
                    GzRow(item.date, item.amount.yuan(), "恢复", onClick = { viewModel.restore(item.id) })
                }
                if (items.isEmpty()) GzRow("回收站为空", null, "0 项")
            }
            Spacer(Modifier.height(80.dp))
        }
    }
}
