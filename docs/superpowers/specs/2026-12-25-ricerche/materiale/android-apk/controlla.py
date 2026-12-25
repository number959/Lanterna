import sys, zipfile, struct
f = open(sys.argv[1], 'rb'); z = zipfile.ZipFile(f); male = 0; n = 0
for i in z.infolist():
    f.seek(i.header_offset + 26); a, b = struct.unpack('<HH', f.read(4)); off = i.header_offset + 30 + a + b
    if i.compress_type == 0: n += 1; male += off % 4 != 0
    if i.filename == 'resources.arsc': print('resources.arsc compresso:', i.compress_type != 0, 'allineato:', off % 4 == 0)
print('voci', len(z.infolist()), 'non compresse', n, 'non allineate', male, 'prova integrita:', z.testzip())
