@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.gongzhang.feature.master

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
import com.gongzhang.android.core.data.AppSettings
import com.gongzhang.android.core.data.SettingsStore
import com.gongzhang.core.designsystem.*
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.StateFlow
import javax.inject.Inject

@HiltViewModel
class SettingsViewModel @Inject constructor(private val store: SettingsStore) : ViewModel() {
    val state: StateFlow<AppSettings> = store.state
    fun setStrongLight(v: Boolean) = store.setStrongLight(v)
    fun setHideAmount(v: Boolean) = store.setHideAmount(v)
    fun setReminders(v: Boolean) = store.setReminders(v)
    fun setUnlock(v: Boolean) = store.setUnlock(v)
    fun setLockMode(v: String) = store.setLockMode(v)
    fun setLockAppEnabled(v: Boolean) = store.setLockAppEnabled(v)
}

@Composable
fun SettingsScreen(onBack: () -> Unit, viewModel: SettingsViewModel = hiltViewModel()) {
    val s by viewModel.state.collectAsState()

    Scaffold(
        containerColor = GzColors.Canvas,
        topBar = {
            TopAppBar(
                title = { Text("设置", style = GzType.Title) },
                navigationIcon = { TextButton(onClick = onBack) { Text("返回") } },
            )
        },
    ) { padding ->
        Column(Modifier.padding(padding).padding(16.dp).verticalScroll(rememberScrollState())) {
            GzSectionHeader("显示")
            GzCard {
                SwitchRow("强光模式", "户外阳光下加深对比，不改布局", s.strongLight) { viewModel.setStrongLight(it) }
                SwitchRow("金额默认隐藏", "打开后首页金额显示为 ****", s.hideAmount) { viewModel.setHideAmount(it) }
            }
            Spacer(Modifier.height(12.dp))
            GzSectionHeader("提醒")
            GzCard {
                SwitchRow("到期与逾期提醒", "约定结算日当天与逾期时提醒", s.reminders) { viewModel.setReminders(it) }
            }
            Spacer(Modifier.height(12.dp))
            GzSectionHeader("安全")
            GzCard {
                /* GZ-RB-027：文案与 WebView 交付版对齐——默认走手机系统锁屏 */
                SwitchRow("账本锁屏", "打开 App 时验证身份，默认用手机系统锁屏", s.unlock) { viewModel.setUnlock(it) }
                GzRow(
                    "验证方式",
                    when (s.lockMode) {
                        "APP" -> "仅账本密码"
                        "BOTH" -> "系统锁屏 + 账本密码"
                        else -> "系统锁屏（指纹、面容、图案、密码）"
                    },
                    when (s.lockMode) {
                        "APP" -> "仅账本密码"
                        "BOTH" -> "两者皆可"
                        else -> "系统锁屏"
                    },
                )
                GzRow("账本密码", if (s.lockAppEnabled) "已设置，可修改" else "未设置；系统锁屏不可用时可用它解锁", if (s.lockAppEnabled) "修改" else "设置")
                GzRow("回收站保留", "删除后 30 天内可恢复", "30 天")
                GzRow("快照保留", "本地最多 7 份", "7 份")
            }
            Spacer(Modifier.height(12.dp))
            GzSectionHeader("关于")
            GzCard {
                GzRow("关于工账", "版本 1.0.0 · 本地优先", "查看")
                GzRow("隐私政策", "数据只存在本机，云备份可选", "查看")
            }
            Spacer(Modifier.height(80.dp))
        }
    }
}

@Composable
private fun SwitchRow(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 10.dp),
        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = GzType.Label)
            Text(subtitle, style = GzType.Caption, color = GzColors.Muted)
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}
