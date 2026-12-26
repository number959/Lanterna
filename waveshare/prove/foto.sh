#!/usr/bin/env bash
# Foto e film dell'app senza la scheda, seguendo un copione (le istruzioni sono in cima a foto.c).
# Uso: waveshare/prove/foto.sh <copione> <cartella>        NUCLEO=<cartella> prende il nucleo da un'altra parte
set -euo pipefail
qui="$(cd "$(dirname "$0")" && pwd)"; nucleo="${NUCLEO:-$qui/../nucleo}"; mkdir -p "$2"
"${CC:-gcc}" -std=c11 -Wall -Wextra -Werror -O2 -g -fsanitize=address,undefined -fno-sanitize-recover=undefined -I"$nucleo" -I"$qui" -o "$2/foto" "$qui/foto.c" "$nucleo"/*.c
"$2/foto" "$1" "$2"
if compgen -G "$2/*.ppm" > /dev/null; then python3 -I "$qui/foto.py" "$2"; fi
for f in "$2"/*.rgb; do
  [ -e "$f" ] || continue
  n="${f%.rgb}"; suono=(); [ -e "$n.pcm" ] && suono=(-f s16le -ar 16000 -ac 1 -i "$n.pcm" -c:a aac -b:a 96k)
  ffmpeg -v error -y -f rawvideo -pixel_format rgb24 -video_size 320x480 -framerate 20 -i "$f" "${suono[@]}" -vf scale=iw*2:-1:flags=neighbor -c:v libx264 -crf 16 -pix_fmt yuv420p -movflags +faststart "$n.mp4"
  echo "$n.mp4"
done
