package com.gongzhang.core.database

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface ProjectDao {
    @Query("SELECT * FROM project WHERE deleted_at IS NULL ORDER BY created_at DESC")
    fun observeAll(): Flow<List<Project>>

    @Query("SELECT * FROM project WHERE id = :id")
    fun observeById(id: String): Flow<Project?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(project: Project)

    @Query("UPDATE project SET deleted_at = :at WHERE id = :id")
    suspend fun softDelete(id: String, at: String)
}

@Dao
interface NodeDao {
    @Query("SELECT * FROM project_node ORDER BY project_id, seq")
    fun observeAllNodes(): Flow<List<ProjectNode>>

    @Query("SELECT * FROM project_node WHERE project_id = :projectId ORDER BY seq")
    fun observeByProject(projectId: String): Flow<List<ProjectNode>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(nodes: List<ProjectNode>)
}

@Dao
interface PriceDao {
    @Query("SELECT * FROM price_book WHERE deleted_at IS NULL ORDER BY is_default DESC")
    fun observeAllBooks(): Flow<List<PriceBook>>

    @Query("SELECT * FROM price_book WHERE party_id = :partyId ORDER BY is_default DESC")
    fun observeBooks(partyId: String): Flow<List<PriceBook>>

    @Query("SELECT * FROM price_item WHERE book_id = :bookId ORDER BY sort")
    fun observeItems(bookId: String): Flow<List<PriceItem>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertBook(book: PriceBook)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertItems(items: List<PriceItem>)
}

@Dao
interface SettlementDao {
    @Query("SELECT * FROM settlement WHERE deleted_at IS NULL ORDER BY issued_on DESC")
    fun observeAll(): Flow<List<Settlement>>

    @Query("SELECT * FROM settlement WHERE project_id = :projectId ORDER BY issued_on DESC")
    fun observeByProject(projectId: String): Flow<List<Settlement>>

    @Query("SELECT * FROM settlement WHERE id = :id")
    fun observeById(id: String): Flow<Settlement?>

    @Query("SELECT * FROM settlement_line WHERE settlement_id = :id ORDER BY seq")
    fun observeLines(id: String): Flow<List<SettlementLine>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(settlement: Settlement)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertLines(lines: List<SettlementLine>)

    @Query("SELECT s.*, COALESCE((SELECT SUM(t.amount_cents) FROM txn t WHERE t.settlement_id = s.id AND t.type = 'EXPENSE' AND t.deleted_at IS NULL), 0) AS paidCents FROM settlement s WHERE s.deleted_at IS NULL")
    fun observeWithPaid(): Flow<List<SettlementPaidRow>>

    @Query("SELECT COALESCE(SUM(amount_cents), 0) FROM txn WHERE settlement_id = :id AND type = 'EXPENSE' AND deleted_at IS NULL")
    fun observePaid(id: String): Flow<Long>
}
