package it.starnet.polaris;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.wifi.ScanResult;
import android.net.wifi.SupplicantState;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Collections;
import java.util.List;

/** Il Wi-Fi come lo dice Android: il collegamento, le reti vicine e la ricerca. Non salva niente. */
final class Wifi {
    private final Context c;
    private final WifiManager wm;
    private final LocationManager lm;

    Wifi(Context c) {
        this.c = c;
        wm = c.getApplicationContext().getSystemService(WifiManager.class);
        lm = c.getSystemService(LocationManager.class);
    }

    String posizione() {
        if (concesso(Manifest.permission.ACCESS_FINE_LOCATION)) return "precisa";
        return concesso(Manifest.permission.ACCESS_COARSE_LOCATION) ? "approssimativa" : "no";
    }

    private boolean concesso(String permesso) {
        return c.checkSelfPermission(permesso) == PackageManager.PERMISSION_GRANTED;
    }

    boolean posizioneAccesa() {
        return lm != null && lm.isLocationEnabled();
    }

    /** Il collegamento, null se non c'è. */
    private WifiInfo collegamento() {
        WifiInfo w = wm == null ? null : wm.getConnectionInfo();
        return w == null || w.getSupplicantState() != SupplicantState.COMPLETED ? null : w;
    }

    int velocita() {
        WifiInfo w = collegamento();
        return w == null ? 0 : Dati.positivo(w.getTxLinkSpeedMbps());
    }

    /** Il messaggio «wifi». */
    JSONObject messaggio() {
        WifiInfo w = collegamento();
        JSONObject collegata = w == null ? null : Dati.oggetto(
                "ssid", Dati.nomeRete(w.getSSID()), "bssid", Dati.accessPoint(w.getBSSID()), "rssi", w.getRssi(), "freq", Dati.positivo(w.getFrequency()),
                "tx", Dati.positivo(w.getTxLinkSpeedMbps()), "rx", Dati.positivo(w.getRxLinkSpeedMbps()),
                "maxTx", Build.VERSION.SDK_INT >= 30 ? Dati.positivo(Dal30.maxTx(w)) : 0,
                "maxRx", Build.VERSION.SDK_INT >= 30 ? Dati.positivo(Dal30.maxRx(w)) : 0,
                "standard", Build.VERSION.SDK_INT >= 30 ? Dati.generazione(Dal30.standard(w)) : 0,
                "sicurezza", Build.VERSION.SDK_INT >= 31 ? Dal31.sicurezza(w) : -1);
        // Prima di Android 11 il limite c'è sempre e non si può chiedere.
        return Dati.oggetto("tipo", "wifi", "acceso", acceso(), "posizione", posizione(), "posizioneAccesa", posizioneAccesa(),
                "limite", Build.VERSION.SDK_INT < 30 || wm == null || Dal30.limite(wm), "collegata", collegata);
    }

    private boolean acceso() {
        return wm != null && wm.isWifiEnabled();
    }

    /** Il messaggio «reti»: l'ultimo elenco che Android ha, fresco o no. */
    JSONObject reti(boolean fresche) {
        JSONArray reti = new JSONArray();
        for (ScanResult r : elenco()) {
            reti.put(Dati.oggetto(
                    "ssid", Build.VERSION.SDK_INT >= 33 ? Dal33.nomeRete(r) : Dati.nomeCercato(r.SSID),
                    "bssid", Dati.accessPoint(r.BSSID), "rssi", r.level, "freq", r.frequency,
                    "larghezza", Dati.larghezza(r.channelWidth), "centro0", r.centerFreq0, "centro1", r.centerFreq1,
                    "standard", Build.VERSION.SDK_INT >= 30 ? Dati.generazione(Dal30.standard(r)) : 0,
                    "capacita", r.capabilities == null ? "" : r.capabilities,
                    "etaMs", Math.max(0, SystemClock.elapsedRealtime() - r.timestamp / 1000),
                    "ie", Build.VERSION.SDK_INT >= 30 ? Dal30.elementi(r) : ""));
        }
        return Dati.oggetto("tipo", "reti", "fresche", fresche, "reti", reti);
    }

    private List<ScanResult> elenco() {
        try {
            List<ScanResult> l = wm == null ? null : wm.getScanResults();
            return l == null ? Collections.emptyList() : l;
        } catch (SecurityException senzaPermesso) {
            return Collections.emptyList();
        }
    }

    /** Chiede ad Android di cercare le reti vicine; null = partita, se no il motivo del rifiuto. */
    String cerca() {
        if (!acceso()) return "spento";
        if (!posizione().equals("precisa")) return "permesso";
        if (!posizioneAccesa()) return "posizione";
        try {
            return wm.startScan() ? null : "limite";
        } catch (SecurityException e) {
            return "permesso";
        }
    }
}
