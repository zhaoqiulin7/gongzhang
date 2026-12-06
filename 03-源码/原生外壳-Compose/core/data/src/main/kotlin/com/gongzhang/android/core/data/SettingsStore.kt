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
    val unlock: Boolean = false,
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

    private fun write(block: android.content.SharedPreferences.Editor.() -> Unit) {
        prefs.edit().apply(block).apply()
        _state.value = read()
    }

    private fun read() = AppSettings(
        strongLight = prefs.getBoolean("strongLight", false),
        hideAmount = prefs.getBoolean("hideAmount", false),
        reminders = prefs.getBoolean("reminders", true),
        unlock = prefs.getBoolean("unlock", false),
    )
}
