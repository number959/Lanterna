"""Piccolo client per le API del launcher (prove)."""
import json, sys, time, urllib.request
T = "0123456789abcdef0123456789abcdef"
def call(port, path, body=None, token=T, headers=None, method=None):
    h = {"X-Starnet": token} if token else {}
    if headers: h.update(headers)
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        h["Content-Type"] = "application/json"
    req = urllib.request.Request("http://127.0.0.1:%s%s" % (port, path), data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            b = r.read()
            try: return r.status, json.loads(b or b"null")
            except ValueError: return r.status, b
    except urllib.error.HTTPError as e:
        b = e.read()
        try: return e.code, json.loads(b)
        except Exception: return e.code, b.decode("utf-8", "replace")
def wait_job(port, tipo, timeout=3600, show=True):
    t0 = time.time(); last = None
    while time.time() - t0 < timeout:
        st, d = call(port, "/api/stato")
        j = d.get("lavoro")
        if j and j["tipo"] == tipo:
            line = "%s %s" % (j["conteggi"], j.get("esito"))
            if show and line != last:
                print(round(time.time() - t0), line, flush=True); last = line
            if not j["attivo"]:
                return j
        time.sleep(2)
    raise SystemExit("tempo scaduto")
if __name__ == "__main__":
    port = sys.argv[1]; cmd = sys.argv[2]
    if cmd == "controlla":
        print(call(port, "/api/aggiorna/controlla", {}))
        j = wait_job(port, "controllo")
        for v in j["voci"]: print("%-26s %-13s inst=%-14s disp=%-14s %s %s" % (v["id"], v["stato"], v["inst"], v["disp"], v["dim"], v["msg"]))
    elif cmd == "installa":
        ids = sys.argv[3].split(",") if len(sys.argv) > 3 else None
        if not ids:
            st, d = call(port, "/api/stato"); ids = [p["id"] for p in d["catalogo"]["programmi"]]
        print(call(port, "/api/aggiorna/installa", {"ids": ids}))
        j = wait_job(port, "installazione", timeout=7200)
        for v in j["voci"]: print("%-26s %-9s %-16s %s" % (v["id"], v["stato"], v["inst"], v["msg"]))
