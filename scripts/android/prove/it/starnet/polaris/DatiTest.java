package it.starnet.polaris;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.ByteArrayOutputStream;
import java.net.InetAddress;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/** Le parti pure del guscio, in Java normale. */
public class DatiTest {
    @Test
    public void oggetto() {
        assertEquals("{\"tipo\":\"cercata\",\"id\":3,\"partita\":true}", Dati.oggetto("tipo", "cercata", "id", 3, "partita", true, "perche", null).toString());
        assertEquals("{\"ssid\":\"a\\\"b\\n\"}", Dati.oggetto("ssid", "a\"b\n").toString());
    }

    @Test
    public void modello() {
        assertEquals("Samsung SM-S918B", Dati.modello("samsung", "SM-S918B"));
        assertEquals("OnePlus Nord", Dati.modello("OnePlus", "OnePlus Nord"));
        assertEquals("Google Pixel 9", Dati.modello("Google", "Pixel 9"));
        assertEquals("Telefono Android", Dati.modello("", null));
        assertEquals("X1", Dati.modello("unknown", "X1"));
    }

    @Test
    public void nomiDelleReti() {
        assertEquals("Casa", Dati.nomeRete("\"Casa\""));
        assertEquals("Con \"virgolette\"", Dati.nomeRete("\"Con \"virgolette\"\""));
        assertEquals("", Dati.nomeRete("<unknown ssid>"));
        assertEquals("", Dati.nomeRete("0x"));
        assertEquals("", Dati.nomeRete((String) null));
        // Un nome che non è UTF-8 arriva in esadecimale: «caff», 0xE8.
        assertEquals("caff\uFFFD", Dati.nomeRete("63616666e8"));
        assertEquals("", Dati.nomeRete("000000"));
        assertEquals("perché", Dati.nomeRete("perché".getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        assertEquals("", Dati.nomeRete(new byte[0]));
        // Un elenco dà il nome senza virgolette: quelle che ci sono fanno parte del nome.
        assertEquals("\"Casa\"", Dati.nomeCercato("\"Casa\""));
        assertEquals("", Dati.nomeCercato("\0\0\0"));
        assertEquals("", Dati.nomeCercato(null));
    }

    @Test
    public void accessPoint() {
        assertEquals("aa:bb:cc:dd:ee:ff", Dati.accessPoint("aa:bb:cc:dd:ee:ff"));
        assertEquals("", Dati.accessPoint("02:00:00:00:00:00"));
        assertEquals("", Dati.accessPoint("00:00:00:00:00:00"));
        assertEquals("", Dati.accessPoint(null));
    }

    @Test
    public void generazioniELarghezze() {
        // Costanti di Android: 4 = 802.11n, 5 = ac, 6 = ax, 7 = ad (60 GHz), 8 = be.
        int[] android = {0, 1, 4, 5, 6, 7, 8, -1}, nostre = {0, 1, 4, 5, 6, 0, 7, 0};
        for (int i = 0; i < android.length; i++) assertEquals(nostre[i], Dati.generazione(android[i]));
        int[] mhz = {20, 40, 80, 160, 160, 320};
        for (int i = 0; i < mhz.length; i++) assertEquals(mhz[i], Dati.larghezza(i));
        assertEquals(0, Dati.larghezza(-1));
        assertEquals(0, Dati.larghezza(6));
        assertEquals(0, Dati.positivo(-1));
        assertEquals(866, Dati.positivo(866));
    }

    /** Il formato che legge windows/internal/ie: id, lunghezza, contenuto; per l'id 255 l'id esteso è il primo byte. */
    @Test
    public void informationElement() {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        Dati.elemento(b, 0, 0, new byte[]{'C', 'a'});
        Dati.elemento(b, 255, 35, new byte[]{1, 2});
        Dati.elemento(b, 221, 0, new byte[0]);
        assertArrayEquals(new byte[]{0, 2, 'C', 'a', (byte) 255, 3, 35, 1, 2, (byte) 221, 0}, b.toByteArray());
        // Più di 255 byte non stanno nella lunghezza: si salta, senza rovinare quelli dopo.
        Dati.elemento(b, 1, 0, new byte[256]);
        Dati.elemento(b, 255, 1, new byte[255]);
        assertEquals(11, b.size());
        Dati.elemento(b, 1, 0, new byte[255]);
        assertEquals(11 + 257, b.size());
    }

    @Test
    public void indirizzi() throws Exception {
        assertEquals("192.168.1.23", Dati.indirizzo(InetAddress.getByName("192.168.1.23")));
        InetAddress zona = java.net.Inet6Address.getByAddress(null, InetAddress.getByName("fe80::1").getAddress(), 5);
        assertEquals("fe80:0:0:0:0:0:0:1%5", zona.getHostAddress());
        assertEquals("fe80:0:0:0:0:0:0:1", Dati.indirizzo(zona));
    }

    @Test
    public void versioneWebView() {
        String prima = "Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 ";
        assertEquals(139, Dati.versioneWebView(prima + "Chrome/139.0.7258.62 Mobile Safari/537.36"));
        assertEquals(74, Dati.versioneWebView(prima + "Chrome/74.0.3729.185 Mobile Safari/537.36"));
        assertEquals(0, Dati.versioneWebView(prima + "Mobile Safari/537.36"));
    }

    @Test
    public void guasti() {
        assertEquals("2", Dati.uscita(2));
        assertEquals("159 (Android ha vietato una chiamata di sistema)", Dati.uscita(159));
        List<String> r = new ArrayList<>(Collections.nCopies(40, "riga"));
        assertEquals(25, Dati.righeUtili(r).split("\n").length);
        // L'errore di Go comincia con «panic:»: le righe prima non servono, e quelle dopo non si tagliano.
        r.set(3, "panic: assurdo");
        assertEquals("panic: assurdo", Dati.righeUtili(r).split("\n")[0]);
        assertEquals(37, Dati.righeUtili(r).split("\n").length);
        assertEquals("", Dati.righeUtili(Arrays.asList()));
    }

    /** Una chiamata vietata da Android: la causa sta nelle prime righe, e dopo ne arrivano più di cento con lo stato del processore. */
    @Test
    public void tracciaLunga() {
        List<String> r = new ArrayList<>();
        for (int i = 0; i < 100; i++) Dati.accoda(r, "Polaris: riga di prima");
        assertEquals(61, r.size());
        Dati.accoda(r, "SIGSYS: bad system call");
        for (int i = 2; i <= 150; i++) Dati.accoda(r, "riga " + i);
        String[] s = Dati.righeUtili(r).split("\n");
        assertEquals(61, s.length);
        assertEquals("SIGSYS: bad system call", s[0]);
        assertEquals("riga 40", s[39]);
        assertEquals("(…)", s[40]);
        assertEquals("riga 131", s[41]);
        assertEquals("riga 150", s[60]);
    }

    @Test
    public void cadute() {
        ArrayDeque<Long> c = new ArrayDeque<>();
        // Una ogni quattro minuti: è lo stesso lavoro che cade ogni volta.
        assertFalse(Dati.troppeCadute(c, 0));
        assertFalse(Dati.troppeCadute(c, 240_000));
        assertTrue(Dati.troppeCadute(c, 480_000));
        c.clear();
        for (int i = 0; i < 5; i++) assertFalse(Dati.troppeCadute(c, i * 400_000L));
    }
}
