"""Legge dalle pagine di PortableApps.com: nome, versione, file, dimensione, licenza, SHA256, data, descrizione."""
import html, json, re, sys, time, urllib.request
CANDIDATI = sys.argv[1:]
UA = {"User-Agent": "Mozilla/5.0"}
out = []
for slug in CANDIDATI:
    url = "https://portableapps.com/apps/" + slug
    try:
        s = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read().decode("utf-8", "replace")
    except Exception as e:
        out.append({"slug": slug, "errore": str(e)}); continue
    txt = lambda a: html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", a))).strip()
    def field(label):
        m = re.search(label + r"\s*</[^>]+>\s*:?\s*(.*?)</(?:div|li|p)>", s, re.S) or re.search(label + r"\s*:?\s*(.*?)<br", s, re.S)
        return txt(m.group(1)) if m else ""
    d = {"slug": slug, "url": url}
    m = re.search(r"<title>(.*?)\s*\|", s); d["nome"] = txt(m.group(1)) if m else ""
    m = re.search(r"Version ([^<]*?) for Windows", s); d["versione"] = m.group(1).strip() if m else ""
    m = re.search(r"downloading/\?a=([^&]+)&(?:amp;)?s=s&(?:amp;)?p=&(?:amp;)?d=pa&(?:amp;)?n=[^&]*&(?:amp;)?f=([^\"&]+\.paf\.exe)", s)
    d["appid"], d["file"] = (m.group(1), m.group(2)) if m else ("", "")
    m = re.search(r"([0-9.,]+\s*[MG]B) download", s); d["download"] = m.group(1) if m else ""
    m = re.search(r"([0-9.,]+\s*[MG]B) installed", s); d["installato"] = m.group(1) if m else ""
    i = s.find("Download Details")
    det = txt(s[i:i + 4000]) if i >= 0 else ""
    m = re.search(r"SHA256 Hash\s*:\s*([0-9a-fA-F]{64})", det)
    d["sha256"] = m.group(1).lower() if m else ""
    for k, lab in (("licenza", "App License"), ("aggiornato", "Date Updated"), ("requisiti", "System Requirements"), ("editore", "Publisher")):
        m = re.search(lab + r"\s*:\s*(.*?)\s{2,}|" + lab + r"\s*:\s*(.*?)(?= [A-Z][a-zA-Z ]+ :)", det)
        d[k] = (m.group(1) or m.group(2) or "").strip() if m else ""
    j = s.find("field-name-body")
    body = txt(s[j:j + 3000]) if j >= 0 else ""
    body = re.sub(r"^field-name-body[^>]*>\s*", "", body)
    d["descrizione"] = body.split(" Learn more about")[0][:600]
    out.append(d)
    time.sleep(0.3)
json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
