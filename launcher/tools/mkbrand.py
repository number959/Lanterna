"""Marchio STARNET (dal software Polaris) per il launcher: versione per fondo scuro, favicon, icona dell'eseguibile."""
import io, os, re, subprocess, sys
from PIL import Image

C = open("/tmp/polaris_logo_consts.txt").read()
def k(name):
    return re.search(name + r'="([^"]+)"', C).group(1)
VB, FRAME, LEFT, RIGHT, FACET, SFACET = k("M5"), k("Yh"), k("A5"), k("Xh"), k("I5"), k("D5")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
UI = ROOT + "/launcher/pkg/STARNET/ui"
BUILD = ROOT + "/launcher/build"

def mark(white="#ffffff", cyan="#00b9fe", ids="m", extra_cls=True):
    c = (lambda n: ' class="%s"' % n) if extra_cls else (lambda n: "")
    return (
        '<defs><clipPath id="%s-f"><path d="%s" clip-rule="evenodd"/></clipPath>'
        '<clipPath id="%s-s"><path d="%s" clip-rule="evenodd"/></clipPath></defs>'
        '<g%s><path fill="%s" fill-rule="evenodd" d="%s"/>'
        '<polygon%s fill="%s" points="%s" clip-path="url(#%s-f)"/></g>'
        '<g%s><path fill="%s" fill-rule="evenodd" d="%s"/>'
        '<path fill="%s" fill-rule="evenodd" d="%s"/>'
        '<polygon fill="%s" points="%s" clip-path="url(#%s-s)"/></g>'
    ) % (ids, FRAME, ids, RIGHT, c("lg-telaio"), white, FRAME, c("lg-faccia"), cyan, FACET, ids,
         c("lg-stella"), white, LEFT, white, RIGHT, cyan, SFACET, ids)

# 1) marchio per fondo scuro (bianco + ciano), da incorporare nella pagina
inline = '<svg class="logo" viewBox="%s" aria-hidden="true" focusable="false">%s</svg>' % (VB, mark())
open(os.path.join(BUILD, "marchio-inline.svg"), "w").write(inline)
open(os.path.join(UI, "img", "marchio.svg"), "w").write(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s">%s</svg>\n' % (VB, mark(extra_cls=False)))

# 2) icona: quadrato arrotondato blu notte con il marchio (si vede su barre chiare e scure)
def icon_svg(rx=180):
    x0, y0, w, h = [float(v) for v in VB.split()]
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s">'
            '<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">'
            '<stop offset="0" stop-color="#0b2a55"/><stop offset="1" stop-color="#04122a"/></linearGradient></defs>'
            '<rect x="%g" y="%g" width="%g" height="%g" rx="%d" fill="url(#bg)"/>'
            '<g transform="translate(%g %g) scale(0.86) translate(%g %g)">%s</g></svg>\n') % (
        VB, x0, y0, w, h, rx, x0 + w / 2, y0 + h / 2, -(x0 + w / 2), -(y0 + h / 2) + 6, mark(ids="i", extra_cls=False))

fav = icon_svg()
open(os.path.join(UI, "img", "favicon.svg"), "w").write(fav)
tmp = os.path.join(BUILD, "_icona.svg")
open(tmp, "w").write(fav)

def render(size):
    out = subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), tmp], check=True, capture_output=True).stdout
    return Image.open(io.BytesIO(out)).convert("RGBA")

render(32).save(os.path.join(UI, "img", "favicon-32.png"))
render(192).save(os.path.join(UI, "img", "icona-192.png"))
sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
imgs = [render(s) for s in sizes]
imgs[-1].save(os.path.join(BUILD, "starnet.ico"), sizes=[(s, s) for s in sizes], append_images=imgs[:-1])
render(512).save(os.path.join(BUILD, "anteprima-icona.png"))
print("ok", len(inline))
