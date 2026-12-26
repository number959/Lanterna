#!/usr/bin/env python3
"""Prepara i caratteri dello schermo: Inter e Saira (licenza OFL 1.1), gli stessi di Polaris, già trasformati in punti.

Uso: python3 waveshare/caratteri/genera.py            (servono fonttools, brotli, uharfbuzz, pillow, numpy)
Scrive waveshare/nucleo/caratteri.c e caratteri.h. Si rilancia solo se cambia una misura o un segno.
Ogni lettera è disegnata 8 volte più grande e poi ridotta: bordi puliti e posizione al quarto di punto, senza motore di caratteri sulla scheda.
"""
import io, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
import uharfbuzz as hb

QUI = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(QUI, '..', '..', 'core', 'node_modules', '@fontsource-variable')
SEGNI = '’‘“”«»−–…·°'
ITALIANO = ''.join(map(chr, range(32, 127))) + 'àèéìòùÀÈÉÌÒÙ' + SEGNI
COMPLETO = ''.join(map(chr, range(32, 127))) + ''.join(chr(c) for c in range(0xA1, 0x100) if c != 0xAD) + '’‘“”−–…'
CIFRE = '0123456789−'
# nome, famiglia, peso, punti, segni, posizioni al quarto di punto, ombra
TAGLI = [
    ('PICCOLO', 'inter', 400, 15, COMPLETO, 4, True), ('TESTO', 'inter', 400, 16, COMPLETO, 4, True), ('CORPO', 'inter', 400, 17, COMPLETO, 4, True),
    ('FORTE', 'inter', 600, 16, COMPLETO, 4, True), ('FORTE_18', 'inter', 600, 18, COMPLETO, 4, True), ('TITOLO', 'saira', 300, 29, ITALIANO, 2, True),
    ('GRANDE', 'saira', 300, 44, ITALIANO, 1, True), ('NUMERO', 'saira', 300, 86, CIFRE, 1, False),
]
S = 8  # quanto si ingrandisce prima di ridurre


def taglio(famiglia, peso):
    f = TTFont(os.path.join(FONT, famiglia, 'files', f'{famiglia}-latin-wght-normal.woff2'))
    f = instancer.instantiateVariableFont(f, {'wght': peso})
    f.flavor = None
    b = io.BytesIO(); f.save(b)
    return b.getvalue()


def punti(font, segno, fase, px):
    """Copertura 0..1 del segno, con l'origine spostata di fase quarti di punto. Restituisce (matrice, x, y) rispetto alla linea di base."""
    m, W, H = 4, int(px * 2.2) + 8, int(px * 2) + 8
    im = Image.new('L', (W * S, H * S)); base = int(px * 1.4)
    ImageDraw.Draw(im).text(((m * 4 + fase) * S // 4, base * S), segno, fill=255, font=font, anchor='ls')
    a = np.asarray(im, np.float32).reshape(H, S, W, S).mean((1, 3)) / 255
    r, c = np.where(a > 1 / 34)
    if not len(r): return np.zeros((0, 0), np.float32), 0, 0
    y0, y1, x0, x1 = r.min(), r.max() + 1, c.min(), c.max() + 1
    return a[y0:y1, x0:x1], x0 - m, y0 - base


def ombra(a, x, y):
    """L'alone scuro che stacca le parole dalla polvere: metà risoluzione, un valore ogni 2x2 punti."""
    M = 6; h, w = a.shape
    H, W = (h + 2 * M + 1) // 2 * 2, (w + 2 * M + 1) // 2 * 2
    b = np.zeros((H, W), np.float32); b[M:M + h, M:M + w] = a
    k = np.exp(-np.arange(-M, M + 1) ** 2 / (2 * 2.1 ** 2)); k /= k.sum()
    for asse in (0, 1): b = np.apply_along_axis(lambda v: np.convolve(v, k, 'same'), asse, b)
    b = np.clip(b * 2.6, 0, 1).reshape(H // 2, 2, W // 2, 2).mean((1, 3))
    return b, x - M, y - M


def impacca(a):
    q = np.clip(np.rint(a * 15), 0, 15).astype(np.uint8)
    if q.shape[1] % 2: q = np.pad(q, ((0, 0), (0, 1)))
    return (q[:, ::2] | q[:, 1::2] << 4).tobytes()


def main():
    segni = sorted(set(''.join(t[4] for t in TAGLI)), key=ord); assert len(segni) < 256
    dati, glifi, coppie, fonti = bytearray(), [], [], []
    for nome, fam, peso, px, ammessi, fasi, conombra in TAGLI:
        ttf = taglio(fam, peso); font = ImageFont.truetype(io.BytesIO(ttf), px * S, layout_engine=ImageFont.Layout.BASIC)
        faccia = hb.Face(ttf); hf = hb.Font(faccia); upem = faccia.upem

        def largo(s):
            b = hb.Buffer(); b.add_str(s); b.guess_segment_properties(); hb.shape(hf, b, {'liga': False, 'calt': False, 'kern': True})
            return sum(p.x_advance for p in b.glyph_positions) * px * 16 / upem
        g0, soli = len(glifi), {c: largo(c) for c in ammessi}
        for c in segni:
            for f in range(fasi):
                if c not in ammessi: glifi.append((0, 0, 0, 0, 0, 0)); continue
                a, x, y = punti(font, c, f, px); glifi.append((len(dati), a.shape[1] if a.size else 0, a.shape[0], x, y, round(soli[c]))); dati += impacca(a) if a.size else b''
        o0 = -1
        if conombra:
            o0 = len(glifi)
            for c in segni:
                a, x, y = punti(font, c, 0, px) if c in ammessi else (np.zeros((0, 0)), 0, 0)
                if not a.size: glifi.append((0, 0, 0, 0, 0, 0)); continue
                b, x, y = ombra(a, x, y); glifi.append((len(dati), b.shape[1], b.shape[0], x, y, 0)); dati += impacca(b)
        k0 = len(coppie)
        for i, a in enumerate(segni):
            for j, b in enumerate(segni):
                if a in ammessi and b in ammessi and ' ' not in (a, b):
                    k = round(largo(a + b) - soli[a] - soli[b])
                    if abs(k) >= 4: coppie.append((i, j, k))
        fonti.append((nome, g0, fasi, o0, k0, len(coppie) - k0, px))
    testa = '// Fatto da waveshare/caratteri/genera.py: non si scrive a mano. Inter e Saira, licenza SIL Open Font License 1.1.\n'
    with open(os.path.join(QUI, '..', 'nucleo', 'caratteri.h'), 'w', encoding='utf-8') as f:
        f.write('#pragma once\n#include <stdint.h>\n' + testa + 'typedef enum { ' + ', '.join(t[0] for t in TAGLI) + ''', CARATTERI } Carattere;
typedef struct { uint32_t da; uint8_t w, h; int8_t x, y; uint16_t avanza; } Glifo; // avanza in sedicesimi di punto
typedef struct { uint8_t a, b; int8_t k; } Coppia;                                  // sedicesimi di punto
typedef struct { uint16_t glifi; uint8_t fasi, px; int16_t ombra; uint16_t coppie, n_coppie; } Taglio;
enum { SEGNI = %d };
extern const Taglio TAGLI[CARATTERI];
extern const Glifo GLIFI[];
extern const Coppia COPPIE[];
extern const uint8_t PUNTI[];
extern const uint16_t CODICI[SEGNI]; // in ordine: il posto di un codice Unicode è l'indice del segno
''' % len(segni))
    with open(os.path.join(QUI, '..', 'nucleo', 'caratteri.c'), 'w', encoding='utf-8') as f:
        f.write('#include "caratteri.h"\n' + testa)
        f.write('const Taglio TAGLI[CARATTERI] = {' + ', '.join(f'{{{g}, {fa}, {px}, {o}, {k}, {n}}}' for _, g, fa, o, k, n, px in fonti) + '};\n')
        f.write('const uint16_t CODICI[SEGNI] = {' + ','.join(str(ord(c)) for c in segni) + '};\n')
        f.write('const Glifo GLIFI[] = {' + ','.join('{%d,%d,%d,%d,%d,%d}' % g for g in glifi) + '};\n')
        f.write('const Coppia COPPIE[] = {' + ','.join('{%d,%d,%d}' % c for c in coppie) + '};\n')
        f.write('const uint8_t PUNTI[] = {\n')
        for i in range(0, len(dati), 48): f.write(','.join(map(str, dati[i:i + 48])) + ',\n')
        f.write('};\n')
    print(f'{len(segni)} segni, {len(glifi)} glifi, {len(coppie)} coppie, {len(dati)} byte di punti')


sys.exit(main())
