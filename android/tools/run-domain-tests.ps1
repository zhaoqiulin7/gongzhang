# 离线编译并运行 shared 层的全部单测（不依赖 Gradle / 网络）
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot          # android/
$shared = Join-Path $root "..\shared"
$base = Join-Path $env:USERPROFILE ".gradle\caches\modules-2\files-2.1"

function Find-Jar([string]$group, [string]$name, [string]$version) {
    $dir = Join-Path $base "$group\$name\$version"
    if (-not (Test-Path $dir)) { throw "缺少依赖 $group`:$name`:$version（先在线构建一次）" }
    return (Get-ChildItem $dir -Recurse -Filter "*.jar" | Select-Object -First 1).FullName
}

$compiler    = Find-Jar "org.jetbrains.kotlin" "kotlin-compiler-embeddable" "2.2.20"
$stdlib      = Find-Jar "org.jetbrains.kotlin" "kotlin-stdlib" "2.2.20"
$scriptRt    = Find-Jar "org.jetbrains.kotlin" "kotlin-script-runtime" "2.2.20"
$daemon      = Find-Jar "org.jetbrains.kotlin" "kotlin-daemon-embeddable" "2.2.20"
$trove       = Find-Jar "org.jetbrains.intellij.deps" "trove4j" "1.0.20200330"
$reflect     = Find-Jar "org.jetbrains.kotlin" "kotlin-reflect" "2.2.0"
$coroutines  = Find-Jar "org.jetbrains.kotlinx" "kotlinx-coroutines-core-jvm" "1.10.2"
$annotations = Find-Jar "org.jetbrains" "annotations" "23.0.0"
$junit       = Find-Jar "junit" "junit" "4.13.2"
$hamcrest    = Find-Jar "org.hamcrest" "hamcrest-core" "1.3"

$compilerCp = @($compiler, $stdlib, $scriptRt, $daemon, $trove, $reflect, $coroutines, $annotations) -join ";"
$mainOut = Join-Path $root "build-verify\main"
$testOut = Join-Path $root "build-verify\test"
New-Item -ItemType Directory -Force -Path $mainOut, $testOut | Out-Null

$mainFiles = @("model","domain","data-api","export") | ForEach-Object {
    Get-ChildItem (Join-Path $shared $_) -Recurse -Filter *.kt
} | Where-Object { $_.FullName -notmatch "commonTest|jvmTest" } | Select-Object -ExpandProperty FullName
$testFiles = Get-ChildItem $shared -Recurse -Filter *.kt |
    Where-Object { $_.FullName -match "commonTest|jvmTest" } |
    Select-Object -ExpandProperty FullName

Write-Host "编译 shared 主代码 $($mainFiles.Count) 个文件 ..."
& java -cp $compilerCp org.jetbrains.kotlin.cli.jvm.K2JVMCompiler `
    -no-stdlib -no-reflect -jvm-target 17 `
    -classpath "$stdlib;$reflect;$annotations" -d $mainOut @mainFiles
if ($LASTEXITCODE -ne 0) { throw "主代码编译失败" }

Write-Host "编译测试 $($testFiles.Count) 个文件 ..."
& java -cp $compilerCp org.jetbrains.kotlin.cli.jvm.K2JVMCompiler `
    -no-stdlib -no-reflect -jvm-target 17 `
    -classpath "$mainOut;$stdlib;$reflect;$annotations;$junit;$hamcrest" -d $testOut @testFiles
if ($LASTEXITCODE -ne 0) { throw "测试编译失败" }

$fixture = Resolve-Path (Join-Path $root "..\docs\architecture\schema\fixtures\settlement-mudong.json")
Write-Host "运行单测（含 47 行夹具）..."
& java "-Dfixture.path=$fixture" -cp "$mainOut;$testOut;$stdlib;$reflect;$annotations;$junit;$hamcrest" `
    org.junit.runner.JUnitCore com.gongzhang.core.domain.LedgerEngineTest com.gongzhang.core.domain.ProjectSettlementTest com.gongzhang.core.domain.SettlementFixtureTest com.gongzhang.core.domain.BackupPolicyTest com.gongzhang.core.domain.ProjectFactoryTest
exit $LASTEXITCODE
