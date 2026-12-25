package it.starnet.polaris;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * L'agente: il programma Go dentro l'APK, avviato come processo. Una riga JSON per messaggio nei due versi; alla fine di stdin si chiude
 * da solo, quindi non resta mai orfano. Se muore riparte; se muore di continuo si ferma e lo dice. Ce n'è sempre uno solo.
 */
final class Agente {
    interface Ascolto {
        /** Partito, o ripartito: non sa niente, gli si manda tutto dall'inizio. */
        void partito();

        void messaggio(JSONObject m);

        /** Si è fermato da solo e sta per ripartire: quello che stava facendo è perso. */
        void caduto(String dettagli);

        /** Non parte, o si ferma di continuo: da solo non riprova più. */
        void guasto(String titolo, String dettagli);
    }

    private static Agente attuale;

    private final String programma;
    private final File dati;
    private final Map<String, String> ambiente;
    private final Ascolto ascolto;
    /** Quello di prima, finché non ha finito. */
    private Agente precedente;
    private final Thread filo = new Thread(this::vita, "agente");
    /** Un filo solo per scrivere: chi manda non aspetta mai. Se l'agente non legge, si perdono i messaggi più vecchi. */
    private final ThreadPoolExecutor scrittore = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(64),
            r -> new Thread(r, "agente-stdin"), new ThreadPoolExecutor.DiscardOldestPolicy());
    private final List<String> righe = new ArrayList<>();
    private volatile Process processo;
    private boolean davanti = true, chiuso;

    Agente(String programma, File dati, Map<String, String> ambiente, Ascolto ascolto) {
        this.programma = programma;
        this.dati = dati;
        this.ambiente = ambiente;
        this.ascolto = ascolto;
        synchronized (Agente.class) {
            precedente = attuale;
            attuale = this;
        }
    }

    void parti() {
        if (precedente != null) precedente.chiudi();
        filo.start();
    }

    private void vita() {
        ArrayDeque<Long> morti = new ArrayDeque<>();
        try {
            if (precedente != null) precedente.filo.join();
            precedente = null;
            while (aspettaDavanti()) {
                Process p;
                try {
                    p = avvia();
                } catch (IOException e) {
                    ascolto.guasto("Il motore di Polaris non parte", "Avvio: " + e.getMessage());
                    return;
                }
                if (p == null) return;
                synchronized (righe) {
                    righe.clear();
                }
                Thread errori = new Thread(() -> leggiErrori(p.getErrorStream()), "agente-stderr");
                errori.start();
                ascolto.partito();
                leggi(p.getInputStream());
                int codice = p.waitFor();
                // In secondo piano Android chiude i programmi quando gli serve memoria: non è un guasto.
                boolean diAndroid = codice == 137 && !eDavanti();
                errori.join(1000);
                if (eChiuso()) return;
                if (diAndroid) continue;
                String uscita = "Codice d'uscita: " + Dati.uscita(codice);
                if (Dati.troppeCadute(morti, System.nanoTime() / 1_000_000)) {
                    ascolto.guasto("Il motore di Polaris continua a fermarsi", uscita);
                    return;
                }
                ascolto.caduto(uscita);
                Thread.sleep(500L * morti.size());
            }
        } catch (InterruptedException e) {
            chiudi();
        }
    }

    /** In secondo piano Android può chiudere il processo quando vuole: si riparte quando l'app torna davanti. */
    private synchronized boolean aspettaDavanti() throws InterruptedException {
        while (!davanti && !chiuso) wait();
        return !chiuso;
    }

    private synchronized boolean eDavanti() {
        return davanti;
    }

    private synchronized boolean eChiuso() {
        return chiuso;
    }

    /** null se intanto l'app si è chiusa. Il processo parte fuori dal blocco: il filo principale non deve aspettarlo. */
    private Process avvia() throws IOException, InterruptedException {
        if (eChiuso()) return null;
        ProcessBuilder b = new ProcessBuilder(programma, "--dati", dati.getPath()).directory(dati);
        b.environment().putAll(ambiente);
        Process p = b.start();
        synchronized (this) {
            if (!chiuso) return processo = p;
        }
        p.destroyForcibly().waitFor();
        return null;
    }

    private void leggi(InputStream in) {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            for (String s; (s = r.readLine()) != null; ) {
                try {
                    ascolto.messaggio(new JSONObject(s));
                } catch (JSONException e) {
                    aggiungi("(riga che non si capisce) " + s);
                }
            }
        } catch (IOException fine) {
            // Il processo è stato chiuso: vale come la fine delle righe.
        }
    }

    private void leggiErrori(InputStream in) {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            for (String s; (s = r.readLine()) != null; ) aggiungi(s);
        } catch (IOException fine) {
            // Come sopra.
        }
    }

    private void aggiungi(String riga) {
        synchronized (righe) {
            Dati.accoda(righe, riga.length() > 300 ? riga.substring(0, 300) + "…" : riga);
        }
    }

    /** Le righe di stderr che servono a capire un guasto, dall'ultimo avvio. */
    String ultimeRighe() {
        synchronized (righe) {
            return Dati.righeUtili(righe);
        }
    }

    void manda(JSONObject m) {
        byte[] riga = (m + "\n").getBytes(StandardCharsets.UTF_8);
        Process p = processo;
        if (p == null || eChiuso()) return;
        scrittore.execute(() -> {
            try {
                OutputStream o = p.getOutputStream();
                o.write(riga);
                o.flush();
            } catch (IOException morto) {
                // L'agente si è fermato: quando riparte riceve tutto di nuovo.
            }
        });
    }

    synchronized void davanti(boolean si) {
        davanti = si;
        notifyAll();
    }

    /** Chiude stdin; chi dopo due secondi è ancora vivo si termina. Non aspetta. */
    synchronized void chiudi() {
        if (chiuso) return;
        chiuso = true;
        notifyAll();
        Process p = processo;
        if (p != null) {
            scrittore.execute(() -> {
                try {
                    p.getOutputStream().close();
                } catch (IOException giaChiuso) {
                    // È quello che si voleva.
                }
            });
            new Thread(() -> {
                try {
                    if (!p.waitFor(2, TimeUnit.SECONDS)) p.destroyForcibly();
                } catch (InterruptedException e) {
                    p.destroyForcibly();
                }
            }, "agente-fine").start();
        }
        scrittore.shutdown();
    }
}
