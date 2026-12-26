# Porta in PNG le foto di foto.c e le mette in fila con i titoli, ingrandite di 2 volte. Uso: python3 -I foto.py <cartella>
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

VOLTE, IN_FILA, SPAZIO, TITOLO = 2, 5, 32, 56
cartella = Path(sys.argv[1])
foto = sorted(cartella.glob('*.ppm'))
if not foto:
    sys.exit(f'Nessuna foto in {cartella}')
grandi = []
for f in foto:
    grandi.append(np.asarray(Image.open(f)).repeat(VOLTE, 0).repeat(VOLTE, 1))
    Image.fromarray(grandi[-1]).save(f.with_suffix('.png'))
alto, largo, _ = grandi[0].shape
colonne, righe = min(IN_FILA, len(foto)), math.ceil(len(foto) / IN_FILA)
fila = Image.new('RGB', (colonne * (largo + SPAZIO) + SPAZIO, righe * (alto + TITOLO + SPAZIO)), '#1b2436')
penna, carattere = ImageDraw.Draw(fila), ImageFont.load_default(26)
for i, (f, g) in enumerate(zip(foto, grandi)):
    x, y = SPAZIO + i % IN_FILA * (largo + SPAZIO), i // IN_FILA * (alto + TITOLO + SPAZIO)
    penna.text((x, y + TITOLO // 2), f.stem.replace('-', ' '), '#dfe9fb', carattere, 'lm')
    fila.paste(Image.fromarray(g), (x, y + TITOLO))
fila.save(cartella / 'fila.png')
print(f'{len(foto)} foto in {cartella}/fila.png')
