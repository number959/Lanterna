"""Istanze statiche dei caratteri di STARNET Polaris (Saira, Inter; SIL OFL 1.1) per SalvaDati."""
import os
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = ROOT + "/brand/fonts-src/"
OUT = ROOT + "/brand/fonts/"

def make(src, axes, family, style, fname, weight_class):
    f = TTFont(SRC + src)
    inst = instancer.instantiateVariableFont(f, axes, updateFontNames=False)
    name = inst["name"]
    # nomi: famiglia propria per non confondersi con i caratteri originali
    for rec in list(name.names):
        if rec.nameID in (1, 2, 3, 4, 6, 16, 17, 21, 22, 25):
            name.removeNames(nameID=rec.nameID)
    full = family + ("" if style == "Regular" else " " + style)
    ps = (family.replace(" ", "") + "-" + style).replace(" ", "")
    for nid, val in ((1, family), (2, style), (3, "SalvaDati:" + ps), (4, full), (6, ps)):
        name.setName(val, nid, 3, 1, 0x409)
        name.setName(val, nid, 1, 0, 0)
    os2 = inst["OS/2"]
    os2.usWeightClass = weight_class
    os2.usWidthClass = 5
    bold = style == "Bold"
    os2.fsSelection &= ~((1 << 0) | (1 << 5) | (1 << 6) | (1 << 8))
    os2.fsSelection |= (1 << 5) if bold else (1 << 6)
    inst["head"].macStyle = 1 if bold else 0
    for t in ("STAT",):
        if t in inst:
            del inst[t]
    inst.save(OUT + fname)
    print("ok", fname, family, style, axes)

# Inter per il testo: Regular 400; il "grassetto" e' un semigrassetto 620, come nei titoletti di Polaris
make("Inter[opsz,wght].ttf", {"opsz": 14, "wght": 400}, "Inter SD", "Regular", "InterSD-Regular.ttf", 400)
make("Inter[opsz,wght].ttf", {"opsz": 14, "wght": 620}, "Inter SD", "Bold", "InterSD-Bold.ttf", 700)
# Saira per titoli e numeri grandi, leggermente espanso come in Polaris (font-stretch 108-112 %)
make("Saira[wdth,wght].ttf", {"wdth": 110, "wght": 560}, "Saira SD", "Regular", "SairaSD-Regular.ttf", 400)
make("Saira[wdth,wght].ttf", {"wdth": 110, "wght": 700}, "Saira SD", "Bold", "SairaSD-Bold.ttf", 700)
# Saira largo per le etichette spaziate (STARNET, SALVADATI): solo per generare immagini e font GRUB
make("Saira[wdth,wght].ttf", {"wdth": 125, "wght": 700}, "Saira SD Wide", "Bold", "SairaSDWide-Bold.ttf", 700)
