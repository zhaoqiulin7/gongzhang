package com.gongzhang.core.domain

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** 用真实 47 行夹具回归结算单合计。 */
class SettlementFixtureTest {
    @Test
    fun `47 行明细合计等于 23474_15`() {
        val path = System.getProperty("fixture.path")
            ?: error("缺少 -Dfixture.path")
        val text = File(path).readText(Charsets.UTF_8)
        val blocks = Regex("\\{[^{}]*\"qty_milli\"[^{}]*\\}").findAll(text).toList()
        assertEquals(47, blocks.size)

        var sum = 0L
        val zones = mutableSetOf<String>()
        blocks.forEach { m ->
            val o = m.value
            fun num(key: String) = Regex("\"$key\"\\s*:\\s*(\\d+)").find(o)!!.groupValues[1].toLong()
            val qty = num("qty_milli")
            val price = num("unit_price_cents")
            val amount = num("amount_cents")
            assertEquals("行 $o", amount, Pricing.lineAmount(qty, price))
            Regex("\"zone\"\\s*:\\s*\"([^\"]+)\"").find(o)?.groupValues?.get(1)?.let(zones::add)
            sum += amount
        }
        assertEquals(2_347_415, sum)
        if (zones.isNotEmpty()) assertEquals(7, zones.size)
    }
}
