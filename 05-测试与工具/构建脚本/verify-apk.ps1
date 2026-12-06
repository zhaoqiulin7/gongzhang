param(
  [string]$Apk = "dist\gongzhang-webview-1.6.1.apk"
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$apkPath = if ([System.IO.Path]::IsPathRooted($Apk)) { $Apk } else { Join-Path $root $Apk }
if (-not (Test-Path $apkPath)) { throw "APK 不存在：$apkPath" }

$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$bt = Join-Path $sdk "build-tools\36.0.0"
$aapt2 = Join-Path $bt "aapt2.exe"
$apksigner = Join-Path $bt "apksigner.bat"
$zipalign = Join-Path $bt "zipalign.exe"
foreach ($tool in @($aapt2, $apksigner, $zipalign)) {
  if (-not (Test-Path $tool)) { throw "缺少构建工具：$tool" }
}

Write-Host "== 基本信息 =="
$badging = & $aapt2 dump badging $apkPath 2>&1
$versionLine = ($badging | Select-String -Pattern "^package:" | Select-Object -First 1).Line
$sdkLines = ($badging | Select-String -Pattern "^(sdkVersion|targetSdkVersion):" | ForEach-Object { $_.Line }) -join " / "
Write-Host $versionLine
Write-Host $sdkLines
if ($versionLine -notmatch "versionName='([^']+)'") { throw "读不到 versionName" }
$versionName = $Matches[1]

Write-Host "`n== 签名 =="
$verify = & $apksigner verify --verbose $apkPath 2>&1
if ($LASTEXITCODE -ne 0) { throw "签名校验失败" }
$v2 = ($verify | Select-String -Pattern "Verified using v2 scheme.*true").Count -gt 0
$v3 = ($verify | Select-String -Pattern "Verified using v3 scheme.*true").Count -gt 0
if (-not $v2 -or -not $v3) { throw "需要 v2 + v3 签名（当前 v2=$v2 v3=$v3）" }
Write-Host "v2=true v3=true"

Write-Host "`n== resources.arsc（Android 11+ 必须 STORED） =="
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($apkPath)
try {
  $arsc = $zip.Entries | Where-Object { $_.FullName -eq "resources.arsc" } | Select-Object -First 1
  if (-not $arsc) { throw "缺少 resources.arsc" }
  if ($arsc.CompressedLength -ne $arsc.Length) {
    throw "resources.arsc 被压缩（$($arsc.CompressedLength) / $($arsc.Length)），Android 11+ 会拒装"
  }
  Write-Host "resources.arsc stored OK ($($arsc.Length) bytes)"
} finally { $zip.Dispose() }

Write-Host "`n== 4 字节对齐 =="
& $zipalign -c -v 4 $apkPath | Out-Null
if ($LASTEXITCODE -ne 0) { throw "zipalign 校验失败" }
Write-Host "zipalign OK"

Write-Host "`nPASS  $([System.IO.Path]::GetFileName($apkPath))  version=$versionName"
