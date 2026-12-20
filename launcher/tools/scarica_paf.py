"""Scarica da PortableApps.com i pacchetti .paf.exe del catalogo (ultima versione), verificando lo SHA-256 pubblicato."""
import hashlib, html, json, os, re, sys, time, urllib.parse, urllib.request
CAT, OUT = sys.argv[1], sys.argv[2]
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
os.makedirs(OUT, exist_ok=True)
cat = json.load(open(CAT, encoding="utf-8"))
res = {}
for p in cat["programmi"]:
    if p.get("fonte") == "github":
        continue  # Polaris: lo scarica il launcher dalle release di GitHub
    url = "https://portableapps.com/apps/" + p["pagina"]
    s = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read().decode("utf-8", "replace")
    i = s.find("Download from PortableApps.com")
    links = [m for m in re.finditer(r'href="([^"]*downloading/\?[^"]*)"', s[:i])]
    q = urllib.parse.parse_qs(urllib.parse.urlsplit(html.unescape(links[-1].group(1))).query)
    appid, f = q["a"][0], q["f"][0]
    m = re.search(r"SHA256 Hash</strong>\s*:\s*([0-9a-fA-F]{64})", s)
    sha = m.group(1).lower()
    ver = re.search(r"Version\s+([^<]+?)\s+for Windows", s).group(1)
    if p.get("lingua"):
        for row in re.finditer(r"<tr>(.*?)</tr>", s, re.S):
            r = row.group(1)
            mm = re.search(r'f=([^"&]+_%s\.paf\.exe)' % p["lingua"], r)
            if mm:
                f = mm.group(1); sha = re.search(r'class="hash">\s*([0-9a-fA-F]{64})', r).group(1).lower()
    dest = os.path.join(OUT, f)
    if not (os.path.exists(dest) and hashlib.sha256(open(dest, "rb").read()).hexdigest() == sha):
        dl = "https://portableapps.com/redir2/?" + urllib.parse.urlencode({"a": appid, "s": "s", "d": "pa", "f": f})
        data = urllib.request.urlopen(urllib.request.Request(dl, headers=UA), timeout=600).read()
        h = hashlib.sha256(data).hexdigest()
        if h != sha:
            print("HASH ERRATO", p["id"], f, h, sha); continue
        open(dest, "wb").write(data)
    res[p["id"]] = {"file": f, "sha256": sha, "versione": ver, "appid_pagina": appid}
    print("ok", p["id"], ver, f, flush=True)
    time.sleep(0.2)
json.dump(res, open(os.path.join(OUT, "_scaricati.json"), "w"), indent=1)
