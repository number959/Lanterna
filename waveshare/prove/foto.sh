#!/usr/bin/env bash
# Foto e film dell'app senza la scheda, seguendo un copione (le istruzioni sono in cima a foto.c).
# Uso: waveshare/prove/foto.sh <copione> <cartella nuova>        NUCLEO=<cartella> prende il nucleo da un'altra parte
set -euo pipefail
qui="$(cd "$(dirname "$0")" && pwd)"; nucleo="${NUCLEO:-$qui/../nucleo}"; mkdir -p "$2"
"${CC:-gcc}" -std=c11 -Wall -Wextra -Werror -O2 -g -fsanitize=address,undefined -fno-sanitize-recover=undefined -I"$nucleo" -I"$qui" -o "$2/foto" "$qui/foto.c" "$nucleo"/*.c
"$2/foto" "$1" "$2"
if compgen -G "$2/*.ppm" > /dev/null; then python3 -I "$qui/foto.py" "$2"; fi
for f in "$2"/*.rgb; do
  [ -e "$f" ] || continue
  n="${f%.rgb}"
  ffmpeg -v error -y -f rawvideo -pixel_format rgb24 -video_size 320x480 -framerate 20 -i "$f" -f s16le -ar 16000 -ac 1 -i "$n.pcm" \
    -c:a aac -b:a 96k -vf scale=iw*2:-1:flags=neighbor -c:v libx264 -crf 16 -pix_fmt yuv420p -movflags +faststart "$n.mp4"
  echo "$n.mp4"
  echo "$(basename "$f"): $(($(stat -c %s "$f") / 460800)) immagini da 320x480, 3 byte per punto (rosso, verde, blu), 20 al secondo. $(basename "$n.pcm"): un canale, 16000 campioni al secondo da 16 bit con segno, il byte basso prima." | tee "$n.txt"
done
