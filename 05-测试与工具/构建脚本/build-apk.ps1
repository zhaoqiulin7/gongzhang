# 工账 · 打包 Android APK（WebView 外壳 + assets/app）
# 注意：aapt2 不支持中文路径，构建在 %TEMP%\gz-apk-build 下进行，产物复制回 dist/。
# 用法：pwsh -File tools/build-apk.ps1
#       pwsh -File tools/build-apk.ps1 -Debuggable -OutName gongzhang-webview-1.23.0-test.apk
#       （-Debuggable 仅用于真机自动化测试：开启 WebView 远程调试，产物不得对外发布）
# 版本号单一来源：android-shell/AndroidManifest.xml（versionCode / versionName）。
#                   本脚本不再用 --version-code/--version-name 覆盖，避免两处版本漂移。
param(
  [switch]$Debuggable,
  [string]$OutName = 'gongzhang-webview-1.23.2.apk'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$bt = Join-Path $sdk 'build-tools\36.0.0'
$androidJar = Join-Path $sdk 'platforms\android-36\android.jar'
# GZ-RB-027：归档后目录已重命名，兼容两种布局
#   旧：<root>\android-webview  新：<root>\..\03-源码\交付版-WebView\android-shell
$srcProj = Join-Path $root 'android-webview'
if (-not (Test-Path $srcProj)) {
  $srcProj = Join-Path (Split-Path -Parent $root) '03-源码\交付版-WebView\android-shell'
}
if (-not (Test-Path $srcProj)) { throw "找不到 Android 外壳源码：$srcProj" }
$appDir = Join-Path $root 'app'
if (-not (Test-Path $appDir)) {
  $appDir = Join-Path (Split-Path -Parent $root) '03-源码\交付版-WebView\app'
}
if (-not (Test-Path $appDir)) { throw "找不到 app 目录：$appDir" }
$work = Join-Path $env:TEMP 'gz-apk-build'
$out = Join-Path $root 'dist'

Write-Host '== 清理 =='
if (Test-Path $work) { Remove-Item $work -Recurse -Force }
New-Item -ItemType Directory -Force $work, "$work\classes", "$work\dex", "$work\res\mipmap-xxxhdpi" | Out-Null

Write-Host '== 同步 assets（app/） =='
$assets = Join-Path $work 'assets'
New-Item -ItemType Directory -Force $assets | Out-Null
Copy-Item "$appDir" "$assets\app" -Recurse -Force
@(Get-ChildItem "$assets\app" -Filter '_cmp*' -File -ErrorAction SilentlyContinue) | ForEach-Object { Remove-Item $_.FullName -Force }
@(Get-ChildItem "$assets\app" -Filter 'preview-*.html' -File -ErrorAction SilentlyContinue) | ForEach-Object { Remove-Item $_.FullName -Force }

Write-Host '== 图标 / Manifest / 源码 =='
Copy-Item "$srcProj\res\*" "$work\res\" -Recurse -Force
Copy-Item "$srcProj\AndroidManifest.xml" "$work\AndroidManifest.xml" -Force
Copy-Item "$srcProj\src" "$work\src" -Recurse -Force
if ($Debuggable) {
  # 真机自动化测试包：打开 debuggable，外壳才会开放 WebView 远程调试（正式包不开放）
  $mf = Get-Content "$work\AndroidManifest.xml" -Raw
  $mf = $mf -replace '<application\s', '<application android:debuggable="true"'
  Set-Content "$work\AndroidManifest.xml" $mf -Encoding UTF8
  Write-Host '== debuggable=true（测试包，勿对外发布） =='
}

Write-Host '== aapt2 compile =='
& "$bt\aapt2.exe" compile --dir "$work\res" -o "$work\res.zip"
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile failed' }

Write-Host '== javac =='
$srcs = Get-ChildItem "$work\src" -Recurse -Filter *.java | ForEach-Object { $_.FullName }
& javac -encoding UTF-8 -source 8 -target 8 -classpath "$androidJar" -d "$work\classes" $srcs
if ($LASTEXITCODE -ne 0) { throw 'javac failed' }

Write-Host '== d8 =='
$classes = (Get-ChildItem "$work\classes" -Recurse -Filter *.class | ForEach-Object { '"' + $_.FullName + '"' }) -join ' '
$d8cmd = '"' + $bt + '\d8.bat" --lib "' + $androidJar + '" --min-api 26 --output "' + $work + '\dex" ' + $classes
& cmd /c $d8cmd
if ($LASTEXITCODE -ne 0) { throw 'd8 failed' }

Write-Host '== aapt2 link =='
& "$bt\aapt2.exe" link -o "$work\base.apk" -I "$androidJar" --manifest "$work\AndroidManifest.xml" -R "$work\res.zip" -A "$assets" --min-sdk-version 26 --target-sdk-version 36 --auto-add-overlay
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link failed' }

Write-Host '== 加入 classes.dex（保留 resources.arsc 的 STORED 压缩方式） =='
$cand = Join-Path $env:USERPROFILE '.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
if (Test-Path $cand) { $py = $cand } else { $py = (Get-Command python -ErrorAction SilentlyContinue).Source }
if (-not $py) { throw 'python not found: 需要 python 以保留 resources.arsc 不压缩' }
& $py "$PSScriptRoot\add_dex.py" "$work\base.apk" "$work\dex\classes.dex"
if ($LASTEXITCODE -ne 0) { throw 'add dex failed' }

Write-Host '== zipalign =='
& "$bt\zipalign.exe" -f 4 "$work\base.apk" "$work\aligned.apk"
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }

Write-Host '== 签名 =='
# GZ-RB-027：发布 keystore 不入库（*.jks 已被 .gitignore 排除）。
# 优先用发布签名；本机没有发布 keystore 时回退到 debug.keystore —— 仅可用于本地真机测试包，
# 该包**不是发布产物**，不可对外分发（需在输出里显式标注）。
$kv = @{}
$ksProp = Join-Path $root 'android\keystore\keystore.properties'
$ks = Join-Path $root 'android\keystore\gongzhang-release.jks'
$usingDebugKs = $false
if ((Test-Path $ksProp) -and (Test-Path $ks)) {
  Get-Content $ksProp | ForEach-Object {
    $i = $_.IndexOf('='); if ($i -gt 0) { $kv[$_.Substring(0,$i).Trim()] = $_.Substring($i+1).Trim() }
  }
} else {
  $usingDebugKs = $true
  $ks = Join-Path $env:USERPROFILE '.android\debug.keystore'
  if (-not (Test-Path $ks)) { throw '未找到发布 keystore，且本机也没有 debug.keystore' }
  $kv['keyAlias'] = 'androiddebugkey'
  $kv['storePassword'] = 'android'
  $kv['keyPassword'] = 'android'
  if (-not $Debuggable) {
    # 正式包禁止 debug 签名：缺发布 keystore 就失败，避免“看着像正式包、其实是 debug 包”
    throw '未找到发布 keystore（android\keystore\gongzhang-release.jks + keystore.properties）；正式包不允许 debug 签名。本地测试请加 -Debuggable 并使用 *-test.apk。'
  }
  Write-Warning '本次为 debug 签名测试包（-Debuggable），不可对外发布'
}
$signed = Join-Path $work $OutName
& "$bt\apksigner.bat" sign --ks "$ks" --ks-key-alias $kv['keyAlias'] --ks-pass "pass:$($kv['storePassword'])" --key-pass "pass:$($kv['keyPassword'])" --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out "$signed" "$work\aligned.apk"
if ($LASTEXITCODE -ne 0) { throw 'apksigner failed' }
& "$bt\apksigner.bat" verify --print-certs "$signed"
if ($usingDebugKs) { Write-Warning '本次产物使用 debug 签名，不是发布包' }
New-Item -ItemType Directory -Force $out | Out-Null
$apkOut = Join-Path $out $OutName
Copy-Item $signed $apkOut -Force
$sha = (Get-FileHash $apkOut -Algorithm SHA256).Hash.ToLower()
Set-Content "$apkOut.sha256" ($sha + '  ' + $OutName) -Encoding ASCII
Write-Host "APK: $apkOut"
Write-Host "SHA-256: $sha"
Get-Item $apkOut | Select-Object Name, Length, LastWriteTime






