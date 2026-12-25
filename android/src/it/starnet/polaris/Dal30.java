package it.starnet.polaris;

import android.graphics.Insets;
import android.net.LinkProperties;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;

import java.io.ByteArrayOutputStream;
import java.net.InetAddress;
import java.nio.ByteBuffer;
import java.util.Base64;
import java.util.List;

/**
 * Le chiamate nate con Android 11 (API 30). Ogni classe DalNN si usa solo dentro «if (Build.VERSION.SDK_INT >= NN)»:
 * scripts/android/ControllaApi.java ferma la costruzione se una chiamata più nuova di Android 10 sta altrove.
 */
final class Dal30 {
    private Dal30() { }

    static boolean limite(WifiManager wm) {
        return wm.isScanThrottleEnabled();
    }

    static int maxTx(WifiInfo w) {
        return w.getMaxSupportedTxLinkSpeedMbps();
    }

    static int maxRx(WifiInfo w) {
        return w.getMaxSupportedRxLinkSpeedMbps();
    }

    static int standard(WifiInfo w) {
        return w.getWifiStandard();
    }

    static int standard(ScanResult r) {
        return r.getWifiStandard();
    }

    /** Gli Information Element annunciati dall'access point, uno di fila all'altro, in base64. */
    static String elementi(ScanResult r) {
        List<ScanResult.InformationElement> elementi;
        try {
            elementi = r.getInformationElements();
        } catch (NullPointerException nessuno) {
            // Android non prevede che manchino del tutto.
            return "";
        }
        ByteArrayOutputStream fuori = new ByteArrayOutputStream();
        for (ScanResult.InformationElement e : elementi) {
            ByteBuffer b = e.getBytes();
            byte[] contenuto = new byte[b.remaining()];
            b.get(contenuto);
            Dati.elemento(fuori, e.getId(), e.getIdExt(), contenuto);
        }
        return Base64.getEncoder().encodeToString(fuori.toByteArray());
    }

    static InetAddress dhcp(LinkProperties lp) {
        return lp.getDhcpServerAddress();
    }

    /** Tiene il contenuto fuori da barre, tacca e tastiera. */
    static WindowInsets bordi(View v, WindowInsets w) {
        Insets i = w.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        v.setPadding(i.left, i.top, i.right, i.bottom);
        return WindowInsets.CONSUMED;
    }

    /** Icone scure sulle barre chiare, e viceversa. */
    static void icone(Window w, boolean scure) {
        int m = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        w.getInsetsController().setSystemBarsAppearance(scure ? m : 0, m);
    }
}
