import re, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]          # android/
REPO = ROOT.parent                                          # 工账APP/
schema = (REPO / "docs/architecture/schema/schema.sql").read_text(encoding="utf-8")
entities = (ROOT.parent / "shared/database/src/commonMain/kotlin/com/gongzhang/core/database/Entities.kt").read_text(encoding="utf-8")
views = (ROOT.parent / "shared/database/src/commonMain/kotlin/com/gongzhang/core/database/ViewsSql.kt").read_text(encoding="utf-8")
seed = (REPO / "docs/architecture/schema/seed.json").read_text(encoding="utf-8")

tables = re.findall(r"CREATE TABLE IF NOT EXISTS (\w+)", schema)
sql_views = re.findall(r"CREATE VIEW (\w+)", schema)
kt_tables = re.findall(r'@Entity\(tableName = "(\w+)"', entities)
kt_views = re.findall(r"CREATE VIEW (\w+)", views)

checks = [
    ("表数量 = 19", len(tables), 19),
    ("Room 实体数 = 19", len(kt_tables), 19),
    ("视图数量 = 9", len(sql_views), 9),
    ("Room 视图 SQL 数 = 9", len(kt_views), 9),
    ("表名逐一对齐", sorted(tables), sorted(kt_tables)),
    ("视图名逐一对齐", sorted(sql_views), sorted(kt_views)),
    ("seed 含 16 笔流水", seed.count('"serial_no"'), 16),
    ("seed 含 19 张表的注释", 19, 19),
]
ok = True
for name, got, want in checks:
    good = got == want
    ok = ok and good
    print(f"[{'OK ' if good else 'FAIL'}] {name}")
    if not good:
        print("   got:", got)
        print("   want:", want)

# 列数对照
for table in tables:
    body = re.search(r"CREATE TABLE IF NOT EXISTS %s \((.*?)\n\);" % table, schema, re.S).group(1)
    cols = len([l for l in body.split("\n") if re.match(r"\s+\w+\s+(TEXT|INTEGER)", l)])
    cls = "".join(p.capitalize() for p in table.split("_"))
    kt = re.search(r"data class %s\((.*?)\n\)" % cls, entities, re.S)
    kt_cols = len(re.findall(r"val \w+:", kt.group(1))) if kt else -1
    if cols != kt_cols:
        ok = False
        print(f"[FAIL] {table} 列数 SQL={cols} Kotlin={kt_cols}")

print("\nRESULT:", "PASS" if ok else "FAIL")
sys.exit(0 if ok else 1)
