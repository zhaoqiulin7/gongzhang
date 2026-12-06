import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
seed = json.loads((ROOT / "docs/architecture/schema/seed.json").read_text(encoding="utf-8"))
fix = json.loads((ROOT / "docs/architecture/schema/fixtures/settlement-mudong.json").read_text(encoding="utf-8"))

C = lambda x: int(round(float(x) * 100))
bal = {a["id"]: a["opening_cents"] for a in seed["accounts"]}
for t in seed["txns"]:
    a = t["amount_cents"]
    if t["type"] == "INCOME": bal[t["account_id"]] += a
    elif t["type"] == "EXPENSE": bal[t["account_id"]] -= a
    else: bal[t["account_id"]] -= a; bal[t["to_account_id"]] += a

total = sum(bal.values())
may_i = sum(t["amount_cents"] for t in seed["txns"] if t["type"] == "INCOME" and t["occurred_on"][:7] == "2025-05")
may_e = sum(t["amount_cents"] for t in seed["txns"] if t["type"] == "EXPENSE" and t["occurred_on"][:7] == "2025-05")

def pnl(p):
    i = sum(t["amount_cents"] for t in seed["txns"] if t["type"] == "INCOME" and t.get("project_id") == p)
    e = sum(t["amount_cents"] for t in seed["txns"] if t["type"] == "EXPENSE" and t.get("project_id") == p)
    c = next(x["contract_cents"] for x in seed["projects"] if x["id"] == p)
    return c, i, e, c - e, (c - e) / c * 100

settle_paid = sum(t["amount_cents"] for t in seed["txns"] if t.get("settlement_id") == "st1" and t["type"] == "EXPENSE")
settle_total = fix["settlement"]["total_cents"]

rows = [
    ("账户合计 = 首页余额", total, 18_605_000),
    ("5 月收入", may_i, 7_700_000),
    ("5 月支出", may_e, 3_025_000),
    ("5 月结余", may_i - may_e, 4_675_000),
    ("上月末余额", total - (may_i - may_e), 13_930_000),
    ("pj1 实支", pnl("pj1")[2], 2_802_755),
    ("pj1 毛利", pnl("pj1")[3], 35_197_245),
    ("pj2 毛利", pnl("pj2")[3], 25_220_000),
    ("pj3 毛利", pnl("pj3")[3], 4_900_000),
    ("pj4 毛利", pnl("pj4")[3], 1_600_000),
    ("结算单已付", settle_paid, 422_755),
    ("结算单未付", settle_total - settle_paid, 1_924_660),
    ("结算单行合计", sum(l["amount_cents"] for l in fix["lines"]), settle_total),
]
ok = True
for name, got, want in rows:
    good = got == want
    ok = ok and good
    print(f"[{'OK ' if good else 'FAIL'}] {name}: {got/100:,.2f} / 期望 {want/100:,.2f}")

group_i = sum(pnl(p)[1] for p in ["pj1", "pj2", "pj3", "pj4"])
group_e = sum(pnl(p)[2] for p in ["pj1", "pj2", "pj3", "pj4"])
print(f"[{'OK ' if group_i==32_200_000 else 'FAIL'}] 工地群实收: {group_i/100:,.2f}")
print(f"[{'OK ' if group_e==18_382_755 else 'FAIL'}] 工地群实付: {group_e/100:,.2f}")
print(f"[INFO] 账户明细: " + ", ".join(f"{k}={v/100:,.2f}" for k, v in bal.items()))
print(f"[INFO] pj1 毛利率: {pnl('pj1')[4]:.1f}%; pj3 {pnl('pj3')[4]:.1f}%; pj4 {pnl('pj4')[4]:.1f}%")

# 设计稿字符串检查
forbidden = ["356,200", "23,800.00", "93.7", "75,200", "134,000", "31,600",
             "162,400", "18,650", "43,650", "142,400", "05-28 交付"]
expected = {
    "home.html": ["186,050.00", "139,300.00", "7 项", "19,246.60", "53,000.00"],
    "projects.html": ["322,000", "183,827.55", "28,027.55", "70,972.45", "351,972.45", "33.8%", "23.5%"],
    "project-detail.html": ["351,972.45", "28,027.55", "92.6%", "70,972.45", "19,246.60", "8 笔"],
    "accounts.html": ["171,922.45", "11,527.55", "2,600.00", "186,050.00"],
    "settlement.html": ["4,227.55", "23,474.15", "保利天悦 12-201"],
    "reconciliation.html": ["39,796.60", "167,000.00", "53,000.00"],
}
for f in ROOT.glob("design/*.html"):
    txt = f.read_text(encoding="utf-8")
    bad = [s for s in forbidden if s in txt]
    if bad:
        ok = False
        print(f"[FAIL] {f.name} 仍含旧值: {bad}")
for f, needles in expected.items():
    txt = (ROOT / "design" / f).read_text(encoding="utf-8")
    miss = [n for n in needles if n not in txt]
    if miss:
        ok = False
        print(f"[FAIL] {f} 缺少: {miss}")

print("\nRESULT:", "PASS" if ok else "FAIL")
sys.exit(0 if ok else 1)
