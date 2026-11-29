package com.gongzhang.core.database

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface PartyDao {
    @Query("SELECT * FROM party WHERE deleted_at IS NULL AND active = 1 ORDER BY type, name")
    fun observeAll(): Flow<List<Party>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<Party>)

    @Query("SELECT COUNT(*) FROM party WHERE deleted_at IS NULL")
    suspend fun count(): Int
}

@Dao
interface TradeDao {
    @Query("SELECT * FROM trade WHERE active = 1 ORDER BY sort")
    fun observeAll(): Flow<List<Trade>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<Trade>)

    @Query("SELECT COUNT(*) FROM trade WHERE active = 1")
    suspend fun count(): Int
}
