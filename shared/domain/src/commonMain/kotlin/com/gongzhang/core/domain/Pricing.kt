package com.gongzhang.core.domain

import com.gongzhang.core.model.Money

/** 单价库：一个往来对象一本，按区域 + 名称取价。 */
data class PriceBook(
    val id: String,
    val partyId: String,
    val name: String,
    val isDefault: Boolean = false,
)

data class PriceItem(
    val id: String,
    val bookId: String,
    val zone: String,
    val name: String,
    val unit: String,
    val unitPrice: Money,
    val sort: Int = 0,
)

object Pricing {
    /**
     * 行金额 = 数量（千分位）× 单价（分）/ 1000，四舍五入到分。
     * 例：12.5 ㎡ × ¥65.00 = ¥812.50。
     */
    fun lineAmount(qtyMilli: Long, unitPriceCents: Long): Long {
        require(qtyMilli >= 0) { "数量不能为负" }
        require(unitPriceCents >= 0) { "单价不能为负" }
        val product = qtyMilli * unitPriceCents
        return (product + 500) / 1000
    }

    fun resolve(items: List<PriceItem>, zone: String, name: String): PriceItem? =
        items.firstOrNull { it.zone == zone && it.name == name }
            ?: items.firstOrNull { it.name == name }

    fun booksOf(books: List<PriceBook>, partyId: String): List<PriceBook> =
        books.filter { it.partyId == partyId }.sortedByDescending { it.isDefault }
}
