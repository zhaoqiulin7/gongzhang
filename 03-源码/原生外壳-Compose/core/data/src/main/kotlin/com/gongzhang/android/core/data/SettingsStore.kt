package com.gongzhang.android.core.data

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import javax.inject.Inject
import javax.inject.Singleton

data class AppSettings(
    val strongLight: Boolean = false,
    val hideAmount: Boolean = false,
    val reminders: Boolean = true,
    /** 账本锁屏总开关（对应 WebView 交付版 settings.lock）。 */
    val unlock: Boolean = false,
    /**
     * GZ-RB-027 锁屏验证方式：SYSTEM（系统锁屏，默认）/ APP（仅账本密码）/ BOTH（两者皆可）。
     * 与 WebView 交付版 settings.lockAuth.mode 同口径。
     */
    val lockMode: String = "SYSTEM",
    /** 是否已设置工账专属密码（原生线不存哈希，仅同步开关语义）。 */
    val lockAppEnabled: Boolean = false,
)

@Singleton
class SettingsStore @Inject constructor(@ApplicationContext context: Context) {
    private val prefs = context.getSharedPreferences("gongzhang_settings", Context.MODE_PRIVATE)
    private val _state = MutableStateFlow(read())
    val state: StateFlow<AppSettings> = _state.asStateFlow()

    fun setStrongLight(v: Boolean) = write { putBoolean("strongLight", v) }
    fun setHideAmount(v: Boolean) = write { putBoolean("hideAmount", v) }
    fun setReminders(v: Boolean) = write { putBoolean("reminders", v) }
    fun setUnlock(v: Boolean) = write { putBoolean("unlock", v) }

    /** GZ-RB-027：设置锁屏验证方式。取值 SYSTEM / APP / BOTH。 */
    fun setLockMode(v: String) = write { putString("lockMode", v) }

    /** GZ-RB-027：同步「是否已设置专属密码」标志（哈希仍由 WebView 交付版持有）。 */
    fun setLockAppEnabled(v: Boolean) = write { putBoolean("lockAppEnabled", v) }

    private fun write(block: android.content.SharedPreferences.Editor.() -> Unit) {
        prefs.edit().apply(block).apply()
        _state.value = read()
    }

    private fun read() = AppSettings(
        strongLight = prefs.getBoolean("strongLight", false),
        hideAmount = prefs.getBoolean("hideAmount", false),
        reminders = prefs.getBoolean("reminders", true),
        unlock = prefs.getBoolean("unlock", false),
        lockMode = prefs.getString("lockMode", "SYSTEM") ?: "SYSTEM",
        lockAppEnabled = prefs.getBoolean("lockAppEnabled", false),
    )
}
