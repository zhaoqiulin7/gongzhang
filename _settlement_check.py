import sqlite3, pathlib, sys, decimal
import openpyxl

SCHEMA = pathlib.Path(r"D:\deepseek工作区域\工账APP\docs\architecture\schema\schema.sql").read_text(encoding="utf-8")
XLSX = r"D:\workbuddy工作文件\秋林的知识库\原始资料\家装文件\（完工）云顶壹品喻利洋\云顶壹品泥工工资清单.xlsx"
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.executescript(SCHEMA)
now = "2025-05-18T10:24:00Z"
D = decimal.Decimal

# ---- 基础数据 ----
db.execute("INSERT INTO profile (id,name,created_at,updated_at) VALUES ('me','陈工长',?,?)", (now, now))
db.execute("INSERT INTO trade (id,name,sort) VALUES ('tr1','泥工',1)")
db.executemany("INSERT INTO party (id,type,name,created_at,updated_at) VALUES (?,?,?,?,?)",
               [("p1", "WORKER", "泥工师傅", now, now),
                ("p2", "SUPPLIER", "瓷砖东哥", now, now)])
db.executemany("INSERT INTO category (id,direction,name) VALUES (?,?,?)",
               [("c1", "OUT", "工人工费"), ("c5", "IN", "工程进度款")])
db.executemany("INSERT INTO account (id,name,kind,opening_cents,closed_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
               [("a1", "建设银行卡", "BANK", 10000000, None, now, now),
                ("a2", "微信零钱", "WECHAT", 3000000, None, now, now),
                ("a3", "旧卡", "BANK", 0, "2025-01-01", now, now)])
db.execute("""INSERT INTO project (id,code,name,contract_cents,start_on,duration_days,status,created_at,updated_at)
              VALUES ('pj1','GZ-2025-01','云顶壹品喻利洋',45000000,'2025-03-01',90,'ACTIVE',?,?)""", (now, now))

# ---- 从真实结算单读明细 ----
wb = openpyxl.load_workbook(XLSX, data_only=True)
ws = wb["Sheet1"]
zone = None
rows = []
for r in range(2, 49):
    seq = ws.cell(r, 1).value
    b = ws.cell(r, 2).value
    if b:
        zone = str(b).strip()
    name = ws.cell(r, 3).value
    unit = ws.cell(r, 4).value
    qty = ws.cell(r, 5).value
    price = ws.cell(r, 6).value
    if not name or qty is None or price is None:
        continue
    rows.append((zone, str(name).strip(), str(unit).strip(), D(str(qty)), D(str(price))))
sheet_total = D(str(ws.cell(49, 7).value))
print(f"读入明细 {len(rows)} 行，表内合计 {sheet_total}")

db.execute("""INSERT INTO settlement (id,project_id,party_id,title,status,issued_on,created_at,updated_at)
              VALUES ('s1','pj1','p1','泥工工资结算单','CONFIRMED','2025-05-10',?,?)""", (now, now))
total_cents = 0
for i, (z, name, unit, qty, price) in enumerate(rows, start=1):
    price_cents = int(price * 100)
    qty_milli = int(qty * 1000)
    amt = int((qty * price * 100).quantize(D("1"), rounding=decimal.ROUND_HALF_UP))
    total_cents += amt
    db.execute("""INSERT INTO settlement_line (id,settlement_id,seq,zone,name,unit,qty_milli,unit_price_cents,amount_cents)
                  VALUES (?,?,?,?,?,?,?,?,?)""",
               (f"l{i}", "s1", i, z, name, unit, qty_milli, price_cents, amt))
db.execute("UPDATE settlement SET subtotal_cents=?, total_cents=? WHERE id='s1'", (total_cents, total_cents))

# ---- 单价体系 ----
db.execute("INSERT INTO price_book (id,party_id,name,trade_id,is_default,created_at,updated_at) VALUES ('b1','p1','泥工 2025 标准价','tr1',1,?,?)", (now, now))
db.executemany("INSERT INTO price_item (id,book_id,zone_hint,name,unit,unit_price_cents,sort,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
               [("pi1", "b1", "主卫", "60*120地砖铺贴", "㎡", 6500, 1, now, now),
                ("pi2", "b1", "主卫", "碰角", "m", 2500, 2, now, now),
                ("pi3", "b1", None, "墙面归方找平", "㎡", 1500, 3, now, now)])

print(f"明细合计（分）{total_cents} = {total_cents/100:,.2f}")

# ---- 断言：与表内合计一致 ----
summary = db.execute("SELECT subtotal_cents, total_cents, paid_cents, unpaid_cents, line_count FROM v_settlement_summary WHERE settlement_id='s1'").fetchone()
checks = []
checks.append(("明细 47 行", summary[4], 47))
checks.append(("小计 = 表内合计", summary[0], int(sheet_total * 100)))
checks.append(("合计 = 表内合计", summary[1], int(sheet_total * 100)))
checks.append(("未付 = 合计", summary[3], int(sheet_total * 100)))

# 部分付款：4227.55 元
db.execute("""INSERT INTO txn (id,serial_no,type,amount_cents,occurred_on,category_id,project_id,party_id,account_id,
              settlement_id,note,counted_in_balance,settle_state,settled_on,review_state,due_on,created_at,updated_at)
              VALUES ('t1','TX-20250601-0001','EXPENSE',422755,'2025-06-01','c1','pj1','p1','a1','s1','首期付泥工',
              1,'SETTLED','2025-06-01','NORMAL','2025-06-01',?,?)""", (now, now))
summary2 = db.execute("SELECT paid_cents, unpaid_cents FROM v_settlement_summary WHERE settlement_id='s1'").fetchone()
checks.append(("已付 4,227.55", summary2[0], 422755))
checks.append(("未付 = 合计 - 已付", summary2[1], int(sheet_total * 100) - 422755))

# ---- 约束测试 ----
def expect_fail(label, sql, args=()):
    try:
        db.execute(sql, args)
        db.commit()
        print(f"[FAIL] {label}：本应被拒绝却成功了")
        return False
    except sqlite3.IntegrityError as e:
        print(f"[OK ] {label}：被拒绝（{str(e)[:60]}）")
        return True

ok = True
expect_fail("支出未填 due_on 被拒",
            """INSERT INTO txn (id,serial_no,type,amount_cents,occurred_on,category_id,account_id,
               counted_in_balance,settle_state,review_state,created_at,updated_at)
               VALUES ('t9','TX-20250601-0009','EXPENSE',100,'2025-06-01','c1','a1',1,'UNSETTLED','NORMAL',?,?)""", (now, now))
expect_fail("结算行数量为 0 被拒",
            "INSERT INTO settlement_line (id,settlement_id,seq,name,unit,qty_milli,unit_price_cents,amount_cents) VALUES ('lx','s1',99,'x','㎡',0,100,0)")

for name, got, want in checks:
    good = got == want
    ok = ok and good
    print(f"[{'OK ' if good else 'FAIL'}] {name}: got={got} want={want}")

total_balance = db.execute("SELECT balance_cents FROM v_total_balance").fetchone()[0]
acc_sum = db.execute("SELECT SUM(balance_cents) FROM v_account_balance WHERE closed_at IS NULL").fetchone()[0]
checks2 = [
    ("总余额不含注销账户", total_balance, acc_sum),
    ("总余额 = 期初 13,000 - 已付 4,227.55", total_balance, 13000000 - 422755),
]
for name, got, want in checks2:
    good = got == want
    ok = ok and good
    print(f"[{'OK ' if good else 'FAIL'}] {name}: got={got} want={want}")

print("\nRESULT:", "PASS" if ok else "FAIL")
sys.exit(0 if ok else 1)
