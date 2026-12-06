#!/usr/bin/env bash
set -euo pipefail
cat >/etc/profile.d/android.sh <<'EOF'
export ANDROID_HOME=/opt/android-sdk
export ANDROID_SDK_ROOT=/opt/android-sdk
export PATH=$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:/opt/gradle/gradle-8.14.3/bin:$PATH
EOF
mkdir -p /root/.gradle/init.d
cat >/root/.gradle/init.d/mirror.gradle.kts <<'EOF'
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
source /etc/profile.d/android.sh
java -version 2>&1 | head -2
gradle --version | sed -n '1,6p'
echo "--- github ---"
GIT_TERMINAL_PROMPT=0 timeout 25 git ls-remote https://github.com/zhaoqiulin7/gongzhang.git 2>&1 | head -3 || echo "https clone blocked"