#!/usr/bin/env bash
# Prova il guscio Android senza telefono: le parti pure in Java normale e l'app vera in Robolectric (Android 10, 13 e 16), con un agente
# finto che è un processo vero. Serve Java 21 (Android 16 lo vuole), più quello che serve a scripts/build-android.sh.
#
# Uso:  scripts/android/prove.sh [classe o classe#prova ...]
# Con AGENTE=<programma> prova anche il guscio con l'agente vero, compilato per questo PC:
#   (cd windows && go build -o ../build/agente ./telefono) && AGENTE=build/agente scripts/android/prove.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="$ROOT/build/android-prove"
. "$ROOT/scripts/android/pezzi.sh"
. "$ROOT/scripts/android/compila.sh"

echo "==> Pezzi per le prove"
pezzi apk
pezzi api
pezzi prove

echo "==> Guscio e prove"
rm -rf "$OUT"
mkdir -p "$OUT/prove/com/android/tools" "$OUT/lib" "$OUT/tmp" "$OUT/aar"
compila 14000 0.14.0+prova
cp "$ROOT/scripts/android/prove/agente-finto.py" "$OUT/lib/libpolaris.so"
if [ -n "${AGENTE:-}" ]; then
  mkdir "$OUT/vero"
  cp "$AGENTE" "$OUT/vero/libpolaris.so"
fi
CP="$OUT/classi"
while read -r gruppo _ via; do
  f="$DEPOSITO/${via##*/}"
  case "$gruppo $f" in
    prove*/android-all-instrumented-*) ;; # le carica Robolectric
    prove*.aar)
      python3 -I -c 'import sys, zipfile; open(sys.argv[2], "wb").write(zipfile.ZipFile(sys.argv[1]).read("classes.jar"))' "$f" "$OUT/aar/${via##*/}.jar"
      CP="$CP:$OUT/aar/${via##*/}.jar"
      ;;
    prove*) CP="$CP:$f" ;;
  esac
done <<<"$PEZZI_ANDROID"
# Le classi di Android servono per compilare; mentre le prove girano le dà Robolectric.
zitta javac --release 21 -XDsuppressNotes -encoding UTF-8 -Xlint:none -cp "$CP:$ANDROID_JAR" -d "$OUT/prove" "$ROOT"/scripts/android/prove/it/starnet/polaris/*.java
cat >"$OUT/prove/com/android/tools/test_config.properties" <<EOF
android_merged_manifest=$ROOT/android/AndroidManifest.xml
android_resource_apk=$OUT/base.apk
android_custom_package=it.starnet.polaris
EOF

echo "==> Il controllo delle API vede gli errori messi apposta"
mkdir -p "$OUT/api"
zitta javac --release 11 -encoding UTF-8 -Xlint:none -cp "$ANDROID_JAR" -d "$OUT/api" "$ROOT"/scripts/android/prove/api/it/starnet/polaris/*.java
if controlla_api "$OUT/api" >"$OUT/api.txt" 2>&1; then
  echo "Il controllo delle API non ha visto niente." >&2
  exit 1
fi
trovate=$(grep -o 'Sbagliata.class:[0-9]*' "$OUT/api.txt" | cut -d: -f2 | sort -n | paste -sd' ')
[ "$trovate" = "13 17 21 25" ] || { cat "$OUT/api.txt" >&2; echo "Righe attese 13 17 21 25, trovate: $trovate" >&2; exit 1; }

echo "==> Prove"
CLASSI=("$@")
if [ ${#CLASSI[@]} = 0 ]; then CLASSI=(DatiTest GuscioTest); fi
zitta java -XX:+EnableDynamicAgentLoading -Djava.io.tmpdir="$OUT/tmp" -Drobolectric.offline=true -Drobolectric.dependency.dir="$DEPOSITO" \
  -Dpolaris.lib="$OUT/lib" -Dpolaris.agente="${AGENTE:+$OUT/vero}" -cp "$OUT/prove:$CP:$ANDROID_JAR" it.starnet.polaris.Prove "${CLASSI[@]}" \
  2> >(grep --line-buffered -v '^Intent = ' >&2) # Robolectric racconta i messaggi del telefono che nessuno aspetta
