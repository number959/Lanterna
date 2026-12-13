// STARNET Launcher - avvio, ciclo di vita, finestra del browser.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using Microsoft.Win32;

[assembly: AssemblyTitle("STARNET Launcher")]
[assembly: AssemblyDescription("STARNET Launcher - programmi portatili della penna")]
[assembly: AssemblyCompany("STARNET")]
[assembly: AssemblyProduct("STARNET Launcher")]
[assembly: AssemblyCopyright("STARNET")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]
[assembly: AssemblyInformationalVersion("1.0")]
[assembly: ComVisible(false)]
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8", FrameworkDisplayName = ".NET Framework 4.8")]

namespace Starnet
{
    class Options
    {
        public string Root;          // --radice <cartella>   (prove)
        public bool NoBrowser;       // --senza-browser       (prove)
        public int Port;             // --porta <n>           (prove)
        public string Token;         // --token <t>           (prove)
        public int IdleSec = 12;     // --attesa <s>
        public int FirstWaitSec = 150;
        public string TestLaunch;    // --prova-avvio <file>  (prove: registra invece di avviare)
        public string Browser;       // --browser <exe>
        public string SevenZip;      // --7z <exe>
        public string TempDir;       // --temp <cartella>
        public bool Verbose;         // --verboso
        public string FailReplace;   // --prova-errore <AppID>  (prove: simula un errore durante la sostituzione)
        public string GithubTest;    // --prova-github <url>    (prove: server finto al posto di api.github.com e github.com)

        public static Options Parse(string[] a)
        {
            var o = new Options();
            for (int i = 0; i < a.Length; i++)
            {
                string k = a[i];
                Func<string> next = () => (i + 1 < a.Length) ? a[++i] : "";
                switch (k)
                {
                    case "--radice": o.Root = next(); break;
                    case "--senza-browser": o.NoBrowser = true; break;
                    case "--porta": int.TryParse(next(), out o.Port); break;
                    case "--token": o.Token = next(); break;
                    case "--attesa": int.TryParse(next(), out o.IdleSec); break;
                    case "--prima-attesa": int.TryParse(next(), out o.FirstWaitSec); break;
                    case "--prova-avvio": o.TestLaunch = next(); break;
                    case "--browser": o.Browser = next(); break;
                    case "--7z": o.SevenZip = next(); break;
                    case "--temp": o.TempDir = next(); break;
                    case "--verboso": o.Verbose = true; break;
                    case "--prova-errore": o.FailReplace = next(); break;
                    case "--prova-github": o.GithubTest = next(); break;
                }
            }
            return o;
        }
    }

    static class App
    {
        public const string Version = "1.0";
        public static readonly bool IsWindows = Path.DirectorySeparatorChar == '\\';
        public static Options Opt;
        public static string Root, PaDir, StarDir, UiDir, DataDir, LocalDir, TempDir;
        public static string Token, Url;
        public static int Port;
        public static volatile bool Quitting;
        static Mutex mutex;
        static string urlFile;

        [STAThread]
        static int Main(string[] args)
        {
            try { return Run(args); }
            catch (Exception e)
            {
                Log.W("ERRORE: " + e);
                Ui.Message("STARNET Launcher non è riuscito ad avviarsi.\n\n" + e.Message, true);
                return 1;
            }
            finally { Cleanup(); }
        }

        static int Run(string[] args)
        {
            Opt = Options.Parse(args);
            string exeDir = Path.GetDirectoryName(Path.GetFullPath(Assembly.GetExecutingAssembly().Location));
            Root = Path.GetFullPath(string.IsNullOrEmpty(Opt.Root) ? exeDir : Opt.Root);
            PaDir = Path.Combine(Root, "PortableApps");
            StarDir = Path.Combine(Root, "STARNET");
            UiDir = Path.Combine(StarDir, "ui");
            DataDir = Path.Combine(StarDir, "dati");
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (string.IsNullOrEmpty(local)) local = Path.GetTempPath();
            LocalDir = Path.Combine(local, "StarnetLauncher");
            TempDir = string.IsNullOrEmpty(Opt.TempDir) ? Path.Combine(Path.GetTempPath(), "StarnetLauncher") : Opt.TempDir;
            try { Directory.CreateDirectory(DataDir); Log.FilePath = Path.Combine(DataDir, "launcher.log"); } catch { }
            Log.W("STARNET Launcher {0} - radice {1} - {2} - .NET {3}", Version, Root, Environment.OSVersion, Environment.Version);

            if (!File.Exists(Path.Combine(UiDir, "index.html")))
            {
                Ui.Message("Manca la cartella STARNET\\ui accanto a STARNET.exe.\n\n" +
                           "Copia sulla penna tutto il contenuto del pacchetto (STARNET.exe e la cartella STARNET), non solo il file .exe.", true);
                return 2;
            }

            // Una sola istanza per penna: la seconda apre solo un'altra finestra.
            string key;
            using (var sha = SHA1.Create())
                key = Hash.Hex(sha.ComputeHash(Encoding.UTF8.GetBytes(Root.ToLowerInvariant()))).Substring(0, 16);
            bool created;
            mutex = new Mutex(true, "Local\\STARNET-Launcher-" + key, out created);
            try { Directory.CreateDirectory(LocalDir); } catch { }
            urlFile = Path.Combine(LocalDir, "istanza-" + key + ".url");
            if (!created)
            {
                mutex = null;
                string u = null;
                try { u = File.ReadAllText(urlFile).Trim(); } catch { }
                if (!string.IsNullOrEmpty(u) && u.StartsWith("http://127.0.0.1:", StringComparison.Ordinal))
                {
                    Log.W("Launcher già aperto: apro un'altra finestra");
                    Browser.OpenApp(u);
                }
                else Ui.Message("STARNET Launcher è già aperto.", false);
                urlFile = null;
                return 0;
            }

            NetSetup();
            Token = string.IsNullOrEmpty(Opt.Token) ? NewToken() : Opt.Token;
            Catalog.Load();
            Installer.Recover();
            Fs.EnsureMarker(PaDir, ".ventoyignore");
            Fs.EnsureMarker(StarDir, ".ventoyignore");

            Port = Web.Start(Opt.Port);
            Url = "http://127.0.0.1:" + Port.ToString(CultureInfo.InvariantCulture) + "/#k=" + Token;
            try { File.WriteAllText(urlFile, Url); } catch (Exception e) { Log.W("istanza: " + e.Message); }
            Log.W("In ascolto su 127.0.0.1:{0}", Port);
            try { Console.Out.WriteLine("URL " + Url); Console.Out.Flush(); } catch { }

            if (!Opt.NoBrowser) Browser.OpenApp(Url);
            WaitForWindows();
            return 0;
        }

        static void WaitForWindows()
        {
            var sw = Stopwatch.StartNew();
            bool fallback = false;
            DateTime? empty = null;
            while (!Quitting)
            {
                Thread.Sleep(400);
                if (Hub.Count > 0) { empty = null; continue; }
                bool busy = Installer.Busy;
                if (!Hub.EverConnected)
                {
                    if (!Opt.NoBrowser && !fallback && sw.Elapsed.TotalSeconds > 25)
                    {
                        fallback = true;
                        Log.W("Nessuna finestra collegata dopo 25 s: provo il browser predefinito");
                        Browser.OpenDefault(Url);
                    }
                    if (!busy && sw.Elapsed.TotalSeconds > Opt.FirstWaitSec)
                    {
                        Log.W("Nessuna finestra collegata: chiudo");
                        break;
                    }
                    continue;
                }
                if (empty == null) empty = DateTime.UtcNow;
                if (!busy && (DateTime.UtcNow - empty.Value).TotalSeconds > Opt.IdleSec)
                {
                    Log.W("Finestra chiusa: il launcher si chiude");
                    break;
                }
            }
            Quitting = true;
        }

        static void Cleanup()
        {
            Quitting = true;
            if (urlFile != null) { try { File.Delete(urlFile); } catch { } }
            if (mutex != null) { try { mutex.ReleaseMutex(); } catch { } }
            Web.Stop();
        }

        static void NetSetup()
        {
            try
            {
                var sp = ServicePointManager.SecurityProtocol;
                if ((int)sp != 0) ServicePointManager.SecurityProtocol = sp | SecurityProtocolType.Tls12;
            }
            catch (Exception e) { Log.W("TLS: " + e.Message); }
            try
            {
                ServicePointManager.DefaultConnectionLimit = Math.Max(ServicePointManager.DefaultConnectionLimit, 8);
                var p = WebRequest.DefaultWebProxy;
                if (p != null) p.Credentials = CredentialCache.DefaultNetworkCredentials;
            }
            catch { }
        }

        static string NewToken()
        {
            var b = new byte[32];
            using (var r = RandomNumberGenerator.Create()) r.GetBytes(b);
            return Hash.Hex(b);
        }
    }

    static class Ui
    {
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        static extern int MessageBoxW(IntPtr h, string text, string caption, uint type);

        public static void Message(string text, bool error)
        {
            Log.W("Messaggio: " + text.Replace("\n", " "));
            if (!App.IsWindows || (App.Opt != null && App.Opt.NoBrowser))
            {
                try { Console.Error.WriteLine(text); } catch { }
                return;
            }
            try { MessageBoxW(IntPtr.Zero, text, "STARNET Launcher", error ? 0x10u : 0x40u); } catch { }
        }
    }

    static class Browser
    {
        [StructLayout(LayoutKind.Sequential)]
        struct RECT { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll")]
        static extern bool SystemParametersInfo(int action, int param, ref RECT r, int ini);

        public static string Find()
        {
            if (!string.IsNullOrEmpty(App.Opt.Browser)) return App.Opt.Browser;
            var c = new List<string>();
            if (!App.IsWindows)
            {
                c.AddRange(new[] { "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge" });
            }
            else
            {
                string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)");
                string pf = Environment.GetEnvironmentVariable("ProgramW6432") ?? Environment.GetEnvironmentVariable("ProgramFiles");
                string la = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                foreach (var b in new[] { pf86, pf, la })
                    if (!string.IsNullOrEmpty(b)) c.Add(Path.Combine(b, @"Microsoft\Edge\Application\msedge.exe"));
                AddAppPath(c, "msedge.exe");
                foreach (var b in new[] { pf, pf86, la })
                    if (!string.IsNullOrEmpty(b)) c.Add(Path.Combine(b, @"Google\Chrome\Application\chrome.exe"));
                AddAppPath(c, "chrome.exe");
            }
            foreach (var x in c)
                if (File.Exists(x)) return x;
            return null;
        }

        static void AddAppPath(List<string> c, string exe)
        {
            foreach (var hive in new[] { Registry.LocalMachine, Registry.CurrentUser })
            {
                try
                {
                    using (var k = hive.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe))
                    {
                        var v = k == null ? null : k.GetValue(null) as string;
                        if (!string.IsNullOrEmpty(v)) c.Add(Environment.ExpandEnvironmentVariables(v.Trim().Trim('"')));
                    }
                }
                catch { }
            }
        }

        public static void OpenApp(string url)
        {
            string exe = Find();
            if (exe == null) { OpenDefault(url); return; }
            int w = 1280, h = 820, x = -1, y = -1;
            if (App.IsWindows)
            {
                try
                {
                    var r = new RECT();
                    if (SystemParametersInfo(0x30, 0, ref r, 0))
                    {
                        int aw = r.Right - r.Left, ah = r.Bottom - r.Top;
                        w = Math.Min(w, aw - 40);
                        h = Math.Min(h, ah - 40);
                        x = r.Left + (aw - w) / 2;
                        y = r.Top + (ah - h) / 2;
                    }
                }
                catch { }
            }
            string profile = Path.Combine(App.LocalDir, "Browser");
            string a = "--app=" + Fs.Q(url) + " --user-data-dir=" + Fs.Q(profile) +
                       " --no-first-run --no-default-browser-check --disable-features=Translate" +
                       " --window-size=" + w + "," + h + (x >= 0 ? " --window-position=" + x + "," + y : "");
            try
            {
                using (Process.Start(new ProcessStartInfo(exe, a) { UseShellExecute = false })) { }
                Log.W("Finestra aperta con {0}", exe);
            }
            catch (Exception e)
            {
                Log.W("Browser {0} non avviato: {1}", exe, e.Message);
                OpenDefault(url);
            }
        }

        public static void OpenDefault(string url)
        {
            try { using (Process.Start(new ProcessStartInfo(url) { UseShellExecute = true })) { } }
            catch (Exception e)
            {
                Log.W("Browser predefinito non avviato: " + e.Message);
                Ui.Message("Apri questo indirizzo nel browser:\n\n" + url, false);
            }
        }
    }
}
