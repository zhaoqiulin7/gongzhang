package com.gongzhang.android.core.data

import android.content.Context
import com.gongzhang.core.data.TxnRepository
import com.gongzhang.core.export.CsvWriter
import com.gongzhang.core.export.ExportNaming
import com.gongzhang.core.export.SheetColumn
import com.gongzhang.core.export.SheetSpec
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ExportService @Inject constructor(
    @ApplicationContext private val context: Context,
    private val txnRepository: TxnRepository,
    private val dates: com.gongzhang.core.data.DateProvider,
) {
    suspend fun exportCsv(): File = withContext(Dispatchers.IO) {
        val txns = txnRepository.observeAll().first()
        val spec = SheetSpec(
            name = "流水",
            columns = listOf(
                SheetColumn("date", "日期"),
                SheetColumn("type", "类型"),
                SheetColumn("amount", "金额", isMoney = true),
                SheetColumn("settle", "结清状态"),
                SheetColumn("project", "项目"),
            ),
            rows = txns.map { t ->
                mapOf(
                    "date" to t.occurredOn.toString(),
                    "type" to t.type.name,
                    "amount" to t.amount.plain(),
                    "settle" to t.settleState.name,
                    "project" to (t.projectId ?: ""),
                )
            },
        )
        val file = File(context.filesDir, ExportNaming.csvFile(dates.today()))
        file.writeText(CsvWriter.write(spec), Charsets.UTF_8)
        file
    }

    fun databaseSizeKb(): Long {
        val db = context.getDatabasePath("gongzhang.db")
        return if (db.exists()) db.length() / 1024 else 0
    }
}
