"""Compone il pacchetto da copiare sulla penna e lo comprime in STARNET-Launcher.zip."""
import hashlib, os, shutil, zipfile, time
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
B = ROOT + "/launcher"
PKG = B + "/pkg"
OUT = ROOT + "/consegna/STARNET-Launcher.zip"
shutil.copy(B + "/build/STARNET.exe", PKG + "/STARNET.exe")
# LEGGIMI: UTF-8 con BOM e a capo Windows, per il Blocco note
t = open(PKG + "/LEGGIMI.txt", encoding="utf-8-sig").read().replace("\r\n", "\n")
open(PKG + "/LEGGIMI.txt", "w", encoding="utf-8-sig", newline="").write(t.replace("\n", "\r\n"))
for extra in ("dati",):
    p = os.path.join(PKG, "STARNET", extra)
    if os.path.exists(p):
        shutil.rmtree(p)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
if os.path.exists(OUT):
    os.remove(OUT)
files = []
for root, dirs, fs in os.walk(PKG):
    dirs.sort()
    for f in sorted(fs):
        full = os.path.join(root, f)
        files.append((full, os.path.relpath(full, PKG)))
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for full, rel in files:
        zi = zipfile.ZipInfo(rel.replace(os.sep, "/"), time.localtime(os.path.getmtime(full))[:6])
        zi.compress_type = zipfile.ZIP_DEFLATED
        zi.external_attr = 0o644 << 16
        with open(full, "rb") as fh:
            z.writestr(zi, fh.read(), compresslevel=9)
print("file:", len(files), "zip:", os.path.getsize(OUT), "byte")
print("sha256:", hashlib.sha256(open(OUT, "rb").read()).hexdigest())
for full, rel in files:
    print("  %-48s %9d" % (rel, os.path.getsize(full)))
