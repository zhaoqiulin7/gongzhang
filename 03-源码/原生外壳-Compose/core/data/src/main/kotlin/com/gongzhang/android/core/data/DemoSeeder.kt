package com.gongzhang.android.core.data

import android.content.Context
import com.gongzhang.core.model.GzDate
import com.gongzhang.core.data.DateProvider
import com.gongzhang.core.database.*
import dagger.hilt.android.qualifiers.ApplicationContext
import org.json.JSONObject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import javax.inject.Inject
import javax.inject.Singleton

/** 首次启动写入演示账本，数值与 docs/architecture/schema/seed.json 对齐。 */
@Singleton
class DemoSeeder @Inject constructor(
    @ApplicationContext private val context: Context,
    private val accountDao: AccountDao,
    private val projectDao: ProjectDao,
    private val nodeDao: NodeDao,
    private val txnDao: TxnDao,
    private val settlementDao: SettlementDao,
    private val priceDao: PriceDao,
    private val categoryDao: CategoryDao,
    private val partyDao: PartyDao,
    private val tradeDao: TradeDao,
    private val dates: DateProvider,
) {
    suspend fun seedIfEmpty() = withContext(Dispatchers.IO) {
        if (accountDao.count() > 0) return@withContext
        val now = "2025-05-18T09:00:00+08:00"
        val today = dates.today()
        val monthShift = (today.year() * 12 + today.month()) - (2025 * 12 + 5)
        fun sd(s: String): String {
            val d = GzDate.parse(s)
            val total = d.year() * 12 + (d.month() - 1) + monthShift
            val y = total / 12
            val m = total % 12 + 1
            val day = minOf(d.day(), com.gongzhang.core.model.GzMonth.of(y, m).length())
            return GzDate.of(y, m, day).toString()
        }

        tradeDao.upsertAll(
            listOf("拆除", "水电", "泥瓦", "木工", "油漆", "安装").mapIndexed { i, n ->
                Trade("tr" + (i + 1), n, (i + 1).toLong(), 1)
            }
        )
        categoryDao.upsertAll(
            listOf(
                "c1" to ("OUT" to "工人工费"), "c2" to ("OUT" to "泥工辅材"),
                "c3" to ("OUT" to "五金电料"), "c4" to ("OUT" to "油漆涂料"),
                "c5" to ("OUT" to "木工材料"), "c6" to ("OUT" to "运输杂费"),
                "c7" to ("OUT" to "现场水电"), "c8" to ("OUT" to "其他支出"),
                "c9" to ("IN" to "工程进度款"), "c10" to ("IN" to "预付材料款"),
                "c11" to ("IN" to "结算尾款"), "c12" to ("IN" to "其他收入"),
                "c13" to ("TRANSFER" to "账户互转"), "c14" to ("TRANSFER" to "提备用金"),
            ).map { (id, v) ->
                Category(id, v.first, v.second, "tag", 0, 1, 1, null)
            }
        )
        partyDao.upsertAll(
            listOf(
                Party("p1", "WORKER", "木工老张", "138 0000 0001", "tr4", null, 1, now, now, null, 1),
                Party("p2", "WORKER", "泥工老李", "138 0000 0002", "tr3", null, 1, now, now, null, 1),
                Party("p3", "SUPPLIER", "金牌管业", "138 0000 0003", null, null, 1, now, now, null, 1),
                Party("p4", "SUPPLIER", "瓷砖东哥", "138 0000 0004", null, null, 1, now, now, null, 1),
                Party("p5", "OWNER", "业主王先生", "138 0000 0005", null, null, 1, now, now, null, 1),
                Party("p6", "OWNER", "业主李女士", "138 0000 0006", null, null, 1, now, now, null, 1),
                Party("p7", "WORKER", "泥工师傅", "138 0000 0007", "tr3", null, 1, now, now, null, 1),
            )
        )

        listOf(
            Account("a1", "建设银行卡", "BANK", 2_000_000, "2025-01-01", 1, null, now, now, null, 1),
            Account("a2", "微信零钱", "WECHAT", 1_287_755, "2025-01-01", 2, null, now, now, null, 1),
            Account("a3", "招商银行卡", "BANK", 1_500_000, "2025-01-01", 3, null, now, now, null, 1),
            Account("a4", "现金", "CASH", 0, "2025-01-01", 4, null, now, now, null, 1),
            Account("a5", "旧工资卡", "BANK", 0, "2025-01-01", 5, "2025-03-01", now, now, null, 1),
        ).forEach { accountDao.upsert(it) }

        data class P(val id: String, val code: String, val name: String, val contract: Long, val status: String)
        listOf(
            P("pj1", "GZ-2025-01", "保利天悦 12-201 雅苑全案", 38_000_000, "ACTIVE"),
            P("pj2", "GZ-2025-02", "绿城西溪诚园 5-802 现代极简", 26_000_000, "ACTIVE"),
            P("pj3", "GZ-2025-03", "万科星光耀 3-1401 旧房翻新", 14_500_000, "DONE"),
            P("pj4", "GZ-2024-12", "金地翡翠城 8-301 精装局改", 6_800_000, "CLOSED"),
        ).forEach {
            projectDao.upsert(
                Project(
                    id = it.id, code = it.code, name = it.name,
                    ownerName = null, ownerPhone = null, address = null, manager = "陈工长",
                    contractCents = it.contract, startOn = sd("2025-04-10"), durationDays = 75,
                    workdayMode = 0, plannedEndOn = sd("2025-07-15"), status = it.status,
                    archivedAt = null, note = null, createdAt = now, updatedAt = now, deletedAt = null, rev = 1,
                )
            )
        }

        data class N(val seq: Int, val name: String, val amount: Long, val due: String)
        listOf(
            N(1, "拆除与墙体砌筑", 5_700_000, "2025-04-22"),
            N(2, "水电开槽排管完工", 9_500_000, "2025-05-12"),
            N(3, "泥瓦铺贴与木作吊顶", 11_400_000, "2025-05-24"),
            N(4, "油漆乳胶漆涂刷", 7_600_000, "2025-06-20"),
            N(5, "设备安装与竣工验收", 3_800_000, "2025-07-15"),
        ).forEach {
            nodeDao.upsertAll(
                listOf(
                    ProjectNode(
                        id = "pj1-n${it.seq}", projectId = "pj1", seq = it.seq.toLong(),
                        name = it.name, ratioBp = 0, amountCents = it.amount, dueOn = sd(it.due),
                        state = "PENDING", completedOn = if (it.seq <= 2) sd(it.due) else null,
                    )
                )
            )
        }

        data class T(
            val id: String, val type: String, val amount: Long, val date: String,
            val account: String, val project: String? = null, val node: String? = null,
            val party: String? = null, val settle: String = "SETTLED", val due: String? = null,
        )
        val rows = listOf(
            T("t1", "EXPENSE", 530_000, "2025-05-18", "a2", "pj1", party = "p1", settle = "UNSETTLED", due = "2025-05-18"),
            T("t2", "INCOME", 4_200_000, "2025-05-18", "a1", "pj1", "pj1-n2", "p5", due = "2025-05-18"),
            T("t3", "EXPENSE", 285_000, "2025-05-18", "a1", "pj1", party = "p4", settle = "UNSETTLED", due = "2025-05-18"),
            T("t4", "EXPENSE", 460_000, "2025-05-17", "a3", "pj2", party = "p2", settle = "UNSETTLED", due = "2025-05-17"),
            T("t5", "TRANSFER", 1_500_000, "2025-05-17", "a1", settle = "SETTLED"),
            T("t6", "EXPENSE", 780_000, "2025-05-15", "a3", "pj1", party = "p3", settle = "UNSETTLED", due = "2025-05-15"),
            T("t7", "EXPENSE", 320_000, "2025-05-14", "a2", "pj2", due = "2025-05-14"),
            T("t8", "INCOME", 3_500_000, "2025-05-08", "a1", "pj2", party = "p6", due = "2025-05-08"),
            T("t9", "EXPENSE", 650_000, "2025-05-05", "a2", "pj1", due = "2025-05-05"),
            T("t10", "INCOME", 5_700_000, "2025-04-28", "a1", "pj1", "pj1-n1", "p5", due = "2025-04-22"),
            T("t11", "EXPENSE", 135_000, "2025-04-12", "a2", "pj1", due = "2025-04-12"),
            T("t16", "EXPENSE", 422_755, "2025-04-25", "a1", "pj1", party = "p7", due = "2025-04-25"),
            T("t12", "INCOME", 12_000_000, "2025-03-15", "a1", "pj3", due = "2025-03-15"),
            T("t13", "EXPENSE", 9_600_000, "2025-03-20", "a1", "pj3", due = "2025-03-20"),
            T("t14", "INCOME", 6_800_000, "2024-12-20", "a1", "pj4", due = "2024-12-20"),
            T("t15", "EXPENSE", 5_200_000, "2025-01-05", "a1", "pj4", due = "2025-01-05"),
        )
        rows.filter { it.id != "t16" }.forEach { r ->
            txnDao.insert(
                Txn(
                    id = r.id, serialNo = "TX-" + r.date.replace("-", "") + "-" + r.id.takeLast(4).uppercase(),
                    type = r.type, amountCents = r.amount, occurredOn = sd(r.date), categoryId = "c1",
                    projectId = r.project, projectNodeId = r.node, partyId = r.party,
                    accountId = r.account, toAccountId = if (r.type == "TRANSFER") "a2" else null,
                    settlementId = if (r.id == "t16") "st1" else null, note = null, countedInBalance = 1,
                    settleState = r.settle, settledOn = if (r.settle == "SETTLED") sd(r.date) else null,
                    reviewState = "NORMAL", dueOn = r.due?.let(::sd), handlerName = null, source = "SEED",
                    createdAt = now, updatedAt = now, deletedAt = null, rev = 1,
                )
            )
        }

        // 47 行泥工结算单（与 fixtures/settlement-mudong.json 同源）
        val json = JSONObject(context.assets.open("settlement-mudong.json").bufferedReader().use { it.readText() })
        val st = json.getJSONObject("settlement")
        settlementDao.upsert(
            Settlement(
                id = "st1", projectId = "pj1", partyId = "p7",
                title = st.getString("title"), subtotalCents = st.getLong("subtotal_cents"),
                adjustmentCents = 0, totalCents = st.getLong("total_cents"), status = "CONFIRMED",
                issuedOn = sd("2025-04-20"), note = null, createdAt = now, updatedAt = now, deletedAt = null, rev = 1,
            )
        )
        val lineArray = json.getJSONArray("lines")
        settlementDao.upsertLines(
            (0 until lineArray.length()).map { i ->
                val o = lineArray.getJSONObject(i)
                SettlementLine(
                    id = "st1-l" + (i + 1), settlementId = "st1", seq = (i + 1).toLong(),
                    zone = o.optString("zone").ifBlank { null }, name = o.getString("name"),
                    unit = o.optString("unit", "项"), qtyMilli = o.getLong("qty_milli"),
                    unitPriceCents = o.getLong("unit_price_cents"), amountCents = o.getLong("amount_cents"),
                    note = null, priceItemId = null,
                )
            }
        )

        // t16 依赖 st1，必须放在结算单之后
        txnDao.insert(
            Txn(
                id = "t16", serialNo = "TX-20250425-T016", type = "EXPENSE", amountCents = 422_755,
                occurredOn = sd("2025-04-25"), categoryId = "c1", projectId = "pj1", projectNodeId = null,
                partyId = "p7", accountId = "a1", toAccountId = null, settlementId = "st1", note = null,
                countedInBalance = 1, settleState = "SETTLED", settledOn = sd("2025-04-25"),
                reviewState = "NORMAL", dueOn = sd("2025-04-25"), handlerName = null, source = "SEED",
                createdAt = now, updatedAt = now, deletedAt = null, rev = 1,
            )
        )

        priceDao.upsertBook(
            PriceBook(
                id = "pb1", partyId = "p7", name = "泥工 2025 标准价", tradeId = "tr2",
                isDefault = 1, note = null, createdAt = now, updatedAt = now, deletedAt = null, rev = 1,
            )
        )
        data class PI(val id: String, val zone: String, val name: String, val unit: String, val price: Long)
        listOf(
            PI("pi1", "主卫", "60*120 地砖铺贴", "㎡", 6500),
            PI("pi2", "主卫", "60*120 墙砖铺贴", "㎡", 6500),
            PI("pi3", "主卫", "碰角", "m", 2500),
            PI("pi4", "主卫", "墙面归方找平", "㎡", 1500),
            PI("pi5", "主卫", "防水二次找平", "项", 10000),
            PI("pi6", "屋顶", "地砖拼花", "㎡", 5000),
            PI("pi7", "屋顶", "墙面砖铺贴", "㎡", 5000),
            PI("pi8", "屋顶", "地面找平", "㎡", 2000),
            PI("pi9", "屋顶", "楼梯踏步", "步", 10000),
            PI("pi10", "客餐厅", "地面 70*150 地砖铺贴", "㎡", 6500),
            PI("pi11", "客餐厅", "地暖保护垫层", "㎡", 1200),
            PI("pi12", "客餐厅", "地脚线", "m", 2000),
        ).forEachIndexed { index, item ->
            priceDao.upsertItems(
                listOf(
                    PriceItem(
                        id = item.id, bookId = "pb1", zoneHint = item.zone, name = item.name,
                        unit = item.unit, unitPriceCents = item.price, note = null,
                        sort = (index + 1).toLong(), active = 1,
                        createdAt = now, updatedAt = now, deletedAt = null, rev = 1,
                    )
                )
            )
        }
    }
}
