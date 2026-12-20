"""Prepara STARNET/ui dai sorgenti: incorpora il marchio nella pagina e la griglia esagonale nel CSS."""
import os, shutil, urllib.parse
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = ROOT + "/launcher/ui-src"
UI = ROOT + "/launcher/pkg/STARNET/ui"
B = ROOT + "/launcher/build"
html = open(os.path.join(SRC, "index.html"), encoding="utf-8").read()
html = html.replace("{{MARCHIO}}", open(os.path.join(B, "marchio-inline.svg")).read())
assert "{{" not in html
open(os.path.join(UI, "index.html"), "w", encoding="utf-8", newline="\n").write(html)
css = open(os.path.join(SRC, "app.css"), encoding="utf-8").read()
pat = open(os.path.join(B, "hexpattern.txt")).read()
css = css.replace("{{ESAGONI}}", urllib.parse.quote(pat, safe="=:/;,.' -"))
assert "{{" not in css
open(os.path.join(UI, "app.css"), "w", encoding="utf-8", newline="\n").write(css)
shutil.copy(os.path.join(SRC, "app.js"), os.path.join(UI, "app.js"))
print("ui ok", len(html), len(css))
