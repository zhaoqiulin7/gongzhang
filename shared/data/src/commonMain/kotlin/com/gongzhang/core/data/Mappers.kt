package com.gongzhang.core.data

import com.gongzhang.core.database.Account as AccountEntity
import com.gongzhang.core.database.Txn as TxnEntity
import com.gongzhang.core.model.*

fun AccountEntity.toDomain() = Account(
    id = id,
    name = name,
    kind = kind,
    opening = Money(openingCents),
    closed = closedAt != null,
)

fun TxnEntity.toDomain() = Txn(
    id = id,
    type = when (type) {
        "INCOME" -> TxnType.INCOME
        "TRANSFER" -> TxnType.TRANSFER
        else -> TxnType.EXPENSE
    },
    amount = Money(amountCents),
    occurredOn = GzDate.parse(occurredOn),
    categoryId = categoryId,
    accountId = accountId,
    toAccountId = toAccountId,
    projectId = projectId,
    projectNodeId = projectNodeId,
    partyId = partyId,
    settlementId = settlementId,
    countedInBalance = countedInBalance == 1L,
    settleState = if (settleState == "SETTLED") SettleState.SETTLED else SettleState.UNSETTLED,
    dueOn = dueOn?.let(GzDate::parse),
    deleted = deletedAt != null,
)

fun Txn.toEntity(now: String): TxnEntity {
    val day = occurredOn.toString().replace("-", "")
    return TxnEntity(
        id = id,
        serialNo = "TX-$day-" + id.takeLast(4).uppercase(),
        type = type.name,
        amountCents = amount.cents,
        occurredOn = occurredOn.toString(),
        categoryId = categoryId,
        projectId = projectId,
        projectNodeId = projectNodeId,
        partyId = partyId,
        accountId = accountId,
        toAccountId = toAccountId,
        settlementId = settlementId,
        note = null,
        countedInBalance = if (countedInBalance) 1L else 0L,
        settleState = settleState.name,
        settledOn = if (settleState == SettleState.SETTLED) occurredOn.toString() else null,
        reviewState = "NORMAL",
        dueOn = dueOn?.toString(),
        handlerName = null,
        source = "MANUAL",
        createdAt = now,
        updatedAt = now,
        deletedAt = null,
        rev = 1L,
    )
}
