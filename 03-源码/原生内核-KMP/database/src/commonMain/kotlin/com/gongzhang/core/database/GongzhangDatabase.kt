package com.gongzhang.core.database

import androidx.room.Database
import androidx.room.RoomDatabase

@Database(version = 1, exportSchema = true, entities = [
    Team::class,
    Profile::class,
    Trade::class,
    Party::class,
    Category::class,
    Account::class,
    Project::class,
    ProjectNode::class,
    Txn::class,
    Settlement::class,
    PriceBook::class,
    PriceItem::class,
    SettlementLine::class,
    Attachment::class,
    AuditLog::class,
    Snapshot::class,
    Tombstone::class,
    ChangeLog::class,
    AppMeta::class
])
abstract class GongzhangDatabase : RoomDatabase() {
    abstract fun txnDao(): TxnDao
    abstract fun accountDao(): AccountDao
    abstract fun categoryDao(): CategoryDao
    abstract fun partyDao(): PartyDao
    abstract fun tradeDao(): TradeDao
    abstract fun snapshotDao(): SnapshotDao
    abstract fun projectDao(): ProjectDao
    abstract fun nodeDao(): NodeDao
    abstract fun priceDao(): PriceDao
    abstract fun settlementDao(): SettlementDao
}
