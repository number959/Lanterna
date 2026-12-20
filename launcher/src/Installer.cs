// STARNET Launcher - installazione e aggiornamento dei programmi da PortableApps.com.
//
// I pacchetti .paf.exe di PortableApps.com accettano l'installazione silenziosa solo quando li avvia la loro
// "Platform" (vedi PortableApps.comInstaller.nsi: /SILENT viene letto solo se PortableAppsPlatform.exe e' in
// esecuzione). Per questo il launcher fa da se' gli stessi passaggi dell'installatore ufficiale:
//   1. scarica il .paf.exe e ne controlla lo SHA-256 pubblicato sulla pagina del programma;
//   2. lo estrae con 7-Zip (il pacchetto e' un archivio NSIS) togliendo i file interni dell'installatore;
//   3. esegue le istruzioni di App\AppInfo\installer.ini: componenti da scaricare (con verifica dell'impronta),
//      cartelle e file da conservare o da togliere negli aggiornamenti, cartelle App/Other da sostituire;
//   4. sostituisce la vecchia versione conservando sempre la cartella Data (impostazioni dell'utente),
//      con ripristino automatico se qualcosa va storto.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace Starnet
{
    class UserError : Exception
    {
        public UserError(string m) : base(m) { }
    }

    class Target
    {
        public string PageAppId, File, Sha256, Version, Size, Installed;
        public string Url, ShaUrl;   // programmi da GitHub: pacchetto e file con l'impronta
        public bool Fallback;
        public DateTime When = DateTime.UtcNow;
    }

    class Item
    {
        public string Id, Nome, Stato = "attesa", Msg = "", Inst = "", Disp = "";
        public int Perc = -1;
        public Target T;

        public Dictionary<string, object> ToDict()
        {
            var t = T;
            return new Dictionary<string, object>
            {
                { "id", Id }, { "nome", Nome }, { "stato", Stato }, { "msg", Msg }, { "inst", Inst },
                { "disp", t != null ? t.Version : Disp }, { "dim", t != null ? t.Size : "" },
                { "spazio", t != null ? t.Installed : "" }, { "perc", Perc }, { "riserva", t != null && t.Fallback }
            };
        }
    }

    class Job
    {
        public string Tipo, Esito = "";
        public volatile bool Running = true, Cancel;
        public DateTime Start = DateTime.Now, End;
        public readonly List<Item> Items = new List<Item>();

        public Dictionary<string, object> ToDict()
        {
            lock (this)
            {
                var counts = new Dictionary<string, object>();
                foreach (var g in Items.GroupBy(x => x.Stato)) counts[g.Key] = g.Count();
                return new Dictionary<string, object>
                {
                    { "tipo", Tipo }, { "attivo", Running }, { "annullato", Cancel }, { "esito", Esito },
                    { "inizio", Start }, { "fine", Running ? null : (object)End }, { "conteggi", counts },
                    { "voci", Items.Select(x => (object)x.ToDict()).ToList() }
                };
            }
        }
    }

    static class Installer
    {
        static readonly object L = new object();
        static readonly object ManL = new object();
        static Job job;
        static long lastNotify;
        const string UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) STARNET-Launcher/1.0";
        static readonly Regex SafeName = new Regex(@"^[A-Za-z0-9_.+\-]+$");

        public static bool Busy { get { var j = job; return j != null && j.Running; } }

        public static Dictionary<string, object> Snapshot()
        {
            var j = job;
            return j == null ? null : j.ToDict();
        }

        static Dictionary<string, object> Ok() { return new Dictionary<string, object> { { "ok", true } }; }

        static Dictionary<string, object> No(string m) { return new Dictionary<string, object> { { "ok", false }, { "errore", m } }; }

        static void Notify(Job j, bool force)
        {
            long now = Environment.TickCount;
            if (!force && Math.Abs(now - Interlocked.Read(ref lastNotify)) < 250) return;
            Interlocked.Exchange(ref lastNotify, now);
            Hub.Broadcast("lavoro", j.ToDict());
        }

        static string NameOf(string id)
        {
            Dictionary<string, object> c;
            return Catalog.ById.TryGetValue(id, out c) ? (Json.S(c, "nome") ?? id) : id;
        }

        // ------------------------------------------------------------------ registro dei programmi installati
        static string ManifestPath { get { return Path.Combine(App.DataDir, "installati.json"); } }

        public static Dictionary<string, Dictionary<string, object>> Manifest()
        {
            var res = new Dictionary<string, Dictionary<string, object>>(StringComparer.OrdinalIgnoreCase);
            lock (ManL)
            {
                try
                {
                    if (!File.Exists(ManifestPath)) return res;
                    var d = Json.Obj(Json.Parse(Text.ReadAuto(File.ReadAllBytes(ManifestPath))));
                    if (d != null)
                        foreach (var kv in d)
                        {
                            var v = Json.Obj(kv.Value);
                            if (v != null) res[kv.Key] = v;
                        }
                }
                catch (Exception e) { Log.W("installati.json non leggibile: " + e.Message); }
            }
            return res;
        }

        static void Remember(string id, Target t, string version)
        {
            lock (ManL)
            {
                var m = Manifest();
                m[id] = new Dictionary<string, object>
                {
                    { "file", t.File }, { "versione", version }, { "sha256", t.Sha256 },
                    { "data", DateTime.Now.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture) }
                };
                var ordered = new SortedDictionary<string, object>(StringComparer.OrdinalIgnoreCase);
                foreach (var kv in m) ordered[kv.Key] = kv.Value;
                string tmp = ManifestPath + ".tmp";
                File.WriteAllText(tmp, Json.Ser(ordered), new UTF8Encoding(false));
                if (File.Exists(ManifestPath)) File.Delete(ManifestPath);
                File.Move(tmp, ManifestPath);
            }
        }

        // ------------------------------------------------------------------ comandi
        public static object StartCheck()
        {
            lock (L)
            {
                if (Busy) return No("C'è già un'operazione in corso.");
                if (Catalog.ById.Count == 0) return No(Catalog.Error ?? "Il catalogo è vuoto.");
                var j = new Job { Tipo = "controllo" };
                foreach (var id in Catalog.ById.Keys) j.Items.Add(new Item { Id = id, Nome = NameOf(id) });
                job = j;
                new Thread(() => RunCheck(j)) { IsBackground = true, Name = "controllo" }.Start();
                Notify(j, true);
                return Ok();
            }
        }

        public static object StartInstall(List<string> ids)
        {
            lock (L)
            {
                if (Busy) return No("C'è già un'operazione in corso.");
                var sel = ids.Where(x => x != null && Catalog.ById.ContainsKey(x)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
                if (sel.Count == 0) return No("Nessun programma da installare.");
                var prev = job;
                var j = new Job { Tipo = "installazione" };
                // nell'ordine del catalogo
                foreach (var id in Catalog.ById.Keys.Where(k => sel.Contains(k, StringComparer.OrdinalIgnoreCase)))
                {
                    var it = new Item { Id = id, Nome = NameOf(id) };
                    if (prev != null && prev.Tipo == "controllo")
                    {
                        var p = prev.Items.FirstOrDefault(x => x.Id.Equals(id, StringComparison.OrdinalIgnoreCase));
                        if (p != null && p.T != null && !p.T.Fallback && (DateTime.UtcNow - p.T.When).TotalMinutes < 30) it.T = p.T;
                        if (p != null) it.Inst = p.Inst;
                    }
                    j.Items.Add(it);
                }
                job = j;
                new Thread(() => RunInstall(j)) { IsBackground = true, Name = "installazione" }.Start();
                Notify(j, true);
                return Ok();
            }
        }

        public static object Cancel()
        {
            var j = job;
            if (j == null || !j.Running) return No("Nessuna operazione in corso.");
            j.Cancel = true;
            Notify(j, true);
            return Ok();
        }

        // ------------------------------------------------------------------ controllo versioni
        static void RunCheck(Job j)
        {
            try
            {
                var installed = Scan.Apps().ToDictionary(a => a.Id, StringComparer.OrdinalIgnoreCase);
                var man = Manifest();
                int next = -1;
                var threads = new List<Thread>();
                for (int t = 0; t < 4; t++)
                {
                    var th = new Thread(() =>
                    {
                        while (true)
                        {
                            int k = Interlocked.Increment(ref next);
                            if (k >= j.Items.Count) break;
                            var it = j.Items[k];
                            if (j.Cancel) { it.Stato = "annullato"; continue; }
                            CheckItem(it, installed, man);
                            Notify(j, false);
                        }
                    }) { IsBackground = true };
                    th.Start();
                    threads.Add(th);
                }
                foreach (var th in threads) th.Join();
                int miss = j.Items.Count(x => x.Stato == "mancante"), upd = j.Items.Count(x => x.Stato == "aggiornabile" || x.Stato == "guasto");
                int err = j.Items.Count(x => x.Stato == "errore" || x.Stato == "sconosciuto");
                int fine = j.Items.Count(x => x.Stato == "aggiornato");
                string nv = err + (err == 1 ? " non verificato" : " non verificati") + " (sito non raggiungibile)";
                if (miss + upd > 0)
                    j.Esito = string.Format("{0} da installare, {1} da aggiornare", miss, upd) + (err > 0 ? ", " + nv : "") + ".";
                else if (err == 0) j.Esito = "Tutti i programmi sono aggiornati.";
                else j.Esito = (fine == 1 ? "1 aggiornato, " : fine > 1 ? fine + " aggiornati, " : "") + nv + ".";
                if (char.IsLower(j.Esito[0])) j.Esito = char.ToUpperInvariant(j.Esito[0]) + j.Esito.Substring(1);
            }
            catch (Exception e)
            {
                j.Esito = "Controllo non riuscito: " + e.Message;
                Log.W("Controllo: " + e);
            }
            finally
            {
                j.End = DateTime.Now;
                j.Running = false;
                Notify(j, true);
            }
        }

        static void CheckItem(Item it, Dictionary<string, PApp> installed, Dictionary<string, Dictionary<string, object>> man)
        {
            it.Stato = "controllo";
            PApp a;
            installed.TryGetValue(it.Id, out a);
            it.Inst = a != null ? a.Version : "";
            string err = null;
            Target t = null;
            bool gh = Github.Is(Catalog.ById[it.Id]), reached = false;
            try { t = ReadSource(Catalog.ById[it.Id]); }
            catch (Exception e) { err = Short(e); reached = e is UserError; }
            // UserError: GitHub risponde, ma l'ultima versione pubblicata non contiene il pacchetto
            string perche = !gh ? "Sito non raggiungibile" : reached ? "Ultima versione su GitHub non utilizzabile" : "GitHub non raggiungibile";
            if (t == null) t = FallbackTarget(it.Id);
            if (t == null)
            {
                it.Stato = "errore";
                it.Msg = (gh ? perche + ": " : "Pagina del programma non raggiungibile: ") + err;
                return;
            }
            it.T = t;
            Dictionary<string, object> m;
            bool same = (man.TryGetValue(it.Id, out m) && string.Equals(Json.S(m, "file"), t.File, StringComparison.OrdinalIgnoreCase)) ||
                        (a != null && Text.NormVer(a.Version) == Text.NormVer(t.Version));
            if (a == null) it.Stato = "mancante";
            else if (!a.Ready) it.Stato = "guasto";
            // senza il sito non si sa se c'e' una versione piu' recente, e quella salvata nel catalogo puo' essere
            // piu' vecchia di quella sulla penna: niente "aggiornato" ne' finti aggiornamenti
            else if (t.Fallback) it.Stato = "sconosciuto";
            else it.Stato = same ? "aggiornato" : "aggiornabile";
            if (it.Stato == "sconosciuto")
                it.Msg = perche + ": non posso verificare se c'è una versione più recente (" + err + ")";
            else
                it.Msg = t.Fallback ? perche + ": uso i dati salvati nel catalogo (" + err + ")" : "";
        }

        static Target FallbackTarget(string id)
        {
            var c = Catalog.ById[id];
            var r = Json.Obj(c.ContainsKey("riserva") ? c["riserva"] : null);
            if (r == null) return null;
            if (Github.Is(c))
            {
                try { return Github.Pinned(c, r); }
                catch (Exception e) { Log.W("{0}: {1}", id, e.Message); return null; }
            }
            string f = Json.S(r, "file"), sha = Json.S(r, "sha256"), a = Json.S(r, "appid_pagina") ?? id;
            if (f == null || sha == null || !SafeName.IsMatch(f) || !SafeName.IsMatch(a) || !Regex.IsMatch(sha, "^[0-9a-fA-F]{64}$")) return null;
            return new Target { PageAppId = a, File = f, Sha256 = sha.ToLowerInvariant(), Version = Json.S(r, "versione") ?? "", Size = "", Installed = "", Fallback = true };
        }

        /// <summary>Versione pubblicata: dalla pagina di PortableApps.com o dalle release su GitHub.</summary>
        public static Target ReadSource(Dictionary<string, object> c)
        {
            return Github.Is(c) ? Github.Latest(c) : ReadPage(c);
        }

        /// <summary>Cartelle con i dati dell'utente, che negli aggiornamenti restano come sono.</summary>
        static List<string> UserDirs(string id)
        {
            Dictionary<string, object> c;
            if (Catalog.ById.TryGetValue(id, out c) && Github.Is(c)) return Github.Keep(c);
            return new List<string> { "Data" };
        }

        static string HttpGet(string url)
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.UserAgent = UA;
            req.Timeout = 30000;
            req.ReadWriteTimeout = 30000;
            req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            using (var resp = (HttpWebResponse)req.GetResponse())
            using (var rs = resp.GetResponseStream())
            using (var ms = new MemoryStream())
            {
                rs.CopyTo(ms);
                return Encoding.UTF8.GetString(ms.ToArray());
            }
        }

        public static Target ReadPage(Dictionary<string, object> c)
        {
            string url = Json.S(c, "url") ?? "";
            if (!url.StartsWith("https://portableapps.com/apps/", StringComparison.Ordinal)) throw new Exception("indirizzo del programma non valido");
            return ParsePage(HttpGet(url), Json.S(c, "lingua"));
        }

        public static Target ParsePage(string html, string lang)
        {
            int i = html.IndexOf("Download from PortableApps.com", StringComparison.Ordinal);
            if (i < 0) throw new Exception("pagina non riconosciuta");
            var links = Regex.Matches(html.Substring(0, i), "href=\"([^\"]*downloading/\\?[^\"]*)\"");
            if (links.Count == 0) throw new Exception("collegamento di download non trovato");
            var q = Query(WebUtility.HtmlDecode(links[links.Count - 1].Groups[1].Value));
            string a, f;
            if (!q.TryGetValue("a", out a) || !q.TryGetValue("f", out f)) throw new Exception("collegamento di download non riconosciuto");
            var mh = Regex.Match(html, "SHA256 Hash</strong>\\s*:\\s*([0-9a-fA-F]{64})");
            if (!mh.Success) throw new Exception("impronta SHA-256 non trovata sulla pagina");
            string sha = mh.Groups[1].Value.ToLowerInvariant();
            var mv = Regex.Match(html, "Version\\s+([^<]+?)\\s+for Windows");
            var ms = Regex.Match(html, "([0-9][0-9.,]*\\s*[KMG]B) download");
            var mi = Regex.Match(html, "([0-9][0-9.,]*\\s*[KMG]B) installed");
            if (!string.IsNullOrEmpty(lang))
            {
                foreach (Match row in Regex.Matches(html, "<tr>(.*?)</tr>", RegexOptions.Singleline))
                {
                    var mf = Regex.Match(row.Groups[1].Value, "f=([^\"&]+_" + Regex.Escape(lang) + "\\.paf\\.exe)");
                    var mx = Regex.Match(row.Groups[1].Value, "class=\"hash\">\\s*([0-9a-fA-F]{64})");
                    if (mf.Success && mx.Success)
                    {
                        f = WebUtility.HtmlDecode(mf.Groups[1].Value);
                        sha = mx.Groups[1].Value.ToLowerInvariant();
                        break;
                    }
                }
            }
            if (!SafeName.IsMatch(a) || !SafeName.IsMatch(f) || !f.EndsWith(".paf.exe", StringComparison.OrdinalIgnoreCase))
                throw new Exception("nome del pacchetto non valido");
            return new Target
            {
                PageAppId = a, File = f, Sha256 = sha, Version = mv.Success ? WebUtility.HtmlDecode(mv.Groups[1].Value).Trim() : "",
                Size = ms.Success ? ms.Groups[1].Value : "", Installed = mi.Success ? mi.Groups[1].Value : ""
            };
        }

        static Dictionary<string, string> Query(string href)
        {
            var d = new Dictionary<string, string>(StringComparer.Ordinal);
            int k = href.IndexOf('?');
            if (k < 0) return d;
            foreach (var part in href.Substring(k + 1).Split('&'))
            {
                int e = part.IndexOf('=');
                if (e <= 0) continue;
                try { d[part.Substring(0, e)] = Uri.UnescapeDataString(part.Substring(e + 1).Replace('+', ' ')); } catch { }
            }
            return d;
        }

        // ------------------------------------------------------------------ installazione
        static void RunInstall(Job j)
        {
            try
            {
                foreach (var it in j.Items)
                {
                    if (j.Cancel || App.Quitting) { it.Stato = "annullato"; continue; }
                    try { InstallItem(j, it); }
                    catch (OperationCanceledException) { it.Stato = "annullato"; it.Msg = "Annullato"; it.Perc = -1; }
                    catch (UserError e) { it.Stato = "errore"; it.Msg = e.Message; it.Perc = -1; Log.W("{0}: {1}", it.Id, e.Message); }
                    catch (Exception e) { it.Stato = "errore"; it.Msg = Short(e); it.Perc = -1; Log.W("{0}: {1}", it.Id, e); }
                    Notify(j, true);
                }
                int ok = j.Items.Count(x => x.Stato == "fatto"), err = j.Items.Count(x => x.Stato == "errore");
                j.Esito = err == 0 ? (ok == 1 ? "Programma installato." : ok + " programmi installati.")
                                   : string.Format("{0} installati, {1} con errori.", ok, err);
                if (j.Cancel) j.Esito = "Operazione annullata. " + j.Esito;
            }
            finally
            {
                j.End = DateTime.Now;
                j.Running = false;
                Fs.TryDelete(Path.Combine(App.TempDir, "scaricati"));
                Fs.TryDelete(Path.Combine(App.TempDir, "componenti"));
                try { if (Directory.Exists(TmpRoot) && Directory.GetFileSystemEntries(TmpRoot).Length == 0) Directory.Delete(TmpRoot); } catch { }
                try { Scan.Apps(); } catch { }
                Notify(j, true);
                Hub.Broadcast("stato", new Dictionary<string, object>());
            }
        }

        static void InstallItem(Job j, Item it)
        {
            var c = Catalog.ById[it.Id];
            bool gh = Github.Is(c);
            it.Stato = "preparo";
            it.Msg = gh ? "Cerco l'ultima versione su GitHub" : "Leggo la pagina del programma";
            Notify(j, true);
            if (it.T == null)
            {
                try { it.T = ReadSource(c); }
                catch (Exception e)
                {
                    it.T = FallbackTarget(it.Id);
                    if (it.T == null) throw new UserError((gh ? "GitHub non raggiungibile: " : "Pagina del programma non raggiungibile: ") + Short(e));
                    Log.W("{0}: uso la versione salvata nel catalogo ({1})", it.Id, Short(e));
                }
            }
            var t = it.T;
            if (t.Fallback)
            {
                // mai sostituire un programma funzionante con la versione del catalogo, che puo' essere piu' vecchia
                var cur = Scan.ReadApp(Path.Combine(App.PaDir, it.Id));
                if (cur != null && cur.Ready && Text.NormVer(cur.Version) != Text.NormVer(t.Version))
                    throw new UserError((gh ? "GitHub non raggiungibile" : "Sito non raggiungibile") + ": la versione sulla penna (" + cur.Version +
                                        ") resta com'è. Riprova quando c'è la connessione.");
            }
            long need = ParseSize(t.Installed);
            if (need > 0)
            {
                try
                {
                    long free = new DriveInfo(Path.GetPathRoot(App.Root)).AvailableFreeSpace;
                    if (free < need + need / 5 + 50L * 1024 * 1024)
                        throw new UserError(string.Format("Spazio insufficiente sulla penna: servono circa {0}, liberi {1}.", t.Installed, Size(free)));
                }
                catch (UserError) { throw; }
                catch { }
            }
            string dl = Path.Combine(App.TempDir, "scaricati");
            Directory.CreateDirectory(dl);
            string paf = Path.Combine(dl, t.File);
            string sha = t.Sha256, url;
            if (gh)
            {
                it.Msg = "Leggo l'impronta SHA-256 pubblicata con la versione " + t.Version;
                Notify(j, true);
                sha = Github.ExpectedSha(t);
                url = t.Url;
            }
            else url = "https://portableapps.com/redir2/?a=" + Uri.EscapeDataString(t.PageAppId) + "&s=s&d=pa&f=" + Uri.EscapeDataString(t.File);
            it.Stato = "scarico";
            it.Msg = "Scarico " + t.File + (t.Size != "" ? " (" + t.Size + ")" : "");
            it.Perc = 0;
            Notify(j, true);
            Download(url, paf, sha, null, it, j);
            t.Sha256 = sha;
            it.Stato = "installo";
            it.Msg = "Installo sulla penna";
            it.Perc = -1;
            Notify(j, true);
            string version;
            string appId = gh ? InstallZip(paf, it, j, out version) : InstallPaf(paf, it, j, out version);
            Remember(appId, t, version);
            Fs.TryDelete(paf);
            it.Inst = version;
            it.Stato = "fatto";
            it.Msg = "Installato";
            it.Perc = 100;
            Log.W("Installato {0} {1}", appId, version);
        }

        static long ParseSize(string s)
        {
            var m = Regex.Match(s ?? "", @"([0-9][0-9.,]*)\s*([KMG])B");
            if (!m.Success) return 0;
            double v;
            if (!double.TryParse(m.Groups[1].Value.Replace(",", ""), NumberStyles.Float, CultureInfo.InvariantCulture, out v)) return 0;
            long mul = m.Groups[2].Value == "G" ? 1L << 30 : m.Groups[2].Value == "M" ? 1L << 20 : 1L << 10;
            return (long)(v * mul);
        }

        public static string Size(long b)
        {
            if (b >= 1L << 30) return (b / (double)(1L << 30)).ToString("0.0", CultureInfo.GetCultureInfo("it-IT")) + " GB";
            return (b / (double)(1L << 20)).ToString("0", CultureInfo.GetCultureInfo("it-IT")) + " MB";
        }

        public static string Short(Exception e)
        {
            var we = e as WebException;
            if (we != null)
            {
                var r = we.Response as HttpWebResponse;
                if (r != null) return "il server ha risposto " + (int)r.StatusCode;
                if (we.Status == WebExceptionStatus.NameResolutionFailure || we.Status == WebExceptionStatus.ConnectFailure)
                    return "nessuna connessione a internet";
                if (we.Status == WebExceptionStatus.Timeout) return "tempo scaduto";
            }
            return e.Message;
        }

        // ------------------------------------------------------------------ download con verifica
        // server che non rispondono bene in https: dopo il primo tentativo si usa subito l'indirizzo originale
        static readonly HashSet<string> httpsKo = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        static IEnumerable<string> Candidates(string url, bool allowHttp)
        {
            if (url.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
            {
                bool ko;
                lock (httpsKo) ko = httpsKo.Contains(new Uri(url).Host);
                if (!ko || !allowHttp) yield return "https://" + url.Substring(7);
                if (allowHttp) yield return url;
            }
            else yield return url;
        }

        static void Download(string url, string dest, string sha256, string md5, Item it, Job j)
        {
            bool verified = !string.IsNullOrEmpty(sha256) || !string.IsNullOrEmpty(md5);
            Exception last = null;
            string host = "";   // server che ha mandato il file (dopo gli eventuali rinvii), per i messaggi
            foreach (var u in Candidates(url, verified))
            {
                for (int attempt = 0; attempt < 2; attempt++)
                {
                    if (j.Cancel || App.Quitting) throw new OperationCanceledException();
                    try
                    {
                        host = DownloadOnce(u, dest, it, j);
                        last = null;
                        break;
                    }
                    catch (OperationCanceledException) { throw; }
                    catch (Exception e)
                    {
                        last = e;
                        Log.W("Download {0} (tentativo {1}): {2}", u, attempt + 1, e.Message);
                        if (u.StartsWith("https://", StringComparison.OrdinalIgnoreCase) && url.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
                        {
                            lock (httpsKo) httpsKo.Add(new Uri(u).Host);
                            break;   // provo subito l'indirizzo originale
                        }
                        Thread.Sleep(800);
                    }
                }
                if (last == null) break;
            }
            if (last != null) throw new UserError("Download non riuscito: " + Short(last));
            string chi = "Il file " + Path.GetFileName(dest) + " scaricato da " + host;
            if (!string.IsNullOrEmpty(sha256))
            {
                string h = Hash.OfFile(dest, Hash.Sha256());
                if (!Hash.SameText(h, sha256.Trim()))
                {
                    Fs.TryDelete(dest);
                    throw new UserError(chi + " non corrisponde all'impronta SHA-256 prevista: installazione bloccata per sicurezza.");
                }
            }
            else if (!string.IsNullOrEmpty(md5))
            {
                var alg = Hash.Md5();
                if (alg != null)
                {
                    string h = Hash.OfFile(dest, alg);
                    if (!Hash.SameText(h, md5.Trim()))
                    {
                        Fs.TryDelete(dest);
                        throw new UserError(chi + " non corrisponde all'impronta MD5 prevista: installazione bloccata per sicurezza.");
                    }
                }
            }
        }

        static string DownloadOnce(string url, string dest, Item it, Job j)
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.UserAgent = UA;
            req.Timeout = 30000;
            req.ReadWriteTimeout = 60000;
            req.AllowAutoRedirect = true;
            req.MaximumAutomaticRedirections = 8;
            string part = dest + ".part";
            long total, got = 0;
            string host;
            using (var resp = (HttpWebResponse)req.GetResponse())
            {
                host = resp.ResponseUri.Host;
                total = resp.ContentLength;
                using (var rs = resp.GetResponseStream())
                using (var fs = new FileStream(part, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16))
                {
                    var buf = new byte[1 << 16];
                    int n;
                    var sw = Stopwatch.StartNew();
                    while ((n = rs.Read(buf, 0, buf.Length)) > 0)
                    {
                        if (j.Cancel || App.Quitting) throw new OperationCanceledException();
                        fs.Write(buf, 0, n);
                        got += n;
                        if (total > 0) it.Perc = (int)Math.Min(100, got * 100 / total);
                        if (sw.ElapsedMilliseconds > 250) { sw.Restart(); Notify(j, false); }
                    }
                }
            }
            if (total > 0 && got != total) throw new IOException("download incompleto");
            if (File.Exists(dest)) File.Delete(dest);
            File.Move(part, dest);
            return host;
        }

        // ------------------------------------------------------------------ estrazione e installazione
        static string TmpRoot { get { return Path.Combine(App.PaDir, ".starnet-tmp"); } }

        static string InstallPaf(string paf, Item it, Job j, out string version)
        {
            Directory.CreateDirectory(App.PaDir);
            Fs.EnsureMarker(App.PaDir, ".ventoyignore");
            Directory.CreateDirectory(TmpRoot);
            try { if (App.IsWindows) File.SetAttributes(TmpRoot, File.GetAttributes(TmpRoot) | FileAttributes.Hidden); } catch { }
            string stage = Path.Combine(TmpRoot, "nuovo-" + it.Id);
            Fs.TryDelete(stage);
            Directory.CreateDirectory(stage);
            try
            {
                SevenZip.Run(new[] { "x", "-y", "-aoa", "-bd", "-o" + stage, paf }, j);
                foreach (var e in Directory.GetFileSystemEntries(stage))
                {
                    string n = Path.GetFileName(e);
                    if (n.StartsWith("$", StringComparison.Ordinal) || n.StartsWith("[", StringComparison.Ordinal) ||
                        n.Equals("7zTemp", StringComparison.OrdinalIgnoreCase) || n.Equals("InnoExtractTemp", StringComparison.OrdinalIgnoreCase))
                        Fs.Delete(e);
                }
                string infoPath = Fs.Sub(stage, @"App\AppInfo\appinfo.ini");
                if (!File.Exists(infoPath)) throw new UserError("Pacchetto non valido: manca App\\AppInfo\\appinfo.ini.");
                var info = Ini.Load(infoPath);
                string appId = info.Get("Details", "AppID") ?? it.Id;
                if (!SafeName.IsMatch(appId) || appId.StartsWith(".", StringComparison.Ordinal)) throw new UserError("Nome del programma non valido nel pacchetto.");
                if (!appId.Equals(it.Id, StringComparison.OrdinalIgnoreCase)) Log.W("Attenzione: il pacchetto di {0} si chiama {1}", it.Id, appId);
                version = info.Get("Version", "DisplayVersion") ?? info.Get("Version", "PackageVersion") ?? "";
                string instPath = Fs.FindCI(Fs.Sub(stage, @"App\AppInfo"), "installer.ini");
                Ini inst = File.Exists(instPath) ? Ini.Load(instPath) : Ini.Parse("");
                ExtraDownloads(inst, stage, it, j);
                it.Stato = "installo";
                it.Msg = "Installo sulla penna";
                it.Perc = -1;
                Notify(j, true);
                string dest = Path.Combine(App.PaDir, appId);
                if (Directory.Exists(dest)) Replace(dest, stage, appId, inst, new List<string> { "Data" }, true);
                else
                {
                    Directory.CreateDirectory(Path.Combine(stage, "Data"));
                    Directory.Move(stage, dest);
                }
                var a = Scan.ReadApp(dest);
                if (a == null || !a.Ready) throw new UserError("Installazione incompleta: il programma non risulta avviabile.");
                return appId;
            }
            finally
            {
                if (Directory.Exists(stage)) Fs.TryDelete(stage);
            }
        }

        /// <summary>Programma distribuito come zip (release su GitHub): lo estrae, aggiunge la descrizione per il launcher
        /// e lo mette in PortableApps\&lt;id&gt;, conservando nell'aggiornamento le cartelle dell'utente.</summary>
        static string InstallZip(string zip, Item it, Job j, out string version)
        {
            var c = Catalog.ById[it.Id];
            string appId = it.Id;
            if (!SafeName.IsMatch(appId) || appId.StartsWith(".", StringComparison.Ordinal)) throw new UserError("Nome del programma non valido nel catalogo.");
            string exe = Github.Exe(c);
            Directory.CreateDirectory(App.PaDir);
            Fs.EnsureMarker(App.PaDir, ".ventoyignore");
            Directory.CreateDirectory(TmpRoot);
            try { if (App.IsWindows) File.SetAttributes(TmpRoot, File.GetAttributes(TmpRoot) | FileAttributes.Hidden); } catch { }
            string unz = Path.Combine(TmpRoot, "estratto-" + appId);
            string stage = Path.Combine(TmpRoot, "nuovo-" + appId);
            Fs.TryDelete(unz);
            Fs.TryDelete(stage);
            Directory.CreateDirectory(unz);
            try
            {
                SevenZip.Run(new[] { "x", "-y", "-aoa", "-bd", "-o" + unz, zip }, j);
                string root = ZipRoot(unz, exe);
                if (root == null) throw new UserError("Pacchetto non valido: manca " + exe + ".");
                Directory.Move(root, stage);
                version = it.T.Version;
                Github.WriteAppInfo(stage, c, appId, version);
                string dest = Path.Combine(App.PaDir, appId);
                if (Directory.Exists(dest)) Replace(dest, stage, appId, Ini.Parse(""), Github.Keep(c), false);
                else Directory.Move(stage, dest);
                var a = Scan.ReadApp(dest);
                if (a == null || !a.Ready) throw new UserError("Installazione incompleta: il programma non risulta avviabile.");
                return appId;
            }
            finally
            {
                if (Directory.Exists(unz)) Fs.TryDelete(unz);
                if (Directory.Exists(stage)) Fs.TryDelete(stage);
            }
        }

        /// <summary>Cartella dello zip che contiene il programma: la radice o l'unica cartella al suo interno.</summary>
        static string ZipRoot(string dir, string exe)
        {
            if (File.Exists(Fs.FindCI(dir, exe))) return dir;
            var subs = Directory.GetDirectories(dir);
            if (subs.Length == 1 && Directory.GetFiles(dir).Length == 0 && File.Exists(Fs.FindCI(subs[0], exe))) return subs[0];
            return null;
        }

        static void ExtraDownloads(Ini ini, string stage, Item it, Job j)
        {
            const string S = "DownloadFiles";
            // Alcuni pacchetti ripetono per errore "DownloadSHA256" anche per il secondo file: Windows legge solo
            // la prima occorrenza; qui la n-esima occorrenza viene usata per il file n se manca la chiave giusta.
            var shaAll = ini.All(S, "DownloadSHA256");
            var md5All = ini.All(S, "DownloadMD5");
            for (int n = 1; n <= 10; n++)
            {
                string p = n == 1 ? "Download" : "Download" + n;
                string x = n == 1 ? "" : p;   // prefisso delle chiavi di estrazione
                string url = ini.Get(S, p + "URL");
                if (string.IsNullOrEmpty(url)) continue;
                if (!url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) && !url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    throw new UserError("Indirizzo di download non valido nel pacchetto.");
                string name = ini.Get(S, p + "Name") ?? "componente";
                string fname = Path.GetFileName(ini.Get(S, p + "Filename") ?? new Uri(url).AbsolutePath);
                if (!SafeName.IsMatch(fname)) throw new UserError("Nome di file non valido nel pacchetto.");
                string sha = ini.Get(S, p + "SHA256"), md5 = ini.Get(S, p + "MD5");
                if (n > 1 && sha == null && md5 == null)
                {
                    if (shaAll.Count >= n) sha = shaAll[n - 1];
                    else if (md5All.Count >= n) md5 = md5All[n - 1];
                }
                string dir = Path.Combine(App.TempDir, "componenti");
                Directory.CreateDirectory(dir);
                string file = Path.Combine(dir, fname);
                it.Stato = "scarico";
                it.Msg = "Scarico " + name + " (" + new Uri(url).Host + ")";
                it.Perc = 0;
                Notify(j, true);
                Download(url, file, sha, md5, it, j);
                it.Stato = "installo";
                it.Msg = "Preparo " + name;
                it.Perc = -1;
                Notify(j, true);
                string to = ini.Get(S, n == 1 ? "DownloadTo" : p + "To");
                if (!string.IsNullOrEmpty(to))
                {
                    string d = SubDir(stage, to);
                    File.Copy(file, Path.Combine(d, fname), true);
                }
                else
                {
                    for (int k = 1; k <= 10; k++)
                    {
                        string ato = ini.Get(S, x + "AdvancedExtract" + k + "To");
                        if (ato == null) continue;
                        Extract(file, SubDir(stage, ato), ini.Get(S, x + "AdvancedExtract" + k + "Filter") ?? "**", j);
                    }
                    for (int k = 1; k <= 10; k++)
                    {
                        string eto = ini.Get(S, x + "Extract" + k + "To"), ef = ini.Get(S, x + "Extract" + k + "File");
                        if (eto == null || ef == null) continue;
                        SevenZip.Run(new[] { "e", "-y", "-aoa", "-bd", "-o" + SubDir(stage, eto), file, ef, "-r" }, j);
                    }
                    string dbl = ini.Get(S, x + "DoubleExtractFilename");
                    if (!string.IsNullOrEmpty(dbl))
                    {
                        string tmp = Path.Combine(App.TempDir, "doppio");
                        Fs.TryDelete(tmp);
                        Directory.CreateDirectory(tmp);
                        SevenZip.Run(new[] { "x", "-y", "-aoa", "-bd", "-o" + tmp, file, dbl }, j);
                        string inner = Fs.Sub(tmp, dbl);
                        for (int k = 1; k <= 10; k++)
                        {
                            string dto = ini.Get(S, x + "DoubleExtract" + k + "To");
                            if (dto == null) continue;
                            Extract(inner, SubDir(stage, dto), ini.Get(S, x + "DoubleExtract" + k + "Filter") ?? "**", j);
                        }
                        Fs.TryDelete(tmp);
                    }
                }
                Fs.TryDelete(file);
            }
        }

        static string SubDir(string root, string rel)
        {
            string d = Fs.Sub(root, rel);
            Directory.CreateDirectory(d);
            return d;
        }

        static void Extract(string archive, string to, string filter, Job j)
        {
            if (filter == "**") SevenZip.Run(new[] { "x", "-r", archive, "-o" + to, "*", "-aoa", "-y", "-bd" }, j);
            else SevenZip.Run(new[] { "x", archive, "-o" + to, filter, "-aoa", "-y", "-bd" }, j);
        }

        /// <summary>Sostituisce la versione installata con quella preparata in stage, come fa l'installatore ufficiale.
        /// userDirs: cartelle dell'utente (Data per i pacchetti di PortableApps.com) in cui vince il contenuto vecchio.</summary>
        static void Replace(string dest, string stage, string appId, Ini inst, List<string> userDirs, bool makeData)
        {
            const string S = "MainDirectories";
            var running = RunningFrom(dest);
            if (running.Count > 0)
                throw new UserError("Il programma è aperto (" + string.Join(", ", running) + "): chiudilo e riprova.");
            string old = Path.Combine(TmpRoot, "vecchio-" + appId);
            if (Directory.Exists(old) && !Fs.TryDelete(old)) old = old + "-" + DateTime.Now.Ticks.ToString(CultureInfo.InvariantCulture);
            try { Directory.Move(dest, old); }
            catch (Exception e)
            {
                if (e is IOException || e is UnauthorizedAccessException)
                    throw new UserError("Un file del programma è in uso: chiudi il programma e riprova.");
                throw;
            }
            var journal = new List<KeyValuePair<string, string>>();   // spostamenti da annullare in caso di errore
            Action<string, string> move = (from, to) =>
            {
                string parent = Path.GetDirectoryName(to);
                if (!Directory.Exists(parent)) Directory.CreateDirectory(parent);
                if (Directory.Exists(from)) Directory.Move(from, to);
                else File.Move(from, to);
                journal.Add(new KeyValuePair<string, string>(from, to));
            };
            try
            {
                // 1. file e cartelle che il pacchetto chiede di togliere (dalla versione vecchia)
                for (int n = 1; n <= 10; n++)
                {
                    string rf = inst.Get("FilesToRemove", "RemoveFile" + n);
                    if (rf != null) foreach (var f in Fs.Glob(old, rf)) Fs.TryDelete(f);
                    string rd = inst.Get("DirectoriesToRemove", "RemoveDirectory" + n);
                    if (rd != null) { try { Fs.TryDelete(Fs.Sub(old, rd)); } catch { } }
                }
                bool removeApp = !"false".Equals(inst.Get(S, "RemoveAppDirectory"), StringComparison.OrdinalIgnoreCase);
                bool removeOther = !"false".Equals(inst.Get(S, "RemoveOtherDirectory"), StringComparison.OrdinalIgnoreCase);
                // 2. cartelle e file da conservare: restano, ma i file nuovi del pacchetto hanno la precedenza
                for (int n = 1; n <= 10; n++)
                {
                    string pd = inst.Get("DirectoriesToPreserve", "PreserveDirectory" + n);
                    if (pd != null)
                    {
                        string src;
                        try { src = Fs.Sub(old, pd); } catch { src = null; }
                        if (src != null && Directory.Exists(src)) MergeInto(src, Path.Combine(stage, Fs.RelOf(old, src)), false, move);
                    }
                    string pf = inst.Get("FilesToPreserve", "PreserveFile" + n);
                    if (pf != null)
                        foreach (var f in Fs.Glob(old, pf))
                        {
                            string target = Path.Combine(stage, Fs.RelOf(old, f));
                            if (!File.Exists(target) && !Directory.Exists(target)) move(f, target);
                        }
                }
                // 3. il resto della vecchia cartella
                foreach (var e in Directory.GetFileSystemEntries(old))
                {
                    string name = Path.GetFileName(e);
                    string target = Path.Combine(stage, name);
                    if (userDirs.Contains(name, StringComparer.OrdinalIgnoreCase) && Directory.Exists(e))
                        MergeInto(e, target, true, move);           // dati dell'utente: vince il vecchio
                    else if (name.Equals("App", StringComparison.OrdinalIgnoreCase) && Directory.Exists(e))
                    {
                        if (!removeApp) MergeInto(e, target, false, move);
                    }
                    else if (name.Equals("Other", StringComparison.OrdinalIgnoreCase) && Directory.Exists(e))
                    {
                        if (!removeOther) MergeInto(e, target, false, move);
                    }
                    else if (!File.Exists(target) && !Directory.Exists(target)) move(e, target);
                }
                if (makeData) Directory.CreateDirectory(Path.Combine(stage, "Data"));
                if (!string.IsNullOrEmpty(App.Opt.FailReplace) && App.Opt.FailReplace.Equals(appId, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("errore simulato (prova del ripristino)");
                Directory.Move(stage, dest);
            }
            catch
            {
                // ripristino: rimetto a posto tutto quello che avevo spostato e la vecchia cartella
                for (int i = journal.Count - 1; i >= 0; i--)
                {
                    var kv = journal[i];
                    try
                    {
                        if ((File.Exists(kv.Value) || Directory.Exists(kv.Value)) && !File.Exists(kv.Key) && !Directory.Exists(kv.Key))
                        {
                            Directory.CreateDirectory(Path.GetDirectoryName(kv.Key));
                            if (Directory.Exists(kv.Value)) Directory.Move(kv.Value, kv.Key);
                            else File.Move(kv.Value, kv.Key);
                        }
                    }
                    catch (Exception e2) { Log.W("Ripristino {0}: {1}", kv.Key, e2.Message); }
                }
                try { if (!Directory.Exists(dest) && Directory.Exists(old)) Directory.Move(old, dest); }
                catch (Exception e3) { Log.W("Ripristino di {0} non riuscito: {1} (la copia è in {2})", dest, e3.Message, old); }
                throw;
            }
            Fs.TryDelete(old);
        }

        /// <summary>Sposta src dentro dst file per file. overwrite=true: vince src; false: vince cio' che c'e' gia' in dst.</summary>
        static void MergeInto(string src, string dst, bool overwrite, Action<string, string> move)
        {
            if (!Directory.Exists(dst) && !File.Exists(dst)) { move(src, dst); return; }
            if (File.Exists(dst)) return;
            foreach (var f in Directory.GetFiles(src))
            {
                string t = Path.Combine(dst, Path.GetFileName(f));
                if (Directory.Exists(t)) continue;
                if (File.Exists(t))
                {
                    if (!overwrite) continue;
                    // il file nuovo viene messo da parte nella vecchia cartella (cosi' il ripristino resta possibile)
                    move(t, f + ".starnet-nuovo");
                }
                move(f, t);
            }
            foreach (var d in Directory.GetDirectories(src)) MergeInto(d, Path.Combine(dst, Path.GetFileName(d)), overwrite, move);
        }

        // ------------------------------------------------------------------ processi aperti dalla cartella
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern IntPtr OpenProcess(uint access, bool inherit, int pid);

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder name, ref int size);

        [DllImport("kernel32.dll")]
        static extern bool CloseHandle(IntPtr h);

        static List<string> RunningFrom(string dir)
        {
            var res = new List<string>();
            if (!App.IsWindows) return res;
            string prefix = Path.GetFullPath(dir).TrimEnd('\\') + "\\";
            foreach (var p in Process.GetProcesses())
            {
                try
                {
                    IntPtr h = OpenProcess(0x1000, false, p.Id);
                    if (h == IntPtr.Zero) continue;
                    try
                    {
                        var sb = new StringBuilder(1024);
                        int size = sb.Capacity;
                        if (QueryFullProcessImageName(h, 0, sb, ref size) && sb.ToString().StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                            res.Add(Path.GetFileName(sb.ToString()));
                    }
                    finally { CloseHandle(h); }
                }
                catch { }
                finally { p.Dispose(); }
            }
            return res.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        }

        // ------------------------------------------------------------------ pulizia dopo un'interruzione
        public static void Recover()
        {
            try
            {
                if (!Directory.Exists(TmpRoot)) return;
                foreach (var d in Directory.GetDirectories(TmpRoot))
                {
                    string n = Path.GetFileName(d);
                    if (!n.StartsWith("vecchio-", StringComparison.Ordinal)) continue;
                    string id = n.Substring(8);
                    int dash = id.LastIndexOf('-');
                    if (dash > 0 && id.Substring(dash + 1).All(char.IsDigit) && id.Length - dash > 10) id = id.Substring(0, dash);
                    string dest = Path.Combine(App.PaDir, id);
                    if (Directory.Exists(dest)) { Fs.TryDelete(d); continue; }
                    // l'installazione si e' interrotta a meta': rimetto la versione precedente con i suoi dati
                    string stage = Path.Combine(TmpRoot, "nuovo-" + id);
                    foreach (var ud in UserDirs(id))
                    {
                        string sd = Path.Combine(stage, ud), od = Path.Combine(d, ud);
                        try
                        {
                            if (!Directory.Exists(sd)) continue;
                            if (!Directory.Exists(od)) Directory.Move(sd, od);
                            else
                            {
                                Fs.Merge(sd, od, false);   // file dell'utente spostati a meta': tornano al loro posto
                                foreach (var f in Directory.GetFiles(od, "*.starnet-nuovo", SearchOption.AllDirectories)) Fs.TryDelete(f);
                            }
                        }
                        catch (Exception e) { Log.W("Ripristino di {0}\\{1}: {2}", id, ud, e.Message); }
                    }
                    try { Directory.Move(d, dest); Log.W("Ripristinata la versione precedente di {0}", id); }
                    catch (Exception e) { Log.W("Ripristino di {0} non riuscito: {1}", id, e.Message); }
                }
                foreach (var d in Directory.GetDirectories(TmpRoot))
                {
                    string n = Path.GetFileName(d);
                    if (n.StartsWith("nuovo-", StringComparison.Ordinal) || n.StartsWith("estratto-", StringComparison.Ordinal)) Fs.TryDelete(d);
                }
                if (Directory.GetFileSystemEntries(TmpRoot).Length == 0) Directory.Delete(TmpRoot);
            }
            catch (Exception e) { Log.W("Pulizia cartella temporanea: " + e.Message); }
        }
    }

    static class SevenZip
    {
        public static string Exe()
        {
            if (!string.IsNullOrEmpty(App.Opt.SevenZip)) return App.Opt.SevenZip;
            if (App.IsWindows) return Path.Combine(App.StarDir, @"strumenti\7-Zip\7z.exe");
            return "7z";
        }

        static string Arg(string a)
        {
            if (a.IndexOf('"') >= 0) throw new ArgumentException("argomento non valido");
            return (a.IndexOf(' ') >= 0 || a.IndexOf('\t') >= 0) ? "\"" + a + "\"" : a;
        }

        public static void Run(string[] args, Job j)
        {
            string exe = Exe();
            if (App.IsWindows && !File.Exists(exe)) throw new UserError("Manca 7-Zip (STARNET\\strumenti\\7-Zip\\7z.exe): ricopia il pacchetto sulla penna.");
            var psi = new ProcessStartInfo(exe, string.Join(" ", args.Select(Arg)))
            {
                UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden,
                RedirectStandardOutput = true, RedirectStandardError = true
            };
            var err = new StringBuilder();
            using (var p = new Process { StartInfo = psi })
            {
                p.OutputDataReceived += (s, e) => { };
                p.ErrorDataReceived += (s, e) => { if (e.Data != null) lock (err) { if (err.Length < 4000) err.AppendLine(e.Data); } };
                p.Start();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                var sw = Stopwatch.StartNew();
                while (!p.WaitForExit(500))
                {
                    if ((j != null && j.Cancel) || App.Quitting || sw.Elapsed.TotalMinutes > 20)
                    {
                        try { p.Kill(); } catch { }
                        if (sw.Elapsed.TotalMinutes > 20) throw new UserError("7-Zip non ha finito in tempo.");
                        throw new OperationCanceledException();
                    }
                }
                p.WaitForExit();
                if (p.ExitCode == 1) Log.W("7-Zip: avvisi ({0})", err.ToString().Trim());
                else if (p.ExitCode != 0)
                    throw new UserError("Estrazione non riuscita (7-Zip codice " + p.ExitCode + "): " + err.ToString().Trim());
            }
        }
    }
}
