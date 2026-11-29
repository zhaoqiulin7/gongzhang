#!/usr/bin/env bash
# 工账 Android 构建机初始化（Ubuntu 22.04/24.04，阿里云 ECS）
# 用法：sudo bash ecs-setup.sh
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "请用 sudo bash $0 运行" >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
echo "== 1/6 基础软件 =="
apt-get update -y
apt-get install -y openjdk-17-jdk-headless unzip curl git python3 ca-certificates

echo "== 2/6 目录与 swap（内存 < 8G 时加 2G swap）=="
mkdir -p /opt/android-sdk /opt/gradle /workspace
if [[ ! -f /swapfile ]] && [[ $(awk '/MemTotal/{print int($2/1024/1024)}' /proc/meminfo) -lt 8 ]]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "已添加 2G swap"
fi

echo "== 3/6 Android cmdline-tools =="
CMDLINE_URL="https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
if ! curl -fL --retry 3 --connect-timeout 20 -o /tmp/cmdline-tools.zip "$CMDLINE_URL"; then
  echo "Google 下载失败，请配置代理后重试：export https_proxy=http://IP:PORT" >&2
  exit 2
fi
mkdir -p /opt/android-sdk/cmdline-tools
rm -rf /opt/android-sdk/cmdline-tools/latest
unzip -q /tmp/cmdline-tools.zip -d /opt/android-sdk/cmdline-tools
mv /opt/android-sdk/cmdline-tools/cmdline-tools /opt/android-sdk/cmdline-tools/latest

export ANDROID_HOME=/opt/android-sdk
export ANDROID_SDK_ROOT=/opt/android-sdk
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

echo "== 4/6 SDK 组件与许可 =="
yes | sdkmanager --licenses >/dev/null || true
sdkmanager "platform-tools" "platforms;android-36" "build-tools;36.0.0" || \
  sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0"

echo "== 5/6 Gradle 8.14.3 =="
if [[ ! -x /opt/gradle/gradle-8.14.3/bin/gradle ]]; then
  for url in \
    "https://services.gradle.org/distributions/gradle-8.14.3-bin.zip" \
    "https://mirrors.cloud.tencent.com/gradle/gradle-8.14.3-bin.zip"; do
    if curl -fL --retry 2 --connect-timeout 20 -o /tmp/gradle.zip "$url"; then break; fi
  done
  unzip -q /tmp/gradle.zip -d /opt/gradle
fi
ln -sf /opt/gradle/gradle-8.14.3/bin/gradle /usr/local/bin/gradle

echo "== 6/6 环境变量与 Maven 镜像 =="
cat >/etc/profile.d/android.sh <<'EOF'
export ANDROID_HOME=/opt/android-sdk
export ANDROID_SDK_ROOT=/opt/android-sdk
export PATH=$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:/opt/gradle/gradle-8.14.3/bin:$PATH
EOF
mkdir -p /root/.gradle/init.d
cat >/root/.gradle/init.d/mirror.gradle.kts <<'EOF'
// 国内加速：Google + Maven Central 走阿里云镜像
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
EOF

echo
echo "验证："
java -version 2>&1 | head -2
gradle --version | sed -n '3,6p'
curl -sS -o /dev/null -w "aliyun maven: %{http_code}\n" https://maven.aliyun.com/repository/public/junit/junit/4.13.2/junit-4.13.2.pom || true
curl -sS -o /dev/null -w "google maven: %{http_code}\n" https://dl.google.com/dl/android/maven2/androidx/room/room-runtime/2.8.3/room-runtime-2.8.3.pom || true
echo "完成。重新登录或 source /etc/profile.d/android.sh 后生效。"
