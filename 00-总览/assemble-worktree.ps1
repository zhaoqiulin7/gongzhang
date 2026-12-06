<#
.SYNOPSIS
  把按类型归档的资料拼装成一个可运行的原始工程布局。

.DESCRIPTION
  归档目录按资料类型分组后，app / tests / tools / android-webview 不再同级，
  原始命令 `node tests/domain.test.js`、`pwsh tools/build-apk.ps1` 无法直接执行。
  本脚本把所需部分复制到临时目录，恢复原始布局，不影响归档本身。

.PARAMETER Out
  组装目标目录，默认 %TEMP%\gz-work

.EXAMPLE
  pwsh -File .\assemble-worktree.ps1
  pwsh -File .\assemble-worktree.ps1 -Out D:\gz-work
#>
param(
    [string]$Out = (Join-Path $env:TEMP 'gz-work')
)

$ErrorActionPreference = 'Stop'

$archive = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path $archive)) { throw "找不到归档根目录：$archive" }

function Copy-Dir([string]$from, [string]$to) {
    if (-not (Test-Path $from)) { throw "缺少归档内容：$from" }
    if (Test-Path $to) { Remove-Item $to -Recurse -Force }
    Copy-Item $from $to -Recurse -Force
}

if (-not (Test-Path $Out)) { New-Item -ItemType Directory -Force -Path $Out | Out-Null }

Copy-Dir (Join-Path $archive '03-源码\交付版-WebView\app')          (Join-Path $Out 'app')
Copy-Dir (Join-Path $archive '03-源码\交付版-WebView\android-shell') (Join-Path $Out 'android-webview')
Copy-Dir (Join-Path $archive '05-测试与工具\测试')                    (Join-Path $Out 'tests')
Copy-Dir (Join-Path $archive '05-测试与工具\构建脚本')                (Join-Path $Out 'tools')

$dist = Join-Path $Out 'dist'
if (-not (Test-Path $dist)) { New-Item -ItemType Directory -Force -Path $dist | Out-Null }
Copy-Item (Join-Path $archive '06-发布产物\gongzhang-webview-1.13.3.apk') $dist -Force

Write-Host ''
Write-Host "工作区已组装：$Out" -ForegroundColor Green
Write-Host ''
Write-Host '下一步：'
Write-Host ('  预览   node "{0}\tools\server.js" 4173    → http://127.0.0.1:4173/index.html' -f $Out)
Write-Host ('  单测   node "{0}\tests\domain.test.js"' -f $Out)
Write-Host ('  打包   pwsh -File "{0}\tools\build-apk.ps1"' -f $Out)
Write-Host ''
Write-Host '注意：打包需要 JDK 17 与 Android SDK；构建会在 %TEMP%\gz-apk-build 下进行（aapt2 不支持中文路径）。'
