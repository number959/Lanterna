// Banco di prova senza rete: esegue il codice vero di STARNET.exe (Installer.InstallPaf, con estrazione,
// regole di installer.ini e sostituzione con ripristino) su un pacchetto .paf.exe gia' scaricato.
// Uso: mono banco_pa.exe <STARNET.exe> <radice penna> <cartella temporanea> <pacchetto.paf.exe> <AppID> [AppID con errore simulato]
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;

class Banco
{
    const BindingFlags BF = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static | BindingFlags.Instance;
    static Assembly A;

    static Type T(string n) { return A.GetType("Starnet." + n, true); }

    static void Set(string type, string field, object v) { T(type).GetField(field, BF).SetValue(null, v); }

    static int Main(string[] args)
    {
        A = Assembly.LoadFrom(args[0]);
        string root = args[1], tmp = args[2], paf = args[3], id = args[4];
        var o = new List<string> { "--radice", root, "--temp", tmp };
        if (args.Length > 5) { o.Add("--prova-errore"); o.Add(args[5]); }
        Set("App", "Opt", T("Options").GetMethod("Parse", BF).Invoke(null, new object[] { o.ToArray() }));
        Set("App", "Root", root);
        Set("App", "PaDir", Path.Combine(root, "PortableApps"));
        Set("App", "StarDir", Path.Combine(root, "STARNET"));
        Set("App", "DataDir", Path.Combine(Path.Combine(root, "STARNET"), "dati"));
        Set("App", "TempDir", tmp);
        Set("Log", "FilePath", Path.Combine(Path.Combine(Path.Combine(root, "STARNET"), "dati"), "launcher.log"));
        T("Catalog").GetMethod("Load", BF).Invoke(null, null);
        var item = Activator.CreateInstance(T("Item"), true);
        T("Item").GetField("Id", BF).SetValue(item, id);
        T("Item").GetField("Nome", BF).SetValue(item, id);
        var job = Activator.CreateInstance(T("Job"), true);
        T("Job").GetField("Tipo", BF).SetValue(job, "installazione");
        var p = new object[] { paf, item, job, null };
        try
        {
            var appId = T("Installer").GetMethod("InstallPaf", BF).Invoke(null, p);
            Console.WriteLine("OK " + appId + " " + p[3]);
            return 0;
        }
        catch (TargetInvocationException e)
        {
            Console.WriteLine("ERRORE " + e.InnerException.GetType().Name + ": " + e.InnerException.Message);
            return 1;
        }
    }
}
