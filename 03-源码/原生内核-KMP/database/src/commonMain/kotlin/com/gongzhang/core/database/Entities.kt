package com.gongzhang.core.database

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(tableName = "team")
data class Team(
    @PrimaryKey
    val id: String,
    val name: String,
    val note: String?,
    @ColumnInfo(name = "created_at")
    val createdAt: String
)

@Entity(tableName = "profile",
    foreignKeys = [
        ForeignKey(entity = Team::class, parentColumns = ["id"], childColumns = ["team_id"], onDelete = ForeignKey.NO_ACTION)
    ])
data class Profile(
    @PrimaryKey
    val id: String,
    val name: String,
    val phone: String?,
    @ColumnInfo(name = "avatar_path")
    val avatarPath: String?,
    @ColumnInfo(name = "years_experience")
    val yearsExperience: Long,
    @ColumnInfo(name = "cert_label")
    val certLabel: String?,
    @ColumnInfo(name = "team_id")
    val teamId: String?,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    @ColumnInfo(name = "updated_at")
    val updatedAt: String
)

@Entity(tableName = "trade")
data class Trade(
    @PrimaryKey
    val id: String,
    val name: String,
    val sort: Long,
    val active: Long
)

@Entity(tableName = "party",
    foreignKeys = [
        ForeignKey(entity = Trade::class, parentColumns = ["id"], childColumns = ["trade_id"], onDelete = ForeignKey.NO_ACTION)
    ],
    indices = [
    Index(value = ["type"])
    ])
data class Party(
    @PrimaryKey
    val id: String,
    val type: String,
    val name: String,
    val phone: String?,
    @ColumnInfo(name = "trade_id")
    val tradeId: String?,
    val note: String?,
    val active: Long,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    @ColumnInfo(name = "updated_at")
    val updatedAt: String,
    @ColumnInfo(name = "deleted_at")
    val deletedAt: String?,
    val rev: Long
)

@Entity(tableName = "category")
data class Category(
    @PrimaryKey
    val id: String,
    val direction: String,
    val name: String,
    @ColumnInfo(name = "icon_key")
    val iconKey: String,
    val sort: Long,
    val builtin: Long,
    val active: Long,
    @ColumnInfo(name = "deleted_at")
    val deletedAt: String?
)

@Entity(tableName = "account")
data class Account(
    @PrimaryKey
    val id: String,
    val name: String,
    val kind: String,
    @ColumnInfo(name = "opening_cents")
    val openingCents: Long,
    @ColumnInfo(name = "opening_on")
    val openingOn: String?,
    val sort: Long,
    @ColumnInfo(name = "closed_at")
    val closedAt: String?,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    @ColumnInfo(name = "updated_at")
    val updatedAt: String,
    @ColumnInfo(name = "deleted_at")
    val deletedAt: String?,
    val rev: Long
)

@Entity(tableName = "project",
    indices = [
    Index(value = ["status"])
    ])
data class Project(
    @PrimaryKey
    val id: String,
    val code: String,
    val name: String,
    @ColumnInfo(name = "owner_name")
    val ownerName: String?,
    @ColumnInfo(name = "owner_phone")
    val ownerPhone: String?,
    val address: String?,
    val manager: String?,
    @ColumnInfo(name = "contract_cents")
    val contractCents: Long,
    @ColumnInfo(name = "start_on")
    val startOn: String?,
    @ColumnInfo(name = "duration_days")
    val durationDays: Long,
    @ColumnInfo(name = "workday_mode")
    val workdayMode: Long,
    @ColumnInfo(name = "planned_end_on")
    val plannedEndOn: String?,
    val status: String,
    @ColumnInfo(name = "archived_at")
    val archivedAt: String?,
    val note: String?,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    @ColumnInfo(name = "updated_at")
    val updatedAt: String,
    @ColumnInfo(name = "deleted_at")
    val deletedAt: String?,
    val rev: Long
)

@Entity(tableName = "project_node",
    foreignKeys = [
        ForeignKey(entity = Project::class, parentColumns = ["id"], childColumns = ["project_id"], onDelete = ForeignKey.CASCADE)
    ],
    indices = [
    Index(value = ["project_id"])
    ])
data class ProjectNode(
    @PrimaryKey
    val id: String,
    @ColumnInfo(name = "project_id")
    val projectId: String,
    val seq: Long,
    val name: String,
    @ColumnInfo(name = "ratio_bp")
    val ratioBp: Long,
    @ColumnInfo(name = "amount_cents")
    val amountCents: Long,
    @ColumnInfo(name = "due_on")
    val dueOn: String?,
    val state: String,
    @ColumnInfo(name = "completed_on")
    val completedOn: String?
)

@Entity(tableName = "txn",
    foreignKeys = [
        ForeignKey(entity = Category::class, parentColumns = ["id"], childColumns = ["category_id"], onDelete = ForeignKey.RESTRICT),
        ForeignKey(entity = Project::class, parentColumns = ["id"], childColumns = ["project_id"], onDelete = ForeignKey.RESTRICT),
        ForeignKey(entity = ProjectNode::class, parentColumns = ["id"], childColumns = ["project_node_id"], onDelete = ForeignKey.NO_ACTION),
        ForeignKey(entity = Party::class, parentColumns = ["id"], childColumns = ["party_id"], onDelete = ForeignKey.RESTRICT),
        ForeignKey(entity = Account::class, parentColumns = ["id"], childColumns = ["account_id"], onDelete = ForeignKey.RESTRICT),
        ForeignKey(entity = Account::class, parentColumns = ["id"], childColumns = ["to_account_id"], onDelete = ForeignKey.RESTRICT),
        ForeignKey(entity = Settlement::class, parentColumns = ["id"], childColumns = ["settlement_id"], onDelete = ForeignKey.NO_ACTION)
    ],
    indices = [
    Index(value = ["settlement_id"])
    ])
data class Txn(
    @PrimaryKey
    val id: String,
    @ColumnInfo(name = "serial_no")
    val serialNo: String,
    val type: String,
    @ColumnInfo(name = "amount_cents")
    val amountCents: Long,
    @ColumnInfo(name = "occurred_on")
    val occurredOn: String,
    @ColumnInfo(name = "category_id")
    val categoryId: String,
    @ColumnInfo(name = "project_id")
    val projectId: String?,
    @ColumnInfo(name = "project_node_id")
    val projectNodeId: String?,
    @ColumnInfo(name = "party_id")
    val partyId: String?,
    @ColumnInfo(name = "account_id")
    val accountId: String,
    @ColumnInfo(name = "to_account_id")
    val toAccountId: String?,
    @ColumnInfo(name = "settlement_id")
    val settlementId: String?,
    val note: String?,
    @ColumnInfo(name = "counted_in_balance")
    val countedInBalance: Long,
    @ColumnInfo(name = "settle_state")
    val settleState: String,
    @ColumnInfo(name = "settled_on")
    val settledOn: String?,
    @ColumnInfo(name = "review_state")
    val reviewState: String,
    @ColumnInfo(name = "due_on")
    val dueOn: String?,
    @ColumnInfo(name = "handler_name")
    val handlerName: String?,
    val source: String,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    @ColumnInfo(name = "updated_at")
    val updatedAt: String,
    @ColumnInfo(name = "deleted_at")
    val deletedAt: String?,
    val rev: Long
)

@Entity(tableName = "settlement",
    foreignKeys = [
        ForeignKey(entity = Project::class, parentColumns = ["id"], childColumns = ["project_id"], onDelete = ForeignKey.RESTRICT),
        ForeignKey(entity = Party::class, parentColumns = ["id"], childColumns = ["party_id"], onDelete = ForeignKey.NO_ACTION)
    ],
    indices = [
    Index(value = ["project_id"])
    ])
data class Settlement(
    @PrimaryKey
    val id: String,
    @ColumnInfo(name = "project_id")
    val projectId: String,
    @ColumnInfo(name = "party_id")
    val partyId: String?,
    val title: String,
    @ColumnInfo(name = "subtotal_cents")
    val subtotalCents: Long,
    @ColumnInfo(name = "adjustment_cents")
    val adjustmentCents: Long,
    @ColumnInfo(name = "total_cents")
    val totalCents: Long,
    val status: String,
    @ColumnInfo(name = "issued_on")
    val issuedOn: String?,
    val note: String?,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    @ColumnInfo(name = "updated_at")
    val updatedAt: String,
    @ColumnInfo(name = "deleted_at")
    val deletedAt: String?,
    val rev: Long
)

@Entity(tableName = "price_book",
    foreignKeys = [
        ForeignKey(entity = Party::class, parentColumns = ["id"], childColumns = ["party_id"], onDelete = ForeignKey.CASCADE),
        ForeignKey(entity = Trade::class, parentColumns = ["id"], childColumns = ["trade_id"], onDelete = ForeignKey.NO_ACTION)
    ],
    indices = [
    Index(value = ["party_id"])
    ])
data class PriceBook(
    @PrimaryKey
    val id: String,
    @ColumnInfo(name = "party_id")
    val partyId: String,
    val name: String,
    @ColumnInfo(name = "trade_id")
    val tradeId: String?,
    @ColumnInfo(name = "is_default")
    val isDefault: Long,
    val note: String?,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    @ColumnInfo(name = "updated_at")
    val updatedAt: String,
    @ColumnInfo(name = "deleted_at")
    val deletedAt: String?,
    val rev: Long
)

@Entity(tableName = "price_item",
    foreignKeys = [
        ForeignKey(entity = PriceBook::class, parentColumns = ["id"], childColumns = ["book_id"], onDelete = ForeignKey.CASCADE)
    ],
    indices = [
    Index(value = ["book_id"])
    ])
data class PriceItem(
    @PrimaryKey
    val id: String,
    @ColumnInfo(name = "book_id")
    val bookId: String,
    @ColumnInfo(name = "zone_hint")
    val zoneHint: String?,
    val name: String,
    val unit: String,
    @ColumnInfo(name = "unit_price_cents")
    val unitPriceCents: Long,
    val note: String?,
    val sort: Long,
    val active: Long,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    @ColumnInfo(name = "updated_at")
    val updatedAt: String,
    @ColumnInfo(name = "deleted_at")
    val deletedAt: String?,
    val rev: Long
)

@Entity(tableName = "settlement_line",
    foreignKeys = [
        ForeignKey(entity = Settlement::class, parentColumns = ["id"], childColumns = ["settlement_id"], onDelete = ForeignKey.CASCADE),
        ForeignKey(entity = PriceItem::class, parentColumns = ["id"], childColumns = ["price_item_id"], onDelete = ForeignKey.NO_ACTION)
    ],
    indices = [
    Index(value = ["settlement_id"])
    ])
data class SettlementLine(
    @PrimaryKey
    val id: String,
    @ColumnInfo(name = "settlement_id")
    val settlementId: String,
    val seq: Long,
    val zone: String?,
    val name: String,
    val unit: String,
    @ColumnInfo(name = "qty_milli")
    val qtyMilli: Long,
    @ColumnInfo(name = "unit_price_cents")
    val unitPriceCents: Long,
    @ColumnInfo(name = "amount_cents")
    val amountCents: Long,
    val note: String?,
    @ColumnInfo(name = "price_item_id")
    val priceItemId: String?
)

@Entity(tableName = "attachment",
    foreignKeys = [
        ForeignKey(entity = Txn::class, parentColumns = ["id"], childColumns = ["txn_id"], onDelete = ForeignKey.CASCADE)
    ],
    indices = [
    Index(value = ["txn_id"])
    ])
data class Attachment(
    @PrimaryKey
    val id: String,
    @ColumnInfo(name = "txn_id")
    val txnId: String,
    val kind: String,
    val path: String,
    @ColumnInfo(name = "thumb_path")
    val thumbPath: String?,
    @ColumnInfo(name = "original_path")
    val originalPath: String?,
    val mime: String,
    @ColumnInfo(name = "size_bytes")
    val sizeBytes: Long,
    val width: Long?,
    val height: Long?,
    val sha256: String?,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    @ColumnInfo(name = "deleted_at")
    val deletedAt: String?
)

@Entity(tableName = "audit_log",
    indices = [
    Index(value = ["entity"])
    ])
data class AuditLog(
    @PrimaryKey
    val id: String,
    val entity: String,
    @ColumnInfo(name = "entity_id")
    val entityId: String,
    val action: String,
    @ColumnInfo(name = "before_json")
    val beforeJson: String?,
    @ColumnInfo(name = "after_json")
    val afterJson: String?,
    val actor: String,
    val at: String
)

@Entity(tableName = "snapshot",
    indices = [
    Index(value = ["created_at"])
    ])
data class Snapshot(
    @PrimaryKey
    val id: String,
    val label: String?,
    val kind: String,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    @ColumnInfo(name = "schema_version")
    val schemaVersion: Long,
    @ColumnInfo(name = "app_version")
    val appVersion: String,
    @ColumnInfo(name = "row_counts_json")
    val rowCountsJson: String?,
    @ColumnInfo(name = "size_bytes")
    val sizeBytes: Long,
    val checksum: String,
    @ColumnInfo(name = "payload_path")
    val payloadPath: String
)

@Entity(tableName = "tombstone",
    indices = [
    Index(value = ["entity"]),
    Index(value = ["synced"])
    ])
data class Tombstone(
    @PrimaryKey
    val id: String,
    val entity: String,
    @ColumnInfo(name = "entity_id")
    val entityId: String,
    @ColumnInfo(name = "deleted_at")
    val deletedAt: String,
    @ColumnInfo(name = "device_id")
    val deviceId: String?,
    val synced: Long
)

@Entity(tableName = "change_log",
    indices = [
    Index(value = ["synced"])
    ])
data class ChangeLog(
    @PrimaryKey
    val seq: Long,
    val entity: String,
    @ColumnInfo(name = "entity_id")
    val entityId: String,
    val op: String,
    @ColumnInfo(name = "payload_json")
    val payloadJson: String?,
    val rev: Long,
    @ColumnInfo(name = "device_id")
    val deviceId: String?,
    @ColumnInfo(name = "created_at")
    val createdAt: String,
    val synced: Long
)

@Entity(tableName = "app_meta")
data class AppMeta(
    @PrimaryKey
    val key: String,
    val value: String
)
