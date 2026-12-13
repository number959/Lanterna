// STARNET Launcher - utilita': registro, JSON, INI, file, impronte.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Starnet
{
    static class Log
    {
        static readonly object L = new object();
        public static string FilePath;

        public static void W(string fmt, params object[] a)
        {
            string msg = a.Length > 0 ? string.Format(CultureInfo.InvariantCulture, fmt, a) : fmt;
            string line = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) + "  " + msg;
            lock (L)
            {
                if (!App.IsWindows || (App.Opt != null && App.Opt.Verbose))
                {
                    try { Console.Error.WriteLine(line); } catch { }
                }
                if (FilePath == null) return;
                try
                {
                    var fi = new FileInfo(FilePath);
                    if (fi.Exists && fi.Length > 512 * 1024)
                    {
                        File.Copy(FilePath, FilePath + ".old", true);
                        File.Delete(FilePath);
                    }
                    File.AppendAllText(FilePath, line + "\r\n", new UTF8Encoding(false));
                }
                catch { }
            }
        }
    }

    /// <summary>JSON minimo e prevedibile (uguale su .NET Framework e Mono).</summary>
    static class Json
    {
        public static object Parse(string s)
        {
            int i = 0;
            object v = Val(s, ref i);
            Ws(s, ref i);
            if (i != s.Length) throw Err(i);
            return v;
        }

        static void Ws(string s, ref int i)
        {
            while (i < s.Length && (s[i] == ' ' || s[i] == '\t' || s[i] == '\r' || s[i] == '\n' || s[i] == (char)0xFEFF)) i++;
        }

        static object Val(string s, ref int i)
        {
            Ws(s, ref i);
            if (i >= s.Length) throw Err(i);
            char c = s[i];
            if (c == '{')
            {
                i++;
                var d = new Dictionary<string, object>(StringComparer.Ordinal);
                Ws(s, ref i);
                if (i < s.Length && s[i] == '}') { i++; return d; }
                while (true)
                {
                    Ws(s, ref i);
                    if (i >= s.Length || s[i] != '"') throw Err(i);
                    string k = Str(s, ref i);
                    Ws(s, ref i);
                    if (i >= s.Length || s[i] != ':') throw Err(i);
                    i++;
                    d[k] = Val(s, ref i);
                    Ws(s, ref i);
                    if (i >= s.Length) throw Err(i);
                    if (s[i] == ',') { i++; continue; }
                    if (s[i] == '}') { i++; return d; }
                    throw Err(i);
                }
            }
            if (c == '[')
            {
                i++;
                var l = new List<object>();
                Ws(s, ref i);
                if (i < s.Length && s[i] == ']') { i++; return l; }
                while (true)
                {
                    l.Add(Val(s, ref i));
                    Ws(s, ref i);
                    if (i >= s.Length) throw Err(i);
                    if (s[i] == ',') { i++; continue; }
                    if (s[i] == ']') { i++; return l; }
                    throw Err(i);
                }
            }
            if (c == '"') return Str(s, ref i);
            if (Lit(s, i, "true")) { i += 4; return true; }
            if (Lit(s, i, "false")) { i += 5; return false; }
            if (Lit(s, i, "null")) { i += 4; return null; }
            int st = i;
            if (c == '-') i++;
            while (i < s.Length && (char.IsDigit(s[i]) || s[i] == '.' || s[i] == 'e' || s[i] == 'E' || s[i] == '+' || s[i] == '-')) i++;
            string num = s.Substring(st, i - st);
            long lv;
            if (long.TryParse(num, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out lv)) return lv;
            double dv;
            if (num.Length > 0 && double.TryParse(num, NumberStyles.Float, CultureInfo.InvariantCulture, out dv)) return dv;
            throw Err(st);
        }

        static bool Lit(string s, int i, string w)
        {
            return s.Length - i >= w.Length && string.CompareOrdinal(s, i, w, 0, w.Length) == 0;
        }

        static string Str(string s, ref int i)
        {
            i++;
            var sb = new StringBuilder();
            while (i < s.Length)
            {
                char c = s[i++];
                if (c == '"') return sb.ToString();
                if (c != '\\') { sb.Append(c); continue; }
                if (i >= s.Length) break;
                char e = s[i++];
                switch (e)
                {
                    case '"': sb.Append('"'); break;
                    case '\\': sb.Append('\\'); break;
                    case '/': sb.Append('/'); break;
                    case 'b': sb.Append('\b'); break;
                    case 'f': sb.Append('\f'); break;
                    case 'n': sb.Append('\n'); break;
                    case 'r': sb.Append('\r'); break;
                    case 't': sb.Append('\t'); break;
                    case 'u':
                        if (i + 4 > s.Length) throw Err(i);
                        sb.Append((char)int.Parse(s.Substring(i, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture));
                        i += 4;
                        break;
                    default: throw Err(i);
                }
            }
            throw Err(i);
        }

        static Exception Err(int i) { return new FormatException("JSON non valido (posizione " + i + ")"); }

        public static string Ser(object o)
        {
            var sb = new StringBuilder();
            W(sb, o);
            return sb.ToString();
        }

        static void W(StringBuilder sb, object o)
        {
            if (o == null) { sb.Append("null"); return; }
            var str = o as string;
            if (str != null) { Q(sb, str); return; }
            if (o is bool) { sb.Append((bool)o ? "true" : "false"); return; }
            if (o is int || o is long || o is short || o is byte || o is uint || o is ulong)
            {
                sb.Append(Convert.ToString(o, CultureInfo.InvariantCulture));
                return;
            }
            if (o is double || o is float || o is decimal)
            {
                double d = Convert.ToDouble(o, CultureInfo.InvariantCulture);
                if (double.IsNaN(d) || double.IsInfinity(d)) sb.Append("null");
                else sb.Append(d.ToString("R", CultureInfo.InvariantCulture));
                return;
            }
            if (o is DateTime)
            {
                Q(sb, ((DateTime)o).ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture));
                return;
            }
            var dict = o as IDictionary;
            if (dict != null)
            {
                sb.Append('{');
                bool first = true;
                foreach (DictionaryEntry e in dict)
                {
                    if (!first) sb.Append(',');
                    first = false;
                    Q(sb, Convert.ToString(e.Key, CultureInfo.InvariantCulture));
                    sb.Append(':');
                    W(sb, e.Value);
                }
                sb.Append('}');
                return;
            }
            var en = o as IEnumerable;
            if (en != null)
            {
                sb.Append('[');
                bool first = true;
                foreach (var x in en)
                {
                    if (!first) sb.Append(',');
                    first = false;
                    W(sb, x);
                }
                sb.Append(']');
                return;
            }
            Q(sb, Convert.ToString(o, CultureInfo.InvariantCulture));
        }

        static void Q(StringBuilder sb, string s)
        {
            sb.Append('"');
            foreach (char c in s)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20 || c == '<' || c == '>' || c == '&' || c == (char)0x2028 || c == (char)0x2029)
                            sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                        else sb.Append(c);
                        break;
                }
            }
            sb.Append('"');
        }

        // ---- lettura comoda
        public static Dictionary<string, object> Obj(object o) { return o as Dictionary<string, object>; }

        public static List<object> Arr(object o) { return o as List<object> ?? new List<object>(); }

        public static string S(object d, string k)
        {
            var x = d as Dictionary<string, object>;
            object v;
            if (x == null || !x.TryGetValue(k, out v) || v == null) return null;
            return Convert.ToString(v, CultureInfo.InvariantCulture);
        }

        public static long I(object d, string k, long def)
        {
            var x = d as Dictionary<string, object>;
            object v;
            if (x == null || !x.TryGetValue(k, out v) || v == null) return def;
            try { return Convert.ToInt64(v, CultureInfo.InvariantCulture); } catch { return def; }
        }

        public static bool B(object d, string k)
        {
            var x = d as Dictionary<string, object>;
            object v;
            return x != null && x.TryGetValue(k, out v) && v is bool && (bool)v;
        }
    }

    /// <summary>File INI come li legge Windows (GetPrivateProfileString): vale la PRIMA occorrenza di una chiave.
    /// Conserva anche tutte le occorrenze, nell'ordine, per i casi in cui servono.</summary>
    class Ini
    {
        readonly Dictionary<string, Dictionary<string, List<string>>> sec =
            new Dictionary<string, Dictionary<string, List<string>>>(StringComparer.OrdinalIgnoreCase);

        public static Ini Load(string path)
        {
            return Parse(Text.ReadAuto(File.ReadAllBytes(path)));
        }

        public static Ini Parse(string t)
        {
            var ini = new Ini();
            Dictionary<string, List<string>> cur = null;
            foreach (var raw in t.Split('\n'))
            {
                string line = raw.Trim();
                if (line.Length == 0 || line[0] == ';' || line[0] == '#') continue;
                if (line[0] == '[')
                {
                    int e = line.IndexOf(']');
                    string name = (e > 0 ? line.Substring(1, e - 1) : line.Substring(1)).Trim();
                    if (!ini.sec.TryGetValue(name, out cur))
                    {
                        cur = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
                        ini.sec[name] = cur;
                    }
                    continue;
                }
                int eq = line.IndexOf('=');
                if (eq <= 0 || cur == null) continue;
                string k = line.Substring(0, eq).Trim();
                string v = line.Substring(eq + 1).Trim();
                List<string> l;
                if (!cur.TryGetValue(k, out l)) { l = new List<string>(); cur[k] = l; }
                l.Add(v);
            }
            return ini;
        }

        public string Get(string section, string key)
        {
            Dictionary<string, List<string>> d;
            List<string> l;
            if (sec.TryGetValue(section, out d) && d.TryGetValue(key, out l) && l.Count > 0) return l[0];
            return null;
        }

        public List<string> All(string section, string key)
        {
            Dictionary<string, List<string>> d;
            List<string> l;
            if (sec.TryGetValue(section, out d) && d.TryGetValue(key, out l)) return l;
            return new List<string>();
        }

        public bool Has(string section) { return sec.ContainsKey(section); }
    }

    static class Text
    {
        static Encoding ansi;

        public static Encoding Ansi
        {
            get
            {
                if (ansi != null) return ansi;
                try { ansi = Encoding.GetEncoding(1252); }
                catch { ansi = Encoding.GetEncoding("iso-8859-1"); }
                return ansi;
            }
        }

        /// <summary>Decodifica riconoscendo BOM UTF-8/UTF-16 e UTF-16 senza BOM; altrimenti UTF-8 o ANSI.</summary>
        public static string ReadAuto(byte[] b)
        {
            if (b.Length >= 2 && b[0] == 0xFF && b[1] == 0xFE) return Encoding.Unicode.GetString(b, 2, b.Length - 2);
            if (b.Length >= 2 && b[0] == 0xFE && b[1] == 0xFF) return Encoding.BigEndianUnicode.GetString(b, 2, b.Length - 2);
            if (b.Length >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF) return Encoding.UTF8.GetString(b, 3, b.Length - 3);
            if (b.Length >= 4 && b[1] == 0 && b[3] == 0 && b[0] != 0) return Encoding.Unicode.GetString(b);
            try { return new UTF8Encoding(false, true).GetString(b); }
            catch (DecoderFallbackException) { return Ansi.GetString(b); }
        }

        public static string NormVer(string v)
        {
            if (v == null) return "";
            return Regex.Replace(v.Trim().ToLowerInvariant(), @"\s+", " ");
        }
    }

    static class Fs
    {
        public static string Q(string s) { return "\"" + s + "\""; }

        /// <summary>Trova un file ignorando maiuscole/minuscole (su Windows e' gia' cosi', su Linux serve per i test).</summary>
        public static string FindCI(string dir, string name)
        {
            string p = Path.Combine(dir, name);
            if (File.Exists(p) || Directory.Exists(p) || App.IsWindows) return p;
            try
            {
                foreach (var e in Directory.GetFileSystemEntries(dir))
                    if (string.Equals(Path.GetFileName(e), name, StringComparison.OrdinalIgnoreCase)) return e;
            }
            catch { }
            return p;
        }

        /// <summary>Percorso relativo stile Windows ("App\X\y.exe") reso nel formato del sistema, con controllo anti-uscita.</summary>
        public static string Sub(string root, string rel)
        {
            if (rel == null) throw new ArgumentException("percorso mancante");
            rel = rel.Replace("<ROOT>", "").Replace('\\', '/').Trim('/');
            string cur = root;
            if (rel.Length > 0)
            {
                foreach (var part in rel.Split('/'))
                {
                    if (part.Length == 0 || part == ".") continue;
                    if (part == ".." || part.IndexOf(':') >= 0) throw new ArgumentException("percorso non valido: " + rel);
                    cur = FindCI(cur, part);
                }
            }
            string full = Path.GetFullPath(cur);
            string r = Path.GetFullPath(root);
            if (!(full.Equals(r, StringComparison.OrdinalIgnoreCase) ||
                  full.StartsWith(r.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)))
                throw new ArgumentException("percorso fuori dalla cartella: " + rel);
            return full;
        }

        public static void Delete(string p)
        {
            if (p == null) return;
            if (File.Exists(p))
            {
                try { File.SetAttributes(p, FileAttributes.Normal); } catch { }
                File.Delete(p);
                return;
            }
            if (!Directory.Exists(p)) return;
            var di = new DirectoryInfo(p);
            if ((di.Attributes & FileAttributes.ReparsePoint) != 0) { di.Delete(); return; }
            foreach (var f in di.GetFiles())
            {
                try { f.Attributes = FileAttributes.Normal; } catch { }
                f.Delete();
            }
            foreach (var d in di.GetDirectories()) Delete(d.FullName);
            try { di.Attributes = FileAttributes.Directory; } catch { }
            di.Delete(false);
        }

        public static bool TryDelete(string p)
        {
            try { Delete(p); return true; }
            catch (Exception e) { Log.W("Non riesco a cancellare {0}: {1}", p, e.Message); return false; }
        }

        /// <summary>Sposta il contenuto di src dentro dst. Se overwrite=false i file gia' presenti in dst restano (vince dst).</summary>
        public static void Merge(string src, string dst, bool overwrite)
        {
            Directory.CreateDirectory(dst);
            foreach (var f in Directory.GetFiles(src))
            {
                string t = Path.Combine(dst, Path.GetFileName(f));
                if (File.Exists(t))
                {
                    if (!overwrite) continue;
                    Delete(t);
                }
                else if (Directory.Exists(t)) continue;
                File.Move(f, t);
            }
            foreach (var d in Directory.GetDirectories(src))
            {
                string t = Path.Combine(dst, Path.GetFileName(d));
                if (File.Exists(t)) continue;
                if (!Directory.Exists(t)) Directory.Move(d, t);
                else Merge(d, t, overwrite);
            }
        }

        public static void EnsureMarker(string dir, string name)
        {
            try
            {
                if (!Directory.Exists(dir)) return;
                string p = Path.Combine(dir, name);
                if (!File.Exists(p)) File.WriteAllBytes(p, new byte[0]);
                if (App.IsWindows) File.SetAttributes(p, File.GetAttributes(p) | FileAttributes.Hidden);
            }
            catch (Exception e) { Log.W("Marcatore {0} non creato in {1}: {2}", name, dir, e.Message); }
        }

        public static bool WildMatch(string name, string pattern)
        {
            string rx = "^" + Regex.Escape(pattern).Replace("\\*", ".*").Replace("\\?", ".") + "$";
            return Regex.IsMatch(name, rx, RegexOptions.IgnoreCase);
        }

        /// <summary>File che corrispondono a un percorso relativo con caratteri jolly nell'ultima parte.</summary>
        public static List<string> Glob(string root, string relPattern)
        {
            var res = new List<string>();
            string norm = relPattern.Replace('/', '\\').Trim('\\');
            int k = norm.LastIndexOf('\\');
            string dirRel = k >= 0 ? norm.Substring(0, k) : "";
            string pat = k >= 0 ? norm.Substring(k + 1) : norm;
            string dir;
            try { dir = Sub(root, dirRel); } catch { return res; }
            if (!Directory.Exists(dir)) return res;
            if (pat.IndexOf('*') < 0 && pat.IndexOf('?') < 0)
            {
                string p = FindCI(dir, pat);
                if (File.Exists(p)) res.Add(p);
                return res;
            }
            foreach (var f in Directory.GetFiles(dir))
                if (WildMatch(Path.GetFileName(f), pat)) res.Add(f);
            return res;
        }

        public static string RelOf(string root, string full)
        {
            string r = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            string f = Path.GetFullPath(full);
            return f.StartsWith(r, StringComparison.OrdinalIgnoreCase) ? f.Substring(r.Length) : f;
        }
    }

    static class Hash
    {
        public static HashAlgorithm Sha256()
        {
            try { return new SHA256CryptoServiceProvider(); }
            catch { return SHA256.Create(); }
        }

        public static HashAlgorithm Md5()
        {
            try { return new MD5CryptoServiceProvider(); }
            catch { return null; }   // criteri FIPS: MD5 non disponibile
        }

        public static string Hex(byte[] b)
        {
            var sb = new StringBuilder(b.Length * 2);
            foreach (var x in b) sb.Append(x.ToString("x2", CultureInfo.InvariantCulture));
            return sb.ToString();
        }

        public static string OfFile(string path, HashAlgorithm h)
        {
            using (h)
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 16))
                return Hex(h.ComputeHash(fs));
        }

        public static bool SameText(string a, string b)
        {
            if (a == null || b == null || a.Length != b.Length) return false;
            int diff = 0;
            for (int i = 0; i < a.Length; i++) diff |= char.ToLowerInvariant(a[i]) ^ char.ToLowerInvariant(b[i]);
            return diff == 0;
        }
    }
}
