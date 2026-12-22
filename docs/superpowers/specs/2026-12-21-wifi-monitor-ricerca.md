# STARNET Polaris: modalità monitor e Wi-Fi in diretta (ricerca)

Ricerca del 21/12/2026 sulla richiesta di Giovanni: «Lavora su modalità monitor per analisi della rete wifi, trova
online i riferimenti di come farlo e come attuarlo con spiegazione live dei valori». È solo una ricerca: nessun codice
scritto, nessuna prova su un PC. Ogni affermazione importante ha il suo link (pagine lette il 21/12/2026). Quello che
non ha una fonte affidabile è segnato **«non verificato»**; le soglie decise da Polaris sono segnate «scelta di Polaris».

Parole usate:

- **Modalità monitor**: la scheda Wi-Fi ascolta tutto quello che passa su un canale, anche le reti degli altri, senza
  collegarsi a nessuna. Nella modalità normale vede solo la propria connessione e, quando scansiona, i beacon delle reti
  vicine. Microsoft le chiama NetMon (Network Monitor) ed ExtSTA (Extensible Station).
- **Frame**: i «pacchetti» del Wi-Fi. Di **gestione** (beacon, probe, autenticazione, deauth), di **controllo** (ACK,
  RTS/CTS) e **dati** (il contenuto delle comunicazioni).
- **Native 802.11, WDI, WiFiCx**: i modelli di driver Wi-Fi di Windows. Il vecchio (fino a Windows 8.1), quello di
  Windows 10 e quello di Windows 11.

## In breve

- Su Windows 10 e 11 la vera modalità monitor **manca sulla maggior parte delle schede di oggi**. Il comando di Microsoft
  (`WlanSetInterface` con la modalità «Network Monitor») funziona solo con i driver del vecchio modello Native 802.11:
  WDI (Windows 10) non ha la modalità monitor, WiFiCx (Windows 11) nemmeno nella documentazione, e Intel scrive che le
  sue schede attuali non la supportano.
- Dove funziona: serve l'amministratore, **la connessione Wi-Fi cade**, il canale non si sceglie senza il driver di
  Npcap, e Windows non dà né il rumore di fondo (quindi niente SNR) né l'MCS dei singoli frame.
- Per catturare senza driver di terzi Windows ha ndiscap, che Polaris usa già per LLDP/CDP (`l2disc`): conosce i frame
  802.11 con segnale, canale e velocità di ognuno, ma **nessuna fonte conferma** che con la scheda in monitor consegni i
  frame delle altre reti. Va provato su una scheda compatibile.
- Npcap, la strada di Wireshark, è un driver in kernel che non si può includere senza licenza OEM: va contro i vincoli di
  Polaris. Al massimo lo installa l'utente; Wireshark come collegamento è già nel piano della 0.15.0.
- **Consiglio**: (1) un «Wi-Fi in diretta» **senza modalità monitor**, senza amministratore né driver, costruito sul
  sopralluogo che c'è già: segnale, velocità, ritrasmissioni ed errori (se il driver li dà), occupazione del canale e
  dispositivi sull'AP, reti sullo stesso canale, DFS, beacon, reti nascoste, sicurezza e PMF, roaming. Ogni valore con una
  frase semplice e soglie con fonte (Cisco: -67 dBm per la voce, canale occupato meno del 50 %, ritrasmissioni sotto il
  20 %). (2) Prima di decidere sulla modalità monitor nativa, mezza giornata di prova sul PC di Giovanni con una chiavetta
  compatibile. (3) Wireshark con Npcap resta uno strumento esterno. (4) Per il rumore e un monitor vero, il sensore ESP32
  già progettato.
- Legge: solo reti proprie o autorizzate; mai trasmettere (niente deauth: «impedire o interrompere» comunicazioni è reato,
  art. 617-quater c.p.); mai frame dati né contenuti; vicini e dispositivi solo come conteggi.

## 1. Modalità monitor su Windows 10 e 11

### 1.1 Il comando documentato

- `WlanSetInterface` con `wlan_intf_opcode_current_operation_mode` accetta due valori:
  `DOT11_OPERATION_MODE_EXTENSIBLE_STATION` (normale) e `DOT11_OPERATION_MODE_NETWORK_MONITOR` (monitor)
  ([Microsoft, WlanSetInterface](https://learn.microsoft.com/windows/win32/api/wlanapi/nf-wlanapi-wlansetinterface)).
  È la stessa chiamata di `WlanHelper.exe` di Npcap ([sorgente](https://github.com/nmap/npcap/blob/master/packetWin7/WlanHelper/WlanHelper/WlanHelper.cpp)).
- Tra i comandi di `netsh wlan` nessuno la attiva: dice solo se la scheda la supporta, con
  `netsh wlan show wirelesscapabilities` ([Microsoft, netsh wlan](https://learn.microsoft.com/windows-server/administration/windows-commands/netsh-wlan)), riga
  «Network monitor mode» ([wiki di Wireshark](https://wiki.wireshark.org/CaptureSetup/WLAN)). L'etichetta in un Windows
  in italiano: **non verificata**.

### 1.2 Serve l'amministratore?

- Chi può cambiare la modalità lo decide la lista dei permessi dell'oggetto `wlan_secure_current_operation_mode`
  ([Microsoft, permessi della Native Wifi API](https://learn.microsoft.com/windows/win32/nativewifi/native-wifi-api-permissions)).
  La lista predefinita non è documentata (**non verificato**; si legge con `WlanGetSecuritySettings`).
- Npcap scrive che WlanHelper va eseguito come amministratore
  ([guida per sviluppatori di Npcap](https://npcap.com/guide/npcap-devguide.html)). In pratica: **sì, amministratore**.

### 1.3 La connessione cade

- In NetMon il driver «cannot send packets», non manda gli ACK e deve fermare le scansioni in background
  ([Microsoft, Network Monitor Operation Mode](https://learn.microsoft.com/previous-versions/windows/hardware/wireless/network-monitor-operation-mode)):
  la scheda non può restare collegata. Npcap: «Enabling monitor mode disconnects the wireless network from the access
  point» ([guida per sviluppatori](https://npcap.com/guide/npcap-devguide.html)).
- Attivare il monitor ferma anche l'eventuale rete ospitata (Hosted Network) di Windows
  ([Microsoft, WLAN_HOSTED_NETWORK_REASON](https://learn.microsoft.com/windows/win32/api/wlanapi/ne-wlanapi-wlan_hosted_network_reason)).

### 1.4 Quali schede la supportano

- Il vecchio modello Native 802.11 prevede NetMon, con i filtri `NDIS_PACKET_TYPE_802_11_RAW_DATA`,
  `NDIS_PACKET_TYPE_802_11_PROMISCUOUS_MGMT`, `NDIS_PACKET_TYPE_802_11_RAW_MGMT` e `NDIS_PACKET_TYPE_802_11_PROMISCUOUS_CTRL`
  ([Microsoft, OID_GEN_CURRENT_PACKET_FILTER](https://learn.microsoft.com/windows-hardware/drivers/network/oid-gen-current-packet-filter)).
  Microsoft lo dichiara deprecato da Windows 10, ma «Vendor-supplied native WLAN drivers continue to work in Windows 10,
  but functionality is limited to the version of Windows for which they were developed»
  ([WDI Miniport Driver Design Guide](https://learn.microsoft.com/windows-hardware/drivers/network/wdi-miniport-driver-design-guide)).
  Se funzionino anche su Windows 11: **non verificato**.
- **WDI non ha la modalità monitor.** Microsoft elenca «Netmon» tra le «Features not carried over in WDI», con Soft AP e
  IBSS ([Microsoft](https://learn.microsoft.com/windows-hardware/drivers/network/wdi-features-not-carried-over-in-wdi)).
  Le modalità WDI sono solo stazione e Wi-Fi Direct
  ([WDI_OPERATION_MODE](https://learn.microsoft.com/windows-hardware/drivers/ddi/dot11wdi/ne-dot11wdi-_wdi_operation_mode)).
  I comandi di WiFiCx, il modello di Windows 11, «are based off of the previous WDI model commands»
  ([Microsoft](https://learn.microsoft.com/windows-hardware/drivers/netcx/wificx-message-structure)), e nella sua
  documentazione la modalità monitor non compare (ricerca sul sito Microsoft senza risultati: assenza **non provata**).
- Intel: «Current Intel® wireless adapters do not support monitor mode or package injection»
  ([Intel, articolo 000058933, rivisto il 13/01/2023](https://www.intel.com/content/www/us/en/support/articles/000058933/wireless/intel-wireless-ac-products.html)).
- Realtek, Qualcomm, MediaTek: nessuna dichiarazione trovata (**non verificato**). Per Wireshark dipende dalla scheda:
  una chiavetta Panda PAU06 sì, una Intel AC 7260 no ([wiki](https://wiki.wireshark.org/CaptureSetup/WLAN)). Acrylic
  cattura in monitor solo con un suo elenco di chiavette USB e un driver suo
  ([Acrylic](https://acrylicwifi.com/en/wifi-sniffer/requirements-and-compatibility)).
- In sintesi: su un PC moderno con la scheda integrata la modalità monitor di Windows quasi certamente non c'è. Servono
  una chiavetta USB con un driver del vecchio modello, o un driver di terzi.

### 1.5 Il canale

- Con le API pubbliche il canale si legge ma non si imposta: `wlan_intf_opcode_channel_number` «can only be used in a
  query operation» ([Microsoft, WLAN_INTF_OPCODE](https://learn.microsoft.com/windows/win32/api/wlanapi/ne-wlanapi-wlan_intf_opcode)).
- Npcap lo imposta con `OID_DOT11_CURRENT_CHANNEL` e `OID_DOT11_CURRENT_FREQUENCY`, passati attraverso il proprio driver
  (`PacketRequest` di Packet.dll; [Tool.cpp](https://github.com/nmap/npcap/blob/master/packetWin7/WlanHelper/WlanHelper/Tool.cpp)).
- Senza Npcap, su quale canale resti la scheda in NetMon: **non verificato**. NirSoft avvisa che alcune schede
  tornano da sole al loro canale predefinito dopo un po' ([WifiChannelMonitor](https://www.nirsoft.net/utils/wifi_channel_monitor.html)).

### 1.6 Tornare alla modalità normale, e se il programma si chiude a metà

- Si torna con lo stesso comando e `DOT11_OPERATION_MODE_EXTENSIBLE_STATION`. Che poi Windows si ricolleghi da solo con
  i profili salvati: **non verificato**.
- La documentazione non dice se la modalità resta attiva quando il programma che l'ha chiesta si chiude o si blocca
  (**non verificato**). Un indizio: Npcap spegne il monitor da solo a fine cattura, ma se lo si accende con WlanHelper
  fuori da Wireshark, Wireshark vede la scheda come Ethernet e senza traffico
  ([guida di Npcap](https://npcap.com/guide/npcap-users-guide.html)): la modalità sembra restare finché qualcuno non la
  toglie.
- Per Polaris: ripristinare sempre in uscita (come `l2disc` toglie la sua sessione di cattura) e, all'avvio, controllare
  la modalità con `WlanQueryInterface` e proporre di ripristinarla. Windows segnala i cambi di modalità con la notifica
  `wlan_notification_msm_adapter_operation_mode_change`
  ([Microsoft](https://learn.microsoft.com/windows/win32/api/wlanapi/ne-wlanapi-wlan_notification_msm-r1)), ma le notifiche
  MSM richiedono il consenso alla posizione (§3).

## 2. Leggere i frame 802.11 senza driver di terzi

### 2.1 Gli strumenti dentro Windows

- **ndiscap** è il componente di cattura di Windows. Lo usano `netsh trace ... capture=yes`, il modulo PowerShell
  NetEventPacketCapture e il provider ETW Microsoft-Windows-NDIS-PacketCapture. Polaris lo usa già in
  `windows/internal/l2disc/capture.go` (righe 94-135), solo da amministratore (`capture_windows.go:43`), per LLDP, CDP e
  STP.
- `netsh trace` ha un filtro di cattura `Wifi.Type=<Management|Data>`
  ([Microsoft, Netsh Commands for Network Trace](https://learn.microsoft.com/previous-versions/windows/it-pro/windows-server-2012-r2-and-2012/jj129382(v=ws.11))):
  ndiscap distingue i frame 802.11 di gestione e di dati.
- **pktmon** (in Windows dalla build 19041) dichiara il supporto per il Wi-Fi
  ([Microsoft, Pktmon](https://learn.microsoft.com/windows-server/networking/technologies/pktmon/pktmon)). La sua API in
  tempo reale (`PacketMonitorInitialize`, `PacketMonitorCreateRealtimeStream`, pacchetti di tipo `PktMonPayload_WiFi`)
  «requires administrator privileges» e non ha file di intestazione nell'SDK
  ([Microsoft, PacketMonitorInitialize](https://learn.microsoft.com/windows/win32/pktmon/packetmonitor/nf-packetmonitor-packetmonitorinitialize),
  [Pktmon API](https://learn.microsoft.com/windows/win32/pktmon/pktmon)).

### 2.2 In che formato arrivano

Dal convertitore ufficiale [etl2pcapng](https://github.com/microsoft/etl2pcapng) (Microsoft, licenza MIT, `src/main.c`):

- i pacchetti con la parola chiave `KW_MEDIA_NATIVE_802_11` (0x10000) sono frame 802.11 «nudi», scritti come tipo 105
  di pcapng (non radiotap);
- l'evento 1002 porta i metadati del frame nella struttura `DOT11_EXTSTA_RECV_CONTEXT`;
- per pktmon il tipo `PKTMONPAYLOADTYPE_WIFI` (2) diventa anch'esso 802.11.

`DOT11_EXTSTA_RECV_CONTEXT` ([Microsoft](https://learn.microsoft.com/windows-hardware/drivers/ddi/windot11/ns-windot11-dot11_extsta_recv_context))
dà per ogni frame: il segnale in dBm (`lRSSI`), la frequenza centrale in MHz, l'indice della velocità (`ucDataRate`, da
tradurre con la tabella del driver), il PHY, i flag «frame grezzo» e «FCS errato» (solo in NetMon) e il timestamp TSF.
**Non c'è il rumore e non c'è l'MCS.**

### 2.3 Funziona davvero con i frame grezzi?

- Senza modalità monitor ndiscap vede i frame della propria connessione. etl2pcapng toglie il bit «Protected» perché
  «Ndis captures will be decrypted in the etl file» (`main.c`, riga 2118): sono i contenuti dell'utente, in chiaro. Da non
  raccogliere.
- Con la scheda in NetMon, che ndiscap riceva beacon e frame delle **altre** reti è **non verificato**: nessuna fonte lo
  dice né lo esclude. Indizi a favore: il filtro `Wifi.Type`, i metadati 802.11 nell'evento 1002 e il flag «frame grezzo»,
  che esiste solo in NetMon. Indizio contrario, generico: per Cellstream pktmon «should not be considered a substitute for
  proper 802.11 monitor-mode packet capture» ([Cellstream, 08/11/2026](https://www.cellstream.com/2026/11/08/windows-pktmon/)).
- Si chiarisce solo con una prova su una scheda che supporta NetMon (§7, strada B).

### 2.4 In diretta da Go

- NetEventPacketCapture: `New-NetEventSession -CaptureMode` accetta `RealtimeRPC`, `SaveToFile` e `RealtimeLocal`, una
  sessione alla volta ([Microsoft, New-NetEventSession](https://learn.microsoft.com/powershell/module/neteventpacketcapture/new-neteventsession)).
  Il tempo reale vero da Go richiede di scrivere a mano un consumatore ETW. La strada più corta è quella di `l2disc`:
  finestre brevi su file ETL lette con `Get-WinEvent`, con qualche secondo di ritardo.
- pktmon: API in C da caricare con LoadLibrary, da Go con syscall come già si fa con wlanapi. Fattibile, mai provato.

### 2.5 Npcap a confronto

| | Windows (ndiscap, pktmon) | Npcap |
|---|---|---|
| Driver da installare | nessuno | driver NDIS in kernel; per il Wi-Fi un secondo filtro con l'opzione `/dot11_support` ([guida](https://npcap.com/guide/npcap-users-guide.html)) |
| Accendere il monitor | `WlanSetInterface` (§1) | WlanHelper o `pcap_set_rfmon`; si spegne da solo a fine cattura |
| Scegliere il canale | no | sì (WlanHelper `channel` e `freq`) |
| Formato | 802.11 e metadati nell'evento 1002 | 802.11 con intestazione radiotap |
| Segnale per frame | sì (`lRSSI`) | sì, dallo stesso `lRSSI` ([Read.c](https://github.com/nmap/npcap/blob/master/packetWin7/npf/npf/Read.c)) |
| Rumore, MCS | no | no: il radiotap non ha il rumore e i campi MCS/VHT restano a zero ([Read.c](https://github.com/nmap/npcap/blob/master/packetWin7/npf/npf/Read.c)) |
| Schede | quelle con NetMon | le stesse: «Not all hardware or network drivers support the Native WiFi API» ([guida](https://npcap.com/guide/npcap-users-guide.html)) |
| Amministratore | sì | sì |
| Licenza | parte di Windows | non open source; la versione gratuita «is usually limited to installation on five systems»; ridistribuzione solo con Npcap OEM; agli autori di software libero chiedono di far installare Npcap agli utenti (intestazione dei sorgenti di Npcap, per esempio [Tool.cpp](https://github.com/nmap/npcap/blob/master/packetWin7/WlanHelper/WlanHelper/Tool.cpp)) |

Npcap non dà dati in più sul singolo frame: dà la scelta del canale e il formato standard. E va contro due vincoli di
Polaris: driver in kernel e divieto di ridistribuirlo.

## 3. Cosa si misura senza modalità monitor

Con le API documentate e i diritti normali:

| Dato | Da dove | Polaris oggi |
|---|---|---|
| Segnale della connessione (dBm) | `WlanQueryInterface`, `wlan_intf_opcode_rssi` | sì (`winapi/wlan_windows.go:115`; il sopralluogo lo legge ogni secondo) |
| SSID, BSSID, PHY, qualità %, velocità Rx/Tx, autenticazione, cifratura | `wlan_intf_opcode_current_connection` | sì (`wlan/wlan.go`, `ParseConnection`) |
| Canale | `wlan_intf_opcode_channel_number` | sì |
| Reti visibili: segnale, frequenza, capacità, velocità supportate | `WlanGetNetworkBssList`, `WLAN_BSS_ENTRY` ([Microsoft](https://learn.microsoft.com/windows/win32/api/wlanapi/ns-wlanapi-wlan_bss_entry)) | sì |
| Dagli IE dei beacon: larghezza, PHY fino al Wi-Fi 7, paese, BSS Load (dispositivi e occupazione del canale), sicurezza (RSN, AKM, PMF, WPS), 802.11k/v/r | `ulIeOffset`, `ulIeSize` | sì (`ie/ie.go`) |
| Età della misura di ogni rete | `ullHostTimestamp` | sì (sopralluogo) |
| Intervallo dei beacon | `usBeaconPeriod`, in unità da 1024 µs | no |
| Rete fuori dal dominio regolatorio del paese | `bInRegDomain` | no |
| Ritrasmissioni, invii falliti, ACK mancati, FCS errati, duplicati (solo della propria scheda) | `wlan_intf_opcode_statistics`: `WLAN_STATISTICS` e `WLAN_PHY_FRAME_STATISTICS` ([Microsoft](https://learn.microsoft.com/windows/win32/api/wlanapi/ns-wlanapi-wlan_statistics), [contatori](https://learn.microsoft.com/windows/win32/api/wlanapi/ns-wlanapi-wlan_phy_frame_statistics)) | no; se i driver li riempiano: **non verificato** |
| Collegamento in tempo reale: qualità, velocità, Wi-Fi 7 multi-link con segnale, larghezza e frequenza per collegamento | `wlan_intf_opcode_realtime_connection_quality` ([Microsoft](https://learn.microsoft.com/windows/win32/api/wlanapi/ns-wlanapi-wlan_realtime_connection_quality)); pagina segnata «prerelease»; non serve il permesso della posizione | no; da quale Windows: **non verificato**; per la frequenza il nome del campo dice MHz, il testo kHz ([pagina](https://learn.microsoft.com/windows/win32/api/wlanapi/ns-wlanapi-wlan_realtime_connection_quality_link_info)) |
| Fine della scansione, disconnessioni (il motivo è garantito solo per i collegamenti non riusciti: [Microsoft](https://learn.microsoft.com/windows/win32/api/wlanapi/ns-wlanapi-wlan_connection_notification_data), corretto il 22/12) | `WlanRegisterNotification`, sorgente ACM: `wlan_notification_acm_scan_complete`, `wlan_notification_acm_disconnected` ([Microsoft](https://learn.microsoft.com/windows/win32/api/wlanapi/nf-wlanapi-wlanregisternotification), [elenco](https://learn.microsoft.com/windows/win32/api/wlanapi/ne-wlanapi-wlan_notification_acm-r1), [motivi](https://learn.microsoft.com/windows/win32/nativewifi/wlan-reason-code)) | no: oggi aspetta 4 secondi fissi (`wlan_windows.go:164`) |
| Segnale cambiato, inizio e fine del roaming, collegamento peggiorato o migliorato, cambio di modalità della scheda | sorgente MSM: `wlan_notification_msm_signal_quality_change`, `_roaming_start`, `_roaming_end`, `_link_degraded`, `_link_improved`, `_adapter_operation_mode_change` ([elenco](https://learn.microsoft.com/windows/win32/api/wlanapi/ne-wlanapi-wlan_notification_msm-r1)); richiede la capability `wiFiControl`, cioè il consenso alla posizione ([Microsoft](https://learn.microsoft.com/windows/win32/nativewifi/wi-fi-access-location-changes)) | no |
| Rumore di fondo, SNR, MCS | nessuna API | no (la guida `wifi-segnale-snr` lo dice già) |

Limiti:

- Da Windows 11 24H2, senza il consenso alla posizione, `WlanGetNetworkBssList`, `WlanScan`,
  `WlanGetAvailableNetworkList` e `WlanQueryInterface` sulla connessione attuale rispondono `ERROR_ACCESS_DENIED`.
  Microsoft chiede di limitare le richieste perché l'icona della posizione non compaia di continuo
  ([Microsoft](https://learn.microsoft.com/windows/win32/nativewifi/wi-fi-access-location-changes)). Polaris lo gestisce
  già (`winapi/hints.go`, `LocationHint`).
- Le reti vicine si aggiornano solo con le scansioni. Il servizio WLAN scansiona ogni 60 secondi e, da collegato, a volte
  mai; `WlanScan` può svuotare l'elenco, deve finire entro 4 secondi e «may increase latency»
  ([Microsoft, WlanScan](https://learn.microsoft.com/windows/win32/api/wlanapi/nf-wlanapi-wlanscan)).
- Polaris legge già quasi tutto. Mancano i contatori, l'opcode in tempo reale, le notifiche e l'intervallo dei beacon.

## 4. Valori da mostrare in diretta e come spiegarli

Polaris ha già un pezzo di «in diretta»: il sopralluogo (`windows/internal/survey`, `core/src/engine/survey.ts`) legge
segnale e velocità ogni secondo, conta i roaming e misura il ping al router, con soglie e fonti scritte nel codice. Sotto,
per ogni valore: la frase per il tecnico, le soglie con la fonte, cosa fare se è scarso. «Senza monitor» vuol dire che si
legge con le API del §3.

| Valore | Senza monitor | Buono | Da guardare | Scarso | Fonte |
|---|---|---|---|---|---|
| Segnale | sì | da -67 dBm (ottimo da -60) | sotto -67, fino a -80 dBm | sotto -80 dBm | Cisco (-67) e scelte di Polaris |
| Rumore e SNR | no | SNR 25 dB, rumore fino a -92 dBm | | | Cisco (voce) |
| Velocità di collegamento | sì | | | | nessuna soglia standard |
| Ritrasmissioni | forse | sotto 10 % | 10-20 % | oltre 20 % | 7signal (voce), Cisco; gradini: scelta di Polaris |
| Occupazione del canale | se l'AP la dichiara | sotto 50 % | 50-75 % | oltre 75 % | Cisco, Meraki; gradini: scelta di Polaris |
| Dispositivi sull'AP | se l'AP lo dichiara | | | | nessuna soglia affidabile |
| Vicini sullo stesso canale | sì | nessuno oltre -75 dBm | | | scelta di Polaris |
| Sicurezza | sì | WPA3 o PMF obbligatorio | WPA2-AES | aperta, WEP, TKIP | Wi-Fi Alliance; giudizio di Polaris |
| Deauth in massa | no | | | | nessuna soglia standard |

**Segnale (dBm).** Senza monitor: sì.

- Frase: «Quanto forte arriva l'AP. Più vicino a zero è meglio: -50 è forte, -80 è debole. 3 dB in meno sono metà della
  potenza.»
- Soglie già nel motore: da -60 ottimo (scelta di Polaris), da -67 buono (Cisco, minimo per la voce: «The optimal VoWLAN
  Cell Edge recommendation is -67 dBm», [Cisco](https://www.cisco.com/en/US/docs/wireless/technology/vowlan/troubleshooting/8_Site_Survey_RF_Design_Valid.html)),
  fino a -72 informazione (Juniper Mist secondo `survey.ts`, non ricontrollato), sotto -80 problema (scelta di Polaris).
- Se è scarso: avvicinarsi o spostare l'AP, togliere ostacoli, aggiungere un AP.

**Qualità del segnale (%).** Senza monitor: sì. Per Microsoft va da 0 a 100 in modo lineare tra -100 e -50 dBm
([Microsoft](https://learn.microsoft.com/windows/win32/api/wlanapi/ns-wlanapi-wlan_realtime_connection_quality)); Polaris
la converte già (`qualityToDbm` in `wifi.ts`). Da mostrare solo quando manca il valore in dBm.

**Rumore e SNR.** Senza monitor: no. Con il monitor di Windows: no (§2.2).

- Frase: «Windows non dice quanto rumore c'è sul canale, quindi il rapporto segnale/rumore non si calcola.»
- Riferimento: per la voce «The Noise floor should not exceed -92 dBm, which facilitates a Signal to Noise Ratio of 25
  dB» ([Cisco](https://www.cisco.com/en/US/docs/wireless/technology/vowlan/troubleshooting/8_Site_Survey_RF_Design_Valid.html)).
- Unica strada a basso costo: il sensore ESP32, che per ogni frame dà `noise_floor` in dBm
  ([ESP-IDF](https://github.com/espressif/esp-idf/blob/v5.4/components/esp_wifi/include/local/esp_wifi_types_native.h)).

**Velocità di collegamento (Mbps).** Senza monitor: sì, in ricezione e in trasmissione.

- Frase: «La velocità a cui il PC e l'AP si parlano adesso. Scende con il segnale debole o con i disturbi. Quella reale,
  del test di velocità, è sempre più bassa.»
- Nessuna soglia standard: si può confrontare con la massima possibile per PHY e larghezza (scelta di Polaris, da
  definire). L'MCS non c'è: né nelle API né nei frame catturati (§2.5).

**Ritrasmissioni (%).** Senza monitor: forse, dai contatori della propria scheda, se il driver li riempie.

- Calcolo proposto: aumento di `ullRetryCount` diviso aumento di `ullTransmittedFrameCount` nell'ultimo intervallo (da
  provare sulle schede vere).
- Frase: «Quante volte il PC ha dovuto ripetere un invio. Qualche ripetizione è normale; tante vogliono dire disturbi o
  segnale debole.»
- Soglie: sotto il 10 % per la voce ([7signal](https://7signal.com/blog/understanding-80211-retries/)); «Retransmissions
  should be kept under 20 percent» ([Cisco](https://www.cisco.com/en/US/docs/wireless/technology/vowlan/troubleshooting/8_Site_Survey_RF_Design_Valid.html)).
- Se sono alte: canale affollato o disturbato, segnale debole, troppi dispositivi.

**Errori di ricezione (FCS) e ACK mancati.** Senza monitor: forse (`ullFCSErrorCount`, `ullACKFailureCount`). Nessuna
soglia trovata (**non verificato**): mostrare l'andamento («stabile», «in aumento»), non un giudizio.

**Occupazione del canale (%).** Senza monitor: sì, se l'AP la dichiara nel BSS Load.

- Frase: «Per quanto tempo l'AP sente il canale occupato. Oltre la metà, tutti aspettano il proprio turno.»
- Soglie: «Over all Channel Utilization should be less than 50 percent» ([Cisco](https://www.cisco.com/en/US/docs/wireless/technology/vowlan/troubleshooting/8_Site_Survey_RF_Design_Valid.html));
  «If utilization exceeds 75%+, review other non-overlapping channels» ([Meraki](https://documentation.meraki.com/Wireless/Troubleshooting_and_Support/Troubleshooting/Tools_for_Troubleshooting_Poor_Wireless_Performance)).
  Polaris avvisa già dal 50 % (`SURVEY_UTIL_WARN`).
- Va detto che è il valore dichiarato dall'AP, non una misura di Polaris. Quanti AP domestici lo mandano: **non
  verificato**.

**Dispositivi collegati all'AP.** Senza monitor: sì, se l'AP lo dichiara nel BSS Load. Nessuna soglia affidabile
(**non verificato**): dipende dal traffico. Mostrare il numero senza giudizio: «più dispositivi, più turni».

**Larghezza del canale.** Senza monitor: sì.

- Frase: «Un canale largo è più veloce, ma raccoglie più disturbi e lascia meno canali liberi.»
- Indicazioni della guida di Polaris (`core/src/guides/wifi.ts`): a 2,4 GHz 20 MHz; a 5 GHz 80 MHz in casa, 20-40 MHz in
  un edificio con molti AP.

**Reti sullo stesso canale e su canali sovrapposti.** Senza monitor: sì, dalla scansione.

- Frase: «Le reti sullo stesso canale fanno i turni; quelle su canali sovrapposti si disturbano a vicenda.»
- Soglie: vicini «forti» oltre -75 dBm (scelta di Polaris, `STRONG_NEIGHBOUR_DBM`); a 2,4 GHz solo i canali 1, 6 e 11, come dice già
  la guida di Polaris (`core/src/guides/wifi.ts`).
  Cisco chiede «a minimum of the three non-overlapping channels» e non supporta il progetto tutto sullo stesso canale
  ([Cisco](https://www.cisco.com/en/US/docs/wireless/technology/vowlan/troubleshooting/8_Site_Survey_RF_Design_Valid.html)).

**DFS (canali radar a 5 GHz, dal 52 al 144).** Senza monitor: sì, dal canale dell'AP.

- Frase: «Su questi canali l'AP deve lasciare il posto ai radar: può cambiare canale all'improvviso e restare muto per
  un minuto o più.»
- Numeri: prima di trasmettere l'AP ascolta 60 secondi, 10 minuti tra 5600 e 5650 MHz (canali 120-128); dopo un radar il
  canale resta vietato 30 minuti. Fonte **secondaria**: riassunto di ETSI EN 301 893 su
  [wireless.kernel.org](https://wireless.kernel.org/en/developers/dfs/etsi); il testo attuale della norma non è stato
  letto.
- In diretta: se durante la misura l'AP lascia un canale DFS, dirlo (probabile radar: deduzione, non misura).

**Roaming.** Senza monitor: sì; il sopralluogo conta già i cambi di AP.

- Frase: «Il PC è passato a un altro AP della stessa rete.» Client «appiccicoso»: un altro AP della stessa rete più forte
  di almeno 8 dB (scelta di Polaris, `SURVEY_STICKY_DB`). Il supporto 802.11k/v/r si legge già dagli IE.

**Beacon e numero di reti (SSID) per AP.** Senza monitor: sì.

- Frase: «Ogni nome di rete trasmette i suoi beacon circa 10 volte al secondo, a bassa velocità: tanti nomi di rete
  rubano tempo d'aria a tutti.»
- Numeri: l'intervallo è in unità da 1024 µs ([Microsoft, WLAN_BSS_ENTRY](https://learn.microsoft.com/windows/win32/api/wlanapi/ns-wlanapi-wlan_bss_entry));
  il valore tipico è 100 unità, cioè 102,4 ms ([Intuitibits](https://www.intuitibits.com/2017/08/28/honey-shrunk-beacon-interval/),
  fonte secondaria). Con 8 SSID a 1 Mbps il calcolatore di un produttore stima oltre il 15 % del tempo d'aria in
  una versione della pagina e oltre il 18 % in un'altra ([Purple](https://www.purple.ai/en-gb/wifitools/beacon-overhead-calculator);
  **non verificato**).
- Se sono tanti: ridurre gli SSID.

**Reti nascoste.** Senza monitor: sì (nome vuoto).

- Frase: «Una rete nascosta non è più sicura e può dare problemi di collegamento e di roaming.»
- Fonte: «We don't recommended configuring Wi-Fi networks to not broadcast its SSID, as there are minimal security
  benefits» ([Microsoft](https://learn.microsoft.com/windows/win32/nativewifi/non-broadcast-profile-sample)); l'opzione per
  collegarsi a una rete nascosta è un rischio perché i PC «will probe for and attempt connections to any wireless
  network» ([Microsoft](https://learn.microsoft.com/windows-server/networking/core-network-guide/cncg/wireless/e-wireless-access-deployment)).

**Sicurezza (WPA2, WPA3) e PMF.** Senza monitor: sì; Polaris legge già l'IE RSN.

- Frase: «WPA3 è la protezione attuale. WPA2 con AES va ancora bene. Rete aperta, WEP o TKIP no.»
- Fonte: WPA3 «Require use of Protected Management Frames (PMF)» e «PMF is required for all new certified devices»
  ([Wi-Fi Alliance](https://www.wi-fi.org/discover-wi-fi/security)). I gradini del giudizio sono una scelta di Polaris.

**Deauth e disassoc in massa (possibile attacco).** Senza monitor: no. Windows dà solo le proprie disconnessioni (notifiche
ACM, §3), di solito senza il motivo.

- Frase: «Qualcuno sta buttando fuori i dispositivi dalla rete.»
- Con PMF i deauth e disassoc falsi non funzionano ([Espressif](https://docs.espressif.com/projects/esp-idf/en/v5.0.3/esp32/api-guides/wifi-security.html)).
- Nessuna soglia standard trovata (**non verificato**): andrebbe tarata sul campo.

**Probe request.** Senza monitor: no.

- Contengono l'indirizzo MAC del dispositivo, spesso casuale (Windows lo cambia: [WDI](https://learn.microsoft.com/windows-hardware/drivers/network/wdi-miniport-driver-design-guide),
  `netsh wlan set randomization`), e a volte i nomi delle reti nascoste salvate. Sono dati personali (§6).
- Consiglio: non mostrarli; al massimo un numero al minuto.

**Come presentarli.**

- Un riquadro per valore: numero, giudizio con icona e testo (mai solo il colore), una frase, «cosa fare» se è scarso,
  link alla guida.
- L'andamento degli ultimi minuti, come la pagina Monitor del ping (`core/src/ui/monitor.ts`).
- «Non misurato» con il motivo quando il driver non dà il dato, come vuole il contratto dello Scan.
- Guide nuove per ritrasmissioni, errori, beacon e SSID, DFS e PMF: ogni metrica va spiegata in una guida (`CLAUDE.md`).
- Il nome: non «Monitor», che in Polaris è già la pagina del ping.

## 5. Come fanno gli altri programmi per Windows

| Programma | Come ottiene i dati | Driver o hardware in più | Con quali schede |
|---|---|---|---|
| Wireshark con Npcap | cattura in monitor con radiotap ([wiki](https://wiki.wireshark.org/CaptureSetup/WLAN)) | Npcap con `/dot11_support` | quelle con NetMon; AirPcap non più in vendita dal 2/10/2017 |
| Microsoft Network Monitor 3.4 | ultima versione; tra le funzioni «Wireless Monitor Mode Capturing» ([Microsoft](https://learn.microsoft.com/troubleshoot/windows-server/networking/network-monitor-3)) | il suo driver di cattura | quelle con NetMon |
| NirSoft WifiInfoView | API Wi-Fi di Windows; mostra segnale, qualità, canale, PHY e, dal BSS Load, dispositivi e occupazione; senza consenso alla posizione dà «Error 5» ([NirSoft](https://www.nirsoft.net/utils/wifi_information_view.html)) | nessuno | tutte (come Polaris) |
| NirSoft WifiChannelMonitor | «using Microsoft Network Monitor capture driver in monitor mode»; avvisa che alcune schede non danno il segnale, tornano al canale predefinito o catturano solo 802.11g ([NirSoft](https://www.nirsoft.net/utils/wifi_channel_monitor.html)) | Network Monitor 3.x | quelle con NetMon |
| Acrylic Wi-Fi (Tarlogic) | monitor con un proprio driver NDIS, «for 802.11a/b/g/n and 20MHz channel widths, always depending on the card» ([Acrylic](https://acrylicwifi.com/en/blog/wifi-monitor-mode)) | driver di Acrylic | un elenco di chiavette USB ([Acrylic](https://acrylicwifi.com/en/wifi-sniffer/requirements-and-compatibility)) |
| inSSIDer (Oscium, già MetaGeek) | «The heart of inSSIDer has always been a Wi-Fi scanner»; analizza i pacchetti quando ha schede di cattura ([Oscium](https://www.oscium.com/blog/under-the-hood-of-inssider-5)) | facoltativo | dettagli **non verificati** |
| Ekahau con Sidekick 2 | apparecchio esterno con radio Wi-Fi proprie e analizzatore di spettro; la scheda del portatile solo per prove facoltative | Sidekick 2 | dichiarazioni del produttore riprese dai rivenditori, **non verificate** |
| Vistumbler | API Wi-Fi di Windows o `netsh wlan show networks mode=bssid`; licenza GPL | nessuno | tutte (fonte: risultati di ricerca, **non verificato** sul sorgente) |

In sintesi: chi fa la vera modalità monitor su Windows porta un driver suo (Npcap, Acrylic, Network Monitor) o un
apparecchio esterno (Ekahau, prima AirPcap). Chi non porta driver (WifiInfoView, Vistumbler, la parte di base di
inSSIDer) fa quello che Polaris fa già.

## 6. Limiti legali (nota breve, non è un parere legale)

- **Art. 617-quater c.p.**: «Chiunque fraudolentemente intercetta comunicazioni relative a un sistema informatico o
  telematico o intercorrenti tra più sistemi, ovvero le impedisce o le interrompe, è punito con la reclusione da un anno e
  sei mesi a cinque anni»; si procede a querela, d'ufficio nei casi aggravati
  ([Brocardi](https://www.brocardi.it/codice-penale/libro-secondo/titolo-xii/capo-iii/sezione-v/art617quater.html)).
  Riguarda sia catturare le comunicazioni altrui sia **disturbarle** (deauth, jamming).
- **Art. 617-quinquies c.p.**: punisce chi, «fuori dei casi consentiti dalla legge», al fine di intercettare,
  impedire o interrompere comunicazioni informatiche, si procura, diffonde o installa «apparecchiature, programmi, codici»
  adatti allo scopo ([Brocardi](https://www.brocardi.it/codice-penale/libro-secondo/titolo-xii/capo-iii/sezione-v/art617quinquies.html)).
  Per Polaris conta che lo scopo resti evidente e solo diagnostico.
- L'**art. 617-bis** citato nella richiesta riguarda le comunicazioni «telegrafiche o telefoniche»
  ([Brocardi](https://www.brocardi.it/codice-penale/libro-secondo/titolo-xii/capo-iii/sezione-v/art617bis.html)): per il
  Wi-Fi il corrispondente è il 617-quinquies.
- **Direttiva ePrivacy 2002/58/CE, art. 5(1)**: gli Stati garantiscono la riservatezza delle comunicazioni e dei dati
  sul traffico sulle reti pubbliche e vietano ascolto, registrazione e intercettazione senza consenso (parafrasi del testo
  consolidato su [legislation.gov.uk](https://www.legislation.gov.uk/eudr/2002/58/article/5); EUR-Lex non era leggibile da
  qui).
- **Indirizzi MAC**: il Gruppo di lavoro Articolo 29 li considera dati personali anche dopo l'hashing, e il tracciamento
  dei dispositivi via Wi-Fi richiede il consenso o l'anonimizzazione (parere 01/2017, riassunto da
  [Hunton](https://www.hunton.com/privacy-and-cybersecurity-law-blog/working-party-adopts-opinion-proposed-eprivacy-regulation);
  il parere originale non è stato letto).

Regole prudenti per Polaris (da far confermare a un legale, soprattutto per i clienti sanitari):

1. Solo sulle reti del cliente o con la sua autorizzazione, scritta nella conferma prima di partire.
2. **Mai trasmettere**: niente deauth, niente frame costruiti. In NetMon il driver non può inviare (§1.3).
3. Solo le intestazioni dei frame di gestione: beacon e probe response (annunci pubblici degli AP), deauth e disassoc
   contati. Mai frame dati, mai contenuti, mai decifrare.
4. Nessun MAC di dispositivi: solo conteggi. Probe request non mostrati.
5. Le reti dei vicini solo come conteggi, canali e dBm, come fa già il sopralluogo.
6. Niente salvato per impostazione: nel rapporto solo riepiloghi.

## 7. Raccomandazione per Polaris

### Strada A, da fare per prima: «Wi-Fi in diretta» senza modalità monitor

- **Requisiti**: nessun amministratore, nessun driver, qualunque scheda. Serve il consenso alla posizione di Windows 11
  per scansioni ed elenco reti, già gestito con `LocationHint`.
- **Cosa mostra**: tutti i valori «senza monitor» del §4, aggiornati ogni secondo (collegamento e contatori) e a ogni
  scansione (vicini), con frase, giudizio e andamento.
- **Come**: si parte dal sopralluogo (`survey`: lettura al secondo, roaming, ping al router). Si aggiungono la lettura di
  `WLAN_STATISTICS` (differenze al secondo), l'opcode in tempo reale dove c'è, le notifiche ACM (fine scansione al posto
  dell'attesa fissa di 4 s, disconnessioni) e `usBeaconPeriod`. Scansioni su richiesta o ogni 30-60 secondi
  con un avviso (scelta da fare).
- **Rischi**: driver che non riempiono i contatori («non misurato»); le scansioni rallentano la rete e fanno comparire
  l'icona della posizione; opcode in tempo reale ancora «prerelease»; i nomi dei vicini sono dati altrui.
- **Lavoro**: medio. Go: parser di `WLAN_STATISTICS` con test a byte, come `wlan.go`; contratto dello Scan cambiato
  insieme in `scan.go` e `types.ts`; motore: giudizi e frasi; interfaccia: pagina nuova; guide nuove.
- **Dove sta nel piano**: la 0.15.0 «Rete» ha già «impostazioni della scheda Wi-Fi», «monitor a lungo termine con CSV» e
  «mappa del Wi-Fi» (`docs/PIANO.md:19`).

### Strada B, solo dopo una prova su hardware: modalità monitor nativa sperimentale

- **Requisiti**: amministratore; una scheda con driver Native 802.11 che dichiara la modalità monitor (in pratica una
  chiavetta USB: quale, **non verificato**); conferma esplicita perché la connessione Wi-Fi cade per tutta la misura.
- **Cosa mostrerebbe**, se ndiscap consegna i frame: sul solo canale dove resta la scheda, i beacon di tutti gli AP con
  il segnale di ogni frame, i deauth e disassoc contati, la quota di frame ripetuti e di frame con FCS errato, il numero
  di dispositivi attivi. Non il rumore, non l'MCS.
- **Come**: salvare la modalità con `WlanQueryInterface`, passare a NetMon con `WlanSetInterface`, catturare N secondi
  con NetEventPacketCapture come in `l2disc` (eventi 1001 e 1002 con la parola chiave 0x10000), tenere solo le intestazioni
  dei frame di gestione, poi ripristinare sempre ExtSTA e ricontrollare all'avvio.
- **Rischi**: funziona su poche schede; dopo un blocco del programma la scheda potrebbe restare in monitor; il canale non
  si sceglie; la lista dei permessi predefinita non è documentata; un tecnico collegato in Wi-Fi perde la rete.
- **Lavoro**: grande, e la CI non lo può provare.
- **Prova preliminare** (mezza giornata, senza codice di prodotto) sul PC di Giovanni con una chiavetta compatibile:
  1. `netsh wlan show wirelesscapabilities`: la riga della modalità monitor dice «supportata»?
  2. Da amministratore, uno script PowerShell di prova (Add-Type) che chiama `WlanSetInterface` con NetMon.
  3. `netsh trace start capture=yes Wifi.Type=Management tracefile=...`, 30 secondi, poi `netsh trace stop`.
  4. `etl2pcapng` e Wireshark: ci sono i beacon delle altre reti, con il segnale?
  5. Ritorno a ExtSTA; poi la stessa prova chiudendo lo script a metà, per vedere cosa resta.
  Se al punto 4 non arrivano i frame delle altre reti, la strada B si abbandona.

### Strada C: Wireshark con Npcap come strumenti esterni

- Già nel piano 0.15.0 («Wireshark come collegamento»). Si aggiunge una guida: installare Npcap con l'opzione per il
  traffico 802.11, controllare la scheda, la connessione che cade, la licenza (gratuita su pochi sistemi) e le regole del
  §6.
- Niente Npcap dentro Polaris: driver in kernel e ridistribuzione solo con licenza OEM.

### Nota: il sensore ESP32

`docs/ESP32.md` prevede già la modalità promiscua filtrata sui frame di gestione, con «solo i beacon» decodificati (riga
23). L'ESP32 dà per ogni frame segnale e rumore in dBm, canale, tipo di PHY, MCS (per l'802.11n) e larghezza 20/40 MHz
([intestazione ESP-IDF](https://github.com/espressif/esp-idf/blob/v5.4/components/esp_wifi/include/local/esp_wifi_types_native.h),
[API](https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/network/esp_wifi.html)). È l'unica
strada economica per l'SNR e per un monitor vero senza toccare i driver di Windows. Nel piano viene dopo la 0.17.0.

### Come provarle

- **CI** (macchina virtuale Windows Server 2025 senza Wi-Fi): solo il caso «nessuna scheda Wi-Fi», i parser con test a
  byte in Go e il motore con scansioni sintetiche in TypeScript.
- **PC di Giovanni** (Windows 11 in italiano): strada A confrontando i valori con `netsh wlan show interfaces` e con
  WifiInfoView, a casa e in un posto affollato; strada B con la prova preliminare qui sopra. Meglio leggere i dati dalle
  API che dall'output di `netsh`, che in italiano ha etichette tradotte.

## Decisioni che spettano a Giovanni

1. Fare la strada A, in quale versione (la 0.15.0 «Rete» è la più vicina) e con quale nome (non «Monitor», già usato).
2. Le scansioni dei vicini: solo su richiesta o periodiche, e ogni quanto. Rallentano la rete e fanno comparire l'icona
   della posizione.
3. Fare o no la prova della strada B, e comprare una chiavetta USB adatta. Se la prova riesce: accettare una funzione
   solo da amministratore, con conferma esplicita, che scollega il Wi-Fi durante la misura.
4. Npcap: mai incluso nel pacchetto. Scegliere tra solo guida e collegamento a Wireshark (consigliato) e Polaris che usa
   Npcap se l'utente l'ha installato da sé (da valutare la licenza: la versione gratuita vale per pochi sistemi).
5. Quali frame raccogliere in modalità monitor. Proposta: solo intestazioni dei frame di gestione (beacon e probe
   response; deauth e disassoc contati); mai frame dati né contenuti; probe request no, o solo il numero; MAC dei
   dispositivi mai.
6. Cosa conservare: niente per impostazione? Nel rapporto solo riepiloghi? Il CSV della 0.15.0 solo per la propria
   connessione?
7. I vicini in diretta: solo conteggi, come nel sopralluogo, o anche i nomi delle reti?
8. Anticipare o no il sensore ESP32 per rumore, SNR e monitor vero.
9. Far rivedere la nota legale (§6) a un legale, soprattutto per l'uso nelle strutture sanitarie.

## Cosa non si è potuto verificare

- Se ndiscap (netsh trace, NetEventPacketCapture, pktmon) consegna i frame grezzi delle altre reti quando la scheda è in
  NetMon. Ci sono solo indizi (§2.3).
- Quali schede di oggi supportano NetMon: nessun elenco ufficiale. Intel no; WDI no per documentazione; WiFiCx assente
  dalla documentazione; Realtek, Qualcomm e MediaTek senza fonti. Se i driver del vecchio modello funzionano su Windows 11.
- [verificato il 22/12/2026] La scheda del PC di Giovanni è una Intel BE200 (driver 23.150.0.4) e il suo
  `netsh wlan show wirelesscapabilities` dice «Modalità Network Monitor: non supportata» e «Modalità promiscua: Non
  supportato»: lì la strada B non si può fare senza una chiavetta USB compatibile.
- La lista dei permessi predefinita di `wlan_secure_current_operation_mode`.
- Cosa succede alla scheda se Polaris si chiude o si blocca in NetMon; se Windows si ricollega da solo al ritorno in
  ExtSTA; su quale canale resta la scheda in NetMon.
- `wlan_intf_opcode_realtime_connection_quality`: da quale versione di Windows, con quali driver, MHz o kHz.
- Se i driver riempiono `WLAN_STATISTICS` e se la lettura richiede diritti o il consenso alla posizione; lo stesso per
  `wlan_intf_opcode_rssi`, che la pagina di Microsoft sulla posizione non nomina.
- Le soglie per ritrasmissioni, errori, dispositivi sull'AP e deauth in massa: non esiste uno standard; Cisco e 7signal
  parlano della voce. I numeri del DFS vengono da una fonte secondaria; ETSI EN 301 893 attuale non è stato letto.
- Il testo ufficiale della direttiva ePrivacy (EUR-Lex non leggibile da qui) e il parere 01/2017 del Gruppo Articolo 29
  (letto solo un riassunto). La nota del §6 non è un parere legale.
- I dettagli di inSSIDer, Ekahau Sidekick 2 e Vistumbler: dichiarazioni dei produttori o risultati di ricerca, non
  documentazione tecnica letta per intero.
