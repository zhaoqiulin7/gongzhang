package com.gongzhang.android.core.data

import android.content.Context
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.sqlite.db.SupportSQLiteDatabase
import com.gongzhang.core.data.*
import com.gongzhang.core.database.*
import com.gongzhang.core.model.GzDate
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.time.LocalDate
import java.time.ZonedDateTime
import javax.inject.Singleton

/** Android 侧唯一接触 Room/系统时间的地方。 */
class AndroidDateProvider : DateProvider {
    override fun today(): GzDate = GzDate.parse(LocalDate.now().toString())
    override fun nowIso(): String = ZonedDateTime.now().toString()
}

@Module
@InstallIn(SingletonComponent::class)
object DatabaseModule {

    @Provides
    @Singleton
    fun database(@ApplicationContext context: Context): GongzhangDatabase =
        Room.databaseBuilder(context, GongzhangDatabase::class.java, "gongzhang.db")
            .addCallback(object : RoomDatabase.Callback() {
                override fun onCreate(db: SupportSQLiteDatabase) {
                    ViewsSql.ALL.forEach(db::execSQL)
                }
            })
            .build()

    @Provides fun accountDao(db: GongzhangDatabase): AccountDao = db.accountDao()
    @Provides fun categoryDao(db: GongzhangDatabase): CategoryDao = db.categoryDao()
    @Provides fun txnDao(db: GongzhangDatabase): TxnDao = db.txnDao()
    @Provides fun projectDao(db: GongzhangDatabase): ProjectDao = db.projectDao()
    @Provides fun nodeDao(db: GongzhangDatabase): NodeDao = db.nodeDao()
    @Provides fun priceDao(db: GongzhangDatabase): PriceDao = db.priceDao()
    @Provides fun partyDao(db: GongzhangDatabase): PartyDao = db.partyDao()
    @Provides fun tradeDao(db: GongzhangDatabase): TradeDao = db.tradeDao()
    @Provides fun snapshotDao(db: GongzhangDatabase): SnapshotDao = db.snapshotDao()
    @Provides fun settlementDao(db: GongzhangDatabase): SettlementDao = db.settlementDao()

    @Provides @Singleton fun dates(): DateProvider = AndroidDateProvider()

    @Provides @Singleton fun accounts(dao: AccountDao, dates: DateProvider) = AccountRepository(dao, dates)
    @Provides @Singleton fun categories(dao: CategoryDao) = CategoryRepository(dao)
    @Provides @Singleton fun txns(dao: TxnDao, dates: DateProvider) = TxnRepository(dao, dates)
    @Provides @Singleton fun settlements(dao: SettlementDao, txnDao: TxnDao, dates: DateProvider) =
        SettlementRepository(dao, txnDao, dates)

    @Provides @Singleton fun reconciliation(txnDao: TxnDao, nodeDao: NodeDao, settlementDao: SettlementDao, dates: DateProvider) =
        ReconciliationRepository(txnDao, nodeDao, settlementDao, dates)

    @Provides @Singleton fun importer(@ApplicationContext context: android.content.Context) = BackupImportService(context)

    @Provides @Singleton fun snapshots(@ApplicationContext context: android.content.Context, snapshotDao: SnapshotDao, txnDao: TxnDao, dates: DateProvider) =
        SnapshotService(context, snapshotDao, txnDao, dates)

    @Provides @Singleton fun master(accountDao: AccountDao, txnDao: TxnDao, partyDao: PartyDao, categoryDao: CategoryDao, tradeDao: TradeDao) =
        MasterRepository(accountDao, txnDao, partyDao, categoryDao, tradeDao)

    @Provides @Singleton fun prices(dao: PriceDao) = PriceRepository(dao)

    @Provides @Singleton fun projects(projectDao: ProjectDao, nodeDao: NodeDao, dates: DateProvider) =
        ProjectRepository(projectDao, nodeDao, dates)
}
