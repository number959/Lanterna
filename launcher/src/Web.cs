// STARNET Launcher - server HTTP locale (solo 127.0.0.1) e canale eventi per l'interfaccia.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace Starnet
{
    class Req
    {
        public string Method, Target, Path, Query;
        public readonly Dictionary<string, string> H = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        public readonly Dictionary<string, string> Q = new Dictionary<string, string>(StringComparer.Ordinal);
        public byte[] Body;

        public string Header(string k)
        {
            string v;
            return H.TryGetValue(k, out v) ? v : null;
        }

        public string Arg(string k)
        {
            string v;
            return Q.TryGetValue(k, out v) ? v : null;
        }
    }

    static class Web
    {
        static TcpListener listener;
        const string Csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
                           "font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

        public static int Start(int port)
        {
            listener = new TcpListener(IPAddress.Loopback, port);
            listener.Start(64);
            var t = new Thread(AcceptLoop) { IsBackground = true, Name = "accetta" };
            t.Start();
            return ((IPEndPoint)listener.LocalEndpoint).Port;
        }

        public static void Stop()
        {
            try { if (listener != null) listener.Stop(); } catch { }
        }

        static void AcceptLoop()
        {
            while (!App.Quitting)
            {
                TcpClient c;
                try { c = listener.AcceptTcpClient(); }
                catch (Exception e)
                {
                    if (App.Quitting) return;
                    Log.W("accetta: " + e.Message);
                    Thread.Sleep(200);
                    continue;
                }
                var t = new Thread(() => Handle(c)) { IsBackground = true, Name = "http" };
                t.Start();
            }
        }

        static void Handle(TcpClient c)
        {
            using (c)
            {
                try
                {
                    c.NoDelay = true;
                    c.ReceiveTimeout = 15000;
                    c.SendTimeout = 30000;
                    var s = c.GetStream();
                    var r = Read(s);
                    if (r == null) return;
                    Route(r, s, c);
                }
                catch (Exception e)
                {
                    if (!(e is IOException || e is SocketException || e is ObjectDisposedException))
                        Log.W("http: " + e);
                }
            }
        }

        static Req Read(NetworkStream s)
        {
            var buf = new byte[32768];
            int len = 0, end = -1;
            while (end < 0)
            {
                if (len == buf.Length) return null;
                int n = s.Read(buf, len, buf.Length - len);
                if (n <= 0) return null;
                len += n;
                for (int i = Math.Max(0, len - n - 3); i + 3 < len; i++)
                    if (buf[i] == 13 && buf[i + 1] == 10 && buf[i + 2] == 13 && buf[i + 3] == 10) { end = i; break; }
            }
            string head = Encoding.ASCII.GetString(buf, 0, end);
            var lines = head.Split(new[] { "\r\n" }, StringSplitOptions.None);
            var rl = lines[0].Split(' ');
            if (rl.Length != 3 || !rl[2].StartsWith("HTTP/1.", StringComparison.Ordinal)) return null;
            var r = new Req { Method = rl[0], Target = rl[1] };
            for (int i = 1; i < lines.Length; i++)
            {
                int k = lines[i].IndexOf(':');
                if (k > 0) r.H[lines[i].Substring(0, k).Trim()] = lines[i].Substring(k + 1).Trim();
            }
            int q = r.Target.IndexOf('?');
            r.Path = q >= 0 ? r.Target.Substring(0, q) : r.Target;
            r.Query = q >= 0 ? r.Target.Substring(q + 1) : "";
            foreach (var part in r.Query.Split('&'))
            {
                if (part.Length == 0) continue;
                int e = part.IndexOf('=');
                try
                {
                    string k = Uri.UnescapeDataString((e >= 0 ? part.Substring(0, e) : part).Replace('+', ' '));
                    string v = e >= 0 ? Uri.UnescapeDataString(part.Substring(e + 1).Replace('+', ' ')) : "";
                    r.Q[k] = v;
                }
                catch { return null; }
            }
            if (r.Header("Transfer-Encoding") != null) return null;
            int cl = 0;
            string cls = r.Header("Content-Length");
            if (cls != null && (!int.TryParse(cls, NumberStyles.None, CultureInfo.InvariantCulture, out cl) || cl > 1048576)) return null;
            var body = new byte[cl];
            int have = Math.Min(cl, len - (end + 4));
            Buffer.BlockCopy(buf, end + 4, body, 0, have);
            while (have < cl)
            {
                int n = s.Read(body, have, cl - have);
                if (n <= 0) return null;
                have += n;
            }
            r.Body = body;
            return r;
        }

        public static void Send(Stream s, int code, string type, byte[] body)
        {
            var sb = new StringBuilder();
            sb.Append("HTTP/1.1 ").Append(code.ToString(CultureInfo.InvariantCulture)).Append(' ').Append(Reason(code)).Append("\r\n");
            sb.Append("Content-Type: ").Append(type).Append("\r\n");
            sb.Append("Content-Length: ").Append(body.Length.ToString(CultureInfo.InvariantCulture)).Append("\r\n");
            sb.Append("Cache-Control: no-store\r\n");
            sb.Append("X-Content-Type-Options: nosniff\r\n");
            sb.Append("X-Frame-Options: DENY\r\n");
            sb.Append("Referrer-Policy: no-referrer\r\n");
            sb.Append("Cross-Origin-Resource-Policy: same-origin\r\n");
            sb.Append("Content-Security-Policy: ").Append(Csp).Append("\r\n");
            sb.Append("Connection: close\r\n\r\n");
            var h = Encoding.ASCII.GetBytes(sb.ToString());
            s.Write(h, 0, h.Length);
            if (body.Length > 0) s.Write(body, 0, body.Length);
            s.Flush();
        }

        static string Reason(int c)
        {
            switch (c)
            {
                case 200: return "OK";
                case 400: return "Bad Request";
                case 403: return "Forbidden";
                case 404: return "Not Found";
                case 405: return "Method Not Allowed";
                case 409: return "Conflict";
                case 421: return "Misdirected Request";
                case 500: return "Internal Server Error";
                default: return "Status";
            }
        }

        static byte[] U(string s) { return Encoding.UTF8.GetBytes(s); }

        static void SendJson(Stream s, int code, object o)
        {
            Send(s, code, "application/json; charset=utf-8", U(Json.Ser(o)));
        }

        static void Fail(Stream s, int code, string msg)
        {
            SendJson(s, code, new Dictionary<string, object> { { "ok", false }, { "errore", msg } });
        }

        static void Route(Req r, NetworkStream s, TcpClient c)
        {
            string p = App.Port.ToString(CultureInfo.InvariantCulture);
            // Protezione da "DNS rebinding": accetto solo richieste dirette a questo indirizzo.
            string host = r.Header("Host");
            if (host != "127.0.0.1:" + p && host != "localhost:" + p) { Fail(s, 421, "Host non valido"); return; }
            if (r.Method != "GET" && r.Method != "POST") { Fail(s, 405, "Metodo non ammesso"); return; }
            string origin = r.Header("Origin");
            if (origin != null && origin != "http://127.0.0.1:" + p && origin != "http://localhost:" + p) { Fail(s, 403, "Origine non ammessa"); return; }
            string site = r.Header("Sec-Fetch-Site");
            if (site != null && site != "same-origin" && site != "none") { Fail(s, 403, "Richiesta da un altro sito"); return; }

            string path;
            try { path = Uri.UnescapeDataString(r.Path); }
            catch { Fail(s, 400, "Percorso non valido"); return; }

            if (path.StartsWith("/api/", StringComparison.Ordinal))
            {
                if (path == "/api/eventi")
                {
                    if (r.Method != "GET" || !Hash.SameText(r.Arg("k"), App.Token)) { Fail(s, 403, "Accesso negato"); return; }
                    Hub.Serve(c, s);
                    return;
                }
                if (path == "/api/icona")
                {
                    Api.Icon(r, s);
                    return;
                }
                if (!Hash.SameText(r.Header("X-Starnet"), App.Token)) { Fail(s, 403, "Accesso negato"); return; }
                Dictionary<string, object> body = null;
                if (r.Method == "POST")
                {
                    string ct = r.Header("Content-Type") ?? "";
                    if (!ct.StartsWith("application/json", StringComparison.OrdinalIgnoreCase)) { Fail(s, 400, "Formato non valido"); return; }
                    try { body = Json.Obj(Json.Parse(Encoding.UTF8.GetString(r.Body))) ?? new Dictionary<string, object>(); }
                    catch { Fail(s, 400, "JSON non valido"); return; }
                }
                object res;
                try { res = Api.Call(r.Method, path, body); }
                catch (Exception e)
                {
                    Log.W("api {0}: {1}", path, e);
                    Fail(s, 500, e.Message);
                    return;
                }
                if (res == null) { Fail(s, 404, "Funzione inesistente"); return; }
                SendJson(s, 200, res);
                return;
            }
            if (r.Method != "GET") { Fail(s, 405, "Metodo non ammesso"); return; }
            Static(s, path);
        }

        static readonly Dictionary<string, string> Types = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" }, { ".css", "text/css; charset=utf-8" },
            { ".js", "text/javascript; charset=utf-8" }, { ".json", "application/json; charset=utf-8" },
            { ".svg", "image/svg+xml" }, { ".png", "image/png" }, { ".ico", "image/x-icon" },
            { ".woff2", "font/woff2" }, { ".woff", "font/woff" }, { ".ttf", "font/ttf" }, { ".txt", "text/plain; charset=utf-8" },
        };

        static void Static(Stream s, string path)
        {
            if (path == "/") path = "/index.html";
            string rel = path.TrimStart('/');
            bool ok = rel.Length > 0 && rel.Length < 200 && rel.IndexOf("..", StringComparison.Ordinal) < 0 && rel.IndexOf("//", StringComparison.Ordinal) < 0;
            foreach (char ch in rel)
                if (!(char.IsLetterOrDigit(ch) && ch < 128) && ch != '.' && ch != '-' && ch != '_' && ch != '/') ok = false;
            string type;
            if (!ok || !Types.TryGetValue(System.IO.Path.GetExtension(rel), out type)) { Send(s, 404, "text/plain; charset=utf-8", U("Non trovato")); return; }
            string full = System.IO.Path.GetFullPath(System.IO.Path.Combine(App.UiDir, rel.Replace('/', System.IO.Path.DirectorySeparatorChar)));
            if (!full.StartsWith(App.UiDir + System.IO.Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) || !File.Exists(full))
            {
                Send(s, 404, "text/plain; charset=utf-8", U("Non trovato"));
                return;
            }
            Send(s, 200, type, File.ReadAllBytes(full));
        }
    }

    /// <summary>Eventi verso le finestre aperte (Server-Sent Events). Serve anche a capire quando la finestra viene chiusa.</summary>
    static class Hub
    {
        class Client
        {
            public readonly Queue<string> Q = new Queue<string>();
            public readonly AutoResetEvent Ev = new AutoResetEvent(false);
        }

        static readonly List<Client> clients = new List<Client>();
        public static volatile bool EverConnected;

        public static int Count { get { lock (clients) return clients.Count; } }

        public static void Broadcast(string evt, object data)
        {
            string msg = "event: " + evt + "\ndata: " + Json.Ser(data) + "\n\n";
            lock (clients)
            {
                foreach (var c in clients)
                {
                    lock (c.Q) { if (c.Q.Count < 400) c.Q.Enqueue(msg); }
                    c.Ev.Set();
                }
            }
        }

        static void Write(Stream s, string t)
        {
            var b = Encoding.UTF8.GetBytes(t);
            s.Write(b, 0, b.Length);
            s.Flush();
        }

        public static void Serve(TcpClient tc, NetworkStream s)
        {
            Write(s, "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\nCache-Control: no-store\r\n" +
                     "X-Content-Type-Options: nosniff\r\nConnection: keep-alive\r\n\r\nretry: 1500\n\nevent: ciao\ndata: {}\n\n");
            var c = new Client();
            lock (clients) { clients.Add(c); EverConnected = true; }
            Log.W("Finestra collegata (aperte: {0})", Count);
            var sock = tc.Client;
            var last = Stopwatch.StartNew();
            try
            {
                while (!App.Quitting)
                {
                    c.Ev.WaitOne(1000);
                    string[] msgs;
                    lock (c.Q) { msgs = c.Q.ToArray(); c.Q.Clear(); }
                    foreach (var m in msgs) Write(s, m);
                    if (msgs.Length > 0) last.Restart();
                    else if (last.Elapsed.TotalSeconds >= 10) { Write(s, ": ping\n\n"); last.Restart(); }
                    if (sock.Poll(0, SelectMode.SelectRead) && sock.Available == 0) break;   // la finestra si e' chiusa
                }
            }
            catch (Exception) { }
            finally
            {
                lock (clients) clients.Remove(c);
                Log.W("Finestra scollegata (aperte: {0})", Count);
            }
        }
    }
}
