# Al posto di zipalign: rimpacchetta l'APK, aggiunge classes.dex e allinea a 4 byte le voci non compresse.
import sys, zipfile
src, dex, out = sys.argv[1:]
NON = ('.arsc', '.ogg', '.woff2', '.png', '.webp', '.jpg')
with zipfile.ZipFile(src) as z, zipfile.ZipFile(out, 'w') as o:
    voci = [(i.filename, z.read(i)) for i in z.infolist()] + [('classes.dex', open(dex, 'rb').read())]
    for n, d in voci:
        i = zipfile.ZipInfo(n, (2008, 1, 1, 0, 0, 0)); i.compress_type = zipfile.ZIP_STORED if n.endswith(NON) else zipfile.ZIP_DEFLATED
        if i.compress_type == zipfile.ZIP_STORED:
            pos = o.fp.tell() + 30 + len(n.encode()); i.extra = b'\0' * ((4 - pos % 4) % 4)
        o.writestr(i, d, compresslevel=9)
