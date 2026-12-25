package it.starnet.polaris;

import android.net.wifi.WifiInfo;

/** Le chiamate nate con Android 12 (API 31): vedi Dal30. */
final class Dal31 {
    private Dal31() { }

    static int sicurezza(WifiInfo w) {
        return w.getCurrentSecurityType();
    }
}
