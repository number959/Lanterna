# Pezzi per costruire e provare l'app Android: si include con «source» (serve $ROOT), poi «pezzi <gruppo>».
# Niente SDK di Android: aapt2, R8 e apksig da Google Maven, le classi di Android compilate da AOSP per Robolectric da Maven Central.
# Ogni file si verifica con l'impronta fissata qui e resta in build/cache-android/ per le volte dopo.
#
# Per aggiornare un pezzo: versione pubblicata da almeno 14 giorni; impronta SHA-256 del file, dopo aver confrontato la sua SHA-1 con
# quella che il deposito ufficiale pubblica accanto (<indirizzo>.sha1). Fatto per tutti il 25/12/2026.
#   apk    servono per costruire: aapt2 (Apache 2.0), R8 (BSD), apksig (Apache 2.0), classi di Android 17 (Apache 2.0)
#   api    il controllo delle chiamate troppo nuove (scripts/android/ControllaApi.java)
#   prove  Robolectric 4.18.1 con le sue dipendenze e le classi di Android 10, 13 e 16: solo per le prove, mai nell'APK
PEZZI_ANDROID="
apk fa1014cb1431622d292ef55ba870e75882ea19987bec541698b912f446a2d08f com/android/tools/build/aapt2/9.5.3-16666295/aapt2-9.5.3-16666295-linux.jar
apk 1067d4bb884a065f7a73119e8adbfecfe260d5c53018a4cb4f2592061cbf62a2 com/android/tools/r8/9.6.1/r8-9.6.1.jar
apk 7ae2e5980c77d853e3513074ee7c822bbdcdcde1668889d17faa7fe8bc8aa821 com/android/tools/build/apksig/9.5.3/apksig-9.5.3.jar
apk 60f983b8bf180fa0790596c22a130c79ecf18b6d991b719de23100d4d6ff61a1 org/robolectric/android-all/17-robolectric-16653203/android-all-17-robolectric-16653203.jar
api 1f8bca194a5de60a481a851018e23ad258c75ae7b4a288fb2bfbd06207daedb1 org/codehaus/mojo/animal-sniffer/1.29.2/animal-sniffer-1.29.2.jar
api ae4e6e10d59d0a1500317764b21881ad883f8550e33c66e6142f7032c6fb566c org/ow2/asm/asm/9.11.1/asm-9.11.1.jar
api 99f4919c3bfd54cd1b5f867c26bd1c7ab23eb42cb0134fcc69f03cd1bb9f29fc com/toasttab/android/gummy-bears-api-29/0.16.0/gummy-bears-api-29-0.16.0.signature
api eb65c738089a0ae2ad236b098377d2380fb103c5e6cdd68516ebcb1894e13c6b com/toasttab/android/gummy-bears-api-30/0.16.0/gummy-bears-api-30-0.16.0.signature
api 7173ed6b51caeea330910e0b7b05e55d249d296fe7954fe64ca789168fe9e0cf com/toasttab/android/gummy-bears-api-31/0.16.0/gummy-bears-api-31-0.16.0.signature
api 28d236d50267f40f365a7e7d997692445e4a570ead614f1681e2227d87a6cbeb com/toasttab/android/gummy-bears-api-33/0.16.0/gummy-bears-api-33-0.16.0.signature
prove ae4e6e10d59d0a1500317764b21881ad883f8550e33c66e6142f7032c6fb566c org/ow2/asm/asm/9.11.1/asm-9.11.1.jar
prove 6a5095ec53726156a78b2cd2efd45bc4e877754eca7c234f61224a53d6bfa661 org/ow2/asm/asm-commons/9.11.1/asm-commons-9.11.1.jar
prove 2b15c3c1b288a9fad3bb2cd6d988ba9521554914ed1f2a2029141fa3f483154a org/ow2/asm/asm-tree/9.11.1/asm-tree-9.11.1.jar
prove 1ed14d1d099dd083042a70e70babc0f03874fd56167094e3f430527dc6035773 org/robolectric/annotations/4.18.1/annotations-4.18.1.jar
prove 6a0914eee6f23c7eed95890c325a74ca79743f7abfa72f5b2051255158bbee0d org/robolectric/junit/4.18.1/junit-4.18.1.jar
prove fc65221504669f0f3de0c646da026d0108b49689045763bfb71a26d9daa5ba6c org/robolectric/nativeruntime/4.18.1/nativeruntime-4.18.1.jar
prove f25c88ce3a02c5f88cf2fb474c2e9c220ec5fa7ba3ac3deeef3d6d26d7861385 org/robolectric/nativeruntime-dist-compat/1.0.20/nativeruntime-dist-compat-1.0.20.jar
prove 10b0c220c058458b52387d30f2790a66c597ad3e47e7bfbcff32993d5f3fa81c org/robolectric/pluginapi/4.18.1/pluginapi-4.18.1.jar
prove eab00f15e1a9215136590199ca103f867ff13c818b636da175c898b3772633af org/robolectric/plugins-maven-dependency-resolver/4.18.1/plugins-maven-dependency-resolver-4.18.1.jar
prove 7e89f0eb99c24ca0ecdd22e8930f71e7f133205f7fab8a33908fcaadd02997aa org/robolectric/resources/4.18.1/resources-4.18.1.jar
prove 218fcb25bc9629262c157ea44af196d33b963ef15966d28fc87513bcdd7fb8b4 org/robolectric/robolectric/4.18.1/robolectric-4.18.1.jar
prove 5e883c877e04c48b155b2147ce1602e695c87be30b8e25d8687b9a3806f48bb5 org/robolectric/sandbox/4.18.1/sandbox-4.18.1.jar
prove 80bb9d40a46676943718c59a2d66e6244b334259a051941c4e94c7ad98f6cab6 org/robolectric/shadowapi/4.18.1/shadowapi-4.18.1.jar
prove 61ff68ef6a7d067538839cb0fb47fda18f3d7755312462ab33107bbc5c82ec33 org/robolectric/shadows-framework/4.18.1/shadows-framework-4.18.1.jar
prove 88b0c34a5d1cd53fab538fd9c94208cf2361c960625a142726dfede05fea636b org/robolectric/utils/4.18.1/utils-4.18.1.jar
prove f80de68e0f8538b6204576af42eeea9e6806426dcf313558d7df16d4cabc4f41 org/robolectric/utils-reflector/4.18.1/utils-reflector-4.18.1.jar
prove 6c61a11420a5cddf3313888e9d335d5eedfbeb9a8da26591470fbfe61f5bf859 com/google/auto/value/auto-value-annotations/1.11.1/auto-value-annotations-1.11.1.jar
prove 2af190b300cbb0b35e248ccf5f4a06b6072030aeb3da7a98ec73abe5b4cb371f org/bouncycastle/bcprov-jdk18on/1.86/bcprov-jdk18on-1.86.jar
prove 4022024808c54211275c7d58ed81e4e13ed8ba170351588cba19f6b947478668 org/conscrypt/conscrypt-openjdk-uber/2.8.0/conscrypt-openjdk-uber-2.8.0.jar
prove 4667724877f1d37a689202da191e23efa7657c62eef93ccdac406eccfe5cdd0a com/google/errorprone/error_prone_annotations/2.50.0/error_prone_annotations-2.50.0.jar
prove 5ff62326b49c308c1d060466ae3cf4aa0e3deaf9295f077a6886048dda3e9b14 androidx/test/espresso/espresso-idling-resource/3.7.0/espresso-idling-resource-3.7.0.aar
prove 56cb7496a06d9f2dca7d3ff76c50a8a30bd18e00a24a3b267d5a31437b278e67 androidx/test/monitor/1.8.0/monitor-1.8.0.aar
prove cbfc3906b19b8f55dd7cfd6dfe0aa4532e834250d7f080bd8d211a3e246b59cb com/google/guava/failureaccess/1.0.3/failureaccess-1.0.3.jar
prove b530942257fb935f8b2cfaa5f8eb5bd59c555fd8e8d01b8ce98912e077ea606c com/google/guava/guava/33.7.2-jre/guava-33.7.2-jre.jar
prove 66fdef91e9739348df7a096aa384a5685f4e875584cce89386a7a47251c4d8e9 org/hamcrest/hamcrest-core/1.3/hamcrest-core-1.3.jar
prove 28b292e60d0d00c496bae88a15b2615f89f781be13670aeac9dc90f189570e07 com/ibm/icu/icu4j/79.1/icu4j-79.1.jar
prove e04ba5195bcd555dc95650f7cc614d151e4bcd52d29a10b8aa2197f3ab89ab9b javax/annotation/javax.annotation-api/1.3.2/javax.annotation-api-1.3.2.jar
prove 91c77044a50c481636c32d916fd89c9118a72195390452c81065080f957de7ff javax/inject/javax.inject/1/javax.inject-1.jar
prove 8e495b634469d64fb8acfa3495a065cbacc8a0fff55ce1e31007be4c16dc57d3 junit/junit/4.13.2/junit-4.13.2.jar
prove 2e194eba45a67dee19a4e272f4a04b18de8054e9f598b094382f6dae0b0e4b5e org/yaml/snakeyaml/2.7/snakeyaml-2.7.jar
prove 243a64470fda0e86a6fddeb0af4c7aa9426ce84e68cbfe18d75ee5da4b7e0b92 com/almworks/sqlite4java/sqlite4java/1.0.392/sqlite4java-1.0.392.jar
prove 700fb3bb88ff346969b955241b86d2f55d395488bf5df1e8eddfbd003980c78a org/robolectric/android-all-instrumented/10-robolectric-5803371-i7/android-all-instrumented-10-robolectric-5803371-i7.jar
prove 1c3fd182c03d47626686ca3b39c4ec5bdb0898b1056f4eb8f96f32c6209a5c04 org/robolectric/android-all-instrumented/13-robolectric-9030017-i7/android-all-instrumented-13-robolectric-9030017-i7.jar
prove 1dbb8f78966631f0483b7e625f279c3b33931de573660645fb2c41d130732a9b org/robolectric/android-all-instrumented/16-robolectric-13921718-2-i7/android-all-instrumented-16-robolectric-13921718-2-i7.jar
"
DEPOSITO="$ROOT/build/cache-android"

# Prima lo specchio di Google di Maven Central: Maven Central rifiuta (429) chi scarica molto dallo stesso indirizzo, come la CI.
scarica_pezzo() {
  local base
  case $2 in
    com/android/* | androidx/*) set -- "$1" "$2" https://dl.google.com/dl/android/maven2 ;;
    *) set -- "$1" "$2" https://maven-central.storage-download.googleapis.com/maven2 https://repo1.maven.org/maven2 ;;
  esac
  for base in "${@:3}"; do
    if curl -fsSL --retry 3 --retry-all-errors --max-time 600 -o "$1.part" "$base/$2"; then
      mv "$1.part" "$1"
      return 0
    fi
  done
  rm -f "$1.part"
  return 1
}

pezzi() {
  local gruppo sum via f got
  mkdir -p "$DEPOSITO"
  while read -r gruppo sum via; do
    [ "$gruppo" = "$1" ] || continue
    f="$DEPOSITO/${via##*/}"
    if [ -f "$f" ] && [ "$(sha256sum "$f" | cut -d' ' -f1)" = "$sum" ]; then continue; fi
    echo "    scarico ${via##*/}"
    scarica_pezzo "$f" "$via" || { echo "Non riesco a scaricare ${via##*/}: controlla la rete e riprova." >&2; return 1; }
    got=$(sha256sum "$f" | cut -d' ' -f1)
    if [ "$got" != "$sum" ]; then
      rm -f "$f"
      echo "L'impronta SHA-256 di ${via##*/} non è quella attesa: $got" >&2
      return 1
    fi
  done <<<"$PEZZI_ANDROID"
}
