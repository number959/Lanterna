"""Fotografie dell'interfaccia con Chrome (Playwright)."""
import sys, time
from playwright.sync_api import sync_playwright
port = sys.argv[1]
out = sys.argv[2]
w, hgt = (int(x) for x in (sys.argv[3] if len(sys.argv) > 3 else "1280x820").split("x"))
azioni = sys.argv[4] if len(sys.argv) > 4 else "programmi"
url = "http://127.0.0.1:%s/#k=0123456789abcdef0123456789abcdef" % port
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--force-color-profile=srgb"])
    pg = b.new_page(viewport={"width": w, "height": hgt}, device_scale_factor=1)
    msgs = []
    pg.on("console", lambda m: msgs.append("console %s: %s" % (m.type, m.text)))
    pg.on("pageerror", lambda e: msgs.append("ERRORE PAGINA: %s" % e))
    pg.goto(url)
    pg.wait_for_selector(".tessera", timeout=15000)
    time.sleep(2.6)
    for i, a in enumerate(azioni.split(",")):
        a = a.strip()
        if a == "programmi":
            pass
        elif a.startswith("vista:"):
            pg.click('.voce[data-vista="%s"]' % a[6:]); time.sleep(0.6)
        elif a.startswith("scheda:"):
            pg.click('.tessera[data-id="%s"] .t-apri' % a[7:]); time.sleep(0.6)
        elif a.startswith("cerca:"):
            pg.fill("#q", a[6:]); time.sleep(0.5)
        elif a.startswith("hover:"):
            pg.hover('.tessera[data-id="%s"]' % a[6:]); time.sleep(0.4)
        elif a.startswith("scorri:"):
            pg.evaluate("document.querySelector('#vista').scrollTop=%s" % a[7:]); time.sleep(0.6)
        elif a.startswith("clic:"):
            pg.click(a[5:]); time.sleep(0.8)
        elif a.startswith("attendi:"):
            time.sleep(float(a[8:]))
        elif a.startswith("foto:"):
            pg.screenshot(path=out.replace(".png", "-" + a[5:] + ".png")); continue
    pg.screenshot(path=out)
    for m in msgs:
        print(m)
    b.close()
print("ok", out)
