# Un telefono Android come strumento per il Wi-Fi

Ricerca per STARNET Polaris. Fonti lette il 25 dicembre 2026; la data di aggiornamento di ogni pagina è nell'elenco in fondo.

Come leggere questo rapporto:

- **So**: c'è la fonte, con l'indirizzo e la frase copiata («...», in inglese come nell'originale).
- **Suppongo**: è una deduzione mia, da provare. Sta sempre sotto questa etichetta.
- **Niente è stato provato su un telefono vero.** Dove cito il codice di Android, è quello pubblico di Google: un produttore può cambiarlo.

---

## 1. Conclusioni

### 1.1 Le sette risposte

| Domanda | Risposta |
|---|---|
| 1. Versione e misure | La versione attuale è **Android 17, livello API 37** (16 giugno 2026; a dicembre l'aggiornamento minore 37.2). Android 18 (API 38) è in prova. Un'app normale legge potenza, velocità di collegamento, frequenza, standard, sicurezza, access point e reti vicine con i dati grezzi annunciati. **Non** legge il rumore (niente SNR) né le ripetizioni. |
| 2. Limite alle scansioni | Da Android 9: **4 scansioni ogni 2 minuti** per un'app in primo piano; **1 ogni 30 minuti per tutte** le app in secondo piano insieme. Da Android 10 si toglie dalle Opzioni sviluppatore. |
| 3. Grafico al secondo | **Sì, ma a gradini**: il telefono rilegge la potenza **ogni 3 secondi** e solo a schermo acceso. Camminando a 1 metro al secondo è un valore nuovo ogni 3 metri circa. Il passaggio a un altro access point si vede subito. |
| 4. Mappa di copertura | Prima **per stanza**, come nella versione Windows, poi **con il tocco su una piantina**. I passi sbagliano di circa 5 metri; ARCore è preciso (circa 60 cm) ma è una libreria di Google e vuole la fotocamera. |
| 5. Velocità | Verso Internet si può usare lo stesso protocollo di oggi (ndt7 di M-Lab), con le sue regole. Verso il PC serve un servizio nuovo sul PC: oggi Polaris ascolta solo su 127.0.0.1. La velocità vera è di solito **metà o meno** di quella di collegamento. |
| 6. Modalità monitor vera | **No per un'app normale**: mancano le API, le regole di sicurezza di Android la vietano e di solito non c'è nel firmware. Servono root e un kernel apposta, spesso con una scheda USB. La strada realistica è il **sensore ESP32-C5**. |
| 7. dBm fra telefoni | Telefoni diversi, nello stesso punto e nello stesso momento, possono dare valori lontani anche più di 30 dB. Si confrontano solo misure **dello stesso telefono, tenuto allo stesso modo**. |

### 1.2 Che cosa conviene costruire, in ordine (proposta mia)

1. **«Wi-Fi in diretta» sul telefono.** Il motore di Polaris vuole una lettura al secondo (`LetturaWifi` in `core/src/engine/diretta.ts`): Android può riempire quasi tutti
   i campi. Restano «non misurato» i pacchetti trasmessi e ripetuti.
2. **Mappa per stanza.** Giudizi e soglie sono già scritti (`core/src/engine/survey.ts`, `core/src/ui/wifimap.tsx`). Sul telefono conviene misurare 30 secondi invece di 15: con
   un valore nuovo ogni 3 secondi sono 10 valori veri invece di 5.
3. **Velocità verso Internet**, poi verso il PC.
4. **Piantina**: l'utente carica una foto o un disegno e tocca il punto in cui si trova.
5. **Sensore ESP32-C5** per la parte che il telefono non può fare.

### 1.3 Che cosa va corretto nel progetto già scritto

- **`docs/ANDROID.md` sbaglia sui permessi.** Dice che da Android 13 per la scansione basta `NEARBY_WIFI_DEVICES` con `neverForLocation`. Per la guida ufficiale `startScan()` e
  `getScanResults()` vogliono sempre la **posizione precisa** (§2.4).
- **Manca il permesso nuovo di Android 17.** Se l'app dichiara `targetSdk 37`, tutto quello che va verso la rete locale (router, PC, scansione degli IP, UPnP) vuole
  `ACCESS_LOCAL_NETWORK`, che l'utente deve concedere (§2.4).
- **`docs/ANDROID.md` dice che l'interfaccia «non cambia di una riga»: per le misure non regge.** Le chiamate con dati, come `POST api/wifi/survey` (nome della stanza), non si possono servire da
  `shouldInterceptRequest`: [`WebResourceRequest`](https://developer.android.com/reference/android/webkit/WebResourceRequest) dà indirizzo, metodo e intestazioni, non il contenuto. Serve un altro passaggio fra
  pagina e parte nativa.
- **La mappa di Windows non ha una piantina da toccare.** La domanda lo dava per fatto, ma nel codice c'è una mappa **per stanza**: si scrive il nome della stanza, si preme «Misura
  qui» e si aspettano 15 secondi. La piantina è una funzione nuova, da fare sia su Windows sia su Android.

---

## 2. Fatti, con le fonti

### 2.1 Versioni di Android e livelli API

**So**

| Android | Livello API | Stato al 25/12/2026 |
|---|---|---|
| 18 | 38 | Beta 2 del 17 dicembre 2026: «Android 18 is still in active development» |
| 17 QPR2 | 37.2 | aggiornamento minore di dicembre: «Android 17 QPR2 is now available! Try it today on supported Pixel devices» |
| **17** | **37** | **versione attuale**, uscita il 16 giugno 2026: «Today we're releasing Android 17 and making it available on most supported Pixel devices.» |
| 16 | 36 | |
| 15 | 35 | |
| 14 | 34 | |
| 13 | 33 | |
| 12L / 12 | 32 / 31 | |
| 11 | 30 | |
| 10 | 29 | il minimo scelto in `docs/ANDROID.md`: va bene |

Fonti: [livelli API](https://developer.android.com/guide/topics/manifest/uses-sdk-element), [annuncio di Android 17](https://developer.android.com/blog/posts/android-17-is-here),
[17 QPR2](https://developer.android.com/about/versions/17/qpr2), [note di Android 18](https://developer.android.com/about/versions/18/release-notes).

- Con `minSdk 29` alcune misure mancano sui telefoni con Android 10: standard Wi-Fi e dati grezzi (da API 30), tipo di sicurezza della rete collegata (da API 31).
- Difetti recenti da ricordare nelle prove. In una beta di Android 17: «Wi-Fi analyzer applications fail to detect any available Wi-Fi signals, preventing network scanning and signal
  monitoring.» (corretto nella Beta 4, [note](https://developer.android.com/about/versions/17/release-notes)). Nelle beta di Android 18: «The Wi-Fi API ScanResult.getWifiStandard
  incorrectly returns unknown when supported rates contain a BSS membership selector.» (corretto nella Beta 2, [note](https://developer.android.com/about/versions/18/release-notes)).

### 2.2 Le misure della rete a cui il telefono è collegato

Classe [`WifiInfo`](https://developer.android.com/reference/android/net/wifi/WifiInfo). Si ottiene in due modi:

- `WifiManager.getConnectionInfo()`: sconsigliato da API 31, ma funziona ancora («Apps can continue using this API»). È quello giusto per leggere **ogni secondo** (§2.5).
- `NetworkCapabilities.getTransportInfo()` dentro un [`NetworkCallback`](https://developer.android.com/reference/android/net/ConnectivityManager.NetworkCallback): è quello
  consigliato. Per avere nome della rete e access point serve `FLAG_INCLUDE_LOCATION_INFO` (API 31): «In Android 12 and above, by default the sent objects do not contain any
  location information, even if the app holds the necessary permissions».

**So**

| Misura | Metodo | Da API | Vuole la posizione? | Note |
|---|---|---|---|---|
| Potenza (dBm) | `getRssi()` | 1 | no | «Returns the received signal strength indicator of the current 802.11 network, in dBm. In case of Multi Link Operation (MLO), returned RSSI is the highest of all associated links.» |
| Velocità di collegamento, invio e ricezione | `getTxLinkSpeedMbps()`, `getRxLinkSpeedMbps()` | 29 | no | con Wi-Fi 7 vale per il collegamento con la potenza più alta |
| Velocità massima possibile | `getMaxSupportedTxLinkSpeedMbps()`, `getMaxSupportedRxLinkSpeedMbps()` | 30 | no | quello che telefono e access point potrebbero fare insieme |
| Frequenza (MHz), quindi banda e canale | `getFrequency()` | 21 | no | |
| Standard (Wi-Fi 4, 5, 6, 7) | `getWifiStandard()` | 30 | no | |
| Sicurezza | `getCurrentSecurityType()` | 31 | no | prima si ricava da `ScanResult.capabilities` |
| Access point (BSSID) | `getBSSID()` | 1 | **sì** | senza permesso dà «"02:00:00:00:00:00", if the caller has insufficient permissions to access the BSSID.» |
| Nome della rete (SSID) | `getSSID()` | 1 | **sì** | senza permesso dà `<unknown ssid>` |
| Dati grezzi annunciati dall'access point | `getInformationElements()` | 31 | **sì** | |
| Collegamenti Wi-Fi 7 (MLO), uno per uno | `getAssociatedMloLinks()`, poi `MloLink.getRssi()`, `getTxLinkSpeedMbps()`, `getRxLinkSpeedMbps()` | 34 | gli indirizzi sì, i valori no | `getBand()` e `getChannel()` da API 33 |
| **Larghezza del canale** | non c'è in `WifiInfo` | — | **sì** | si prende dallo `ScanResult` con lo stesso BSSID |
| Rumore, SNR | **non esiste** | — | — | «the supplicant keeps track of quality, noise, and maxbitrate attributes, but does not currently report them to external clients.» ([ScanResult](https://developer.android.com/reference/android/net/wifi/ScanResult)) |
| Pacchetti persi e ripetuti | `getRetriedTxPacketsPerSecond()` e simili | — | — | ci sono, ma solo per le app di sistema (`@SystemApi` nel [codice](https://android.googlesource.com/platform/packages/modules/Wifi/+/refs/heads/android17-release/framework/java/android/net/wifi/WifiInfo.java)) |

La colonna «Vuole la posizione?» viene dal codice di Android 17 (`WifiInfo.java`, copia con i dati nascosti, righe 596-670): senza permesso spariscono nome, BSSID e dati grezzi; potenza,
velocità, frequenza, standard e sicurezza restano. **Quindi il grafico della potenza può partire anche se l'utente nega la posizione**; basta `ACCESS_WIFI_STATE`, che Android concede da solo.

`NetworkCapabilities.getLinkDownstreamBandwidthKbps()` **non è una misura della velocità**: «This always only refers to the estimated first hop transport bandwidth.»
([fonte](https://developer.android.com/reference/android/net/NetworkCapabilities))

### 2.3 Le reti vicine

Classe [`ScanResult`](https://developer.android.com/reference/android/net/wifi/ScanResult), dalla lista di `WifiManager.getScanResults()`. Tutte vogliono i permessi della scansione (§2.4).

**So**

| Dato | Campo o metodo | Da API |
|---|---|---|
| Potenza (dBm), frequenza, BSSID, sicurezza come testo | `level`, `frequency`, `BSSID`, `capabilities` | 1 |
| Nome | `getWifiSsid()` (prima `SSID`, sconsigliato) | 33 (1) |
| Quando è stata vista | `timestamp` | 17 |
| Larghezza e centro del canale | `channelWidth`, `centerFreq0`, `centerFreq1` (320 MHz da API 33) | 23 |
| Standard | `getWifiStandard()` | 30 |
| **Dati grezzi (Information Element)** | `getInformationElements()`, poi `getId()`, `getIdExt()`, `getBytes()` | 30 |
| Sicurezza come elenco | `getSecurityTypes()` | 33 |
| Sa misurare la distanza (RTT) | `is80211mcResponder()`; `is80211azNtbResponder()` | 23; 35 |

- Con i dati grezzi si riusa quello che Polaris sa già leggere (`windows/internal/ie`): per esempio il BSS Load, cioè quanto è occupato il canale e quanti apparecchi sono collegati, se l'access
  point lo annuncia.
- Le bande che il telefono può vedere si chiedono a `is5GHzBandSupported()` (API 21) e `is6GHzBandSupported()` (API 30).
- **A 6 GHz la lista può essere incompleta.** Per le app normali Android cerca solo su una parte dei canali: «since the scan request is from a normal app, do not scan all 6Ghz channels.»
  ([ScanRequestProxy.java, riga 551](https://android.googlesource.com/platform/packages/modules/Wifi/+/refs/heads/android17-release/service/java/com/android/server/wifi/ScanRequestProxy.java#551))

### 2.4 Permessi e condizioni

**So**

| Per fare questo | Serve | Fonte |
|---|---|---|
| Potenza, velocità, frequenza, standard | `ACCESS_WIFI_STATE` (concesso da solo) | codice, §2.2 |
| Avviare una scansione (`startScan`) | `ACCESS_FINE_LOCATION` concesso + `CHANGE_WIFI_STATE` + **posizione del telefono accesa** | [guida alla scansione](https://developer.android.com/develop/connectivity/wifi/wifi-scan) |
| Leggere le reti vicine (`getScanResults`) | `ACCESS_FINE_LOCATION` concesso + `ACCESS_WIFI_STATE` + **posizione accesa** | stessa pagina |
| Nome della rete e access point | le stesse condizioni | codice (`WifiServiceImpl.java`, `getConnectionInfo`) |
| Parlare con il PC, il router, la rete locale | con `targetSdk 37`: `ACCESS_LOCAL_NETWORK` | [permesso per la rete locale](https://developer.android.com/privacy-and-security/local-network-permission) |
| Contare i passi | `ACTIVITY_RECOGNITION` da Android 10 | [sensori di movimento](https://developer.android.com/develop/sensors-and-location/sensors/sensors_motion) |

- **`NEARBY_WIFI_DEVICES` non basta.** «Several Wi-Fi APIs require the ACCESS_FINE_LOCATION permission, even when your app targets Android 13 or higher.» Gli esempi della pagina sono proprio
  `getScanResults()` e `startScan()`. ([permessi Wi-Fi](https://developer.android.com/develop/connectivity/wifi/wifi-permissions))
- **La posizione approssimativa non basta.** Da Android 12 l'utente può concedere solo quella: «If the user grants the approximate location permission, your app only has access to approximate
  location, regardless of which location permissions your app declares.» ([permessi di posizione](https://developer.android.com/develop/sensors-and-location/location/permissions)). L'app deve accorgersene e
  spiegare che cosa toccare.
- **Senza permesso l'elenco può arrivare vuoto, senza errore.** La guida parla di `SecurityException`, ma nel codice di Android 17 `getScanResults()` restituisce una lista vuota e `startScan()`
  restituisce `false`. L'app deve controllare da sola permesso e posizione, e gestire tutti e due i casi: se no direbbe «nessuna rete vicina», che è falso.
- **Rete locale su Android 17.** «Starting in Android 17 (API level 37), local network protections are enforced for apps targeting Android 17 or higher.» Con un target più basso il permesso è implicito:
  «If your app targets SDK 36 or lower, local network access is implicitly granted using the INTERNET permission.» Vale anche per una WebView: «Traffic originating from Android Webviews that require
  local network access will inherit permission state from the host app». Senza permesso, «TCP Connections will typically result in a timeout error.»: sembra un PC spento, quindi l'app deve controllare prima il
  permesso. Fa eccezione il DNS del router (porta 53).
- **Novità utile (API 37):** un pulsante disegnato dal sistema dà la posizione precisa solo per la sessione in corso, `USE_LOCATION_BUTTON`: «Allows an app use location button, which grants temporary location
  permission when a user clicks the button.» ([elenco dei permessi](https://developer.android.com/reference/android/Manifest.permission))

### 2.5 Ogni quanto cambia il valore

**So**

- **Potenza: ogni 3 secondi.** «The Wi-Fi service polls RSSI and link-layer stats every 3 seconds (configurable using the config_wifiPollRssiIntervalMilliseconds overlay).»
  ([documentazione di Android](https://source.android.com/docs/core/connect/wifi-network-selection), sezione «Screen on»). Il valore è 3000 millisecondi anche nel codice da Android 12 a 17. Il produttore può
  cambiarlo, e può attivare un ritmo di 6 secondi quando il telefono è fermo e il segnale è forte (spento nel codice di Google).
- **Solo a schermo acceso** (`ClientModeImpl.java`, `handleScreenStateChanged`).
- **Gli avvisi automatici non bastano.** Quello della potenza (`RSSI_CHANGED_ACTION`) arriva solo quando cambia il numero di tacche: «Rather than sending the raw RSSI out every time it changes, we precalculate the signal level
  that would be displayed in the status bar, and only send the broadcast if that much more coarse-grained number changes.»
  ([ClientModeImpl.java, riga 2987](https://android.googlesource.com/platform/packages/modules/Wifi/+/refs/heads/android17-release/service/java/com/android/server/wifi/ClientModeImpl.java#2987); stesso
  comportamento nei rami di Android 10, 11 e da 13 a 17). Le tacche cambiano a **-88, -77, -66 e -55 dBm** (`config_wifiRssiLevelThresholds`). Quello della rete
  (`onCapabilitiesChanged`) arriva anche quando cambiano la frequenza o la banda stimata (di oltre il 15 %) e, nel codice di Android 15 e 17, la velocità di collegamento: quindi a intervalli irregolari, diversi da una
  versione all'altra. Un grafico fatto solo con gli avvisi può restare fermo mentre la potenza cambia anche di 10 dB: **bisogna leggere `getConnectionInfo()` con un timer.**
- **Velocità di collegamento, novità di Android 17:** cambia solo se la differenza è di almeno il **20 %** (`LINK_SPEED_UPDATE_THRESHOLD = 0.20f`, riga 231 dello stesso file). Da Android 13 a 16
  questa soglia non c'è e il valore si aggiorna a ogni lettura.
- **Un'app non può chiedere avvisi più fitti:** le soglie di potenza scelte dall'app vogliono `NETWORK_SIGNAL_STRENGTH_WAKEUP`, riservato alle app di sistema
  ([AndroidManifest.xml di Android](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android17-release/core/res/AndroidManifest.xml#2848)). Il comando `set-poll-rssi-interval-msecs` vuole root.

### 2.6 Il limite alle scansioni

**So** ([guida alla scansione](https://developer.android.com/develop/connectivity/wifi/wifi-scan))

| Versione | App in primo piano | App in secondo piano |
|---|---|---|
| 8.0 e 8.1 | nessun limite scritto | «Each background app can scan one time in a 30-minute period.» |
| 9 | «Each foreground app can scan four times in a 2-minute period. This allows for a burst of scans in a short time.» | «All background apps combined can scan one time in a 30-minute period.» |
| 10 e successive | «The same throttling limits from Android 9 apply.» | uguale |

- **Come si toglie:** «There is a new developer option to toggle the throttling off for local testing (under Developer Options > Networking > Wi-Fi scan throttling).» Lo fa l'utente a mano. L'app può
  solo sapere se il limite è attivo, con `isScanThrottleEnabled()` (API 30): «Defaults to true, unless changed by the user via Developer options.»
- Un servizio in primo piano (con la notifica fissa) conta come app in primo piano (`ScanRequestProxy.java`, riga 490).
- Oltre il limite `startScan()` restituisce `false` e la lista resta quella vecchia: va mostrata l'età di ogni rete (`timestamp`).
- **Scansioni gratis:** il telefono cerca già da solo e le app possono ascoltare: «Apps can passively listen to all scan completions». Con lo schermo acceso «By default, scans occur using
  exponential backoff intervals of 20, 40, 80, and 160 seconds», ma se il collegamento è buono ne salta molte: «A decision whether to execute or skip a scan is based on whether the current network
  connection is good enough to skip scanning.» Non ci si può contare.
- **`startScan()` è sconsigliato da API 28**: «The ability for apps to trigger scan requests will be removed in a future release.» ([WifiManager](https://developer.android.com/reference/android/net/wifi/WifiManager)). In
  Android 17 c'è ancora.
- **Quanto dura una scansione:** in una prova del 2026 con nove apparecchi Android, da 1,6 a 4,1 secondi: «the raw telemetry acquisition rates vary significantly across hardware platforms, ranging
  from high-density sampling (1.6 s per scan) to sparse sampling intervals (4.1 s per scan).» ([J. Sens. Actuator Netw. 2026, 15, 49](https://doi.org/10.3390/jsan15040049)). L'articolo non dice se il limite era stato tolto.

**Suppongo:** con il limite attivo, una scansione ogni 30 secondi vuol dire una ogni 30 metri a passo normale. Per misurare **tutti** gli access point bisogna fermarsi in ogni punto, o togliere il limite.

### 2.7 Il grafico mentre si cammina e il cambio di access point

**So**

- Il dato c'è ogni 3 secondi (§2.5) e lo schermo si tiene acceso con una riga: «To keep the device's screen on, set the FLAG_KEEP_SCREEN_ON flag in your activity.»
  ([fonte](https://developer.android.com/develop/background-work/background-tasks/awake/screen-on))
- **Cambio di access point.** Quando il telefono passa a un altro, il sistema aggiorna subito il BSSID e manda l'avviso `NETWORK_STATE_CHANGED_ACTION`
  ([ClientModeImpl.java, riga 7097](https://android.googlesource.com/platform/packages/modules/Wifi/+/refs/heads/android17-release/service/java/com/android/server/wifi/ClientModeImpl.java#7097)). Da Android 9
  l'avviso non contiene più il BSSID ([cambiamenti di Android 9](https://developer.android.com/about/versions/pie/android-9.0-changes-all)): quando arriva, l'app rilegge `getConnectionInfo().getBSSID()`.
- In quel momento il codice non aggiorna le `NetworkCapabilities`: **non basta** aspettare `onCapabilitiesChanged`.

**Suppongo**

- La ricetta: una lettura al secondo di `getConnectionInfo()` più l'ascolto di `NETWORK_STATE_CHANGED_ACTION`. La linea sale e scende a gradini di 3 secondi: a 1 metro al secondo un valore ogni 3 metri, a
  mezzo metro al secondo uno ogni metro e mezzo.
- `WifiInfo` non dice quando è stato letto il valore: l'app non può distinguere «uguale» da «non ancora aggiornato».
- Il telefono decide lui quando cambiare access point. Se resta attaccato a quello lontano, il grafico mostra il comportamento di **quel telefono**, non la copertura dell'altro access point.
- La potenza letta con la distanza Wi-Fi (RTT, `RangingResult.getRssi()`) potrebbe aggiornarsi più in fretta, ma solo con access point compatibili. Da provare.

### 2.8 Mappa di copertura: i metodi

**So**

- **Com'è oggi in Polaris per Windows:** una mappa per stanza, senza piantina (`core/src/ui/wifimap.tsx`). Le soglie sono in `core/src/engine/survey.ts`: buono da -67 dBm, sufficiente fino a -72, debole fino a
  -80, molto debole sotto.
- **Passi.** «The step detector sensor triggers an event each time the user takes a step. The latency is expected to be below 2 seconds.» Il contatore è più preciso ma più lento: «The step counter has more
  latency (up to 10 seconds) but more accuracy than the step detector sensor.» Non c'è su tutti i telefoni: «if the step detection cannot be done in hardware, this sensor shouldn't be defined»
  ([tipi di sensori](https://source.android.com/docs/core/interaction/sensors/sensor-types)).
- **Direzione.** Il sensore senza bussola non risente del metallo ma «is allowed to drift by the same order of magnitude as the gyroscope drifts around the Z axis»
  ([sensori di posizione](https://developer.android.com/develop/sensors-and-location/sensors/sensors_position)).
- **Quanto sbagliano i passi.** In una prova del 2025 dell'agenzia cartografica tedesca, con telefoni Android: «Without a fix, even small initial errors can lead to significant positional errors as the user
  moves, leading to a mean accuracy tested of about 5m.» Con la fotocamera: «the camera-based system achieves high accuracy of around 60 cm», con circa 3,3 volte più calcolo e 4,5 volte più consumo
  ([CEUR-WS, vol. 4047](https://ceur-ws.org/Vol-4047/short17.pdf)).
- **ARCore non è «senza librerie esterne».** Serve la libreria `com.google.ar:core`, il permesso della fotocamera, un telefono nell'[elenco di Google](https://developers.google.com/ar/devices) e un'altra app: «all
  AR features are stored in an app called Google Play Services for AR that is updated separately by the Play Store» ([fonte](https://developers.google.com/ar/develop/java/enable-arcore)). Google
  chiede anche un'informativa visibile.
- **Distanza dagli access point (Wi-Fi RTT).** Con almeno tre access point «The result is typically accurate within 1-2 meters.» Ma l'access point deve avere 802.11mc o 802.11az, e anche il telefono
  ([Wi-Fi RTT](https://developer.android.com/develop/connectivity/wifi/wifi-rtt)).

**Confronto** (le colonne «a favore» e «contro» mettono insieme i fatti qui sopra e giudizi miei)

| Metodo | Precisione | A favore | Contro |
|---|---|---|---|
| **Per stanza** | la stanza | è già scritto; nessun permesso in più; il cliente lo capisce subito | non dice in quale punto della stanza |
| **Tocco sulla piantina** | quella del dito | nessun sensore e nessuna libreria; va su tutti i telefoni; la piantina può essere una foto | bisogna avere la pianta e fermarsi a toccare |
| **Tocco solo alle svolte** | buona sui tratti dritti a passo costante | come sopra, ma con meno tocchi: i valori si distribuiscono sul tratto in base al tempo | se ci si ferma a metà il tratto è sbagliato |
| **Conteggio dei passi** | circa 5 m, e peggiora con la strada | non si tocca lo schermo | sensore non sempre presente; passo da tarare; permesso in più |
| **ARCore** | circa 60 cm con buona luce | il più preciso | libreria e app di Google; fotocamera; solo telefoni in elenco; consuma molto |
| **Wi-Fi RTT** | 1-2 m | automatico | richiede access point che pochi impianti hanno |

**Consiglio mio:** per stanza, poi piantina con il tocco. I passi solo come aiuto fra due tocchi. ARCore e RTT no. La macchia di colore fra i punti si calcola con poche righe (media pesata con la distanza); i posti
senza misure vicine vanno lasciati **grigi**, non colorati a indovinare.

### 2.9 Velocità

**So: verso Internet, con M-Lab (ndt7), come nella versione Windows**

- Non serve una chiave («There is no API key needed to use the M-Lab infrastructure», [M-Lab per sviluppatori](https://www.measurementlab.net/develop/)), e lo stesso servizio di ricerca del server che usa Polaris va bene anche dal telefono ([Locate v2](https://www.measurementlab.net/develop/locate-v2/)).
- **Limiti:** «Interactive users must not run more than 40 tests per day. Automated software or hardware clients should not run more than 4 tests per day»
  ([regole d'uso](https://www.measurementlab.net/aup/)). Polaris si ferma già a 10 al giorno: **niente velocità automatica in ogni punto della mappa**.
- **Uso commerciale:** «Integration developers with commercial applications need to contribute to the platform in some way through financial sponsorship or in-kind contributions.» Serve anche un'informativa
  sulla privacy pubblicata. È la stessa decisione già aperta per Windows (`docs/PIANO.md`).
- **Potenza, nome della rete e BSSID non vanno mai mandati a M-Lab:** «M-Lab does not allow the storage of descriptive information on the platform that would associate individual users or clients to their
  history of tests or devices, such as the hardware identifier, service plan, or network signal metrics.»
- **Tempo massimo nel programma:** «An NDT download test is designed to last about 10 seconds: the server stops sending after 10 seconds, and the client should give up a few seconds later. And yet, in the wild,
  there are download tests running for as long as 100 seconds.» ([M-Lab, 4 dicembre 2026](https://www.measurementlab.net/blog/2026-12-very-long-ndt7-tests/))
- **Android non ha un client WebSocket suo** (nell'[elenco dei pacchetti](https://developer.android.com/reference/packages) non c'è). ndt7 lo richiede: o si usa quello della WebView, o si scrive un piccolo client, o
  si aggiunge una libreria.
- Per misurare il Wi-Fi e non la rete mobile, le connessioni si legano alla rete Wi-Fi con `Network.getSocketFactory()` o `bindSocket()` (API 21): «All data traffic on the socket will be sent on this Network»
  ([Network](https://developer.android.com/reference/android/net/Network)).

**So: verso il PC con Polaris**

- Oggi il server di Polaris ascolta solo su 127.0.0.1 (`windows/internal/server/server.go`, `Listen`): dal telefono non è raggiungibile.
- Come si misura bene una rete locale: iperf3, lo strumento di ESnet, fa prove di 10 secondi («Set the test duration in seconds (default 10 secs).»), con più connessioni insieme, nei due versi, e può scartare
  l'inizio «to skip past the TCP slow-start period» ([manuale di iperf3](https://software.es.net/iperf/invoking.html)).

**So: velocità di collegamento e velocità vera**

- «The half-duplex nature of wireless, combined with overhead and the above factors, means that the aggregate throughput in a wireless network is typically 50% or less of the advertised data rate.»
  ([Cisco Meraki](https://documentation.meraki.com/Wireless/Design_and_Configure/Architecture_and_Best_Practices/Wireless_Throughput_Calculations_and_Limitations))

| | Velocità di collegamento | Velocità verso il PC | Velocità verso Internet |
|---|---|---|---|
| Che cos'è | la velocità radio concordata in quel momento | i dati che passano davvero nella rete di casa o dell'ufficio | i dati che passano davvero fino a un server fuori |
| Da dove arriva | `getTxLinkSpeedMbps()`, `getRxLinkSpeedMbps()` | prova di circa 10 secondi per verso | ndt7 |
| Occupa la rete | no | sì | sì, e consuma traffico |
| Che cosa la limita | distanza, ostacoli, larghezza del canale, telefono | la velocità radio, gli altri apparecchi, le interferenze, il cavo del PC | tutto questo, più la linea dell'operatore |
| Esempio (calcolo mio con la regola della metà) | 866 Mbit/s | circa 430 o meno | non può superare la linea |

**Suppongo**

- La velocità di collegamento va letta **durante** la prova: a telefono fermo e senza traffico può essere vecchia o bassa.
- Come leggere i due valori insieme: verso il PC alta e verso Internet bassa = il problema è la linea. Basse tutte e due con segnale forte = canale affollato o interferenze. Basse tutte e due con segnale debole =
  copertura.
- **Il PC va collegato con il cavo.** Se è in Wi-Fi sullo stesso access point gli stessi dati passano due volte nell'aria e il risultato si dimezza ancora, circa.
- Il servizio sul PC deve essere acceso solo durante la prova, con una chiave usa e getta (per esempio un codice QR sullo schermo), solo verso indirizzi privati; il firewall di Windows chiederà il consenso.
- Se il PC parla anche lui ndt7, sul telefono basta un solo client per le due prove. Il PC ha già la libreria WebSocket in `windows/go.mod`.

### 2.10 Modalità monitor vera

Vuol dire ricevere **tutte** le trasmissioni nell'aria, anche quelle di altri apparecchi. La scansione vede invece solo gli annunci degli access point.

**So: perché un'app normale non può**

1. **Non c'è una funzione.** Nelle pagine ufficiali di `WifiManager`, `WifiInfo` e `ScanResult` la modalità monitor non esiste.
2. **Le regole di sicurezza di Android la vietano.** La regola per tutte le app normali, `neverallow all_untrusted_apps`, elenca fra i collegamenti proibiti `packet_socket` (ricevere i pacchetti grezzi) e
   `netlink_generic_socket` (parlare con il driver Wi-Fi) ([app_neverallows.te, riga 130](https://android.googlesource.com/platform/system/sepolicy/+/refs/heads/android17-release/private/app_neverallows.te#130)). E
   nessuna app normale ha i privilegi del kernel: «neverallow { appdomain -bluetooth -network_stack -nfc } self:capability_class_set *;»
   ([app.te](https://android.googlesource.com/platform/system/sepolicy/+/refs/heads/android17-release/private/app.te)). Su Linux servono `CAP_NET_RAW` («Use RAW and PACKET sockets») e `CAP_NET_ADMIN`
   («set promiscuous mode») ([capabilities(7)](https://man7.org/linux/man-pages/man7/capabilities.7.html)). Scrivere codice nativo non aiuta: «native code is as sandboxed as interpreted code»
   ([sandbox di Android](https://source.android.com/docs/security/app-sandbox)).
3. **Di solito non c'è nel chip.** «Even though, monitor mode is also possible in FullMAC scenarios, it is generally not implemented in today's Wi-Fi firmwares used in smartphones.»
   ([TU Darmstadt, NexMon](https://arxiv.org/pdf/1601.07077); è del 2015)

Attenzione a non confondere: le app che «catturano il traffico» senza root usano di solito `VpnService`, che «creates a virtual network interface» ([fonte](https://developer.android.com/reference/android/net/VpnService)):
vedono i pacchetti **del telefono stesso**, non l'aria.

**So: che cosa serve per farlo davvero**

| Strada | Che cosa serve | Fonte |
|---|---|---|
| Telefono modificato (Kali NetHunter) | root e un kernel fatto per quel modello: «The full NetHunter experience requires a devices specific kernel that has been purpose built for Kali NetHunter.» | [NetHunter](https://www.kali.org/docs/nethunter/) |
| Scheda Wi-Fi USB esterna sul telefono modificato | «External wireless cards are necessary because Android devices do not support monitor mode on most devices apart from some Qualcomm chips used in modern Snapdragon SOC.» | [schede per NetHunter](https://www.kali.org/docs/nethunter/wireless-cards/) |
| **Sensore ESP32-C5** | funzione ufficiale del chip: «The Wi-Fi sniffer mode can be enabled by esp_wifi_set_promiscuous().» Riceve frame di gestione, di controllo, di dati e con errore | [ESP-IDF](https://docs.espressif.com/projects/esp-idf/en/stable/esp32c5/api-guides/wifi-driver/wifi-modes.html) |

Limiti dell'ESP32-C5 ([scheda tecnica v1.5](https://documentation.espressif.com/esp32-c5_datasheet_en.pdf) e pagina ESP-IDF): 2,4 e 5 GHz, **niente 6 GHz**; una sola antenna; canali da 20 MHz (40 solo in 802.11n); dei
frame MIMO dà solo la lunghezza; e «Please note that the sniffer has a great impact on the throughput of the station or AP Wi-Fi connection.»

**Suppongo**

- All'ESP32-C5 sfugge il contenuto delle trasmissioni a 80 e 160 MHz, ma beacon, richieste e disconnessioni viaggiano in formati che riceve: bastano per contare apparecchi, vedere quanto è occupato un canale e
  accorgersi di disconnessioni in massa.
- Ascolta un canale alla volta: per vederli tutti deve girare.
- Il telefono può fare da schermo del sensore (via Bluetooth, Wi-Fi o USB).
- Modificare il telefono toglie garanzia e protezioni: non è una strada per un prodotto.

Le regole già fissate per Polaris restano: solo reti proprie o autorizzate, mai trasmettere, mai contenuti (`docs/superpowers/specs/2026-12-21-wifi-monitor-ricerca.md`).

### 2.11 I dBm cambiano da telefono a telefono

**So**

- **Android non impone una precisione alla potenza Wi-Fi.** Il documento che ogni telefono compatibile deve rispettare fissa limiti per la potenza misurata con il Bluetooth; per quella del Wi-Fi non ne ho trovati
  ([CDD 17](https://source.android.com/docs/compatibility/17/android-17-cdd)).
- **Tre telefoni, stesso punto, stesso momento:** «Samsung Galaxy S7 recorded -47 dBm, OnePlus 3 recorded -41 dBm, and LG V20 recorded -79 dBm (on average).» Per un altro access point: -71, -90 e -80
  ([STELLAR](https://arxiv.org/pdf/2312.10312)). Sono 38 e 19 dB di differenza, e l'ordine cambia.
- **Spesso la differenza è quasi fissa:** «This offset is almost constant across different APs and can be attributed to the difference in chip type, phone form factor, and/or antenna location and gain.»
  ([HybridLoc](https://arxiv.org/pdf/2106.13663)). Le due prove non dicono la stessa cosa: una taratura aiuta, ma non garantisce.
- **Conta come si tiene il telefono.** Con il Bluetooth (non il Wi-Fi) girare il telefono ha cambiato la potenza fino a 23 dB ([IEEE TIM 2021](https://eprints.whiterose.ac.uk/id/eprint/213513/)). E Google, sempre
  per il Bluetooth: «the RSSI that a particular device observes depends on the antenna quality and the antenna placement on that particular product (device model)»
  ([fonte](https://source.android.com/docs/core/connect/presence-requirements)).

**Suppongo: che cosa farne nell'app**

- Scrivere sempre nel rapporto il modello del telefono, e dire che le soglie (-67 dBm e le altre) sono indicative.
- Confrontare solo misure dello stesso telefono, tenuto allo stesso modo, e usare la mediana di più letture.
- Se servono valori paragonabili a quelli del PC: misurare tutti e due nello stesso punto e correggere la differenza media (taratura facoltativa).

---

## 3. Limiti

- **I produttori possono cambiare** ritmo di lettura, soglie delle tacche ed eccezioni al limite di scansione: sono valori che Google lascia modificare. I numeri valgono per il codice di Google.
- **Il telefono non è il PC:** ha antenne diverse e decide da solo quando cambiare access point. Una mappa fatta con il telefono dice come va **il telefono**.
- **Niente rumore, niente SNR, niente ripetizioni:** un segnale forte può andare male lo stesso, e il telefono non sa dire perché.
- **A 6 GHz** la lista delle reti può essere incompleta.
- **Lo schermo deve restare acceso** e l'app in primo piano.
- **`startScan()` può sparire** in una versione futura: l'app deve restare utile anche solo con i dati della rete collegata.
- **M-Lab** chiede un contributo per l'uso commerciale e pubblica l'indirizzo IP per sempre.
- Le prove sulle differenze fra telefoni usano pochi modelli, in parte vecchi.

## 4. Che cosa non si è potuto verificare

- **Niente provato su un telefono vero:** né il ritmo di 3 secondi, né l'avviso al cambio di access point, né i messaggi di Android 17 per la rete locale.
- Quanto spesso aggiornano la potenza Samsung, Xiaomi e gli altri: nessuna fonte del produttore trovata.
- Il 20 % sulla velocità di collegamento è nel codice pubblico di Android 17: non so se è già su tutti i telefoni (la parte Wi-Fi si aggiorna anche separatamente dal sistema).
- Il client Android di M-Lab esiste ed è «Community Supported», ma sta su GitHub e non l'ho aperto (vietato dalle regole di questa ricerca). Non so se è mantenuto.
- Velocità massima misurabile dalla WebView: non misurata. Se si vuole andare oltre qualche centinaio di Mbit/s, meglio un client nativo: è un'idea, non un fatto.
- La differenza di 23 dB con l'orientamento è per il Bluetooth: per il Wi-Fi non ho trovato una misura affidabile.
- La modalità monitor sui singoli modelli Snapdragon: nessuna fonte ufficiale di Qualcomm letta.
- Una vecchia app degli autori di Kismet pilotava una scheda USB senza root: la pagina oggi non c'è più (errore 404), quindi non la do per buona.
- Pagine che hanno rifiutato o che rimandavano a siti vietati, non riprovate: nexmon.org, core.ac.uk, researchers.westernsydney.edu.au.
- **Fuori tema, da passare a chi studia l'APK:** dal 30 settembre 2026 Google chiede agli sviluppatori di registrarsi, se no «your apps cannot be installed from participating stores in select regions on certified
  Android devices»; con ADB si installa sempre ([domande frequenti](https://developer.android.com/developer-verification/guides/faq)). Non ho verificato se riguarda l'Italia.

## 5. Fonti

Data = ultimo aggiornamento scritto nella pagina. Ogni frase copiata è stata ricontrollata in automatico sulla copia salvata della pagina (`strumenti/frasi_rapporto.py` e `strumenti/frasi_resto.py`).
Il collegamento `doi.org` si apre dal browser ma rifiuta i programmi: l'articolo è stato letto dal [PDF dell'editore](https://mdpi-res.com/d_attachment/jsan/jsan-15-00049/article_deploy/jsan-15-00049.pdf).
I file di Polaris sono stati letti nella copia del repository di questa sessione, non sul PC di sviluppo.

| Fonte | Data |
|---|---|
| [Livelli API](https://developer.android.com/guide/topics/manifest/uses-sdk-element) | 15/12/2026 |
| [Annuncio di Android 17](https://developer.android.com/blog/posts/android-17-is-here) | 16/06/2026 |
| [Android 17 QPR2](https://developer.android.com/about/versions/17/qpr2) | 01/12/2026 |
| [Note di Android 17](https://developer.android.com/about/versions/17/release-notes) e [di Android 18](https://developer.android.com/about/versions/18/release-notes) | 24/12/2026 |
| [Guida alla scansione Wi-Fi](https://developer.android.com/develop/connectivity/wifi/wifi-scan) e [permessi Wi-Fi](https://developer.android.com/develop/connectivity/wifi/wifi-permissions) | 24/12/2026 |
| [Permesso per la rete locale](https://developer.android.com/privacy-and-security/local-network-permission) | 04/12/2026 |
| [Permessi di posizione](https://developer.android.com/develop/sensors-and-location/location/permissions) | 24/12/2026 |
| Riferimento: [WifiManager](https://developer.android.com/reference/android/net/wifi/WifiManager), [WifiInfo](https://developer.android.com/reference/android/net/wifi/WifiInfo), [ScanResult](https://developer.android.com/reference/android/net/wifi/ScanResult), [MloLink](https://developer.android.com/reference/android/net/wifi/MloLink), [NetworkCallback](https://developer.android.com/reference/android/net/ConnectivityManager.NetworkCallback), [NetworkCapabilities](https://developer.android.com/reference/android/net/NetworkCapabilities), [permessi](https://developer.android.com/reference/android/Manifest.permission) | 17/12/2026 |
| [Scelta della rete Wi-Fi in Android](https://source.android.com/docs/core/connect/wifi-network-selection) (ritmo di 3 secondi, scansioni automatiche) | 16/12/2026 |
| [Codice Wi-Fi di Android 17](https://android.googlesource.com/platform/packages/modules/Wifi/+/refs/heads/android17-release/): `ClientModeImpl.java`, `ScanRequestProxy.java`, `WifiServiceImpl.java`, `WifiInfo.java`, `config.xml`; confronto con i rami da Android 10 a 16 | ramo `android17-release` |
| [Regole SELinux di Android 17](https://android.googlesource.com/platform/system/sepolicy/+/refs/heads/android17-release/private/) | ramo `android17-release` |
| [Sandbox delle app](https://source.android.com/docs/security/app-sandbox) | 16/12/2026 |
| [CDD di Android 17](https://source.android.com/docs/compatibility/17/android-17-cdd) | 22/12/2026 |
| [Wi-Fi RTT](https://developer.android.com/develop/connectivity/wifi/wifi-rtt), [sensori di movimento](https://developer.android.com/develop/sensors-and-location/sensors/sensors_motion) | 24/12/2026 |
| [ARCore](https://developers.google.com/ar/develop/java/enable-arcore) | 11/12/2026 |
| [CEUR-WS 4047, short17](https://ceur-ws.org/Vol-4047/short17.pdf) | 2025 |
| M-Lab: [sviluppatori](https://www.measurementlab.net/develop/), [regole d'uso](https://www.measurementlab.net/aup/) (15/07/2025), [privacy](https://www.measurementlab.net/privacy/) (17/02/2025), [prove troppo lunghe](https://www.measurementlab.net/blog/2026-12-very-long-ndt7-tests/) (04/12/2026) | |
| [Cisco Meraki, velocità del Wi-Fi](https://documentation.meraki.com/Wireless/Design_and_Configure/Architecture_and_Best_Practices/Wireless_Throughput_Calculations_and_Limitations) | non indicata |
| [iperf3, ESnet](https://software.es.net/iperf/invoking.html) | novembre 2025 |
| [Kali NetHunter](https://www.kali.org/docs/nethunter/) (23/06/2026) e [schede Wi-Fi](https://www.kali.org/docs/nethunter/wireless-cards/) (18/06/2025) | |
| [ESP-IDF, modalità Wi-Fi dell'ESP32-C5](https://docs.espressif.com/projects/esp-idf/en/stable/esp32c5/api-guides/wifi-driver/wifi-modes.html), [scheda tecnica](https://documentation.espressif.com/esp32-c5_datasheet_en.pdf) | v6.1.1; v1.5 |
| [NexMon](https://arxiv.org/pdf/1601.07077) | 24/12/2015 |
| [STELLAR](https://arxiv.org/pdf/2312.10312), [HybridLoc](https://arxiv.org/pdf/2106.13663), [J. Sens. Actuator Netw. 2026, 15, 49](https://doi.org/10.3390/jsan15040049) (27/06/2026), [IEEE TIM 2021](https://eprints.whiterose.ac.uk/id/eprint/213513/) | |
