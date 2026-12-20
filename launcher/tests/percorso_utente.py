"""Percorso completo nell'interfaccia: installa tutto dalla penna vuota, poi avvia e apre come farebbe l'utente."""
import os, re, sys, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
port = sys.argv[1]
url = "http://127.0.0.1:%s/#k=0123456789abcdef0123456789abcdef" % port
errori = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_page(viewport={"width": 1280, "height": 820})
    pg.on("pageerror", lambda e: errori.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errori.append(m.text))
    pg.goto(url)
    t0 = time.time()
    if pg.query_selector(".benvenuto"):
        print("benvenuto presente:", pg.inner_text(".benvenuto h2"))
        pg.click(".benvenuto .btn-primario")
    else:
        print("installazione già avviata: apro la vista")
        pg.click('.voce[data-vista="installa"]')
    pg.wait_for_selector("#ins-esito")
    time.sleep(6)
    pg.screenshot(path=ROOT + "/launcher/shots/20-installazione-in-corso.png")
    while True:
        e = pg.inner_text("#ins-esito")
        if re.search("installati|errori", e) and not pg.is_visible("#ins-annulla"): break
        if time.time() - t0 > 1800: raise SystemExit("tempo scaduto")
        time.sleep(2)
    print("esito:", pg.inner_text("#ins-esito"), "in %.0f s" % (time.time() - t0))
    stati = pg.eval_on_selector_all(".riga[data-id] .stato", "els => els.map(e => e.textContent)")
    print("stati:", {s: stati.count(s) for s in set(stati)})
    # dopo l'installazione restano selezionate solo le righe da rifare (Errore o Annullato)
    sbagliate = pg.eval_on_selector_all(".riga[data-id]", "rs => rs.filter(r => r.querySelector('.spunta').checked !== "
                                        "['Errore', 'Annullato'].includes(r.querySelector('.stato').textContent)).map(r => r.dataset.id)")
    print("pulsante dopo l'installazione:", pg.inner_text("#ins-via"), "| selezione sbagliata:", sbagliate)
    pg.screenshot(path=ROOT + "/launcher/shots/21-installazione-finita.png", full_page=False)
    pg.click(".voce[data-cat='']")
    time.sleep(1)
    n_pronte = pg.eval_on_selector_all(".tessera:not(.assente) .t-avvia", "els => els.length")
    print("programmi avviabili nella griglia:", n_pronte)
    pg.click('.tessera[data-id="CPU-ZPortable"] .t-apri'); time.sleep(0.6)
    pg.click("#scheda .btn-primario"); time.sleep(0.8)
    print("avviso dopo Avvia:", pg.inner_text("#avvisi"))
    pg.keyboard.press("Escape"); time.sleep(0.4)
    pg.click('.tessera[data-id="7-ZipPortable"] .t-apri'); time.sleep(0.6)
    pg.click("#scheda >> text=Avvia come amministratore"); time.sleep(0.6)
    pg.click("#scheda >> text=Apri la cartella"); time.sleep(0.6)
    pg.click("#scheda >> text=Pagina su PortableApps.com"); time.sleep(0.6)
    pg.keyboard.press("Escape"); time.sleep(0.4)
    pg.hover('.tessera[data-id="FirefoxPortable"]'); pg.click('.tessera[data-id="FirefoxPortable"] .t-avvia'); time.sleep(0.6)
    pg.keyboard.press("/"); pg.keyboard.type("temperatura"); time.sleep(0.5)
    print("ricerca 'temperatura':", pg.eval_on_selector_all(".tessera .t-nome", "els => els.map(e => e.textContent)"))
    pg.keyboard.press("Escape"); time.sleep(0.3)
    pg.click('.voce[data-vista="copie"]'); time.sleep(0.5)
    pg.click(".copia >> text=Apri la cartella"); time.sleep(0.4)
    pg.click(".copia >> text=Leggi il rapporto"); time.sleep(0.4)
    pg.click('.voce[data-vista="avvio"]'); time.sleep(0.5)
    pg.click(".iso.speciale >> text=Mostra il file"); time.sleep(0.4)
    pg.click("#apri-penna"); time.sleep(0.4)
    pg.click("#apri-guida"); time.sleep(0.4)
    pg.click('.voce[data-vista="installa"]'); time.sleep(0.5)
    pg.click("#ins-controlla"); time.sleep(1)
    for _ in range(120):
        if "in corso" not in pg.inner_text("#ins-esito"): break
        time.sleep(1)
    print("dopo il controllo:", pg.inner_text("#ins-esito"), "| pulsante:", pg.inner_text("#ins-via"))
    b.close()
print("errori della pagina:", errori)
sys.exit(1 if errori or "Errore" in stati or sbagliate else 0)
