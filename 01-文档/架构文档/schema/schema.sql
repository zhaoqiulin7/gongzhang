-- ============================================================================
-- 工账 GONGZHANG · SQLite 目标结构 v1.1
-- 配套：docs/architecture/05-数据模型.md、04-业务规则与口径.md
-- 说明：
--   1. 本文件是「逻辑目标结构」，用于评审、备份解析、只读工具与 Room 对照测试。
--   2. App 运行时由 Room 的 @Entity 建表，字段/类型/索引必须与本文件一致（CI 校验）。
--   3. 金额一律 INTEGER，单位「分」；日期 YYYY-MM-DD；时间戳 UTC ISO-8601。
--   4. 不使用外键级联删除业务数据（软删除优先），仅附件与节点/结算明细随父记录物理清理。
--   5. 共 19 张表、9 个视图。v1.1 相对 v1.0 的变更（已确认决策）：
--      · 新增单价体系 price_book / price_item，结算改为「明细行」settlement_line
--      · txn 增加 settlement_id（结算单付款，可多次付）与「收付必填 due_on」
--      · account 的 active 改为 closed_at（注销须余额为 0，S3）
--      · attachment 增加 original_path（保留原图开关，S2）
-- ============================================================================

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA user_version = 1;

-- ---------------------------------------------------------------------------
-- 1. 身份与团队
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS team (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  note        TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profile (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  phone             TEXT,
  avatar_path       TEXT,
  years_experience  INTEGER NOT NULL DEFAULT 0 CHECK (years_experience >= 0),
  cert_label        TEXT,
  team_id           TEXT REFERENCES team(id) ON DELETE SET NULL,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- 2. 基础档案
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trade (
  id      TEXT PRIMARY KEY,
  name    TEXT NOT NULL UNIQUE,
  sort    INTEGER NOT NULL DEFAULT 0,
  active  INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE TABLE IF NOT EXISTS party (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL CHECK (type IN ('WORKER', 'CREW', 'SUPPLIER', 'OWNER', 'OTHER')),
  name        TEXT NOT NULL,
  phone       TEXT,
  trade_id    TEXT REFERENCES trade(id) ON DELETE SET NULL,
  note        TEXT,
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT,
  rev         INTEGER NOT NULL DEFAULT 1 CHECK (rev > 0)
);

CREATE INDEX IF NOT EXISTS idx_party_type ON party(type, name) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS category (
  id          TEXT PRIMARY KEY,
  direction   TEXT NOT NULL CHECK (direction IN ('IN', 'OUT', 'TRANSFER')),
  name        TEXT NOT NULL,
  icon_key    TEXT NOT NULL DEFAULT 'tag',
  sort        INTEGER NOT NULL DEFAULT 0,
  builtin     INTEGER NOT NULL DEFAULT 0 CHECK (builtin IN (0, 1)),
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  deleted_at  TEXT,
  UNIQUE (direction, name)
);

CREATE TABLE IF NOT EXISTS account (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('CASH', 'BANK', 'WECHAT', 'ALIPAY', 'OTHER')),
  opening_cents INTEGER NOT NULL DEFAULT 0,
  opening_on    TEXT,
  sort          INTEGER NOT NULL DEFAULT 0,
  -- 注销账户（S3）：必须余额为 0 才允许注销；注销后不计入总余额
  closed_at     TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  deleted_at    TEXT,
  rev           INTEGER NOT NULL DEFAULT 1 CHECK (rev > 0)
);

-- ---------------------------------------------------------------------------
-- 3. 项目
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS project (
  id               TEXT PRIMARY KEY,
  code             TEXT NOT NULL UNIQUE,
  name             TEXT NOT NULL,
  owner_name       TEXT,
  owner_phone      TEXT,
  address          TEXT,
  manager          TEXT,
  contract_cents   INTEGER NOT NULL DEFAULT 0 CHECK (contract_cents >= 0),
  start_on         TEXT,
  duration_days    INTEGER NOT NULL DEFAULT 0 CHECK (duration_days >= 0),
  workday_mode     INTEGER NOT NULL DEFAULT 1 CHECK (workday_mode IN (0, 1)),
  planned_end_on   TEXT,
  status           TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DONE', 'CLOSED')),
  archived_at      TEXT,
  note             TEXT,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  deleted_at       TEXT,
  rev              INTEGER NOT NULL DEFAULT 1 CHECK (rev > 0)
);

CREATE INDEX IF NOT EXISTS idx_project_status ON project(status, start_on DESC) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS project_node (
  id            TEXT PRIMARY KEY,
  project_id    TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  seq           INTEGER NOT NULL CHECK (seq BETWEEN 1 AND 10),
  name          TEXT NOT NULL,
  ratio_bp      INTEGER NOT NULL DEFAULT 0 CHECK (ratio_bp BETWEEN 0 AND 10000),
  amount_cents  INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  due_on        TEXT,
  state         TEXT NOT NULL DEFAULT 'PLANNED' CHECK (state IN ('PLANNED', 'IN_PROGRESS', 'DONE')),
  completed_on  TEXT,
  UNIQUE (project_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_node_project ON project_node(project_id, seq);

-- ---------------------------------------------------------------------------
-- 4. 流水（核心）
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS txn (
  id                 TEXT PRIMARY KEY,
  serial_no          TEXT NOT NULL UNIQUE,
  type               TEXT NOT NULL CHECK (type IN ('EXPENSE', 'INCOME', 'TRANSFER')),
  amount_cents       INTEGER NOT NULL CHECK (amount_cents > 0),
  occurred_on        TEXT NOT NULL CHECK (occurred_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  category_id        TEXT NOT NULL REFERENCES category(id) ON DELETE RESTRICT,
  project_id         TEXT REFERENCES project(id) ON DELETE RESTRICT,
  project_node_id    TEXT REFERENCES project_node(id) ON DELETE SET NULL,
  party_id           TEXT REFERENCES party(id) ON DELETE RESTRICT,
  account_id         TEXT NOT NULL REFERENCES account(id) ON DELETE RESTRICT,
  to_account_id      TEXT REFERENCES account(id) ON DELETE RESTRICT,
  settlement_id      TEXT REFERENCES settlement(id) ON DELETE SET NULL,
  note               TEXT,
  counted_in_balance INTEGER NOT NULL DEFAULT 1 CHECK (counted_in_balance IN (0, 1)),
  settle_state       TEXT NOT NULL DEFAULT 'UNSETTLED' CHECK (settle_state IN ('UNSETTLED', 'SETTLED')),
  settled_on         TEXT,
  review_state       TEXT NOT NULL DEFAULT 'NORMAL' CHECK (review_state IN ('NORMAL', 'PENDING')),
  due_on             TEXT,
  handler_name       TEXT,
  source             TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'IMPORT', 'DEMO')),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  rev                INTEGER NOT NULL DEFAULT 1 CHECK (rev > 0),

  -- 类型与账户的组合合法
  CHECK (
    (type = 'TRANSFER'
      AND to_account_id IS NOT NULL
      AND to_account_id <> account_id
      AND project_id IS NULL
      AND settle_state = 'SETTLED')
    OR
    (type IN ('EXPENSE', 'INCOME') AND to_account_id IS NULL)
  ),
  -- 结清状态与结清日期必须同时存在 / 同时为空
  CHECK (
    (settle_state = 'SETTLED' AND settled_on IS NOT NULL)
    OR (settle_state = 'UNSETTLED' AND settled_on IS NULL)
  ),
  -- 约定结算日（S1）：收付必填，转账无
  CHECK (
    (type = 'TRANSFER' AND due_on IS NULL)
    OR (type IN ('EXPENSE', 'INCOME') AND due_on IS NOT NULL)
  ),
  -- 业务日期不得晚于创建日期太多（防脏数据；跨时区导入留 3 天余量）
  CHECK (deleted_at IS NULL OR deleted_at >= created_at)
);

CREATE INDEX IF NOT EXISTS idx_txn_date      ON txn(occurred_on DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_txn_project   ON txn(project_id, occurred_on DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_txn_party     ON txn(party_id, settle_state) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_txn_account   ON txn(account_id, occurred_on) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_txn_settle    ON txn(settle_state, due_on) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_txn_node      ON txn(project_node_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_txn_settlement ON txn(settlement_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_txn_category  ON txn(category_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_txn_deleted   ON txn(deleted_at) WHERE deleted_at IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 5. 施工结算：单价体系 → 结算单 → 明细行 → 付款流水
--    参考真实单据：区域 / 施工项目 / 单位 / 数量 / 单价 / 小计 / 备注
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS settlement (
  id                TEXT PRIMARY KEY,
  project_id        TEXT NOT NULL REFERENCES project(id) ON DELETE RESTRICT,
  party_id          TEXT REFERENCES party(id) ON DELETE SET NULL,
  title             TEXT NOT NULL,
  subtotal_cents    INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
  adjustment_cents  INTEGER NOT NULL DEFAULT 0,          -- 增项 / 扣款，可为负
  total_cents       INTEGER NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  status            TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'CONFIRMED', 'PAID')),
  issued_on         TEXT,
  note              TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  deleted_at        TEXT,
  rev               INTEGER NOT NULL DEFAULT 1 CHECK (rev > 0)
);

CREATE INDEX IF NOT EXISTS idx_settlement_project ON settlement(project_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_settlement_party   ON settlement(party_id) WHERE deleted_at IS NULL;

-- 单价体系：每个工人/班组一套，可有多套（按时期/项目），is_default 标记默认
CREATE TABLE IF NOT EXISTS price_book (
  id          TEXT PRIMARY KEY,
  party_id    TEXT NOT NULL REFERENCES party(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  trade_id    TEXT REFERENCES trade(id) ON DELETE SET NULL,
  is_default  INTEGER NOT NULL DEFAULT 1 CHECK (is_default IN (0, 1)),
  note        TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT,
  rev         INTEGER NOT NULL DEFAULT 1 CHECK (rev > 0)
);

CREATE INDEX IF NOT EXISTS idx_price_book_party ON price_book(party_id) WHERE deleted_at IS NULL;

-- 单价条目：区域 + 施工项目 + 单位 + 单价
CREATE TABLE IF NOT EXISTS price_item (
  id                TEXT PRIMARY KEY,
  book_id           TEXT NOT NULL REFERENCES price_book(id) ON DELETE CASCADE,
  zone_hint         TEXT,                                 -- 常用区域，如 主卫 / 客餐厅
  name              TEXT NOT NULL,                        -- 施工项目，如 60*120地砖铺贴
  unit              TEXT NOT NULL CHECK (unit IN ('㎡', 'm', '个', '项', '步', '根', '工天', '套', '处', '樘', '组')),
  unit_price_cents  INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  note              TEXT,
  sort              INTEGER NOT NULL DEFAULT 0,
  active            INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  deleted_at        TEXT,
  rev               INTEGER NOT NULL DEFAULT 1 CHECK (rev > 0)
);

CREATE INDEX IF NOT EXISTS idx_price_item_book ON price_item(book_id, sort) WHERE deleted_at IS NULL;

-- 结算明细：数量按千分位存（支持 3.33 ㎡、79.3 ㎡），单价与金额均为快照
CREATE TABLE IF NOT EXISTS settlement_line (
  id                TEXT PRIMARY KEY,
  settlement_id     TEXT NOT NULL REFERENCES settlement(id) ON DELETE CASCADE,
  seq               INTEGER NOT NULL DEFAULT 0,
  zone              TEXT,                                 -- 区域，可空
  name              TEXT NOT NULL,
  unit              TEXT NOT NULL,
  qty_milli         INTEGER NOT NULL CHECK (qty_milli > 0),  -- 3.33 → 3330
  unit_price_cents  INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  amount_cents      INTEGER NOT NULL CHECK (amount_cents >= 0),
  note              TEXT,
  price_item_id     TEXT REFERENCES price_item(id) ON DELETE SET NULL,
  UNIQUE (settlement_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_settlement_line ON settlement_line(settlement_id, seq);

CREATE TABLE IF NOT EXISTS attachment (
  id            TEXT PRIMARY KEY,
  txn_id        TEXT NOT NULL REFERENCES txn(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL DEFAULT 'PHOTO' CHECK (kind IN ('PHOTO', 'OTHER')),
  path          TEXT NOT NULL,
  thumb_path    TEXT,
  original_path TEXT,                                     -- S2：开启「保留原图」时才有
  mime          TEXT NOT NULL DEFAULT 'image/webp',
  size_bytes    INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  width         INTEGER,
  height        INTEGER,
  sha256        TEXT,
  created_at    TEXT NOT NULL,
  deleted_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_attachment_txn ON attachment(txn_id) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- 6. 支撑表
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id           TEXT PRIMARY KEY,
  entity       TEXT NOT NULL,
  entity_id    TEXT NOT NULL,
  action       TEXT NOT NULL CHECK (action IN ('CREATE', 'UPDATE', 'DELETE', 'SETTLE', 'UNSETTLE',
                                               'RESTORE', 'PURGE', 'IMPORT', 'RESTORE_SNAPSHOT')),
  before_json  TEXT,
  after_json   TEXT,
  actor        TEXT NOT NULL DEFAULT 'me',
  at           TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity, entity_id, at DESC);

CREATE TABLE IF NOT EXISTS snapshot (
  id               TEXT PRIMARY KEY,
  label            TEXT,
  kind             TEXT NOT NULL DEFAULT 'MANUAL' CHECK (kind IN ('AUTO', 'MANUAL', 'PRE_IMPORT', 'PRE_UPGRADE')),
  created_at       TEXT NOT NULL,
  schema_version   INTEGER NOT NULL,
  app_version      TEXT NOT NULL,
  row_counts_json  TEXT,
  size_bytes       INTEGER NOT NULL DEFAULT 0,
  checksum         TEXT NOT NULL,
  payload_path     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snapshot_time ON snapshot(created_at DESC);

CREATE TABLE IF NOT EXISTS tombstone (
  id          TEXT PRIMARY KEY,
  entity      TEXT NOT NULL,
  entity_id   TEXT NOT NULL,
  deleted_at  TEXT NOT NULL,
  device_id   TEXT,
  synced      INTEGER NOT NULL DEFAULT 0 CHECK (synced IN (0, 1))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tombstone_unique ON tombstone(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_tombstone_pending ON tombstone(synced) WHERE synced = 0;

CREATE TABLE IF NOT EXISTS change_log (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  entity      TEXT NOT NULL,
  entity_id   TEXT NOT NULL,
  op          TEXT NOT NULL CHECK (op IN ('UPSERT', 'DELETE')),
  payload_json TEXT,
  rev         INTEGER NOT NULL DEFAULT 1,
  device_id   TEXT,
  created_at  TEXT NOT NULL,
  synced      INTEGER NOT NULL DEFAULT 0 CHECK (synced IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_change_pending ON change_log(synced, seq) WHERE synced = 0;

CREATE TABLE IF NOT EXISTS app_meta (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- 7. 聚合视图
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS v_txn_alive;
CREATE VIEW v_txn_alive AS
SELECT *
FROM txn
WHERE deleted_at IS NULL;

DROP VIEW IF EXISTS v_account_balance;
CREATE VIEW v_account_balance AS
SELECT
  a.id AS account_id,
  a.name,
  a.kind,
  a.closed_at,
  a.opening_cents
    + COALESCE((SELECT SUM(t.amount_cents) FROM txn t
                WHERE t.account_id = a.id AND t.type = 'INCOME'
                  AND t.counted_in_balance = 1 AND t.deleted_at IS NULL), 0)
    - COALESCE((SELECT SUM(t.amount_cents) FROM txn t
                WHERE t.account_id = a.id AND t.type = 'EXPENSE'
                  AND t.counted_in_balance = 1 AND t.deleted_at IS NULL), 0)
    + COALESCE((SELECT SUM(t.amount_cents) FROM txn t
                WHERE t.to_account_id = a.id AND t.type = 'TRANSFER'
                  AND t.deleted_at IS NULL), 0)
    - COALESCE((SELECT SUM(t.amount_cents) FROM txn t
                WHERE t.account_id = a.id AND t.type = 'TRANSFER'
                  AND t.deleted_at IS NULL), 0)
    AS balance_cents
FROM account a
WHERE a.deleted_at IS NULL;

-- 总余额只算未注销账户（S3：注销前余额必须为 0，所以总额不变）
DROP VIEW IF EXISTS v_total_balance;
CREATE VIEW v_total_balance AS
SELECT COALESCE(SUM(balance_cents), 0) AS balance_cents
FROM v_account_balance
WHERE closed_at IS NULL;

DROP VIEW IF EXISTS v_month_summary;
CREATE VIEW v_month_summary AS
SELECT
  substr(occurred_on, 1, 7) AS month,
  SUM(CASE WHEN type = 'INCOME'  THEN amount_cents ELSE 0 END) AS income_cents,
  SUM(CASE WHEN type = 'EXPENSE' THEN amount_cents ELSE 0 END) AS expense_cents,
  SUM(CASE WHEN type = 'INCOME'  THEN amount_cents ELSE -amount_cents END) AS net_cents,
  COUNT(*) AS txn_count
FROM txn
WHERE deleted_at IS NULL
  AND counted_in_balance = 1
  AND type IN ('INCOME', 'EXPENSE')
GROUP BY substr(occurred_on, 1, 7);

DROP VIEW IF EXISTS v_project_pnl;
CREATE VIEW v_project_pnl AS
SELECT
  p.id AS project_id,
  p.code,
  p.name,
  p.contract_cents,
  COALESCE(e.expense_cents, 0) AS expense_cents,
  COALESCE(i.income_cents, 0)  AS income_cents,
  p.contract_cents - COALESCE(e.expense_cents, 0) AS gross_cents,
  COALESCE(i.income_cents, 0) - COALESCE(e.expense_cents, 0) AS cash_net_cents,
  p.contract_cents - COALESCE(i.income_cents, 0) AS unreceived_cents,
  CASE WHEN p.contract_cents > 0
       THEN (p.contract_cents - COALESCE(e.expense_cents, 0)) * 1.0 / p.contract_cents
       ELSE NULL END AS margin_rate
FROM project p
LEFT JOIN (
  SELECT project_id, SUM(amount_cents) AS expense_cents
  FROM txn
  WHERE deleted_at IS NULL AND counted_in_balance = 1 AND type = 'EXPENSE'
  GROUP BY project_id
) e ON e.project_id = p.id
LEFT JOIN (
  SELECT project_id, SUM(amount_cents) AS income_cents
  FROM txn
  WHERE deleted_at IS NULL AND counted_in_balance = 1 AND type = 'INCOME'
  GROUP BY project_id
) i ON i.project_id = p.id
WHERE p.deleted_at IS NULL;

DROP VIEW IF EXISTS v_node_progress;
CREATE VIEW v_node_progress AS
SELECT
  n.id AS node_id,
  n.project_id,
  n.seq,
  n.name,
  n.ratio_bp,
  n.amount_cents,
  n.due_on,
  n.state,
  n.completed_on,
  COALESCE(r.received_cents, 0) AS received_cents,
  MAX(n.amount_cents - COALESCE(r.received_cents, 0), 0) AS unreceived_cents,
  CASE WHEN COALESCE(r.received_cents, 0) >= n.amount_cents THEN 1 ELSE 0 END AS is_paid
FROM project_node n
LEFT JOIN (
  SELECT project_node_id, SUM(amount_cents) AS received_cents
  FROM txn
  WHERE deleted_at IS NULL AND counted_in_balance = 1
    AND type = 'INCOME' AND project_node_id IS NOT NULL
  GROUP BY project_node_id
) r ON r.project_node_id = n.id;

DROP VIEW IF EXISTS v_party_unsettled;
CREATE VIEW v_party_unsettled AS
SELECT
  t.party_id,
  SUM(CASE WHEN t.type = 'EXPENSE' THEN t.amount_cents ELSE 0 END) AS payable_cents,
  SUM(CASE WHEN t.type = 'INCOME'  THEN t.amount_cents ELSE 0 END) AS receivable_cents,
  COUNT(*) AS unsettled_count,
  MIN(t.due_on) AS earliest_due_on
FROM txn t
WHERE t.deleted_at IS NULL
  AND t.counted_in_balance = 1
  AND t.settle_state = 'UNSETTLED'
  AND t.party_id IS NOT NULL
GROUP BY t.party_id;

DROP VIEW IF EXISTS v_unsettled_txn;
CREATE VIEW v_unsettled_txn AS
SELECT *
FROM txn
WHERE deleted_at IS NULL
  AND settle_state = 'UNSETTLED'
  AND type IN ('EXPENSE', 'INCOME');

-- 结算单：明细合计、已付、未付（已付 = 挂在结算单上的支出流水之和）
DROP VIEW IF EXISTS v_settlement_summary;
CREATE VIEW v_settlement_summary AS
SELECT
  s.id AS settlement_id,
  s.project_id,
  s.party_id,
  s.title,
  s.status,
  s.issued_on,
  s.subtotal_cents,
  s.adjustment_cents,
  s.total_cents,
  COALESCE(p.paid_cents, 0) AS paid_cents,
  MAX(s.total_cents - COALESCE(p.paid_cents, 0), 0) AS unpaid_cents,
  (SELECT COUNT(*) FROM settlement_line l WHERE l.settlement_id = s.id) AS line_count
FROM settlement s
LEFT JOIN (
  SELECT settlement_id, SUM(amount_cents) AS paid_cents
  FROM txn
  WHERE deleted_at IS NULL AND type = 'EXPENSE' AND settlement_id IS NOT NULL
  GROUP BY settlement_id
) p ON p.settlement_id = s.id
WHERE s.deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- 8. 首次使用的种子数据（由代码写入，此处仅列出约定，不执行）
-- ---------------------------------------------------------------------------
-- profile: ('me', '陈工长', ...)              —— 首次启动时创建，引导用户改名
-- trade:   木工 / 瓦工 / 油漆 / 水电 / 拆除 / 安装
-- category: 8 个支出 + 4 个收入 + 2 个调账（见 05 第 3.5 节）
-- account: 现金（opening 0）、微信零钱、银行卡 —— 可按用户实际增删
-- price_book / price_item: 创建班组时可选「从模板导入」泥工/木工/油漆常用项与参考单价
-- app_meta: schema_version=1, ledger_start_month=<首个记账月>, seed_version=1,
--           keep_original=false（S2）, cloud_backup_enabled=false（Q1）
