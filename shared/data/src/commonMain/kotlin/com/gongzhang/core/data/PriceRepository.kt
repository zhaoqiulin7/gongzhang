package com.gongzhang.core.data

import com.gongzhang.core.database.PriceBook as BookEntity
import com.gongzhang.core.database.PriceDao
import com.gongzhang.core.database.PriceItem as ItemEntity
import com.gongzhang.core.domain.PriceBook
import com.gongzhang.core.domain.PriceItem
import com.gongzhang.core.model.Money
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

class PriceRepository(private val dao: PriceDao) {
    fun observeBooks(): Flow<List<PriceBook>> = dao.observeAllBooks().map { list ->
        list.map { PriceBook(it.id, it.partyId, it.name, it.isDefault == 1L) }
    }

    fun observeItems(bookId: String): Flow<List<PriceItem>> = dao.observeItems(bookId).map { list ->
        list.map {
            PriceItem(
                id = it.id, bookId = it.bookId, zone = it.zoneHint.orEmpty(), name = it.name,
                unit = it.unit, unitPrice = Money(it.unitPriceCents), sort = it.sort.toInt(),
            )
        }
    }
}