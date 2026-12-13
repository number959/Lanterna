"""GitHub finto per le prove del launcher: API /releases/latest, rinvio di /releases/latest e download.

Il comportamento si legge a ogni richiesta da un file JSON (scenario), cosi' le prove lo cambiano senza riavviare:
  {"versione": "0.14.0", "zip": "/percorso/pacchetto.zip", "api": "ok|403|guasta", "rinvio": "ok|403",
   "sha": "giusto|sbagliato|manca|altro-nome", "digest": "giusto|sbagliato|manca", "asset": "ok|manca",
   "zip_vecchio": "/percorso/0.13.1.zip"}
Uso: finto_github.py <porta> <scenario.json> <registro.txt>
"""
import hashlib, json, os, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT, SCEN, LOG = int(sys.argv[1]), sys.argv[2], sys.argv[3]
REPO = "number959/Lanterna"


def nome(v):
    return "STARNET-Polaris-%s-windows-amd64.zip" % v


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body=b"", ctype="application/octet-stream", extra=None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        s = json.load(open(SCEN))
        with open(LOG, "a") as f:
            f.write("%s %s UA=%s\n" % (self.command, self.path, self.headers.get("User-Agent")))
        base = "http://127.0.0.1:%d" % PORT
        v = s["versione"]
        zips = {v: s["zip"]}
        if s.get("zip_vecchio"):
            zips["0.13.1"] = s["zip_vecchio"]
        p = self.path
        if p == "/api/repos/%s/releases/latest" % REPO:
            if s.get("api") == "403":
                return self.send(403, b'{"message":"API rate limit exceeded"}', "application/json")
            if s.get("api") == "guasta":
                return self.send(200, b"<html>non json</html>", "text/html")
            data = open(s["zip"], "rb").read()
            dig = hashlib.sha256(data).hexdigest()
            if s.get("digest") == "sbagliato":
                dig = "0" * 64
            asset = {"name": nome(v), "size": len(data), "browser_download_url": "https://example.invalid/non-usare"}
            if s.get("digest") != "manca":
                asset["digest"] = "sha256:" + dig
            assets = [asset] if s.get("asset") != "manca" else []
            if s.get("sha") != "manca":
                assets.append({"name": nome(v) + ".sha256", "size": 107})
            body = {"tag_name": "v" + v, "name": "STARNET Polaris " + v, "draft": False, "prerelease": False,
                    "body": "note " * 2000, "assets": assets}
            if s.get("realistico"):
                # forma della risposta vera dell'API (campi annidati, null, numeri grandi, unicode ed emoji)
                utente = {"login": "number959", "id": 123456789, "node_id": "MDQ6VXNlcjE=", "type": "User",
                          "site_admin": False, "avatar_url": "https://avatars.githubusercontent.com/u/1?v=4"}
                for a in assets:
                    a.update({"url": "https://api.github.com/repos/%s/releases/assets/1" % REPO, "id": 9876543210,
                              "node_id": "RA_kwDO", "label": None, "uploader": utente, "content_type": "application/zip",
                              "state": "uploaded", "download_count": 42, "created_at": "2026-11-12T11:32:00Z",
                              "updated_at": "2026-11-12T11:33:00Z"})
                body.update({"url": "https://api.github.com/repos/%s/releases/1" % REPO, "id": 271828182845,
                             "author": utente, "node_id": "RE_kwDO", "target_commitish": "16ee53e",
                             "created_at": "2026-11-12T11:30:00Z", "published_at": "2026-11-12T11:35:00Z",
                             "tarball_url": None, "zipball_url": "https://api.github.com/repos/%s/zipball/v%s" % (REPO, v),
                             "body": "## Novità\r\n- Più veloce è già così 🚀 è \"citato\" \\ barra\n fine",
                             "reactions": {"url": "x", "total_count": 3, "+1": 2, "heart": 1, "rocket": 0},
                             "mentions_count": 0, "immutable": False, "score": 1.5e-3})
            return self.send(200, json.dumps(body).encode(), "application/json; charset=utf-8")
        if p == "/%s/releases/latest" % REPO:
            if s.get("rinvio") == "403":
                return self.send(403, b"vietato", "text/plain")
            return self.send(302, b"", "text/html", {"Location": "%s/%s/releases/tag/v%s" % (base, REPO, v)})
        pre = "/%s/releases/download/v" % REPO
        if p.startswith(pre):
            ver, fname = p[len(pre):].split("/", 1)
            if ver not in zips or (s.get("asset") == "manca" and ver == v):
                return self.send(404, b"Not Found", "text/plain")
            data = open(zips[ver], "rb").read()
            if fname == nome(ver):
                return self.send(200, data, "application/zip")
            if fname == nome(ver) + ".sha256":
                if s.get("sha") == "manca" and ver == v:
                    return self.send(404, b"Not Found", "text/plain")
                h = hashlib.sha256(data).hexdigest()
                if s.get("sha") == "sbagliato" and ver == v:
                    h = "f" * 64
                n = nome(ver) if not (s.get("sha") == "altro-nome" and ver == v) else "altro.zip"
                return self.send(200, ("%s  %s\n" % (h, n)).encode(), "text/plain")
        return self.send(404, b"Not Found", "text/plain")


ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
