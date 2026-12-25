import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import com.android.apksig.KeyConfig;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

/**
 * Mette insieme l'APK, lo firma (v2 e v3) e lo verifica come farebbero Android 10-17.
 * Uso: java -cp apksig.jar Firma.java base.apk classes.dex libpolaris.so uscita.apk, con CHIAVE_FILE (PKCS12) e CHIAVE_PW nell'ambiente.
 * Stessi ingressi e stessa chiave danno lo stesso APK: nomi in ordine, data fissa, firma RSA (che non ha niente di casuale).
 */
public class Firma {
    public static void main(String[] a) throws Exception {
        File uscita = new File(a[3]), nudo = new File(a[3] + ".nudo");
        impacchetta(Path.of(a[0]), Path.of(a[1]), Path.of(a[2]), nudo);

        KeyStore k = KeyStore.getInstance("PKCS12");
        char[] pw = System.getenv("CHIAVE_PW").toCharArray();
        try (InputStream i = Files.newInputStream(Path.of(System.getenv("CHIAVE_FILE")))) {
            k.load(i, pw);
        } catch (IOException e) {
            ferma("La chiave non si apre: password sbagliata, o il file non è un PKCS12.");
        }
        List<String> nomi = Collections.list(k.aliases());
        nomi.removeIf(n -> !k(k, n));
        if (nomi.size() != 1) ferma("Nel file della chiave ci vuole una chiave sola: ce ne sono " + nomi.size() + ".");
        X509Certificate c = (X509Certificate) k.getCertificate(nomi.get(0));
        PrivateKey chiave = (PrivateKey) k.getKey(nomi.get(0), pw);
        if (!chiave.getAlgorithm().equals("RSA")) ferma("La chiave dev'essere RSA: le altre firme cambiano a ogni costruzione.");

        // apksig allinea da solo quello che non è compresso: 4 byte, e 16 KB per le librerie.
        new ApkSigner.Builder(List.of(new ApkSigner.SignerConfig.Builder("polaris", new KeyConfig.Jca(chiave), List.of(c)).build()))
                .setInputApk(nudo).setOutputApk(uscita).setMinSdkVersion(29).setLibraryPageAlignmentBytes(16384).setCreatedBy("STARNET")
                .setV1SigningEnabled(false).setV2SigningEnabled(true).setV3SigningEnabled(true).setV4SigningEnabled(false).build().sign();
        nudo.delete();

        // Con la v3 Android non guarda la v2: per provare anche quella si verifica come su Android 7 e 8, che la v3 non la conoscevano.
        verifica(uscita, 24, 27, c);
        for (int api = 29; api <= 37; api++) verifica(uscita, api, api, c);
        System.out.println(HexFormat.ofDelimiter(":").withUpperCase().formatHex(MessageDigest.getInstance("SHA-256").digest(c.getEncoded())));
    }

    private static boolean k(KeyStore k, String nome) {
        try {
            return k.isKeyEntry(nome);
        } catch (Exception e) {
            return false;
        }
    }

    private static void verifica(File apk, int da, int a, X509Certificate c) throws Exception {
        ApkVerifier.Result r = new ApkVerifier.Builder(apk).setMinCheckedPlatformVersion(da).setMaxCheckedPlatformVersion(a).build().verify();
        boolean schema = da < 28 ? r.isVerifiedUsingV2Scheme() : r.isVerifiedUsingV3Scheme();
        if (!r.isVerified() || !schema || r.containsErrors() || !r.getSignerCertificates().equals(List.of(c))) {
            ferma("La firma non è valida per le API " + da + "-" + a + ": " + r.getErrors());
        }
    }

    private static void impacchetta(Path base, Path dex, Path agente, File fuori) throws IOException {
        Map<String, byte[]> file = new TreeMap<>();
        try (ZipFile z = new ZipFile(base.toFile())) {
            for (ZipEntry e : Collections.list(z.entries())) file.put(e.getName(), z.getInputStream(e).readAllBytes());
        }
        file.put("classes.dex", Files.readAllBytes(dex));
        file.put("lib/arm64-v8a/libpolaris.so", Files.readAllBytes(agente));
        try (ZipOutputStream o = new ZipOutputStream(Files.newOutputStream(fuori.toPath()))) {
            o.setLevel(9);
            for (Map.Entry<String, byte[]> f : file.entrySet()) {
                ZipEntry e = new ZipEntry(f.getKey());
                e.setTimeLocal(LocalDateTime.of(1980, 1, 1, 0, 0));
                // Android 11 e successivi rifiutano l'APK se la tabella delle risorse è compressa.
                if (f.getKey().equals("resources.arsc")) {
                    CRC32 crc = new CRC32();
                    crc.update(f.getValue());
                    e.setMethod(ZipEntry.STORED);
                    e.setSize(f.getValue().length);
                    e.setCrc(crc.getValue());
                }
                o.putNextEntry(e);
                o.write(f.getValue());
                o.closeEntry();
            }
        }
    }

    private static void ferma(String perche) {
        System.err.println(perche);
        System.exit(1);
    }
}
