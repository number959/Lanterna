"""La musica con cui si accende l'app per lo schermo Waveshare, da «Artemis» di Scott Buckley (CC BY 4.0, www.scottbuckley.com.au).

    python3 scripts/musica/scheda.py <Artemis.mp3>

È il pezzo in cui su Polaris si accende la stella (`finale` in genera.py), a un canale e 16 kHz, come vuole l'altoparlante della scheda.
Scrive waveshare/nucleo/musica.c e musica.h: campioni interi, così la scheda li suona senza decodificare niente.
"""
import pathlib
import sys

import numpy as np

import genera as g

ACCENDE = 1.9  # secondi dall'inizio: la stella dell'apertura è completa (p_avvio in waveshare/nucleo/app.c) e fiorisce l'accordo
PASSO = 3  # da 48 a 16 kHz
FATTO = '// Fatto da scripts/musica/scheda.py: non si scrive a mano. Da «Artemis» di Scott Buckley, CC BY 4.0, www.scottbuckley.com.au:\n// tagliata, sfumata, a un canale e 16 kHz.\n'

g.ARTEMIS = g.leggi(sys.argv[1])
x = g.sfuma(g.pezzo(g.UNIONE - ACCENDE, g.FINE), 0.08, 3.5).mean(0, keepdims=True)
x = g.limita(g.sotto(x, 7200, 24) * g.VOLUME)[0, ::PASSO]  # sotto i 7,2 kHz: quello che sta sopra gli 8 tornerebbe giù come fischio
y = (x * 32767 + g.rng.uniform(-0.5, 0.5, len(x))).round().astype(int)
y[0] = y[-1] = 0

nucleo = pathlib.Path(__file__).resolve().parents[2] / 'waveshare/nucleo'
righe = [','.join(map(str, y[i:i + 32])) for i in range(0, len(y), 32)]
(nucleo / 'musica.c').write_text(FATTO + '#include "musica.h"\nconst int16_t MUSICA[MUSICA_CAMPIONI] = {\n' + ',\n'.join(righe) + '};\n')
(nucleo / 'musica.h').write_text(f'''#pragma once
#include <stdint.h>
{FATTO}enum {{ MUSICA_CAMPIONI = {len(y)}, MUSICA_ACCENDE_MS = {round(ACCENDE * 1000)} }}; // a 16 kHz; quando fiorisce l'accordo si accende la stella
extern const int16_t MUSICA[MUSICA_CAMPIONI];
''')
print(f'{len(y)} campioni, {len(y) / 16000:.2f} s, picco {abs(y).max()}, {g.forza(np.repeat(x[None] , PASSO, 1)):.1f} LUFS nel punto più forte')
