import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/** Fa la parte di shouldInterceptRequest: metodo, indirizzo e intestazioni, mai il corpo. Chiama l'agente Go nello stesso processo. */
public class Ponte {
  static native byte[] rispondi(byte[] richiesta);

  static String[] chiedi(String metodo, String via, String corpo) {
    String r = metodo + " " + via + " HTTP/1.1\r\nHost: appassets.androidplatform.net\r\nOrigin: https://appassets.androidplatform.net\r\nSec-Fetch-Site: same-origin\r\n"
        + (metodo.equals("POST") ? "Content-Type: application/json\r\nX-Corpo: " + java.net.URLEncoder.encode(corpo, StandardCharsets.UTF_8).replace("+", "%20") + "\r\nContent-Length: 0\r\n" : "") + "\r\n";
    byte[] b = rispondi(r.getBytes(StandardCharsets.UTF_8));
    String t = new String(b, StandardCharsets.ISO_8859_1);
    int i = t.indexOf("\r\n\r\n");
    return new String[] { t.substring(9, 12), t.substring(0, i), t.substring(i + 4) };
  }

  public static void main(String[] a) throws Exception {
    System.load(a[0]);
    long t = System.nanoTime();
    for (String[] q : new String[][] { { "GET", "/", "" }, { "GET", "/api/info", "" }, { "GET", "/api/progress", "" }, { "POST", "/api/inventory", "{\"authorized\":false}" }, { "POST", "/api/inventory", "{\"authorized\":true,\"subnet\":\"8.8.8.0/24\"}" }, { "GET", "/api/inventario", "" } }) {
      String[] r = chiedi(q[0], q[1], q[2]);
      System.out.printf("%5.1f ms %s %s -> %s, %d byte, %s%n", (System.nanoTime() - t) / 1e6, q[0], q[1], r[0], r[2].length(), r[2].length() < 200 ? r[2].trim() : r[1].replaceAll("(?s).*?(Content-Type: [^\r]*).*", "$1"));
      t = System.nanoTime();
    }
    // Il file più grande della pagina e mille letture piccole, da più fili insieme come fa la WebView.
    String js = null;
    java.util.regex.Matcher m = java.util.regex.Pattern.compile("assets/index-[^\"]+\\.js").matcher(chiedi("GET", "/", "")[2]);
    if (m.find()) js = "/" + m.group();
    t = System.nanoTime();
    int n = chiedi("GET", js, "")[2].length();
    System.out.printf("%s: %d byte in %.1f ms%n", js, n, (System.nanoTime() - t) / 1e6);
    t = System.nanoTime();
    var lavori = new ArrayList<Thread>();
    var male = new java.util.concurrent.atomic.AtomicInteger();
    for (int f = 0; f < 8; f++) { Thread x = new Thread(() -> { for (int k = 0; k < 125; k++) if (!chiedi("GET", "/api/info", "")[0].equals("200")) male.incrementAndGet(); }); x.start(); lavori.add(x); }
    for (Thread x : lavori) x.join();
    System.out.printf("1000 letture da 8 fili: %.0f ms, sbagliate %d%n", (System.nanoTime() - t) / 1e6, male.get());
    var miei = new HashSet<String>();
    try (var d = Files.newDirectoryStream(Path.of("/proc/self/fd"))) { for (Path p : d) try { String l = Files.readSymbolicLink(p).toString(); if (l.startsWith("socket:")) miei.add(l); } catch (Exception e) { } }
    System.out.println("socket aperti da questo processo: " + miei.size());
    int ascolto = 0;
    for (String f : new String[] { "tcp", "tcp6", "udp", "udp6", "unix" }) {
      Path q = Path.of("/proc/self/net/" + f);
      if (!Files.exists(q)) continue;
      for (String r : Files.readAllLines(q)) for (String l : miei) {
        String nodo = l.substring(8, l.length() - 1);
        if (Arrays.asList(r.trim().split("\\s+")).contains(nodo)) { System.out.println("  " + f + ": " + r.trim()); if (f.startsWith("tcp") && r.trim().split("\\s+")[3].equals("0A")) ascolto++; }
      }
    }
    System.out.println("in ascolto: " + ascolto);
  }
}
