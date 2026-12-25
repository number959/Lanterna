#!/usr/bin/env bash
# Costruisce l'app Android di STARNET Polaris su Linux, senza l'SDK di Google:
#   build/STARNET-Polaris-<versione>-android.apk  e  .sha256   (Android 10 e successivi, telefoni a 64 bit)
#
# Uso:  scripts/build-android.sh      Servono Go, Node.js, Java 17 o più (JDK), Python 3 e curl.
#   VERSION=X.Y.Z   versione, come per Windows; senza, 0.14.0+<commit>
#   CHIAVE_FILE, CHIAVE_PW   la chiave vera (PKCS12, RSA) e la sua password. Senza, una chiave di prova che nasce e muore qui: il file si
#                   chiama «…-android-prova.apk», e per passare alla versione definitiva l'app va disinstallata.
#   CHIAVE_PROVA=<file .p12>   la chiave di prova resta in questo file, e se manca nasce lì: ogni prova si installa sopra quella di prima
#   AGENTE=<file>   solo per prova: mette questo programma al posto dell'agente, senza costruire la pagina e l'agente
#
# La chiave vera si fa una volta sola, sul PC di Giovanni, e non entra mai nel repository. Chi la perde non può più aggiornare l'app:
#   keytool -genkeypair -storetype PKCS12 -keystore polaris.p12 -alias polaris -keyalg RSA -keysize 4096 -validity 10950 -dname "CN=STARNET"
#
# Codice di versione: X*1000000 + Y*1000 + Z (0.14.0 = 14000, 1.2.3 = 1002003). Android accetta un aggiornamento solo se il codice non
# scende: Y e Z stanno sotto 1000, e quello che segue il + non conta.
set -euo pipefail
export -n CHIAVE_FILE CHIAVE_PW # npm fa girare codice di molti altri: la password la vedono solo keytool e Firma.java

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${VERSION:-0.14.0+$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo dev)}"
OUT="$ROOT/build/android"
export GOTOOLCHAIN="${GOTOOLCHAIN:-auto}"
. "$ROOT/scripts/android/pezzi.sh"
. "$ROOT/scripts/android/compila.sh"

ferma() {
  echo "$*" >&2
  exit 1
}

[[ "$VERSION" =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})(\+[0-9A-Za-z.-]+)?$ ]] || ferma "Versione non valida: «$VERSION». Serve X.Y.Z, con numeri sotto 1000."
CODICE=$((10#${BASH_REMATCH[1]} * 1000000 + 10#${BASH_REMATCH[2]} * 1000 + 10#${BASH_REMATCH[3]}))
command -v javac >/dev/null || ferma "Manca Java: serve un JDK 17 o più nuovo."
[ "$(zitta java -XshowSettings:properties -version 2>&1 | sed -n 's/.*java.specification.version = //p')" -ge 17 ] || ferma "Serve Java 17 o più nuovo."

NOME="STARNET-Polaris-$VERSION-android"
[[ "$(realpath -m "${CHIAVE_FILE:-${CHIAVE_PROVA:-/}}")" != "$OUT"/* ]] || ferma "La chiave non può stare in build/android: si svuota a ogni costruzione."
rm -rf "$OUT"
mkdir -p "$OUT"
if [ -n "${CHIAVE_FILE:-}" ]; then
  [ -f "$CHIAVE_FILE" ] || ferma "Non trovo la chiave: $CHIAVE_FILE"
  [ -n "${CHIAVE_PW:-}" ] || ferma "Manca la password della chiave: mettila nella variabile CHIAVE_PW."
  [ -z "${CHIAVE_PROVA:-}" ] || ferma "CHIAVE_FILE o CHIAVE_PROVA: si firma con una chiave sola."
  [ -z "${AGENTE:-}" ] || ferma "AGENTE serve solo alle prove: non si firma con la chiave vera."
  CHIAVE_FILE="$(realpath "$CHIAVE_FILE")" # più sotto si cambia cartella
else
  [ -z "${CHIAVE_PW:-}" ] || ferma "C'è CHIAVE_PW ma manca CHIAVE_FILE, il file della chiave."
  NOME="$NOME-prova"
  CHIAVE_FILE="$(realpath -m "${CHIAVE_PROVA:-$OUT/prova.p12}")"
  CHIAVE_PW=chiave-di-prova # è scritta qui, quindi non protegge niente: chi ha il file firma prove come queste
  if [ ! -f "$CHIAVE_FILE" ]; then
    DETTO=$(CHIAVE_PW="$CHIAVE_PW" keytool -genkeypair -storetype PKCS12 -keystore "$CHIAVE_FILE" -storepass:env CHIAVE_PW -alias polaris \
      -keyalg RSA -keysize 3072 -validity 10950 -dname "CN=STARNET Polaris (chiave di prova)" 2>&1) || ferma "La chiave di prova non nasce: $DETTO"
  fi
fi
APK="$ROOT/build/$NOME.apk"

if [ -n "${AGENTE:-}" ]; then
  echo "==> Agente dato da fuori, solo per prova: $AGENTE"
  cp "$AGENTE" "$OUT/libpolaris.so"
else
  [ -f "$ROOT/windows/telefono/main.go" ] || ferma "Manca windows/telefono/, il programma Go dell'app: unisci il lavoro che lo contiene, o indica AGENTE=<file> per una prova."
  echo "==> Pagina"
  cd "$ROOT/core"
  [ -d node_modules ] || npm ci --no-audit --no-fund
  npm run build
  ASSETS="$ROOT/windows/internal/assets/dist"
  find "$ASSETS" -mindepth 1 -not -name .gitkeep -delete
  cp -r "$ROOT/core/dist/." "$ASSETS/"
  cp "$ROOT/core/dist-engine/engine.js" "$ASSETS/engine.js"
  cp "$ROOT/THIRD_PARTY_NOTICES.md" "$ASSETS/licenze.txt" # l'agente lo dà alla pagina come /licenze.txt

  echo "==> Agente ($VERSION, android/arm64)"
  cd "$ROOT/windows"
  CGO_ENABLED=0 GOOS=android GOARCH=arm64 go build -trimpath -buildvcs=false -ldflags "-s -w -X main.version=$VERSION" -o "$OUT/libpolaris.so" ./telefono
fi

echo "==> Pezzi"
pezzi apk
pezzi api

echo "==> Guscio"
compila "$CODICE" "$VERSION"
controlla_api "$OUT/classi"
mkdir -p "$OUT/dex"
find "$OUT/classi" -name '*.class' | sort >"$OUT/classi.txt"
zitta java -cp "$DEPOSITO/r8-9.6.1.jar" com.android.tools.r8.D8 --release --min-api $MIN_SDK --lib "$ANDROID_JAR" \
  --lib "$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")" --output "$OUT/dex" @"$OUT/classi.txt"

echo "==> Firma"
rm -f "$APK" "$APK.sha256"
CERTIFICATO=$(CHIAVE_FILE="$CHIAVE_FILE" CHIAVE_PW="$CHIAVE_PW" zitta java -cp "$DEPOSITO/apksig-9.5.3.jar" "$ROOT/scripts/android/Firma.java" \
  "$OUT/base.apk" "$OUT/dex/classes.dex" "$OUT/libpolaris.so" "$OUT/polaris.apk")
python3 -I "$ROOT/scripts/android/controlla.py" "$OUT/polaris.apk" "$AAPT2" "$VERSION" "$CODICE" || ferma "L'APK non è come dovrebbe."
mv "$OUT/polaris.apk" "$APK"
(cd "$ROOT/build" && sha256sum "$NOME.apk" >"$NOME.apk.sha256")
rm -f "$OUT/prova.p12"

echo "==> Pronto: $APK"
echo "    dimensione   $(stat -c %s "$APK") byte"
echo "    versione     $VERSION (codice $CODICE), Android 10 e successivi"
echo "    SHA-256      $(cut -d' ' -f1 "$APK.sha256")"
echo "    certificato  $CERTIFICATO"
if [[ "$NOME" == *-prova ]]; then echo "    Firmato con una chiave di prova: prima della versione definitiva l'app va disinstallata."; fi
