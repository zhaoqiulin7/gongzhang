package com.gongzhang.core.database

/** 9 个聚合视图：Room 不建视图，由 DatabaseModule 的 onCreate 回调执行这些 SQL。 */
object ViewsSql {
    val ALL = listOf(
        """CREATE VIEW v_txn_alive AS
SELECT *
FROM txn
WHERE deleted_at IS NULL""",
        """CREATE VIEW v_account_balance AS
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
WHERE a.deleted_at IS NULL""",
        """CREATE VIEW v_total_balance AS
SELECT COALESCE(SUM(balance_cents), 0) AS balance_cents
FROM v_account_balance
WHERE closed_at IS NULL""",
        """CREATE VIEW v_month_summary AS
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
GROUP BY substr(occurred_on, 1, 7)""",
        """CREATE VIEW v_project_pnl AS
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
WHERE p.deleted_at IS NULL""",
        """CREATE VIEW v_node_progress AS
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
) r ON r.project_node_id = n.id""",
        """CREATE VIEW v_party_unsettled AS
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
GROUP BY t.party_id""",
        """CREATE VIEW v_unsettled_txn AS
SELECT *
FROM txn
WHERE deleted_at IS NULL
  AND settle_state = 'UNSETTLED'
  AND type IN ('EXPENSE', 'INCOME')""",
        """CREATE VIEW v_settlement_summary AS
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
WHERE s.deleted_at IS NULL""",
    )
}
