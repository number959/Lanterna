"""Prove di STARNET Polaris nel launcher, con un GitHub finto (tests/finto_github.py).

Installazione, controllo delle versioni, aggiornamento che conserva il kit e i file dell'utente, impronte sbagliate,
GitHub non raggiungibile, errore simulato con ripristino, interruzione a meta' con recupero all'avvio, pacchetti
anomali. Uso: prova_polaris.py <cartella dei pacchetti di prova>
"""
import hashlib, json, os, shutil, subprocess, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT + "/launcher/tests")
from api import call, wait_job

PK = sys.argv[1]
PEN = ROOT + "/launcher/tp2"
PORT, GH = 8812, 8899
SCEN, GLOG = "/tmp/gh-scenario.json", "/tmp/gh-richieste.log"
APP = os.path.join(PEN, "PortableApps", "STARNETPolaris")
ID = "STARNETPolaris"
ok = fail = 0


def check(nome, cond, info=""):
    global ok, fail
    if cond:
        ok += 1; print("ok    ", nome, flush=True)
    else:
        fail += 1; print("FALLITO", nome, info, flush=True)


def scenario(**kw):
    s = {"versione": "0.13.1", "zip": PK + "/polaris-0.13.1.zip", "zip_vecchio": PK + "/polaris-0.13.1.zip",
         "api": "ok", "rinvio": "ok", "sha": "giusto", "digest": "giusto", "asset": "ok"}
    s.update(kw)
    json.dump(s, open(SCEN, "w"))


def server(*extra):
    out = subprocess.run(["bash", ROOT + "/launcher/tests/avvia_server.sh", PEN, str(PORT),
                          "--prova-github", "http://127.0.0.1:%d" % GH] + list(extra), capture_output=True, text=True).stdout
    assert out.startswith("URL"), out
    time.sleep(0.3)


def stop():
    subprocess.run(["pkill", "-f", "^mono .*STARNET.exe --radice %s " % PEN])   # solo il server: non la shell che chiama
    time.sleep(0.6)


def foto(d):
    res = {}
    for r, _, fs in os.walk(d):
        for f in fs:
            p = os.path.join(r, f)
            res[os.path.relpath(p, d)] = hashlib.sha256(open(p, "rb").read()).hexdigest()
    return res


def voce(j):
    return [v for v in j["voci"] if v["id"] == ID][0]


def controlla():
    st, d = call(PORT, "/api/aggiorna/controlla", {})
    assert st == 200 and d["ok"], d
    while True:
        st, d = call(PORT, "/api/stato")
        j = d["lavoro"]
        if j and j["tipo"] == "controllo" and not j["attivo"]:
            return voce(j), j
        time.sleep(0.5)


def installa():
    st, d = call(PORT, "/api/aggiorna/installa", {"ids": [ID]})
    assert st == 200 and d["ok"], d
    j = wait_job(PORT, "installazione", show=False)
    return voce(j), j


def ufficiale(zipname, sub="STARNET-Polaris"):
    t = "/tmp/pol-uff"
    shutil.rmtree(t, ignore_errors=True)
    subprocess.run(["unzip", "-q", zipname, "-d", t], check=True)
    return foto(os.path.join(t, sub) if sub else t)


def appinfo():
    return open(os.path.join(APP, "App", "AppInfo", "appinfo.ini"), encoding="utf-8").read()


def tmp_vuota():
    return not os.path.exists(os.path.join(PEN, "PortableApps", ".starnet-tmp"))


# ---------------------------------------------------------------------------------------------- preparazione
subprocess.run(["python3", "-I", ROOT + "/launcher/tests/prepara_penna.py", PEN], check=True, capture_output=True)
# solo Polaris nel catalogo della penna di prova: i controlli non passano dalle 30 pagine di PortableApps.com
_cat = os.path.join(PEN, "STARNET", "catalogo.json")
_c = json.load(open(_cat, encoding="utf-8"))
_c["programmi"] = [p for p in _c["programmi"] if p["id"] == ID]
json.dump(_c, open(_cat, "w", encoding="utf-8"), ensure_ascii=False)
open(GLOG, "w").close()
scenario()
gh = subprocess.Popen(["python3", "-I", ROOT + "/launcher/tests/finto_github.py", str(GH), SCEN, GLOG])
time.sleep(0.8)
try:
    server()
    # 1 ---------------------------------------------------------------- penna vuota: controllo e installazione
    v, j = controlla()
    check("1a controllo: Polaris da installare, versione 0.13.1 dall'API", v["stato"] == "mancante" and v["disp"] == "0.13.1", v)
    check("1b controllo: dimensione del download dall'API (35 MB)", v["dim"] == "35 MB", v["dim"])
    v, j = installa()
    check("1c installazione riuscita", v["stato"] == "fatto" and v["inst"] == "0.13.1", v)
    uff = ufficiale(PK + "/polaris-0.13.1.zip")
    inst = {k: h for k, h in foto(APP).items() if not k.startswith("App" + os.sep)}
    check("1d file identici al pacchetto ufficiale (%d file)" % len(uff), inst == uff, set(inst) ^ set(uff))
    check("1e appinfo.ini con versione e avvio", "DisplayVersion=0.13.1" in appinfo() and "Start=Polaris.exe" in appinfo())
    check("1f icone copiate", all(os.path.exists(os.path.join(APP, "App", "AppInfo", "appicon_%d.png" % s)) for s in (16, 32, 75, 128, 256)))
    check("1g nessuna cartella Data aggiunta a Polaris", not os.path.exists(os.path.join(APP, "Data")))
    check("1h cartella temporanea tolta", tmp_vuota())
    man = json.load(open(os.path.join(PEN, "STARNET", "dati", "installati.json")))[ID]
    check("1i registro: impronta del pacchetto", man["sha256"] == hashlib.sha256(open(PK + "/polaris-0.13.1.zip", "rb").read()).hexdigest(), man)
    st, d = call(PORT, "/api/stato")
    a = [x for x in d["app"] if x["id"] == ID][0]
    check("1l stato: pronto, versione 0.13.1, installato dal launcher", a["pronta"] and a["versione"] == "0.13.1" and a["installataDa"] == "launcher", a)
    req = open(GLOG).read()
    check("1m GitHub interrogato con lo User-Agent del launcher", "STARNET-Launcher" in req)
    check("1n URL dell'API non usato per scaricare (indirizzo composto dal launcher)", "example.invalid" not in req)
    scenario(api="guasta", rinvio="403")
    v, j = controlla()
    check("1o GitHub giù, stessa versione del catalogo: non verificato (non 'aggiornato')", v["stato"] == "sconosciuto" and v["riserva"], v)
    check("1p riepilogo del controllo onesto", j["esito"] == "1 non verificato (sito non raggiungibile).", j["esito"])
    scenario()

    # 2 ---------------------------------------------------------------- dati dell'utente sulla penna
    kit = os.path.join(APP, "strumenti-scaricati")
    os.makedirs(os.path.join(kit, "HWiNFO"))
    open(os.path.join(kit, "HWiNFO", "HWiNFO64.exe"), "wb").write(os.urandom(300000))
    open(os.path.join(kit, "HWiNFO", "polaris.json"), "w").write('{"exe":"HWiNFO64.exe"}')
    open(os.path.join(kit, "LEGGIMI.txt"), "w").write("kit")
    open(os.path.join(APP, "rapporto-PC-UFFICIO.html"), "w").write("<html>rapporto</html>")
    utente = {k: h for k, h in foto(APP).items() if k.startswith("strumenti-scaricati") or k.startswith("rapporto")}
    prima = foto(APP)

    # 3 ---------------------------------------------------------------- nuova versione pubblicata
    scenario(versione="0.14.0", zip=PK + "/polaris-0.14.0.zip")
    v, j = controlla()
    check("3a controllo: aggiornamento 0.13.1 -> 0.14.0", v["stato"] == "aggiornabile" and v["inst"] == "0.13.1" and v["disp"] == "0.14.0", v)

    # 4 ---------------------------------------------------------------- impronte che non coincidono
    scenario(versione="0.14.0", zip=PK + "/polaris-0.14.0.zip", sha="sbagliato")
    v, j = installa()
    check("4a .sha256 diverso dall'impronta di GitHub: bloccato", v["stato"] == "errore" and "non coincidono" in v["msg"], v)
    check("4b penna invariata", foto(APP) == prima)
    scenario(versione="0.14.0", zip=PK + "/polaris-0.14.0.zip", sha="sbagliato", digest="manca")
    v, j = installa()
    check("4c pacchetto diverso dall'impronta pubblicata: bloccato, il messaggio dice file e server", v["stato"] == "errore" and
          "Il file STARNET-Polaris-0.14.0-windows-amd64.zip scaricato da 127.0.0.1 non corrisponde all'impronta SHA-256" in v["msg"], v)
    check("4d penna invariata", foto(APP) == prima and tmp_vuota())
    scenario(versione="0.14.0", zip=PK + "/polaris-0.14.0.zip", sha="altro-nome")
    v, j = installa()
    check("4e .sha256 di un altro pacchetto: bloccato", v["stato"] == "errore" and "non è valido" in v["msg"], v)
    scenario(versione="0.14.0", zip=PK + "/polaris-0.14.0.zip", sha="manca", digest="manca")
    v, j = installa()
    check("4f nessuna impronta pubblicata: bloccato", v["stato"] == "errore" and "non disponibile" in v["msg"], v)
    check("4g penna invariata", foto(APP) == prima and tmp_vuota())

    # 5 ---------------------------------------------------------------- API non disponibile: rinvio di github.com
    scenario(versione="0.14.0", zip=PK + "/polaris-0.14.0.zip", api="403")
    v, j = controlla()
    check("5a API 403: versione letta dal rinvio di /releases/latest", v["stato"] == "aggiornabile" and v["disp"] == "0.14.0" and not v["riserva"], v)

    # 6 ---------------------------------------------------------------- errore durante la sostituzione: ripristino
    stop()
    server("--prova-errore", ID)
    scenario(versione="0.14.0", zip=PK + "/polaris-0.14.0.zip")
    v, j = installa()
    check("6a errore simulato riportato", v["stato"] == "errore" and "simulato" in v["msg"], v)
    check("6b ripristino: versione precedente identica, kit compreso", foto(APP) == prima, set(foto(APP)) ^ set(prima))
    check("6c cartella temporanea tolta", tmp_vuota())
    stop()
    server()

    # 7 ---------------------------------------------------------------- aggiornamento vero
    v, j = installa()
    check("7a aggiornamento a 0.14.0 riuscito", v["stato"] == "fatto" and v["inst"] == "0.14.0", v)
    dopo = foto(APP)
    check("7b kit e rapporto dell'utente conservati identici", all(dopo.get(k) == h for k, h in utente.items()), [k for k, h in utente.items() if dopo.get(k) != h])
    uff14 = ufficiale(PK + "/polaris-0.14.0.zip")
    prog = {k: h for k, h in dopo.items() if not (k.startswith("App" + os.sep) or k in utente)}
    check("7c programma identico al pacchetto 0.14.0", prog == uff14, set(prog) ^ set(uff14))
    check("7d appinfo.ini aggiornato a 0.14.0", "DisplayVersion=0.14.0" in appinfo() and "PackageVersion=0.14.0.0" in appinfo())
    check("7e nessuna cartella Data, nessun file .starnet-nuovo", not os.path.exists(os.path.join(APP, "Data")) and not any(k.endswith(".starnet-nuovo") for k in dopo))
    check("7f cartella temporanea tolta", tmp_vuota())
    v, j = controlla()
    check("7g controllo dopo l'aggiornamento: aggiornato", v["stato"] == "aggiornato", v)

    # 8 ---------------------------------------------------------------- GitHub non raggiungibile
    scenario(versione="0.14.0", zip=PK + "/polaris-0.14.0.zip", api="guasta", rinvio="403")
    v, j = controlla()
    check("8a GitHub giù: versione non verificata, nessun finto aggiornamento alla 0.13.1 del catalogo",
          v["stato"] == "sconosciuto" and "non posso verificare" in v["msg"], v)
    prima8 = foto(APP)
    v, j = installa()
    check("8b installazione forzata: rifiutata, la 0.14.0 resta", v["stato"] == "errore" and "resta" in v["msg"] and foto(APP) == prima8, v)
    scenario(versione="0.14.0", zip=PK + "/polaris-0.14.0.zip", asset="manca")
    v, j = controlla()
    check("8c release senza il pacchetto: non verificato, con il motivo", v["stato"] == "sconosciuto" and "non contiene" in v["msg"], v)

    # 9 ---------------------------------------------------------------- pacchetti anomali
    scenario(versione="0.14.1", zip=PK + "/polaris-0.14.1-piatto.zip")
    v, j = installa()
    check("9a zip senza cartella principale: installato", v["stato"] == "fatto" and v["inst"] == "0.14.1", v)
    check("9b kit ancora intatto", all(foto(APP).get(k) == h for k, h in utente.items()))
    prima9 = foto(APP)
    scenario(versione="0.14.2", zip=PK + "/polaris-0.14.2-senza-exe.zip")
    v, j = installa()
    check("9c zip senza Polaris.exe: rifiutato", v["stato"] == "errore" and "manca Polaris.exe" in v["msg"], v)
    check("9d penna invariata", foto(APP) == prima9 and tmp_vuota())

    # 10 --------------------------------------------------------------- interruzione a meta' (PC spento, penna tolta)
    stop()
    tmp = os.path.join(PEN, "PortableApps", ".starnet-tmp")
    vecchio, nuovo = os.path.join(tmp, "vecchio-" + ID), os.path.join(tmp, "nuovo-" + ID)
    os.makedirs(tmp)
    shutil.move(APP, vecchio)
    shutil.copytree(vecchio, nuovo, ignore=shutil.ignore_patterns("strumenti-scaricati"))
    # meta' del kit era gia' passata nella versione nuova; un file nuovo era stato messo da parte
    os.makedirs(os.path.join(nuovo, "strumenti-scaricati", "HWiNFO"))
    shutil.move(os.path.join(vecchio, "strumenti-scaricati", "HWiNFO", "HWiNFO64.exe"), os.path.join(nuovo, "strumenti-scaricati", "HWiNFO", "HWiNFO64.exe"))
    open(os.path.join(vecchio, "strumenti-scaricati", "LEGGIMI.txt.starnet-nuovo"), "w").write("nuovo")
    os.makedirs(os.path.join(tmp, "estratto-" + ID, "STARNET-Polaris"))
    server()
    check("10a all'avvio la versione precedente torna al suo posto", os.path.isdir(APP))
    check("10b kit ricomposto e identico", all(foto(APP).get(k) == h for k, h in utente.items()), [k for k, h in utente.items() if foto(APP).get(k) != h])
    check("10c nessun file .starnet-nuovo rimasto", not any(k.endswith(".starnet-nuovo") for k in foto(APP)))
    check("10d cartelle temporanee tolte", tmp_vuota())
    st, d = call(PORT, "/api/stato")
    a = [x for x in d["app"] if x["id"] == ID][0]
    check("10e Polaris pronto dopo il recupero", a["pronta"] and a["versione"] == "0.14.1", a)

    # 11 --------------------------------------------------------------- avvio e pagina web
    open("/tmp/avvii.log", "w").close()
    st, d = call(PORT, "/api/avvia", {"id": ID, "n": 0, "admin": True})
    st2, d2 = call(PORT, "/api/apri", {"cosa": "web", "id": ID})
    log = open("/tmp/avvii.log").read()
    check("11a avvio come amministratore di Polaris.exe dalla penna", d["ok"] and ("avvia|%s/Polaris.exe|admin" % APP) in log, log)
    check("11b pagina delle release su GitHub", d2["ok"] and "apri|https://github.com/number959/Lanterna/releases" in log, log)
    stop()
    cat = os.path.join(PEN, "STARNET", "catalogo.json")
    c = json.load(open(cat, encoding="utf-8"))
    for url in ["https://github.com/number959/Lanterna/../../evil/repo", "https://github.com.evil.example/number959/Lanterna/",
                "http://github.com/number959/Lanterna/releases", "https://user@github.com/number959/Lanterna/releases",
                "https://github.com:8443/number959/Lanterna/releases", "https://github.com/number959/LanternaX/releases"]:
        c["programmi"][0]["url"] = url
        json.dump(c, open(cat, "w", encoding="utf-8"), ensure_ascii=False)
        server()
        st, d = call(PORT, "/api/apri", {"cosa": "web", "id": ID})
        check("11c indirizzo non ammesso rifiutato: %s" % url, st == 200 and d["ok"] is False, d)
        stop()
finally:
    stop()
    gh.kill()
print("\nRISULTATO: %d ok, %d falliti" % (ok, fail))
sys.exit(1 if fail else 0)
