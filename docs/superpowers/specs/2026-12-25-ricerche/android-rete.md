# App Android che scansiona la rete e disegna il diagramma

Ricerca del 25 dicembre 2026 per STARNET Polaris.

Come leggere i fatti:

- **[F]** è scritto in una fonte: ci sono l'indirizzo e la frase copiata.
- **[M]** è misurato o provato da me **su Linux, mai su un telefono**.
- **[S]** è una supposizione, o una cosa che so e che non ho potuto verificare.

---

## 1. Conclusioni

1. **Si può fare con un'app normale**, senza root e senza Play Store. L'unica cosa che si perde rispetto al PC sono i MAC degli altri apparecchi, e con loro il
   produttore certo di ognuno.
2. **Scansione.** Il ping ICMP senza privilegi è permesso a ogni app. Con un'opzione del socket (`IP_RECVERR`) il sistema dice anche quali indirizzi sono vuoti:
   così si trovano gli apparecchi accesi che **non rispondono al ping**, senza leggere i MAC e senza scansioni di porte. Provato su Linux, non su un telefono. Per
   una /24 stimo fra 5 e 10 secondi.
3. **Compilare per `targetSdk` 36, non 37.** Fino a 36 la rete locale resta aperta con il solo permesso `INTERNET`, anche su Android 17. Con 37 serve il permesso
   nuovo `ACCESS_LOCAL_NETWORK`, da chiedere all'utente.
4. **MAC vietati** alle app normali da Android 10-11 in poi. Il produttore si ricava in modo permesso solo per alcuni apparecchi: NetBIOS, SNMP del router,
   descrizioni UPnP, annunci mDNS, indirizzi IPv6 di vecchio tipo.
5. **Oggi in Italia l'APK si installa come sempre.** Da gennaio 2027 Google estende la verifica degli sviluppatori a tutto il mondo, a tappe. La data italiana per
   gli APK scaricati a mano non è pubblicata. Restano due strade senza registrarsi: il cavo con ADB (nessuna attesa) e il «percorso avanzato» (un giorno di
   attesa, una volta sola per telefono).
6. **Samsung è l'ostacolo più vicino.** Sui Galaxy usciti con One UI 6.1.1 (e, suppongo, con le versioni dopo) il «Blocco automatico» è acceso dall'origine: ferma gli APK, i loro
   aggiornamenti e i comandi via cavo USB. Va spento per il tempo dell'installazione.
7. **La chiave di firma non si può perdere.** Senza, niente aggiornamenti: si disinstalla, si perdono i dati dell'app e si ricomincia.
8. **Gradle non serve.** Ho costruito un APK firmato e verificato di 5,3 MB, con dentro l'interfaccia di Polaris, in 7-8 secondi, usando tre file di Google Maven
   (24 MB, licenze libere) e le classi di Android compilate da AOSP. Due costruzioni uguali danno lo stesso file, byte per byte. Non l'ho ancora installato su
   un telefono.
9. **L'agente Go di Polaris si compila già per Android**: tutti i 45 pacchetti interni e il programma intero, senza cgo né NDK. La politica di sicurezza di
   Android 17 permette a un'app di avviare un programma contenuto nel proprio APK. È la strada con meno codice nuovo, e la prima da provare su un telefono:
   finora è compilato, mai avviato su Android.
10. **WebView.** Secondo le fonti regge tutto quello che usa Polaris: pagine su un dominio riservato, WebGL 2, audio senza un tocco. Manca solo una cosa: `shouldInterceptRequest`
    non vede il corpo delle richieste POST.
11. **Prove automatiche: sì**, in un emulatore sui runner Linux di GitHub, con KVM. Lì però il ping verso la rete esterna può non funzionare: la scansione vera
    si prova solo su un telefono.

---

## 2. Che cosa c'è già in Polaris e come usarlo

Repository di Polaris, solo letto.

| Pezzo | Dove | Che cosa significa per Android |
|---|---|---|
| Diagramma di rete | `core/src/engine/topology.ts`, `core/src/engine/devicetype.ts`, `core/src/ui/netmap.tsx`, `core/src/ui/netmap-iso.ts` | È già TypeScript: gira nella WebView com'è. Il MAC è facoltativo; senza, il tipo di apparecchio è meno sicuro |
| Dati da produrre | `Inventory` e `InventoryHost` in `windows/internal/scan/scan.go` | Basta che l'app produca lo stesso JSON |
| Scansione | `windows/internal/infra/` (ping, SSDP, mDNS, NetBIOS, DNS inverso) | Le operazioni di rete sono già sostituibili (`infra.Prims`) |
| Produttori | `windows/internal/oui/oui.txt.gz` (486 KB, 53.750 righe) | Riusabile |
| MAC dal router | `windows/internal/snmp`, usato da `topology.ts:536-553` | Vale anche dal telefono, se il router risponde a SNMP |
| Progetto Android | `docs/ANDROID.md` | **Da aggiornare**: alla riga 27 dice che si possono trovare solo gli apparecchi che si annunciano; non parla del permesso di rete locale né della verifica degli sviluppatori |

### Due strade per l'app

**Strada A: Java e `shouldInterceptRequest`.** È l'idea di `docs/ANDROID.md`. Si riscrivono in Java ping, mDNS, SSDP, NetBIOS, DNS e SNMP. Nessun server e
nessuna porta aperta. Il corpo dei POST va passato in altro modo (§3.7).

**Strada B: l'agente Go dentro l'APK.** L'app avvia l'agente come processo e apre la WebView su `http://127.0.0.1:<porta>/`, come fa la finestra su Windows. I
POST funzionano come sono.

- **[M]** `GOOS=android GOARCH=arm64 CGO_ENABLED=0 go build` riesce su tutti i 45 pacchetti di `windows/internal/` e su `cmd/lanterna`. Il programma pesa 33,3 MB, **14,6 MB compresso, interfaccia
  compresa**. I segmenti sono allineati a 64 KB, quindi va bene anche per i telefoni con pagine di memoria da 16 KB.
- **[M]** Compilato per Linux e avviato con `serve`, l'agente risponde: pagina e `/api/info` 200, richiesta con un altro nome di host 403, 17 MB di memoria.
- **[F]** Android 17 lo permette: `allow appdomain apk_data_file:file { getattr open read ioctl lock map x_file_perms };`
  (https://android.googlesource.com/platform/system/sepolicy/+/refs/tags/android-17.0.0_r1/private/app.te, riga 471) e `x_file_perms` contiene `execute_no_trans`
  (`public/global_macros`, riga 25).
- **[F]** Il divieto riguarda solo i programmi scritti dopo l'installazione: «Apps should load only the binary code that's embedded within an app's APK file.»
  (https://developer.android.com/about/versions/10/behavior-changes-10)

Che cosa manca alla strada B:

1. `winapi.NewPinger` per Android: oggi fuori da Windows risponde «non disponibile». È un socket ICMP senza privilegi (§3.1).
2. Indirizzo, maschera, router e DNS del telefono: li dà Java con `LinkProperties`. L'elenco delle schede di Go usa netlink, che Android vieta alle app da
   `targetSdk` 30 (§3.2).
3. I nomi dal DNS del router vanno chiesti direttamente al suo indirizzo. Nel codice di Go 1.27.2 (`src/net/conf.go`, righe 183-185) c'è scritto «DNS requests don't work on Android, so prefer the
   cgo resolver».
4. **Una chiave su tutte le `api/`.** Oggi la chiave della pagina protegge solo «Trasferimento dati»; `/api/scan` risponde senza **[M]**. Su un telefono un'altra app
   potrebbe leggerlo.
5. Il permesso per il traffico in chiaro verso `127.0.0.1` nella configurazione di rete dell'app, e nel manifest `android:extractNativeLibs="true"`.

**Consiglio:** provare prima la strada B con un'app minima che avvia l'agente e mostra la pagina. Se su un telefono vero parte, si riusa quasi tutto il codice già
collaudato. Se non parte, resta la strada A, di cui è già provata la costruzione (§3.6).

---

## 3. I fatti, domanda per domanda

### 3.1 Come si trovano gli apparecchi

| Mezzo | Permessi | Che cosa dà | Limiti |
|---|---|---|---|
| **Ping ICMP senza privilegi** (`Os.socket(AF_INET, SOCK_DGRAM, IPPROTO_ICMP)`) | `INTERNET` | presenza, tempo di risposta, TTL | tace chi ha un firewall |
| **Errore di indirizzo vuoto** (`IP_RECVERR`, poi `EHOSTUNREACH`) | `INTERNET` | distingue «c'è ma non risponde» da «non c'è» | reti con proxy ARP o client isolati |
| Connessione TCP | `INTERNET` | presenza, se la porta è chiusa risponde subito | è una scansione di porte, che il progetto vieta; e non serve |
| mDNS | nessuno in più per la domanda singola | nomi, servizi, a volte il modello | solo chi lo usa |
| SSDP | come sopra | router, TV, NAS, stampanti | solo chi lo usa |
| NetBIOS, UDP 137 | `INTERNET` | nome del PC, gruppo, MAC | PC Windows e Samba con NetBIOS acceso |
| SNMP, UDP 161 | `INTERNET` | tabella ARP del router: MAC di tutti | serve la «community»; spesso spento |
| DNS del router, porta 53 | `INTERNET`, sempre permesso | i nomi che il router conosce | dipende dal router |

**Fonti sul ping**

- **[F]** Android apre il ping senza privilegi a tutti i gruppi: `write /proc/sys/net/ipv4/ping_group_range "0 2147483647"`
  (https://android.googlesource.com/platform/system/core/+/refs/tags/android-17.0.0_r1/rootdir/init.rc, riga 302).
- **[F]** Le app con rete possono creare quel socket e impostarne le opzioni: `allow { netdomain -pcc_component } self:{ icmp_socket udp_socket rawip_socket } create_socket_perms;`
  (https://android.googlesource.com/platform/system/sepolicy/+/refs/tags/android-17.0.0_r1/private/net.te); `create_socket_perms` comprende `setopt` (`public/global_macros`, righe 50-52).
- **[F]** Anche la libreria di Android lo fa: «tries ICMP ECHO REQUESTs before TCP ECHO REQUESTs on Android. On Android, these are both possible without root access.»
  (`InetAddress.java` di libcore, tag `android-17.0.0_r1`). `InetAddress.isReachable` però non dà né tempo né TTL.
- **[F]** Versioni minime (https://developer.android.com/reference/android/system/Os): `socket`, `poll`, `connect` API 21; `setsockoptInt` API 26; `recvmsg` API 31.
- **[S]** `IP_RECVERR` (11), `IP_RECVTTL` (12) e `MSG_ERRQUEUE` (0x2000) non sono in `OsConstants`: si passano come numeri. Che funzionino uguali sul telefono va provato.

**Misure [M]: una /24 finta su Linux 6.18.** 25 apparecchi che rispondono, 10 muti al ping con le porte chiuse, 5 muti a tutto, 213 indirizzi vuoti; 2 ms fra un invio e l'altro; 750 ms fra i
tentativi ARP, come fa Android sul Wi-Fi (https://android.googlesource.com/platform/packages/modules/NetworkStack/+/refs/tags/android-17.0.0_r1/res/values/config.xml,
`config_nud_steadystate_solicit_interval` = 750).

| Prova | Risultato |
|---|---|
| 253 ping da un solo socket | inviati in 0,58-0,59 s |
| Risposte | tutte e 25 entro 0,61-0,65 s, con il TTL |
| Indirizzi vuoti riconosciuti con `IP_RECVERR` | 213 su 213, fra 2,3 e 2,9 s |
| Apparecchi muti | 15 su 15 senza errore, quindi presenti |
| Un socket ICMP per indirizzo, collegato | stesso esito; possibile da API 26 |
| TCP sulla porta 80, tutti insieme | solo 117 vuoti su 213 riconosciuti |
| Secondo giro senza alzare `SO_SNDBUF` | errore `EAGAIN` su 181 indirizzi su 228; alzandolo sparisce |

- **[S] Tempo sul telefono:** 5-10 secondi per una /24, con due giri e nomi, SSDP e mDNS in parallelo. Ogni indirizzo vuoto costa tre richieste ARP in broadcast, che sul Wi-Fi occupano aria:
  meglio 10 ms fra un ping e l'altro invece di 2. L'agente su Windows tiene un ritmo ancora più prudente, 33 ms.
- **[F]** Oltre la /22 attenzione alla tabella dei vicini: «Maximum number of non-PERMANENT neighbor entries allowed … Default: 1024»
  (https://docs.kernel.org/networking/ip-sysctl.html).

**Fonti su mDNS e blocco multicast**

- **[F]** «**Before T extensions 7** … Apps must manually acquire a `WifiManager.MulticastLock` to receive mDNS packets, even when the app is in the foreground.» Dopo ci pensa il sistema, per le
  app in primo piano (https://developer.android.com/reference/android/net/nsd/NsdManager). Il permesso `CHANGE_WIFI_MULTICAST_STATE` è di livello «normal»: nessuna domanda all'utente.
- **[F]** Se la domanda parte da una porta diversa dalla 5353 la risposta torna diretta: «the Multicast DNS responder MUST send a UDP response directly back to the querier, via unicast»
  (RFC 6762 §6.7, https://www.rfc-editor.org/rfc/rfc6762.txt). È quello che Polaris fa già su Windows, quindi in teoria il blocco multicast non serve. Prenderlo costa poco e toglie il dubbio.

### 3.2 MAC degli altri apparecchi

| Mezzo | Vietato da | Fonte e frase |
|---|---|---|
| `/proc/net/arp` | Android 10, per tutte le app | «On devices that run Android 10 or higher, apps cannot access `/proc/net`» (https://developer.android.com/about/versions/10/privacy/changes) |
| `ip neigh`, netlink | app con `targetSdk` 30 o più: niente `bind()` su `NETLINK_ROUTE` | https://developer.android.com/identity/user-data-ids: «access to MAC addresses is restricted to system apps. Third-party apps can't access them.» |
| `RTM_GETNEIGH` | app con `targetSdk` 32 o più | «RTM_GETLINK, RTM_GETNEIGH and RTM_GETNEIGHTBL are not accessible to untrusted_app (as these can be abused to recover the MAC address).» (`private/net.te`, tag `android-17.0.0_r1`) |

- **[F]** Per compatibilità la politica lascia ancora `RTM_GETNEIGH` alle app con `targetSdk` fino a 31 (`private/untrusted_app_30.te`). **Sconsigliato:** è un'eccezione per app vecchie, può
  sparire, e con quel `targetSdk` Play Protect su Android 17 avvisa che l'app è vecchia.

**Modi permessi per avere il produttore**

| Fonte del dato | Che cosa dà | Prova |
|---|---|---|
| NetBIOS, stato del nodo | il MAC nel campo `UNIT_ID` | **[F]** RFC 1002 §4.2.18: «UNIT_ID (Unique unit ID)», 48 bit (https://www.rfc-editor.org/rfc/rfc1002.txt). **[S]** Che Windows ci metta il MAC, e Samba zeri, lo so ma non l'ho trovato scritto da Microsoft. `netbios.go` oggi si ferma prima di quei 6 byte |
| SNMP del router | MAC di tutta la rete | **[F]** RFC 1213, `ipNetToMediaPhysAddress`: «The media-dependent `physical' address.» (https://www.rfc-editor.org/rfc/rfc1213.txt) |
| Indirizzo IPv6 di vecchio tipo | il MAC dentro l'indirizzo | **[F]** RFC 4291, appendice A: «insert two octets, with hexadecimal values of 0xFF and 0xFE … in the middle of the 48-bit MAC» |
| Descrizione UPnP, annunci mDNS | produttore e modello scritti in chiaro | **[S]** conoscenza mia |

I telefoni con MAC casuale non hanno un produttore nemmeno su Windows.

### 3.3 Permesso per la rete locale

- **[F]** Nome vero: `android.permission.ACCESS_LOCAL_NETWORK`, livello «dangerous», «Added in API level 37», gruppo `NEARBY_DEVICES`
  (https://developer.android.com/reference/android/Manifest.permission#ACCESS_LOCAL_NETWORK).
- **[F]** Quando serve: «The ACCESS_LOCAL_NETWORK permission is required only if your app targets Android 17 (SDK 37) or higher. If your app targets SDK 36 or lower, local network access is implicitly
  granted using the INTERNET permission. For these lower target SDKs, don't add ACCESS_LOCAL_NETWORK to your manifest or request it at runtime.»
  (https://developer.android.com/privacy-and-security/local-network-permission)
- **[F]** È una concessione a tempo: «This is temporary and will be blocked by default once app bumps target SDK to 37» (stessa pagina).

| Versione | Che cosa succede |
|---|---|
| Android 14 e 15 | nessuna limitazione |
| Android 16 (API 36) | prova facoltativa: `adb shell am compat enable RESTRICT_LOCAL_NETWORK <pacchetto>`. «The prior Android 16 opt-in configuration is deprecated» |
| Android 17 (API 37), uscito il 16 giugno 2026 | obbligatorio per chi ha `targetSdk` 37: «enforcement is mandatory for apps that target Android 17 (API level 37) or higher» (https://developer.android.com/about/versions/17/behavior-changes-17) |
| Android 18, prima beta il 4 dicembre 2026 | nessuna novità trovata su questo punto |

- **[F]** Che cosa blocca: TCP in uscita e in entrata, UDP unicast, multicast e broadcast, «all networking APIs», `NsdManager` compreso. Indirizzi: 10/8, 172.16/12, 192.168/16, 169.254/16,
  100.64/10, multicast, IPv6 link-local; fuori la rete cellulare e le VPN (https://developer.android.com/privacy-and-security/local-network-definition).
- **[F]** Come si presenta l'errore: TCP va in «timeout error», UDP dà `EPERM`. Il DNS del router sulla porta 53 resta permesso: «traffic to / from it (at port 53) doesn't require local network
  access permission».
- **[F]** Come si chiede, con `targetSdk` 37: permesso nel manifest e `requestPermissions(...)`. L'alternativa senza permesso (`DiscoveryRequest.FLAG_SHOW_PICKER`) fa scegliere un solo apparecchio
  all'utente: inutile per una scansione.

### 3.4 Installare l'APK in Italia

**Dal telefono, stessi passi su Android 14, 15, 16 e 17**

1. Copiare l'APK sul telefono e aprirlo dal gestore dei file.
2. La prima volta Android chiede di autorizzare quella app come fonte, nella schermata «Installa app sconosciute»: accendere l'interruttore e tornare indietro.
3. Toccare Installa.
4. Play Protect può proporre di analizzare l'app, perché non l'ha mai vista.

- **[F]** «On devices running Android 8.0 (API level 26) and higher, users must navigate to the **Install unknown apps** system settings screen to enable app installations from a particular source.»
  (https://developer.android.com/studio/publish). Il nome italiano «Installa app sconosciute» è in https://support.google.com/android/answer/18832338?hl=it.
- **[F]** Play Protect: «Play Protect hasn't seen this app before. To protect your device and data, send some info about the app to Google for scanning before you install.»; l'avviso di app vecchia
  compare «only if the app's targetSdkVersion is more than 2 versions lower than the current Android API level»
  (https://developers.google.com/android/play-protect/warning-dev-guidance, 14 dicembre 2026). Con `targetSdk` 36 niente avviso fino ad Android 18 compreso.

**Dal PC, con il cavo:** Opzioni sviluppatore, Debug USB, poi `adb install <file>.apk`.

**Differenze fra le versioni**

| Versione | `targetSdk` minimo per installare | Da sapere |
|---|---|---|
| 14 | 23 («lower than 23 can't be installed») | |
| 15 | 24 («lower than 24 can't be installed») | |
| 16 | nessun aumento trovato | la Protezione avanzata, se accesa, blocca gli APK |
| 17 | nessun aumento trovato | permesso di rete locale con `targetSdk` 37 |

**Due blocchi da conoscere**

- **Samsung [F]**, pagina italiana aggiornata il 23 luglio 2026: «Per i dispositivi Galaxy rilasciati con One UI 6.1.1, la funzione Blocco automatico è impostata su On per impostazione predefinita.»
  Ferma anche i comandi via cavo («Blocca i comandi tramite cavo USB»: probabilmente anche ADB **[S]**) e gli aggiornamenti di un'app installata quando era spento: «non può essere aggiornata se la funzione
  Blocco automatico è attivata». Si spegne in Impostazioni, Sicurezza e privacy, Blocco automatico
  (https://www.samsung.com/it/support/mobile-devices/come-proteggere-il-dispositivo-galaxy-con-la-nuova-funzione-blocco-automatico/). Le fonti Samsung non concordano sulla versione da cui è acceso:
  la documentazione Knox dice da One UI 6.0.
- **Protezione avanzata di Google [F]**, Android 16 e successivi, spenta se l'utente non la accende: «la protezione avanzata bloccherà l'installazione di app da origini sconosciute e gli aggiornamenti
  per le app originariamente installate da origini sconosciute» (https://support.google.com/android/answer/16339980?hl=it).

**La verifica degli sviluppatori: le date [F]**

| Quando | Che cosa |
|---|---|
| 30 settembre 2026 | in vigore in Brasile, Indonesia, Singapore e Thailandia, solo per le app di 7 negozi |
| gennaio 2027 | estensione mondiale, a partire dagli stessi 7 (Google Play, Galaxy Store, Honor, Oppo, Xiaomi, Transsion, Vivo) |
| entro marzo 2027 | altri negozi |
| «over several months» | tutte le fonti, APK scaricati a mano compresi. **Nessuna data per l'Italia** |

- «Our global rollout will begin in January 2027 … User protections will continue to gradually expand to all countries to cover all installation sources on certified Android devices over several months.»
  (https://developer.android.com/blog/posts/android-developer-verification-2027, 19 novembre 2026)
- Per gli APK a mano, oggi: «if users sideload your app directly, these new verification requirements won't apply to your app yet». Varrà da Android 8 in su, tramite Google Play Services
  (https://developer.android.com/developer-verification/guides/faq).

**Che cosa cambia per un tecnico che installa la sua app**

| Strada | Costo e dati | Attesa | Limiti |
|---|---|---|---|
| **ADB dal PC** | niente | nessuna: «The waiting period does not apply to ADB installs» | serve il PC |
| **Percorso avanzato** sul telefono | niente | «one-time, one-day wait», una volta per telefono | se si spegne, «updates to unregistered apps will fail» |
| **Account per distribuzione limitata** | gratis, senza documento; servono account Google con verifica in due passaggi, nome e indirizzo legale | nessuna | 50 apparecchi, su invito. Pensato per «My apps have no commercial intent»: per un uso di lavoro è dubbio |
| **Account completo** | 25 dollari e documento | nessuna | nessun limite di apparecchi |

- Percorso avanzato, nomi in italiano: Impostazioni, Sistema, Opzioni sviluppatore, «Consenti app di sviluppatori non verificati»; «Questo comporterà un ritardo di sicurezza di 24 ore»; poi si sceglie
  sette giorni o tempo indeterminato, e all'installazione «Installa comunque» (https://support.google.com/android/answer/17588095?hl=it).
- Account limitato: https://developer.android.com/developer-verification/guides/limited-distribution. Confronto fra i tipi: https://developer.android.com/developer-verification/guides.

### 3.5 Firma

Tutte le frasi da https://developer.android.com/studio/publish/app-signing, salvo dove indicato.

- **[F]** Aggiornamenti: «The system allows the update if the certificates match. If you sign the new version with a different certificate, you must assign a different package name to the app».
- **[F]** Durata: «A validity period of 25 years or more is recommended.»
- **[F]** Se si perde: «If you lose or misplace your key, you will not be able to publish updates to your existing app. You cannot regenerate a previously generated key.» E nella verifica degli
  sviluppatori: «If you lose your signing key you won't be able to register your packages» (pagina delle domande frequenti citata sopra).
- **[F]** La rotazione della chiave (`apksigner rotate`) richiede la chiave vecchia: non salva da una perdita.
- **[F]** Ogni versione deve avere un `versionCode` più alto: Android impedisce «installing an APK with a lower `versionCode` than the version currently installed»
  (https://developer.android.com/studio/publish/versioning).
- **[F]** Da `targetSdk` 30 serve almeno la firma v2 (https://developer.android.com/about/versions/11/behavior-changes-11).

**In pratica:** nome del pacchetto e chiave si scelgono una volta sola. Chiave RSA 4096 in un file PKCS12, valida oltre 30 anni, creata sul PC del proprietario; due copie in posti diversi e password in
un gestore di password. **Mai nel repository, che è pubblico.**

### 3.6 Costruire l'APK con meno dipendenze possibile

| | Gradle + AGP | Soli strumenti dell'SDK | **Componenti sciolti (provato)** |
|---|---|---|---|
| Che cosa si scarica | Gradle 9.9.3 (135 MB), AGP 9.5.3 (117 artefatti, circa 190 MB), platform 36 (66 MB), build-tools 36.1 (64 MB) | platform 36 (66 MB), build-tools 36.1 (64 MB) | aapt2 (2,5 MB), R8 con dentro d8 (21,4 MB), apksig (0,5 MB), classi di Android 17 (231 MB) |
| Totale | circa 455 MB | 130 MB | 255 MB |
| Licenza dell'SDK da accettare | sì | sì | **no**: Apache 2.0 e BSD, più le licenze libere dei pezzi dentro R8 |
| Provato | no | no | **[M]** sì |

In tutti i casi serve un JDK 17 o 21. Con Java al posto di Kotlin si evitano il compilatore e la libreria di Kotlin.

**La prova [M].** Nella cartella `apk/`: `costruisci.sh`, 12 righe. Sequenza: `aapt2 compile`, `aapt2 link` con `--min-sdk-version 29 --target-sdk-version 36`, `javac`, `D8`, un piccolo script al posto di
`zipalign`, firma con apksig.

- APK di 5,28 MB con l'interfaccia compilata di Polaris (165 file); 7-8 secondi.
- Firma v2 e v3 verificata, nessun errore. `resources.arsc` non compresso e allineato, come Android richiede da `targetSdk` 30.
- Due costruzioni di fila: stesso SHA-256.
- **Mai installato su un telefono o un emulatore.** Le chiamate `api/` sono finte: è una prova di costruzione, non l'app.

**Limiti delle classi compilate da AOSP** (`android-all`, da Maven Central):

- contengono anche le funzioni nascoste di Android: il compilatore non avvisa se se ne usa una;
- **non contengono `java.lang.Object` e quasi tutto `java.*`**: si compila contro il Java del JDK, e una funzione Java che manca sul telefono si scopre solo provando.

La `platform` dell'SDK non ha questi difetti: è la scelta più pulita, se il proprietario accetta la licenza.

**Pacchetti dell'SDK.** Base `https://dl.google.com/android/repository/`, da `repository2-3.xml` (modificato il 22 dicembre 2026). Le impronte pubblicate sono solo SHA-1.

| Pacchetto | File | Byte | SHA-1 | Data |
|---|---|---|---|---|
| platforms;android-36 r2 | `platform-36_r02.zip` | 65.878.410 | `2c1a80dd4d9f7d0e6dd336ec603d9b5c55a6f576` | 17/04/2025 |
| platforms;android-37.0 r2 | `platform-37.0_r02.zip` | 67.281.901 | `ed8ebf7f8822a4de5686d427f237d2fa30ff7410` | 04/06/2026 |
| platforms;android-37.2 r2 | `platform-37.2_r02.zip` | 68.094.624 | `d52b3062af96f7c4dfdca5a479cd1db33ae83762` | 28/10/2026 |
| build-tools;36.1.0 Linux | `build-tools_r36.1_linux.zip` | 64.195.204 | `936a0d6bd5ae3e2118a7567dddbc95ff67ed46e9` | 17/09/2025 |
| build-tools;36.1.0 Windows | `build-tools_r36.1_windows.zip` | 59.366.211 | `95f048ae758dad90617975fe3f787f038b03338c` | 17/09/2025 |
| build-tools;37.0.0 Linux | `build-tools_r37_linux.zip` | 66.135.704 | `70954e99f4c3d9d46ee70fa32624672fe7cd6ebe` | 26/03/2026 |
| build-tools;37.0.0 Windows | `build-tools_r37_windows.zip` | 61.077.164 | `e9c97e26b5b5678002e9d3fed632c841ae62d99f` | 26/03/2026 |
| platform-tools 37.0.3 Linux | `platform-tools_r37.0.3-linux.zip` | 9.571.024 | `e1579b288a7ae4e9bc28dedec6a154d78b3c04ed` | 19/11/2026 |
| platform-tools 37.0.3 Windows | `platform-tools_r37.0.3-win.zip` | 8.188.601 | `7fea85bc18d0480bc81d3603952d666f49496e5a` | 19/11/2026 |
| cmdline-tools 24.0 Linux | `commandlinetools-linux-17093898_latest.zip` | 172.115.615 | `004febf4fc1c08a429c3a8bb9811ce5b48c69652` | 02/12/2026 |
| emulator 37.3.10 Linux | `emulator-linux_x64-16970787.zip` | 350.068.887 | `5f7314368fc6c05c937f6991bb4106214dc389e7` | 19/11/2026 |

Da non usare: build-tools 38 rc, platform 38 beta, emulator 37.4.5 e platform-tools 37.0.4, che sono anteprime.

**Componenti sciolti**, tutti con più di 14 giorni:

| Componente | Indirizzo | Byte | Data | Licenza |
|---|---|---|---|---|
| aapt2 9.5.3-16666295 | `https://dl.google.com/dl/android/maven2/com/android/tools/build/aapt2/9.5.3-16666295/aapt2-9.5.3-16666295-linux.jar` (e `-windows.jar`, 2.239.651 byte) | 2.451.278 | 25/11/2026 | Apache 2.0 |
| R8/D8 9.6.1 | `https://dl.google.com/dl/android/maven2/com/android/tools/r8/9.6.1/r8-9.6.1.jar` | 21.408.900 | 08/12/2026 | BSD, con componenti Apache, MIT, LGPL, CDDL |
| apksig 9.5.3 | `https://dl.google.com/dl/android/maven2/com/android/tools/build/apksig/9.5.3/apksig-9.5.3.jar` | 506.609 | 25/11/2026 | Apache 2.0 |
| android-all 17-robolectric-16653203 | `https://repo1.maven.org/maven2/org/robolectric/android-all/17-robolectric-16653203/android-all-17-robolectric-16653203.jar` | 231.203.411 | 04/11/2026 | Apache 2.0 |

R8 9.6.2 e 9.6.3 sono del 14 e 15 dicembre: troppo recenti per la regola dei 14 giorni.

- **[F]** Licenza dell'SDK: «You may not use the SDK if you do not accept the License Agreement.» Niente ridistribuzione degli strumenti; Google non acquista diritti sulle app. **Non l'ho accettata io**: per questo non ho
  usato gli strumenti dell'SDK.
- **[F]** Gradle e AGP: AGP 9.5.3 è del 25 novembre 2026 e vuole Gradle 9.6.0 o più, build-tools 36.0.0 o più, JDK 17
  (https://developer.android.com/build/releases/agp-9-5-0-release-notes; versioni di Gradle da https://services.gradle.org/versions/all).
- **[F]** Con gli strumenti dell'SDK: «If you use `zipalign` to align your APK, use it before signing the APK» (https://developer.android.com/tools/apksigner); per l'allineamento a 16 KB
  `zipalign -P 16 -f -v 4 entrata.apk uscita.apk` (https://developer.android.com/tools/zipalign).

### 3.7 WebView

**Pagine dagli asset**

- **[F]** Si usa un dominio riservato: `appassets.androidplatform.net`, «An unused domain reserved for Android applications to intercept requests for app assets.»
  (https://developer.android.com/reference/androidx/webkit/WebViewAssetLoader). La libreria androidx non serve: nella prova bastano poche righe in `shouldInterceptRequest`.
- **[F]** `shouldInterceptRequest` è chiamato «on a thread other than the UI thread» (https://developer.android.com/reference/android/webkit/WebViewClient). La risposta può avere intestazioni e codici da 200 a 299
  e da 400 a 599; niente rinvii (https://developer.android.com/reference/android/webkit/WebResourceResponse).
- **[F]** `WebResourceRequest` dà indirizzo, metodo e intestazioni, **non il corpo** (https://developer.android.com/reference/android/webkit/WebResourceRequest). In Polaris `api.ts` manda JSON nei POST: con la strada A
  va passato in un'intestazione, oppure con un ponte.

**Ponte fra pagina e app**

| | `addWebMessageListener` | `postWebMessage` | `addJavascriptInterface` |
|---|---|---|---|
| Giudizio di Google | «Recommended» | alternativa | «Legacy», «Low (No origin checks)» |
| Librerie | androidx.webkit | nessuna: c'è anche nella piattaforma, da API 23 | nessuna |

- **[F]** Il rischio di `addJavascriptInterface`: «is available to every frame within the WebView, including iframes. It lacks origin-based access control.» Tabella e frasi da
  https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge.
- Per Polaris il rischio è basso se si caricano **solo** pagine proprie e si rifiuta ogni altro indirizzo. Con la strada B il ponte non serve affatto.

**Impostazioni consigliate**

| Impostazione | Valore | Perché |
|---|---|---|
| `setJavaScriptEnabled` | sì | l'interfaccia è React |
| `setDomStorageEnabled` | sì | è spento di serie, e Polaris usa `localStorage` **[F]** «The default value is `false`» |
| `setAllowContentAccess` | **no** | è acceso di serie fino a `targetSdk` 37 **[F]** |
| `setAllowFileAccess` | **no** | Google consiglia di indicarlo sempre |
| `setMediaPlaybackRequiresUserGesture` | no | l'audio parte da solo |
| `android.webkit.WebView.MetricsOptOut` nel manifest | sì | **[F]** la WebView può «upload anonymous diagnostic data to Google when the user gives their consent» (https://developer.android.com/develop/ui/views/layout/webapps/managing-webview) |
| Traffico in chiaro | file di configurazione di rete | **[F]** `usesCleartextTraffic` «will be ignored for apps targeting API levels 38 and above» |
| Content-Security-Policy | la stessa di `server.go:1521` | già scritta per Windows |

**Audio senza un tocco [F].** Nel codice di Chromium l'impostazione qui sopra diventa `AutoplayPolicy::kNoUserGestureRequired`
(https://chromium.googlesource.com/chromium/src/+/refs/heads/main/android_webview/browser/aw_settings.cc) e con quella politica `AudioContext` non aspetta il tocco
(`third_party/blink/renderer/modules/webaudio/audio_context.cc`). Vale quindi sia per i file audio sia per la musica dell'apertura.

**WebGL 2 [F].** C'è nella WebView dalla versione 58 (https://chromestatus.com/feature/6694359164518400). Android 16 impone OpenGL ES 3.0: «MUST support OpenGL ES 1.1, 2.0, 3.0, and 3.1» e la WebView «MUST use the Chromium
Project build» (https://source.android.com/docs/compatibility/16/android-16-cdd). Polaris ha comunque il ripiego senza WebGL (`core/src/ui/cielo/luce.ts`).

### 3.8 Prove automatiche in un emulatore su GitHub Actions

**Si può.**

- **[F]** «Actions users of our 2-vCPU GitHub-hosted Linux runners will be able to make use of hardware acceleration for Android testing.»
  (https://github.blog/changelog/2024-04-02-github-actions-hardware-accelerated-android-virtualization-now-available/). Serve un passo che apre KVM:

```
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules
sudo udevadm control --reload-rules
sudo udevadm trigger --name-match=kvm
```

- **[F]** I repository pubblici hanno 4 CPU e 16 GB, gratis (https://github.blog/news-insights/product-news/github-hosted-runners-double-the-power-for-open-source/).
- **[F]** `ubuntu-latest` è passato a Ubuntu 26.04 fra il 19 ottobre e il 19 novembre 2026 (https://github.blog/changelog/2026-09-17-ubuntu-26-generally-available-and-latest-migration/). La CI di Polaris fissa
  `ubuntu-24.04`, quindi non cambia da sola.
- **[S]** Non serve un'azione di terzi: bastano `sdkmanager`, `avdmanager`, `emulator` e `adb`. Avvio: `emulator -avd <nome> -no-window -no-audio -no-boot-anim -no-snapshot -gpu software`.
- Emulatore e immagini sono coperti dalla stessa licenza dell'SDK: **prima va accettata dal proprietario**.

**Immagini x86_64** (cataloghi `https://dl.google.com/android/repository/sys-img/<tipo>/sys-img2-3.xml`), in MB:

| Android | `default` | `google_apis` | `aosp_atd` | `google_atd` |
|---|---|---|---|---|
| 14 (34) | 721 | 1.564 | 615 | 700 |
| 15 (35) | 782 | 1.739 | 690 | 813 |
| 16 (36) | 844 | 1.895 | 746 | 860 |
| 17 (37.0) | 908 | 2.144 | 799 | 940 |

Le immagini ATD sono più leggere, ma «Screenshot tests that depend on hardware rendering currently aren't supported when using ATDs» (https://developer.android.com/studio/test/managed-devices): per le foto delle pagine meglio
`google_apis`.

**Che cosa si prova e che cosa no**

| | |
|---|---|
| Sì | installazione, avvio, pagine, foto, permessi, WebView, aggiornamento con la stessa chiave |
| Sì, con due emulatori | mDNS, UDP e TCP fra apparecchi: «multiple emulators appear as distinct devices on the same virtual Wi-Fi network» (https://developer.android.com/studio/run/emulator-networking-interconnect) |
| **No** | ping verso la rete esterna: «the emulator might not support other protocols, such as ICMP … The emulator does not support IGMP.» (https://developer.android.com/studio/run/emulator-networking-address) |
| **No** | l'avvio dell'agente Go per arm64, su un'immagine x86_64: servirebbe compilarlo anche per amd64, che ha bisogno dell'NDK **[S]** |

---

## 4. Limiti

- **Le misure di rete sono su Linux con una rete finta**, non su un telefono e non via Wi-Fi.
- Reti con **client isolati** (ospiti, alberghi) fanno vedere solo il router. Reti con **proxy ARP** possono far sembrare presenti tutti gli indirizzi: l'app deve accorgersene e dirlo.
- I telefoni addormentati possono non rispondere al primo giro: ne serve un secondo.
- Senza MAC lo stesso apparecchio non si riconosce con certezza da una scansione all'altra se cambia indirizzo.
- `targetSdk` 36 va bene fino ad Android 18 compreso. Prima di Android 19 bisogna passare a 37 e chiedere il permesso.
- Strada B: Android può chiudere i processi figli di un'app in secondo piano **[S]**. L'agente va riavviato quando l'app torna davanti.

## 5. Che cosa non si è potuto verificare

1. Nessun APK installato, nessuna prova su telefono o emulatore: qui non c'è KVM e la licenza dell'SDK non è accettata.
2. L'agente Go per Android è compilato, **mai avviato su Android**.
3. `IP_RECVERR` e `IP_RECVTTL` su un telefono vero, e i tempi reali sul Wi-Fi.
4. La data in cui la verifica degli sviluppatori varrà in Italia per gli APK a mano: Google non l'ha pubblicata.
5. Se un tecnico che lavora può usare l'account limitato, pensato per usi senza scopo commerciale.
6. Che `UNIT_ID` di NetBIOS sia il MAC su Windows 10 e 11: da provare con un PC vero.
7. Videoguide servite da `shouldInterceptRequest`: la WebView può chiedere pezzi del file audio (`Range`) e la risposta semplice potrebbe non bastare. Solo strada A.
8. Marche diverse da Samsung possono avere blocchi loro: non cercati.

## 6. Decisioni che spettano al proprietario

1. **Che telefono ha** (marca, modello, versione di Android): decide i passi di installazione e la prova della strada B.
2. **Accettare o no la licenza dell'SDK Android.** Serve per l'emulatore e per `adb`, e per compilare nel modo più pulito. Per costruire l'APK si può farne a meno.
3. **Nome del pacchetto e custodia della chiave di firma**: si scelgono una volta sola.
4. **Come arrivare al 2027**: cavo con ADB, percorso avanzato, account limitato o account completo.

## 7. Materiale nella cartella

Tutto in `ricerca/android-rete/`:

- `apk/`: la prova di costruzione. `costruisci.sh` vuole la password in `CHIAVE_PW` e crea una chiave di prova, da non usare per l'app vera (quella usata è stata cancellata).
- `go-android/libpolaris.so`: l'agente compilato per Android arm64, mai avviato.
- `prova/lan.py`: il simulatore della /24.
- `fonti/`: le pagine lette; `fonti/strumenti/`: i componenti scaricati, con impronta verificata.
