"""Regressione del motore PortableApps.com dopo le modifiche per Polaris, senza rete (pacchetti gia' scaricati).

Prima installazione, aggiornamento che conserva Data e i file indicati da installer.ini (FilesToPreserve,
DirectoriesToPreserve, RemoveAppDirectory=false, DirectoriesToRemove), errore simulato con ripristino identico.
"""
import hashlib, json, os, shutil, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PAF = ROOT + "/dl/paf2"
# pacchetti e versioni dal campo "riserva" del catalogo: i .paf.exe sono in dl/paf2 (tools/scarica_paf.py)
RIS = {p["id"]: p.get("riserva") for p in json.load(open(ROOT + "/launcher/pkg/STARNET/catalogo.json", encoding="utf-8"))["programmi"]}
PEN = ROOT + "/launcher/tp5"
TMP = "/tmp/banco-tmp"
EXE = ROOT + "/launcher/build/STARNET.exe"
BANCO = "/tmp/banco_pa.exe"
ok = fail = 0


def check(nome, cond, info=""):
    global ok, fail
    if cond:
        ok += 1; print("ok    ", nome, flush=True)
    else:
        fail += 1; print("FALLITO", nome, info, flush=True)


def foto(d):
    r = {}
    for a, _, fs in os.walk(d):
        for f in fs:
            p = os.path.join(a, f)
            r[os.path.relpath(p, d)] = hashlib.sha256(open(p, "rb").read()).hexdigest()
    return r


def installa(app, errore=None):
    args = ["mono", BANCO, EXE, PEN, TMP, os.path.join(PAF, RIS[app]["file"]), app] + ([errore] if errore else [])
    return subprocess.run(args, capture_output=True, text=True).stdout.strip()


def scrivi(p, testo):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, "w").write(testo)


subprocess.run(["mcs", "-out:" + BANCO, ROOT + "/launcher/tests/banco_pa.cs"], check=True)
subprocess.run(["python3", "-I", ROOT + "/launcher/tests/prepara_penna.py", PEN], check=True, capture_output=True)
shutil.rmtree(os.path.join(PEN, "PortableApps", "VentoyPortable"))
shutil.rmtree(TMP, ignore_errors=True)
tmpdir = os.path.join(PEN, "PortableApps", ".starnet-tmp")

# ---------------------------------------------------------------------------------------- KeePassXC: regole di conservazione
K = os.path.join(PEN, "PortableApps", "KeePassXCPortable")
r = installa("KeePassXCPortable")
check("K1 prima installazione", r.startswith("OK KeePassXCPortable " + RIS["KeePassXCPortable"]["versione"]), r)
check("K2 cartella Data creata, nessun file interno dell'installatore",
      os.path.isdir(os.path.join(K, "Data")) and not any(x.startswith("$") for x in os.listdir(K)))
utente = {
    "Data/settings/keepassxc.ini": "[General]\nLanguage=it\n",
    "App/KeePassXC/Passwords.kdbx": "database dell'utente",
    "App/KeePassXC/config/keepassxc.ini": "[GUI]\nTheme=dark\n",
}
for rel, t in utente.items():
    scrivi(os.path.join(K, rel), t)
prima = foto(K)
r = installa("KeePassXCPortable", "KeePassXCPortable")
check("K3 errore simulato durante la sostituzione", r.startswith("ERRORE") and "simulato" in r, r)
check("K4 ripristino: cartella identica file per file", foto(K) == prima, set(foto(K)) ^ set(prima))
check("K5 cartella temporanea vuota (la toglie il lavoro di installazione)", not os.path.exists(tmpdir) or not os.listdir(tmpdir))
r = installa("KeePassXCPortable")
check("K6 aggiornamento riuscito", r.startswith("OK KeePassXCPortable"), r)
dopo = foto(K)
check("K7 Data, database (FilesToPreserve) e config (DirectoriesToPreserve) conservati",
      all(open(os.path.join(K, rel)).read() == t for rel, t in utente.items()))
check("K8 programma presente e nessun .starnet-nuovo", os.path.exists(os.path.join(K, "KeePassXCPortable.exe")) and
      not any(k.endswith(".starnet-nuovo") for k in dopo))

# ---------------------------------------------------------------------------------------- Notepad++: App da unire e cartelle da togliere
N = os.path.join(PEN, "PortableApps", "Notepad++Portable")
r = installa("Notepad++Portable")
check("N1 prima installazione", r.startswith("OK Notepad++Portable " + RIS["Notepad++Portable"]["versione"]), r)
scrivi(os.path.join(N, "App", "Notepad++64", "plugins", "MioPlugin", "MioPlugin.dll"), "plugin dell'utente")
scrivi(os.path.join(N, "App", "Notepad++_ansi", "vecchio.txt"), "da togliere")
scrivi(os.path.join(N, "Data", "Config", "config.xml"), "<NotepadPlus/>")
r = installa("Notepad++Portable")
check("N2 aggiornamento riuscito", r.startswith("OK Notepad++Portable"), r)
check("N3 RemoveAppDirectory=false: il plugin dell'utente in App resta",
      os.path.exists(os.path.join(N, "App", "Notepad++64", "plugins", "MioPlugin", "MioPlugin.dll")))
check("N4 DirectoriesToRemove: App\\Notepad++_ansi tolta", not os.path.exists(os.path.join(N, "App", "Notepad++_ansi")))
check("N5 Data conservata", open(os.path.join(N, "Data", "Config", "config.xml")).read() == "<NotepadPlus/>")

# ---------------------------------------------------------------------------------------- PuTTY: semplice
P = os.path.join(PEN, "PortableApps", "PuTTYPortable")
r = installa("PuTTYPortable")
check("P1 installazione", r.startswith("OK PuTTYPortable " + RIS["PuTTYPortable"]["versione"]), r)
scrivi(os.path.join(P, "Data", "settings", "putty.reg"), "REGEDIT4")
r = installa("PuTTYPortable")
check("P2 reinstallazione con Data conservata", r.startswith("OK") and open(os.path.join(P, "Data", "settings", "putty.reg")).read() == "REGEDIT4", r)
check("P3 cartella temporanea della penna vuota", not os.path.exists(tmpdir) or not os.listdir(tmpdir))
print("\nRISULTATO: %d ok, %d falliti" % (ok, fail))
sys.exit(1 if fail else 0)
