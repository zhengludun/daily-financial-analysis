#!/bin/bash
set -e
ROOT=/home/user/Doubao/chats/38445974802003970
SDK=/home/user/build/android-sdk
BT=$SDK/build-tools/34.0.0
JAR=$SDK/platforms/android-34/android.jar
JHOME=/home/user/build/jdk-17.0.21.1+2
export PATH=$JHOME/bin:$PATH
cd "$ROOT/android"

# 版本号单一来源：根目录 VERSION 文件；manifest 必须与之一致
VER="$(cat "$ROOT/VERSION" | tr -d '[:space:]')"
MVN="$(grep -o 'android:versionName="[^"]*"' AndroidManifest.xml | sed 's/.*="//;s/"$//')"
if [ "$VER" != "$MVN" ]; then
  echo "版本不一致：VERSION=$VER，AndroidManifest versionName=$MVN" >&2
  echo "请先把 AndroidManifest.xml 的 versionName 改成 $VER（并同步递增 versionCode）" >&2
  exit 1
fi
echo "version $VER"

rm -rf build
mkdir -p build/gen build/classes build/dex

cp "$ROOT/每日金融分析.html" assets/index.html
echo "assets: $(wc -c < assets/index.html) bytes"

echo "== aapt2 compile =="
$BT/aapt2 compile --dir res -o build/res.zip

echo "== aapt2 link =="
$BT/aapt2 link -o build/base.apk -I "$JAR" --manifest AndroidManifest.xml \
  -R build/res.zip --java build/gen --auto-add-overlay -A assets

echo "== javac =="
find src build/gen -name "*.java" > build/srcs.txt
javac -nowarn -source 1.8 -target 1.8 -classpath "$JAR" -d build/classes @build/srcs.txt

echo "== d8 =="
find build/classes -name "*.class" > build/classes.txt
$BT/d8 --lib "$JAR" --min-api 24 --output build/dex @build/classes.txt

echo "== package =="
cp build/base.apk build/unsigned.apk
cd build
zip -q -j unsigned.apk dex/classes.dex
$BT/zipalign -p -f 4 unsigned.apk aligned.apk
cd ..

if [ ! -f keystore.jks ]; then
  keytool -genkeypair -keystore keystore.jks -alias luke -keyalg RSA -keysize 2048 \
    -validity 10000 -storepass luke123456 -keypass luke123456 \
    -dname "CN=DailyFinance,O=Personal,L=Xiamen,ST=Fujian,C=CN" > /dev/null 2>&1
fi

$BT/apksigner sign --ks keystore.jks --ks-pass pass:luke123456 --key-pass pass:luke123456 \
  --out "每日金融分析.apk" build/aligned.apk
$BT/apksigner verify -v "每日金融分析.apk" | head -4
cp "每日金融分析.apk" "$ROOT/每日金融分析-安卓版.apk"
cp "每日金融分析.apk" "$ROOT/每日金融分析-安卓版-v$VER.apk"
ls -lh "每日金融分析.apk" "$ROOT/每日金融分析-安卓版.apk" "$ROOT/每日金融分析-安卓版-v$VER.apk"
