package it.starnet.polaris;

import android.net.wifi.WifiManager;

final class Dal30 {
    static boolean limite(WifiManager w) {
        return w.isScanThrottleEnabled();
    }
}
