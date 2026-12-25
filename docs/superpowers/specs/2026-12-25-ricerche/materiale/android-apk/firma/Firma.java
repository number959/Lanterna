import com.android.apksig.*; import java.io.*; import java.security.*; import java.security.cert.X509Certificate; import java.util.*;
class Firma { public static void main(String[] a) throws Exception {
    char[] pw = System.getenv("CHIAVE_PW").toCharArray(); KeyStore k = KeyStore.getInstance("PKCS12"); try (InputStream i = new FileInputStream(a[2])) { k.load(i, pw); }
    ApkSigner.SignerConfig c = new ApkSigner.SignerConfig.Builder("app", (PrivateKey) k.getKey("app", pw), List.of((X509Certificate) k.getCertificate("app"))).build();
    new ApkSigner.Builder(List.of(c)).setInputApk(new File(a[0])).setOutputApk(new File(a[1])).setMinSdkVersion(29).setV1SigningEnabled(false).setV2SigningEnabled(true).setV3SigningEnabled(true).build().sign();
    ApkVerifier.Result r = new ApkVerifier.Builder(new File(a[1])).setMinCheckedPlatformVersion(29).build().verify();
    System.out.println("verificato=" + r.isVerified() + " v2=" + r.isVerifiedUsingV2Scheme() + " v3=" + r.isVerifiedUsingV3Scheme() + " errori=" + r.getErrors() + " avvisi=" + r.getWarnings().size()); } }
