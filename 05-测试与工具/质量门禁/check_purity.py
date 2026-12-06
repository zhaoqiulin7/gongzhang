import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]          # android/
REPO = ROOT.parent

problems = []

for f in (REPO / "shared").rglob("*.kt"):
    text = f.read_text(encoding="utf-8")
    rel = f.relative_to(REPO).as_posix()
    for pat, label in [
        (r"^import\s+android\.", "android.*"),
        (r"^import\s+androidx\.", "androidx.*"),
        (r"^import\s+UIKit", "UIKit"),
        (r"^import\s+Foundation", "Foundation"),
    ]:
        for m in re.finditer(pat, text, re.M):
            # 唯一豁免：shared:database 允许 androidx.room（Room KMP 注解）
            if label == "androidx.*" and rel.startswith("shared/database/") and "androidx.room" in m.group(0) + text[m.start():m.start() + 40]:
                continue
            problems.append(f"{rel}: {label}")

for f in (ROOT / "android" / "feature").glob("*/build.gradle.kts"):
    text = f.read_text(encoding="utf-8")
    if ":android:feature:" in text:
        problems.append(f"{f.relative_to(REPO)}: feature 之间互相依赖")

# 平台层 -> shared 单向：shared 构建文件不得依赖 android 模块
for f in (REPO / "shared").rglob("build.gradle.kts"):
    text = f.read_text(encoding="utf-8")
    if 'project(":android:' in text:
        problems.append(f"{f.relative_to(REPO)}: shared 反向依赖 platform")

print(f"扫描 shared：{len(list((REPO / 'shared').rglob('*.kt')))} 个 Kotlin 文件")
if problems:
    for p in problems:
        print("[FAIL]", p)
    print("RESULT: FAIL")
    sys.exit(1)
print("[OK ] shared 无 android/androidx/UIKit/Foundation（shared:database 仅豁免 androidx.room）")
print("[OK ] feature 之间无互相依赖")
print("[OK ] shared 无反向依赖 platform")
print("RESULT: PASS")
