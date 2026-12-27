package it.starnet.polaris;

import android.net.wifi.WifiInfo;
import android.os.Build;

/** Le chiamate nate con Android 12 (API 31): vedi Dal30. */
final class Dal31 {
    private Dal31() { }

    static int sicurezza(WifiInfo w) {
        return w.getCurrentSecurityType();
    }

    /** Il processore, come «Qualcomm SM8550»; «unknown» se il produttore non lo dice. */
    static String chip() {
        return Dati.modello(Build.SOC_MANUFACTURER, Build.SOC_MODEL);
    }
}
