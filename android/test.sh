#!/usr/bin/env bash
# APK 页面自动测试：把 assets/index.html 用裸 Electron 以 file:// 打开，模拟 WebView
set -u
ROOT="$(cd "$(dirname "$0")" && pwd)"
PROJ="$(cd "$ROOT/.." && pwd)"
HTML="$ROOT/assets/index.html"
PORT=9447
PROFILE=/tmp/df-apk-profile

if [ -f "$PROJ/每日金融分析.html" ]; then mkdir -p "$ROOT/assets"; cp "$PROJ/每日金融分析.html" "$HTML"; fi
if [ ! -f "$HTML" ]; then echo "缺 assets/index.html，先跑 build.sh"; exit 1; fi

ls /home/user/Doubao/chats/38445974802003970/okx-studio/node_modules/.bin/electron >/dev/null 2>&1 || { echo "缺 electron"; exit 1; }
ELECTRON=/home/user/Doubao/chats/38445974802003970/okx-studio/node_modules/.bin/electron

pkill -9 -x electron >/dev/null 2>&1
sleep 1
pgrep -x Xvfb >/dev/null || (Xvfb :99 -screen 0 1280x1000x24 >/dev/null 2>&1 &)
sleep 1
rm -rf "$PROFILE" "$PROFILE/Local Storage" "$PROFILE/Default/Local Storage"

export DISPLAY=:99 DF_HTML="$HTML"
"$ELECTRON" --no-sandbox --disable-gpu --user-data-dir="$PROFILE" --remote-debugging-port=$PORT \
  "$ROOT/tests/app" >/tmp/df-apk-electron.log 2>&1 &
EPID=$!

for k in $(seq 1 40); do
  curl -s "http://127.0.0.1:$PORT/json" >/dev/null 2>&1 && break
  sleep 0.4
done
sleep 1

DF_PORT=$PORT node "$ROOT/tests/file_test.mjs"
CODE=$?

kill -9 $EPID >/dev/null 2>&1
rm -rf "$PROFILE"
exit $CODE
