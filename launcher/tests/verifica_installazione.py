"""Controlla che ogni programma installato dal launcher sia completo e avviabile (struttura PortableApps)."""
import json, os, re, sys
pen = sys.argv[1]
pa = os.path.join(pen, "PortableApps")
def rd(p):
    b = open(p, "rb").read()
    if b[:2] == b"\xff\xfe": return b[2:].decode("utf-16-le")
    if b[:3] == b"\xef\xbb\xbf": return b[3:].decode("utf-8")
    try: return b.decode("utf-8")
    except UnicodeDecodeError: return b.decode("cp1252")
def ini(p):
    d, cur = {}, None
    for line in rd(p).splitlines():
        line = line.strip()
        if line.startswith("["): cur = line.strip("[]").lower(); d.setdefault(cur, {}); continue
        if "=" in line and cur and not line.startswith(";"):
            k, v = line.split("=", 1); d[cur].setdefault(k.strip().lower(), v.strip())
    return d
def ci(base, rel):
    cur = base
    for part in rel.replace("\\", "/").split("/"):
        if not part: continue
        cands = [e for e in os.listdir(cur)] if os.path.isdir(cur) else []
        m = [e for e in cands if e.lower() == part.lower()]
        if not m: return None
        cur = os.path.join(cur, m[0])
    return cur
cat = json.load(open(os.path.join(pen, "STARNET", "catalogo.json"), encoding="utf-8"))
problemi = 0
for p in cat["programmi"]:
    d = os.path.join(pa, p["id"])
    err = []
    if not os.path.isdir(d): print("MANCA", p["id"]); problemi += 1; continue
    top = sorted(os.listdir(d))
    if p.get("fonte") == "github":
        # programma da GitHub: niente cartella Data, appinfo.ini scritto dal launcher, eseguibile nella radice
        aip = ci(d, "App/AppInfo/appinfo.ini")
        ai = ini(aip) if aip else {}
        if not ci(d, p["eseguibile"]): err.append("manca %s" % p["eseguibile"])
        if ai.get("control", {}).get("start") != p["eseguibile"]: err.append("appinfo.ini: Start diverso")
        if not ai.get("version", {}).get("displayversion"): err.append("appinfo.ini: manca la versione")
        if "Data" in top: err.append("cartella Data inattesa")
        n = sum(len(f) for _, _, f in os.walk(d))
        size = sum(os.path.getsize(os.path.join(r, x)) for r, _, f in os.walk(d) for x in f)
        print("%-26s %-5s %5d file %7.1f MB  versione %s %s" % (p["id"], "OK" if not err else "ERR", n, size / 1048576,
              ai.get("version", {}).get("displayversion"), "; ".join(err)))
        problemi += bool(err)
        continue
    bad = [x for x in top if x.startswith("$") or x.startswith("[") or x.lower() in ("7ztemp", "innoextracttemp")]
    if bad: err.append("file interni rimasti: %s" % bad)
    if "Data" not in top: err.append("manca Data")
    aip = ci(d, "App/AppInfo/appinfo.ini")
    if not aip: print("%-26s ERR   manca App\\AppInfo\\appinfo.ini" % p["id"]); problemi += 1; continue
    ai = ini(aip)
    start = ai.get("control", {}).get("start")
    if not start or not ci(d, start): err.append("manca il launcher %s" % start)
    li = ci(d, "App/AppInfo/Launcher/%s.ini" % p["id"])
    exes = []
    if li:
        L = ini(li).get("launch", {})
        for k in ("programexecutable", "programexecutable64"):
            if L.get(k): exes.append(L[k])
        if exes and not any(ci(d, "App/" + x) for x in exes): err.append("manca il programma %s" % exes)
        exes = [x + ("" if ci(d, "App/" + x) else " (assente: solo per Windows a 32 bit)") for x in exes]
    n = sum(len(f) for _, _, f in os.walk(d))
    size = sum(os.path.getsize(os.path.join(r, x)) for r, _, f in os.walk(d) for x in f)
    print("%-26s %-5s %5d file %7.1f MB  %s %s" % (p["id"], "OK" if not err else "ERR", n, size / 1048576, exes, "; ".join(err)))
    problemi += bool(err)
extra = [x for x in os.listdir(pa) if x not in [p["id"] for p in cat["programmi"]]]
print("altro in PortableApps:", extra)
print("PROBLEMI:", problemi)
sys.exit(1 if problemi else 0)
