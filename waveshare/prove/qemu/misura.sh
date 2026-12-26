#!/usr/bin/env bash
# Conta le istruzioni di un'immagine su un ESP32-C3 simulato e controlla che i punti disegnati siano gli stessi di gcc.
# Uso: IDF_PATH=<cartella> waveshare/prove/qemu/misura.sh      Serve l'ESP-IDF 5.5 per esp32c3, con QEMU (idf_tools.py install qemu-riscv32).
# Il C3 è della famiglia del C5 ma non è lui: si contano istruzioni, non millisecondi, e la memoria cache non è simulata.
set -euo pipefail
qui="$(cd "$(dirname "$0")" && pwd)"; nucleo="$qui/../../nucleo"; fuori="${FUORI:-$qui/../../../build/waveshare-qemu}"; mkdir -p "$fuori"
"${CC:-gcc}" -std=c11 -Wall -Wextra -Werror -O2 -I"$nucleo" -I"$qui/.." -o "$fuori/misura" "$qui/main/misura.c" "$nucleo"/*.c
"$fuori/misura" > "$fuori/gcc.txt"
command -v idf.py > /dev/null || . "$IDF_PATH/export.sh" > /dev/null
idf.py -C "$qui" -B "$fuori/c3" -D SDKCONFIG="$fuori/c3/sdkconfig" build merge-bin -o "$fuori/flash.bin" --fill-flash-size 4MB > "$fuori/build.log" 2>&1 || { tail -30 "$fuori/build.log"; exit 1; }
timeout 600 qemu-system-riscv32 -M esp32c3 -display none -monitor none -serial "file:$fuori/seriale.txt" -no-reboot -icount shift=0,sleep=off \
  -drive "file=$fuori/flash.bin,if=mtd,format=raw" -global driver=timer.esp32c3.timg,property=wdt_disable,value=true < /dev/null
tr -d '\r' < "$fuori/seriale.txt" | sed -n '/^taratura/,$p' | tee "$fuori/qemu.txt"
grep -q '^FINE' "$fuori/qemu.txt" || { echo "QEMU si è fermato prima della fine: $fuori/seriale.txt" >&2; exit 1; }
impronte() { grep ' | app ' "$1" | cut -d'|' -f1; }
diff <(impronte "$fuori/gcc.txt") <(impronte "$fuori/qemu.txt") || { echo "Le immagini del chip non sono quelle di gcc" >&2; exit 1; }
echo "Le immagini sono uguali a quelle di gcc."
