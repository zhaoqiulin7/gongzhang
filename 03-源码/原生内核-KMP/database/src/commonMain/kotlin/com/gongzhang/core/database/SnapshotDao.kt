package com.gongzhang.core.database

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface SnapshotDao {
    @Query("SELECT * FROM snapshot ORDER BY created_at DESC")
    fun observeAll(): Flow<List<Snapshot>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(snapshot: Snapshot)

    @Query("DELETE FROM snapshot WHERE id = :id")
    suspend fun delete(id: String)
}