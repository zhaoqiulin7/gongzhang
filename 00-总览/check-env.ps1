<#
.SYNOPSIS
  工账APP 开发环境自检。

.DESCRIPTION
  只读检查，不修改任何配置。逐项报告工具是否就绪，并给出缺失项的修复命令。

.EXAMPLE
  pwsh -File .\check-env.ps1
#>

$ErrorActionPreference = 'SilentlyContinue'

$rows = @()
function Add-Row([string]$item, [string]$status, [string]$detail, [string]$fix) {
    $script:rows += [pscustomobject]@{ 项目 = $item; 状态 = $status; 详情 = $detail; 修复 = $fix }
}

# --- 版本控制 ---
$git = (git --version) 2>$null
Add-Row 'git' $(if ($git) { 'OK' } else { '缺失' }) $git 'winget install Git.Git'

$lfs = (git lfs version) 2>$null
Add-Row 'git-lfs' $(if ($lfs) { 'OK' } else { '缺失' }) $lfs 'winget install GitHub.GitLFS'

$repoRoot = Split-Path -Parent $PSScriptRoot
$name = (git -C $repoRoot config user.name) 2>$null
$mail = (git -C $repoRoot config user.email) 2>$null
Add-Row 'git 身份' $(if ($name -and $mail) { 'OK' } else { '未配置' }) "$name <$mail>" 'git config user.name "..."; git config user.email "..."'

# --- 运行时 ---
$node = (node -v) 2>$null
Add-Row 'Node.js' $(if ($node) { 'OK' } else { '缺失' }) $node 'winget install OpenJS.NodeJS.LTS'

$pyCmd = (Get-Command python).Source
$pyOut = (python -c "print('ok')" 2>$null)
if ($pyOut -eq 'ok') {
    Add-Row 'Python' 'OK' (python --version 2>&1) ''
} else {
    Add-Row 'Python' '缺失（Store 占位符）' $pyCmd 'winget install Python.Python.3.12（安装后关闭「应用执行别名」里的 python）'
}

$java = ((java -version 2>&1) | Select-Object -First 1)
$javac = (javac -version 2>&1)
Add-Row 'JDK' $(if ($javac) { 'OK' } else { '缺失' }) "$java / $javac" 'winget install EclipseAdoptium.Temurin.17.JDK'

# --- Android ---
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
Add-Row 'Android SDK' $(if (Test-Path $sdk) { 'OK' } else { '缺失' }) $sdk 'Android Studio 安装，或设置 ANDROID_HOME'
Add-Row 'ANDROID_HOME' $(if ($env:ANDROID_HOME) { 'OK' } else { '未设置' }) "$env:ANDROID_HOME" "[Environment]::SetEnvironmentVariable('ANDROID_HOME','$sdk','User')"

$bt = Get-ChildItem "$sdk\build-tools" -Directory 2>$null | Sort-Object Name -Descending | Select-Object -First 1
Add-Row 'build-tools' $(if ($bt.Name) { 'OK' } else { '缺失' }) $bt.Name 'SDK Manager 安装 build-tools;36.0.0'
Add-Row 'platforms' $(if (Test-Path "$sdk\platforms\android-36") { 'OK' } else { '缺失' }) 'android-36' 'SDK Manager 安装 platforms;android-36'

$adb = if (Test-Path "$sdk\platform-tools\adb.exe") { "$sdk\platform-tools\adb.exe" } else { (Get-Command adb).Source }
Add-Row 'adb' $(if ($adb) { '已安装' } else { '缺失' }) $adb 'SDK Manager 安装 platform-tools；建议加入 PATH'

$avds = (Get-ChildItem "$env:USERPROFILE\.android\avd" -Directory -Filter *.avd 2>$null | ForEach-Object { $_.Name -replace '\.avd$', '' })
Add-Row 'AVD 模拟器' $(if ($avds) { 'OK' } else { '无' }) ($avds -join ', ') 'Android Studio → Device Manager → Create Virtual Device'

# --- 项目相关 ---
$ks = 'D:\deepseek工作区域\工账APP\android\keystore\gongzhang-release.jks'
Add-Row '签名密钥' $(if (Test-Path $ks) { '存在（勿入库）' } else { '缺失' }) $(if (Test-Path $ks) { $ks } else { '—' }) '从备份恢复，或重新生成并更换包名'

$repo = Test-Path (Join-Path (Split-Path -Parent $PSScriptRoot) '.git')
Add-Row '本地仓库' $(if ($repo) { 'OK' } else { '未初始化' }) $(Split-Path -Parent $PSScriptRoot) 'git init -b main'

# --- 输出 ---
$rows | Format-Table -AutoSize -Wrap

$bad = @($rows | Where-Object { $_.状态 -notin @('OK', '已安装', '存在（勿入库）') })
if ($bad.Count -eq 0) {
    Write-Host '环境检查：全部就绪。' -ForegroundColor Green
} else {
    Write-Host ("环境检查：" + $bad.Count + " 项需要处理，见上表「修复」列。") -ForegroundColor Yellow
}
