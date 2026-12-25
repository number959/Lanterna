#!/bin/bash
# Uso: costruisci.sh   (JDK 21 + tre file da Google Maven + le classi di Android)
set -e; cd "$(dirname "$0")"; T=../fonti/strumenti; J=$T/android-all-17.jar; rm -rf out; mkdir -p out/gen out/classi out/dex out/firma
exec 2> >(grep -v '^Picked up' >&2)
$T/aapt2/aapt2 compile --dir res -o out/res.zip
$T/aapt2/aapt2 link -I $J --manifest AndroidManifest.xml --min-sdk-version 29 --target-sdk-version 36 -A assets --java out/gen -0 arsc -0 ogg -0 woff2 -o out/base.apk out/res.zip
javac -nowarn --release 11 -encoding UTF-8 -cp $J -d out/classi $(find src out/gen -name '*.java')
java -cp $T/r8-9.6.1.jar com.android.tools.r8.D8 --release --min-api 29 --lib $J --lib $(dirname $(dirname $(readlink -f $(command -v javac)))) --output out/dex $(find out/classi -name '*.class')
python3 -I allinea.py out/base.apk out/dex/classes.dex out/app-senza-firma.apk
[ -f firma/prova.p12 ] || keytool -genkeypair -keystore firma/prova.p12 -storetype PKCS12 -alias app -keyalg RSA -keysize 4096 -validity 12000 -dname "CN=Prova" -storepass:env CHIAVE_PW
javac -nowarn -cp $T/apksig-9.5.3.jar -d out/firma firma/Firma.java
java -cp $T/apksig-9.5.3.jar:out/firma Firma out/app-senza-firma.apk out/app.apk firma/prova.p12
