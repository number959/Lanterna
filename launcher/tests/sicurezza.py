"""Prove di sicurezza del server locale del launcher."""
import json, os, socket, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT + "/launcher/tests")
from api import call, T
port = int(sys.argv[1])
ok = fail = 0
def check(nome, cond, info=""):
    global ok, fail
    if cond: ok += 1; print("ok   ", nome)
    else: fail += 1; print("FALLITO", nome, info)
def raw(data, timeout=5):
    s = socket.create_connection(("127.0.0.1", port), timeout=timeout)
    s.sendall(data)
    out = b""
    try:
        while True:
            b = s.recv(65536)
            if not b: break
            out += b
    except socket.timeout:
        pass
    s.close()
    return out
H = "127.0.0.1:%d" % port
st, d = call(port, "/api/stato", token=None); check("stato senza chiave -> 403", st == 403, st)
st, d = call(port, "/api/stato", token="0" * 32); check("stato con chiave sbagliata -> 403", st == 403, st)
st, d = call(port, "/api/stato"); check("stato con chiave -> 200", st == 200 and "app" in d, st)
r = raw(("GET /api/stato HTTP/1.1\r\nHost: evil.example:%d\r\nX-Starnet: %s\r\n\r\n" % (port, T)).encode())
check("Host diverso (DNS rebinding) -> 421", r.startswith(b"HTTP/1.1 421"), r[:40])
r = raw(("GET / HTTP/1.1\r\nHost: attacker.test\r\n\r\n").encode())
check("pagina con Host estraneo -> 421", r.startswith(b"HTTP/1.1 421"), r[:40])
st, d = call(port, "/api/avvia", {"id": "PuTTYPortable"}, headers={"Origin": "https://evil.example"}); check("POST da altra origine -> 403", st == 403, st)
st, d = call(port, "/api/stato", headers={"Sec-Fetch-Site": "cross-site"}); check("richiesta cross-site -> 403", st == 403, st)
st, d = call(port, "/api/icona?id=PuTTYPortable", token=None, headers={"Sec-Fetch-Site": "cross-site"}); check("icona richiesta da altro sito -> 403", st == 403, st)
st, d = call(port, "/api/icona?id=PuTTYPortable", token=None); check("icona dalla pagina -> 200", st == 200, st)
for path in ["/../../../etc/passwd", "/%2e%2e/%2e%2e/etc/passwd", "/..%2f..%2fSTARNET%2fcatalogo.json", "/ui/../catalogo.json",
             "/%5c..%5ccatalogo.json", "/app.css%00.js", "/C:/Windows/win.ini", "//etc/passwd"]:
    r = raw(("GET %s HTTP/1.1\r\nHost: %s\r\n\r\n" % (path, H)).encode())
    check("percorso vietato %s -> 404" % path, r.startswith(b"HTTP/1.1 404") or r.startswith(b"HTTP/1.1 400"), r[:30])
for q in ["../../STARNET", "..\\..\\STARNET", "PuTTYPortable/../7-ZipPortable", "/etc", "C:\\Windows"]:
    st, d = call(port, "/api/icona?id=" + q, token=None); check("icona con id %r -> 404" % q, st == 404, st)
st, d = call(port, "/api/avvia", {"id": "../../STARNET"}); check("avvio id inesistente rifiutato", st == 200 and d["ok"] is False, d)
st, d = call(port, "/api/avvia", {"id": "PuTTYPortable", "n": 99}); check("avvio con indice fuori intervallo -> primo avvio", st == 200 and d["ok"] is True, d)
for cosa, id_ in [("copia", "../STARNET"), ("copia", "SalvaDati_..\\..\\x"), ("rapporto", "SalvaDati_X/../../etc"), ("iso", "../../etc/passwd"),
                  ("iso", "STARNET/catalogo.json"), ("web", "NonEsiste"), ("app", "../STARNET"), ("boh", "")]:
    st, d = call(port, "/api/apri", {"cosa": cosa, "id": id_}); check("apri %s %r rifiutato" % (cosa, id_), st == 200 and d["ok"] is False, d)
r = raw(("POST /api/avvia HTTP/1.1\r\nHost: %s\r\nX-Starnet: %s\r\nContent-Type: text/plain\r\nContent-Length: 2\r\n\r\n{}" % (H, T)).encode())
check("POST senza JSON -> 400", r.startswith(b"HTTP/1.1 400"), r[:30])
r = raw(("POST /api/avvia HTTP/1.1\r\nHost: %s\r\nX-Starnet: %s\r\nContent-Type: application/json\r\nContent-Length: 99999999\r\n\r\n{}" % (H, T)).encode())
check("corpo troppo grande -> chiuso", r == b"", r[:30])
r = raw(("PUT /api/stato HTTP/1.1\r\nHost: %s\r\nX-Starnet: %s\r\n\r\n" % (H, T)).encode())
check("metodo PUT -> 405", r.startswith(b"HTTP/1.1 405"), r[:30])
r = raw(b"GET / HTTP/1.1\r\nHost: " + H.encode() + b"\r\nX-Pad: " + b"a" * 40000 + b"\r\n\r\n")
check("intestazioni enormi -> chiuso", r == b"", r[:30])
r = raw(("GET /api/eventi HTTP/1.1\r\nHost: %s\r\n\r\n" % H).encode(), timeout=2)
check("eventi senza chiave -> 403", r.startswith(b"HTTP/1.1 403"), r[:30])
r = raw(("GET / HTTP/1.1\r\nHost: %s\r\n\r\n" % H).encode())
hdr = r.split(b"\r\n\r\n")[0].decode()
check("pagina con CSP", "Content-Security-Policy: default-src 'none'" in hdr, hdr)
check("pagina con X-Frame-Options DENY", "X-Frame-Options: DENY" in hdr)
check("pagina senza cache", "Cache-Control: no-store" in hdr)
r = raw(("GET /api/stato HTTP/1.1\r\nHost: %s\r\nX-Starnet: %s\r\n\r\n" % (H, T)).encode())
check("risposta API senza Access-Control-Allow-Origin", b"Access-Control-Allow-Origin" not in r.split(b"\r\n\r\n")[0])
import subprocess
ips = [x for x in subprocess.run(["hostname", "-I"], capture_output=True, text=True).stdout.split() if not x.startswith("127.")]
esterno = []
for ip in ips:
    s = socket.socket(socket.AF_INET6 if ":" in ip else socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.settimeout(1); s.connect((ip, port)); esterno.append(ip)
    except Exception:
        pass
    finally:
        s.close()
if ips:
    check("server non raggiungibile dagli indirizzi di rete %s" % ips, not esterno, esterno)
else:
    print("saltato server non raggiungibile dagli indirizzi di rete: hostname -I non restituisce indirizzi")
print("\nRISULTATO: %d ok, %d falliti%s" % (ok, fail, "" if ips else ", 1 saltato"))
sys.exit(1 if fail else 0)
