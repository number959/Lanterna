package it.starnet.polaris;

import android.webkit.JavascriptInterface;

/** Quello che la pagina può chiedere al telefono: window.PolarisTelefono. La WebView chiama da un filo suo. */
final class Ponte {
    private final Principale app;

    Ponte(Principale app) {
        this.app = app;
    }

    @JavascriptInterface
    public String stato() {
        return app.stato();
    }

    @JavascriptInterface
    public void chiediPosizione() {
        app.runOnUiThread(app::chiediPosizione);
    }

    @JavascriptInterface
    public void impostazioni(String quale) {
        app.runOnUiThread(() -> app.impostazioni(quale));
    }

    @JavascriptInterface
    public boolean salva(String nome, String tipo, String base64) {
        return app.salva(nome, tipo, base64);
    }

    @JavascriptInterface
    public void schermoAcceso(boolean si) {
        app.runOnUiThread(() -> app.schermoAcceso(si));
    }

    @JavascriptInterface
    public void tema(boolean scuro) {
        app.runOnUiThread(() -> app.tema(scuro));
    }
}
