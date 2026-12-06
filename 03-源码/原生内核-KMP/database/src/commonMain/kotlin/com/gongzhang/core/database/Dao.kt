package com.gongzhang.core.database

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface AccountDao {
    @Query("SELECT * FROM account WHERE deleted_at IS NULL ORDER BY sort")
    fun observeAll(): Flow<List<Account>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(account: Account)

    @Query("SELECT COUNT(*) FROM account")
    suspend fun count(): Int
}

@Dao
interface CategoryDao {
    @Query("SELECT * FROM category WHERE deleted_at IS NULL AND active = 1 ORDER BY direction, sort")
    fun observeAll(): Flow<List<Category>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<Category>)

    @Query("SELECT COUNT(*) FROM category")
    suspend fun count(): Int
}

@Dao
interface TxnDao {
    @Query("SELECT * FROM txn WHERE deleted_at IS NULL ORDER BY occurred_on DESC, created_at DESC")
    fun observeAll(): Flow<List<Txn>>

    @Query("SELECT * FROM txn WHERE deleted_at IS NULL AND occurred_on BETWEEN :from AND :to ORDER BY occurred_on DESC, created_at DESC")
    fun observeRange(from: String, to: String): Flow<List<Txn>>

    @Query("SELECT * FROM txn WHERE deleted_at IS NULL ORDER BY occurred_on DESC, created_at DESC LIMIT :limit")
    fun observeRecent(limit: Int): Flow<List<Txn>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(txn: Txn)

    @Update
    suspend fun update(txn: Txn)

    @Query("SELECT * FROM txn WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC")
    fun observeDeleted(): Flow<List<Txn>>

    @Query("UPDATE txn SET deleted_at = NULL WHERE id = :id")
    suspend fun restore(id: String)

    @Query("UPDATE txn SET settle_state = 'SETTLED', settled_on = :on WHERE id = :id")
    suspend fun markSettled(id: String, on: String)

    @Query("UPDATE txn SET deleted_at = :at WHERE id = :id")
    suspend fun softDelete(id: String, at: String)
}
