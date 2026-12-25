package it.prova.rete;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** Prova di costruzione: pagine dagli asset su un dominio riservato, senza librerie esterne. */
public class Principale extends Activity {
    static final String CASA = "appassets.androidplatform.net";
    WebView w;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        w = new WebView(this);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        w.addJavascriptInterface(new Ponte(), "agente");
        w.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!CASA.equals(u.getHost())) return testo(403, "text/plain", "bloccato");
                String p = u.getPath();
                if (p.startsWith("/api/")) return testo(200, "application/json", "{\"ok\":true}");
                try { return new WebResourceResponse(tipo(p), "utf-8", getAssets().open("ui" + (p.equals("/") ? "/index.html" : p))); }
                catch (IOException e) { return testo(404, "text/plain", "manca"); }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !CASA.equals(r.getUrl().getHost()); }
        });
        setContentView(w);
        w.loadUrl("https://" + CASA + "/");
    }
    static WebResourceResponse testo(int stato, String tipo, String t) {
        WebResourceResponse r = new WebResourceResponse(tipo, "utf-8", new ByteArrayInputStream(t.getBytes(StandardCharsets.UTF_8)));
        r.setStatusCodeAndReasonPhrase(stato, stato == 200 ? "OK" : "Errore"); return r;
    }
    static String tipo(String p) {
        return p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".ogg") ? "audio/ogg" : p.endsWith(".woff2") ? "font/woff2"
             : p.endsWith(".svg") ? "image/svg+xml" : p.endsWith(".ico") ? "image/x-icon" : "text/html";
    }
    class Ponte { @JavascriptInterface public String cerca(String rete) { return Scansione.json(rete); } }
}
