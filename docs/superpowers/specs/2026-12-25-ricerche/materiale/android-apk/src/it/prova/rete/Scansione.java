package it.prova.rete;

import android.system.*;
import java.io.FileDescriptor;
import java.net.*;
import java.util.*;

/** Un socket ICMP collegato per indirizzo, con l'errore restituito dal sistema: risponde, muto o assente. Senza MAC. */
class Scansione {
    static final int IP_RECVERR = 11;   // non c'è in OsConstants
    static String json(String rete) {
        StringBuilder out = new StringBuilder("["); StructPollfd[] p = new StructPollfd[254];
        try {
            for (int i = 0; i < 254; i++) {
                FileDescriptor f = Os.socket(OsConstants.AF_INET, OsConstants.SOCK_DGRAM, OsConstants.IPPROTO_ICMP);
                Os.setsockoptInt(f, OsConstants.IPPROTO_IP, IP_RECVERR, 1);
                Os.connect(f, InetAddress.getByName(rete + "." + (i + 1)), 0);
                Os.write(f, new byte[]{8, 0, 0, 0, 0, 0, 0, (byte) i, 'p'}, 0, 9);
                p[i] = new StructPollfd(); p[i].fd = f; p[i].events = (short) OsConstants.POLLIN; Thread.sleep(2);
            }
            long fine = System.nanoTime() + 3_500_000_000L; String[] esito = new String[254]; Arrays.fill(esito, "muto");
            while (System.nanoTime() < fine) {
                Os.poll(p, 100);
                for (int i = 0; i < 254; i++) if (p[i].fd != null && p[i].revents != 0) {
                    try { Os.read(p[i].fd, new byte[64], 0, 64); esito[i] = "risponde"; }
                    catch (ErrnoException e) { esito[i] = e.errno == OsConstants.EHOSTUNREACH ? "assente" : "errore " + OsConstants.errnoName(e.errno); }
                    Os.close(p[i].fd); p[i].fd = null;
                }
            }
            for (int i = 0; i < 254; i++) { if (p[i].fd != null) Os.close(p[i].fd); if (!esito[i].equals("assente")) out.append("[\"").append(rete).append('.').append(i + 1).append("\",\"").append(esito[i]).append("\"],"); }
        } catch (Exception e) { return "{\"errore\":\"" + e.getClass().getSimpleName() + "\"}"; }
        return out.append("null]").toString();
    }
}
