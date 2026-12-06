package com.gongzhang.core.data

import com.gongzhang.core.model.GzDate
import com.gongzhang.core.model.Txn

/** 平台无关的日期来源；Android 用系统时钟，iOS 用 Date()。 */
interface DateProvider {
    fun today(): GzDate
    fun nowIso(): String
}

/** UI 只依赖这些契约，不依赖 Room/文件系统。 */
interface TxnStore {
    suspend fun save(txn: Txn)
    suspend fun softDelete(id: String)
}

interface Exporter { fun suggestedFileName(now: GzDate): String }