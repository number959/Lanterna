import org.codehaus.mojo.animal_sniffer.SignatureChecker;
import org.codehaus.mojo.animal_sniffer.logging.Logger;
import org.objectweb.asm.ClassReader;
import org.objectweb.asm.ClassVisitor;
import org.objectweb.asm.Handle;
import org.objectweb.asm.Label;
import org.objectweb.asm.MethodVisitor;
import org.objectweb.asm.Opcodes;

import java.io.IOException;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Cerca le chiamate che su un Android più vecchio fermerebbero l'app con NoSuchMethodError. Due regole:
 * 1. le classi DalNN possono usare le API fino alla NN, tutte le altre solo quelle di Android 10 (API 29), Java compreso: lo dicono gli
 *    elenchi pubblici di gummy-bears, letti da animal-sniffer;
 * 2. una classe DalNN si usa solo dentro «SDK_INT >= NN» (se, operatore ?:, oppure «SDK_INT &lt; NN ||»), scritto lì e non in una variabile.
 * Uso: java -cp animal-sniffer.jar:asm.jar ControllaApi.java cartella-delle-classi deposito
 */
public class ControllaApi {
    private static final int MINIMA = 29;
    private static final Pattern DAL = Pattern.compile("(?:.*/)?Dal(\\d+)(?:\\$.*)?");
    private static final Set<String> errori = new TreeSet<>();

    public static void main(String[] a) throws Exception {
        Path radice = Path.of(a[0]);
        List<Path> classi;
        try (Stream<Path> s = Files.walk(radice)) {
            classi = s.filter(p -> p.toString().endsWith(".class")).sorted().collect(Collectors.toList());
        }
        if (classi.isEmpty()) throw new IOException("Nessuna classe in " + radice);
        Map<Integer, SignatureChecker> elenchi = new HashMap<>();
        for (Path p : classi) {
            String nome = radice.relativize(p).toString().replace(".class", "");
            int livello = livello(nome);
            if (!elenchi.containsKey(livello)) {
                Path elenco = Path.of(a[1], "gummy-bears-api-" + livello + "-0.16.0.signature");
                SignatureChecker c = new SignatureChecker(Files.newInputStream(elenco), Set.of("it.starnet.polaris.*"), registro(livello));
                c.setSourcePath(List.of());
                elenchi.put(livello, c);
            }
            elenchi.get(livello).process(p.toFile());
            new ClassReader(Files.readAllBytes(p)).accept(controlli(nome, livello), 0);
        }
        errori.forEach(System.err::println);
        if (!errori.isEmpty()) {
            System.err.println("Chiamate più nuove di Android 10 senza controllo: " + errori.size());
            System.exit(1);
        }
        System.out.println("    " + classi.size() + " classi, nessuna chiamata troppo nuova");
    }

    private static int livello(String classe) {
        Matcher m = DAL.matcher(classe);
        return m.matches() ? Integer.parseInt(m.group(1)) : MINIMA;
    }

    private static Logger registro(int livello) {
        return (Logger) Proxy.newProxyInstance(Logger.class.getClassLoader(), new Class<?>[]{Logger.class}, (o, m, v) -> {
            if (m.getName().equals("error")) errori.add(String.valueOf(v[0]).replaceAll("^.*/", "") + " (non c'è nell'API " + livello + ")");
            return null;
        });
    }

    private static ClassVisitor controlli(String classe, int mio) {
        return new ClassVisitor(Opcodes.ASM9) {
            @Override
            public MethodVisitor visitMethod(int accesso, String metodo, String d, String f, String[] e) {
                return new MethodVisitor(Opcodes.ASM9) {
                    private final Map<Label, Integer> posti = new HashMap<>();
                    private final List<Object[]> guardie = new ArrayList<>(), usi = new ArrayList<>();
                    private int qui, letta = -9, numero, scritto = -9, riga;

                    @Override
                    public void visitLabel(Label l) {
                        posti.put(l, qui);
                    }

                    @Override
                    public void visitLineNumber(int n, Label l) {
                        riga = n;
                    }

                    @Override
                    public void visitFieldInsn(int op, String di, String nome, String tipo) {
                        qui++;
                        if (di.equals("android/os/Build$VERSION") && nome.equals("SDK_INT")) letta = qui;
                        uso(di);
                    }

                    @Override
                    public void visitIntInsn(int op, int n) {
                        qui++;
                        numero = n;
                        scritto = qui;
                    }

                    /** «SDK_INT >= N» diventa: leggi, N, salta se minore. Fin dove arriva il salto, l'API è almeno N. */
                    @Override
                    public void visitJumpInsn(int op, Label dove) {
                        qui++;
                        if (op == Opcodes.IF_ICMPLT && scritto == qui - 1 && letta == qui - 2) guardie.add(new Object[]{qui, dove, numero});
                    }

                    @Override
                    public void visitMethodInsn(int op, String di, String nome, String tipo, boolean i) {
                        qui++;
                        uso(di);
                    }

                    @Override
                    public void visitInvokeDynamicInsn(String nome, String tipo, Handle h, Object... v) {
                        qui++;
                        for (Object o : v) {
                            if (o instanceof Handle) uso(((Handle) o).getOwner());
                        }
                    }

                    private void uso(String di) {
                        int vuole = livello(di);
                        if (vuole > mio) usi.add(new Object[]{qui, vuole, riga});
                    }

                    @Override
                    public void visitEnd() {
                        for (Object[] u : usi) {
                            int dove = (int) u[0], vuole = (int) u[1];
                            if (guardie.stream().noneMatch(g -> (int) g[0] < dove && dove <= posti.get((Label) g[1]) && (int) g[2] >= vuole)) {
                                errori.add(classe.replaceAll("^.*/", "") + ".class:" + u[2] + ": Dal" + vuole + " fuori da «SDK_INT >= " + vuole + "»");
                            }
                        }
                    }
                };
            }
        };
    }
}
