import re, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMA = (ROOT.parent / "docs/architecture/schema/schema.sql").read_text(encoding="utf-8")
OUT = ROOT / "core/database/src/main/kotlin/com/gongzhang/core/database"
OUT.mkdir(parents=True, exist_ok=True)


def camel(s):
    p = s.split("_")
    return p[0] + "".join(x.capitalize() for x in p[1:])


def cls(s):
    return "".join(x.capitalize() for x in s.split("_"))


tables = []
for m in re.finditer(r"CREATE TABLE IF NOT EXISTS (\w+) \((.*?)\n\);", SCHEMA, re.S):
    name, body = m.group(1), m.group(2)
    cols = []
    for line in body.split("\n"):
        line = line.strip().rstrip(",")
        if not line or line.startswith(("CHECK", "UNIQUE", "PRIMARY KEY", "--")):
            continue
        cm = re.match(r"(\w+)\s+(TEXT|INTEGER)", line, re.I)
        if not cm:
            continue
        col, typ = cm.group(1), cm.group(2)
        ref = re.search(r"REFERENCES\s+(\w+)\((\w+)\)", line)
        ondel = re.search(r"ON DELETE (\w+)", line)
        cols.append({
            "name": col, "type": "String" if typ.upper() == "TEXT" else "Long",
            "nullable": "NOT NULL" not in line.upper() and "PRIMARY KEY" not in line.upper(),
            "pk": "PRIMARY KEY" in line.upper(),
            "ref_table": ref.group(1) if ref else None,
            "ref_col": ref.group(2) if ref else None,
            "on_delete": ondel.group(1) if ondel else None,
        })
    tables.append((name, cols))

indices = {}
for m in re.finditer(r"CREATE (UNIQUE )?INDEX IF NOT EXISTS (\w+) ON (\w+)\(([^)]+)\)", SCHEMA):
    uniq, _, table, cols = m.groups()
    col = cols.split(",")[0].strip().split()[0]
    indices.setdefault(table, []).append((col, bool(uniq)))

views = []
for m in re.finditer(r"CREATE VIEW (\w+) AS\n(.*?);", SCHEMA, re.S):
    views.append((m.group(1), m.group(2).strip()))

out = ["package com.gongzhang.core.database", "",
       "import androidx.room.ColumnInfo", "import androidx.room.Entity",
       "import androidx.room.ForeignKey", "import androidx.room.Index", "import androidx.room.PrimaryKey", ""]
for name, cols in tables:
    parts = []
    fks = []
    for c in cols:
        if c["ref_table"]:
            ondel = {"CASCADE": "CASCADE", "SET NULL": "SET_NULL", "RESTRICT": "RESTRICT"}.get(c["on_delete"] or "", "NO_ACTION")
            fks.append('        ForeignKey(entity = %s::class, parentColumns = ["%s"], childColumns = ["%s"], onDelete = ForeignKey.%s)'
                       % (cls(c["ref_table"]), c["ref_col"], c["name"], ondel))
    if fks:
        parts.append("    foreignKeys = [\n" + ",\n".join(fks) + "\n    ]")
    idx = ['    Index(value = ["%s"])' % c for c, _ in indices.get(name, [])]
    if idx:
        parts.append("    indices = [\n" + ",\n".join(idx) + "\n    ]")
    ann = '@Entity(tableName = "%s"' % name
    if parts:
        ann += ",\n" + ",\n".join(parts)
    ann += ")"
    out.append(ann)
    out.append("data class %s(" % cls(name))
    props = []
    for c in cols:
        prop = camel(c["name"])
        typ = c["type"] + ("?" if c["nullable"] and not c["pk"] else "")
        lines = []
        if c["pk"]:
            lines.append("    @PrimaryKey")
        if prop != c["name"]:
            lines.append('    @ColumnInfo(name = "%s")' % c["name"])
        lines.append("    val %s: %s," % (prop, typ))
        props.append("\n".join(lines))
    out.append("\n".join(props).rstrip(","))
    out.append(")")
    out.append("")

(OUT / "Entities.kt").write_text("\n".join(out), encoding="utf-8")

v = ["package com.gongzhang.core.database", "",
     "/** 9 个聚合视图：Room 不建视图，由 DatabaseModule 的 onCreate 回调执行这些 SQL。 */",
     "object ViewsSql {", "    val ALL = listOf("]
for name, sql in views:
    v.append('        """CREATE VIEW ' + name + ' AS\n' + sql.replace('$', '\\$') + '""",')
v += ["    )", "}", ""]
(OUT / "ViewsSql.kt").write_text("\n".join(v), encoding="utf-8")

db = ["package com.gongzhang.core.database", "",
      "import androidx.room.Database", "import androidx.room.RoomDatabase", "",
      "@Database(version = 1, exportSchema = true, entities = [",
      "    " + ",\n    ".join(cls(n) + "::class" for n, _ in tables),
      "])",
      "abstract class GongzhangDatabase : RoomDatabase() {",
      "    abstract fun txnDao(): TxnDao",
      "    abstract fun accountDao(): AccountDao",
      "    abstract fun categoryDao(): CategoryDao",
      "}", ""]
(OUT / "GongzhangDatabase.kt").write_text("\n".join(db), encoding="utf-8")
print(f"tables={len(tables)} views={len(views)}")
