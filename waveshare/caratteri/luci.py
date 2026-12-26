#!/usr/bin/env python3
"""Prepara le tabelle del cielo: seno, forma delle luci, granelli piccoli, cielo di fondo e granelli dentro la stella STARNET.

Uso: python3 waveshare/caratteri/luci.py              (servono pillow e numpy)
Scrive waveshare/nucleo/luci.c e luci.h. Il tracciato della stella si legge da core/src/ui/brand-paths.ts, che viene dai master del marchio.
"""
import os, re
import numpy as np
from PIL import Image, ImageDraw

QUI = os.path.dirname(os.path.abspath(__file__))
LARGO, ALTO = 320, 480
TINTE = [(226, 238, 255), (96, 190, 255), (254, 190, 110), (255, 134, 108), (170, 172, 255), (150, 170, 200), (40, 96, 190)]
CIELO = np.array([2, 7, 20], float)
LUCE = [(0, .8, 1), (.16, .4, .85), (.36, 0, .3), (.64, 0, .07), (1, 0, 0)]     # distanza, quanto bianco, quanta luce
NEBBIA = [(0, .5), (.25, .33), (.55, .11), (.8, .025), (1, 0)]
RAGGI = [.5, .75, 1, 1.25, 1.5, 1.75, 2, 2.25]                                  # i granelli piccoli, un quarto di punto alla volta
LATO, SPINTA = 6, 1.9  # a un punto per punto i granelli perdono forza: si spingono


def profilo(d, k): return np.interp(d, [p[0] for p in LUCE], [p[k] for p in LUCE])
def nebbia(d): return np.interp(d, [p[0] for p in NEBBIA], [p[1] for p in NEBBIA])


def main():
    caso = np.random.default_rng(733)
    seni = [round(np.sin(i / 256 * np.pi / 2) * 16384) for i in range(257)]
    d = np.sqrt((np.arange(256) + .5) / 256)
    forma = [[int(round(v)) for v in np.stack([(c + (255 - c) * profilo(d, 1)) * profilo(d, 2) for c in t]).T.ravel()] for t in TINTE]
    luce = [[r << 16 | g << 8 | b for r, g, b in np.array(f).reshape(-1, 3).tolist()] for f in forma]
    # Un granello: quanta luce cade su ognuno dei 6x6 punti attorno, per 4x4 posizioni dentro il punto.
    grani, q = [], (np.arange(LATO * 16) + .5) / 16
    for r in RAGGI:
        for fy in range(4):
            for fx in range(4):
                x, y = np.meshgrid(q - (2 + fx / 4 + .125), q - (2 + fy / 4 + .125))
                a = np.where(np.hypot(x, y) < r, profilo(np.hypot(x, y) / r, 2), 0).reshape(LATO, 16, LATO, 16).mean((1, 3))
                grani += np.clip(np.rint(a * 255 * SPINTA), 0, 255).astype(int).ravel().tolist()
    # Il cielo: quasi nero, sei nebbie blu e la polvere ferma.
    gx, gy = np.meshgrid(np.arange(LARGO // 8 + 1) * 8, np.arange(ALTO // 8 + 1) * 8)
    fondo = np.tile(CIELO, (gx.size, 1)).reshape(*gx.shape, 3)
    for x, y, r, a in [(40, 430, 210, .17), (290, 330, 190, .16), (170, 170, 200, .12), (60, 80, 150, .10), (300, 40, 170, .13), (180, 480, 160, .12)]:
        fondo += nebbia(np.minimum(1, np.hypot(gx - x, gy - y) / r))[..., None] * a * np.array(TINTE[6])
    cielo = [int(round(r)) << 16 | int(round(g)) << 8 | int(round(b)) for r, g, b in fondo.reshape(-1, 3)]
    polvere = []
    for _ in range(230):
        z = caso.random(); polvere.append((int(caso.random() * LARGO * 16), int(caso.random() * ALTO * 16), int(2 * z * z + .4), int(255 * (.10 + .5 * z * z)), 0 if caso.random() > .7 else 1))
    # La stella: i granelli stanno dentro il tracciato del marchio, canale a S compreso.
    ts = open(os.path.join(QUI, '..', '..', 'core', 'src', 'ui', 'brand-paths.ts'), encoding='utf-8').read()
    im = Image.new('L', (460 * 8, 460 * 8)); pen = ImageDraw.Draw(im)
    for nome in ('STAR_LEFT', 'STAR_RIGHT'):
        via = re.search(nome + r' = "([^"]+)"', ts).group(1); punti, qui = [], None
        for c, resto in re.findall(r'([MLCZ])([^MLCZ]*)', via):
            n = [float(v) for v in re.findall(r'-?\d+(?:\.\d+)?', resto)]; p = np.array(n).reshape(-1, 2)
            if c in 'ML': punti += p.tolist(); qui = p[-1]
            for i in range(0, len(p) if c == 'C' else 0, 3):
                a, b, z = p[i:i + 3]
                for k in np.linspace(.05, 1, 20): punti.append(((1 - k) ** 3 * qui + 3 * (1 - k) ** 2 * k * a + 3 * (1 - k) * k * k * b + k ** 3 * z).tolist())
                qui = z
        pen.polygon([((x - 396) * 8, (y - 286) * 8) for x, y in punti], fill=255)
    m = np.asarray(im) > 0; stella = []
    while len(stella) < 1500:
        x, y = 407 + 439 * caso.random(), 296 + 440 * caso.random()
        if m[int((y - 286) * 8), int((x - 396) * 8)]: stella.append((round((x - 626) / 219 * 127), round((y - 516) / 219 * 127), int(caso.random() * 256)))
    testa = '// Fatto da waveshare/caratteri/luci.py: non si scrive a mano. La stella viene dai master del marchio STARNET.\n'
    with open(os.path.join(QUI, '..', 'nucleo', 'luci.h'), 'w', encoding='utf-8') as f:
        f.write('#pragma once\n#include <stdint.h>\n' + testa + f'''enum {{ GRANO_LATO = {LATO}, GRANO_RAGGI = {len(RAGGI)}, STELLA_GRANI = 1500, CIELO_GRANI = {len(polvere)} }};
extern const int16_t SENI[257];                                   // un quarto di giro, 16384 = 1
extern const uint32_t LUCE[7][256];                               // colore di una luce, per distanza al quadrato
extern const uint8_t GRANI[GRANO_RAGGI][16][GRANO_LATO * GRANO_LATO]; // raggio 0,5 + n/4 punti; posizione y*4+x in quarti
extern const uint8_t NEBBIA[256];                                 // forza di una nebbia, per distanza al quadrato
extern const uint32_t CIELO[{(ALTO // 8 + 1) * (LARGO // 8 + 1)}];
extern const struct Granello {{ int16_t x, y; uint8_t r, a, c, libero; }} CIELO_POLVERE[CIELO_GRANI];
extern const struct {{ int8_t x, y; uint8_t c; }} STELLA[STELLA_GRANI]; // -127..127: il raggio della stella
''')
    riga = lambda v: ','.join(map(str, v))
    with open(os.path.join(QUI, '..', 'nucleo', 'luci.c'), 'w', encoding='utf-8') as f:
        f.write('#include "luci.h"\n' + testa + 'const int16_t SENI[257] = {' + riga(seni) + '};\nconst uint32_t LUCE[7][256] = {\n' + ',\n'.join('{' + riga(l) + '}' for l in luce) + '};\n')
        f.write('const uint8_t GRANI[GRANO_RAGGI][16][GRANO_LATO * GRANO_LATO] = {\n' + ',\n'.join('{' + ','.join('{' + riga(grani[(i * 16 + j) * 36:(i * 16 + j + 1) * 36]) + '}' for j in range(16)) + '}' for i in range(len(RAGGI))) + '};\n')
        f.write('const uint8_t NEBBIA[256] = {' + riga(np.rint(nebbia(d) * 255).astype(int)) + '};\n')
        f.write('const uint32_t CIELO[] = {' + riga(cielo) + '};\nconst struct Granello CIELO_POLVERE[CIELO_GRANI] = {' + ','.join('{%d,%d,%d,%d,%d,0}' % p for p in polvere) + '};\n')
        f.write('const __typeof__(STELLA[0]) STELLA[STELLA_GRANI] = {' + ','.join('{%d,%d,%d}' % s for s in stella) + '};\n')
    print('fatto:', len(polvere), 'granelli nel cielo,', len(stella), 'nella stella')


main()
