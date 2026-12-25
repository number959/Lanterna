package it.starnet.polaris;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Le parti che non chiamano Android: da quello che Android dà ai valori del contratto con l'agente e con la pagina
 * (docs/superpowers/specs/2026-12-25-app-android-design.md, §4 e §5). Si provano in Java normale.
 */
final class Dati {
    private Dati() { }

    /** Un oggetto JSON da nomi e valori alternati, nell'ordine dato; un valore null non si scrive. */
    static JSONObject oggetto(Object... v) {
        JSONObject o = new JSONObject();
        try {
            for (int i = 0; i < v.length; i += 2) o.put((String) v[i], v[i + 1]);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
        return o;
    }

    /** «samsung» e «SM-S918B» danno «Samsung SM-S918B»; la marca non si ripete se il modello la dice già. */
    static String modello(String marca, String modello) {
        String a = marca == null || marca.equals("unknown") ? "" : marca.trim(), b = modello == null ? "" : modello.trim();
        if (a.isEmpty() || b.toLowerCase(Locale.ROOT).startsWith(a.toLowerCase(Locale.ROOT))) return b.isEmpty() ? "Telefono Android" : b;
        return (a.substring(0, 1).toUpperCase(Locale.ROOT) + a.substring(1) + " " + b).trim();
    }

    /** Il nome della rete come lo dà WifiInfo: fra virgolette, in esadecimale se non è UTF-8, «<unknown ssid>» se è nascosto. */
    static String nomeRete(String s) {
        if (s == null || s.equals("<unknown ssid>") || s.equals("0x")) return "";
        if (s.length() > 1 && s.startsWith("\"") && s.endsWith("\"")) return s.substring(1, s.length() - 1);
        String cifre = s.startsWith("0x") ? s.substring(2) : s;
        if (!cifre.matches("([0-9a-fA-F]{2})+")) return s;
        byte[] b = new byte[cifre.length() / 2];
        for (int i = 0; i < b.length; i++) b[i] = (byte) Integer.parseInt(cifre.substring(2 * i, 2 * i + 2), 16);
        return nomeRete(b);
    }

    /** Il nome della rete dai suoi byte; i byte che non sono UTF-8 diventano U+FFFD, come sul PC. Vuoto o tutto zeri = nascosto. */
    static String nomeRete(byte[] b) {
        String s = new String(b, StandardCharsets.UTF_8);
        return s.replace("\0", "").isEmpty() ? "" : s;
    }

    /** Il nome di una rete vicina (ScanResult.SSID): senza virgolette, vuoto o tutto zeri se è nascosto. */
    static String nomeCercato(String s) {
        return s == null || s.equals("<unknown ssid>") || s.replace("\0", "").isEmpty() ? "" : s;
    }

    /** L'indirizzo dell'access point; quello finto che Android dà senza permesso vale come assente. */
    static String accessPoint(String b) {
        return b == null || b.equals("02:00:00:00:00:00") || b.equals("00:00:00:00:00:00") ? "" : b;
    }

    /** Per Android -1 vuol dire «non lo so»; nel contratto è 0. */
    static int positivo(int n) {
        return Math.max(n, 0);
    }

    /** Da ScanResult.WIFI_STANDARD_* alla generazione: per Android il Wi-Fi 7 vale 8, e il 7 è l'802.11ad a 60 GHz, che non ha un numero. */
    static int generazione(int standard) {
        switch (standard) {
            case 1: case 4: case 5: case 6: return standard;
            case 8: return 7;
            default: return 0;
        }
    }

    /** Da ScanResult.CHANNEL_WIDTH_* ai MHz; 80+80 vale 160, come in windows/internal/ie. */
    static int larghezza(int codice) {
        int[] mhz = {20, 40, 80, 160, 160, 320};
        return codice >= 0 && codice < mhz.length ? mhz[codice] : 0;
    }

    /** Accoda un Information Element nel formato che legge windows/internal/ie: id, lunghezza, contenuto (con l'id esteso in testa). */
    static void elemento(ByteArrayOutputStream fuori, int id, int idExt, byte[] contenuto) {
        int n = contenuto.length + (id == 255 ? 1 : 0);
        if (n > 255) return;
        fuori.write(id);
        fuori.write(n);
        if (id == 255) fuori.write(idExt);
        fuori.write(contenuto, 0, contenuto.length);
    }

    /** L'indirizzo senza la zona («%wlan0»), che in un prefisso non può stare. */
    static String indirizzo(InetAddress a) {
        String s = a.getHostAddress();
        int zona = s.indexOf('%');
        return zona < 0 ? s : s.substring(0, zona);
    }

    /** La versione di Chromium dentro la WebView, 0 se non si capisce. Non quella del pacchetto: certe marche si numerano a modo loro. */
    static int versioneWebView(String userAgent) {
        Matcher m = Pattern.compile("Chrome/(\\d{1,6})").matcher(userAgent);
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    /** Il codice d'uscita di un processo, spiegato quando dice qualcosa a chi lo legge. */
    static String uscita(int codice) {
        switch (codice) {
            case 137: return "137 (chiuso da Android: di solito manca memoria)";
            case 139: return "139 (errore di memoria nel programma)";
            case 159: return "159 (Android ha vietato una chiamata di sistema)";
            default: return String.valueOf(codice);
        }
    }

    /** Segna una caduta e dice se sono troppe: tre in dieci minuti, perché chi rifà lo stesso lavoro cade sempre allo stesso punto. */
    static boolean troppeCadute(ArrayDeque<Long> cadute, long ora) {
        cadute.add(ora);
        while (ora - cadute.peek() > 600_000) cadute.poll();
        return cadute.size() >= 3;
    }

    /** Dove comincia l'errore con cui si è fermato un programma Go, -1 se non c'è. Un segnale, come SIGSYS, si presenta con il suo nome. */
    private static int errore(List<String> righe) {
        for (int i = 0; i < righe.size(); i++) {
            String r = righe.get(i);
            if (r.startsWith("panic:") || r.startsWith("fatal error:") || r.startsWith("SIG")) return i;
        }
        return -1;
    }

    /** Accoda una riga e ne tiene una sessantina, le ultime. Un errore di Go dice subito la causa e poi va avanti per centinaia: le sue prime 40 restano. */
    static void accoda(List<String> righe, String riga) {
        righe.add(riga);
        if (righe.size() <= 61) return;
        if (errore(righe) == 0) {
            righe.remove(41);
            righe.set(40, "(…)");
        } else {
            righe.remove(0);
        }
    }

    /** Le righe da mostrare: dall'inizio dell'errore di Go se c'è, se no le ultime. Una schermata ne contiene poche. */
    static String righeUtili(List<String> righe) {
        int errore = errore(righe), da = errore >= 0 ? errore : Math.max(0, righe.size() - 25);
        return String.join("\n", righe.subList(da, righe.size()));
    }
}
