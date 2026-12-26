#!/usr/bin/env bash
# Costruisce su Linux il programma per la scheda Waveshare ESP32-C5-Touch-LCD-3.5. In build/ lascia:
#   STARNET-Polaris-Waveshare-<versione>.bin           un file solo, da scrivere all'indirizzo 0x0
#   STARNET-Polaris-Waveshare-<versione>.bin.sha256
#   STARNET-Polaris-Waveshare-<versione>-licenze.txt   i testi di licenza di quello che c'è dentro: vanno dati insieme al programma
#
# Uso:  IDF_PATH=<cartella dell'ESP-IDF 5.5.4> scripts/build-waveshare.sh
#   Servono i suoi strumenti (./install.sh esp32c5) e i caratteri di core/ (cd core && npm ci).
#   VERSION=X.Y.Z   versione, come per Windows; senza, 0.14.0+<commit>
#
# Per scriverlo sulla scheda collegata con la USB:  python -m esptool --chip esp32c5 write_flash 0x0 <file>.bin
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${VERSION:-0.14.0+$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo dev)}"
NOME="STARNET-Polaris-Waveshare-$VERSION"
OUT="$ROOT/build/waveshare"
CARATTERI="$ROOT/core/node_modules/@fontsource-variable"

ferma() {
  echo "$*" >&2
  exit 1
}

[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(\+[0-9A-Za-z.-]+)?$ ]] && [ ${#VERSION} -lt 32 ] || ferma "Versione non valida: «$VERSION». Serve X.Y.Z."
[ -f "${IDF_PATH:-}/tools/cmake/project.cmake" ] || ferma "Manca l'ESP-IDF: IDF_PATH deve indicare la sua cartella."
[ -f "$CARATTERI/inter/LICENSE" ] || ferma "Mancano i caratteri: cd core && npm ci"
"$ROOT/waveshare/prove/solo_ascolto.sh"
command -v idf.py > /dev/null || . "$IDF_PATH/export.sh" > /dev/null

echo "==> Programma $VERSION"
rm -rf "$ROOT/build/waveshare" # le opzioni si rileggono sempre da sdkconfig.defaults
mkdir -p "$OUT"
idf.py -C "$ROOT/waveshare" -B "$OUT" -D SDKCONFIG="$OUT/sdkconfig" -D PROJECT_VER="$VERSION" build merge-bin -f raw -o "$ROOT/build/$NOME.bin" > "$OUT/build.log" 2>&1 ||
  { tail -40 "$OUT/build.log"; ferma "La compilazione non è riuscita: $OUT/build.log"; }

echo "==> Licenze"
python3 -I - "$OUT/polaris-waveshare.map" "$IDF_PATH" "$ROOT/waveshare/managed_components" "$CARATTERI" "$VERSION" > "$ROOT/build/$NOME-licenze.txt" <<'FINE'
"""Dalla mappa del programma, i componenti che ci sono finiti dentro; di ognuno, i testi di licenza che stanno nella sua cartella."""
import pathlib, re, sys
mappa, idf, aggiunti, caratteri = map(pathlib.Path, sys.argv[1:5])
testo = mappa.read_text(errors='replace')
testo = testo[testo.index('Linker script and memory map'):]
# Una riga per ogni pezzo: indirizzo, lunghezza, archivio(oggetto). Quelli scartati stanno all'indirizzo zero.
archivi = {a for dove, quanto, a in re.findall(r'\s0x([0-9a-f]+)\s+0x([0-9a-f]+)\s+(\S+\.a)\(', testo) if int(dove, 16) and int(quanto, 16)}
voci = {'ESP-IDF 5.5.4, Espressif Systems': [idf / 'LICENSE', idf / 'docs/en/COPYRIGHT.rst']}
for a in sorted(archivi):
    nome = (re.match(r'esp-idf/([^/]+)/', a) or re.search(r'/components/([^/]+)/', a) or [None, None])[1]
    if nome in ('main', 'nucleo'): continue
    if nome is None:  # le librerie del compilatore: <strumenti>/riscv32-esp-elf/lib/... o <strumenti>/lib/gcc/...
        strumenti = pathlib.Path(a[:a.index('/bin/../')]) / 'share/licenses'
        voci['newlib (libc, libm)'] = [strumenti / 'newlib/COPYING.NEWLIB']
        voci['GCC (libgcc, libstdc++)'] = [strumenti / 'gcc/COPYING.RUNTIME', strumenti / 'gcc/COPYING3']
        continue
    cartella = next(c for c in (idf / 'components' / nome, aggiunti / nome) if c.is_dir())
    licenze = sorted(f for f in cartella.rglob('*') if re.match(r'(LICEN[SC]E|COPYING|NOTICE)', f.name, re.I) and f.is_file())
    if nome == 'wpa_supplicant': licenze.append(cartella / 'README') # COPYING rimanda qui
    if nome == 'newlib': licenze = [] # c'è già, con le librerie del compilatore
    if licenze or cartella.parent == aggiunti: voci[nome.replace('__', '/')] = licenze
for nome in ('inter', 'saira'): voci[f'Caratteri: {nome.capitalize()}'] = [caratteri / nome / 'LICENSE']
print(f'''STARNET Polaris per Waveshare {sys.argv[5]}: componenti di terze parti

Il programma contiene i componenti elencati qui sotto. Ciascuno resta soggetto alla propria licenza, riportata per intero.
Il marchio STARNET appartiene al suo titolare e non è coperto da queste licenze.
I comandi di avvio dello schermo vengono da espressif/esp_lcd_st7796 1.0.0 (Espressif Systems, licenza Apache 2.0, la stessa dell'ESP-IDF).

Music: «Artemis» by Scott Buckley – released under CC-BY 4.0. www.scottbuckley.com.au
La musica dell'accensione viene da «Artemis» di Scott Buckley (https://www.scottbuckley.com.au/library/artemis/), con licenza Creative Commons
Attribuzione 4.0 Internazionale (CC BY 4.0, testo completo su https://creativecommons.org/licenses/by/4.0/legalcode.it): è tagliata, sfumata,
a un canale e a 16 kHz.
''')
print('\n'.join('- ' + v for v in voci))
testi = {}  # un testo uguale per più componenti si scrive una volta sola
for voce, file in voci.items():
    if not file: sys.exit(f'Licenza non trovata: {voce}')
    for f in file: testi.setdefault(f.read_text(encoding='utf-8', errors='replace').strip('\n'), []).append(f'{voce}: {f.name}')
for t, di in testi.items(): print('', '=' * 100, *dict.fromkeys(di), '=' * 100, '', t, sep='\n')
FINE

cd "$ROOT/build"
sha256sum "$NOME.bin" > "$NOME.bin.sha256"
echo "==> build/$NOME.bin ($(stat -c %s "$NOME.bin") byte)"
cat "$NOME.bin.sha256"
