package it.starnet.polaris;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayDeque;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * L'app: avvia l'agente, gli dice che cosa vede Android e mostra la sua pagina. Tutto quello che può fermarsi ad aspettare (Wi-Fi, file,
 * agente) sta su altri fili. Se la pagina non arriva, una schermata dice perché.
 */
public final class Principale extends Activity implements Agente.Ascolto {
    /** La più vecchia che sa mostrare la pagina. */
    static final int WEBVIEW_MINIMA = 111;
    static final int ATTESA_MS = 15_000;
    private static final int PERMESSO = 1, SALVA = 2, SCEGLI = 3;
    private static final String NEGATA = "posizione-negata";

    private static Thread.UncaughtExceptionHandler diAndroid;

    private final Handler filo = new Handler(Looper.getMainLooper());
    /** Le letture del Wi-Fi e i file: un filo solo, così i messaggi partono nell'ordine giusto. */
    private final ScheduledThreadPoolExecutor lavoro = new ScheduledThreadPoolExecutor(1, r -> new Thread(r, "lavoro"),
            new ThreadPoolExecutor.DiscardPolicy()); // a app chiusa agente e reti possono ancora chiamare
    private final ArrayDeque<String> note = new ArrayDeque<>();
    private final ArrayDeque<Long> cadute = new ArrayDeque<>();
    private final Runnable troppoTempo = () -> mostraGuasto("La pagina di Polaris non si apre", "Sono passati " + ATTESA_MS / 1000 + " secondi.");

    private FrameLayout radice;
    private WebView pagina;
    private Guasto guasto;
    private AlertDialog avviso;
    private Agente agente;
    private Rete rete;
    private Wifi wifi;
    /** L'indirizzo dell'agente senza la chiave, che vale una volta sola: dopo basta il cookie. Vuoto finché non è pronto. */
    private volatile String origine = "";
    private boolean aperta, visibile, daRicaricare;
    private boolean spiegabile;
    private long chiesta;
    private ValueCallback<Uri[]> scelta;
    private volatile boolean salvataggio;

    // Solo sul filo «lavoro».
    private ScheduledFuture<?> battito, attesa;
    private int ogniMs;
    private String ultimaRete = "", ultimoWifi = "";
    private volatile String ultimoStato = "";

    private final BroadcastReceiver novita = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            if (WifiManager.SCAN_RESULTS_AVAILABLE_ACTION.equals(i.getAction())) {
                boolean fresche = i.getBooleanExtra(WifiManager.EXTRA_RESULTS_UPDATED, false);
                esegui(() -> agente.manda(wifi.reti(fresche)));
            }
            cambiato();
        }
    };

    @Override
    protected void onCreate(Bundle stato) {
        super.onCreate(stato);
        radice = new FrameLayout(this);
        radice.setBackgroundColor(getColor(R.color.notte));
        radice.setOnApplyWindowInsetsListener(Principale::bordi);
        setContentView(radice);
        if (Build.VERSION.SDK_INT >= 33) Dal33.indietro(this, this::indietro);

        String caduta = leggiCaduta(caduta());
        ricordaCadute();
        if (caduta != null) {
            mostraGuasto("Polaris si è chiusa per un errore", caduta);
            return;
        }
        PackageInfo w = WebView.getCurrentWebViewPackage();
        int versione = w == null ? 0 : Dati.versioneWebView(WebSettings.getDefaultUserAgent(this));
        if (w == null || versione > 0 && versione < WEBVIEW_MINIMA) {
            mostraGuasto(w == null ? "Manca «Android System WebView»" : "«Android System WebView» è troppo vecchia",
                    "Serve la versione " + WEBVIEW_MINIMA + " o una più nuova.");
            return;
        }
        wifi = new Wifi(this);
        apri();
        IntentFilter f = new IntentFilter(WifiManager.SCAN_RESULTS_AVAILABLE_ACTION);
        f.addAction(WifiManager.NETWORK_STATE_CHANGED_ACTION);
        f.addAction(WifiManager.WIFI_STATE_CHANGED_ACTION);
        f.addAction(LocationManager.MODE_CHANGED_ACTION);
        registerReceiver(novita, f, Build.VERSION.SDK_INT >= 33 ? Context.RECEIVER_NOT_EXPORTED : 0);
        rete = new Rete(this, this::cambiato);
        Map<String, String> ambiente = new HashMap<>();
        ambiente.put("TZ", TimeZone.getDefault().getID());
        ambiente.put("TMPDIR", getCacheDir().getPath());
        ambiente.put("HOME", getFilesDir().getPath());
        ambiente.put("SSL_CERT_DIR", "/apex/com.android.conscrypt/cacerts:/system/etc/security/cacerts");
        agente = new Agente(getApplicationInfo().nativeLibraryDir + "/libpolaris.so", getFilesDir(), ambiente, this);
        rete.ascolta();
        agente.parti();
    }

    @Override
    protected void onStart() {
        super.onStart();
        visibile = true;
        if (agente == null) return;
        pagina.onResume();
        if (!aperta && guasto == null) filo.postDelayed(troppoTempo, ATTESA_MS);
        if (daRicaricare) ricarica();
        agente.davanti(true);
        agente.manda(sfondo(false));
        esegui(this::batti); // rilegge subito: nelle impostazioni possono essere cambiati permesso, posizione e Wi-Fi
    }

    @Override
    protected void onStop() {
        super.onStop();
        visibile = false;
        if (agente == null) return;
        filo.removeCallbacks(troppoTempo);
        pagina.onPause();
        agente.manda(sfondo(true));
        agente.davanti(false);
        esegui(this::batti);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        chiudiAvviso();
        filo.removeCallbacksAndMessages(null);
        if (agente != null) {
            unregisterReceiver(novita);
            rete.chiudi();
            agente.chiudi();
            chiudiPagina();
        }
        // Chi sta salvando un file finisce.
        lavoro.shutdown();
    }

    private static JSONObject sfondo(boolean si) {
        return Dati.oggetto("tipo", "sfondo", "si", si);
    }

    // ---- L'agente (chiamate dal suo filo)

    @Override
    public void partito() {
        esegui(() -> {
            ogniMs = 0;
            ultimaRete = ultimoWifi = "";
            batti();
            agente.manda(Dati.oggetto("tipo", "telefono", "modello", Dati.modello(Build.MANUFACTURER, Build.MODEL),
                    "android", Build.VERSION.RELEASE, "api", Build.VERSION.SDK_INT));
            aggiorna();
        });
        // Android dice le reti che ci sono poco dopo che gliele si chiede: la prima lettura può essere vuota.
        cambiato();
    }

    @Override
    public void messaggio(JSONObject m) {
        switch (m.optString("tipo")) {
            case "pronto":
                String indirizzo = m.optString("indirizzo");
                runOnUiThread(() -> carica(indirizzo));
                break;
            case "cerca":
                int id = m.optInt("id");
                esegui(() -> cerca(id));
                break;
            case "salute":
                int quale = m.optInt("id");
                // Su un filo suo: lo spazio può farsi aspettare, e intanto il Wi-Fi si deve leggere.
                new Thread(() -> agente.manda(new Salute(this).messaggio(quale)), "salute").start();
                break;
            case "guarda":
                int ogni = m.optInt("ogniMs");
                esegui(() -> {
                    ogniMs = ogni;
                    batti();
                });
                break;
            default:
        }
    }

    @Override
    public void caduto(String dettagli) {
        scriviCaduta(daDire(), dettagli("Il motore di Polaris si è fermato", dettagli));
        annota("il motore si è fermato. " + dettagli);
    }

    @Override
    public void guasto(String titolo, String dettagli) {
        daDire().delete(); // lo dice già la schermata
        runOnUiThread(() -> mostraGuasto(titolo, dettagli));
    }

    // ---- Filo «lavoro»

    /** Un errore non deve fermare le letture dopo: si annota per la schermata dei dettagli. */
    private void esegui(Runnable r) {
        lavoro.execute(sicuro(r));
    }

    private Runnable sicuro(Runnable r) {
        return () -> {
            try {
                r.run();
            } catch (RuntimeException e) {
                Log.e("Polaris", "lettura non riuscita", e);
                annota(e.toString());
            }
        };
    }

    /** Qualcosa è cambiato, da qualunque filo: i cambi arrivano a gruppi, se ne manda uno ogni 100 ms. */
    private void cambiato() {
        esegui(() -> {
            if (attesa == null || attesa.isDone()) attesa = lavoro.schedule(sicuro(this::aggiorna), 100, TimeUnit.MILLISECONDS);
        });
    }

    private void aggiorna() {
        JSONObject r = rete.messaggio();
        if (!r.toString().equals(ultimaRete)) {
            ultimaRete = r.toString();
            agente.manda(r);
        }
        JSONObject w = wifi.messaggio();
        if (!w.toString().equals(ultimoWifi)) {
            ultimoWifi = w.toString();
            agente.manda(w);
        }
        String s = stato();
        if (!s.equals(ultimoStato)) {
            ultimoStato = s;
            runOnUiThread(() -> evento("new Event('polaris-telefono')"));
        }
    }

    /**
     * Le letture del Wi-Fi, solo con l'app davanti: tutte, al ritmo chiesto dall'agente, o ogni due secondi quelle cambiate. Del segnale e
     * della velocità Android non avvisa, e un'analisi direbbe quelli di quando ci si è collegati.
     */
    private void batti() {
        if (battito != null) battito.cancel(false);
        int ogni = ogniMs;
        battito = !visibile ? null : lavoro.scheduleWithFixedDelay(sicuro(() -> {
            if (ogni > 0) ultimoWifi = "";
            aggiorna();
        }), 0, ogni > 0 ? Math.max(ogni, 200) : 2000, TimeUnit.MILLISECONDS);
    }

    private void cerca(int id) {
        String perche = wifi.cerca();
        agente.manda(Dati.oggetto("tipo", "cercata", "id", id, "partita", perche == null, "perche", perche));
        // Se è partita l'elenco arriva alla fine; se no l'agente ha almeno quello di prima.
        if (perche != null) agente.manda(wifi.reti(false));
    }

    // ---- La pagina

    private void apri() {
        pagina = new WebView(this);
        pagina.setBackgroundColor(getColor(R.color.notte));
        WebSettings s = pagina.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        pagina.addJavascriptInterface(new Ponte(this), "PolarisTelefono");
        pagina.setWebViewClient(new Cliente());
        pagina.setWebChromeClient(new Cornice());
        radice.addView(pagina, 0);
    }

    private void chiudiPagina() {
        radice.removeView(pagina);
        pagina.destroy();
    }

    private void carica(String indirizzo) {
        if (isFinishing() || isDestroyed()) return;
        Uri u = Uri.parse(indirizzo);
        if (!"http".equals(u.getScheme()) || !"127.0.0.1".equals(u.getHost())) {
            annota("indirizzo inatteso dal motore: " + u.getScheme() + "://" + u.getHost());
            return;
        }
        origine = "http://" + u.getEncodedAuthority();
        aperta = false;
        filo.removeCallbacks(troppoTempo);
        if (visibile) filo.postDelayed(troppoTempo, ATTESA_MS);
        schermoAcceso(false); // chi misurava era la pagina di prima
        pagina.loadUrl(indirizzo);
        avvisa();
    }

    /** Il motore o la pagina sono ripartiti da capo: la pagina nuova non sa che un lavoro è andato perso. */
    private void avvisa() {
        String caduta = leggiCaduta(daDire());
        if (caduta == null) return;
        chiudiAvviso();
        avviso = new AlertDialog.Builder(this).setTitle("Polaris si è fermata ed è ripartita")
                .setMessage("Quello che stava facendo va rifatto. Se succede ancora, tocca «Copia i dettagli» e mandali a chi cura Polaris.")
                .setPositiveButton("Copia i dettagli", (d, quale) -> Guasto.copia(this, caduta)).setNegativeButton("Chiudi", null).show();
    }

    private void chiudiAvviso() {
        if (avviso != null) avviso.dismiss();
    }

    private void ricarica() {
        daRicaricare = false;
        if (!origine.isEmpty()) carica(origine + "/");
    }

    private boolean nostra(Uri u) {
        return !origine.isEmpty() && origine.equals(u.getScheme() + "://" + u.getEncodedAuthority());
    }

    /** onPageFinished arriva anche per una pagina vuota o di errore: vale solo se l'interfaccia ha disegnato qualcosa. */
    private void controlla(WebView v) {
        v.evaluateJavascript("!!document.querySelector('#root>*')", r -> {
            if (v != pagina || aperta) return;
            if (!"true".equals(r)) {
                filo.postDelayed(() -> {
                    if (v == pagina && !aperta) controlla(v);
                }, 500);
                return;
            }
            aperta = true;
            filo.removeCallbacks(troppoTempo);
            if (guasto != null) radice.removeView(guasto);
            guasto = null;
            // Quello che è cambiato mentre si apriva non è arrivato.
            evento("new Event('polaris-telefono')");
        });
    }

    private void evento(String js) {
        if (aperta) pagina.evaluateJavascript("window.dispatchEvent(" + js + ")", null);
    }

    private void indietro() {
        if (!aperta || guasto != null) {
            moveTaskToBack(true);
            return;
        }
        // Se la pagina è bloccata non risponde mai: il tasto deve funzionare lo stesso.
        Runnable esci = () -> moveTaskToBack(true);
        filo.postDelayed(esci, 700);
        pagina.evaluateJavascript("window.polarisIndietro?.()===true", r -> {
            filo.removeCallbacks(esci);
            if (!"true".equals(r)) esci.run();
        });
    }

    /** Fino ad Android 12; dopo c'è Dal33.indietro. */
    @Override
    public void onBackPressed() {
        indietro();
    }

    private final class Cliente extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (nostra(u)) return false;
            String s = String.valueOf(u.getScheme());
            if (s.equals("http") || s.equals("https")) avvia(new Intent(Intent.ACTION_VIEW, u));
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            String s = String.valueOf(r.getUrl().getScheme());
            if (!s.startsWith("http") || nostra(r.getUrl())) return null;
            return new WebResourceResponse("text/plain", "utf-8", 403, "Vietato", null, new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            controlla(v);
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) annota("pagina non aperta: " + e.getDescription());
        }

        @Override
        public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
            if (r.isForMainFrame()) annota("pagina non aperta: HTTP " + e.getStatusCode());
        }

        /** Il processo che disegna la pagina è morto, di solito per la memoria: se ne fa una nuova, senza chiudere l'app. */
        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            if (v != pagina) return true;
            annota(d.didCrash() ? "la pagina si è chiusa per un errore" : "Android ha chiuso la pagina per liberare memoria");
            chiudiPagina();
            aperta = false;
            apri();
            if (!visibile) { // in secondo piano è normale: si riapre quando l'app torna davanti
                daRicaricare = true;
            } else if (Dati.troppeCadute(cadute, SystemClock.elapsedRealtime())) {
                mostraGuasto("La pagina di Polaris continua a chiudersi", "Chiusa " + cadute.size() + " volte in pochi minuti.");
            } else {
                scriviCaduta(daDire(), dettagli("La pagina di Polaris si è chiusa", ""));
                ricarica();
            }
            return true;
        }
    }

    private final class Cornice extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> risposta, FileChooserParams p) {
            rispondi(null);
            scelta = risposta;
            // Tutti i file: Android non conosce il tipo di molte estensioni, e li mostrerebbe spenti.
            Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            if (!avviaPer(i, SCEGLI)) rispondi(null);
            return true;
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) annota("pagina: " + m.message() + " (riga " + m.lineNumber() + ")");
            return true;
        }
    }

    /** La pagina aspetta sempre una risposta: senza, il pulsante per scegliere un file smette di funzionare. */
    private void rispondi(Uri[] file) {
        if (scelta != null) scelta.onReceiveValue(file);
        scelta = null;
    }

    // ---- Quello che chiede la pagina (vedi Ponte)

    /** Da qualunque filo. */
    String stato() {
        String posizione = wifi.posizione();
        return Dati.oggetto("modello", Dati.modello(Build.MANUFACTURER, Build.MODEL), "android", Build.VERSION.RELEASE, "api", Build.VERSION.SDK_INT,
                "versione", versione(), "posizione", posizione, "chiedibile", !posizione.equals("precisa") && !ricordi().getBoolean(NEGATA, false),
                "posizioneAccesa", wifi.posizioneAccesa(), "rete", rete.misura(), "predefinita", rete.predefinita(), "misurata", rete.misurata()).toString();
    }

    private SharedPreferences ricordi() {
        return getSharedPreferences("guscio", MODE_PRIVATE);
    }

    private String versione() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException impossibile) {
            return "";
        }
    }

    void chiediPosizione() {
        spiegabile = shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION);
        chiesta = SystemClock.elapsedRealtime();
        requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, PERMESSO);
    }

    /**
     * Android non dice se un «no» è definitivo. Lo è se prima della risposta si poteva spiegare il motivo e dopo non più, oppure se la risposta è
     * arrivata subito, senza che la finestra si vedesse. Chi chiude la finestra toccando fuori potrà ancora rispondere.
     */
    @Override
    public void onRequestPermissionsResult(int codice, String[] permessi, int[] esiti) {
        if (codice != PERMESSO) return;
        boolean dopo = shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION);
        boolean subito = SystemClock.elapsedRealtime() - chiesta < 400;
        boolean negata = !wifi.posizione().equals("precisa") && !dopo && (spiegabile || subito);
        ricordi().edit().putBoolean(NEGATA, negata).apply();
        cambiato();
    }

    void impostazioni(String quale) {
        switch (String.valueOf(quale)) {
            case "posizione":
                avvia(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
                break;
            case "app":
                avvia(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
                break;
            case "wifi":
                avvia(new Intent(Settings.ACTION_WIFI_SETTINGS));
                break;
            case "spazio":
                pagina(Settings.ACTION_INTERNAL_STORAGE_SETTINGS);
                break;
            case "batteria":
                pagina(Intent.ACTION_POWER_USAGE_SUMMARY);
                break;
            case "sicurezza":
                pagina(Settings.ACTION_SECURITY_SETTINGS);
                break;
            case "sistema":
                pagina(Settings.ACTION_DEVICE_INFO_SETTINGS);
                break;
            default:
        }
    }

    /** Una pagina delle impostazioni; dove il produttore l'ha tolta si aprono tutte. */
    private void pagina(String quale) {
        if (!avvia(new Intent(quale))) avvia(new Intent(Settings.ACTION_SETTINGS));
    }

    private boolean avvia(Intent i) {
        try {
            startActivity(i);
            return true;
        } catch (ActivityNotFoundException nessuna) {
            return false;
        }
    }

    private boolean avviaPer(Intent i, int codice) {
        try {
            startActivityForResult(i, codice);
            return true;
        } catch (ActivityNotFoundException nessuna) {
            return false;
        }
    }

    /** Il contenuto aspetta in un file: mentre si sceglie dove salvarlo, Android può chiudere l'app. */
    private File daSalvare() {
        return new File(getCacheDir(), "da-salvare");
    }

    /** Sul filo della pagina, che può aspettare. */
    boolean salva(String nome, String tipo, String base64) {
        if (salvataggio) return false;
        try {
            Files.write(daSalvare().toPath(), Base64.getDecoder().decode(base64));
        } catch (IOException | IllegalArgumentException | NullPointerException e) {
            annota("salvataggio: " + e);
            return false;
        }
        salvataggio = true;
        String mime = String.valueOf(tipo).split(";", 2)[0].trim();
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(mime.contains("/") ? mime : "application/octet-stream").putExtra(Intent.EXTRA_TITLE, nome);
        runOnUiThread(() -> {
            if (!avviaPer(i, SALVA)) salvato("errore", "Su questo telefono manca l'app per scegliere dove salvare.");
        });
        return true;
    }

    private void salvato(String esito, String motivo) {
        salvataggio = false;
        daSalvare().delete();
        evento("new CustomEvent('polaris-salvato',{detail:" + Dati.oggetto("esito", esito, "motivo", motivo) + "})");
    }

    private void scrivi(Uri dove) {
        String motivo = "";
        try (OutputStream o = getContentResolver().openOutputStream(dove, "wt")) {
            if (o == null) throw new IOException("Android non apre il file");
            Files.copy(daSalvare().toPath(), o);
        } catch (IOException | RuntimeException e) {
            motivo = String.valueOf(e.getMessage());
            annota("salvataggio: " + e);
            try {
                // Meglio nessun file che uno a metà.
                DocumentsContract.deleteDocument(getContentResolver(), dove);
            } catch (IOException | RuntimeException resta) {
                Log.w("Polaris", "file incompleto rimasto", resta);
            }
        }
        String m = motivo;
        runOnUiThread(() -> salvato(m.isEmpty() ? "salvato" : "errore", m));
    }

    @Override
    protected void onActivityResult(int codice, int esito, Intent dati) {
        Uri u = esito == RESULT_OK && dati != null ? dati.getData() : null;
        if (codice == SCEGLI) rispondi(u == null ? null : new Uri[]{u});
        else if (codice == SALVA && u == null) salvato("annullato", "");
        else if (codice == SALVA) esegui(() -> scrivi(u));
    }

    void schermoAcceso(boolean si) {
        if (si) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @SuppressWarnings("deprecation")
    void tema(boolean scuro) {
        int colore = getColor(scuro ? R.color.notte : R.color.giorno);
        radice.setBackgroundColor(colore);
        // Da Android 15 le barre sono trasparenti e si vede lo sfondo; prima il colore è loro.
        getWindow().setStatusBarColor(colore);
        getWindow().setNavigationBarColor(colore);
        if (Build.VERSION.SDK_INT >= 30) Dal30.icone(getWindow(), !scuro);
        else getWindow().getDecorView().setSystemUiVisibility(scuro ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }

    @SuppressWarnings("deprecation")
    private static WindowInsets bordi(View v, WindowInsets w) {
        if (Build.VERSION.SDK_INT >= 30) return Dal30.bordi(v, w);
        v.setPadding(w.getSystemWindowInsetLeft(), w.getSystemWindowInsetTop(), w.getSystemWindowInsetRight(), w.getSystemWindowInsetBottom());
        return w.consumeSystemWindowInsets();
    }

    // ---- Quando qualcosa non va

    private void annota(String s) {
        synchronized (note) {
            if (note.size() == 12) note.poll();
            note.add(s.length() > 300 ? s.substring(0, 300) + "…" : s);
        }
    }

    /** Quello che serve a capire un guasto da lontano. */
    private String dettagli(String titolo, String dettagli) {
        PackageInfo w = WebView.getCurrentWebViewPackage();
        StringBuilder d = new StringBuilder("STARNET Polaris ").append(versione()).append('\n')
                .append(Dati.modello(Build.MANUFACTURER, Build.MODEL)).append(", Android ").append(Build.VERSION.RELEASE)
                .append(" (API ").append(Build.VERSION.SDK_INT).append(")\nWebView ").append(w == null ? "assente" : w.versionName + " (" + w.packageName + ")")
                .append("\n\n").append(titolo).append('\n').append(dettagli).append('\n');
        synchronized (note) {
            for (String n : note) d.append(n).append('\n');
        }
        if (agente != null) d.append("\nUltime righe del motore:\n").append(agente.ultimeRighe());
        return d.toString();
    }

    private void mostraGuasto(String titolo, String dettagli) {
        filo.removeCallbacks(troppoTempo);
        schermoAcceso(false);
        chiudiAvviso();
        PackageInfo w = WebView.getCurrentWebViewPackage();
        boolean vecchia = w == null || titolo.contains("WebView");
        String spiega = vecchia
                ? "È il componente di Android che mostra le pagine dentro le app. Aggiornalo dal Play Store, poi tocca «Riprova»."
                : "Tocca «Riprova». Se succede ancora, tocca «Copia i dettagli» e mandali a chi cura Polaris.";
        if (guasto != null) radice.removeView(guasto);
        guasto = new Guasto(this, titolo, spiega, dettagli(titolo, dettagli), this::recreate, !vecchia ? null : () -> {
            String id = w == null ? "com.google.android.webview" : w.packageName;
            if (!avvia(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + id)))) {
                avvia(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + id)));
            }
        });
        radice.addView(guasto);
    }

    private File caduta() {
        return new File(getFilesDir(), "caduta.txt");
    }

    /** L'ultima caduta del motore o della pagina: resta qui finché non la si è mostrata, anche se intanto l'app si chiude. */
    private File daDire() {
        return new File(getFilesDir(), "ripartita.txt");
    }

    private static void scriviCaduta(File dove, String testo) {
        try {
            Files.write(dove.toPath(), testo.getBytes(StandardCharsets.UTF_8));
        } catch (IOException ignorato) {
            // Resta il registro di Android.
        }
    }

    /** Un errore nel guscio chiude l'app senza dire niente: si scrive, e la prossima volta che si apre lo mostra. */
    private void ricordaCadute() {
        if (diAndroid == null) diAndroid = Thread.getDefaultUncaughtExceptionHandler();
        Thread.UncaughtExceptionHandler prima = diAndroid;
        File dove = caduta();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            StringWriter s = new StringWriter();
            e.printStackTrace(new PrintWriter(s));
            scriviCaduta(dove, s.toString());
            if (prima != null) prima.uncaughtException(t, e);
        });
    }

    private static String leggiCaduta(File dove) {
        try {
            String s = new String(Files.readAllBytes(dove.toPath()), StandardCharsets.UTF_8);
            dove.delete();
            return s;
        } catch (IOException nessuna) {
            return null;
        }
    }
}
