"""Percorso dell'utente con STARNET Polaris: dalla vetrina su penna vuota all'avvio, solo con l'interfaccia."""
import os, re, sys, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
port = sys.argv[1]
url = "http://127.0.0.1:%s/#k=0123456789abcdef0123456789abcdef" % port
errori, ok, fail = [], 0, 0


def check(nome, cond, info=""):
    global ok, fail
    if cond:
        ok += 1; print("ok    ", nome, flush=True)
    else:
        fail += 1; print("FALLITO", nome, info, flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_page(viewport={"width": 1280, "height": 820})
    pg.on("pageerror", lambda e: errori.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errori.append(m.text))
    pg.goto(url)
    pg.wait_for_selector(".eroe")
    check("vetrina in cima alla pagina", pg.evaluate("document.querySelector('#vista').firstElementChild.classList.contains('vetrina')"))
    check("vetrina: Polaris non installato", pg.is_visible(".eroe.assente") and pg.inner_text(".eroe .e-azioni") .strip() == "Installa")
    check("invito a installare tutto sotto la vetrina", pg.evaluate("!!document.querySelector('.vetrina + .benvenuto')"))
    t0 = time.time()
    pg.click(".eroe .e-azioni .btn-primario")
    pg.wait_for_selector("#ins-esito")
    check("si apre «Installa e aggiorna»", pg.is_visible('.voce[data-vista="installa"].attiva'))
    while True:
        e = pg.inner_text("#ins-esito")
        if re.search("installat|errori", e) and not pg.is_visible("#ins-annulla"):
            break
        if time.time() - t0 > 600:
            raise SystemExit("tempo scaduto")
        time.sleep(1)
    print("esito:", e, "in %.0f s" % (time.time() - t0))
    check("installazione da GitHub riuscita", e == "Programma installato.", e)
    riga = pg.inner_text('.riga[data-id="STARNETPolaris"]')
    check("riga di Polaris: installato", "Installato" in riga and "0.13.1" in riga, riga)
    pg.click("#home")
    pg.wait_for_selector(".eroe:not(.assente)")
    check("vetrina: ora c'è «Avvia»", "Avvia" in pg.inner_text(".eroe .e-azioni"))
    check("vetrina: versione sulla penna", "Versione 0.13.1 sulla penna" in pg.inner_text(".eroe .e-stato"))
    pg.click(".eroe .e-azioni .btn-primario")
    pg.wait_for_selector(".avviso.ok")
    check("avvio dalla vetrina confermato", "STARNET Polaris avviato" in pg.inner_text(".avviso.ok"))
    pg.click(".eroe .e-azioni .btn:not(.btn-primario)")
    time.sleep(0.5)
    check("avvio come amministratore confermato", "avviato come amministratore" in pg.inner_text("#avvisi"))
    # scheda dal link e dalla ricerca
    pg.click(".eroe .e-stato .link")
    pg.wait_for_selector(".scheda.aperta")
    check("scheda con slogan e nota sull'amministratore",
          "La stella polare" in pg.inner_text(".sch-cat") and "SMART" in pg.inner_text(".sch-admin"))
    pg.keyboard.press("Escape")
    time.sleep(0.4)
    pg.fill("#q", "polaris")
    time.sleep(0.4)
    check("ricerca «polaris»: una tessera col marchio", pg.locator(".tessera").count() == 1 and pg.locator(".tessera .logo-mini").count() == 1)
    ids = pg.evaluate("[...document.querySelectorAll('clipPath')].map(c => c.id)")
    check("id dei tracciati di ritaglio unici", len(ids) == len(set(ids)), ids)
    pg.screenshot(path=ROOT + "/launcher/shots/polaris/p9-percorso-fine.png")
    b.close()
check("nessun errore JavaScript", not errori, errori)
print("\nRISULTATO: %d ok, %d falliti" % (ok, fail))
sys.exit(1 if fail else 0)
