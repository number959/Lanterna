#!/usr/bin/env bash
# Prova il nucleo dell'app per il Waveshare con gcc: nessuna scheda, nessun ESP-IDF. Uso: waveshare/prove/prova.sh [nome]
set -euo pipefail
qui="$(cd "$(dirname "$0")" && pwd)"; fuori="${FUORI:-$qui/../../build/waveshare-prove}"; mkdir -p "$fuori"
esito=0
for f in "$qui"/prova_*.c; do
  n="$(basename "$f" .c)"; [ $# -gt 0 ] && [ "$n" != "prova_$1" ] && continue
  "${CC:-gcc}" -std=c11 -Wall -Wextra -Werror -O1 -g -fsanitize=address,undefined -fno-sanitize-recover=undefined -I"$qui/../nucleo" -I"$qui" -o "$fuori/$n" "$f" $(ls "$qui"/../nucleo/*.c) -lm
  "$fuori/$n" || esito=1
done
exit $esito
