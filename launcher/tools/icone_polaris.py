"""Icone di STARNET Polaris per App\\AppInfo (formato PortableApps.com): le stesse di Polaris.exe (windows/winres/icon.ico)."""
import shutil, sys
from PIL import Image
src = sys.argv[1]      # icon.ico di Polaris
out = sys.argv[2]      # STARNET/icone/STARNETPolaris
ico = Image.open(src)
for s in (16, 32, 75, 128, 256):
    if (s, s) in ico.info["sizes"]:
        ico.size = (s, s)
        im = ico.copy().convert("RGBA")
    else:
        ico.size = (256, 256)
        im = ico.copy().convert("RGBA").resize((s, s), Image.LANCZOS)
    im.save("%s/appicon_%d.png" % (out, s), optimize=True)
shutil.copy(src, out + "/appicon.ico")
print("ok")
