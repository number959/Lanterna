"""Penna di prova per il launcher: programmi (copiati da una cartella), ISO finte, copie SalvaDati finte."""
import os, shutil, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
dst = sys.argv[1]
apps = sys.argv[2] if len(sys.argv) > 2 else ""
if os.path.exists(dst):
    shutil.rmtree(dst)
os.makedirs(dst)
shutil.copytree(ROOT + "/launcher/pkg/STARNET", os.path.join(dst, "STARNET"))
pa = os.path.join(dst, "PortableApps")
if apps:
    shutil.copytree(apps, pa)
else:
    os.makedirs(pa)
def sparse(p, size):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f:
        f.truncate(size)
sparse(os.path.join(dst, "SalvaDati.iso"), 1_102_053_376)
sparse(os.path.join(dst, "ISO", "Windows 11 24H2 IT.iso"), 5_819_498_496)
sparse(os.path.join(dst, "ISO", "memtest86plus-7.20.iso"), 24_117_248)
sparse(os.path.join(dst, "PortableApps", "VentoyPortable", "App", "Ventoy", "ventoy", "ventoy.disk.img"), 1024)  # deve essere ignorata
def rapporto(nome, pc, esito, totale, extra=""):
    d = os.path.join(dst, nome)
    os.makedirs(os.path.join(d, "Giovanni", "Documenti"), exist_ok=True)
    open(os.path.join(d, ".ventoyignore"), "w").close()
    sparse(os.path.join(d, "Giovanni", "Documenti", "immagine-disco.iso"), 1000)   # dentro una copia: va ignorata
    L = ["RAPPORTO SALVADATI 1.0", "=" * 72, "Esito: " + esito,
         "Inizio: 12/11/2026 09:30   Fine: 12/11/2026 10:02   Durata: 32 min", "",
         "PC di origine:  " + pc, "Sistema:        Windows 11 Pro 23H2", "Destinazione:   Ventoy (exFAT)",
         "Cartella:       " + nome, "", "CONTENUTO", "-" * 72, "Giovanni - Documenti", "    da: C:\\Users\\Giovanni\\Documents", ""]
    if totale:
        L.append("TOTALE: " + totale)
    L += ["", extra, "Creato da SalvaDati 1.0 il 12/11/2026 10:02"]
    with open(os.path.join(d, "Rapporto_SalvaDati.txt"), "w", encoding="utf-8-sig", newline="") as f:
        f.write("\r\n".join(L) + "\r\n")
rapporto("SalvaDati_PC-UFFICIO-3_2026-11-12_0930", "PC-UFFICIO-3", "COMPLETATA", "copiati 48.211 file (37,4 GB)")
rapporto("SalvaDati_AMMINISTRAZIONE_2026-11-15_1712", "AMMINISTRAZIONE", "COMPLETATA CON ERRORI (vedi elenco sotto)", "copiati 12.904 file (8,1 GB)")
rapporto("SalvaDati_RECEPTION_2026-11-16_0805", "RECEPTION", "IN CORSO (se leggi questa riga la copia non e' terminata)", "")
os.makedirs(os.path.join(dst, "SalvaDati_VECCHIO-PC_2026-10-01_1200"))
open(os.path.join(dst, "LEGGIMI.txt"), "w").write("guida di prova\n")
print("penna pronta:", dst)
