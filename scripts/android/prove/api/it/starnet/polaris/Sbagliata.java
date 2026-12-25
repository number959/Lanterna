package it.starnet.polaris;

import android.net.wifi.WifiManager;
import android.os.Build;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/** Per provare scripts/android/ControllaApi.java: quattro errori, uno per metodo, e due usi giusti. Il numero della riga conta. */
final class Sbagliata {
    boolean api30(WifiManager w) {
        return w.isScanThrottleEnabled(); // riga 13
    }

    boolean senzaControllo(WifiManager w) {
        return Dal30.limite(w); // riga 17
    }

    boolean controlloVecchio(WifiManager w) {
        return Build.VERSION.SDK_INT >= 29 && Dal30.limite(w); // riga 21
    }

    String javaNuovo(Path p) throws IOException {
        return Files.readString(p); // riga 25
    }

    boolean giusto(WifiManager w) {
        return Build.VERSION.SDK_INT < 30 || Dal30.limite(w);
    }

    int giustoAnche(WifiManager w) {
        return Build.VERSION.SDK_INT >= 30 && Dal30.limite(w) ? 1 : 0;
    }
}
