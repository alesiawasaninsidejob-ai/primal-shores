#!/bin/bash
# Builds a debug-signed Primal Shores APK with the Android SDK command-line tools (no Gradle needed).
set -eo pipefail
SDK=${ANDROID_HOME:-/workspace/android-tools/sdk}; BT=$SDK/build-tools/34.0.0; JAR=$SDK/platforms/android-34/android.jar
cd "$(dirname "$0")"; OUT=build-apk; rm -rf $OUT; mkdir -p $OUT/assets $OUT/classes $OUT/dex
cp ../release/primal-shores.html $OUT/assets/index.html
$BT/aapt2 compile --dir res -o $OUT/res.zip
$BT/aapt2 link -o $OUT/base.apk -I $JAR --manifest AndroidManifest.xml -A $OUT/assets --java $OUT/gen --min-sdk-version 24 --target-sdk-version 34 $OUT/res.zip
javac --release 8 -nowarn -classpath $JAR -d $OUT/classes $(find src $OUT/gen -name '*.java') 2>&1 | { grep -v "warning" || true; }
(cd $OUT/classes && jar cf ../classes.jar .); $BT/d8 --release --min-api 24 --lib $JAR --output $OUT/dex $OUT/classes.jar
cp $OUT/base.apk $OUT/unsigned.apk; python3 -c "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],'a',zipfile.ZIP_DEFLATED); z.write(sys.argv[2],'classes.dex'); z.close()" $OUT/unsigned.apk $OUT/dex/classes.dex
$BT/zipalign -f -p 4 $OUT/unsigned.apk $OUT/aligned.apk
KS=debug.keystore; [ -f $KS ] || keytool -genkeypair -keystore $KS -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US" >/dev/null 2>&1
mkdir -p ../release; $BT/apksigner sign --ks $KS --ks-pass pass:android --key-pass pass:android --ks-key-alias androiddebugkey --out ../release/primal-shores-debug.apk $OUT/aligned.apk
$BT/apksigner verify --print-certs ../release/primal-shores-debug.apk | head -2
ls -la ../release/primal-shores-debug.apk
