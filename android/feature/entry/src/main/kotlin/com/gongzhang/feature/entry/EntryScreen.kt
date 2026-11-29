package com.gongzhang.feature.entry

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.gongzhang.core.data.AccountRepository
import com.gongzhang.core.data.TxnRepository
import com.gongzhang.core.designsystem.*
import com.gongzhang.core.domain.TxnValidator
import com.gongzhang.core.model.GzDate
import com.gongzhang.core.model.Money
import com.gongzhang.core.model.SettleState
import com.gongzhang.core.model.Txn
import com.gongzhang.core.model.TxnType
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import com.gongzhang.core.data.DateProvider
import java.util.UUID
import javax.inject.Inject

data class EntryUiState(
    val amount: String = "",
    val dueOn: String = today(java.time.Clock.systemDefaultZone()).toString(),
    val note: String = "",
    val accountId: String = "",
    val error: String? = null,
    val saving: Boolean = false,
)

@HiltViewModel
class EntryViewModel @Inject constructor(
    private val accountRepository: AccountRepository,
    private val txnRepository: TxnRepository,
    private val dates: DateProvider,
) : ViewModel() {
    private val _state = MutableStateFlow(EntryUiState(dueOn = dates.today().toString()))
    val state: StateFlow<EntryUiState> = _state.asStateFlow()

    fun setAmount(v: String) { _state.value = _state.value.copy(amount = v.filter { it.isDigit() || it == '.' }) }
    fun setDue(v: String) { _state.value = _state.value.copy(dueOn = v) }
    fun setNote(v: String) { _state.value = _state.value.copy(note = v) }

    fun save(onSaved: () -> Unit) {
        val s = _state.value
        val cents = runCatching { Money.yuan(s.amount).cents }.getOrElse { 0L }
        val due = runCatching { GzDate.parse(s.dueOn) }.getOrNull()
        val txn = Txn(
            id = UUID.randomUUID().toString(),
            type = TxnType.EXPENSE,
            amount = Money(cents),
            occurredOn = dates.today(),
            categoryId = "c1",
            accountId = s.accountId.ifBlank { "a1" },
            dueOn = due,
        )
        val errors = TxnValidator.validate(txn)
        if (errors.isNotEmpty()) {
            _state.value = s.copy(error = errors.first())
            return
        }
        viewModelScope.launch {
            _state.value = s.copy(saving = true, error = null)
            txnRepository.save(txn)
            _state.value = _state.value.copy(saving = false, amount = "", note = "")
            onSaved()
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EntryScreen(onBack: () -> Unit, viewModel: EntryViewModel = hiltViewModel()) {
    val state by androidx.lifecycle.compose.collectAsStateWithLifecycle(viewModel.state)
    Scaffold(
        containerColor = GzColors.Canvas,
        topBar = { TopAppBar(title = { Text("记一笔", style = GzType.Title) }) },
    ) { padding ->
        Column(Modifier.padding(padding).padding(16.dp).verticalScroll(rememberScrollState())) {
            GzCard {
                Text("金额", style = GzType.Label, color = GzColors.Muted)
                Text(
                    if (state.amount.isBlank()) "¥0.00" else "¥" + state.amount,
                    style = GzType.AmountHero,
                )
            }
            Spacer(Modifier.height(12.dp))
            GzCard {
                OutlinedTextField(
                    value = state.dueOn,
                    onValueChange = viewModel::setDue,
                    label = { Text("约定结算日（必填）") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = state.note,
                    onValueChange = viewModel::setNote,
                    label = { Text("备注") },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            state.error?.let {
                Spacer(Modifier.height(8.dp))
                Text(it, color = GzColors.Accent, style = GzType.Caption)
            }
            Spacer(Modifier.height(12.dp))
            GzNumberPad(onKey = { viewModel.setAmount(state.amount + it) }, onBackspace = {
                viewModel.setAmount(state.amount.dropLast(1))
            })
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = { viewModel.save(onBack) },
                enabled = !state.saving,
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) { Text(if (state.saving) "保存中…" else "保存") }
        }
    }
}
