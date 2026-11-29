package com.gongzhang.core.model

/** 平台无关日期：epochDay，1900–2100 足够账本使用。 */
@JvmInline
value class GzDate(val epochDay: Long) : Comparable<GzDate> {
    fun plusDays(n: Long): GzDate = GzDate(epochDay + n)
    fun plusDays(n: Int): GzDate = GzDate(epochDay + n)

    /** 1=周一 … 7=周日 */
    fun dayOfWeek(): Int = (((epochDay + 3) % 7 + 7) % 7).toInt() + 1

    fun year(): Int = civil(epochDay).first
    fun month(): Int = civil(epochDay).second
    fun day(): Int = civil(epochDay).third

    fun toMonth(): GzMonth = GzMonth(year(), month())

    fun toIso(): String {
        val (y, m, d) = civil(epochDay)
        return y.toString().padStart(4, '0') + "-" + m.toString().padStart(2, '0') + "-" + d.toString().padStart(2, '0')
    }

    override fun toString(): String = toIso()
    override fun compareTo(other: GzDate): Int = epochDay.compareTo(other.epochDay)

    companion object {
        fun of(year: Int, month: Int, day: Int): GzDate {
            require(month in 1..12) { "月份越界" }
            require(day in 1..GzMonth.of(year, month).length()) { "日期越界" }
            return GzDate(daysFromCivil(year.toLong(), month.toLong(), day.toLong()))
        }

        fun parse(iso: String): GzDate {
            val p = iso.split("-")
            require(p.size == 3) { "日期格式应为 yyyy-MM-dd" }
            return of(p[0].toInt(), p[1].toInt(), p[2].toInt())
        }

        private fun daysFromCivil(y0: Long, m: Long, d: Long): Long {
            val y = if (m <= 2) y0 - 1 else y0
            val era = (if (y >= 0) y else y - 399) / 400
            val yoe = y - era * 400
            val mp = (m + 9) % 12
            val doy = (153 * mp + 2) / 5 + d - 1
            val doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
            return era * 146097 + doe - 719468
        }

        private fun civil(z0: Long): Triple<Int, Int, Int> {
            val z = z0 + 719468
            val era = (if (z >= 0) z else z - 146096) / 146097
            val doe = z - era * 146097
            val yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
            val y = yoe + era * 400
            val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
            val mp = (5 * doy + 2) / 153
            val d = doy - (153 * mp + 2) / 5 + 1
            val m = if (mp < 10) mp + 3 else mp - 9
            val yy = if (m <= 2) y + 1 else y
            return Triple(yy.toInt(), m.toInt(), d.toInt())
        }
    }
}

data class GzMonth(val year: Int, val month: Int) : Comparable<GzMonth> {
    init {
        require(month in 1..12) { "月份越界" }
    }

    fun length(): Int = when (month) {
        1, 3, 5, 7, 8, 10, 12 -> 31
        4, 6, 9, 11 -> 30
        else -> if (isLeap(year)) 29 else 28
    }

    fun atDay(day: Int): GzDate = GzDate.of(year, month, day)
    fun atEndOfMonth(): GzDate = atDay(length())

    override fun compareTo(other: GzMonth): Int =
        if (year != other.year) year.compareTo(other.year) else month.compareTo(other.month)

    override fun toString(): String = year.toString().padStart(4, '0') + "-" + month.toString().padStart(2, '0')

    companion object {
        fun of(year: Int, month: Int) = GzMonth(year, month)
        fun from(date: GzDate) = GzMonth(date.year(), date.month())
        private fun isLeap(y: Int) = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
    }
}
