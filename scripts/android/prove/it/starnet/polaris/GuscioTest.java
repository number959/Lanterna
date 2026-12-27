package it.starnet.polaris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNotSame;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assume.assumeTrue;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.app.Application;
import android.app.KeyguardManager;
import android.app.usage.StorageStatsManager;
import android.content.ClipboardManager;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Insets;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.IpPrefix;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.RouteInfo;
import android.net.Uri;
import android.net.wifi.ScanResult;
import android.net.wifi.SupplicantState;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.net.wifi.WifiSsid;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.os.PowerManager;
import android.os.storage.StorageManager;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.android.controller.ContentProviderController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowActivity;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.shadows.ShadowBuild;
import org.robolectric.shadows.ShadowNetwork;
import org.robolectric.shadows.ShadowNetworkCapabilities;
import org.robolectric.shadows.ShadowSystemClock;
import org.robolectric.shadows.ShadowWebSettings;
import org.robolectric.shadows.ShadowWebView;
import org.robolectric.shadows.ShadowWifiInfo;
import org.robolectric.util.ReflectionHelpers;
import org.robolectric.util.ReflectionHelpers.ClassParameter;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Callable;

/** Il guscio vero, su Android finto (Robolectric), con un agente finto che è un processo vero (agente-finto.py). */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 33, 36})
public class GuscioTest {
    private final Application app = RuntimeEnvironment.getApplication();
    private final WifiManager wm = app.getSystemService(WifiManager.class);
    private final File dati = app.getFilesDir();
    private ActivityController<Principale> c;
    private Principale a;

    @Before
    public void telefono() throws Exception {
        webView("com.google.android.webview", "139.0.7258.62", "139.0.7258.62");
        app.getApplicationInfo().nativeLibraryDir = System.getProperty("polaris.lib");
        // Robolectric non legge enableOnBackInvokedCallback dal manifest: che ci sia lo guarda controlla.py.
        if (Build.VERSION.SDK_INT >= 33) {
            ReflectionHelpers.callInstanceMethod(app.getApplicationInfo(), "setEnableOnBackInvokedCallback", ClassParameter.from(boolean.class, true));
        }
        shadowOf(app.getSystemService(LocationManager.class)).setLocationEnabled(true);
        wm.setWifiEnabled(true);
        shadowOf(wm).setConnectionInfo(collegamento(-54));
    }

    @After
    public void nessunOrfano() throws Exception {
        if (c != null) c.pause().stop().destroy();
        attendi("la fine di tutti gli agenti", () -> vivi() == 0);
    }

    private static WifiInfo collegamento(int rssi) {
        WifiInfo w = ShadowWifiInfo.newInstance();
        shadowOf(w).setSSID("Casa"); // le virgolette le mette WifiInfo, come sul telefono
        shadowOf(w).setBSSID("aa:bb:cc:dd:ee:ff");
        shadowOf(w).setSupplicantState(SupplicantState.COMPLETED);
        shadowOf(w).setRssi(rssi);
        shadowOf(w).setFrequency(5180);
        return w;
    }

    // ---- Aiuti

    private void parti() {
        c = Robolectric.buildActivity(Principale.class).setup();
        a = c.get();
    }

    private void parti(String modo) throws IOException {
        Files.write(new File(dati, "modo").toPath(), modo.getBytes(StandardCharsets.UTF_8));
        parti();
    }

    /** Fino alla pagina aperta: la WebView finta non disegna, quindi la prova risponde al suo posto. */
    private void apri() throws Exception {
        parti();
        apriPagina();
    }

    private void apriPagina() throws Exception {
        attendi("l'indirizzo dell'agente", () -> pagina().getLastLoadedUrl() != null);
        finita();
        assertNull(campo("guasto"));
    }

    private void finita() {
        WebView v = campo("pagina");
        pagina().getWebViewClient().onPageFinished(v, v.getUrl());
        rispondi("true");
    }

    private ShadowWebView pagina() {
        return shadowOf((WebView) campo("pagina"));
    }

    private void rispondi(String js) {
        pagina().getLastEvaluatedJavascriptCallback().onReceiveValue(js);
    }

    private <T> T campo(String nome) {
        return ReflectionHelpers.getField(a, nome);
    }

    private Ponte ponte() {
        return (Ponte) pagina().getJavascriptInterface("PolarisTelefono");
    }

    private static void attendi(String che, Callable<Boolean> vero) throws Exception {
        long fine = System.nanoTime() + 10_000_000_000L;
        while (true) {
            shadowOf(Looper.getMainLooper()).idle();
            if (vero.call()) return;
            if (System.nanoTime() > fine) throw new AssertionError("Mai arrivato: " + che);
            Thread.sleep(5);
        }
    }

    private List<JSONObject> ricevute(String tipo) throws Exception {
        List<JSONObject> l = new ArrayList<>();
        File f = new File(dati, "finto/ricevute");
        if (!f.exists()) return l;
        String s = new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
        // L'ultima riga può essere a metà.
        for (String r : s.substring(0, s.lastIndexOf('\n') + 1).split("\n")) {
            if (!r.isEmpty() && new JSONObject(r).getString("tipo").equals(tipo)) l.add(new JSONObject(r));
        }
        return l;
    }

    private JSONObject ultima(String tipo) throws Exception {
        List<JSONObject> l = ricevute(tipo);
        return l.isEmpty() ? null : l.get(l.size() - 1);
    }

    private void ordina(String riga) throws IOException {
        File f = new File(dati, "ordini.nuovi");
        Files.write(f.toPath(), (riga + "\n").getBytes(StandardCharsets.UTF_8));
        assertTrue(f.renameTo(new File(dati, "ordini")));
    }

    private List<String> nati() throws IOException {
        File f = new File(dati, "finto/nati");
        return f.exists() ? Files.readAllLines(f.toPath()) : Collections.emptyList();
    }

    private static long vivi() {
        return ProcessHandle.current().children().filter(p -> p.info().commandLine().orElse("").contains("libpolaris.so")).count();
    }

    private String schermata() {
        View g = campo("guasto");
        return g == null ? "" : testo(g);
    }

    private static String testo(View v) {
        if (v instanceof TextView) return ((TextView) v).getText() + "\n";
        StringBuilder s = new StringBuilder();
        if (v instanceof ViewGroup) {
            for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) s.append(testo(((ViewGroup) v).getChildAt(i)));
        }
        return s.toString();
    }

    private void tocca(String pulsante) {
        ArrayList<View> trovati = new ArrayList<>();
        ((View) campo("guasto")).findViewsWithText(trovati, pulsante, View.FIND_VIEWS_WITH_TEXT);
        for (View v : trovati) {
            if (v instanceof android.widget.Button) {
                v.performClick();
                return;
            }
        }
        throw new AssertionError("Manca il pulsante " + pulsante);
    }

    private static void webView(String pacchetto, String versione, String chromium) {
        PackageInfo w = new PackageInfo();
        w.packageName = pacchetto;
        w.versionName = versione;
        ShadowWebView.setCurrentWebViewPackage(w);
        ShadowWebSettings.setDefaultUserAgent("Mozilla/5.0 (Linux; Android 13; K; wv) Version/4.0 Chrome/" + chromium + " Mobile Safari/537.36");
    }

    private CharSequence copiato() {
        return app.getSystemService(ClipboardManager.class).getPrimaryClip().getItemAt(0).getText();
    }

    private void uccidiAgente() throws IOException {
        ProcessHandle.of(Long.parseLong(nati().get(nati().size() - 1))).get().destroyForcibly();
    }

    /** Aspetta la pagina di un agente che non è il primo. */
    private void paginaNuova() throws Exception {
        String prima = (40000 + Long.parseLong(nati().get(0)) % 20000) + "/?k=prova";
        attendi("la pagina nuova", () -> pagina().getLastLoadedUrl() != null && !pagina().getLastLoadedUrl().endsWith(prima));
    }

    private void permesso(String... quali) {
        shadowOf(app).grantPermissions(quali);
    }

    // ---- Avvio e vita dell'agente

    @Test
    public void siApre() throws Exception {
        apri();
        String indirizzo = pagina().getLastLoadedUrl();
        assertTrue(indirizzo, indirizzo.matches("http://127\\.0\\.0\\.1:\\d+/\\?k=prova"));
        attendi("rete e Wi-Fi", () -> ultima("rete") != null && ultima("wifi") != null);
        JSONObject t = ricevute("telefono").get(0);
        assertEquals(Build.VERSION.SDK_INT, t.getInt("api"));
        assertEquals(Build.VERSION.RELEASE, t.getString("android"));
        assertEquals(1, ricevute("telefono").size());
        // La prima riga che l'agente riceve dopo l'avvio dice con chi parla.
        assertTrue(Files.readAllLines(new File(dati, "finto/ricevute").toPath()).stream().anyMatch(r -> r.startsWith("{\"tipo\":\"telefono\"")));

        JSONObject amb = new JSONObject(new String(Files.readAllBytes(new File(dati, "finto/ambiente.json").toPath()), StandardCharsets.UTF_8));
        assertEquals("[\"--dati\",\"" + dati + "\"]", amb.getJSONArray("argomenti").toString().replace("\\/", "/"));
        assertEquals(java.util.TimeZone.getDefault().getID(), amb.getString("TZ"));
        assertEquals(app.getCacheDir().getPath(), amb.getString("TMPDIR"));
        assertEquals(dati.getPath(), amb.getString("HOME"));
        assertEquals("/apex/com.android.conscrypt/cacerts:/system/etc/security/cacerts", amb.getString("SSL_CERT_DIR"));

        WebView v = campo("pagina");
        assertTrue(v.getSettings().getJavaScriptEnabled());
        assertTrue(v.getSettings().getDomStorageEnabled());
        assertFalse(v.getSettings().getMediaPlaybackRequiresUserGesture());
        assertFalse(v.getSettings().getAllowFileAccess());
        assertFalse(v.getSettings().getAllowContentAccess());
        assertEquals(1, vivi());
    }

    @Test
    public void agenteCheRinasce() throws Exception {
        parti("rinasce");
        apriPagina();
        assertEquals(2, nati().size());
        attendi("i messaggi d'avvio al secondo agente", () -> ricevute("telefono").size() == 1);
        assertEquals("", schermata());
        // Il lavoro perso si dice, con quello che serve a capire.
        AlertDialog d = ShadowAlertDialog.getLatestAlertDialog();
        assertEquals("Polaris si è fermata ed è ripartita", shadowOf(d).getTitle());
        d.getButton(DialogInterface.BUTTON_POSITIVE).performClick();
        shadowOf(Looper.getMainLooper()).idle();
        String s = copiato().toString();
        assertTrue(s, s.contains("Codice d'uscita: 2") && s.contains("panic: prova di guasto") && s.contains("STARNET Polaris 0.14.0+prova"));
    }

    /** Se l'app si chiude prima di averlo detto, lo dice alla riapertura, una volta sola. */
    @Test
    public void cadutaDelMotoreDettaDopo() throws Exception {
        parti("rinasce");
        attendi("la caduta", () -> new File(dati, "ripartita.txt").exists());
        c.pause().stop().destroy();
        assertNull(ShadowAlertDialog.getLatestAlertDialog());
        parti("");
        apriPagina();
        assertTrue(ShadowAlertDialog.getLatestAlertDialog().isShowing());
        ShadowAlertDialog.reset();
        c.recreate();
        a = c.get();
        apriPagina();
        assertNull(ShadowAlertDialog.getLatestAlertDialog());
    }

    @Test
    public void agenteCheMuore() throws Exception {
        parti("muore");
        attendi("la schermata degli errori", () -> !schermata().isEmpty());
        String s = schermata();
        assertTrue(s, s.contains("Il motore di Polaris continua a fermarsi"));
        assertTrue(s, s.contains("Codice d'uscita: 2"));
        assertTrue(s, s.contains("panic: prova di guasto"));
        assertEquals("solo le righe dell'ultimo avvio", s.indexOf("panic:"), s.lastIndexOf("panic:"));
        assertTrue(s, s.contains("Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")"));
        assertTrue(s, s.contains("WebView 139.0.7258.62"));
        assertEquals(3, nati().size());
        tocca("Copia i dettagli");
        assertTrue(copiato().toString(), copiato().toString().contains("panic: prova di guasto"));
        assertTrue(s.contains(copiato()));

        // «Riprova» riparte da capo.
        Files.delete(new File(dati, "modo").toPath());
        tocca("Riprova");
        shadowOf(Looper.getMainLooper()).idle();
        a = c.get();
        apriPagina();
        assertEquals("", schermata());
        assertNull("la schermata l'aveva già detto", ShadowAlertDialog.getLatestAlertDialog());
    }

    @Test
    public void agenteCheNonParte() throws Exception {
        app.getApplicationInfo().nativeLibraryDir = "/non/esiste";
        parti();
        attendi("la schermata degli errori", () -> !schermata().isEmpty());
        assertTrue(schermata(), schermata().contains("Il motore di Polaris non parte"));
        assertTrue(schermata(), schermata().contains("/non/esiste/libpolaris.so"));
    }

    @Test
    public void agenteCheNonRisponde() throws Exception {
        parti("muto");
        attendi("l'avvio", () -> !ricevute("telefono").isEmpty());
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(Principale.ATTESA_MS - 100));
        assertEquals("", schermata());
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200));
        assertTrue(schermata(), schermata().contains("La pagina di Polaris non si apre"));
    }

    /** Un agente bloccato, che non legge e non si chiude da solo, viene terminato. */
    @Test
    public void agenteSordo() throws Exception {
        parti("sordo");
        attendi("l'avvio", () -> nati().size() == 1);
        assertEquals(1, vivi());
    }

    @Test
    public void maiDueAgenti() throws Exception {
        apri();
        c.recreate();
        a = c.get();
        attendi("il secondo agente", () -> nati().size() == 2);
        assertEquals(1, vivi());
        apriPagina();
        // Un'altra Activity prima che la vecchia sia distrutta.
        ActivityController<Principale> altra = Robolectric.buildActivity(Principale.class).setup();
        attendi("il terzo agente", () -> nati().size() == 3);
        assertEquals(1, vivi());
        altra.pause().stop().destroy();
    }

    /** Il primo non si chiude da solo: il secondo aspetta che sia finito, e in nessun momento ce ne sono due. */
    @Test
    public void maiDueAgentiNemmenoPerUnAttimo() throws Exception {
        parti("sordo");
        attendi("l'avvio", () -> nati().size() == 1);
        Files.delete(new File(dati, "modo").toPath());
        c.recreate();
        a = c.get();
        attendi("il secondo agente", () -> {
            assertTrue("due agenti insieme", vivi() <= 1);
            return nati().size() == 2;
        });
        apriPagina();
    }

    @Test
    public void chiusaMentreParte() throws Exception {
        Thread ultimo = null;
        for (int i = 0; i < 10; i++) {
            parti();
            ultimo = ReflectionHelpers.getField(campo("agente"), "filo");
            c.pause().stop().destroy();
        }
        c = null;
        ultimo.join(10_000); // ogni agente aspetta la fine di quello di prima
        assertFalse(ultimo.isAlive());
        assertEquals(0, vivi());
    }

    @Test
    public void inSecondoPianoNonRiparte() throws Exception {
        apri();
        c.pause().stop();
        attendi("lo sfondo", () -> ultima("sfondo") != null && ultima("sfondo").getBoolean("si"));
        uccidiAgente();
        Thread.sleep(1500);
        assertEquals(1, nati().size());
        c.start().resume();
        attendi("un agente nuovo", () -> nati().size() == 2);
        paginaNuova();
        assertNull("è normale: non si dice", ShadowAlertDialog.getLatestAlertDialog());
    }

    private static HttpURLConnection chiedi(String url, String cookie) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection(Proxy.NO_PROXY);
        if (cookie != null) h.setRequestProperty("Cookie", cookie);
        return h;
    }

    /** Con AGENTE=<l'agente vero, compilato per questo PC>: il guscio e lui si capiscono. */
    @Test
    public void agenteVero() throws Exception {
        String vero = System.getProperty("polaris.agente");
        assumeTrue("serve AGENTE", !vero.isEmpty());
        app.getApplicationInfo().nativeLibraryDir = vero;
        permesso(Manifest.permission.ACCESS_FINE_LOCATION);
        parti();
        attendi("l'indirizzo dell'agente", () -> pagina().getLastLoadedUrl() != null);
        String indirizzo = pagina().getLastLoadedUrl(), origine = indirizzo.replaceAll("/\\?k=.+", "");
        assertNotEquals(indirizzo, origine);
        assertEquals("senza cookie non si passa", 403, chiedi(origine + "/api/info", null).getResponseCode());
        HttpURLConnection h = chiedi(indirizzo, null);
        h.setInstanceFollowRedirects(false);
        assertTrue("" + h.getResponseCode(), h.getResponseCode() < 400);
        String cookie = h.getHeaderField("Set-Cookie").split(";")[0];
        h = chiedi(origine + "/api/info", cookie);
        assertEquals(200, h.getResponseCode());
        System.out.println("     agente vero: " + new String(h.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
        // Uscire lo chiude da solo, senza che serva terminarlo.
        long prima = System.nanoTime();
        c.pause().stop().destroy();
        c = null;
        attendi("la fine dell'agente", () -> vivi() == 0);
        assertTrue("ci ha messo troppo", System.nanoTime() - prima < 1_900_000_000L);
    }

    // ---- La pagina

    @Test
    public void paginaVuota() throws Exception {
        parti();
        attendi("l'indirizzo dell'agente", () -> pagina().getLastLoadedUrl() != null);
        WebView v = campo("pagina");
        pagina().getWebViewClient().onPageFinished(v, v.getUrl());
        for (int i = 0; i < 40 && schermata().isEmpty(); i++) {
            rispondi("false");
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(500));
        }
        assertTrue(schermata(), schermata().contains("La pagina di Polaris non si apre"));
        // Se poi arriva, la schermata se ne va.
        rispondi("true");
        assertEquals("", schermata());
    }

    /** onPageFinished arriva prima che la pagina abbia disegnato: si guarda di nuovo, senza aspettarne un altro. */
    @Test
    public void paginaCheDisegnaTardi() throws Exception {
        parti();
        attendi("l'indirizzo dell'agente", () -> pagina().getLastLoadedUrl() != null);
        WebView v = campo("pagina");
        pagina().getWebViewClient().onPageFinished(v, v.getUrl());
        ValueCallback<String> prima = pagina().getLastEvaluatedJavascriptCallback();
        rispondi("false");
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(500));
        assertNotSame(prima, pagina().getLastEvaluatedJavascriptCallback());
        rispondi("true");
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(Principale.ATTESA_MS));
        assertEquals("", schermata());
    }

    @Test
    public void webViewVecchia() throws Exception {
        webView("com.google.android.webview", "110.0.5481.153", "110.0.5481.153");
        parti();
        assertTrue(schermata(), schermata().contains("«Android System WebView» è troppo vecchia"));
        tocca("Aggiorna");
        assertEquals("market://details?id=com.google.android.webview", shadowOf(a).getNextStartedActivity().getDataString());
        assertEquals(0, nati().size());
    }

    /** Il pacchetto di altre marche ha una numerazione sua, che non dice quanto è vecchio Chromium. */
    @Test
    public void webViewDiAltraMarca() throws Exception {
        webView("com.huawei.webview", "14.0.0.331", "114.0.5735.196");
        apri();
        assertEquals("", schermata());
    }

    @Test
    public void paginaMorta() throws Exception {
        apri();
        WebView prima = campo("pagina");
        String origine = pagina().getLastLoadedUrl().replace("?k=prova", "");
        RenderProcessGoneDetail d = new RenderProcessGoneDetail() {
            @Override
            public boolean didCrash() {
                return false;
            }

            @Override
            public int rendererPriorityAtExit() {
                return 0;
            }
        };
        assertTrue(pagina().getWebViewClient().onRenderProcessGone(prima, d));
        assertNotEquals(prima, campo("pagina"));
        // La chiave vale una volta sola: si riapre senza, con il cookie.
        assertEquals(origine, pagina().getLastLoadedUrl());
        assertNotNull(ponte());
        finita();
        assertEquals("Polaris si è fermata ed è ripartita", shadowOf(ShadowAlertDialog.getLatestAlertDialog()).getTitle());
        // In secondo piano Android la chiude per liberare memoria: è normale, e si riapre quando l'app torna davanti.
        ShadowAlertDialog.reset();
        c.pause().stop();
        for (int i = 0; i < 3; i++) pagina().getWebViewClient().onRenderProcessGone(campo("pagina"), d);
        assertNull(pagina().getLastLoadedUrl());
        c.start().resume();
        assertEquals(origine, pagina().getLastLoadedUrl());
        assertNull(ShadowAlertDialog.getLatestAlertDialog());
        assertEquals("", schermata());
        for (int i = 0; i < 2; i++) pagina().getWebViewClient().onRenderProcessGone(campo("pagina"), d);
        assertTrue(schermata(), schermata().contains("La pagina di Polaris continua a chiudersi"));
    }

    private static WebResourceRequest richiesta(String url) {
        return ReflectionHelpers.createDelegatingProxy(WebResourceRequest.class, new Object() {
            @SuppressWarnings("unused")
            public Uri getUrl() {
                return Uri.parse(url);
            }

            @SuppressWarnings("unused")
            public boolean isForMainFrame() {
                return true;
            }
        });
    }

    @Test
    public void soloLePagineDellAgente() throws Exception {
        apri();
        WebView v = campo("pagina");
        android.webkit.WebViewClient cliente = pagina().getWebViewClient();
        String nostra = pagina().getLastLoadedUrl();
        assertFalse(cliente.shouldOverrideUrlLoading(v, richiesta(nostra)));
        assertNull(cliente.shouldInterceptRequest(v, richiesta(nostra)));
        for (String altra : new String[]{"https://www.example.com/a?b=c", "http://127.0.0.1:1/", "http://127.0.0.1.example.com/"}) {
            assertTrue(altra, cliente.shouldOverrideUrlLoading(v, richiesta(altra)));
            Intent i = shadowOf(a).getNextStartedActivity();
            assertEquals(Intent.ACTION_VIEW, i.getAction());
            assertEquals(altra, i.getDataString());
            assertEquals(403, cliente.shouldInterceptRequest(v, richiesta(altra)).getStatusCode());
        }
        // Un indirizzo che non è una pagina non apre altre app.
        for (String no : new String[]{"intent://x#Intent;scheme=y;end", "tel:+390000000", "mailto:a@example.com"}) {
            assertTrue(no, cliente.shouldOverrideUrlLoading(v, richiesta(no)));
            assertNull(no, shadowOf(a).getNextStartedActivity());
        }
    }

    private void indietro() {
        if (Build.VERSION.SDK_INT < 33) {
            a.onBackPressed();
            return;
        }
        // Quello che farebbe il sistema: chiama l'ultimo che si è iscritto.
        Object d = ReflectionHelpers.getField(a.getOnBackInvokedDispatcher(), "mActualDispatcher");
        Object cima = ReflectionHelpers.callInstanceMethod(d, "getTopCallback");
        assertNotSame("il gesto lo prende Android, non l'app", ReflectionHelpers.getField(a, "mDefaultBackCallback"), cima);
        ((android.window.OnBackInvokedCallback) cima).onBackInvoked();
    }

    @Test
    public void tastoIndietro() throws Exception {
        apri();
        indietro();
        assertTrue(pagina().getLastEvaluatedJavascript(), pagina().getLastEvaluatedJavascript().contains("window.polarisIndietro?.()"));
        rispondi("true");
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1));
        assertFalse(shadowOf(a).isTaskMovedToBack());
        indietro();
        rispondi("false");
        assertTrue(shadowOf(a).isTaskMovedToBack());
    }

    @Test
    public void tastoIndietroConPaginaBloccata() throws Exception {
        apri();
        indietro();
        assertFalse(shadowOf(a).isTaskMovedToBack());
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1));
        assertTrue(shadowOf(a).isTaskMovedToBack());
    }

    // ---- Wi-Fi

    @Test
    public void wifiInDiretta() throws Exception {
        permesso(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION);
        apri();
        attendi("il primo Wi-Fi", () -> ultima("wifi") != null);
        JSONObject w = ultima("wifi"), coll = w.getJSONObject("collegata");
        assertEquals("precisa", w.getString("posizione"));
        assertTrue(w.getBoolean("acceso") && w.getBoolean("posizioneAccesa"));
        assertEquals("Casa", coll.getString("ssid"));
        assertEquals("aa:bb:cc:dd:ee:ff", coll.getString("bssid"));
        assertEquals(-54, coll.getInt("rssi"));
        assertEquals(5180, coll.getInt("freq"));
        for (String n : new String[]{"tx", "rx", "maxTx", "maxRx", "standard"}) assertTrue(n, coll.getInt(n) >= 0);
        assertTrue(coll.has("sicurezza"));

        int prima = ricevute("wifi").size();
        ordina("{\"tipo\":\"guarda\",\"ogniMs\":200}");
        attendi("cinque letture", () -> ricevute("wifi").size() >= prima + 5);
        // In secondo piano le letture si fermano, e riprendono quando l'app torna davanti.
        c.pause().stop();
        attendi("lo sfondo", () -> ultima("sfondo") != null && ultima("sfondo").getBoolean("si"));
        Thread.sleep(300);
        int fermo = ricevute("wifi").size();
        Thread.sleep(700);
        assertEquals(fermo, ricevute("wifi").size());
        shadowOf(wm).setConnectionInfo(collegamento(-71));
        c.start().resume();
        attendi("la lettura nuova", () -> ultima("wifi").getJSONObject("collegata").getInt("rssi") == -71);
        assertFalse(ultima("sfondo").getBoolean("si"));
        ordina("{\"tipo\":\"guarda\",\"ogniMs\":0}");
        Thread.sleep(400);
        int basta = ricevute("wifi").size();
        Thread.sleep(700);
        assertEquals(basta, ricevute("wifi").size());
        // Android non avvisa quando cambiano segnale e velocità: l'analisi deve trovare quelli di adesso.
        shadowOf(wm).setConnectionInfo(collegamento(-80));
        attendi("la lettura cambiata", () -> ultima("wifi").getJSONObject("collegata").getInt("rssi") == -80);
    }

    @Test
    public void nonCollegato() throws Exception {
        WifiInfo w = collegamento(-127);
        shadowOf(w).setSupplicantState(SupplicantState.DISCONNECTED);
        shadowOf(wm).setConnectionInfo(w);
        parti();
        attendi("il Wi-Fi", () -> ultima("wifi") != null);
        assertFalse(ultima("wifi").has("collegata"));
        assertEquals("no", ultima("wifi").getString("posizione"));
    }

    private void cerca(int id) throws Exception {
        ordina("{\"tipo\":\"cerca\",\"id\":" + id + "}");
        attendi("la risposta " + id, () -> ultima("cercata") != null && ultima("cercata").getInt("id") == id);
    }

    @Test
    public void ricercaRifiutata() throws Exception {
        apri();
        cerca(1);
        assertEquals("{\"tipo\":\"cercata\",\"id\":1,\"partita\":false,\"perche\":\"permesso\"}", ultima("cercata").toString());
        attendi("l'elenco di prima", () -> ultima("reti") != null);
        assertFalse(ultima("reti").getBoolean("fresche"));
        permesso(Manifest.permission.ACCESS_COARSE_LOCATION);
        cerca(2);
        assertEquals("permesso", ultima("cercata").getString("perche"));
        permesso(Manifest.permission.ACCESS_FINE_LOCATION);
        shadowOf(app.getSystemService(LocationManager.class)).setLocationEnabled(false);
        cerca(3);
        assertEquals("posizione", ultima("cercata").getString("perche"));
        wm.setWifiEnabled(false);
        cerca(4);
        assertEquals("spento", ultima("cercata").getString("perche"));
        wm.setWifiEnabled(true);
        shadowOf(app.getSystemService(LocationManager.class)).setLocationEnabled(true);
        shadowOf(wm).setStartScanSucceeds(false);
        cerca(5);
        assertEquals("limite", ultima("cercata").getString("perche"));
    }

    private static ScanResult rete() {
        ScanResult r = ReflectionHelpers.callConstructor(ScanResult.class);
        r.SSID = "Vicina";
        r.BSSID = "11:22:33:44:55:66";
        r.capabilities = "[WPA2-PSK-CCMP][ESS]";
        r.level = -67;
        r.frequency = 5500;
        r.channelWidth = ScanResult.CHANNEL_WIDTH_80MHZ;
        r.centerFreq0 = 5530;
        r.timestamp = 50_000;
        if (Build.VERSION.SDK_INT >= 30) {
            ReflectionHelpers.setField(r, "informationElements", new ScanResult.InformationElement[]{
                    new ScanResult.InformationElement(0, 0, "Vicina".getBytes(StandardCharsets.UTF_8)), new ScanResult.InformationElement(255, 35, new byte[]{9})});
        }
        if (Build.VERSION.SDK_INT >= 33) {
            ReflectionHelpers.callInstanceMethod(r, "setWifiSsid", ClassParameter.from(WifiSsid.class,
                    WifiSsid.fromBytes("Vicina".getBytes(StandardCharsets.UTF_8))));
        }
        return r;
    }

    @Test
    public void ricercaRiuscita() throws Exception {
        permesso(Manifest.permission.ACCESS_FINE_LOCATION);
        apri();
        cerca(7);
        assertEquals("{\"tipo\":\"cercata\",\"id\":7,\"partita\":true}", ultima("cercata").toString());
        assertEquals(0, ricevute("reti").size());
        shadowOf(wm).setScanResults(Collections.singletonList(rete()));
        app.sendBroadcast(new Intent(WifiManager.SCAN_RESULTS_AVAILABLE_ACTION).putExtra(WifiManager.EXTRA_RESULTS_UPDATED, true));
        attendi("l'elenco", () -> ultima("reti") != null);
        JSONObject m = ultima("reti"), r = m.getJSONArray("reti").getJSONObject(0);
        assertTrue(m.getBoolean("fresche"));
        assertEquals("Vicina", r.getString("ssid"));
        assertEquals("11:22:33:44:55:66", r.getString("bssid"));
        assertEquals(-67, r.getInt("rssi"));
        assertEquals(5500, r.getInt("freq"));
        assertEquals(80, r.getInt("larghezza"));
        assertEquals(5530, r.getInt("centro0"));
        assertEquals("[WPA2-PSK-CCMP][ESS]", r.getString("capacita"));
        assertTrue(r.getLong("etaMs") >= 0);
        byte[] ie = Build.VERSION.SDK_INT < 30 ? new byte[0] : new byte[]{0, 6, 'V', 'i', 'c', 'i', 'n', 'a', (byte) 255, 2, 35, 9};
        assertEquals(Base64.getEncoder().encodeToString(ie), r.getString("ie"));
        // La ricerca può non riuscire: l'elenco è quello di prima.
        app.sendBroadcast(new Intent(WifiManager.SCAN_RESULTS_AVAILABLE_ACTION).putExtra(WifiManager.EXTRA_RESULTS_UPDATED, false));
        attendi("l'elenco vecchio", () -> ricevute("reti").size() == 2);
        assertFalse(ultima("reti").getBoolean("fresche"));
    }

    // ---- Reti

    private static LinkAddress indirizzo(String ip, int prefisso) throws Exception {
        return ReflectionHelpers.callConstructor(LinkAddress.class, ClassParameter.from(InetAddress.class, InetAddress.getByName(ip)),
                ClassParameter.from(int.class, prefisso));
    }

    private static RouteInfo rotta(String verso, int prefisso, String gateway, String nome) throws Exception {
        return new RouteInfo(ReflectionHelpers.callConstructor(IpPrefix.class, ClassParameter.from(InetAddress.class, InetAddress.getByName(verso)),
                ClassParameter.from(int.class, prefisso)), InetAddress.getByName(gateway), nome, RouteInfo.RTN_UNICAST);
    }

    private static LinkProperties indirizzi(String nome, String ip, int prefisso, String gateway, String dns) throws Exception {
        LinkProperties lp = new LinkProperties();
        lp.setInterfaceName(nome);
        lp.addLinkAddress(indirizzo(ip, prefisso));
        lp.addDnsServer(InetAddress.getByName(dns));
        lp.addRoute(rotta("0.0.0.0", 0, gateway, nome));
        lp.addRoute(rotta("192.168.1.0", 24, "0.0.0.0", nome)); // la rete locale: niente router
        return lp;
    }

    private static NetworkCapabilities capacita(int[] trasporti, int... cose) {
        NetworkCapabilities nc = ShadowNetworkCapabilities.newInstance();
        for (int t : trasporti) shadowOf(nc).addTransportType(t);
        for (int x : cose) shadowOf(nc).addCapability(x);
        return nc;
    }

    /** Il caso da cercare: il Wi-Fi non ha Internet, e Android esce dai dati mobili. Poi si accende una VPN. */
    @Test
    public void leReti() throws Exception {
        apri();
        Rete rete = campo("rete");
        ConnectivityManager.NetworkCallback tutte = ReflectionHelpers.getField(rete, "tutte"), esce = ReflectionHelpers.getField(rete, "esce");
        assertTrue(shadowOf(app.getSystemService(ConnectivityManager.class)).getNetworkCallbacks().contains(tutte));
        assertTrue(shadowOf(app.getSystemService(ConnectivityManager.class)).getNetworkCallbacks().contains(esce));

        Network wifi = ShadowNetwork.newInstance(1), mobile = ShadowNetwork.newInstance(2), vpn = ShadowNetwork.newInstance(3);
        LinkProperties lp = indirizzi("wlan0", "192.168.1.23", 24, "192.168.1.1", "192.168.1.1");
        lp.addLinkAddress(indirizzo("fe80::1234", 64));
        lp.setMtu(1500);
        lp.setDomains("lan");
        if (Build.VERSION.SDK_INT >= 30) {
            ReflectionHelpers.callInstanceMethod(lp, "setDhcpServerAddress",
                    ClassParameter.from(Inet4Address.class, InetAddress.getByName("192.168.1.1")));
        }
        tutte.onCapabilitiesChanged(wifi, capacita(new int[]{NetworkCapabilities.TRANSPORT_WIFI},
                NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL, NetworkCapabilities.NET_CAPABILITY_NOT_METERED));
        tutte.onLinkPropertiesChanged(wifi, lp);
        tutte.onCapabilitiesChanged(mobile, capacita(new int[]{NetworkCapabilities.TRANSPORT_CELLULAR}, NetworkCapabilities.NET_CAPABILITY_VALIDATED));
        tutte.onLinkPropertiesChanged(mobile, indirizzi("rmnet0", "10.20.30.40", 30, "10.20.30.41", "10.0.0.1"));
        esce.onAvailable(mobile);
        attendi("le due reti", () -> ultima("rete") != null && ultima("rete").getJSONArray("schede").length() == 2);
        JSONObject m = ultima("rete");
        JSONArray schede = m.getJSONArray("schede");
        assertEquals("{\"name\":\"wlan0\",\"description\":\"Wi-Fi\",\"kind\":\"wifi\",\"up\":true,\"ipv4\":[\"192.168.1.23/24\"],"
                + "\"ipv6\":[\"fe80:0:0:0:0:0:0:1234/64\"],\"gateways\":[\"192.168.1.1\"],\"dns\":[\"192.168.1.1\"],\"mtu\":1500,\"dnsSuffix\":\"lan\",\"dhcpServer\":\"" + (Build.VERSION.SDK_INT >= 30 ? "192.168.1.1" : "")
                + "\"}", schede.getJSONObject(0).toString().replace("\\/", "/"));
        assertEquals("mobile", schede.getJSONObject(1).getString("kind"));
        assertFalse(schede.getJSONObject(1).has("mtu"));
        assertEquals("wlan0", m.getString("wifi"));
        assertEquals("rmnet0", m.getString("predefinita"));
        assertTrue(m.getBoolean("internet") && m.getBoolean("portale") && m.getBoolean("misurata"));
        assertFalse(m.getBoolean("vpn"));
        JSONObject s = new JSONObject(ponte().stato());
        assertEquals("wifi", s.getString("rete"));
        assertEquals("mobile", s.getString("predefinita"));
        assertTrue(s.getBoolean("misurata"));
        assertTrue(pagina().getLastEvaluatedJavascript(), pagina().getLastEvaluatedJavascript().contains("polaris-telefono"));

        tutte.onCapabilitiesChanged(vpn, capacita(new int[]{NetworkCapabilities.TRANSPORT_VPN, NetworkCapabilities.TRANSPORT_WIFI},
                NetworkCapabilities.NET_CAPABILITY_NOT_METERED));
        tutte.onLinkPropertiesChanged(vpn, indirizzi("tun0", "10.8.0.2", 24, "10.8.0.1", "10.8.0.1"));
        esce.onAvailable(vpn);
        attendi("la VPN", () -> ultima("rete").getBoolean("vpn"));
        m = ultima("rete");
        assertEquals("virtual", m.getJSONArray("schede").getJSONObject(2).getString("kind"));
        assertEquals("tun0", m.getString("predefinita"));
        assertEquals("wlan0", m.getString("wifi"));
        assertEquals("wifi", new JSONObject(ponte().stato()).getString("predefinita"));

        int prima = ricevute("rete").size();
        // Il segnale che cambia non è un cambio di rete.
        tutte.onCapabilitiesChanged(mobile, capacita(new int[]{NetworkCapabilities.TRANSPORT_CELLULAR}, NetworkCapabilities.NET_CAPABILITY_VALIDATED));
        Thread.sleep(400);
        assertEquals(prima, ricevute("rete").size());
        for (Network n : new Network[]{wifi, mobile, vpn}) tutte.onLost(n);
        esce.onLost(vpn);
        attendi("nessuna rete", () -> ultima("rete").getJSONArray("schede").length() == 0);
        assertEquals("", ultima("rete").getString("wifi") + ultima("rete").getString("predefinita"));
        assertEquals("nessuna", new JSONObject(ponte().stato()).getString("rete"));
    }

    // ---- Il ponte

    @Test
    public void permessoDellaPosizione() throws Exception {
        apri();
        JSONObject s = new JSONObject(ponte().stato());
        assertEquals("no", s.getString("posizione"));
        assertTrue(s.getBoolean("chiedibile"));
        assertEquals(Build.VERSION.SDK_INT, s.getInt("api"));
        assertEquals("0.14.0+prova", s.getString("versione"));

        ponte().chiediPosizione();
        shadowOf(Looper.getMainLooper()).idle();
        ShadowActivity.PermissionsRequest r = shadowOf(a).getLastRequestedPermission();
        assertEquals(2, r.requestedPermissions.length);
        permesso(Manifest.permission.ACCESS_COARSE_LOCATION);
        ShadowSystemClock.advanceBy(Duration.ofSeconds(2));
        rispostaAlPermesso(r);
        attendi("il Wi-Fi con la posizione approssimativa", () -> ultima("wifi").getString("posizione").equals("approssimativa"));
        assertTrue(new JSONObject(ponte().stato()).getBoolean("chiedibile"));

        permesso(Manifest.permission.ACCESS_FINE_LOCATION);
        rispostaAlPermesso(r);
        attendi("la posizione precisa", () -> ultima("wifi").getString("posizione").equals("precisa"));
        attendi("l'evento alla pagina", () -> pagina().getLastEvaluatedJavascript().contains("polaris-telefono"));
    }

    // ---- La salute del telefono

    private Intent batteria() {
        return new Intent(Intent.ACTION_BATTERY_CHANGED).putExtra(BatteryManager.EXTRA_LEVEL, 174).putExtra(BatteryManager.EXTRA_SCALE, 200)
                .putExtra(BatteryManager.EXTRA_STATUS, BatteryManager.BATTERY_STATUS_CHARGING).putExtra(BatteryManager.EXTRA_PLUGGED, BatteryManager.BATTERY_PLUGGED_USB)
                .putExtra(BatteryManager.EXTRA_HEALTH, BatteryManager.BATTERY_HEALTH_GOOD).putExtra(BatteryManager.EXTRA_TEMPERATURE, 314)
                .putExtra(BatteryManager.EXTRA_VOLTAGE, 4123).putExtra("android.os.extra.CYCLE_COUNT", 212);
    }

    private JSONObject chiediSalute(int id) throws Exception {
        ordina("{\"tipo\":\"salute\",\"id\":" + id + "}");
        attendi("la salute", () -> ultima("salute") != null && ultima("salute").getInt("id") == id);
        return ultima("salute");
    }

    @Test
    public void salute() throws Exception {
        shadowOf(app.getSystemService(StorageStatsManager.class)).setStorageDeviceFreeAndTotalBytes(StorageManager.UUID_DEFAULT, 23_000_000_000L, 128_000_000_000L);
        app.sendStickyBroadcast(batteria());
        shadowOf(app.getSystemService(BatteryManager.class)).setIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER, 3_900_000);
        shadowOf(app.getSystemService(BatteryManager.class)).setChargeTimeRemaining(1_800_000);
        ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo();
        m.totalMem = 8_000_000_000L;
        m.availMem = 3_000_000_000L;
        m.lowMemory = true;
        shadowOf(app.getSystemService(ActivityManager.class)).setMemoryInfo(m);
        shadowOf(app.getSystemService(PowerManager.class)).setCurrentThermalStatus(PowerManager.THERMAL_STATUS_SEVERE);
        shadowOf(app.getSystemService(PowerManager.class)).setIsPowerSaveMode(true);
        shadowOf(app.getSystemService(KeyguardManager.class)).setIsDeviceSecure(true);
        ShadowBuild.setVersionSecurityPatch("2026-11-05");
        apri();
        JSONObject s = chiediSalute(7);
        assertEquals("{\"totale\":128000000000,\"libero\":23000000000}", s.getJSONObject("spazio").toString());
        assertEquals("{\"percento\":87,\"stato\":2,\"presa\":2,\"salute\":2,\"decimi\":314,\"millivolt\":4123,\"cicli\":212,\"microampereora\":3900000,\"mancaMs\":1800000}",
                s.getJSONObject("batteria").toString());
        assertEquals("{\"totale\":8000000000,\"libera\":3000000000,\"poca\":true}", s.getJSONObject("memoria").toString());
        JSONObject x = s.getJSONObject("sistema");
        assertEquals(3, x.getInt("caldo"));
        assertTrue(x.getBoolean("risparmio") && x.getBoolean("blocco"));
        assertEquals("2026-11-05", x.getString("patch"));
        assertTrue(x.getLong("accesoMs") > 0 && x.getInt("core") > 0);
        assertEquals(Build.VERSION.SDK_INT >= 31, x.has("chip"));
        // Non si chiede da sola: la prima l'ha voluta l'agente.
        assertEquals(1, ricevute("salute").size());
    }

    /** Quello che non si legge manca, e il resto arriva lo stesso. */
    @Test
    public void saluteAMeta() throws Exception {
        app.sendStickyBroadcast(new Intent(Intent.ACTION_BATTERY_CHANGED).putExtra(BatteryManager.EXTRA_PRESENT, false));
        apri();
        JSONObject s = chiediSalute(1);
        assertFalse(s.has("batteria"));
        assertTrue(s.has("spazio") && s.has("memoria") && s.has("sistema"));
        app.sendStickyBroadcast(new Intent(Intent.ACTION_BATTERY_CHANGED));
        assertFalse(chiediSalute(2).has("batteria")); // senza la carica il resto non si legge
    }

    /** Dalle impostazioni si torna senza nessun avviso di Android: si rilegge tutto. */
    @Test
    public void permessoCambiatoNelleImpostazioni() throws Exception {
        apri();
        attendi("il primo Wi-Fi", () -> ultima("wifi") != null);
        c.pause().stop();
        Thread.sleep(300); // le letture dell'avvio sono finite: resta solo quella del ritorno
        permesso(Manifest.permission.ACCESS_FINE_LOCATION);
        c.start().resume();
        attendi("la posizione precisa", () -> ultima("wifi").getString("posizione").equals("precisa"));
    }

    private void rispostaAlPermesso(ShadowActivity.PermissionsRequest r) {
        int[] esiti = new int[r.requestedPermissions.length];
        for (int i = 0; i < esiti.length; i++) esiti[i] = a.checkSelfPermission(r.requestedPermissions[i]);
        a.onRequestPermissionsResult(r.requestCode, r.requestedPermissions, esiti);
    }

    private boolean chiedibileDopo(boolean spiegabilePrima, boolean spiegabileDopo, int millisecondi) throws Exception {
        shadowOf(app.getPackageManager()).setShouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION, spiegabilePrima);
        ponte().chiediPosizione();
        shadowOf(Looper.getMainLooper()).idle();
        shadowOf(app.getPackageManager()).setShouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION, spiegabileDopo);
        ShadowSystemClock.advanceBy(Duration.ofMillis(millisecondi));
        rispostaAlPermesso(shadowOf(a).getLastRequestedPermission());
        return new JSONObject(ponte().stato()).getBoolean("chiedibile");
    }

    @Test
    public void permessoNegato() throws Exception {
        apri();
        assertTrue("primo no", chiedibileDopo(false, true, 2000));
        assertFalse("secondo no: definitivo", chiedibileDopo(true, false, 2000));
        assertFalse("Android risponde da solo, subito", chiedibileDopo(false, false, 50));
        assertTrue("finestra chiusa senza rispondere", chiedibileDopo(false, false, 2000));
    }

    @Test
    public void impostazioni() throws Exception {
        apri();
        String[][] casi = {{"posizione", Settings.ACTION_LOCATION_SOURCE_SETTINGS}, {"app", Settings.ACTION_APPLICATION_DETAILS_SETTINGS},
                {"wifi", Settings.ACTION_WIFI_SETTINGS}, {"spazio", Settings.ACTION_INTERNAL_STORAGE_SETTINGS}, {"batteria", Intent.ACTION_POWER_USAGE_SUMMARY},
                {"sicurezza", Settings.ACTION_SECURITY_SETTINGS}, {"sistema", Settings.ACTION_DEVICE_INFO_SETTINGS}};
        for (String[] x : casi) {
            ponte().impostazioni(x[0]);
            shadowOf(Looper.getMainLooper()).idle();
            assertEquals(x[1], shadowOf(a).getNextStartedActivity().getAction());
        }
        ponte().impostazioni("altro");
        ponte().impostazioni(null);
        shadowOf(Looper.getMainLooper()).idle();
        assertNull(shadowOf(a).getNextStartedActivity());
    }

    private Intent salva(String nome, String tipo, String testo) {
        assertTrue(ponte().salva(nome, tipo, Base64.getEncoder().encodeToString(testo.getBytes(StandardCharsets.UTF_8))));
        shadowOf(Looper.getMainLooper()).idle();
        return shadowOf(a).getNextStartedActivityForResult().intent;
    }

    private void esito(Intent i, Uri dove) throws Exception {
        shadowOf(a).receiveResult(i, dove == null ? Activity.RESULT_CANCELED : Activity.RESULT_OK, dove == null ? null : new Intent().setData(dove));
        attendi("l'esito", () -> pagina().getLastEvaluatedJavascript().contains("polaris-salvato"));
    }

    @Test
    public void salvataggio() throws Exception {
        apri();
        Uri dove = Uri.parse("content://prova/rapporto");
        ByteArrayOutputStream scritto = new ByteArrayOutputStream();
        shadowOf(app.getContentResolver()).registerOutputStream(dove, scritto);
        Intent i = salva("Rapporto di rete.txt", "text/plain;charset=utf-8", "perché no\n");
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, i.getAction());
        assertEquals("text/plain", i.getType());
        assertEquals("Rapporto di rete.txt", i.getStringExtra(Intent.EXTRA_TITLE));
        assertFalse("uno alla volta", ponte().salva("b.txt", "text/plain", "YQ=="));
        esito(i, dove);
        assertEquals("perché no\n", new String(scritto.toByteArray(), StandardCharsets.UTF_8));
        assertEquals("window.dispatchEvent(new CustomEvent('polaris-salvato',{detail:{\"esito\":\"salvato\",\"motivo\":\"\"}}))",
                pagina().getLastEvaluatedJavascript());
        assertEquals(0, app.getCacheDir().listFiles((d, n) -> n.startsWith("da-salvare")).length);

        pagina().getWebViewClient().onPageFinished(campo("pagina"), "");
        esito(salva("b.json", "", "{}"), null);
        assertTrue(pagina().getLastEvaluatedJavascript().contains("\"esito\":\"annullato\""));

        Uri rotto = Uri.parse("content://prova/rotto");
        shadowOf(app.getContentResolver()).registerOutputStream(rotto, new OutputStream() {
            @Override
            public void write(int b) throws IOException {
                throw new IOException("disco pieno");
            }
        });
        ((WebView) campo("pagina")).evaluateJavascript("altro", null);
        List<Uri> cancellati = Collections.synchronizedList(new ArrayList<>());
        ContentProviderController.of(new Documenti(cancellati)).create("prova");
        esito(salva("c.json", "application/json", "{}"), rotto);
        assertTrue(pagina().getLastEvaluatedJavascript(), pagina().getLastEvaluatedJavascript().contains("\"esito\":\"errore\",\"motivo\":\"disco pieno\""));
        assertEquals("il file a metà si cancella", List.of(rotto), cancellati);

        assertFalse("base64 sbagliato", ponte().salva("d.txt", "text/plain", "%%%"));
        assertFalse(ponte().salva("d.txt", "text/plain", null));
    }

    /** L'app dei file, che si ricorda che cosa le si fa cancellare. */
    private static final class Documenti extends ContentProvider {
        private final List<Uri> cancellati;

        Documenti(List<Uri> cancellati) {
            this.cancellati = cancellati;
        }

        @Override
        public Bundle call(String metodo, String arg, Bundle dati) {
            if (metodo.equals("android:deleteDocument")) cancellati.add(dati.getParcelable("uri"));
            return new Bundle();
        }

        @Override
        public boolean onCreate() {
            return true;
        }

        @Override
        public Cursor query(Uri u, String[] colonne, String dove, String[] valori, String ordine) {
            return null;
        }

        @Override
        public String getType(Uri u) {
            return null;
        }

        @Override
        public Uri insert(Uri u, ContentValues v) {
            return null;
        }

        @Override
        public int delete(Uri u, String dove, String[] valori) {
            return 0;
        }

        @Override
        public int update(Uri u, ContentValues v, String dove, String[] valori) {
            return 0;
        }
    }

    @Test
    public void sceltaDiUnFile() throws Exception {
        apri();
        Uri[][] scelti = new Uri[1][];
        int[] risposte = {0};
        ValueCallback<Uri[]> r = u -> {
            scelti[0] = u;
            risposte[0]++;
        };
        assertTrue(pagina().getWebChromeClient().onShowFileChooser(campo("pagina"), r, null));
        Intent i = shadowOf(a).getNextStartedActivityForResult().intent;
        assertEquals("*/*", i.getType());
        Uri u = Uri.parse("content://prova/analisi.json");
        shadowOf(a).receiveResult(i, Activity.RESULT_OK, new Intent().setData(u));
        assertEquals(u, scelti[0][0]);
        pagina().getWebChromeClient().onShowFileChooser(campo("pagina"), r, null);
        shadowOf(a).receiveResult(shadowOf(a).getNextStartedActivityForResult().intent, Activity.RESULT_CANCELED, null);
        assertNull(scelti[0]);
        assertEquals("la pagina ha sempre una risposta", 2, risposte[0]);
    }

    @Test
    public void schermoETema() throws Exception {
        apri();
        int acceso = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
        ponte().schermoAcceso(true);
        ponte().tema(false);
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals(acceso, a.getWindow().getAttributes().flags & acceso);
        assertEquals(a.getColor(R.color.giorno), a.getWindow().getStatusBarColor());
        ponte().schermoAcceso(false);
        ponte().tema(true);
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals(0, a.getWindow().getAttributes().flags & acceso);
        assertEquals(a.getColor(R.color.notte), a.getWindow().getStatusBarColor());
    }

    /** Chi misurava era la pagina di prima: quella nuova non sa di dover spegnere. */
    @Test
    public void schermoAccesoSoloFinchéSiMisura() throws Exception {
        int acceso = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
        apri();
        ponte().schermoAcceso(true);
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals(acceso, a.getWindow().getAttributes().flags & acceso);
        uccidiAgente();
        attendi("un agente nuovo", () -> nati().size() == 2);
        paginaNuova();
        assertEquals(0, a.getWindow().getAttributes().flags & acceso);
        assertTrue("in primo piano si dice", ShadowAlertDialog.getLatestAlertDialog().isShowing());

        ponte().schermoAcceso(true);
        shadowOf(Looper.getMainLooper()).idle();
        ReflectionHelpers.callInstanceMethod(a, "mostraGuasto", ClassParameter.from(String.class, "prova"), ClassParameter.from(String.class, ""));
        assertEquals(0, a.getWindow().getAttributes().flags & acceso);
    }

    /** Niente finisce sotto l'orologio, la tacca, i tasti di Android o la tastiera. */
    @Test
    public void barreETastiera() {
        parti();
        View r = campo("radice");
        WindowInsets.Builder w = new WindowInsets.Builder();
        if (Build.VERSION.SDK_INT < 30) w.setSystemWindowInsets(Insets.of(0, 80, 0, 900));
        else w.setInsets(WindowInsets.Type.systemBars(), Insets.of(0, 80, 0, 48)).setInsets(WindowInsets.Type.displayCutout(), Insets.of(60, 0, 0, 0))
                .setInsets(WindowInsets.Type.ime(), Insets.of(0, 0, 0, 900));
        r.dispatchApplyWindowInsets(w.build());
        assertEquals(Insets.of(Build.VERSION.SDK_INT < 30 ? 0 : 60, 80, 0, 900), Insets.of(r.getPaddingLeft(), r.getPaddingTop(), r.getPaddingRight(), r.getPaddingBottom()));
    }

    /** Un errore del guscio chiude l'app: alla riapertura si vede che cosa è successo, una volta sola. */
    @Test
    public void cadutaDelGuscio() throws Exception {
        parti();
        Thread.getDefaultUncaughtExceptionHandler().uncaughtException(Thread.currentThread(), new IllegalStateException("prova di caduta"));
        c.pause().stop().destroy();
        parti();
        assertTrue(schermata(), schermata().contains("Polaris si è chiusa per un errore"));
        assertTrue(schermata(), schermata().contains("prova di caduta"));
        c.pause().stop().destroy();
        parti();
        assertEquals("", schermata());
    }

    @Test
    public void permessiDelManifest() throws Exception {
        String[] p = app.getPackageManager().getPackageInfo(app.getPackageName(), PackageManager.GET_PERMISSIONS).requestedPermissions;
        assertEquals(6, p.length);
        assertEquals("it.starnet.polaris", app.getPackageName());
    }
}
