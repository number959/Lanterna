#!/usr/bin/env python3
"""Crea un finto disco Windows (albero di cartelle + registro) per i test di SalvaDati.
Uso: mkfake.py <minimal.hive> <destinazione> [--guid GUID]"""
import os
import sys
import uuid

import hivex

MIN = sys.argv[1]
ROOT = sys.argv[2]
GUID = sys.argv[sys.argv.index("--guid") + 1] if "--guid" in sys.argv else "4b2c1d5e-8f3a-4c2b-9d1e-123456789abc"


def sz(s):
    return (s + "\x00").encode("utf-16-le")


def dword(n):
    return int(n).to_bytes(4, "little")


def make_hive(path, tree):
    """tree: {"Key\\Sub": {"Name": (type, bytes)}}"""
    h = hivex.Hivex(MIN, write=True)
    root = h.root()
    for keypath, values in tree.items():
        n = root
        for part in keypath.split("\\"):
            c = h.node_get_child(n, part)
            n = c if c is not None else h.node_add_child(n, part)
        if values:
            h.node_set_values(n, [{"key": k, "t": t, "value": v} for k, (t, v) in values.items()])
    os.makedirs(os.path.dirname(path), exist_ok=True)
    h.commit(path)


def write(rel, data=b"x", size=None):
    p = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f:
        if size:
            chunk = os.urandom(65536)
            left = size
            while left > 0:
                f.write(chunk[:min(left, 65536)])
                left -= 65536
        else:
            f.write(data if isinstance(data, bytes) else data.encode())
    return p


def system_hive(base, name, guid):
    make_hive(os.path.join(ROOT, base, "Windows/System32/config/SYSTEM"), {
        "Select": {"Current": (4, dword(1))},
        "ControlSet001\\Control\\ComputerName\\ComputerName": {"ComputerName": (1, sz(name))},
        "MountedDevices": {
            "\\DosDevices\\C:": (3, b"DMIO:ID:" + uuid.UUID(guid).bytes_le),
            "\\DosDevices\\D:": (3, b"DMIO:ID:" + uuid.UUID("11111111-2222-3333-4444-555555555555").bytes_le),
            "\\DosDevices\\E:": (3, "\\??\\USBSTOR#Disk".encode("utf-16-le")),
        },
    })


def software_hive(base, product, build, ver, profiles):
    tree = {"Microsoft\\Windows NT\\CurrentVersion": {"ProductName": (1, sz(product)), "CurrentBuild": (1, sz(build)),
                                                      "DisplayVersion": (1, sz(ver))}}
    for sid, path in profiles.items():
        tree["Microsoft\\Windows NT\\CurrentVersion\\ProfileList\\" + sid] = {"ProfileImagePath": (2, sz(path))}
    tree["Microsoft\\Windows NT\\CurrentVersion\\ProfileList\\S-1-5-18"] = {
        "ProfileImagePath": (2, sz("%systemroot%\\system32\\config\\systemprofile"))}
    make_hive(os.path.join(ROOT, base, "Windows/System32/config/SOFTWARE"), tree)


# ---------------------------------------------------------------- installazione principale
system_hive("", "PC-RECEPTION", GUID)
software_hive("", "Windows 10 Pro", "22631", "23H2", {
    "S-1-5-21-111-222-333-1001": "C:\\Users\\mario.rossi",
    "S-1-12-1-444-555-666-777": "%SystemDrive%\\Users\\AnnaBianchi",
})
write("hiberfil.sys", b"HIBR" + b"\0" * 4092)
write("pagefile.sys", b"\0" * 4096)
write("Program Files/App/app.exe", b"MZ")
write("ProgramData/x.dat", b"x")
write("Scansioni/scan001.pdf", b"%PDF-1.4 scansione")
write("Gestionale/archivio.db", os.urandom(20000))
write("$Recycle.Bin/S-1-5-21/$R123.txt", b"cestino")

U = "Users/mario.rossi"
OD = U + "/OneDrive - Studio Esempio"
make_hive(os.path.join(ROOT, U, "NTUSER.DAT"), {
    "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders": {
        "Desktop": (2, sz("%OneDriveCommercial%\\Desktop")),
        "Personal": (2, sz("%USERPROFILE%\\OneDrive - Studio Esempio\\Documenti")),
        "My Pictures": (2, sz("%USERPROFILE%\\Pictures")),
        "My Video": (2, sz("\\\\nas01\\video\\mario")),
        "{374DE290-123F-4565-9164-39C4925E467B}": (2, sz("%USERPROFILE%\\Downloads")),
    },
    "Environment": {"OneDriveCommercial": (2, sz("C:\\Users\\mario.rossi\\OneDrive - Studio Esempio")),
                    "OneDrive": (2, sz("%USERPROFILE%\\OneDrive - Studio Esempio"))},
    "Software\\Microsoft\\Office\\16.0\\Common\\Identity\\Identities\\abc_ADAL": {
        "EmailAddress": (1, sz("mario.rossi@studio-esempio.it"))},
})
write(U + "/ntuser.dat.LOG1", b"log")
write(U + "/Desktop/Dove sono i miei file.lnk", b"lnk")
write(U + "/Desktop/desktop.ini", b"[.ShellClassInfo]")
write(U + "/Documents/vecchio.docx", b"PK vecchio")
write(OD + "/Desktop/promemoria.txt", "Comprare toner")
write(OD + "/Documenti/contratto.pdf", b"%PDF contratto")
write(OD + "/Documenti/Amministrazione/fatture 2026.xlsx", os.urandom(300000))
write(OD + "/Documenti/Amministrazione/àèìòù €.txt", "accenti")
write(OD + "/Documenti/desktop.ini", b"[.ShellClassInfo]")
write(OD + "/Documenti/~$ntratto.docx", b"lock")
write(OD + "/Condivisi/progetto.pptx", os.urandom(50000))
write(U + "/Downloads/setup.exe", size=3 * 1024 * 1024)
write(U + "/Pictures/IMG_0001.jpg", os.urandom(120000))
write(U + "/Pictures/Thumbs.db", b"thumbs")
write(U + "/Videos/vacanze.mp4", size=2 * 1024 * 1024)
os.makedirs(os.path.join(ROOT, U, "Music"), exist_ok=True)
write(U + "/Contacts/mario.contact", b"c")
write(U + "/Favorites/Links/sito.url", b"[InternetShortcut]")
write(U + "/Progetti/relazione.docx", b"PK relazione")
write(U + "/.vscode/settings.json", b"{}")
write(U + "/AppData/Local/Temp/tmp.tmp", b"t")
write(U + "/AppData/Local/Google/Chrome/User Data/Default/Bookmarks", '{"roots": {}}')
write(U + "/AppData/Local/Google/Chrome/User Data/Profile 1/Bookmarks", '{"roots": {"x": 1}}')
write(U + "/AppData/Local/Google/Chrome/User Data/Default/Cache/data_0", b"cache")
write(U + "/AppData/Local/Microsoft/Edge/User Data/Default/Bookmarks", '{"edge": 1}')
write(U + "/AppData/Local/Microsoft/Outlook/archivio 2020.pst", os.urandom(80000))
write(U + "/AppData/Local/Microsoft/Outlook/mario@studio-esempio.it.ost", os.urandom(90000))
write(U + "/AppData/Roaming/Microsoft/Signatures/Mario.htm", "<p>Mario</p>")
write(U + "/AppData/Roaming/Mozilla/Firefox/Profiles/ab12.default-release/places.sqlite", os.urandom(10000))
write(U + "/AppData/Roaming/Mozilla/Firefox/Profiles/ab12.default-release/logins.json", "{}")
write(U + "/AppData/Roaming/Mozilla/Firefox/Profiles/ab12.default-release/storage/default/x", b"s")
write(U + "/AppData/Local/Packages/Microsoft.MicrosoftStickyNotes_8wekyb3d8bbwe/LocalState/plum.sqlite", b"SQLite")
# giunzioni come le mostra il driver ntfs3 (collegamenti simbolici): non vanno seguite
os.symlink("../Music", os.path.join(ROOT, OD, "Documenti", "Musica (giunzione)"))
os.symlink("/??/C:/Users/mario.rossi/AppData/Roaming", os.path.join(ROOT, U, "Application Data"))
os.symlink("unsupported reparse tag 0x9000601a", os.path.join(ROOT, OD, "Documenti", "solo-online-ntfs3g.docx"))

U2 = "Users/AnnaBianchi"
make_hive(os.path.join(ROOT, U2, "NTUSER.DAT"), {
    "Software\\Microsoft\\IdentityCRL\\UserExtendedProperties\\anna.bianchi@outlook.it": {},
})
write(U2 + "/Desktop/appunti.txt", "appunti")
write(U2 + "/Documents/desktop.ini", b"[.ShellClassInfo]")
write(U2 + "/Documents/tesi.docx", os.urandom(40000))
write(U2 + "/Documents/Grandi/archivio.zip", size=1536 * 1024)
os.makedirs(os.path.join(ROOT, U2, "Downloads"), exist_ok=True)

make_hive(os.path.join(ROOT, "Users/Default/NTUSER.DAT"), {"Software": {}})
write("Users/Public/Documents/condiviso.txt", "per tutti")
write("Users/Public/Desktop/Gestionale.lnk", b"lnk")

# ---------------------------------------------------------------- Windows.old
system_hive("Windows.old", "PC-RECEPTION", GUID)
software_hive("Windows.old", "Windows 10 Pro", "19045", "22H2", {"S-1-5-21-111-222-333-1001": "C:\\Users\\mario.rossi"})
make_hive(os.path.join(ROOT, "Windows.old/Users/mario.rossi/NTUSER.DAT"), {"Software": {}})
write("Windows.old/Users/mario.rossi/Documents/vecchio-pc.docx", b"PK old")
print("creato in", ROOT)
