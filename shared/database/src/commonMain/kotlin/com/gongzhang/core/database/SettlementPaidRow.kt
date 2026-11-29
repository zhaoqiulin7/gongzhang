package com.gongzhang.core.database

import androidx.room.Embedded

data class SettlementPaidRow(
    @Embedded val settlement: Settlement,
    val paidCents: Long,
)