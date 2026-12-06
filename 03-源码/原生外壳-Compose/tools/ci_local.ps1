# 本地门禁：提交前跑一遍（无需联网）
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot          # android/
$repo = Split-Path -Parent $root                  # 工账APP/
$py = "C:\Users\zhaoqiulin7\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
if (-not (Test-Path $py)) { $py = "python" }

Write-Host "== 1/4 共享层单测 =="
& pwsh -NoProfile -File (Join-Path $PSScriptRoot "run-domain-tests.ps1")
if ($LASTEXITCODE -ne 0) { throw "单测失败" }

Write-Host "== 2/4 共享层纯度 =="
& $py (Join-Path $PSScriptRoot "check_purity.py")
if ($LASTEXITCODE -ne 0) { throw "纯度检查失败" }

Write-Host "== 3/4 Schema 对照 =="
& $py (Join-Path $PSScriptRoot "check_schema.py")
if ($LASTEXITCODE -ne 0) { throw "schema 对照失败" }

Write-Host "== 4/4 演示数据闭合 =="
& $py (Join-Path $repo "docs\architecture\schema\verify_demo_data.py")
if ($LASTEXITCODE -ne 0) { throw "数据闭合失败" }

Write-Host "本地门禁全部通过"
