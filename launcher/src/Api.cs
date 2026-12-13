// STARNET Launcher - stato della penna, programmi installati, avvio e apertura cartelle.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace Starnet
{
    class PApp
    {
        public string Id, Dir, Name, Version, Publisher, Category, Description, Admin;
        public readonly List<string[]> Starts = new List<string[]>();   // { nome, exe relativo }
        public bool Ready;

        public string IconFile(int n, int size)
        {
            string ai = Fs.Sub(Dir, @"App\AppInfo");
            var names = new List<string>();
            foreach (int s in new[] { size, 128, 75, 32, 16 })
                names.Add(n > 0 ? "appicon" + (n + 1) + "_" + s + ".png" : "appicon_" + s + ".png");
            if (n > 0) names.Add("appicon_" + size + ".png");
            foreach (var x in names)
            {
                string p = Fs.FindCI(ai, x);
                if (File.Exists(p)) return p;
            }
            return null;
        }
    }

    static class Catalog
    {
        public static Dictionary<string, object> Data = new Dictionary<string, object>();
        public static readonly Dictionary<string, Dictionary<string, object>> ById =
            new Dictionary<string, Dictionary<string, object>>(StringComparer.OrdinalIgnoreCase);
        public static string Error;

        public static void Load()
        {
            string p = Path.Combine(App.StarDir, "catalogo.json");
            try
            {
                Data = Json.Obj(Json.Parse(Text.ReadAuto(File.ReadAllBytes(p)))) ?? new Dictionary<string, object>();
                foreach (var o in Json.Arr(Data.ContainsKey("programmi") ? Data["programmi"] : null))
                {
                    var d = Json.Obj(o);
                    string id = Json.S(d, "id");
                    if (d != null && !string.IsNullOrEmpty(id)) ById[id] = d;
                }
                Log.W("Catalogo: {0} programmi", ById.Count);
            }
            catch (Exception e)
            {
                Error = "Il catalogo (STARNET\\catalogo.json) non è leggibile: " + e.Message;
                Log.W(Error);
                Data = new Dictionary<string, object>();
            }
        }
    }

    static class Scan
    {
        static readonly object L = new object();
        static List<PApp> apps = new List<PApp>();
        static List<Dictionary<string, object>> isos = new List<Dictionary<string, object>>();
        static readonly string[] BootExt = { ".iso", ".wim", ".img", ".vhd", ".vhdx", ".efi", ".vtoy" };

        public static List<PApp> Apps()
        {
            var res = new List<PApp>();
            if (Directory.Exists(App.PaDir))
            {
                foreach (var dir in Directory.GetDirectories(App.PaDir))
                {
                    string id = Path.GetFileName(dir);
                    if (id.StartsWith(".", StringComparison.Ordinal) || id.Equals("PortableApps.com", StringComparison.OrdinalIgnoreCase) ||
                        id.Equals("CommonFiles", StringComparison.OrdinalIgnoreCase)) continue;
                    try
                    {
                        var a = ReadApp(dir);
                        if (a != null) res.Add(a);
                    }
                    catch (Exception e) { Log.W("Programma {0} non leggibile: {1}", id, e.Message); }
                }
            }
            res.Sort((x, y) => string.Compare(x.Name, y.Name, StringComparison.OrdinalIgnoreCase));
            lock (L) apps = res;
            return res;
        }

        public static PApp ReadApp(string dir)
        {
            string ini = Fs.Sub(dir, @"App\AppInfo\appinfo.ini");
            if (!File.Exists(ini)) return null;
            var i = Ini.Load(ini);
            var a = new PApp { Dir = dir, Id = Path.GetFileName(dir) };
            a.Name = i.Get("Details", "Name") ?? a.Id;
            a.Version = i.Get("Version", "DisplayVersion") ?? i.Get("Version", "PackageVersion") ?? "";
            a.Publisher = i.Get("Details", "Publisher") ?? "";
            a.Category = i.Get("Details", "Category") ?? "";
            a.Description = i.Get("Details", "Description") ?? "";
            int icons;
            if (!int.TryParse(i.Get("Control", "Icons") ?? "1", out icons) || icons < 1) icons = 1;
            string start = i.Get("Control", "Start");
            if (icons > 1)
            {
                for (int n = 1; n <= Math.Min(icons, 9); n++)
                {
                    string st = i.Get("Control", "Start" + n);
                    if (string.IsNullOrEmpty(st)) continue;
                    a.Starts.Add(new[] { i.Get("Control", "Name" + n) ?? a.Name, st });
                }
            }
            if (a.Starts.Count == 0) a.Starts.Add(new[] { a.Name, string.IsNullOrEmpty(start) ? a.Id + ".exe" : start });
            try { a.Ready = File.Exists(Fs.Sub(dir, a.Starts[0][1])); } catch { a.Ready = false; }
            // Il pacchetto chiede da solo i permessi di amministratore? Il programma vero e proprio c'e'?
            try
            {
                string li = Fs.Sub(dir, @"App\AppInfo\Launcher\" + a.Id + ".ini");
                if (File.Exists(li))
                {
                    var l = Ini.Load(li);
                    string ra = (l.Get("Launch", "RunAsAdmin") ?? "").ToLowerInvariant();
                    if (ra == "force" || ra == "compile-force") a.Admin = "richiesto";
                    else if (ra == "try") a.Admin = "consigliato";
                    var exes = new[] { l.Get("Launch", "ProgramExecutable64"), l.Get("Launch", "ProgramExecutable") }
                        .Where(x => !string.IsNullOrEmpty(x) && x.IndexOf('%') < 0).ToList();
                    if (a.Ready && exes.Count > 0 && !exes.Any(x => File.Exists(Fs.Sub(dir, @"App\" + x)))) a.Ready = false;
                }
            }
            catch { }
            return a;
        }

        public static PApp Find(string id)
        {
            if (string.IsNullOrEmpty(id)) return null;
            List<PApp> l;
            lock (L) l = apps;
            var a = l.FirstOrDefault(x => x.Id.Equals(id, StringComparison.OrdinalIgnoreCase));
            if (a != null) return a;
            return Apps().FirstOrDefault(x => x.Id.Equals(id, StringComparison.OrdinalIgnoreCase));
        }

        public static Dictionary<string, object> Pen()
        {
            var d = new Dictionary<string, object>();
            d["radice"] = App.Root;
            try
            {
                var di = new DriveInfo(Path.GetPathRoot(App.Root));
                d["unita"] = di.Name.TrimEnd('\\', '/');
                d["etichetta"] = di.VolumeLabel;
                d["fs"] = di.DriveFormat;
                d["tipo"] = di.DriveType.ToString();
                d["totale"] = di.TotalSize;
                d["libero"] = di.AvailableFreeSpace;
            }
            catch (Exception e) { d["errore"] = e.Message; }
            return d;
        }

        public static List<Dictionary<string, object>> Isos()
        {
            var res = new List<Dictionary<string, object>>();
            IsoWalk(App.Root, 0, res);
            res.Sort((a, b) => string.Compare((string)a["perc"], (string)b["perc"], StringComparison.OrdinalIgnoreCase));
            lock (L) isos = res;
            return res;
        }

        static void IsoWalk(string dir, int depth, List<Dictionary<string, object>> res)
        {
            if (depth > 5 || res.Count >= 300) return;
            if (File.Exists(Path.Combine(dir, ".ventoyignore"))) return;
            string[] files, dirs;
            try { files = Directory.GetFiles(dir); dirs = Directory.GetDirectories(dir); }
            catch { return; }
            foreach (var f in files)
            {
                string ext = Path.GetExtension(f).ToLowerInvariant();
                if (Array.IndexOf(BootExt, ext) < 0) continue;
                try
                {
                    var fi = new FileInfo(f);
                    res.Add(new Dictionary<string, object>
                    {
                        { "nome", fi.Name }, { "perc", Fs.RelOf(App.Root, f) }, { "dim", fi.Length },
                        { "data", fi.LastWriteTime.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture) },
                        { "salvadati", fi.Name.StartsWith("SalvaDati", StringComparison.OrdinalIgnoreCase) }
                    });
                }
                catch { }
            }
            foreach (var sub in dirs)
            {
                string n = Path.GetFileName(sub);
                if (depth == 0 && (n.Equals("PortableApps", StringComparison.OrdinalIgnoreCase) || n.Equals("STARNET", StringComparison.OrdinalIgnoreCase) ||
                    n.Equals("ventoy", StringComparison.OrdinalIgnoreCase) || n.Equals("System Volume Information", StringComparison.OrdinalIgnoreCase) ||
                    n.Equals("$RECYCLE.BIN", StringComparison.OrdinalIgnoreCase) || n.StartsWith("SalvaDati_", StringComparison.OrdinalIgnoreCase))) continue;
                IsoWalk(sub, depth + 1, res);
            }
        }

        public static bool IsKnownIso(string rel)
        {
            List<Dictionary<string, object>> l;
            lock (L) l = isos;
            return l.Any(x => string.Equals((string)x["perc"], rel, StringComparison.OrdinalIgnoreCase));
        }

        static readonly Regex BackupName = new Regex(@"^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$", RegexOptions.IgnoreCase);
        public const string Report = "Rapporto_SalvaDati.txt";

        public static List<Dictionary<string, object>> Backups()
        {
            var res = new List<Dictionary<string, object>>();
            string[] dirs;
            try { dirs = Directory.GetDirectories(App.Root, "SalvaDati_*"); }
            catch { return res; }
            foreach (var dir in dirs)
            {
                string name = Path.GetFileName(dir);
                var d = new Dictionary<string, object> { { "cartella", name } };
                var m = BackupName.Match(name);
                string pc = m.Success ? m.Groups[1].Value.Replace('_', ' ') : name.Substring(10);
                string when = m.Success ? string.Format("{0}-{1}-{2} {3}:{4}", m.Groups[2].Value, m.Groups[3].Value, m.Groups[4].Value, m.Groups[5].Value, m.Groups[6].Value)
                                        : SafeTime(dir);
                d["pc"] = pc;
                d["data"] = when;
                string stato = "sconosciuto", esito = "", totale = "";
                string rp = Fs.FindCI(dir, Report);
                d["rapporto"] = File.Exists(rp);
                if (File.Exists(rp))
                {
                    try
                    {
                        string t = Text.ReadAuto(ReadHead(rp, 256 * 1024));
                        foreach (var raw in t.Split('\n'))
                        {
                            string line = raw.Trim();
                            if (line.StartsWith("Esito:", StringComparison.Ordinal) && esito == "") esito = line.Substring(6).Trim();
                            else if (line.StartsWith("PC di origine:", StringComparison.Ordinal)) { string v = line.Substring(14).Trim(); if (v.Length > 0) d["pc"] = v; }
                            else if (line.StartsWith("TOTALE:", StringComparison.Ordinal)) totale = line.Substring(7).Trim();
                        }
                    }
                    catch (Exception e) { esito = "rapporto non leggibile: " + e.Message; }
                    string u = esito.ToUpperInvariant();
                    if (u.StartsWith("COMPLETATA CON ERRORI")) stato = "avvisi";
                    else if (u.StartsWith("COMPLETATA (")) stato = "note";
                    else if (u.StartsWith("COMPLETATA")) stato = "ok";
                    else if (u.StartsWith("IN CORSO")) stato = "incompleta";
                    else if (u.StartsWith("INTERROTTA")) stato = "interrotta";
                }
                d["stato"] = stato;
                d["esito"] = esito;
                d["totale"] = totale;
                res.Add(d);
            }
            res.Sort((a, b) => string.Compare((string)b["data"], (string)a["data"], StringComparison.Ordinal));
            return res;
        }

        static string SafeTime(string dir)
        {
            try { return Directory.GetLastWriteTime(dir).ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture); }
            catch { return ""; }
        }

        static byte[] ReadHead(string path, int max)
        {
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            {
                int n = (int)Math.Min(max, fs.Length);
                var b = new byte[n];
                int got = 0;
                while (got < n)
                {
                    int r = fs.Read(b, got, n - got);
                    if (r <= 0) break;
                    got += r;
                }
                if (got < n) Array.Resize(ref b, got);
                return b;
            }
        }
    }

    static class Api
    {
        public static object Call(string method, string path, Dictionary<string, object> body)
        {
            switch (method + " " + path)
            {
                case "GET /api/stato": return State();
                case "POST /api/avvia": return Launch(body);
                case "POST /api/apri": return Open(body);
                case "POST /api/aggiorna/controlla": return Installer.StartCheck();
                case "POST /api/aggiorna/installa": return Installer.StartInstall(Json.Arr(body.ContainsKey("ids") ? body["ids"] : null).Select(x => Convert.ToString(x, CultureInfo.InvariantCulture)).ToList());
                case "POST /api/aggiorna/annulla": return Installer.Cancel();
            }
            return null;
        }

        static Dictionary<string, object> Ok(string msg)
        {
            var d = new Dictionary<string, object> { { "ok", true } };
            if (msg != null) d["messaggio"] = msg;
            return d;
        }

        static Dictionary<string, object> No(string msg)
        {
            return new Dictionary<string, object> { { "ok", false }, { "errore", msg } };
        }

        public static Dictionary<string, object> State()
        {
            var installed = Scan.Apps();
            var manifest = Installer.Manifest();
            var list = new List<object>();
            foreach (var a in installed)
            {
                var starts = new List<object>();
                for (int n = 0; n < a.Starts.Count; n++)
                    starts.Add(new Dictionary<string, object> { { "n", n }, { "nome", a.Starts[n][0] } });
                Dictionary<string, object> man;
                list.Add(new Dictionary<string, object>
                {
                    { "id", a.Id }, { "nome", a.Name }, { "versione", a.Version }, { "editore", a.Publisher },
                    { "categoriaPA", a.Category }, { "descrizionePA", a.Description }, { "avvii", starts },
                    { "pronta", a.Ready }, { "admin", a.Admin }, { "icona", a.IconFile(0, 128) != null },
                    { "installataDa", manifest.TryGetValue(a.Id, out man) ? "launcher" : "" }
                });
            }
            var st = new Dictionary<string, object>();
            st["versione"] = App.Version;
            st["pc"] = Environment.MachineName;
            st["windows"] = App.IsWindows;
            st["x64"] = Environment.Is64BitOperatingSystem;
            st["penna"] = Scan.Pen();
            st["catalogo"] = Catalog.Data;
            st["erroreCatalogo"] = Catalog.Error;
            st["app"] = list;
            st["iso"] = Scan.Isos();
            st["copie"] = Scan.Backups();
            st["lavoro"] = Installer.Snapshot();
            st["guida"] = File.Exists(Path.Combine(App.Root, "LEGGIMI.txt"));
            return st;
        }

        static object Launch(Dictionary<string, object> b)
        {
            var a = Scan.Find(Json.S(b, "id"));
            if (a == null) return No("Programma non trovato sulla penna.");
            int n = (int)Json.I(b, "n", 0);
            if (n < 0 || n >= a.Starts.Count) n = 0;
            bool admin = Json.B(b, "admin");
            string exe;
            try { exe = Fs.Sub(a.Dir, a.Starts[n][1]); }
            catch { return No("Percorso del programma non valido."); }
            if (!File.Exists(exe)) return No("Il programma non è completo: manca " + a.Starts[n][1] + ". Reinstallalo da «Installa e aggiorna».");
            Log.W("Avvio {0}{1}", Fs.RelOf(App.Root, exe), admin ? " (amministratore)" : "");
            string err = Shell.Start(exe, a.Dir, admin);
            return err == null ? Ok(a.Name + " avviato") : No(err);
        }

        static object Open(Dictionary<string, object> b)
        {
            string what = Json.S(b, "cosa") ?? "";
            string id = Json.S(b, "id") ?? "";
            string err;
            switch (what)
            {
                case "penna":
                    err = Shell.OpenFolder(App.Root, null);
                    break;
                case "app":
                    {
                        var a = Scan.Find(id);
                        if (a == null) return No("Programma non trovato.");
                        err = Shell.OpenFolder(a.Dir, null);
                        break;
                    }
                case "copia":
                case "rapporto":
                    {
                        if (!Regex.IsMatch(id, @"^SalvaDati_[^\\/:*?""<>|]+$") || id.Contains("..")) return No("Copia non valida.");
                        string dir = Path.Combine(App.Root, id);
                        if (!Directory.Exists(dir)) return No("La cartella della copia non c'è più.");
                        if (what == "copia") { err = Shell.OpenFolder(dir, null); break; }
                        string rp = Fs.FindCI(dir, Scan.Report);
                        if (!File.Exists(rp)) return No("Questa copia non ha il rapporto.");
                        err = Shell.OpenFile(rp);
                        break;
                    }
                case "iso":
                    {
                        if (!Scan.IsKnownIso(id)) return No("File non trovato.");
                        string f = Fs.Sub(App.Root, id);
                        err = Shell.OpenFolder(Path.GetDirectoryName(f), f);
                        break;
                    }
                case "web":
                    {
                        Dictionary<string, object> c;
                        if (!Catalog.ById.TryGetValue(id, out c)) return No("Programma non nel catalogo.");
                        string url = Json.S(c, "url") ?? "";
                        bool ammesso = url.StartsWith("https://portableapps.com/", StringComparison.Ordinal);
                        if (!ammesso && Github.Is(c))
                        {
                            // solo pagine del repository del programma su github.com
                            Uri u;
                            try
                            {
                                ammesso = Uri.TryCreate(url, UriKind.Absolute, out u) && u.Scheme == "https" && u.Host == "github.com" &&
                                          u.IsDefaultPort && u.UserInfo.Length == 0 &&
                                          u.AbsolutePath.StartsWith("/" + Github.Repo(c) + "/", StringComparison.Ordinal);
                            }
                            catch { ammesso = false; }
                        }
                        if (!ammesso || url.IndexOfAny(new[] { '"', ' ', '\r', '\n' }) >= 0) return No("Indirizzo non ammesso.");
                        err = Shell.OpenFile(url);
                        break;
                    }
                case "guida":
                    {
                        string g = Path.Combine(App.Root, "LEGGIMI.txt");
                        if (!File.Exists(g)) return No("La guida LEGGIMI.txt non è sulla penna.");
                        err = Shell.OpenFile(g);
                        break;
                    }
                case "registro":
                    err = File.Exists(Log.FilePath) ? Shell.OpenFile(Log.FilePath) : "Registro non disponibile.";
                    break;
                default:
                    return No("Richiesta non valida.");
            }
            return err == null ? Ok(null) : No(err);
        }

        public static void Icon(Req r, Stream s)
        {
            int n, size;
            int.TryParse(r.Arg("n") ?? "0", out n);
            int.TryParse(r.Arg("s") ?? "128", out size);
            var a = Scan.Find(r.Arg("id"));
            string f = a == null ? null : a.IconFile(Math.Max(0, Math.Min(n, 9)), size);
            if (f == null) { Web.Send(s, 404, "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Nessuna icona")); return; }
            Web.Send(s, 200, "image/png", File.ReadAllBytes(f));
        }
    }

    static class Shell
    {
        static string Test(string what)
        {
            if (string.IsNullOrEmpty(App.Opt.TestLaunch)) return null;
            File.AppendAllText(App.Opt.TestLaunch, what + "\n", new UTF8Encoding(false));
            return "";
        }

        public static string Start(string exe, string dir, bool admin)
        {
            if (Test("avvia|" + exe + "|" + (admin ? "admin" : "normale")) != null) return null;
            var psi = new ProcessStartInfo(exe) { UseShellExecute = true, WorkingDirectory = dir };
            if (admin) psi.Verb = "runas";
            try { using (Process.Start(psi)) { } return null; }
            catch (Win32Exception e)
            {
                if (e.NativeErrorCode == 1223) return "Avvio annullato: non è stato dato il permesso di amministratore.";
                Log.W("Avvio fallito: " + e.Message);
                return "Avvio non riuscito: " + e.Message;
            }
            catch (Exception e)
            {
                Log.W("Avvio fallito: " + e.Message);
                return "Avvio non riuscito: " + e.Message;
            }
        }

        public static string OpenFolder(string dir, string select)
        {
            if (Test("cartella|" + dir + "|" + (select ?? "")) != null) return null;
            try
            {
                if (App.IsWindows)
                {
                    string args = select != null ? "/select," + Fs.Q(select) : Fs.Q(dir);
                    using (Process.Start(new ProcessStartInfo("explorer.exe", args) { UseShellExecute = true })) { }
                }
                else using (Process.Start(new ProcessStartInfo("xdg-open", Fs.Q(dir)) { UseShellExecute = false })) { }
                return null;
            }
            catch (Exception e) { return "Non riesco ad aprire la cartella: " + e.Message; }
        }

        public static string OpenFile(string path)
        {
            if (Test("apri|" + path) != null) return null;
            try { using (Process.Start(new ProcessStartInfo(path) { UseShellExecute = true })) { } return null; }
            catch (Exception e) { return "Non riesco ad aprire il file: " + e.Message; }
        }
    }
}
