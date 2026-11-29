package com.gongzhang.core.domain

import com.gongzhang.core.model.GzDate
import com.gongzhang.core.model.Money
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ProjectFactoryTest {

    private fun d(s: String) = GzDate.parse(s)

    private fun draft(
        name: String = "保利天悦 12-201",
        contract: Long = 38_000_000,
        start: String = "2025-04-10",
        end: String = "2025-07-15",
        names: List<String> = listOf("拆除", "水电", "泥瓦", "油漆", "竣工"),
        ratios: List<Int> = listOf(1500, 2500, 3000, 2000, 1000),
    ) = ProjectDraft(
        name = name,
        contract = Money(contract),
        startOn = d(start),
        endOn = d(end),
        nodeNames = names,
        ratiosBp = ratios,
        nodeDueDates = names.indices.map { d("2025-05-0${it + 1}") },
    )

    @Test fun `35 合法草稿生成五个节点且合计等于合同额`() {
        val r = ProjectFactory.create(draft(), "pj9", "GZ-2025-09")
        assertTrue(r is ProjectCreation.Ok)
        val ok = r as ProjectCreation.Ok
        assertEquals(5, ok.nodes.size)
        assertEquals(38_000_000, ok.nodes.sumOf { it.amount.cents })
        assertEquals("pj9-n1", ok.nodes.first().id)
    }

    @Test fun `36 名称为空被拒`() {
        val r = ProjectFactory.create(draft(name = " "), "pj9", "GZ-2025-09")
        assertTrue((r as ProjectCreation.Invalid).errors.contains("项目名称必填"))
    }

    @Test fun `37 合同额为零与比例不足被拒`() {
        val zero = ProjectFactory.create(draft(contract = 0), "pj9", "GZ-2025-09") as ProjectCreation.Invalid
        assertTrue(zero.errors.contains("合同额必须大于 0"))

        val bad = ProjectFactory.create(draft(ratios = listOf(1500, 2500, 3000, 2000, 900)), "pj9", "GZ-2025-09") as ProjectCreation.Invalid
        assertTrue(bad.errors.contains("节点比例合计必须为 100%"))
    }

    @Test fun `38 结束日期早于开始被拒`() {
        val r = ProjectFactory.create(draft(start = "2025-07-15", end = "2025-04-10"), "pj9", "GZ-2025-09")
        assertTrue((r as ProjectCreation.Invalid).errors.contains("结束日期不能早于开始日期"))
    }
}
