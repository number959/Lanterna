#!/usr/bin/env bash
# Monta la pagina di prova: il programma della scheda compilato per il browser, dentro un solo file HTML che non chiede niente alla rete.
# Uso: waveshare/pagina/monta.sh        NUCLEO=<cartella> prende il nucleo da un'altra parte
set -euo pipefail
qui="$(cd "$(dirname "$0")" && pwd)"; nucleo="${NUCLEO:-$qui/../nucleo}"; fuori="${FUORI:-$qui/../../build/waveshare-pagina}"; mkdir -p "$fuori"
# --stack-first: se la pila non basta il programma si ferma, invece di scrivere sopra i dati.
clang --target=wasm32 -std=c11 -O2 -nostdlib -ffreestanding -mbulk-memory -Wall -Wextra -I"$qui" -I"$nucleo" \
  -Wl,--no-entry,--strip-all,--stack-first -o "$fuori/programma.wasm" "$qui/ponte.c" "$nucleo"/*.c
python3 -I - "$qui/pagina.html" "$fuori/programma.wasm" "$fuori/prova-waveshare.html" <<'FINE'
import base64, sys
pagina, programma, esito = sys.argv[1:]
prima, dopo = open(pagina, encoding='utf-8').read().split('@PROGRAMMA@')
open(esito, 'w', encoding='utf-8').write(prima + base64.b64encode(open(programma, 'rb').read()).decode() + dopo)
FINE
stat -c '%n: %s byte' "$fuori/programma.wasm" "$fuori/prova-waveshare.html"
