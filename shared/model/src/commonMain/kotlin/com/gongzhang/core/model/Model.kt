package com.gongzhang.core.model

enum class TxnType { EXPENSE, INCOME, TRANSFER }
enum class SettleState { UNSETTLED, SETTLED }
enum class ProjectStatus { ACTIVE, DONE, CLOSED }

/** 金额一律用「分」的整数表示，禁止浮点。 */
@JvmInline
value class Money(val cents: Long) : Comparable<Money> {
    operator fun plus(other: Money) = Money(cents + other.cents)
    operator fun minus(other: Money) = Money(cents - other.cents)
    override fun compareTo(other: Money): Int = cents.compareTo(other.cents)
    fun isZero(): Boolean = cents == 0L
    fun isNegative(): Boolean = cents < 0

    /** 1,234.56 */
    fun plain(): String {
        val abs = kotlin.math.abs(cents)
        val int = abs / 100
        val dec = abs % 100
        val grouped = int.toString().reversed().chunked(3).joinToString(",").reversed()
        return (if (cents < 0) "-" else "") + grouped + "." + dec.toString().padStart(2, '0')
    }

    fun yuan(): String = "¥" + plain()

    companion object {
        val ZERO = Money(0)

        /** 999,999,999.99 */
        val MAX = Money(99_999_999_999L)

        /** 从元字符串解析，最多两位小数；不经过浮点。 */
        fun yuan(v: String): Money {
            val s = v.trim()
            require(s.isNotEmpty()) { "金额为空" }
            val parts = s.split(".")
            require(parts.size <= 2 && parts.all { it.all(Char::isDigit) }) { "金额格式错误" }
            val int = parts[0].ifEmpty { "0" }.toLong()
            val frac = (parts.getOrNull(1) ?: "").padEnd(2, '0')
            require((parts.getOrNull(1) ?: "").length <= 2) { "金额最多两位小数" }
            return Money(int * 100 + frac.toLong())
        }

        /** 比例保留 4 位，返回 0..1 的 Double；分母为 0 返回 null。 */
        fun ratio(part: Money, whole: Money): Double? =
            if (whole.cents == 0L) null else part.cents.toDouble() / whole.cents.toDouble()
    }
}

data class Account(
    val id: String,
    val name: String,
    val kind: String,
    val opening: Money,
    val closed: Boolean = false,
)

data class Project(
    val id: String,
    val code: String,
    val name: String,
    val contract: Money,
    val status: ProjectStatus,
)

data class ProjectNode(
    val id: String,
    val projectId: String,
    val seq: Int,
    val name: String,
    val amount: Money,
    val dueOn: GzDate?,
)

data class Txn(
    val id: String,
    val type: TxnType,
    val amount: Money,
    val occurredOn: GzDate,
    val categoryId: String,
    val accountId: String,
    val toAccountId: String? = null,
    val projectId: String? = null,
    val projectNodeId: String? = null,
    val partyId: String? = null,
    val settlementId: String? = null,
    val countedInBalance: Boolean = true,
    val settleState: SettleState = SettleState.UNSETTLED,
    val dueOn: GzDate? = null,
    val deleted: Boolean = false,
) {
    val alive: Boolean get() = !deleted
}

data class MonthSummary(val month: GzMonth, val income: Money, val expense: Money) {
    val net: Money get() = income - expense
}

data class ProjectPnl(
    val projectId: String,
    val contract: Money,
    val income: Money,
    val expense: Money,
    val gross: Money,
    val marginRate: Double?,
    val unreceived: Money,
    val cashNet: Money,
)

data class BalanceSheet(
    val accounts: Map<String, Money>,
    val total: Money,
)
