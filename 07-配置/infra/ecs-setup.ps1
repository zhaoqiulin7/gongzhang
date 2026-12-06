# 工账 Android 构建机初始化（Windows Server / Windows 10+）
# 用法（管理员 PowerShell）：powershell -ExecutionPolicy Bypass -File ecs-setup.ps1
$ErrorActionPreference = "Stop"

function Download($url, $out) {
    Write-Host "下载 $url"
    Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing -TimeoutSec 300
}

$root = "C:\build"
New-Item -ItemType Directory -Force -Path $root, "$root\downloads", "C:\android-sdk", "C:\Java" | Out-Null

Write-Host "== 1/5 JDK 17（Temurin）=="
$jdkZip = "$root\downloads\jdk17.zip"
Download "https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse" $jdkZip
if (-not (Test-Path "C:\Java\jdk17\bin\java.exe")) {
    Expand-Archive $jdkZip -DestinationPath "$root\jdk-tmp" -Force
    $inner = Get-ChildItem "$root\jdk-tmp" -Directory | Select-Object -First 1
    Move-Item $inner.FullName "C:\Java\jdk17"
}

Write-Host "== 2/5 Android cmdline-tools =="
$cmdZip = "$root\downloads\cmdline-tools.zip"
Download "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip" $cmdZip
if (-not (Test-Path "C:\android-sdk\cmdline-tools\latest\bin\sdkmanager.bat")) {
    Expand-Archive $cmdZip -DestinationPath "$root\cmdline-tmp" -Force
    New-Item -ItemType Directory -Force -Path "C:\android-sdk\cmdline-tools" | Out-Null
    Move-Item "$root\cmdline-tmp\cmdline-tools" "C:\android-sdk\cmdline-tools\latest"
}

Write-Host "== 3/5 Gradle 8.14.3 =="
$gradleZip = "$root\downloads\gradle.zip"
Download "https://services.gradle.org/distributions/gradle-8.14.3-bin.zip" $gradleZip
if (-not (Test-Path "C:\gradle\gradle-8.14.3\bin\gradle.bat")) {
    Expand-Archive $gradleZip -DestinationPath "C:\gradle" -Force
}

Write-Host "== 4/5 环境变量 =="
[Environment]::SetEnvironmentVariable("JAVA_HOME", "C:\Java\jdk17", "Machine")
[Environment]::SetEnvironmentVariable("ANDROID_HOME", "C:\android-sdk", "Machine")
[Environment]::SetEnvironmentVariable("ANDROID_SDK_ROOT", "C:\android-sdk", "Machine")
$path = [Environment]::GetEnvironmentVariable("Path", "Machine")
$add = "C:\Java\jdk17\bin;C:\android-sdk\cmdline-tools\latest\bin;C:\android-sdk\platform-tools;C:\gradle\gradle-8.14.3\bin"
foreach ($p in $add.Split(';')) { if ($path -notlike "*$p*") { $path = "$path;$p" } }
[Environment]::SetEnvironmentVariable("Path", $path, "Machine")
$env:JAVA_HOME = "C:\Java\jdk17"
$env:ANDROID_HOME = "C:\android-sdk"
$env:Path = "$add;$env:Path"

Write-Host "== 5/5 SDK 组件与阿里云镜像 =="
$sdk = "C:\android-sdk\cmdline-tools\latest\bin\sdkmanager.bat"
& $sdk --licenses 2>&1 | ForEach-Object { "y" } | Out-Null
& $sdk "platform-tools" "platforms;android-36" "build-tools;36.0.0"
if ($LASTEXITCODE -ne 0) { & $sdk "platform-tools" "platforms;android-35" "build-tools;35.0.0" }

$initDir = Join-Path $env:USERPROFILE ".gradle\init.d"
New-Item -ItemType Directory -Force -Path $initDir | Out-Null
@'
val mirror = "https://maven.aliyun.com/repository/public"
val google = "https://maven.aliyun.com/repository/google"
settingsEvaluated {
    pluginManagement.repositories {
        maven { url = uri(google) }
        maven { url = uri(mirror) }
        gradlePluginPortal()
    }
    dependencyResolutionManagement.repositories {
        maven { url = uri(google) }
        maven { url = uri(mirror) }
    }
}
'@ | Set-Content -Path (Join-Path $initDir "mirror.gradle.kts") -Encoding UTF8

Write-Host "完成后请重开终端；验证："
java -version
& "C:\gradle\gradle-8.14.3\bin\gradle.bat" --version
