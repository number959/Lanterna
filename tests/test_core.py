#!/usr/bin/env python3
"""Test del cuore di SalvaDati su un finto disco Windows (senza dischi veri).
Uso: test_core.py <cartella_app> <finto_C> <cartella_dest>"""
import os
import shutil
import sys
import time

APP, FAKE, DEST = sys.argv[1], sys.argv[2], sys.argv[3]
sys.path.insert(0, APP)

from sd_copy import CopyJob, REPORT, MANIFEST, find_previous  # noqa
from sd_model import build_plan  # noqa
from sd_tree import scan_item  # noqa
from sd_util import fmt_size, setup_logging  # noqa
from sd_windows import build_profiles, build_root_item, build_user_items, detect_installs  # noqa

setup_logging("/tmp/sd-test.log")
GUID = "4b2c1d5e-8f3a-4c2b-9d1e-123456789abc"
FAILS = []


def check(cond, msg):
    print(("  OK   " if cond else "  FAIL ") + msg)
    if not cond:
        FAILS.append(msg)


class FakeDisk:
    kname, path, model, serial, ptuuid, is_external, is_boot, size = "sda", "/dev/sda", "Samsung SSD 870", "S123", "", False, False, 500 * 10 ** 9

    def describe(self):
        return "Samsung SSD 870 (465 GB, interno SATA)"


class FakeVol:
    kname, path, uuid, partuuid, start, label, fstype, size = "sda3", "/dev/sda3", "ABCD", GUID, 0, "Windows", "ntfs", 400 * 10 ** 9
    disk = FakeDisk()
    mnt = FAKE
    mnt_driver = "ntfs3"
    letter = ""

    def describe(self):
        return "C: NTFS 372 GB"


print("== rilevamento")
inst_list = detect_installs(FakeVol(), FAKE)
check(len(inst_list) == 2, "trovate 2 installazioni (principale + Windows.old): %d" % len(inst_list))
inst = inst_list[0]
check(inst.computer_name == "PC-RECEPTION", "nome PC letto dal registro: %r" % inst.computer_name)
check(inst.product == "Windows 11 Pro", "build 22631 riconosciuta come Windows 11: %r" % inst.product)
check(inst.letter == "C", "lettera C: da MountedDevices: %r" % inst.letter)
check("D" in inst.drive_map and inst.drive_map["D"][0] == "gpt", "MountedDevices: D: GPT letto")
check(inst.hibernated, "ibernazione rilevata da hiberfil.sys")
build_profiles(inst)
names = [u.name for u in inst.users]
check(sorted(names) == ["AnnaBianchi", "mario.rossi"], "profili utente (Default escluso): %s" % names)
check(inst.public is not None, "utente Pubblica trovato")
mario = next(u for u in inst.users if u.name == "mario.rossi")
anna = next(u for u in inst.users if u.name == "AnnaBianchi")
check(mario.account == "mario.rossi@studio-esempio.it", "account Office di mario: %r" % mario.account)
check(anna.account == "anna.bianchi@outlook.it", "account Microsoft di anna: %r" % anna.account)

items = {}
for u in inst.users + [inst.public]:
    u.items = build_user_items(inst, u)
    for it in u.items:
        it.install, it.user, it.owner_label = inst, u, u.display
        items[(u.name, it.label)] = it
root_item = build_root_item(inst)
for k, it in sorted(items.items()):
    print("   %-14s %-48s %s | %s" % (k[0], it.label, it.note, [p.src.replace(FAKE, "C:") for p in it.parts][:2]))

m = lambda lab: items.get(("mario.rossi", lab))
check(m("Desktop") and m("Desktop").parts[0].src.endswith("OneDrive - Studio Esempio/Desktop"),
      "Desktop di mario risolto su OneDrive (via %OneDriveCommercial%)")
check(m("Documenti") and m("Documenti").parts[0].src.endswith("OneDrive - Studio Esempio/Documenti"),
      "Documenti di mario risolti su OneDrive")
check(m("Documenti (vecchia cartella locale)") is not None, "vecchia cartella Documents locale con file -> voce a parte")
check(m("Desktop (vecchia cartella locale)") is None, "vecchio Desktop con solo .lnk/desktop.ini -> nessuna voce")
check(m("Video") and m("Video").parts and m("Video").parts[0].src.endswith("/Videos") and "rete" in m("Video").note,
      "Video reindirizzati su \\\\nas01: uso cartella locale con nota: %r" % (m("Video").note if m("Video") else None))
od = m("OneDrive - Studio Esempio (altri file)")
check(od is not None and len(od.parts[0].excludes) == 2, "voce OneDrive con esclusione di Desktop e Documenti")
check(m("Altre cartelle del profilo") is not None, "voce 'Altre cartelle del profilo'")
check(m("Preferiti dei browser") is not None and
      len(m("Preferiti dei browser").parts) == 4, "preferiti: Chrome x2, Edge, Firefox")
check(m("Posta") is not None, "posta: PST e firme")
check(m("Note adesive") is not None, "note adesive")
check(items.get(("Pubblica", "Documenti")) is not None, "Documenti pubblici")
check(root_item is not None and "Scansioni" in root_item.note and "Gestionale" in root_item.note
      and "Program Files" not in root_item.note, "cartelle nella radice di C: %s" % (root_item.note if root_item else None))

print("== analisi")
all_items = [it for it in items.values() if it.available] + [root_item]
for it in all_items:
    scan_item(it)
tot = sum(i.bytes for i in all_items)
print("   totale: %s in %d file" % (fmt_size(tot), sum(i.files for i in all_items)))
check(m("Documenti").files == 3, "Documenti: 3 file (junk/giunzioni esclusi): %d" % m("Documenti").files)
check(m("Documenti").unsupported == 1, "segnaposto ntfs-3g contato come non leggibile")
check(od.files == 1, "OneDrive altri file: solo Condivisi/progetto.pptx: %d" % od.files)
prof = m("Altre cartelle del profilo")
check(prof.files == 3, "altre cartelle del profilo = Contacts, Favorites, Progetti: %d" % prof.files)

print("== copia")
if os.path.exists(DEST):
    shutil.rmtree(DEST)
os.makedirs(DEST)
plan = build_plan(all_items)
meta = {"pc": "PC-RECEPTION", "windows": [inst.label], "source_disks": ["Samsung"], "dest": "test"}
job = CopyJob(plan, DEST, "SalvaDati_PC-RECEPTION_test", meta, "exfat", verify=False)
job.start()
job.done_event.wait(120)
B = os.path.join(DEST, "SalvaDati_PC-RECEPTION_test")
check(job.result in ("ok", "warn"), "esito copia: %s %s" % (job.result, job.fatal_msg))
check(job.copied_files == sum(i.files for i in all_items), "file copiati %d = previsti %d" % (
    job.copied_files, sum(i.files for i in all_items)))
exp = ["mario.rossi/Documenti/contratto.pdf", "mario.rossi/Documenti/Amministrazione/fatture 2026.xlsx",
       "mario.rossi/Documenti/Amministrazione/àèìòù €.txt", "mario.rossi/Desktop/promemoria.txt",
       "mario.rossi/Documenti (cartella locale)/vecchio.docx", "mario.rossi/OneDrive - Studio Esempio/Condivisi/progetto.pptx",
       "mario.rossi/Download/setup.exe", "mario.rossi/Immagini/IMG_0001.jpg", "mario.rossi/Video/vacanze.mp4",
       "mario.rossi/Altre cartelle del profilo/Progetti/relazione.docx",
       "mario.rossi/Preferiti browser/Chrome - Default/Bookmarks", "mario.rossi/Preferiti browser/Chrome - Profile 1/Bookmarks",
       "mario.rossi/Preferiti browser/Edge - Default/Bookmarks",
       "mario.rossi/Preferiti browser/Firefox - ab12.default-release/places.sqlite",
       "mario.rossi/Posta/Outlook - file PST/archivio 2020.pst", "mario.rossi/Posta/Outlook - firme/Mario.htm",
       "mario.rossi/Note adesive/plum.sqlite", "AnnaBianchi/Documenti/tesi.docx", "AnnaBianchi/Desktop/appunti.txt",
       "Pubblica/Documenti/condiviso.txt", "Altre cartelle in C/Scansioni/scan001.pdf",
       "Altre cartelle in C/Gestionale/archivio.db", REPORT]
for e in exp:
    check(os.path.isfile(os.path.join(B, e)), "presente: " + e)
nexp = ["mario.rossi/Documenti/desktop.ini", "mario.rossi/Documenti/~$ntratto.docx", "mario.rossi/Immagini/Thumbs.db",
        "mario.rossi/OneDrive - Studio Esempio/Documenti", "mario.rossi/OneDrive - Studio Esempio/Desktop",
        "mario.rossi/Posta/Outlook - file PST/mario@studio-esempio.it.ost",
        "mario.rossi/Preferiti browser/Firefox - ab12.default-release/storage",
        "mario.rossi/Altre cartelle del profilo/AppData", "mario.rossi/Altre cartelle del profilo/.vscode",
        "mario.rossi/Altre cartelle del profilo/ntuser.dat.LOG1", "mario.rossi/Altre cartelle del profilo/OneDrive - Studio Esempio",
        "mario.rossi/Altre cartelle del profilo/Documents", "mario.rossi/Documenti/Musica (giunzione)",
        "Altre cartelle in C/Program Files", "Altre cartelle in C/$Recycle.Bin", "Altre cartelle in C/pagefile.sys",
        "Altre cartelle in C/Users", "Altre cartelle in C/Windows.old"]
for e in nexp:
    check(not os.path.lexists(os.path.join(B, e)), "escluso: " + e)
src = os.path.join(FAKE, "Users/mario.rossi/OneDrive - Studio Esempio/Documenti/contratto.pdf")
dst = os.path.join(B, "mario.rossi/Documenti/contratto.pdf")
check(abs(os.stat(src).st_mtime - os.stat(dst).st_mtime) < 0.01, "data di modifica conservata")
rep = open(os.path.join(B, REPORT), encoding="utf-8-sig", newline="").read()
check(open(os.path.join(B, REPORT), "rb").read(3) == b"\xef\xbb\xbf", "rapporto con BOM UTF-8 (Blocco note)")
check("Esito: COMPLETATA" in rep and "\r\n" in rep, "rapporto completo con a capo Windows (CRLF)")
check("solo-online-ntfs3g.docx" in rep, "rapporto elenca il file OneDrive non leggibile")
print("   ---- estratto rapporto ----")
print("\n".join("   " + l for l in rep.splitlines()[:22]))

print("== ripresa")
job2 = CopyJob(plan, DEST, "SalvaDati_PC-RECEPTION_test", meta, "exfat")
job2.start()
job2.done_event.wait(120)
check(job2.copied_files == 0 and job2.existing_files == job.copied_files,
      "seconda esecuzione: 0 copiati, %d gia' presenti" % job2.existing_files)
prev = find_previous(DEST, "PC-RECEPTION")
check(prev and prev[0][1] == "completata", "copia precedente trovata: %s" % prev)
os.unlink(dst)
with open(os.path.join(B, "mario.rossi/Download/setup.exe"), "r+b") as f:
    f.truncate(1000)  # copia parziale
job3 = CopyJob(plan, DEST, "SalvaDati_PC-RECEPTION_test", meta, "exfat")
job3.start()
job3.done_event.wait(120)
check(job3.copied_files == 2, "ripresa ricopia solo i 2 file mancanti/incompleti: %d" % job3.copied_files)
check(os.path.getsize(os.path.join(B, "mario.rossi/Download/setup.exe")) == 3 * 1024 * 1024, "file incompleto ricopiato")

print("== verifica")


class Corrupting(CopyJob):
    def _verify(self):
        with open(os.path.join(self.backup_dir, "AnnaBianchi/Documenti/tesi.docx"), "r+b") as f:
            f.write(b"CORROTTO")
        super()._verify()


for it in all_items:
    it.scan_state = "done"
job4 = Corrupting(plan, DEST, "SalvaDati_verifica", meta, "exfat", verify=True)
job4.start()
job4.done_event.wait(120)
check(job4.note_count["verifica"] == 1, "verifica individua il file alterato: %d" % job4.note_count["verifica"])
check(job4.result == "error", "esito con errori dopo verifica fallita: %s" % job4.result)
check(os.path.isfile(os.path.join(DEST, "SalvaDati_verifica", MANIFEST)), "file MD5 creato")
md5 = open(os.path.join(DEST, "SalvaDati_verifica", MANIFEST)).read().splitlines()
check(len(md5) == job4.copied_files, "una riga MD5 per file: %d/%d" % (len(md5), job4.copied_files))

print("== FAT32 (file > 4 GB) e spazio")
big = os.path.join(FAKE, "Users/AnnaBianchi/Documents/Grandi/disco-virtuale.vhdx")
with open(big, "wb") as f:
    f.truncate(5 * 1024 ** 3)
anna_docs = items[("AnnaBianchi", "Documenti")]
anna_docs.scan_state = "pending"
scan_item(anna_docs)
check(anna_docs.big_files == 1, "analisi segnala 1 file > 4 GB")
job5 = CopyJob(build_plan([anna_docs]), DEST, "SalvaDati_fat32", meta, "vfat")
job5.start()
job5.done_event.wait(120)
check(job5.note_count["fat32"] == 1 and not os.path.exists(os.path.join(DEST, "SalvaDati_fat32/AnnaBianchi/Documenti/Grandi/disco-virtuale.vhdx")),
      "su FAT32 il file da 5 GB viene saltato e segnalato")
check(job5.done_bytes == job5.total_bytes, "avanzamento al 100%% anche con file saltati (%d/%d)" % (job5.done_bytes, job5.total_bytes))
os.unlink(big)

print("== annullamento")
slow = os.path.join(FAKE, "Users/AnnaBianchi/Documents/Grandi/lento.bin")
with open(slow, "wb") as f:
    f.write(os.urandom(64 * 1024 * 1024))
anna_docs.scan_state = "pending"
scan_item(anna_docs)
job6 = CopyJob(build_plan([anna_docs]), DEST, "SalvaDati_annulla", meta, "exfat")
job6.start()
time.sleep(0.05)
job6.request_cancel()
job6.done_event.wait(60)
check(job6.result == "cancelled", "annullamento: %s" % job6.result)
rep6 = open(os.path.join(DEST, "SalvaDati_annulla", REPORT), encoding="utf-8-sig").read()
check("INTERROTTA" in rep6, "rapporto segna INTERROTTA")
partial = os.path.join(DEST, "SalvaDati_annulla/AnnaBianchi/Documenti/Grandi/lento.bin")
check(not os.path.exists(partial) or os.path.getsize(partial) == os.path.getsize(slow), "nessun file a meta' lasciato")
os.unlink(slow)

print()
print("RISULTATO: %s" % ("TUTTO OK" if not FAILS else "%d PROBLEMI" % len(FAILS)))
for f in FAILS:
    print("  - " + f)
sys.exit(1 if FAILS else 0)
