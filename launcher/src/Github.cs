// STARNET Launcher - programmi pubblicati come release su GitHub (STARNET Polaris).
//
// L'ultima versione si legge dall'API di GitHub (/releases/latest). Se l'API non risponde (per esempio perche' da
// quella rete si e' superato il limite di richieste) si segue il rinvio di github.com/<repo>/releases/latest; se
// GitHub non e' raggiungibile il chiamante usa la versione salvata nel catalogo. Gli indirizzi di download non si
// prendono mai dalle risposte: si compongono qui dal nome del repository, dal tag controllato e dal nome atteso del
// pacchetto. Il pacchetto si installa solo se corrisponde all'impronta SHA-256 pubblicata con la release (file
// .sha256), confrontata anche con quella calcolata da GitHub o salvata nel catalogo quando sono disponibili.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace Starnet
{
    static class Github
    {
        static readonly Regex RepoRx = new Regex(@"^[A-Za-z0-9][A-Za-z0-9_.\-]*/[A-Za-z0-9][A-Za-z0-9_.\-]*$");
        static readonly Regex TagRx = new Regex(@"^v?([0-9]{1,6}(?:\.[0-9]{1,6}){1,3})$");
        static readonly Regex HexRx = new Regex(@"^[0-9a-fA-F]{64}$");
        static readonly Regex SafeName = new Regex(@"^[A-Za-z0-9_.+\-]+$");
        const string UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) STARNET-Launcher/1.0";

        public static bool Is(Dictionary<string, object> c)
        {
            return c != null && "github".Equals(Json.S(c, "fonte"), StringComparison.Ordinal);
        }

        static bool Test { get { return !string.IsNullOrEmpty(App.Opt.GithubTest); } }
        static string ApiBase { get { return Test ? App.Opt.GithubTest.TrimEnd('/') + "/api" : "https://api.github.com"; } }
        static string WebBase { get { return Test ? App.Opt.GithubTest.TrimEnd('/') : "https://github.com"; } }

        // ------------------------------------------------------------------ dati del catalogo
        public static string Repo(Dictionary<string, object> c)
        {
            string r = Json.S(c, "repo") ?? "";
            if (!RepoRx.IsMatch(r) || r.Contains("..")) throw new Exception("repository non valido nel catalogo");
            return r;
        }

        public static string Asset(Dictionary<string, object> c, string version)
        {
            string p = Json.S(c, "asset") ?? "";
            string n = p.Replace("{versione}", version);
            if (p.IndexOf("{versione}", StringComparison.Ordinal) < 0 || !SafeName.IsMatch(n) ||
                !n.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
                throw new Exception("nome del pacchetto non valido nel catalogo");
            return n;
        }

        public static string Exe(Dictionary<string, object> c)
        {
            string e = Json.S(c, "eseguibile") ?? "";
            if (!SafeName.IsMatch(e) || e.StartsWith(".", StringComparison.Ordinal) || !e.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                throw new UserError("Eseguibile non valido nel catalogo.");
            return e;
        }

        /// <summary>Cartelle dell'utente da conservare negli aggiornamenti (per Polaris: il kit per i PC senza Internet).</summary>
        public static List<string> Keep(Dictionary<string, object> c)
        {
            var res = new List<string>();
            foreach (var o in Json.Arr(c != null && c.ContainsKey("conserva") ? c["conserva"] : null))
            {
                string n = Convert.ToString(o, System.Globalization.CultureInfo.InvariantCulture) ?? "";
                if (SafeName.IsMatch(n) && n.Trim('.').Length > 0 && !n.Equals("App", StringComparison.OrdinalIgnoreCase)) res.Add(n);
            }
            return res;
        }

        public static string Version(string tag)
        {
            var m = TagRx.Match(tag ?? "");
            if (!m.Success) throw new FormatException("versione non riconosciuta su GitHub: " + (tag ?? "nessuna"));
            return m.Groups[1].Value;
        }

        static Target New(Dictionary<string, object> c, string repo, string tag, string version)
        {
            string name = Asset(c, version);
            string url = WebBase + "/" + repo + "/releases/download/" + tag + "/" + name;
            return new Target { File = name, Version = version, Size = "", Installed = Json.S(c, "spazio") ?? "", Url = url, ShaUrl = url + ".sha256" };
        }

        // ------------------------------------------------------------------ ultima versione pubblicata
        public static Target Latest(Dictionary<string, object> c)
        {
            string repo = Repo(c);
            try { return FromApi(c, repo); }
            catch (UserError) { throw; }   // GitHub risponde, ma la release non contiene il pacchetto
            catch (Exception e) { Log.W("GitHub, API di {0}: {1}", repo, e.Message); }
            return FromRedirect(c, repo);
        }

        static Target FromApi(Dictionary<string, object> c, string repo)
        {
            var d = Json.Obj(Json.Parse(Get(ApiBase + "/repos/" + repo + "/releases/latest", "application/vnd.github+json", 4 << 20)));
            if (d == null) throw new FormatException("risposta di GitHub non riconosciuta");
            string tag = Json.S(d, "tag_name");
            var t = New(c, repo, tag, Version(tag));
            Dictionary<string, object> zip = null, sum = null;
            foreach (var o in Json.Arr(d.ContainsKey("assets") ? d["assets"] : null))
            {
                var a = Json.Obj(o);
                string n = Json.S(a, "name");
                if (n == t.File) zip = a;
                else if (n == t.File + ".sha256") sum = a;
            }
            if (zip == null) throw new UserError("La versione " + t.Version + " su GitHub non contiene " + t.File + ".");
            long size = Json.I(zip, "size", 0);
            if (size > 0) t.Size = Installer.Size(size);
            string dg = Json.S(zip, "digest") ?? "";
            if (dg.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase) && HexRx.IsMatch(dg.Substring(7)))
                t.Sha256 = dg.Substring(7).ToLowerInvariant();
            if (sum == null) t.ShaUrl = null;
            return t;
        }

        static Target FromRedirect(Dictionary<string, object> c, string repo)
        {
            string prefix = WebBase + "/" + repo + "/releases/tag/";
            string loc = Location(WebBase + "/" + repo + "/releases/latest");
            if (loc == null || !loc.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                throw new Exception("ultima versione non trovata su GitHub");
            string tag = Uri.UnescapeDataString(loc.Substring(prefix.Length).TrimEnd('/'));
            var t = New(c, repo, tag, Version(tag));
            t.Sha256 = ReadSum(t);   // conferma anche che la release contiene il pacchetto
            return t;
        }

        /// <summary>Versione salvata nel catalogo, da usare quando GitHub non risponde.</summary>
        public static Target Pinned(Dictionary<string, object> c, Dictionary<string, object> r)
        {
            string repo = Repo(c), ver = Json.S(r, "versione") ?? "", sha = Json.S(r, "sha256") ?? "";
            string tag = Json.S(r, "tag") ?? ("v" + ver);
            if (Version(tag) != Version(ver) || !HexRx.IsMatch(sha)) throw new FormatException("dati di riserva non validi");
            var t = New(c, repo, tag, Version(ver));
            if (!string.Equals(Json.S(r, "file"), t.File, StringComparison.Ordinal)) throw new FormatException("dati di riserva non validi");
            t.Sha256 = sha.ToLowerInvariant();
            t.Size = Json.S(r, "dim") ?? "";
            t.Fallback = true;
            return t;
        }

        // ------------------------------------------------------------------ impronta del pacchetto
        static string ReadSum(Target t)
        {
            string text = Get(t.ShaUrl, "text/plain, */*", 4096);
            var parts = text.Trim().Split(new[] { ' ', '\t', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0 || !HexRx.IsMatch(parts[0])) throw new FormatException("file .sha256 non riconosciuto");
            if (parts.Length > 1 && parts[1].TrimStart('*') != t.File) throw new FormatException("il file .sha256 riguarda un altro pacchetto");
            return parts[0].ToLowerInvariant();
        }

        /// <summary>Impronta che il pacchetto scaricato deve avere. Se le fonti disponibili non coincidono, si blocca tutto.</summary>
        public static string ExpectedSha(Target t)
        {
            string sum = null;
            Exception err = null;
            if (t.ShaUrl != null)
            {
                try { sum = ReadSum(t); }
                catch (FormatException e)
                {
                    // il file c'e' ma non e' quello atteso: meglio fermarsi che fidarsi della sola impronta di riserva
                    throw new UserError("Il file con l'impronta SHA-256 della versione " + t.Version + " non è valido (" + e.Message +
                                        "): installazione bloccata per sicurezza.");
                }
                catch (Exception e) { err = e; Log.W("Impronta {0}: {1}", t.ShaUrl, e.Message); }
            }
            if (sum != null && t.Sha256 != null && !Hash.SameText(sum, t.Sha256))
                throw new UserError("Le impronte SHA-256 pubblicate per " + t.File + " non coincidono: installazione bloccata per sicurezza.");
            string h = sum ?? t.Sha256;
            if (h == null)
                throw new UserError("Impronta SHA-256 del pacchetto non disponibile" + (err != null ? " (" + Installer.Short(err) + ")" : "") +
                                    ": installazione bloccata per sicurezza.");
            return h.ToLowerInvariant();
        }

        // ------------------------------------------------------------------ descrizione del programma per il launcher
        /// <summary>Scrive App\AppInfo\appinfo.ini (formato PortableApps.com) e le icone, cosi' il programma si vede e si
        /// avvia come gli altri, anche dal menu di PortableApps.com Platform.</summary>
        public static void WriteAppInfo(string dir, Dictionary<string, object> c, string appId, string version)
        {
            string ai = Path.Combine(Path.Combine(dir, "App"), "AppInfo");
            Directory.CreateDirectory(ai);
            Func<string, string> v = s => Regex.Replace(s ?? "", @"[\r\n\[\]]+", " ").Trim();
            string pv = version;
            while (pv.Split('.').Length < 4) pv += ".0";
            var sb = new StringBuilder();
            sb.Append("; Scritto da STARNET Launcher all'installazione: viene riscritto a ogni aggiornamento.\r\n");
            sb.Append("[Format]\r\nType=PortableApps.comFormat\r\nVersion=3.8\r\n\r\n");
            sb.Append("[Details]\r\n");
            sb.Append("Name=").Append(v(Json.S(c, "nome") ?? appId)).Append("\r\n");
            sb.Append("AppID=").Append(appId).Append("\r\n");
            sb.Append("Publisher=").Append(v(Json.S(c, "editore") ?? "")).Append("\r\n");
            sb.Append("Homepage=https://github.com/").Append(Repo(c)).Append("\r\n");
            sb.Append("Category=Utilities\r\n");
            sb.Append("Description=").Append(v(Json.S(c, "slogan") ?? Json.S(c, "breve") ?? "")).Append("\r\n");
            sb.Append("Language=Italian\r\n\r\n");
            sb.Append("[Version]\r\nPackageVersion=").Append(pv).Append("\r\nDisplayVersion=").Append(version).Append("\r\n\r\n");
            sb.Append("[Control]\r\nIcons=1\r\nStart=").Append(Exe(c)).Append("\r\n");
            File.WriteAllText(Path.Combine(ai, "appinfo.ini"), sb.ToString(), new UTF8Encoding(false));
            string icons = Path.Combine(Path.Combine(App.StarDir, "icone"), appId);
            if (Directory.Exists(icons))
                foreach (var f in Directory.GetFiles(icons).Where(x => Path.GetFileName(x).StartsWith("appicon", StringComparison.OrdinalIgnoreCase)))
                    File.Copy(f, Path.Combine(ai, Path.GetFileName(f)), true);
        }

        // ------------------------------------------------------------------ rete
        static HttpWebRequest Request(string url, string accept)
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.UserAgent = UA;
            req.Accept = accept;
            req.Timeout = 30000;
            req.ReadWriteTimeout = 30000;
            req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            if (url.StartsWith(ApiBase + "/", StringComparison.Ordinal)) req.Headers["X-GitHub-Api-Version"] = "2022-11-28";
            return req;
        }

        static void CheckScheme(Uri u)
        {
            if (!Test && !"https".Equals(u.Scheme, StringComparison.OrdinalIgnoreCase))
                throw new WebException("GitHub ha rinviato a un indirizzo non sicuro (" + u.Host + ")");
        }

        static string Get(string url, string accept, int max)
        {
            var req = Request(url, accept);
            req.AllowAutoRedirect = true;
            req.MaximumAutomaticRedirections = 5;
            using (var resp = (HttpWebResponse)req.GetResponse())
            {
                CheckScheme(resp.ResponseUri);
                using (var rs = resp.GetResponseStream())
                using (var ms = new MemoryStream())
                {
                    var buf = new byte[1 << 15];
                    int n;
                    while ((n = rs.Read(buf, 0, buf.Length)) > 0)
                    {
                        ms.Write(buf, 0, n);
                        if (ms.Length > max) throw new FormatException("risposta di GitHub troppo grande");
                    }
                    return Encoding.UTF8.GetString(ms.ToArray());
                }
            }
        }

        static string Location(string url)
        {
            var req = Request(url, "text/html");
            req.AllowAutoRedirect = false;
            using (var resp = (HttpWebResponse)req.GetResponse())
            {
                int code = (int)resp.StatusCode;
                string loc = resp.Headers["Location"];
                if (code < 300 || code > 399 || string.IsNullOrEmpty(loc)) throw new WebException("GitHub non ha indicato l'ultima versione (risposta " + code + ")");
                var u = new Uri(new Uri(url), loc);
                CheckScheme(u);
                return u.GetLeftPart(UriPartial.Path);
            }
        }
    }
}
