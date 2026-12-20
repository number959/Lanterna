"""Caratteri dell'interfaccia (Inter e Saira, SIL OFL 1.1) come WOFF2 variabili e ridotti all'alfabeto latino."""
import io
import os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = ROOT + "/brand/fonts-src/"
OUT = ROOT + "/launcher/pkg/STARNET/ui/fonts/"
UNI = (list(range(0x20, 0x7F)) + list(range(0xA0, 0x180)) + list(range(0x2010, 0x2028)) +
       list(range(0x2030, 0x203B)) + [0x20AC, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x2026, 0x2713])

def build(src, limits, family, out):
    f = TTFont(SRC + src)
    f = instancer.instantiateVariableFont(f, limits)
    buf = io.BytesIO()
    f.save(buf)
    buf.seek(0)
    f = TTFont(buf, lazy=False)
    name = f["name"]
    for rec in list(name.names):
        if rec.nameID in (1, 2, 3, 4, 6, 16, 17, 25):
            name.removeNames(nameID=rec.nameID)
    ps = family.replace(" ", "")
    for nid, val in ((1, family), (2, "Regular"), (3, "STARNET:" + ps), (4, family), (6, ps)):
        name.setName(val, nid, 3, 1, 0x409)
    o = subset.Options()
    o.flavor = "woff2"
    o.layout_features = ["kern", "liga", "calt", "ccmp", "locl", "mark", "mkmk", "tnum", "case", "ss01", "cv11"]
    o.name_IDs = ["*"]
    o.notdef_outline = True
    s = subset.Subsetter(o)
    s.populate(unicodes=UNI)
    s.subset(f)
    f.flavor = "woff2"
    f.save(OUT + out)
    print("ok", out, [a.axisTag + "=%g..%g" % (a.minValue, a.maxValue) for a in f["fvar"].axes] if "fvar" in f else "statico")

build("Inter[opsz,wght].ttf", {"opsz": 14, "wght": (400, 700)}, "Inter SD", "InterSD.woff2")
build("Saira[wdth,wght].ttf", {"wdth": (100, 125), "wght": (400, 700)}, "Saira SD", "SairaSD.woff2")
