package it.starnet.polaris;

import android.app.Activity;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiSsid;
import android.window.OnBackInvokedDispatcher;

/** Le chiamate nate con Android 13 (API 33): vedi Dal30. */
final class Dal33 {
    private Dal33() { }

    static String nomeRete(ScanResult r) {
        WifiSsid s = r.getWifiSsid();
        return s == null ? "" : Dati.nomeRete(s.getBytes());
    }

    static void indietro(Activity a, Runnable fai) {
        a.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, fai::run);
    }
}
