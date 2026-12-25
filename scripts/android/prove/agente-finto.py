#!/usr/bin/env python3
"""Agente finto per le prove del guscio: segue il contratto (progetto, §4) e scrive in <dati>/finto/ quello che riceve.

Il file <dati>/modo dice come si comporta: «muore» esce subito con un errore, «rinasce» muore solo la prima volta, «muto» non manda
«pronto», «sordo» non legge e non si chiude alla fine di stdin.
"""
import json
import os
import sys
import threading
import time

dati = sys.argv[sys.argv.index("--dati") + 1]
fuori = os.path.join(dati, "finto")
os.makedirs(fuori, exist_ok=True)
modo = open(os.path.join(dati, "modo")).read() if os.path.exists(os.path.join(dati, "modo")) else ""
nati = os.path.join(fuori, "nati")
with open(nati, "a") as f:
    f.write(f"{os.getpid()}\n")
primo = len(open(nati).read().split()) == 1
with open(os.path.join(fuori, "ambiente.json"), "w") as f:
    json.dump({"argomenti": sys.argv[1:], **{k: os.environ.get(k) for k in ("TZ", "TMPDIR", "HOME", "SSL_CERT_DIR")}}, f)


def manda(**m):
    print(json.dumps(m), flush=True)


if modo == "muore" or modo == "rinasce" and primo:
    print("panic: prova di guasto\n\ngoroutine 1 [running]:", file=sys.stderr, flush=True)
    sys.exit(2)
if modo == "sordo":
    time.sleep(600)
manda(tipo="una-novità-che-il-guscio-non-conosce", x=1)
print("questa non è una riga JSON", flush=True)
if modo != "muto":
    manda(tipo="pronto", indirizzo=f"http://127.0.0.1:{40000 + os.getpid() % 20000}/?k=prova")


def ordini():
    """La prova scrive in <dati>/ordini le righe da mandare al guscio."""
    dove = os.path.join(dati, "ordini")
    while True:
        if os.path.exists(dove):
            with open(dove) as o:
                testo = o.read()
            os.remove(dove)
            print(testo, end="", flush=True)
        time.sleep(0.02)


threading.Thread(target=ordini, daemon=True).start()
with open(os.path.join(fuori, "ricevute"), "a", buffering=1) as f:
    for riga in sys.stdin:
        f.write(riga)
