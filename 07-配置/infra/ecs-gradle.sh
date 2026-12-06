#!/usr/bin/env bash
set -euo pipefail
pkill -f ecs-setup.sh 2>/dev/null || true
pkill -f "curl.*gradle" 2>/dev/null || true
sleep 1
cd /tmp
ok=0
for u in \
  https://mirrors.cloud.tencent.com/gradle/gradle-8.14.3-bin.zip \
  https://mirrors.aliyun.com/gradle/gradle-8.14.3-bin.zip \
  https://services.gradle.org/distributions/gradle-8.14.3-bin.zip; do
  echo "try $u"
  if curl -fL --connect-timeout 15 --max-time 300 -o gradle.zip "$u"; then ok=1; break; fi
done
[ "$ok" = 1 ] || { echo "all mirrors failed"; exit 2; }
ls -lh gradle.zip
mkdir -p /opt/gradle
unzip -q -o gradle.zip -d /opt/gradle
ln -sf /opt/gradle/gradle-8.14.3/bin/gradle /usr/local/bin/gradle
/opt/gradle/gradle-8.14.3/bin/gradle --version | sed -n '1,8p'