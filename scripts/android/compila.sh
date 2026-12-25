# Il guscio Android in $OUT, per la costruzione e per le prove: si include con «source» dopo pezzi.sh, poi «compila <codice> <versione>».
#   base.apk   manifest, risorse e licenze gen/      R.java          classi/   le classi Java
MIN_SDK=29
TARGET_SDK=36   # la 37 chiude la rete locale dietro un permesso nuovo: si cambia solo insieme a quello
export LC_ALL=C.UTF-8 # se no Java scrive «?» al posto delle accentate, e l'ordine dei file dipende dalla lingua del PC

# La JVM scrive su stderr quando legge le opzioni dall'ambiente: qui è rumore.
zitta() { "$@" 2> >(grep -v '^Picked up ' >&2 || true); }

# Nessuna chiamata più nuova di Android 10 fuori da un controllo della versione, nelle classi di $1.
controlla_api() {
  zitta java -cp "$DEPOSITO/animal-sniffer-1.29.2.jar:$DEPOSITO/asm-9.11.1.jar" "$ROOT/scripts/android/ControllaApi.java" "$1" "$DEPOSITO"
}

compila() {
  AAPT2="$OUT/aapt2/aapt2"
  ANDROID_JAR="$DEPOSITO/android-all-17-robolectric-16653203.jar"
  mkdir -p "$OUT/aapt2" "$OUT/gen" "$OUT/classi" "$OUT/assets"
  cp "$ROOT/THIRD_PARTY_NOTICES.md" "$OUT/assets/"
  python3 -I -m zipfile -e "$DEPOSITO/aapt2-9.5.3-16666295-linux.jar" "$OUT/aapt2"
  chmod +x "$AAPT2"
  "$AAPT2" compile --dir "$ROOT/android/res" -o "$OUT/risorse.zip"
  "$AAPT2" link -o "$OUT/base.apk" -I "$ANDROID_JAR" -A "$OUT/assets" --manifest "$ROOT/android/AndroidManifest.xml" --java "$OUT/gen" \
    --min-sdk-version $MIN_SDK --target-sdk-version $TARGET_SDK --version-code "$1" --version-name "$2" "$OUT/risorse.zip"
  # -options e -deprecation: le API vecchie servono finché si arriva ad Android 10.
  zitta javac --release 11 -XDsuppressNotes -encoding UTF-8 -Xlint:all,-options,-deprecation,-classfile -Werror -cp "$ANDROID_JAR" -d "$OUT/classi" \
    "$OUT"/gen/it/starnet/polaris/R.java "$ROOT"/android/src/it/starnet/polaris/*.java
}
