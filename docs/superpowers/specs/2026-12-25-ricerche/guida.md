# La sezione Guida di STARNET Polaris: che cosa c'è, che cosa manca, come completarla

Ricerca del 25 dicembre 2026. Il repository è stato letto al commit `587098b`, senza modificarlo; le prove sono state fatte su una copia a parte.
Come leggere le affermazioni: **[fonte]** = letto in un documento o nel codice, con indirizzo; **[prova]** = misurato o provato oggi; **[proposta]** o
**[stima]** = parere mio, da approvare o da verificare.

## 1. Conclusioni

1. **Da correggere prima di pubblicare la 0.14.0.** La guida «Aggiornamenti, supporto di Windows e antivirus» e il giudizio del programma dicono che gli
   aggiornamenti di sicurezza estesi (ESU) di Windows 10 per i privati sono finiti il 13 ottobre 2026. Microsoft oggi dice **12 ottobre 2027**, e ci si
   può ancora iscrivere. Un PC con Windows 10 Home iscritto e aggiornato riceve quindi un giudizio «critico» sbagliato. Mancano anche le versioni 26H1 e 26H2 di
   Windows 11. Dettagli al capitolo 2.
2. **Oggi la Guida è una buona biblioteca di reti e di diagnosi del PC, non ancora di informatica generale:** 86 guide in 10 capitoli, 62.876 parole, 17
   schemi, 9 videoguide, 251 voci di glossario.
3. **Copertura di oggi rispetto agli elenchi ufficiali** (CompTIA Tech+, A+, Network+, Security+, ICDL): almeno una guida tocca 108 obiettivi su 166.
   Network+ è quasi completo (24 su 25); i vuoti grandi sono ICDL (7 su 20), la parte di Tech+ su programmi, dati e browser, e in A+ telefoni, schermi,
   macOS, Linux, virtualizzazione e mestiere del tecnico. Sui cavi mancano del tutto T568A/B, coppie separate, tester e TDR: servono al tester dei cavi in programma.
4. **Il cliente curioso oggi non trova le sue parole.** Su 45 parole di tutti i giorni provate nella ricerca vera, 14 non danno nessun risultato: tra queste
   «truffa», «hacker», «android», «iphone», «cookie», «hdmi», «schermo nero», «password dimenticata», «intelligenza artificiale».
5. **Proposta:** da 10 a 18 capitoli e da 86 a 210 articoli: 124 nuovi, 23 da ampliare o aggiornare, 63 che restano come sono. Circa 96.870
   parole in più (da 62.876 a circa 159.746), 38 schemi, 198 voci di glossario. Così si toccano 162 obiettivi su 166; gli altri 4 sono norme, contratti
   e verifiche formali, lasciati fuori di proposito.
6. **La pagina va riorganizzata insieme al primo capitolo nuovo.** Oggi tutte le schede di tutti i capitoli stanno in una pagina sola: su uno schermo da telefono
   sono 24,4 schermate, con 210 articoli diventano 49,3. Con i capitoli chiusi da aprire al tocco scendono a 8,5.
7. **Il peso non è un problema:** con 124 articoli finti della stessa lunghezza il file dell'interfaccia passa da 2,57 a 3,22 MB; con schemi e glossario si
   stimano 3,4 MB. Ogni eseguibile cresce di circa 0,8 MB su 30.
8. **Le quattro stelle della pagina Guida non cambiano.** Dicono in quattro modi la misura peggiore dell'analisi e non dipendono dai capitoli. Provato: con 18 capitoli e
   210 articoli le 204 prove dei gesti in Chrome passano tutte. Nemmeno il motore cambia: `engine.js` è identico byte per byte.
9. **Aggiungere una guida è semplice e la ricetta è provata** (capitolo 6). Le prove automatiche fermano 7 errori tipici su 9; gli altri due (grassetto nei titoli,
   due colonne con lo stesso nome) vanno guardati a mano.
10. **Scrittura a blocchi:** un capitolo è un file, quindi un blocco indipendente con un solo scrittore; chi controlla i fatti non è mai chi ha scritto; una
    persona sola tocca i file comuni. Si va a tappe, ognuna visibile alla fine; il tempo si misura sulla prima (capitolo 7).
11. **I testi «base» di oggi non sono ancora per chi parte da zero:** 24 guide base su 30 stanno sotto 60 nell'indice Gulpease, la soglia di difficoltà per chi ha
    la licenza media. Per gli articoli base nuovi propongo 60 o più.
12. **Sul telefono la Guida può arrivare senza riscriverla:** il progetto Android prevede di caricare la stessa interfaccia. Se si sceglie un'app senza pagina web, le guide si
    esportano in JSON senza perdite (provato).

## 2. Da correggere subito: le date di Windows

| Che cosa | Oggi in Polaris | Che cosa dice Microsoft (letto il 25/12/2026) |
|---|---|---|
| ESU di Windows 10 per i privati | `core/src/engine/pc.ts:67`: `WIN10_ESU_CONSUMER = '2026-10-13'` | «I dispositivi Windows 10 registrati al programma ESU continueranno a ricevere aggiornamenti della sicurezza critici e importanti fino al 12 ottobre 2027» ([microsoft.com, fine del supporto](https://www.microsoft.com/it-it/windows/end-of-support)) |
| Ci si può ancora iscrivere? | il giudizio dice «programma ESU per i privati [terminato] il 13 ottobre 2026» | «Puoi iscriverti al programma ESU in qualsiasi momento fino al suo termine il 12 ottobre 2027.» ([microsoft.com, ESU](https://www.microsoft.com/it-it/windows/extended-security-updates)) |
| Windows 11 26H2 (build 26300) | manca da `WIN11_EOS` (`pc.ts:57-63`): «non ancora nel calendario di Polaris» | disponibile dal 29/9/2026; fine supporto 10/10/2028 (Home e Pro) e 9/10/2029 (Enterprise ed Education) ([release information](https://learn.microsoft.com/en-us/windows/release-health/windows11-release-information)) |
| Windows 11 26H1 (build 28000) | manca, come sopra | 14/3/2028 e 13/3/2029; «is scoped to support new devices that started coming to market in early 2026 and is not designed as a feature update for existing devices» (stessa pagina) |

**[prova]** Ho fatto girare il motore con la data di oggi: Windows 10 Home 22H2 risulta «critico» («Windows 10 Home non riceve più aggiornamenti di sicurezza…»), Windows 10 Pro
«attenzione» con la stessa data sbagliata, 26H1 e 26H2 solo «informazione». 24H2 e 25H2 sono giuste.

Dove intervenire: `core/src/engine/pc.ts` righe 57-67 (date, e alla 64 i numeri di build) e il commento alla 94; `core/src/engine/kb/metrics.ts:773` («note a metà 2026»); le attese in
`core/test/pc.test.ts:64` e `:67`, che oggi fissano il comportamento sbagliato. La guida (`core/src/guides/pc.ts:548-583`) prende le date dalle stesse costanti: si corregge da
sola, salvo rileggere le frasi al passato. La stessa riga c'è ancora nella copia di lavoro sul PC (guardata oggi in sola lettura).

## 3. Che cosa c'è già

### 3.1 In numeri [prova]

| Cosa | Quanto |
|---|---|
| Guide e capitoli | 86 in 10 |
| Parole nei testi | 62.876 (più 2.903 in titoli e riassunti) |
| Parole in media per guida | 731 |
| Tempo di lettura, al ritmo usato dal programma (180 parole al minuto) | circa 6 ore |
| Livelli | 30 base, 36 intermedio, 20 avanzato |
| Glossario | 251 voci, 5.427 parole |
| Videoguide | 9, con 47 scene e 147 frasi registrate (2.082 parole, 2,79 MB di audio) |
| Schemi | 17, disegnati a mano nel codice |
| Totale, tutto compreso | circa 73.300 parole |

### 3.2 Per capitolo

| Capitolo | Guide | Parole | Base | Intermedio | Avanzato | Schemi | Videoguide |
|---|---|---|---|---|---|---|---|
| Usare STARNET Polaris | 7 | 8.060 | 5 | 1 | 1 | 1 | 2 |
| Il computer | 23 | 21.988 | 9 | 13 | 1 | 5 | 2 |
| Trasferimento dati | 3 | 2.626 | 3 | 0 | 0 | 0 | 0 |
| Fondamenti | 9 | 4.011 | 4 | 4 | 1 | 4 | 3 |
| Wi-Fi | 11 | 6.416 | 4 | 4 | 3 | 2 | 2 |
| Rete cablata | 5 | 1.763 | 1 | 2 | 2 | 2 | 0 |
| Servizi di rete | 8 | 4.254 | 1 | 4 | 3 | 0 | 0 |
| Sicurezza | 7 | 4.770 | 1 | 4 | 2 | 1 | 1 |
| Reti complesse e sanità | 9 | 6.513 | 0 | 2 | 7 | 3 | 2 |
| Diagnosi | 4 | 2.475 | 2 | 2 | 0 | 0 | 1 |
| **Totale** | 86 | 62.876 | 30 | 36 | 20 | 18 | 13 |

### 3.3 Elenco completo delle guide

«Collegamenti» sono le altre guide a cui l'articolo rimanda; «Valori» sono le misure di Polaris che spiega. V = contiene una videoguida.

#### 1. Usare STARNET Polaris (`uso`)

| Guida | Titolo | Livello | Parole | Schemi | Collegamenti | Valori |
|---|---|---|---|---|---|---|
| `primi-passi` | Primi passi con STARNET Polaris | base | 796 | V | velocita-internet, trasferimento-mega, sezioni-del-programma, piano-esportazioni | - |
| `sezioni-del-programma` | Le sezioni del programma | base | 1.067 | - | trasferimento-copia, trasferimento-ritorno, trasferimento-mega, piano-esportazioni, wifi-in-diretta | - |
| `mappa-della-rete` | La mappa della rete | base | 1.772 | netmap, V | segmentazione, inventario-documentazione, scoprire-vlan, dispositivi-medicali-in-rete | 2 |
| `piano-esportazioni` | Piano d'azione, rapporti ed esportazioni | base | 851 | - | sezioni-del-programma, riga-di-comando | - |
| `strumenti-avanzati` | Strumenti avanzati: test, antivirus, cassetta degli attrezzi, monitor e infrastruttura | intermedio | 1.799 | - | test-velocita, velocita-internet, antivirus-defender, riga-di-comando, latenza-perdite-jitter-banda, wifi-in-diretta, wifi-stanza-per-stanza, inventario-documentazione, scoprire-vlan, segmentazione, certificati-servizi-interni, analisi-reti-grandi | - |
| `riga-di-comando` | La riga di comando (polaris-cli) | avanzato | 957 | - | sensori, spazio-disco, wifi-stanza-per-stanza, certificati-servizi-interni, processi-firme, avvio-automatico, minidump-schermate-blu, velocita-internet | - |
| `domande-frequenti` | Domande frequenti | base | 818 | - | trasferimento-copia, trasferimento-ritorno, velocita-internet, strumenti-avanzati, riga-di-comando, primi-passi | - |

#### 2. Il computer (`pc`)

| Guida | Titolo | Livello | Parole | Schemi | Collegamenti | Valori |
|---|---|---|---|---|---|---|
| `pc-come-funziona` | Come funziona un computer | base | 652 | - | dischi-hdd-ssd, memoria-processore, registro-eventi, salute-dischi-smart, test-velocita | 1 |
| `dischi-hdd-ssd` | Dischi: HDD, SSD SATA e NVMe | base | 677 | - | salute-dischi-smart, spazio-disco, test-velocita | 2 |
| `salute-dischi-smart` | Salute dei dischi: SMART, usura ed errori | intermedio | 1.134 | - | dischi-hdd-ssd, backup-continuita | 2 |
| `spazio-disco` | Cosa occupa spazio: analisi del disco e pulizia sicura | intermedio | 2.561 | - | salute-dischi-smart, dischi-hdd-ssd, avvio-processi, backup-continuita, memoria-processore, pc-lento-metodo, riga-di-comando | 2 |
| `test-velocita` | Test del processore e del disco: cosa misurano e come leggerli | intermedio | 885 | - | - | 2 |
| `memoria-processore` | Memoria e processore | base | 446 | - | - | 3 |
| `scheda-tecnica` | Scheda tecnica: processore, memoria e firmware | intermedio | 1.347 | - | test-velocita, requisiti-windows-11, aggiornamenti-sicurezza-pc | 5 |
| `sensori` | Sensori in tempo reale: temperature, frequenze e consumi | intermedio | 1.611 | - | scheda-tecnica, memoria-processore, batteria-alimentazione, riga-di-comando, test-velocita | - |
| `avvio-processi` | Avvio, riavvii e programmi in background | base | 458 | - | avvio-automatico | 3 |
| `processi-firme` | Processi, firme digitali e programmi in ascolto | intermedio | 1.029 | - | avvio-automatico | 4 |
| `avvio-automatico` | Avvio automatico: tutto ciò che parte da solo | avanzato | 1.525 | - | avvio-processi | 7 |
| `requisiti-windows-11` | Requisiti di Windows 11 e Controllo integrità PC | intermedio | 959 | - | scheda-tecnica, aggiornamenti-sicurezza-pc | 3 |
| `aggiornamenti-sicurezza-pc` | Aggiornamenti, supporto di Windows e antivirus | base | 404 | - | firewall, credenziali-aggiornamenti, minacce-comuni | 3 |
| `antivirus-defender` | Antivirus: Microsoft Defender e scansioni | base | 578 | - | - | 2 |
| `registro-eventi` | Il registro eventi: spegnimenti, schermate blu ed errori hardware | intermedio | 635 | - | salute-dischi-smart, minidump-schermate-blu | 3 |
| `minidump-schermate-blu` | Schermate blu: leggere i minidump | intermedio | 1.438 | - | registro-eventi, salute-dischi-smart, sensori | 4 |
| `dispositivi-driver` | Dispositivi e driver: Gestione dispositivi senza segreti | intermedio | 1.877 | usbspeed, V | pc-come-funziona, minidump-schermate-blu, avvio-automatico | 5 |
| `avvio-affidabilita` | Avvio lento, programmi che si chiudono e indice di stabilità | intermedio | 803 | bootphases | avvio-processi, minidump-schermate-blu | 6 |
| `manutenzione-windows` | Aggiornamenti che falliscono, test della memoria e file system | intermedio | 1.136 | ramtest, memtestusb, V | antivirus-defender, metodo-diagnosi, salute-dischi-smart | 5 |
| `protezione-dati-accessi` | Cifratura, backup e accessi: proteggere dati e PC | base | 598 | - | - | 8 |
| `stampanti` | Stampanti che non stampano | base | 256 | printpath | - | 1 |
| `batteria-alimentazione` | Batteria, alimentazione e temperature | base | 363 | - | - | 2 |
| `pc-lento-metodo` | PC lento: il metodo | intermedio | 616 | - | metodo-diagnosi, problemi-tipici, salute-dischi-smart, dischi-hdd-ssd, spazio-disco, memoria-processore, avvio-processi, batteria-alimentazione, test-velocita, registro-eventi | 4 |

#### 3. Trasferimento dati (`trasferimento`)

| Guida | Titolo | Livello | Parole | Schemi | Collegamenti | Valori |
|---|---|---|---|---|---|---|
| `trasferimento-copia` | Copiare i dati dal PC vecchio | base | 884 | - | - | - |
| `trasferimento-ritorno` | Rimettere i dati sul PC nuovo | base | 940 | - | trasferimento-copia | - |
| `trasferimento-mega` | Mandare una copia su MEGA | base | 802 | - | trasferimento-copia, trasferimento-ritorno | - |

#### 4. Fondamenti (`fondamenti`)

| Guida | Titolo | Livello | Parole | Schemi | Collegamenti | Valori |
|---|---|---|---|---|---|---|
| `come-funziona-una-rete` | Come funziona una rete: livelli e pacchetti | base | 580 | osi | mac-arp-switch, indirizzi-ip-subnet, gateway-routing-nat, tcp-udp-porte, metodo-diagnosi, latenza-perdite-jitter-banda | - |
| `indirizzi-ip-subnet` | Indirizzi IPv4, maschere e sottoreti | base | 572 | subnet, V | gateway-routing-nat, dhcp, connettivita-internet, switch-vlan, inventario-documentazione | 3 |
| `mac-arp-switch` | Indirizzi MAC, ARP e come lavora uno switch | intermedio | 407 | - | wifi-sicurezza, stp-loop-lacp | 2 |
| `dhcp` | DHCP: come i dispositivi ricevono l'indirizzo | base | 491 | dhcp, V | dns, ntp-syslog-snmp | 1 |
| `dns` | DNS: dai nomi agli indirizzi | intermedio | 487 | - | - | 3 |
| `gateway-routing-nat` | Gateway, routing e NAT | intermedio | 394 | - | segmentazione, connettivita-internet, dns, vpn-accesso-remoto | 2 |
| `tcp-udp-porte` | TCP, UDP, porte e ICMP | intermedio | 440 | traceroute | dicom-hl7-pacs | 2 |
| `ipv6` | IPv6 in pratica | avanzato | 283 | - | - | 1 |
| `latenza-perdite-jitter-banda` | Latenza, perdite, jitter e banda | base | 357 | V | qos | 5 |

#### 5. Wi-Fi (`wifi`)

| Guida | Titolo | Livello | Parole | Schemi | Collegamenti | Valori |
|---|---|---|---|---|---|---|
| `wifi-come-funziona` | Come funziona il Wi-Fi | base | 381 | - | wifi-multi-ap | 2 |
| `wifi-segnale-snr` | Segnale, rumore e SNR | base | 437 | V | - | 2 |
| `wifi-bande-canali` | Bande, canali e larghezza di canale | intermedio | 478 | channels24, V | - | 4 |
| `wifi-standard` | Gli standard: da Wi-Fi 4 a Wi-Fi 7 | intermedio | 354 | - | wifi-come-funziona | 1 |
| `wifi-sicurezza` | Sicurezza del Wi-Fi: da WEP a WPA3-Enterprise | intermedio | 443 | - | segmentazione | 4 |
| `wifi-progettazione` | Progettare la copertura Wi-Fi | avanzato | 435 | - | wifi-multi-ap | 3 |
| `wifi-roaming` | Roaming tra access point | avanzato | 392 | roaming | - | 3 |
| `wifi-multi-ap` | Mesh, controller e reti con più access point | avanzato | 321 | - | poe | 4 |
| `wifi-interferenze` | Interferenze e coesistenza | intermedio | 242 | - | - | 3 |
| `wifi-in-diretta` | Il Wi-Fi in diretta | base | 1.314 | - | wifi-bande-canali, wifi-interferenze, wifi-stanza-per-stanza, wifi-segnale-snr, wifi-roaming | 8 |
| `wifi-stanza-per-stanza` | Misurare il Wi-Fi stanza per stanza | base | 1.619 | - | wifi-interferenze, wifi-roaming, wifi-multi-ap, wifi-segnale-snr | 1 |

#### 6. Rete cablata (`cablata`)

| Guida | Titolo | Livello | Parole | Schemi | Collegamenti | Valori |
|---|---|---|---|---|---|---|
| `ethernet-cavi` | Ethernet, cavi e fibra | base | 385 | - | - | 1 |
| `switch-vlan` | Switch gestiti e VLAN | intermedio | 468 | vlan, intervlan | firewall, segmentazione, scoprire-vlan | 2 |
| `stp-loop-lacp` | Loop, Spanning Tree e aggregazione dei collegamenti | avanzato | 342 | - | continuita-servizi-critici | 1 |
| `poe` | Power over Ethernet | intermedio | 267 | - | - | - |
| `architettura-lan` | Architettura di una rete aziendale | avanzato | 301 | - | ntp-syslog-snmp, dispositivi-medicali-in-rete | - |

#### 7. Servizi di rete (`servizi`)

| Guida | Titolo | Livello | Parole | Schemi | Collegamenti | Valori |
|---|---|---|---|---|---|---|
| `firewall` | Firewall: come si filtra il traffico | intermedio | 632 | - | gateway-routing-nat, ipv6, monitoraggio-log, servizi-directory | 3 |
| `vpn-accesso-remoto` | VPN e accesso remoto | intermedio | 604 | - | privacy-normativa-sanita, connettivita-internet | 2 |
| `qos` | Qualità del servizio (QoS) | avanzato | 530 | - | architettura-lan | 4 |
| `ntp-syslog-snmp` | Servizi di gestione: ora esatta, log e monitoraggio | avanzato | 511 | - | monitoraggio-log, privacy-normativa-sanita | 1 |
| `connettivita-internet` | La connessione a Internet | intermedio | 609 | - | metodo-diagnosi | 6 |
| `voip-telefonia` | Telefonia VoIP | intermedio | 508 | - | qos, switch-vlan, poe, wifi-roaming | 4 |
| `stampa-di-rete` | Stampanti di rete | base | 413 | - | - | 1 |
| `servizi-directory` | Dominio, DNS interni e DHCP aziendale | avanzato | 447 | - | dhcp | 3 |

#### 8. Sicurezza (`sicurezza`)

| Guida | Titolo | Livello | Parole | Schemi | Collegamenti | Valori |
|---|---|---|---|---|---|---|
| `sicurezza-principi` | Principi di sicurezza della rete | base | 479 | - | segmentazione, continuita-servizi-critici | 2 |
| `segmentazione` | Segmentazione: dividere la rete in zone | avanzato | 775 | clinic, V | switch-vlan, firewall, wifi-multi-ap, inventario-documentazione, dispositivi-medicali-in-rete | 2 |
| `credenziali-aggiornamenti` | Credenziali, autenticazione e aggiornamenti | intermedio | 575 | - | - | 2 |
| `certificati-servizi-interni` | Certificati dei servizi interni | intermedio | 1.545 | - | riga-di-comando, dicom-hl7-pacs, continuita-servizi-critici | 1 |
| `minacce-comuni` | Le minacce più comuni | intermedio | 583 | - | credenziali-aggiornamenti, segmentazione, backup-continuita, monitoraggio-log, privacy-normativa-sanita | 5 |
| `monitoraggio-log` | Monitoraggio della sicurezza e log | avanzato | 395 | - | ntp-syslog-snmp, privacy-normativa-sanita | - |
| `backup-continuita` | Backup e ripristino | intermedio | 418 | - | ntp-syslog-snmp, continuita-servizi-critici | 1 |

#### 9. Reti complesse e sanità (`complesse`)

| Guida | Titolo | Livello | Parole | Schemi | Collegamenti | Valori |
|---|---|---|---|---|---|---|
| `rete-clinica-architettura` | Com'è fatta la rete di una clinica | intermedio | 562 | clinic, V | dispositivi-medicali-in-rete, privacy-normativa-sanita, vpn-accesso-remoto, wifi-sanitario, dicom-hl7-pacs, architettura-lan, segmentazione, connettivita-internet, ntp-syslog-snmp, inventario-documentazione, continuita-servizi-critici | 3 |
| `dispositivi-medicali-in-rete` | Dispositivi medicali in rete | avanzato | 582 | - | vpn-accesso-remoto, segmentazione, wifi-sanitario | - |
| `dicom-hl7-pacs` | DICOM, HL7, FHIR e PACS: i protocolli della sanità | avanzato | 649 | - | architettura-lan, ethernet-cavi | - |
| `wifi-sanitario` | Wi-Fi in ambiente sanitario | avanzato | 654 | - | voip-telefonia, wifi-bande-canali, wifi-multi-ap, wifi-roaming, wifi-interferenze | 9 |
| `privacy-normativa-sanita` | Privacy, NIS2 e norme per le reti sanitarie | avanzato | 581 | - | inventario-documentazione, segmentazione, monitoraggio-log, backup-continuita, continuita-servizi-critici | 1 |
| `continuita-servizi-critici` | Continuità dei servizi critici | avanzato | 561 | - | stp-loop-lacp, connettivita-internet, servizi-directory, privacy-normativa-sanita | 1 |
| `inventario-documentazione` | Inventario e documentazione della rete | intermedio | 569 | - | indirizzi-ip-subnet, dispositivi-medicali-in-rete, mac-arp-switch, mappa-della-rete, scoprire-vlan | 3 |
| `scoprire-vlan` | Scoprire le VLAN e le altre reti | avanzato | 1.819 | lldp, snmp, V | switch-vlan, stp-loop-lacp, ethernet-cavi, dhcp, mappa-della-rete, ntp-syslog-snmp, segmentazione, dispositivi-medicali-in-rete | 7 |
| `analisi-reti-grandi` | Analizzare una rete grande o complessa | avanzato | 536 | - | metodo-diagnosi | 4 |

#### 10. Diagnosi (`diagnosi`)

| Guida | Titolo | Livello | Parole | Schemi | Collegamenti | Valori |
|---|---|---|---|---|---|---|
| `metodo-diagnosi` | Il metodo: diagnosticare un problema di rete | base | 501 | - | ethernet-cavi, wifi-segnale-snr, dhcp, dns | 4 |
| `strumenti-windows` | Gli strumenti di Windows per la rete | intermedio | 460 | V | dhcp, connettivita-internet | - |
| `problemi-tipici` | Problemi tipici e come risolverli | base | 427 | - | wifi-roaming, qos, latenza-perdite-jitter-banda, dhcp, servizi-directory, stampa-di-rete, dicom-hl7-pacs, stp-loop-lacp, voip-telefonia, metodo-diagnosi | 6 |
| `velocita-internet` | Test di velocità di Internet: che cosa misura e che cosa no | intermedio | 1.087 | - | qos | 3 |

Guide che non rimandano a nessun'altra: `test-velocita`, `memoria-processore`, `antivirus-defender`, `protezione-dati-accessi`, `stampanti`, `batteria-alimentazione`, `trasferimento-copia`, `dns`, `ipv6`, `wifi-segnale-snr`, `wifi-bande-canali`, `wifi-roaming`, `wifi-interferenze`, `ethernet-cavi`, `poe`, `stampa-di-rete`, `credenziali-aggiornamenti`.

### 3.4 Gli schemi di oggi e dove sono

| Schema | Nelle guide | Nelle videoguide |
|---|---|---|
| `netmap` | mappa-della-rete | prima-analisi, indirizzi-dhcp, percorso-internet |
| `usbspeed` | dispositivi-driver | usb-lento |
| `bootphases` | avvio-affidabilita | - |
| `ramtest` | manutenzione-windows | ram-memtest |
| `memtestusb` | manutenzione-windows | ram-memtest |
| `printpath` | stampanti | prima-analisi |
| `osi` | come-funziona-una-rete | prima-analisi |
| `subnet` | indirizzi-ip-subnet | indirizzi-dhcp |
| `dhcp` | dhcp | indirizzi-dhcp |
| `traceroute` | tcp-udp-porte | percorso-internet |
| `channels24` | wifi-bande-canali | prima-analisi, wifi-segnale-canali |
| `roaming` | wifi-roaming | wifi-segnale-canali |
| `vlan` | switch-vlan | scoprire-vlan, segmentazione-sanita |
| `intervlan` | switch-vlan | scoprire-vlan, segmentazione-sanita |
| `clinic` | segmentazione, rete-clinica-architettura | scoprire-vlan, segmentazione-sanita |
| `lldp` | scoprire-vlan | scoprire-vlan |
| `snmp` | scoprire-vlan | scoprire-vlan |

### 3.5 Quanto sono facili da leggere [prova]

Indice Gulpease calcolato su paragrafi, elenchi e note (senza tabelle e comandi). Riferimento: i testi con indice «inferiore a 60 sono difficili da leggere per chi ha la licenza
media» ([Wikipedia, Indice Gulpease](https://it.wikipedia.org/wiki/Indice_Gulpease), fonte secondaria).

| Livello | Guide | Indice medio | Parole per frase | Minimo e massimo |
|---|---|---|---|---|
| base | 30 | 55,8 | 19,6 | 49-63 |
| intermedio | 36 | 52,9 | 21,0 | 48-62 |
| avanzato | 20 | 51,3 | 21,0 | 44-57 |

Le base più difficili: `antivirus-defender` (49), `sicurezza-principi`, `domande-frequenti` e `batteria-alimentazione` (50), `aggiornamenti-sicurezza-pc` (51). L'indice conta lettere e
frasi, non sa se una parola è conosciuta: è un campanello, non un voto.

### 3.6 Che cosa trova chi cerca [prova]

45 parole di uso comune (scelte da me) cercate con la ricerca vera del programma, sui testi di oggi.

- **Nessun risultato (14):** password dimenticata, spam, schermo nero, android, iphone, hacker, truffa, intelligenza artificiale, chatgpt, tester, cookie, hdmi, gps, programmare.
- **Un risultato che non serve:** «sim» porta alla voce SAE, «posta» al ritorno dei file sul PC nuovo, «telefono» alla telefonia VoIP, «linux» alla scheda tecnica, «raid» alla
  salute dei dischi, «byte» alla voce TBW.
- **Funziona bene:** pc lento, virus, spazio pieno, installare windows, scheda video, copiare le foto.

La ricerca confronta pezzi di parola: «truffe» non trova «truffa». Per questo ogni articolo nuovo deve avere nei `tags` le parole della gente, al singolare e al plurale.

## 4. Che cosa manca rispetto a «tutto ciò che c'è da sapere»

### 4.1 Gli elenchi ufficiali usati come lista di controllo [fonte]

| Elenco | Versione letta | Aree e peso | Dove |
|---|---|---|---|
| CompTIA Tech+ FC0-U71 | V6, «Exam Objectives Document Version 4.0», PDF del 23/9/2025 | concetti 13 %, infrastruttura 24 %, applicazioni 18 %, programmazione 13 %, dati 13 %, sicurezza 19 % | [pagina](https://www.comptia.org/en-eu/certifications/tech/), [PDF](https://lecbyo.files.cmp.optimizely.com/download/1e77e02ebef111efbcf946d2fe8fe33a) |
| CompTIA A+ Core 1 220-1201 | V15, versione 4.0, 20/8/2025 | mobili 13 %, reti 23 %, hardware 25 %, virtualizzazione e cloud 11 %, diagnosi 28 % | [pagina](https://www.comptia.org/en-eu/certifications/a/), [PDF](https://lecbyo.files.cmp.optimizely.com/download/34be017cb73211ef8985a6f347fbf652) |
| CompTIA A+ Core 2 220-1202 | V15, versione 4.0, 20/8/2025 | sistemi operativi 28 %, sicurezza 28 %, diagnosi del software 23 %, procedure 21 % | [PDF](https://lecbyo.files.cmp.optimizely.com/download/cefedfb2b8a511ef809306d06d323538) |
| CompTIA Network+ N10-009 | in vigore dal 20/6/2024 | concetti 23 %, realizzazione 20 %, gestione 19 %, sicurezza 14 %, diagnosi 24 % | [pagina](https://www.comptia.org/en-eu/certifications/network/); obiettivi completi letti da una [copia di un centro corsi](https://onlc.com/comptia/n10-009-exam-objectives.pdf) |
| CompTIA Security+ SY0-801 | V8, versione 2.0, 18/9/2026; «Launch date: November 17, 2026» | concetti 16 %, minacce 24 %, architettura 19 %, attività 27 %, gestione 14 % | [pagina](https://www.comptia.org/en/certifications/security/v8/), [PDF](https://lecbyo.files.cmp.optimizely.com/download/77f3bd3223ac11f180820e495f189928) |
| ICDL Computer & Online Essentials | Syllabus 1.0, PDF dell'11/3/2025 | sei categorie, senza pesi: «covers the main concepts and skills needed for using computers and devices, file and application management, networks, online information, online communication, and safety» | [pagina](https://icdl.org/workforce/computer-online-essentials-icdl-core/), [PDF](https://icdl.org/wp-content/uploads/ICDL-Computer-Online-Essentials-Syllabus-1.0-1.pdf) |

Un argomento che gli elenchi chiedono e che nelle guide non c'è per niente è l'intelligenza artificiale (A+ Core 2, 4.10: «Explain basic concepts related to artificial intelligence (AI).»; Tech+ 3.5:
«Identify common uses of artificial intelligence (AI).»; in Security+ 2.6, i rischi legati al suo uso).

### 4.2 Quanti obiettivi sono toccati

«Toccato» vuol dire che almeno una guida ne parla in un paragrafo o in una sezione, non che lo copra per intero. L'attribuzione è mia; l'elenco obiettivo per obiettivo è
nell'appendice.

| Elenco | Obiettivi | Toccati oggi | Con la proposta | Quelli che oggi mancano |
|---|---|---|---|---|
| Tech+ FC0-U71 | 31 | 17 | 31 | 1.2 sistemi di numerazione; 1.3 unità di misura; 2.1 tipi di dispositivi; 2.6 virtualizzazione e cloud; 3.3 programmi: scopo e uso; 3.4 browser; 3.5 usi dell’IA; 4.1 categorie di linguaggi; 4.2 tipi di dato; 4.3 concetti di programmazione; 4.4 organizzare un programma; 5.1 valore dei dati; 5.2 che cos’è un database; 5.3 strutture di database |
| A+ 220-1201 | 27 | 18 | 27 | 1.2 accessori e collegamenti dei mobili; 1.3 rete e app dei mobili; 3.1 schermi; 3.6 alimentatore; 3.8 manutenzione delle stampanti; 4.1 virtualizzazione; 4.2 cloud; 5.3 guasti di schermi e proiettori; 5.4 guasti dei dispositivi mobili |
| A+ 220-1202 | 36 | 24 | 36 | 1.8 macOS; 1.9 Linux; 1.10 installare programmi; 2.8 sicurezza dei dispositivi mobili; 2.9 distruzione dei dati; 2.11 sicurezza del browser; 3.2 problemi di sistemi e app mobili; 3.3 problemi di sicurezza dei mobili; 4.4 sicurezza sul lavoro; 4.7 comunicazione e professionalità; 4.8 basi degli script; 4.10 concetti di IA |
| Network+ N10-009 | 25 | 24 | 25 | 1.3 cloud e collegamenti |
| Security+ SY0-801 | 27 | 18 | 23 | 1.2 gestione delle modifiche; 2.2 chi attacca e perché; 2.6 minacce legate all’IA; 4.6 automazione; 5.1 documenti di governo; 5.2 gestione formale del rischio; 5.3 fornitori; 5.5 verifiche e ispezioni; 5.6 formazione delle persone |
| ICDL Computer & Online Essentials | 20 | 7 | 20 | 2.1 gestione dei file; 2.2 organizzare file e cartelle; 4.1 trovare informazioni; 4.2 gestire informazioni; 4.3 impostazioni del browser; 5.1 strumenti di comunicazione; 5.2 inviare posta; 5.3 ricevere posta; 5.4 impostazioni della posta; 5.5 organizzare la posta; 5.6 calendari; 6.2 benessere e accessibilità; 6.3 ambiente |
| **Totale** | 166 | 108 | 162 |  |

### 4.3 Area per area

Controllo più fine: 233 argomenti presi dagli stessi elenchi, cercati nei testi con una ricerca di parole. «Assente» = nessuna traccia; «accennato» = nominato senza una spiegazione propria;
«trattato» = sta in un titolo, in una sezione o nelle parole chiave. È una misura grezza (qualche falso positivo): vale come ordine di grandezza. Totale: **75 assenti, 61 accennati, 97
trattati**.

| Area | Argomenti | Assenti | Accennati |
|---|---|---|---|
| Tech+ 1: Concetti e parole | 5 | ingresso, elaborazione, uscita (1.1); sistema binario (1.2) | esadecimale (1.2); bit e byte (1.3) |
| Tech+ 2 / A+ Core 1: Dispositivi e hardware | 28 | pannelli IPS/OLED, risoluzione, frequenza; HDMI; DisplayPort; Thunderbolt; ECC; SAN; dischi ottici e schede di memoria; NFC; segnali acustici all'accensione (POST); condensatori, odore di bruciato | zoccolo del processore; alimentatore del PC; USB-C; RAID; portatile: smontaggio, schermo, tastiera |
| A+ Core 1: Stampanti | 6 | PCL e PostScript | getto d'inchiostro, testine; termica, etichette; difetti di stampa: righe, macchie, carta inceppata |
| A+ Core 1: Telefoni e tablet | 7 | Android; iPhone / iOS; SIM / eSIM; GPS; MDM | hotspot / tethering |
| Virtualizzazione e cloud | 6 | hypervisor; IaaS / PaaS / SaaS | macchina virtuale; container; VDI / desktop virtuali |
| Tech+ 3 / A+ Core 2: Sistemi operativi | 21 | modalità provvisoria; permessi NTFS e di condivisione; macOS; ChromeOS | NTFS; partizioni, GPT/MBR; installare Windows da zero; ripristino, ambiente di ripristino; registro di sistema (regedit); account locale e Microsoft; Linux; installare e togliere programmi; 32 e 64 bit |
| Tech+ 3.3-3.5 / ICDL: Programmi, browser, posta | 13 | cookie; posta: IMAP / POP3; intelligenza artificiale; file, cartelle ed estensioni | estensioni del browser; posta: SMTP; SPF / DKIM / DMARC; licenze del software, open source; accessibilità: lente, lettore dello schermo |
| Tech+ 4-5: Programmazione, dati, database | 6 | linguaggi: interpretato, compilato; variabili, cicli, funzioni; SQL, tabelle, chiavi | database; API |
| Network+ 1: Concetti | 28 | bilanciatore di carico; CDN; coassiale, BNC, F; connettori LC / SC / MPO; classi di indirizzi; SDN / SD-WAN; VXLAN; infrastruttura come codice | IDS / IPS; FTP / SFTP / TFTP; SSH; Telnet; unicast / multicast / anycast; fibra monomodale e multimodale; SFP / DAC; topologie: stella, maglia, spine-leaf; IPv6: doppia pila, NAT64 |
| Network+ 2: Realizzazione | 17 | jumbo frame | instradamento statico e dinamico; OSPF / EIGRP / BGP; antenne, guadagno; punto-punto; portale di accesso (captive portal); armadio, unità rack; pannello di permutazione; temperatura e umidità dei locali |
| Network+ 3: Gestione | 22 | mirroring di porta; MTTR / MTBF; PTP / NTS | fine vita (EOL/EOS); prova di ripristino; record DNS (MX, TXT, CNAME); porta console |
| Network+ 4 / Security+ / A+ Core 2: Sicurezza | 37 | cifratura simmetrica e asimmetrica; funzioni hash, sale; TACACS+; SAML / SSO; honeypot; DoS / DDoS; MAC flooding; smishing / vishing / QR; truffa del finto tecnico, BEC; port security; distruzione dei dati; backup completo, incrementale, differenziale; rischi dell'IA (allucinazioni, dati); social network, privacy in rete | sicurezza fisica; DNS falsificato; uomo nel mezzo; test di penetrazione; risposta agli incidenti |
| Network+ 5: Diagnosi | 20 | diafonia; T568A / T568B; coppia separata, corto, interruzione; tester dei cavi; TDR; tono e sonda; localizzatore di guasti in fibra; schermato e non schermato (UTP/FTP/STP); Nmap | certificatore di cablaggio; contatori: CRC, runt, giant; esaurimento degli indirizzi DHCP; comandi di apparato (show ...) |
| A+ Core 2: Procedure e mestiere | 9 | ticket; procedure operative (SOP); cariche elettrostatiche (ESD); smaltimento di batterie e toner; comunicare con il cliente; riservatezza dei dati del cliente | sovratensioni, gruppi di continuità |
| Collegamenti a Internet e reti senza fili diverse dal Wi-Fi | 8 | ONT; Zigbee / Thread / Matter; powerline | - |

### 4.4 Lasciato fuori di proposito

- **Norme, conformità, contratti, verifiche formali** (Security+ 5.1, 5.2, 5.3, 5.5): scelta del committente. Le guide su GDPR e NIS2 che ci sono restano; negli articoli nuovi si dice che
  cosa fare, non quale articolo di legge lo chiede. Vale anche per posta certificata, licenze, smaltimento e sicurezza sul lavoro, dove è facile scivolare nelle norme.
- **Nomi di prodotti da ricordare a memoria, prezzi, classifiche:** invecchiano in fretta.
- **Attacchi passo per passo:** si spiegano segnali e difese, non come si fanno.

## 5. Indice proposto [proposta]

### 5.1 Come è costruito

- **Ordine:** dal PC e dalle cose di tutti i giorni verso reti, sicurezza, programmazione e mestiere. L'ordine dell'elenco è anche quello di «precedente» e «successivo».
- **Livelli:** «base» per chi parte da zero; «tecnico» nel programma si scrive `intermedio`, oppure `avanzato` se serve solo a chi gestisce switch, server o firewall. Non serve cambiare i tipi.
- **Un articolo per tutti e due i lettori:** gli articoli base finiscono con un titolo «Per il tecnico», breve; quelli tecnici cominciano con due righe che capisce anche un cliente.
- **Lunghezza:** in media 742 parole, come oggi. Le parole sono una previsione.
- **Obiettivi:** T = Tech+, A1 e A2 = A+ Core 1 e 2, N = Network+, S = Security+, I = ICDL. Sono la lista di controllo di chi scrive.
- **Nessuna guida esistente sparisce o cambia nome:** ci puntano prove, collegamenti e altre pagine.

### 5.2 Riassunto per capitolo

| N. | Capitolo | Articoli | Nuovi | Da ampliare | Restano | Parole in più | Base | Tecnici |
|---|---|---|---|---|---|---|---|---|
| 1 | Usare STARNET Polaris | 9 | 2 | 1 | 6 | 1.180 | 7 | 2 |
| 2 | Le basi dell’informatica (nuovo) | 11 | 11 | - | - | 6.650 | 10 | 1 |
| 3 | Dentro il computer (nuovo) | 14 | 14 | - | - | 10.200 | 4 | 10 |
| 4 | Il computer | 23 | - | 3 | 20 | 500 | 9 | 14 |
| 5 | Windows e gli altri sistemi (nuovo) | 13 | 13 | - | - | 10.700 | 5 | 8 |
| 6 | Telefoni e tablet (nuovo) | 8 | 8 | - | - | 5.400 | 7 | 1 |
| 7 | Trasferimento dati | 3 | - | - | 3 | 0 | 3 | 0 |
| 8 | Fondamenti (le reti dall’inizio) | 16 | 7 | 6 | 3 | 6.890 | 6 | 10 |
| 9 | Rete cablata | 13 | 8 | 2 | 3 | 6.950 | 3 | 10 |
| 10 | Wi-Fi e altre reti senza fili | 16 | 5 | 1 | 10 | 3.950 | 8 | 8 |
| 11 | Internet, web, posta e cloud (nuovo) | 13 | 13 | - | - | 9.450 | 9 | 4 |
| 12 | Servizi di rete | 10 | 2 | 5 | 3 | 2.700 | 1 | 9 |
| 13 | Server, archiviazione e macchine virtuali (nuovo) | 7 | 7 | - | - | 5.300 | 2 | 5 |
| 14 | Sicurezza | 20 | 13 | 3 | 4 | 11.050 | 8 | 12 |
| 15 | Reti complesse e sanità | 9 | - | - | 9 | 0 | 0 | 9 |
| 16 | Programmi, dati e intelligenza artificiale (nuovo) | 7 | 7 | - | - | 5.550 | 5 | 2 |
| 17 | Diagnosi | 10 | 6 | 2 | 2 | 4.800 | 5 | 5 |
| 18 | Il mestiere del tecnico (nuovo) | 8 | 8 | - | - | 5.600 | 0 | 8 |
|  | **Totale** | 210 | 124 | 23 | 63 | 96.870 | 92 | 118 |

### 5.3 I capitoli, articolo per articolo

Stato: **NUOVO**, *da ampliare* (nel contenuto: che cosa aggiungere), oppure c’è già (il contenuto è il riassunto di oggi). Parole: per gli articoli da ampliare, «oggi + in più». Negli schemi, quelli nuovi sono in grassetto.

#### 1. Usare STARNET Polaris (`uso`)

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| **NUOVO** | Da dove comincio: i percorsi di lettura `percorsi-di-lettura` | Quattro strade già ordinate: parto da zero, la mia rete di casa, tecnico alle prime armi, rete di uno studio o di una clinica. | base | 450 | - | - |
| c’è | Primi passi con STARNET Polaris `primi-passi` | Avviare il programma, eseguire la prima analisi e leggere la Panoramica: la stella con le sue quattro risposte, il problema più urgente, forme e colori, le schede che spiegano ogni valore. | base | 796 | - | - |
| c’è | Le sezioni del programma `sezioni-del-programma` | Le dodici pagine e quando usarle, come è fatta una pagina, i comandi e il menu, la striscia del tempo, le scorciatoie da tastiera e le schede dei giudizi. | base | 1.067 | - | - |
| c’è | La mappa della rete `mappa-della-rete` | Che cosa disegna la mappa della sezione Rete locale (zone, tipi di dispositivo, confidenza del riconoscimento, percorsi del traffico di questo PC), il traffico passo passo, come Polaris riconosce i dispositivi, i comandi per esplorarla e i suoi limiti. | base | 1.772 | netmap | N 3.1, N 3.2 |
| c’è | Piano d'azione, rapporti ed esportazioni `piano-esportazioni` | Come Polaris ordina le azioni, come seguire i passi guidati per la versione di Windows del PC (pagine da aprire, comandi da copiare, programmi utili), come usare la lista di controllo, il documento da stampare o salvare in PDF, che cosa contengono JSON, rapporto di testo e CSV, e come confrontare due analisi. | base | 851 | - | - |
| c’è | Strumenti avanzati: test, antivirus, cassetta degli attrezzi, monitor e infrastruttura `strumenti-avanzati` | Gli strumenti che partono solo su richiesta: test di velocità, scansioni di Microsoft Defender, cassetta degli attrezzi con programmi inclusi, versioni portable scaricate dal sito ufficiale e kit per i PC senza Internet, monitor continuo, inventario della sottorete, verifiche di segmentazione, certificati dei servizi interni e autovalutazione. | tecnico | 1.799 | - | A2 1.4 |
| c’è | La riga di comando (polaris-cli) `riga-di-comando` | I comandi di polaris-cli.exe per rapporti e documento stampabile, interfaccia nel browser, test di velocità, Microsoft Defender, certificati dei servizi interni, processi, avvio automatico, requisiti di Windows 11 e kit per i PC senza Internet, con esempi per raccogliere rapporti da più PC. | tecnico | 957 | - | - |
| *da ampliare* | Domande frequenti `domande-frequenti` | Tra i programmi inclusi manca UsbTreeView; aggiungere il rimando all’app per telefono quando c’è. | base | 818 + 30 | - | - |
| **NUOVO** | L’app sul telefono `app-telefono` | Che cosa fa l’app Android, che cosa Android non lascia fare, i permessi e come si passa un risultato al PC. (Quando c’è l’app.) | base | 700 | - | - |

#### 2. Le basi dell’informatica (`basi`) - capitolo nuovo

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| **NUOVO** | Che cos’è un computer `che-cos-e-un-computer` | Ingresso, elaborazione, memoria e uscita; hardware e programmi; PC, telefono, server e oggetti connessi a confronto. | base | 600 | **computer** | T 1.1, T 2.1, I 1.1 |
| **NUOVO** | Bit, byte, giga e mega `bit-byte-unita` | Le unità di spazio, di velocità e di frequenza; perché un disco da 1 TB ne mostra 931; megabit e megabyte. | base | 650 | - | T 1.3, I 2.3 |
| **NUOVO** | Binario, esadecimale e caratteri `binario-esadecimale` | Contare in base 2 e 16, convertire a mano, dove si incontrano (indirizzi, codici di errore) e come si scrivono le lettere (Unicode). | tecnico | 750 | **binario** | T 1.2 |
| **NUOVO** | Muoversi in Windows: desktop, finestre e scorciatoie `muoversi-in-windows` | Desktop, barra, menu Start, finestre, foto dello schermo, chiudere un programma bloccato, le scorciatoie che fanno risparmiare tempo. | base | 650 | - | I 1.1, I 2.1, I 2.4 |
| **NUOVO** | File, cartelle ed estensioni `file-cartelle-estensioni` | Percorsi, nomi validi, estensioni e programma che apre il file, file nascosti, collegamenti, cestino. | base | 700 | - | T 3.1, I 2.1, I 2.2 |
| **NUOVO** | Salvare, ritrovare e tenere in ordine `cercare-e-ordinare` | Dove salvare, come chiamare i file, cercare per nome, data e contenuto, comprimere, evitare i doppioni. | base | 500 | - | I 2.1, I 2.2, I 2.3 |
| **NUOVO** | Programmi, app e licenze `programmi-e-licenze` | Tipi di programmi, scaricare solo dal produttore, installare, aggiornare e togliere; gratuito, a pagamento, in abbonamento, a codice aperto. | base | 700 | - | T 3.3, T 6.2, I 1.2, I 2.4, A2 4.6 |
| **NUOVO** | Immagini, audio e video digitali `immagini-audio-video` | Pixel e risoluzione, campioni, compressione con e senza perdita, formati e codec, perché un video pesa tanto. | base | 650 | - | I 2.1 |
| **NUOVO** | Parole che si confondono `parole-che-confondono` | Internet e Wi-Fi, memoria e spazio, scaricare e caricare, sospendere e spegnere, nuvola e copia di sicurezza. | base | 500 | - | T 2.8, I 3.1 |
| **NUOVO** | Vista, postura e accessibilità `benessere-accessibilita` | Pause, luce, posizione dello schermo; lente, contrasto, lettore dello schermo, dettatura e tastiera su schermo in Windows e sul telefono. | base | 500 | - | I 6.2 |
| **NUOVO** | Consumi, durata e smaltimento `energia-e-smaltimento` | Quanto consuma un PC, sospensione e spegnimento, allungare la vita, dove portare batterie, toner e apparecchi vecchi. | base | 450 | - | I 6.3, A2 4.5 |

#### 3. Dentro il computer (`componenti`) - capitolo nuovo

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| **NUOVO** | La scheda madre `scheda-madre` | Formati, zoccolo del processore, chipset, corsie PCIe, M.2, SATA, connettori interni e batteria dell’orologio. | tecnico | 800 | **schedamadre** | T 2.2, A1 3.5 |
| **NUOVO** | Il processore `processore` | Core e thread, frequenza e turbo, cache, x86-64 e ARM, core veloci e core parsimoniosi, consumo e compatibilità. | tecnico | 700 | - | T 2.2, A1 3.5 |
| **NUOVO** | La RAM: moduli, generazioni e canali `ram-moduli` | DIMM e SO-DIMM, DDR4 e DDR5, coppie e doppio canale, ECC, profili di velocità, come aggiungere memoria senza errori. | tecnico | 700 | - | T 2.3, A1 3.3 |
| **NUOVO** | L’alimentatore del PC `alimentatore` | Potenza, efficienza, connettori, alimentatori modulari e doppi, che cosa succede quando è debole o guasto, che cosa non aprire mai. | tecnico | 700 | - | A1 3.6 |
| **NUOVO** | Raffreddamento e pulizia `raffreddamento` | Dissipatori, ventole, liquido, pasta termica, flusso dell’aria nel case, polvere e rumore. | tecnico | 600 | **flussoaria** | A1 3.5, A2 4.5 |
| **NUOVO** | Scheda video e monitor `scheda-video-monitor` | Integrata e dedicata, memoria video, risoluzione, frequenza, pannelli IPS, VA, TN e OLED, scala e colori, proiettori. | base | 800 | - | A1 3.1, A1 3.5, T 2.5 |
| **NUOVO** | Porte e cavi: USB, HDMI, DisplayPort, Thunderbolt `porte-e-cavi` | Forme e velocità, perché due prese USB-C uguali fanno cose diverse, ricarica, adattatori e vecchie porte. | base | 900 | **connettori** | T 2.5, A1 1.2, A1 3.2, I 1.1 |
| **NUOVO** | Collegare periferiche `periferiche` | Tastiera, mouse, webcam, scanner, dischi esterni: riconoscimento automatico, driver, rimozione sicura, periferiche in rete. | base | 550 | - | T 2.4, I 1.1 |
| **NUOVO** | Dentro un portatile `portatili` | Che cosa si può cambiare e che cosa è saldato, batteria, schermo, tastiera, antenne del Wi-Fi, basi di collegamento. | tecnico | 700 | - | A1 1.1, A1 1.2 |
| **NUOVO** | BIOS e UEFI: le impostazioni che servono `bios-uefi` | Ordine di avvio, Secure Boot, TPM, virtualizzazione, password, ventole, aggiornare il firmware senza danni. | tecnico | 800 | - | A1 3.5, A2 2.7 |
| **NUOVO** | Montare o aggiornare un PC `montare-un-pc` | Compatibilità dei pezzi, ordine di montaggio, primo avvio, prove finali. | tecnico | 900 | - | A1 3.5, A1 3.6 |
| **NUOVO** | Come stampano laser, inchiostro e termiche `stampanti-tecnologie` | Il percorso del foglio, linguaggi di stampa, fronte-retro, manutenzione e materiali di consumo. | tecnico | 800 | **laser** | A1 3.7, A1 3.8 |
| **NUOVO** | Leggere i difetti di stampa `stampanti-difetti` | Righe, macchie, stampa sbiadita, doppie immagini, caratteri strani, carta inceppata: che cosa controllare per primo. | tecnico | 600 | - | A1 5.6, A1 3.8 |
| **NUOVO** | Scegliere un PC senza sbagliare `scegliere-un-pc` | Che cosa conta per ufficio, casa, studio, grafica e gioco; nuovo, ricondizionato e usato; le trappole delle schede tecniche. | base | 650 | - | T 2.1, T 2.2 |

#### 4. Il computer (`pc`)

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| *da ampliare* | Come funziona un computer `pc-come-funziona` | Rimandi ai capitoli nuovi e una tabella «se senti dire… vuol dire…». | base | 652 + 100 | - | T 1.1, T 2.2, T 3.1, T 3.2, A1 3.5, I 1.1, I 1.2 |
| *da ampliare* | Dischi: HDD, SSD SATA e NVMe `dischi-hdd-ssd` | Chiavi M.2, dischi esterni, chiavette, schede di memoria e dischi ottici, SAS. | base | 677 + 250 | - | T 2.3, A1 3.4, I 2.3 |
| c’è | Salute dei dischi: SMART, usura ed errori `salute-dischi-smart` | Come un disco annuncia un guasto: stato Buono, Attenzione o Critico, attributi SMART e registro NVMe, usura degli SSD, temperatura, errori nel registro e che cosa fare quando qualcosa non va. | tecnico | 1.134 | - | A1 3.4, A1 5.2 |
| c’è | Cosa occupa spazio: analisi del disco e pulizia sicura `spazio-disco` | Come Polaris trova che cosa riempie un'unità, come WizTree ma senza aprire i file: spazio occupato e dimensione, collegamenti fisici, file solo online di OneDrive, cartelle non leggibili, la mappa a riquadri, le cartelle note di Windows con che cosa fare e come liberare spazio senza rischi. | tecnico | 2.561 | - | I 2.3, A2 3.1 |
| c’è | Test del processore e del disco: cosa misurano e come leggerli `test-velocita` | Il test del processore e quello del disco: che cosa fanno, perché i valori differiscono da quelli dichiarati, come ottenere misure confrontabili e quanto sono sicuri. | tecnico | 885 | - | - |
| c’è | Memoria e processore `memoria-processore` | Quanta RAM serve, come leggere la memoria in uso e il carico del processore, quali processi pesano di più e come usare Gestione attività. | base | 446 | - | T 2.2, A2 1.4, I 2.4 |
| c’è | Scheda tecnica: processore, memoria e firmware `scheda-tecnica` | Come leggere la scheda tecnica che Polaris compila come CPU-Z: famiglia e nome in codice del processore, chipset, core P ed E, cache e istruzioni, velocità dei core in tempo reale, moduli di memoria e dual channel, UEFI, Secure Boot, TPM e requisiti di Windows 11. | tecnico | 1.347 | - | T 2.2, A1 3.3, A1 3.5 |
| c’è | Sensori in tempo reale: temperature, frequenze e consumi `sensori` | Come leggere il monitor dei sensori che Polaris mostra come HWiNFO ma senza driver: utilizzo e frequenze del processore, limite di prestazioni, consumi, zone termiche, scheda video, memoria, dischi, rete e batteria; minimo, massimo e media, avvisi, registro CSV e che cosa resta a HWiNFO. | tecnico | 1.611 | - | A1 3.5, A1 5.1 |
| c’è | Avvio, riavvii e programmi in background `avvio-processi` | Che cosa parte con Windows e come snellirlo, perché l'avvio rapido non azzera il sistema, quando serve riavviare e cosa significa "riavvio in sospeso". | base | 458 | - | A2 1.4 |
| c’è | Processi, firme digitali e programmi in ascolto `processi-firme` | Che cosa sono i processi, come si legge la firma digitale di un programma (nel file o nel catalogo di Windows), perché conta la cartella da cui parte, che cosa vuol dire «in ascolto su tutte le reti» e come si legge la tabella dei processi di Polaris, come in Process Explorer. | tecnico | 1.029 | - | A2 3.4 |
| c’è | Avvio automatico: tutto ciò che parte da solo `avvio-automatico` | Le categorie di ciò che parte con Windows come le mostra Autoruns, perché le voci di Microsoft sono nascoste, attività pianificate, servizi e driver, sottoscrizioni WMI, estensioni dei browser e dirottamenti noti: come li legge Polaris, che cosa segnala e che cosa fare (e non fare). | tecnico | 1.525 | - | A2 1.4, A2 3.4 |
| c’è | Requisiti di Windows 11 e Controllo integrità PC `requisiti-windows-11` | Ogni requisito di Windows 11 e come lo verifica Polaris (processore, memoria, disco, UEFI, Secure Boot, TPM, scheda video, schermo, istruzioni della 24H2), perché l'elenco ufficiale dei processori non è incorporato, che cosa vogliono dire i quattro esiti e che cosa succede ai PC con Windows 11 installato senza i requisiti. | tecnico | 959 | - | A2 1.2, A2 1.3 |
| *da ampliare* | Aggiornamenti, supporto di Windows e antivirus `aggiornamenti-sicurezza-pc` | DA AGGIORNARE SUBITO: ESU per i privati fino al 12/10/2027, righe 26H1 e 26H2, versioni scadute dette al passato. | base | 404 + 150 | - | A2 1.1, A2 1.3, T 6.2 |
| c’è | Antivirus: Microsoft Defender e scansioni `antivirus-defender` | Come funziona l'antivirus integrato in Windows, che cosa significano protezione in tempo reale, da manomissioni e firme, quando fare una scansione rapida, completa o offline, come leggere la cronologia delle minacce e quando chiedere una seconda opinione. | base | 578 | - | A2 2.2, A2 2.4, A2 2.6, A2 3.4, T 6.2, I 6.1 |
| c’è | Il registro eventi: spegnimenti, schermate blu ed errori hardware `registro-eventi` | Come leggere gli eventi che Polaris conta: spegnimenti imprevisti, schermate blu con i codici di arresto, errori hardware WHEA, e gli strumenti di Windows per approfondire. | tecnico | 635 | - | A2 1.4, A2 3.1, A1 5.1 |
| c’è | Schermate blu: leggere i minidump `minidump-schermate-blu` | Che cos'è un minidump, dove lo salva Windows, perché servono i privilegi di amministratore, che cosa vuol dire il driver indicato e perché è solo un indizio, che cosa fare e i limiti dell'analisi di Polaris. | tecnico | 1.438 | - | A2 3.1, A1 5.1 |
| c’è | Dispositivi e driver: Gestione dispositivi senza segreti `dispositivi-driver` | Che cosa vogliono dire i codici di Gestione dispositivi, come distinguere i driver di Windows da quelli dei produttori, perché i driver di Windows sono datati 2006, a che cosa serve la firma dei driver e come aggiornarli senza fare danni. | tecnico | 1.877 | usbspeed | T 2.4, T 2.5, A2 1.4, A2 3.1 |
| c’è | Avvio lento, programmi che si chiudono e indice di stabilità `avvio-affidabilita` | Come Windows misura l'avvio e lo spegnimento, che cosa dice la divisione tra prima e dopo il desktop, come leggere gli arresti dei programmi con modulo e codice di eccezione e che cos'è l'indice di stabilità di Monitoraggio affidabilità. | tecnico | 803 | bootphases | A2 3.1 |
| c’è | Aggiornamenti che falliscono, test della memoria e file system `manutenzione-windows` | Come leggere i codici degli aggiornamenti non riusciti, che cosa fare quando il servizio Windows Update è disattivato, dove Windows annota l'esito di Diagnostica memoria e che cosa vuol dire un volume da controllare. | tecnico | 1.136 | ramtest, memtestusb | A2 1.5, A2 3.1, A1 5.1 |
| c’è | Cifratura, backup e accessi: proteggere dati e PC `protezione-dati-accessi` | Che cosa protegge BitLocker e perché la chiave di ripristino conta, punti di ripristino e backup non sono la stessa cosa, account ospite e Administrator integrato, accesso automatico, Desktop remoto, Controllo dell'account utente e blocco dello schermo. | base | 598 | - | T 5.4, T 6.4, A2 2.2, A2 2.7, S 3.3 |
| c’è | Stampanti che non stampano `stampanti` | Che cosa vogliono dire gli stati delle stampanti, perché una coda bloccata ferma tutto, il servizio di stampa (spooler) e i limiti di ciò che Windows sa di una stampante di rete. | base | 256 | printpath | T 2.4, A1 3.7, A1 5.6 |
| c’è | Batteria, alimentazione e temperature `batteria-alimentazione` | Come si consuma una batteria e come leggerne la salute, piani e modalità di alimentazione, calore e raffreddamento. | base | 363 | - | A1 1.1, A1 5.1, A2 1.6 |
| c’è | PC lento: il metodo `pc-lento-metodo` | Un percorso in ordine per trovare la causa di un PC lento con Polaris, la tabella sintomi-cause e i falsi rimedi da evitare. | tecnico | 616 | - | T 1.4, A2 3.1 |

#### 5. Windows e gli altri sistemi (`sistemi`) - capitolo nuovo

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| **NUOVO** | Che cosa fa un sistema operativo `sistema-operativo` | Programmi, memoria, file, dispositivi e utenti; il nucleo e i driver; Windows, macOS, Linux, ChromeOS, Android, iOS e sistemi incorporati. | base | 700 | **strati** | T 3.1, T 3.2, A2 1.1, I 1.2 |
| **NUOVO** | Versioni, edizioni e licenze di Windows `windows-edizioni` | Home, Pro, Enterprise, Education, LTSC e N: che cosa cambia davvero; licenza legata al PC, all’account, all’azienda. | base | 650 | - | A2 1.3, A2 1.1 |
| **NUOVO** | Partizioni e file system `file-system-partizioni` | GPT e MBR, NTFS, FAT32, exFAT, ReFS, ext4, APFS: limiti, compatibilità e quale scegliere per una chiavetta. | tecnico | 850 | **partizioni** | T 3.1, A2 1.1, A2 1.2 |
| **NUOVO** | Installare Windows da zero `installare-windows` | Copia dei dati, chiavetta di installazione, partizioni, account, driver e che cosa fare nella prima ora. | tecnico | 950 | - | A2 1.2 |
| **NUOVO** | Quando Windows non parte: ripristinarlo `ripristinare-windows` | Ambiente di ripristino, modalità provvisoria, punti di ripristino, riparazione, reimpostazione: dal meno al più invasivo. | tecnico | 900 | **ripristino** | A2 1.2, A2 3.1 |
| **NUOVO** | Utenti, permessi e condivisioni `utenti-permessi` | Utente e amministratore, account locale e Microsoft, permessi NTFS e di condivisione, eredità, il permesso che vince. | tecnico | 900 | **permessi** | A2 2.2, T 6.1 |
| **NUOVO** | Le impostazioni di Windows che contano `impostazioni-windows` | Schermo, energia, app di avvio, rete pubblica e privata, data e lingua, privacy, notifiche; dove sta ancora il Pannello di controllo. | base | 650 | - | A2 1.6, A2 1.7 |
| **NUOVO** | Gli strumenti di sistema da conoscere `strumenti-di-sistema` | Gestione dispositivi, Gestione disco, Visualizzatore eventi, Informazioni di sistema, Monitoraggio risorse: a che cosa serve ciascuno. | tecnico | 750 | - | A2 1.4 |
| **NUOVO** | Registro, servizi, attività e criteri `registro-servizi-criteri` | Che cosa sono, quando toccarli, come tornare indietro. | tecnico | 850 | - | A2 1.4, A2 2.2 |
| **NUOVO** | Prompt dei comandi e PowerShell: i primi comandi `prompt-powershell` | Muoversi tra le cartelle, copiare con robocopy, controllare i file di sistema e il disco, leggere informazioni; i comandi da non dare. | tecnico | 950 | - | A2 1.5 |
| **NUOVO** | Programmi che non si installano o si chiudono `programmi-problemi` | Requisiti, 32 e 64 bit, compatibilità, permessi, componenti mancanti, dove guardare l’errore. | base | 650 | - | A2 1.10, A2 3.1 |
| **NUOVO** | macOS per chi viene da Windows `macos` | Finder, app e pacchetti, Time Machine, FileVault, Utility Disco, Terminale, chiudere un’app bloccata. | base | 850 | - | A2 1.8 |
| **NUOVO** | Linux: le basi per un tecnico `linux` | Distribuzioni, prova da chiavetta, file system, permessi, pacchetti, comandi essenziali, file di configurazione. | tecnico | 1.050 | - | A2 1.9 |

#### 6. Telefoni e tablet (`telefoni`) - capitolo nuovo

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| **NUOVO** | Dentro un telefono `telefono-come-funziona` | Processore, memoria, sensori, antenne, GPS, SIM ed eSIM; che cosa si può riparare. | base | 650 | - | A1 1.3, T 2.1 |
| **NUOVO** | La rete mobile: celle, 4G e 5G `reti-mobili` | Celle e bande, che cosa dicono le tacche, chiamate su rete dati, hotspot, consumo e soglie. | base | 750 | **retemobile** | A1 1.3, A1 2.7, T 2.7, I 3.2 |
| **NUOVO** | Android e iPhone: le impostazioni da conoscere `android-iphone-impostazioni` | Account, aggiornamenti, permessi delle app, spazio, notifiche, sincronizzazione di posta, contatti e calendario. | base | 750 | - | A1 1.3, A2 1.1, A2 3.2 |
| **NUOVO** | Il telefono è collegato ma non naviga `telefono-non-naviga` | Wi-Fi senza Internet, indirizzo MAC casuale, DNS privato, pagine di accesso, passaggio ai dati mobili, Bluetooth che non si associa. | base | 750 | - | A2 3.2, A1 1.3 |
| **NUOVO** | Mettere al sicuro il telefono `telefono-sicuro` | Blocco, trova il dispositivo, cancellazione a distanza, app false, permessi strani, segnali di un’app malevola. | base | 750 | - | A2 2.8, A2 3.3 |
| **NUOVO** | Copia e cambio del telefono `telefono-copia-e-cambio` | Che cosa finisce nella copia, foto e chat, passare a un telefono nuovo, cancellare quello vecchio. | base | 550 | - | A2 2.8 |
| **NUOVO** | Batteria, schermo, ricarica e acqua `telefono-guasti` | Batteria gonfia, ricarica lenta, schermo che non risponde, telefono bagnato: che cosa fare e che cosa non fare. | base | 650 | - | A1 5.4, A1 1.1 |
| **NUOVO** | Telefoni in azienda `telefoni-in-azienda` | Gestione centrale, profilo di lavoro separato, telefono personale o aziendale, che cosa vede l’azienda. | tecnico | 550 | - | A1 1.3, A2 2.1, A2 2.8 |

#### 7. Trasferimento dati (`trasferimento`)

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| c’è | Copiare i dati dal PC vecchio `trasferimento-copia` | Copiare le cartelle di un PC su una penna USB o un disco esterno: che cosa scegliere, dove va la copia, come si controlla che sia buona e che cosa fare se qualche file non si lascia copiare. | base | 884 | - | T 5.4, A2 4.3 |
| c’è | Rimettere i dati sul PC nuovo `trasferimento-ritorno` | Riportare una copia sul PC nuovo: con quale utente aprire Polaris, dove va ogni cartella, che cosa succede ai file che ci sono già, OneDrive, le cartelle protette da Windows e che cosa fare di posta, preferiti, firme e note. | base | 940 | - | A2 4.3, T 5.4 |
| c’è | Mandare una copia su MEGA `trasferimento-mega` | Caricare su un account MEGA una copia già fatta sulla penna: quale account usare, che cosa controlla Polaris prima e dopo, come si riprende un caricamento interrotto, come si riavranno i file e che cosa succede alla password. | base | 802 | - | A2 1.11, A2 4.3 |

#### 8. Fondamenti (le reti dall’inizio) (`fondamenti`)

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| **NUOVO** | Tipi e forme di rete `tipi-di-rete` | PAN, LAN, MAN, WAN; cliente-servente e tra pari; stella, maglia, anello, punto-punto. | base | 700 | **topologie** | T 2.8, A1 2.7, N 1.6, I 3.1 |
| **NUOVO** | Chi fa che cosa: modem, router, switch, access point `apparati-di-rete` | Gli apparati di casa e d’ufficio, uno per uno, e la scatola dell’operatore che li contiene tutti. | base | 800 | **apparati** | T 2.8, A1 2.5, N 1.2 |
| *da ampliare* | Come funziona una rete: livelli e pacchetti `come-funziona-una-rete` | Sessione e presentazione, incapsulamento con un esempio, unità di ogni livello. | base | 580 + 120 | osi | T 2.8, N 1.1, I 3.1 |
| *da ampliare* | Indirizzi IPv4, maschere e sottoreti `indirizzi-ip-subnet` | Classi storiche, 127.0.0.1, intervalli riservati, indirizzo fisso o automatico in Windows. | base | 572 + 150 | subnet | T 2.8, A1 2.6, N 1.7 |
| **NUOVO** | Calcolare le sottoreti, passo per passo `calcolare-sottoreti` | Dal binario al CIDR, blocchi, primo e ultimo indirizzo, sottoreti di grandezza diversa (VLSM), dieci esercizi con soluzione. | tecnico | 1.050 | **vlsm** | N 1.7, A1 2.6 |
| c’è | Indirizzi MAC, ARP e come lavora uno switch `mac-arp-switch` | Come i dispositivi si trovano nella stessa rete locale, come lo switch decide dove inoltrare e quali problemi nascono a questo livello. | tecnico | 407 | - | T 2.8, A1 2.5, N 2.2 |
| c’è | DHCP: come i dispositivi ricevono l'indirizzo `dhcp` | Il dialogo in quattro passi, la durata del lease, le opzioni, le prenotazioni e i guasti più comuni, compreso il DHCP abusivo. | base | 491 | dhcp | A1 2.4, N 3.4, N 5.3 |
| *da ampliare* | DNS: dai nomi agli indirizzi `dns` | Tabella dei tipi di record con esempi, zone, server autorevoli e ricorsivi, file hosts. | tecnico | 487 + 200 | - | T 2.8, A1 2.4, N 3.4, N 5.3 |
| *da ampliare* | Gateway, routing e NAT `gateway-routing-nat` | NAT e PAT con un esempio, apertura delle porte, doppio NAT. | tecnico | 394 + 120 | - | A1 2.6, A2 2.10, N 2.1, N 5.3 |
| **NUOVO** | Rotte statiche e dinamiche `rotte-statiche-e-dinamiche` | Leggere una tabella di instradamento, prefisso più lungo, metrica, OSPF e BGP a parole semplici, gateway doppio. | tecnico | 900 | **rotte** | N 2.1, N 5.3 |
| *da ampliare* | TCP, UDP, porte e ICMP `tcp-udp-porte` | Tabella completa delle porte degli obiettivi ufficiali (file, posta, directory, database, gestione), stretta di mano, porte e stati. | tecnico | 440 + 350 | traceroute | T 2.8, A1 2.1, N 1.4 |
| **NUOVO** | A uno, a tutti, a un gruppo `tipi-di-traffico` | Unicast, broadcast, multicast e anycast; perché stampanti e TV si annunciano; IGMP e il traffico che allaga. | tecnico | 650 | **traffico** | N 1.4 |
| **NUOVO** | MTU, MSS e jumbo frame `mtu-e-jumbo` | Che cos’è la misura massima, come si scopre, perché una VPN la riduce, quando i jumbo frame servono e quando fanno danni. | tecnico | 650 | - | N 2.2 |
| *da ampliare* | IPv6 in pratica `ipv6` | Doppia pila, SLAAC e DHCPv6, prefissi, tunnel e NAT64, che cosa controllare in casa e in ufficio. | tecnico | 283 + 350 | - | A1 2.6, N 1.8, N 3.4 |
| **NUOVO** | Guardare i pacchetti: le catture `leggere-una-cattura` | Che cosa si vede con Wireshark, filtri utili, porta specchio e derivatore, che cosa resta nascosto; solo su reti proprie. | tecnico | 850 | **stretta** | N 3.2, N 5.5, S 4.8 |
| c’è | Latenza, perdite, jitter e banda `latenza-perdite-jitter-banda` | Che cosa misurano davvero, che valori servono per voce, video, cartella clinica e immagini, e perché una linea "veloce" può essere inadatta. | base | 357 | - | A1 5.5, N 5.4 |

#### 9. Rete cablata (`cablata`)

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| *da ampliare* | Ethernet, cavi e fibra `ethernet-cavi` | Riga Cat 5e poco chiara e senza 2,5 Gbit/s; Cat 7, 2,5 e 5 Gbit/s, risparmio energetico, colli di bottiglia, contatori di errore. | base | 385 + 350 | - | A1 3.2, N 1.5, N 5.2 |
| **NUOVO** | Cavi e schermature: UTP, FTP, STP `cavi-e-schermature` | Lettura delle sigle, rigido e flessibile, rame pieno e alluminio ramato, interno, esterno e interrato, coassiale. | tecnico | 750 | - | A1 3.2, N 1.5, N 5.2 |
| **NUOVO** | T568A e T568B: l’ordine dei fili `t568-connettori` | Gli otto fili e le quattro coppie, diretto e incrociato, RJ45 e RJ11, prese e frutti. | base | 700 | **t568** | A1 3.2 |
| **NUOVO** | Intestare un cavo e una presa `intestare-un-cavo` | Attrezzi, passi, gli errori più comuni, la prova finale. | tecnico | 750 | **t568** | A1 2.8, T 2.5 |
| **NUOVO** | I guasti del cavo `guasti-del-cavo` | Interrotto, in corto, scambiato, coppia separata, diafonia, attenuazione: come si presentano sul PC e sullo switch. | tecnico | 900 | **guasticavo** | N 5.2, A1 5.5 |
| **NUOVO** | Tester, cercacavi, certificatori e TDR `tester-cavi` | Che cosa misura ciascuno e che cosa no, come un impulso trova la distanza del guasto, precisione, quando serve un certificatore. | tecnico | 950 | **tdr** | A1 2.8, N 5.5, T 2.5 |
| **NUOVO** | La fibra: tipi, connettori e moduli `fibra-connettori` | Monomodale e multimodale, LC, SC, ST e MPO, SFP e cavi DAC, potenza ottica, pulizia, attenzione agli occhi. | tecnico | 900 | **fibra** | N 1.5, N 5.2, A1 3.2, T 2.5 |
| c’è | Switch gestiti e VLAN `switch-vlan` | Come una VLAN divide uno switch in reti separate, che cosa sono porte access e trunk e come si instrada tra le VLAN. | tecnico | 468 | vlan, intervlan | A1 2.4, N 2.2, N 5.3 |
| c’è | Loop, Spanning Tree e aggregazione dei collegamenti `stp-loop-lacp` | Perché un cavo collegato al posto sbagliato può bloccare un edificio, come lo previene lo Spanning Tree e come si ottiene ridondanza. | tecnico | 342 | - | N 2.2, N 5.3 |
| c’è | Power over Ethernet `poe` | Alimentare access point, telefoni e telecamere dal cavo di rete: standard, potenze, budget dello switch e problemi tipici. | tecnico | 267 | - | A1 2.5, N 5.2 |
| *da ampliare* | Architettura di una rete aziendale `architettura-lan` | Nucleo compresso, foglia e dorso, traffico nord-sud ed est-ovest. | tecnico | 301 + 250 | - | N 1.6, N 2.4 |
| **NUOVO** | Armadio, pannello di permutazione e ordine `armadio-e-permutazione` | Unità di altezza, dorsali e locali, etichette, alimentazione, temperatura, umidità, foto prima e dopo. | tecnico | 800 | **armadio** | N 2.4, A1 2.5, A1 2.8 |
| **NUOVO** | Quando il cavo di rete non c’è `senza-cavo-di-rete` | Adattatori sulla rete elettrica, coassiale di casa, ripetitori e mesh: pregi, limiti e prove da fare. | base | 600 | - | A1 2.7 |

#### 10. Wi-Fi e altre reti senza fili (`wifi`)

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| c’è | Come funziona il Wi-Fi `wifi-come-funziona` | Un mezzo condiviso, a turni, in cui parla uno alla volta: perché il dispositivo più lento rallenta tutti e che cosa significa "tempo d'aria". | base | 381 | - | T 2.9, A1 2.2 |
| c’è | Segnale, rumore e SNR `wifi-segnale-snr` | Come leggere i dBm, perché conta il rapporto segnale/rumore e quanto attenuano muri, vetri, persone e schermature. | base | 437 | - | T 2.9, N 5.4 |
| c’è | Bande, canali e larghezza di canale `wifi-bande-canali` | 2,4, 5 e 6 GHz a confronto; perché a 2,4 GHz si usano solo i canali 1, 6 e 11; DFS, larghezze da 20 a 320 MHz e regole europee. | tecnico | 478 | channels24 | T 2.9, A1 2.2, N 2.3 |
| c’è | Gli standard: da Wi-Fi 4 a Wi-Fi 7 `wifi-standard` | Che cosa cambia tra le generazioni, quali funzioni contano davvero e perché la rete va alla velocità del dispositivo più vecchio. | tecnico | 354 | - | T 2.9, A1 2.2, N 2.3 |
| *da ampliare* | Sicurezza del Wi-Fi: da WEP a WPA3-Enterprise `wifi-sicurezza` | Rete ospiti e pagina di accesso, TKIP e AES, perché nascondere il nome non protegge. | tecnico | 443 + 250 | - | T 6.5, A2 2.3, A2 2.10, N 2.3, I 3.2 |
| **NUOVO** | Mettere bene il router di casa `router-di-casa` | Dove metterlo, nome e password, WPA3, ospiti, aggiornamenti, funzioni da spegnere, quando aggiungere un access point. | base | 850 | **apparati** | T 6.5, A1 2.6, A2 2.10, I 3.2 |
| c’è | Progettare la copertura Wi-Fi `wifi-progettazione` | Come si dimensiona una rete con più access point: copertura, capacità, potenza, velocità minime, sopralluogo e verifica. | tecnico | 435 | - | N 2.3 |
| c’è | Roaming tra access point `wifi-roaming` | Come un dispositivo passa da un AP all'altro, perché a volte resta attaccato a quello lontano e come aiutano 802.11k, v e r. | tecnico | 392 | roaming | N 2.3, N 5.4 |
| c’è | Mesh, controller e reti con più access point `wifi-multi-ap` | Collegamento cablato o mesh, gestione centralizzata, band steering, equità del tempo d'aria e quanti SSID usare. | tecnico | 321 | - | N 2.3 |
| c’è | Interferenze e coesistenza `wifi-interferenze` | Le sorgenti di disturbo Wi-Fi e non Wi-Fi, come riconoscerle e che cosa cambia negli ambienti sanitari. | tecnico | 242 | - | A1 2.2, A1 5.5, N 5.4 |
| c’è | Il Wi-Fi in diretta `wifi-in-diretta` | Che cosa mostra la pagina del Wi-Fi mentre legge la scheda ogni secondo: le bande, le perle e la scia, che cosa vuol dire ogni valore, come cercare un difetto camminando e che cosa da un PC non si vede. | base | 1.314 | - | A1 2.8, N 5.5 |
| c’è | Misurare il Wi-Fi stanza per stanza `wifi-stanza-per-stanza` | Come fare la mappa del Wi-Fi per stanza con questo PC, come leggere dBm, cali, roaming e ping al router, quanto pesano muri e solai e perché i valori valgono solo per questo dispositivo. | base | 1.619 | - | A1 2.8, N 3.1, N 5.5 |
| **NUOVO** | Antenne, guadagno e ponti radio `antenne-ponti-radio` | Omnidirezionali e direttive, dBi, potenza totale, collegamenti punto-punto, ostacoli e zona libera, montaggio all’esterno. | tecnico | 750 | **antenne** | N 2.3 |
| **NUOVO** | Bluetooth, NFC ed etichette radio `bluetooth-nfc` | Associare, portata, audio, consumi, pagamenti e tessere, perché a volte non si collegano. | base | 700 | - | A1 1.2, A1 1.3, A1 2.2, T 2.5, I 1.1 |
| **NUOVO** | Casa connessa: Zigbee, Z-Wave, Thread e Matter `casa-connessa` | Lampadine, serrature, telecamere e assistenti: chi parla con chi, che cosa succede senza Internet, metterli su una rete separata. | base | 700 | - | T 2.1, A1 2.3 |
| **NUOVO** | Misurare il Wi-Fi con il telefono `wifi-con-il-telefono` | Che cosa misura l’app, perché due telefoni danno numeri diversi, limiti di Android, come fare un giro delle stanze. (Quando c’è l’app.) | base | 700 | - | N 5.5, A1 2.8 |

#### 11. Internet, web, posta e cloud (`internet`) - capitolo nuovo

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| **NUOVO** | Che cos’è Internet e chi la fa funzionare `che-cos-e-internet` | Operatori, dorsali, punti di scambio, cavi sottomarini, nomi e indirizzi, che cosa succede quando una parte si ferma. | base | 700 | **internet** | T 2.8, I 3.1 |
| **NUOVO** | Che cosa succede quando apri una pagina `viaggio-pagina-web` | Dal nome all’indirizzo, dal collegamento alla cifratura, dalla richiesta alla pagina disegnata: dove si può fermare. | base | 850 | **paginaweb** | T 2.8, I 4.1 |
| **NUOVO** | Il browser: schede, cookie, cache, estensioni `browser` | Che cosa ricorda di te, svuotare la cache, navigazione in incognito, estensioni fidate, profili, stampa e PDF. | base | 800 | - | T 3.4, A2 2.11, A2 3.4, I 4.2, I 4.3 |
| **NUOVO** | HTTP, HTTPS e i codici di errore `http-codici` | Richieste e risposte, 301, 403, 404, 500 e 503, versioni di HTTP, avvisi sui certificati. | tecnico | 750 | - | A1 2.1 |
| **NUOVO** | Domini, siti e hosting `domini-e-hosting` | Registrare un nome, puntarlo con i record, spazio web, scadenze, che cosa chiedere quando si cambia fornitore. | tecnico | 700 | - | A1 2.3 |
| **NUOVO** | Come viaggia la posta elettronica `posta-come-funziona` | SMTP, IMAP e POP3, caselle e programmi, Cc e Ccn, allegati, posta indesiderata, regole, PEC. | base | 900 | **posta** | T 3.3, A1 2.1, I 5.2, I 5.3, I 5.4, I 5.5 |
| **NUOVO** | SPF, DKIM e DMARC `posta-autenticazione` | Perché un messaggio finisce nello spam o viene rifiutato, come si leggono i record, come si mettono senza fermare la posta. | tecnico | 850 | **posta** | A1 2.4, S 4.1 |
| **NUOVO** | Il cloud: che cos’è e che cosa si affitta `cloud-modelli` | Programmi, piattaforme e macchine in affitto (SaaS, PaaS, IaaS), pubblico, privato e misto, costi che crescono, rete privata nel cloud. | base | 800 | **cloud** | T 2.6, A1 4.2, N 1.3, S 3.1 |
| **NUOVO** | File nel cloud: sincronizzare non è fare una copia `file-nel-cloud` | OneDrive, Google Drive, iCloud, MEGA: che cosa succede se cancello, versioni, condivisione, spazio. | base | 700 | - | A2 1.11, I 2.3 |
| **NUOVO** | Proxy, CDN e bilanciatori `proxy-cdn-bilanciatori` | Chi sta in mezzo tra te e il sito, a che cosa serve, come si riconosce quando è la causa del problema. | tecnico | 700 | - | N 1.2, A1 2.3, A2 1.7 |
| **NUOVO** | Streaming e videochiamate `streaming-e-videochiamate` | Quanta banda serve, perché un film va e una riunione scatta, tampone, qualità automatica. | base | 600 | - | I 5.1 |
| **NUOVO** | Cercare bene e valutare una fonte `cercare-e-valutare` | Parole, virgolette, date, immagini; annunci e risultati; riconoscere pagine false o vecchie; citare la fonte. | base | 550 | - | I 4.1, I 4.2 |
| **NUOVO** | Documenti condivisi, calendari e riunioni `lavorare-insieme-online` | Chi può vedere e chi può cambiare, inviti, versioni, messaggi e buone maniere. | base | 550 | - | T 3.3, A2 1.11, I 5.1, I 5.6 |

#### 12. Servizi di rete (`servizi`)

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| c’è | Firewall: come si filtra il traffico `firewall` | Che cosa fa davvero un firewall, perché il NAT non lo sostituisce, come si scrivono e si mantengono le regole, il firewall di Windows. | tecnico | 632 | - | A1 2.5, A2 2.2, N 1.2, N 4.3, S 3.2, S 4.1 |
| *da ampliare* | VPN e accesso remoto `vpn-accesso-remoto` | Tra sedi e per utenti, senza programma, che cosa passa e che cosa no, protocolli attuali. | tecnico | 604 + 150 | - | A1 2.4, A2 4.9, N 3.5, S 3.2 |
| c’è | Qualità del servizio (QoS) `qos` | Dare la precedenza a voce, video e applicazioni critiche quando la rete è congestionata: classificazione, DSCP, code, WMM e bufferbloat. | tecnico | 530 | - | N 1.2, N 5.4 |
| *da ampliare* | Servizi di gestione: ora esatta, log e monitoraggio `ntp-syslog-snmp` | MIB e trap, NTS e PTP, NetFlow e IPFIX: chi li usa e perché. | tecnico | 511 + 150 | - | A1 2.3, N 3.2, N 3.4, S 4.4 |
| *da ampliare* | La connessione a Internet `connettivita-internet` | ONT, cavo coassiale, satellite in orbita bassa, operatori radio, bollini e velocità promesse. | tecnico | 609 + 250 | - | T 2.7, A1 2.7, I 3.2 |
| c’è | Telefonia VoIP `voip-telefonia` | Come viaggia una telefonata su rete IP, quanta banda serve, perché l'audio arriva a scatti o in una sola direzione e come si prepara una rete per la voce. | tecnico | 508 | - | A1 2.3, A1 5.5 |
| *da ampliare* | Stampanti di rete `stampa-di-rete` | Server di stampa, PCL e PostScript, stampa protetta, scansione verso cartella ed e-mail. | base | 413 + 200 | - | A1 2.3, A1 3.7, A1 5.6 |
| *da ampliare* | Dominio, DNS interni e DHCP aziendale `servizi-directory` | Gruppo di lavoro, dominio e directory nel cloud a confronto; unità organizzative, cartelle reindirizzate, script di accesso. | tecnico | 447 + 300 | - | A1 2.3, A2 1.7, A2 2.2, N 4.1 |
| **NUOVO** | Chi sei, che cosa puoi fare, che cosa hai fatto (AAA) `radius-802-1x` | RADIUS, TACACS+, 802.1X sulla porta e sul Wi-Fi, che cosa succede se il server non risponde. | tecnico | 750 | **aaa** | A1 2.3, A2 2.3, N 4.1, N 4.3, S 1.1 |
| **NUOVO** | Reti guidate dal software e automazione `reti-software-automazione` | SDN, SD-WAN, SASE e VXLAN a parole semplici, modelli di configurazione, versioni, API. | tecnico | 900 | - | N 1.8, S 4.6 |

#### 13. Server, archiviazione e macchine virtuali (`server`) - capitolo nuovo

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| **NUOVO** | Che cos’è un server `che-cos-e-un-server` | I ruoli (file, stampa, web, posta, nomi, accessi, database), che cosa cambia rispetto a un PC, gestione da remoto. | base | 700 | - | A1 2.3, T 2.1 |
| **NUOVO** | RAID 0, 1, 5, 6 e 10 `raid` | Che cosa protegge e quanto spazio costa, ricostruzione, disco di riserva, perché non è una copia di sicurezza. | tecnico | 900 | **raid** | A1 3.4, A1 5.2 |
| **NUOVO** | NAS e SAN `nas-e-san` | Disco in rete per file o per blocchi, protocolli, quando basta un NAS, che cosa controllare prima di comprarlo. | tecnico | 750 | - | T 2.3, A1 2.7, N 1.2, N 1.5 |
| **NUOVO** | Condividere cartelle in rete `condividere-cartelle` | Condivisione di Windows, versioni di SMB, unità collegate, credenziali, errori tipici, che cosa non aprire a Internet. | tecnico | 800 | **permessi** | A2 1.7, A2 2.2 |
| **NUOVO** | Macchine virtuali `macchine-virtuali` | Un computer dentro il computer: hypervisor, istantanee, reti virtuali, risorse, desktop virtuali, quando conviene. | tecnico | 850 | **virtuale** | T 2.6, A1 4.1 |
| **NUOVO** | Container, in breve `container` | Che cosa cambia rispetto a una macchina virtuale, immagini, volumi, aggiornamenti. | tecnico | 600 | **virtuale** | A1 4.1, S 3.1 |
| **NUOVO** | Gruppi di continuità e protezione dalla corrente `gruppi-di-continuita` | Tipi, VA e watt, autonomia, batterie, spegnimento automatico, sbalzi e ciabatte protette. | base | 700 | - | T 2.4, A2 4.5, N 2.4, S 3.4 |

#### 14. Sicurezza (`sicurezza`)

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| c’è | Principi di sicurezza della rete `sicurezza-principi` | Riservatezza, integrità e disponibilità; difesa in profondità, privilegio minimo, superficie d'attacco, fiducia zero e da dove cominciare. | base | 479 | - | T 6.1, A2 2.1, N 4.1, S 1.1 |
| **NUOVO** | Truffe: come riconoscerle `truffe-online` | E-mail, SMS, telefonate, QR, finti tecnici, falsi fornitori che cambiano IBAN, voci e video finti; che cosa fare se ci sei cascato. | base | 950 | **truffa** | T 6.2, A2 2.5, N 4.2, S 2.3, S 2.5, S 5.6, I 6.1 |
| **NUOVO** | Password, gestori e passkey `password-e-passkey` | Lunghezza prima di tutto, una per ogni sito, gestori, secondo fattore, passkey, recupero dell’accesso. | base | 800 | - | T 6.3, A2 2.7, S 4.5 |
| **NUOVO** | Navigare, scaricare e comprare in sicurezza `navigare-sicuri` | Indirizzo e lucchetto, scaricare dal produttore, pop-up e notifiche, negozi falsi, Wi-Fi pubblici. | base | 700 | - | T 6.2, A2 2.11, I 6.1 |
| **NUOVO** | Tracce, privacy e reti sociali `privacy-online` | Che cosa lasci in giro, cookie e tracciamento, posizione, foto, impostazioni utili, bambini e anziani. | base | 700 | - | T 6.1, T 6.2, I 5.1 |
| *da ampliare* | Le minacce più comuni `minacce-comuni` | Chi attacca e perché; rimandi agli articoli nuovi; via le ripetizioni. | tecnico | 583 + 150 | - | T 6.2, A2 2.4, A2 2.5, N 4.2, S 2.1, S 2.3, S 2.5, S 4.7, I 6.1, S 2.2, S 2.4 |
| **NUOVO** | Virus, trojan, ransomware e gli altri `malware-tipi` | Che cosa fa ciascuno, come entra, i segnali, programmi indesiderati. | base | 800 | - | A2 2.4, S 2.5, N 4.2 |
| **NUOVO** | Rimuovere un malware, passo per passo `rimuovere-malware` | Isolare, salvare i dati senza portarsi dietro il problema, scansioni, quando reinstallare, controlli finali. | tecnico | 900 | - | A2 2.6, A2 3.4 |
| **NUOVO** | La crittografia senza matematica `crittografia-basi` | Chiave unica e coppia di chiavi, impronte, firme, scambio della chiave, dove la usi ogni giorno, che cosa cambia con i computer quantistici. | base | 900 | **cifratura** | T 6.4, S 1.3, A2 2.7 |
| *da ampliare* | Credenziali, autenticazione e aggiornamenti `credenziali-aggiornamenti` | Livelli di gravità e priorità delle correzioni, account di servizio, revisione degli accessi. | tecnico | 575 + 200 | - | T 6.3, A2 2.1, A2 2.7, N 4.1, S 2.4, S 4.3, S 4.5, S 2.1 |
| **NUOVO** | Un solo accesso: SSO, SAML e OAuth `accesso-unico` | Chi garantisce per te, «accedi con…», vantaggi e rischi, che cosa controllare quando una persona se ne va. | tecnico | 650 | - | A2 2.1, N 4.1, S 4.5 |
| c’è | Certificati dei servizi interni `certificati-servizi-interni` | Che cosa controlla Polaris nei certificati TLS di gestionale, PACS, NAS, router e posta, come leggere scadenza, emittente e versione di TLS, perché un certificato autofirmato è normale sui dispositivi interni e che cosa fare quando qualcosa non va. | tecnico | 1.545 | - | T 6.4, N 4.1, S 1.3 |
| c’è | Segmentazione: dividere la rete in zone `segmentazione` | Perché una rete piatta è il miglior alleato di un ransomware, come si progettano le zone, la matrice dei flussi e come si verifica che l'isolamento funzioni davvero. | tecnico | 775 | clinic | N 1.8, N 4.1, S 3.1, S 3.2, S 4.1 |
| **NUOVO** | Gli attacchi alla rete `attacchi-di-rete` | ARP, DNS e DHCP falsi, access point gemelli, salto di VLAN, allagamento, blocco del servizio: segnali e difese. | tecnico | 1.000 | **arpfalso** | A2 2.5, N 4.2, S 2.5 |
| **NUOVO** | Rendere robusti PC, switch e router `indurire-gli-apparati` | Togliere il superfluo, password iniziali, porte non usate, limiti sulle porte dello switch, rete di gestione, copie della configurazione. | tecnico | 850 | - | A2 2.7, N 4.3, S 4.1 |
| **NUOVO** | La sicurezza fisica `sicurezza-fisica` | Porte, armadi, visitatori, chiavette trovate, schermi in vista, furto del portatile. | base | 500 | - | A2 2.1, N 4.1, S 2.3 |
| c’è | Monitoraggio della sicurezza e log `monitoraggio-log` | Quali log raccogliere, quali eventi osservare, per quanto conservarli e come accorgersi di un attacco prima che diventi un disastro. | tecnico | 395 | - | N 3.2, S 4.4, S 4.8 |
| *da ampliare* | Backup e ripristino `backup-continuita` | Copia completa, incrementale e differenziale, rotazione, copia non modificabile, prove di ripristino, tempi medi di guasto e siti di riserva. | tecnico | 418 + 350 | - | T 5.4, A2 4.3, N 3.3, S 3.3, S 3.4 |
| **NUOVO** | Cancellare davvero i dati `cancellare-i-dati` | Perché il cestino non basta, dischi e SSD, cifratura e cancellazione della chiave, telefoni, distruzione, prova dell’avvenuta cancellazione. | tecnico | 750 | - | A2 2.9, S 3.3, S 4.2 |
| **NUOVO** | È successo qualcosa: i primi passi `incidente-primi-passi` | Isolare senza spegnere a caso, annotare, avvisare, conservare le prove, ripartire, imparare. | tecnico | 850 | **incidente** | A2 4.6, S 4.7, S 4.8 |

#### 15. Reti complesse e sanità (`complesse`)

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| c’è | Com'è fatta la rete di una clinica `rete-clinica-architettura` | Una visione d'insieme: sistemi, zone, flussi, servizi critici e ciò che rende una rete sanitaria diversa da quella di un ufficio. | tecnico | 562 | clinic | N 1.6, S 3.1 |
| c’è | Dispositivi medicali in rete `dispositivi-medicali-in-rete` | Perché i dispositivi medicali sono speciali, chi ne risponde, quali documenti chiedere e come si collegano e si proteggono senza comprometterne il funzionamento. | tecnico | 582 | - | S 2.4 |
| c’è | DICOM, HL7, FHIR e PACS: i protocolli della sanità `dicom-hl7-pacs` | Come viaggiano immagini, richieste e risultati tra apparecchiature e sistemi: porte, AE Title, liste di lavoro, banda necessaria e guasti di rete tipici. | tecnico | 649 | - | - |
| c’è | Wi-Fi in ambiente sanitario `wifi-sanitario` | Progettare e verificare il Wi-Fi per carrelli, telefoni, telemetria e dispositivi medicali: copertura, capacità, roaming, sicurezza e convivenza radio. | tecnico | 654 | - | N 2.3, N 3.1 |
| c’è | Privacy, NIS2 e norme per le reti sanitarie `privacy-normativa-sanita` | Che cosa chiedono GDPR, provvedimenti del Garante, NIS2 e norme tecniche a chi gestisce la rete di una struttura sanitaria: misure, registri, notifiche e responsabilità. | tecnico | 581 | - | T 6.1, A2 4.6, S 5.4 |
| c’è | Continuità dei servizi critici `continuita-servizi-critici` | Punti di guasto unici, ridondanza, alimentazione, procedure di emergenza e prove: come una struttura sanitaria continua a lavorare quando la rete o un sistema si ferma. | tecnico | 561 | - | A2 4.5, N 2.1, N 2.4, N 3.3, S 3.4 |
| c’è | Inventario e documentazione della rete `inventario-documentazione` | Che cosa censire, come scoprire i dispositivi in modo sicuro, quali schemi e registri tenere aggiornati e come funziona l'inventario di STARNET Polaris. | tecnico | 569 | - | A2 4.1, A2 4.2, N 3.1, S 4.2 |
| c’è | Scoprire le VLAN e le altre reti `scoprire-vlan` | Da una porta access le altre VLAN non si vedono, ma si può sapere che esistono: ascoltando ciò che lo switch annuncia, leggendo ciò che il PC sa già, chiedendo ad Active Directory e, con le credenziali del tecnico, al router in sola lettura. Che cosa fa Polaris, che cosa non fa mai e come usare le reti trovate. | tecnico | 1.819 | lldp, snmp | N 3.2, N 5.5 |
| c’è | Analizzare una rete grande o complessa `analisi-reti-grandi` | Come organizzare l'analisi di una rete con più piani, sedi e zone: dove misurare, che cosa confrontare e come trasformare le misure in un piano di interventi. | tecnico | 536 | - | N 3.2, N 5.4 |

#### 16. Programmi, dati e intelligenza artificiale (`programmi`) - capitolo nuovo

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| **NUOVO** | Come nasce un programma `come-nasce-un-programma` | Dal codice al file che si apre, linguaggi interpretati e compilati, versioni, difetti e aggiornamenti, API. | base | 700 | - | T 4.1 |
| **NUOVO** | Variabili, condizioni e cicli `logica-di-programmazione` | Tipi di dato, confronti, ripetizioni, funzioni e oggetti, con un esempio in pseudocodice seguito riga per riga. | base | 900 | **flusso** | T 4.2, T 4.3, T 4.4 |
| **NUOVO** | Il primo script `primo-script` | Un file .bat e uno .ps1 che fanno una cosa utile, provarli senza danni, firme e criteri di esecuzione. | tecnico | 850 | - | A2 4.8, T 4.1 |
| **NUOVO** | Database e SQL: le basi `database-basi` | Tabelle, chiavi, relazioni, domande in SQL, database senza tabelle, perché un gestionale non è un foglio di calcolo. | base | 900 | **tabelle** | T 5.2, T 5.3 |
| **NUOVO** | Dati, fogli di calcolo e CSV `dati-e-fogli` | Dato e informazione, tabelle pulite, importare un CSV di Polaris, formule utili, grafici onesti. | base | 650 | - | T 5.1, T 3.3 |
| **NUOVO** | L’intelligenza artificiale: che cosa fa e che cosa no `intelligenza-artificiale` | Come risponde un assistente, perché inventa, pregiudizi, dati da non dargli, come controllare una risposta. | base | 900 | - | T 3.5, A2 4.10, S 2.6 |
| **NUOVO** | Usare l’IA nel lavoro tecnico `ia-nel-lavoro-tecnico` | Domande ben fatte, comandi da controllare prima di darli, istruzioni nascoste nelle pagine, dati dei clienti fuori. | tecnico | 650 | - | A2 4.10, S 2.6, S 4.6 |

#### 17. Diagnosi (`diagnosi`)

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| c’è | Il metodo: diagnosticare un problema di rete `metodo-diagnosi` | Definire il problema, procedere dal basso verso l'alto, cambiare una cosa alla volta e verificare: il metodo che usano i tecnici. | base | 501 | - | T 1.4, N 5.1 |
| **NUOVO** | Il PC non si accende o non parte `pc-non-parte` | Corrente, spie, segnali acustici, schermo nero, nessun sistema trovato: un albero da seguire dall’alto in basso. | tecnico | 950 | **nonparte** | A1 5.1, A1 5.2, A2 3.1 |
| **NUOVO** | Schermo nero, righe e colori sbagliati `schermo-problemi` | Ingresso, cavo, scala, pannello, scheda video, proiettore: isolare il pezzo colpevole in cinque prove. | base | 550 | - | A1 5.3 |
| **NUOVO** | Non mi sentono: microfono, audio e webcam `audio-e-riunioni` | Dispositivo scelto, permessi, volume, cuffie Bluetooth, eco, prova prima della riunione. | base | 550 | - | A1 1.2, I 5.1 |
| **NUOVO** | Internet non va: l’albero delle prove `internet-non-va` | Un dispositivo o tutti, cavo o Wi-Fi, router, nomi, operatore: sei domande e la risposta per ciascuna. | base | 800 | **internetnonva** | A1 5.5, N 5.3, A2 1.7 |
| **NUOVO** | Rete lenta: dove si perde la velocità `rete-lenta` | Misurare a pezzi, da un PC all’altro e poi fuori, collegamenti saturi, dischi lenti, Wi-Fi, code. | tecnico | 800 | - | N 5.4, A1 5.5 |
| *da ampliare* | Gli strumenti di Windows per la rete `strumenti-windows` | Leggere netstat, arp, pathping e nslookup con esempi; gli stessi strumenti su Linux; i comandi «show» degli apparati. | tecnico | 460 + 300 | - | A2 1.5, A2 1.7, N 5.5 |
| **NUOVO** | Gli strumenti di chi cura le reti `strumenti-di-rete` | Analizzatore Wi-Fi, misura tra due PC, elenco dei dispositivi, derivatore, cercacavi: a che cosa servono e quando chiedere il permesso. | tecnico | 750 | - | A1 2.8, N 5.5 |
| *da ampliare* | Problemi tipici e come risolverli `problemi-tipici` | Rimandi agli alberi nuovi; via i doppioni. | base | 427 + 100 | - | A1 5.5, N 5.3 |
| c’è | Test di velocità di Internet: che cosa misura e che cosa no `velocita-internet` | Il test con Measurement Lab (M-Lab): goodput, latenza sotto carico e bufferbloat, una sola connessione, Wi-Fi o cavo, che cosa pubblica M-Lab e quando serve la misura certificata AGCOM con Ne.Me.Sys. | tecnico | 1.087 | - | A1 5.5, N 5.4 |

#### 18. Il mestiere del tecnico (`mestiere`) - capitolo nuovo

| Stato | Articolo | Contenuto | Livello | Parole | Schema | Obiettivi |
|---|---|---|---|---|---|---|
| **NUOVO** | Lavorare dentro un PC senza fare danni `lavorare-dentro-un-pc` | Staccare la corrente, cariche statiche, alimentatori da non aprire, batterie gonfie, toner e polvere, pesi. | tecnico | 700 | - | A2 4.4 |
| **NUOVO** | La borsa del tecnico `borsa-del-tecnico` | Attrezzi, cavi, adattatori, pezzi di ricambio, la penna STARNET e i programmi della cassetta. | tecnico | 650 | - | A1 2.8 |
| **NUOVO** | Un intervento, dall’inizio alla fine `intervento-dal-cliente` | Le domande giuste, foto e copia prima di toccare, una modifica per volta, prova con il cliente, consegna. | tecnico | 850 | - | A2 4.7, A2 4.3 |
| **NUOVO** | Spiegare un problema a chi non è del mestiere `spiegare-al-cliente` | Parole semplici, esempi, dire che cosa non si sa, scelte con pro e contro, cliente arrabbiato, riservatezza. | tecnico | 650 | - | A2 4.7, S 5.6 |
| **NUOVO** | Richieste, priorità e rapporti di lavoro `richieste-e-rapporti` | Scrivere una richiesta che si capisce, gravità, passaggio a un collega, tempi promessi, raccolta di soluzioni. | tecnico | 700 | - | A2 4.1, N 3.1 |
| **NUOVO** | Cambiare senza rompere `cambiare-senza-rompere` | Che cosa tocca la modifica, prova, momento giusto, via di ritorno, chi avvisare, che cosa scrivere dopo. | tecnico | 750 | - | A2 4.2, N 3.1, S 1.2 |
| **NUOVO** | L’assistenza a distanza fatta bene `assistenza-a-distanza` | Consenso e collegamento, strumenti e rischi, che cosa chiudere alla fine, quando serve andare sul posto. | tecnico | 750 | - | A2 4.9, T 3.3, N 3.5 |
| **NUOVO** | Riparare o sostituire `riparare-o-sostituire` | Fine degli aggiornamenti, garanzia, costo negli anni, che cosa recuperare, come proporre il cambio. | tecnico | 550 | - | N 3.1, S 4.2, A2 4.1 |

### 5.4 Quattro percorsi di lettura

Oggi la pagina ha cinque pulsanti scritti a mano. Propongo di sostituirli con quattro percorsi, spiegati nell'articolo `percorsi-di-lettura`. Ogni percorso mostra
solo gli articoli che esistono già e si allunga tappa dopo tappa:

| Percorso | Articoli, in ordine |
|---|---|
| Parto da zero | Che cos’è un computer; Muoversi in Windows: desktop, finestre e scorciatoie; File, cartelle ed estensioni; Salvare, ritrovare e tenere in ordine; Che cosa fa un sistema operativo; Che cos’è Internet e chi la fa funzionare; Il browser: schede, cookie, cache, estensioni; Come viaggia la posta elettronica; Password, gestori e passkey; Truffe: come riconoscerle; File nel cloud: sincronizzare non è fare una copia; Parole che si confondono |
| La mia rete di casa | Chi fa che cosa: modem, router, switch, access point; Mettere bene il router di casa; Come funziona il Wi-Fi; Misurare il Wi-Fi stanza per stanza; Quando il cavo di rete non c’è; Casa connessa: Zigbee, Z-Wave, Thread e Matter; Internet non va: l’albero delle prove; Il telefono è collegato ma non naviga |
| Tecnico alle prime armi | Il metodo: diagnosticare un problema di rete; La scheda madre; BIOS e UEFI: le impostazioni che servono; Lavorare dentro un PC senza fare danni; Montare o aggiornare un PC; Partizioni e file system; Installare Windows da zero; Quando Windows non parte: ripristinarlo; Utenti, permessi e condivisioni; Prompt dei comandi e PowerShell: i primi comandi; Il PC non si accende o non parte; PC lento: il metodo; Rimuovere un malware, passo per passo; Un intervento, dall’inizio alla fine |
| La rete di uno studio o di una clinica | Come funziona una rete: livelli e pacchetti; Calcolare le sottoreti, passo per passo; Architettura di una rete aziendale; Armadio, pannello di permutazione e ordine; I guasti del cavo; Tester, cercacavi, certificatori e TDR; Switch gestiti e VLAN; Segmentazione: dividere la rete in zone; Firewall: come si filtra il traffico; Dominio, DNS interni e DHCP aziendale; Chi sei, che cosa puoi fare, che cosa hai fatto (AAA); Com'è fatta la rete di una clinica; Dispositivi medicali in rete; Scoprire le VLAN e le altre reti |

### 5.5 Schemi nuovi

38 schemi, alcuni usati in due articoli (è il massimo che le prove permettono). Uno schema di oggi costa in media 92 righe di codice e 3,0 KB nel pacchetto.

| Schema | Che cosa mostra | Articoli |
|---|---|---|
| `computer` | Il percorso di un dato: ingresso, processore e memoria, disco, uscita | che-cos-e-un-computer |
| `binario` | Lo stesso numero in decimale, binario ed esadecimale, con i pesi che si accendono | binario-esadecimale |
| `schedamadre` | Le parti della scheda madre, con il nome che appare al tocco | scheda-madre |
| `flussoaria` | Aria fredda che entra e calda che esce; il montaggio giusto e quello sbagliato | raffreddamento |
| `connettori` | Le forme delle porte, con nome e uso | porte-e-cavi |
| `laser` | Le sette fasi della stampa laser | stampanti-tecnologie |
| `strati` | Programmi, sistema operativo, driver, hardware | sistema-operativo |
| `partizioni` | Un disco con le partizioni di Windows e a che cosa serve ognuna | file-system-partizioni |
| `ripristino` | Quale strada scegliere nell’ambiente di ripristino | ripristinare-windows |
| `permessi` | Permessi della cartella e della condivisione: vale il più stretto | utenti-permessi, condividere-cartelle |
| `retemobile` | Telefono, celle, rete dell’operatore, Internet; il passaggio da una cella all’altra | reti-mobili |
| `topologie` | Stella, maglia, punto a punto, spina e foglie | tipi-di-rete |
| `apparati` | Dalla linea al telefono: chi traduce, chi instrada, chi distribuisce | apparati-di-rete, router-di-casa |
| `vlsm` | Una /24 divisa in pezzi di grandezza diversa | calcolare-sottoreti |
| `rotte` | Due sedi e tre router: la strada scelta e quella di riserva | rotte-statiche-e-dinamiche |
| `traffico` | A uno, a tutti, a un gruppo, al più vicino | tipi-di-traffico |
| `stretta` | I tre passi di apertura di una connessione TCP, i dati, la chiusura | leggere-una-cattura |
| `t568` | L’ordine degli otto fili nelle due varianti | t568-connettori, intestare-un-cavo |
| `guasticavo` | Interruzione, corto, coppia invertita, incrociata e separata | guasti-del-cavo |
| `tdr` | L’impulso che torna indietro e dice a quanti metri è il guasto | tester-cavi |
| `fibra` | Fibra monomodale e multimodale: nucleo, luce, connettori | fibra-connettori |
| `armadio` | Un armadio visto di fronte: pannello, switch, gruppo di continuità, ordine dei cavi | armadio-e-permutazione |
| `antenne` | Come si allarga il segnale di un’antenna omnidirezionale, settoriale e direttiva | antenne-ponti-radio |
| `internet` | Casa, operatore, punti di scambio, sito | che-cos-e-internet |
| `paginaweb` | Nome, DNS, connessione, cifratura, richiesta, risposta | viaggio-pagina-web |
| `posta` | Da chi scrive alla casella di chi riceve, con i controlli lungo la strada | posta-come-funziona, posta-autenticazione |
| `cloud` | Che cosa cura il fornitore e che cosa resta a te, affittando macchine, piattaforma o programma | cloud-modelli |
| `aaa` | PC, switch e server che decide chi entra | radius-802-1x |
| `raid` | Dove finiscono i dati e che cosa succede se un disco si rompe | raid |
| `virtuale` | Macchine virtuali e container a confronto | macchine-virtuali, container |
| `truffa` | Un messaggio con i segnali da riconoscere | truffe-online |
| `cifratura` | Una chiave sola, due chiavi, impronta | crittografia-basi |
| `arpfalso` | Un falso router che si mette in mezzo | attacchi-di-rete |
| `incidente` | Isola, avvisa, conserva, ripristina, impara | incidente-primi-passi |
| `flusso` | Un programma con una scelta e un ciclo | logica-di-programmazione |
| `tabelle` | Due tabelle collegate da una chiave | database-basi |
| `nonparte` | Che cosa provare quando il PC non si accende | pc-non-parte |
| `internetnonva` | L’ordine delle prove quando Internet non va | internet-non-va |

### 5.6 Glossario

198 voci nuove, controllate contro le 251 di oggi: nessun doppione. Due nomi vanno distinti perché esistono già con un altro significato: **SAN** (oggi: i nomi dentro un certificato) e
**Thread** (oggi: il flusso di istruzioni di un core).

| Capitolo | Voci nuove |
|---|---|
| Le basi dell’informatica | Bit, Byte, Binario, Esadecimale, Hardware, Software, Firmware, Programma, App, File, Cartella, Estensione di un file, Percorso, File ZIP, Pixel, Risoluzione, Codec, Unicode, Codice aperto, Licenza, Accessibilità |
| Dentro il computer | CPU, GPU, Memoria cache, Scheda madre, Zoccolo (socket), DIMM e SO-DIMM, ECC, Alimentatore, Dissipatore, PCI Express, BIOS, POST, Periferica, HDMI, DisplayPort, USB-C, USB Power Delivery, Thunderbolt, Frequenza di aggiornamento, Toner, Tamburo, PCL, PostScript |
| Windows e gli altri sistemi | Sistema operativo, Kernel, macOS, Linux, Distribuzione Linux, Partizione, GPT, MBR, File system, NTFS, exFAT, FAT32, Permessi, Account amministratore, Modalità provvisoria, Ambiente di ripristino, Registro di sistema, Terminale, Script |
| Telefoni e tablet | Android, iOS, SIM ed eSIM, 4G e LTE, 5G, Cella, Hotspot, GPS, NFC, MDM |
| Fondamenti (le reti dall’inizio) | Client, Server, WAN, Topologia, Modem, Hub, Unicast, Multicast, Anycast, VLSM, OSPF, Metrica, MSS, Jumbo frame, IGMP, Socket di rete |
| Rete cablata | Doppino, UTP, STP (cavo schermato), T568A e T568B, RJ45, Diafonia, Coppia separata, TDR, Tester di rete, Certificatore di cablaggio, Pannello di permutazione, Connettore LC, MPO, SFP, DAC (cavo), ONT, Powerline, Cavo coassiale |
| Wi-Fi e altre reti senza fili | Guadagno d’antenna, dBi, Ponte radio, Bluetooth, Zigbee, Z-Wave, Thread (domotica), Matter |
| Internet, web, posta e cloud | Browser, URL, HTTP, HTML, Cookie, Dominio, Hosting, Motore di ricerca, SMTP, IMAP, POP3, SPF, DKIM, DMARC, PEC, Cloud, SaaS, PaaS, IaaS, Proxy, CDN, Bilanciatore di carico, Sincronizzazione |
| Servizi di rete | AAA, TACACS+, SDN, SD-WAN, SASE, VXLAN, PTP |
| Server, archiviazione e macchine virtuali | RAID, NAS, SAN (archiviazione), iSCSI, NFS, Virtualizzazione, Macchina virtuale, Hypervisor, Container, Istantanea (snapshot) |
| Sicurezza | Malware, Virus, Worm, Trojan, Spyware, Rootkit, Keylogger, Smishing, Vishing, Deepfake, Gestore di password, Passkey, SSO, SAML, OAuth, Impronta (hash), Cifratura simmetrica, Cifratura asimmetrica, DDoS, ARP spoofing, CVSS, Zero-day, Backup, Backup incrementale, Backup differenziale, Sanificazione dei dati |
| Programmi, dati e intelligenza artificiale | Algoritmo, Linguaggio di programmazione, Compilatore, Variabile, Ciclo, API, JSON, CSV, Database, SQL, Chiave primaria, Intelligenza artificiale, Modello linguistico, Allucinazione (IA), Prompt (IA) |
| Il mestiere del tecnico | ESD, Ticket |

## 6. Regole tecniche per aggiungere una guida

### 6.1 La ricetta (provata oggi su una copia: tipi a posto, 1319 prove su 1319)

1. **Articolo:** un oggetto nel file del suo capitolo, `core/src/guides/<capitolo>.ts`.
2. **Capitolo nuovo:** l'identificativo in `ChapterId` (`types.ts`), una riga in `CHAPTERS` e l'elenco in `GUIDES` (`index.ts`). La posizione in `GUIDES` è l'ordine di lettura. Un capitolo
   senza guide fa fallire le prove: capitolo e primo articolo arrivano insieme.
3. **Schema nuovo:** l'identificativo in `DiagramId` (`types.ts`), il componente e la riga in `DIAGRAMS` (`core/src/ui/diagrams.tsx`), e almeno una guida che lo usa.
4. **Glossario:** una riga in `glossario.ts` con `term`, `def` e, se c'è, `guide`.
5. **Numeri scritti a mano da aggiornare:** `README.md:36` e `:405-406`, `windows/LEGGIMI.txt:100` (solo ASCII), `docs/ARCHITETTURA.md:33`. Nell'interfaccia i conteggi si aggiornano da soli.

Esempio completo, che passa tutte le prove (lo schema `unita` è una barra di dieci righe fatta con `Stage` e `Grow`):

```ts
import type { Guide } from './types';

export const basi: Guide[] = [
  {
    id: 'bit-byte-unita',
    chapter: 'basi',
    title: 'Bit, byte, giga e mega',
    summary: 'Le unità con cui si misurano spazio e velocità, e perché un disco da 1 TB ne mostra 931 GB.',
    level: 'base',
    tags: ['bit', 'byte', 'gigabyte', 'megabit', 'tebibyte', 'quanto spazio'],
    blocks: [
      { t: 'p', text: 'Un **bit** è la cosa più piccola che un computer sa scrivere: zero o uno. Otto bit fanno un **byte**, che basta per una lettera dell\'alfabeto inglese. Tutto il resto sono multipli.' },
      { t: 'h', text: 'Lo spazio si conta in byte, la velocità in bit' },
      { t: 'table', head: ['Dove lo leggi', 'Unità', 'Che cosa vuol dire'], rows: [['Disco, file, memoria', 'GB, MB', 'gigabyte e megabyte: miliardi e milioni di byte'], ['Linea Internet, cavo, Wi-Fi', 'Mbit/s, Gbit/s', 'milioni e miliardi di bit al secondo: per avere i byte dividi per 8']], caption: 'La B maiuscola è il byte, la b minuscola è il bit.' },
      { t: 'note', kind: 'tip', title: 'Il conto a mente', text: 'Una linea da 100 Mbit/s scarica al massimo 12,5 MB al secondo: un file da 1 GB in un minuto e venti, se nient\'altro rallenta.' },
      { t: 'diagram', id: 'unita', caption: 'Lo stesso disco detto in due modi: 1000 miliardi di byte sono 1 TB per chi lo vende e 931 GB per Windows, che divide per 1024.' },
      { t: 'p', text: 'Come si misura davvero una linea è in [[velocita-internet]]; che cosa occupa il disco è in [[spazio-disco|come liberare spazio]].' },
    ],
  },
];
```

### 6.2 Campi e blocchi [fonte: `core/src/guides/types.ts`]

| Campo | Obbligatorio | Note |
|---|---|---|
| `id` | sì | minuscole, cifre e trattini; unico e stabile: è usato nei collegamenti e nelle preferenze |
| `chapter`, `title`, `summary`, `level`, `blocks` | sì | `level`: `base`, `intermedio`, `avanzato`; `summary`: una o due frasi |
| `metrics`, `actions` | no | solo chiavi che esistono nel motore; collegano l'articolo ai valori e alle azioni nelle altre pagine |
| `tags` | no per il codice, **sì per noi** | parole della gente, singolare e plurale, errori comuni |

Blocchi: `p` (paragrafo), `h` (titolo), `list`, `table`, `note` (`tip`, `warn`, `clinic`), `code`, `diagram`, `video`. Nel testo: `**grassetto**`, `` `codice` ``, `[[id-guida]]` e
`[[id-guida|testo]]`. Non esistono un campo per le fonti, immagini o collegamenti a Internet.

Schemi disponibili oggi: `osi`, `subnet`, `dhcp`, `channels24`, `roaming`, `vlan`, `clinic`, `netmap`, `lldp`, `intervlan`, `snmp`, `traceroute`, `usbspeed`, `ramtest`, `bootphases`, `printpath`, `memtestusb`.

### 6.3 Le prove che devono passare

| Comando | Che cosa ferma | Durata qui |
|---|---|---|
| `npm run typecheck` | capitoli e schemi sconosciuti, campi mancanti | 16 s |
| `npm test` | tutto quello che segue | 29 s |
| `npm run build` | pacchetto dell'interfaccia e del motore | 21 s |
| `node prove/cielo.cjs gesti` | la pagina vera in Chrome, quattro stelle comprese | 3 min 38 s |

Nelle prove (`core/test/guides.test.ts`, `video.test.ts`, `narrazione.test.ts`, `tools.test.ts`):

- identificativi unici, ogni capitolo con almeno una guida, collegamenti verso guide che esistono e mai verso sé stessa;
- misure e azioni che esistono nel motore; ogni misura spiegata in almeno una guida;
- tabelle con righe lunghe come l'intestazione; niente grassetto o codice lasciati aperti;
- glossario senza doppioni (accenti e maiuscole non contano), con riferimenti validi e almeno 100 voci;
- schemi: didascalia da 31 a 320 caratteri, stesso schema in due guide al massimo e mai due volte nella stessa, nessuno schema inutilizzato; il disegno ha `role="img"`, una descrizione di
  più di 60 caratteri ed è largo 640 unità. `clinic` è già in due guide;
- ricerca: alcune parole devono continuare a dare per prima la guida giusta (`qualita servizio`, `DICOM`, `SNMP`, `kerberos`…). Con i 124 titoli proposti passa **[prova]**;
- un testo come «Internet > …» o «Computer > …» deve essere una pagina vera di Polaris, a meno che prima ci sia «Impostazioni > »;
- molte frasi delle guide di oggi sono fissate da altre prove (avvio automatico, certificati, driver, manutenzione, protezione, velocità, Wi-Fi, Windows 11, MEGA): si aggiunge, non si riformula;
- videoguide: ogni frase ha la sua registrazione. Non si cambia una parola senza rifare l'audio.

**Errori provati uno per uno [prova]:** le prove fermano collegamento inesistente, riga di tabella corta, didascalia corta, schema inutilizzato, grassetto aperto, falso percorso di Polaris, misura
inesistente. **Non fermano:** `**grassetto**` dentro un titolo `h`, nell'intestazione o nella didascalia di una tabella, in quella di uno schema o in una voce del glossario (si vedrebbero gli asterischi);
due colonne con la stessa intestazione. Conviene aggiungere queste due regole alle prove insieme al primo capitolo: sono poche righe.

### 6.4 Quanto pesa

| Cosa | Oggi | Con 210 articoli | Come |
|---|---|---|---|
| File dell'interfaccia (`index-*.js`) | 2,57 MB (0,86 compresso) | 3,22 MB (1,06) | **[prova]** con 124 articoli finti, 96.475 parole |
| Schemi nuovi | | +0,11 MB (0,035) | **[stima]** 38 × 3,0 KB |
| Glossario nuovo | | +0,04 MB (0,012) | **[stima]** 198 voci come quelle di oggi |
| `Polaris.exe` e `polaris-cli.exe` | 30,1 MB ciascuno | circa 30,9 | **[stima]** contengono l'interfaccia tutti e due (`assets.go:11`) |
| Pacchetto zip | 28,6 MB | circa 29,1 | **[stima]** |

- Non c'è un limite scritto: «Il bundle dell'interfaccia resta un unico file per scelta» (`docs/PIANO.md:25`). Vite avvisa oltre 1.700 KB, soglia già superata (`vite.config.ts:10`): è un avviso, non un errore.
- L'unico limite che fa fallire le prove è l'audio delle videoguide: meno di 6.000.000 di byte (`narrazione.test.ts:80`). Oggi sono 2.790.109: c'è posto per circa dieci videoguide come quelle di oggi **[stima]**.
- Apertura della pagina Guida in Chrome, con il processore rallentato quattro volte: da circa 0,45 a circa 0,85 secondi; la ricerca resta intorno a 0,2 **[prova]**, tre misure ciascuna, su questo
  computer e non su un telefono.
- Ogni parola scritta adesso andrà tradotta nella 0.17.0 («Lingua inglese per interfaccia e guide», `docs/PIANO.md:21`).

### 6.5 La pagina Guida: che cosa cambia e che cosa no

**Non cambia** la prima schermata: `quadroGuida` (`core/src/ui/cielo/stelle-altre.ts:178`) prende «Una misura sola detta in quattro modi: quella che sta peggio tra quelle con una scala» e la mette nelle quattro
stelle Laboratorio, Tecnico, Ufficio e Cliente. Sotto c'è un foglio solo, «Tutte le guide» (`fogli.tsx:135`). Capitoli e articoli non entrano nella costellazione.

**Va cambiata** la biblioteca (`LibraryHome`, `core/src/ui/guides.tsx:245-315`), che disegna tutte le schede di tutti i capitoli:

| Schermo | Oggi, 86 guide | 210 articoli | 210 articoli, capitoli chiusi |
|---|---|---|---|
| PC, 1280×800 | 12,6 schermate | 24,5 | 6,8 |
| Telefono, 390×844 | 24,4 schermate | 49,3 | 8,5 (di cui 1,8 per la prima schermata a stelle; 6,7 chiudendo anche le videoguide) |

Tutti valori misurati **[prova]**. La modifica più piccola: ogni capitolo dentro un `<details>` del browser, con il numero di articoli e di quelli letti nel titolo; un filtro «base / tecnico»; i quattro percorsi al posto dei cinque
pulsanti. Niente schede nuove, niente stelle nuove.

### 6.6 Sul telefono

- Il progetto Android (`docs/ANDROID.md:8-11`, «progettato, non ancora realizzato») carica la stessa interfaccia da una pagina web interna: «L'interfaccia non cambia di una riga.» In questo caso la Guida è già dentro l'app.
- Se si scegliesse un'app senza pagina web, i dati sono puri: esportati in JSON e riletti sono identici, 561 KB (184 compressi) **[prova]**; con l'indice nuovo circa 1,4 MB **[stima]**. Andrebbero però ridisegnati i 55 schemi, che sono
  codice dell'interfaccia: è un motivo per restare sulla pagina web.
- Le parti che parlano di Windows restano utili sul telefono; dove serve si aggiunge «sul PC».

## 7. Come organizzare la scrittura

### 7.1 I ruoli [proposta]

| Chi | Quanti | Che cosa fa | Che cosa non tocca |
|---|---|---|---|
| Scrittore | uno per capitolo | il file del capitolo, il registro delle fonti, l'elenco di schemi e voci che gli servono | i file comuni e gli altri capitoli |
| Controllore | uno ogni due scrittori, mai l'autore | riapre ogni fonte, prova ogni comando, segna giusto, sbagliato o non trovato | il testo: propone, non riscrive |
| Chi unisce | uno solo | `types.ts`, `index.ts`, `glossario.ts`, schemi, pagina, prove, numeri nei documenti | i contenuti |
| Lettore | uno, non tecnico | legge gli articoli base e risponde a tre domande senza riguardare | |

Scrittori, controllori e chi unisce possono essere aiutanti di IA; il lettore no. **Consiglio di andare a tappe** (7.2), con 1-4 scrittori alla volta: ogni tappa si vede, si corregge il tiro, e la regola «una cosa alla volta» è
rispettata. Se invece si facesse tutto insieme servirebbero 7 scrittori, 3 o 4 controllori e 1 che unisce, con questi blocchi (tra 11.000 e 16.500 parole l'uno):

| Blocco | Capitoli | Articoli | Parole |
|---|---|---|---|
| 1 | Le basi dell’informatica; Programmi, dati e intelligenza artificiale; Usare STARNET Polaris | 20 nuovi, 1 da ampliare | 13.380 |
| 2 | Dentro il computer; Il computer; Il mestiere del tecnico | 22 nuovi, 3 da ampliare | 16.300 |
| 3 | Windows e gli altri sistemi; Servizi di rete | 15 nuovi, 5 da ampliare | 13.400 |
| 4 | Internet, web, posta e cloud; Telefoni e tablet | 21 nuovi | 14.850 |
| 5 | Sicurezza | 13 nuovi, 3 da ampliare | 11.050 |
| 6 | Fondamenti (le reti dall’inizio); Rete cablata | 15 nuovi, 8 da ampliare | 13.840 |
| 7 | Wi-Fi e altre reti senza fili; Server, archiviazione e macchine virtuali; Diagnosi | 18 nuovi, 3 da ampliare | 14.050 |

Per evitare che gli schemi, tutti in un file solo, diventino il collo di bottiglia: un file per capitolo (`core/src/ui/schemi/<capitolo>.tsx`) che usa gli aiuti di `diagrams.tsx`.

### 7.2 Le tappe

| Tappa | Che cosa | Articoli | Parole | Che cosa si vede alla fine | Scrittori + controllori + chi unisce |
|---|---|---|---|---|---|
| 0 | Date di Windows giuste; capitoli che si aprono al tocco, filtro base/tecnico; due regole in più nelle prove | - | - | la Guida di oggi già più comoda sul telefono | 1 + 1 |
| 1 | Prova generale: «Le basi dell’informatica», percorsi di lettura al posto dei cinque pulsanti, domande frequenti | 12 nuovi, 1 da ampliare | 7.130 | il primo capitolo da leggere, su PC e telefono; il ritmo vero | 1 + 1 + 1 |
| 2 | Per il cliente: Internet, web, posta e cloud; Telefoni e tablet | 21 nuovi | 14.850 | le parole di tutti i giorni trovano risposta | 2 + 1 + 1 |
| 3 | Difendersi e capire i guasti: Sicurezza; Diagnosi | 19 nuovi, 5 da ampliare | 15.850 | truffe, password, «Internet non va», «il PC non parte» | 2 + 1 + 1 |
| 4 | Il PC da tecnico: Dentro il computer; Windows e gli altri sistemi; Il computer | 27 nuovi, 3 da ampliare | 21.400 | montare, installare, ripristinare | 2 + 1 + 1 |
| 5 | Le reti da tecnico: Fondamenti; Rete cablata; Wi-Fi | 19 nuovi, 9 da ampliare | 17.090 | cavi, tester, sottoreti; accompagna il tester dei cavi | 3 + 1-2 + 1 |
| 6 | Studi e aziende: Servizi; Server; Programmi e dati; Mestiere | 24 nuovi, 5 da ampliare | 19.150 | server, RAID, database, intelligenza artificiale, rapporto col cliente | 4 + 1-2 + 1 |
| con l’app | L’app sul telefono; Misurare il Wi-Fi con il telefono | 2 nuovi | 1.400 | il manuale dell’app, quando l’app esiste | 1 + 1 + 1 |

- **Tappa 1 è la prova generale:** dà il ritmo vero (tempo per articolo, errori trovati per articolo, gusto del committente). Prima di allora ogni previsione di tempo sarebbe inventata.
- Dentro una tappa, **un capitolo è un'attività** da proporre e consegnare da sola, con le foto delle pagine nuove su PC e telefono.
- Gli identificativi di tutti gli articoli sono quelli del capitolo 5: chi scrive può già sapere a chi rimandare. Il collegamento si scrive però solo quando l'altro articolo esiste, altrimenti le prove falliscono.
- La tappa 5 si può anticipare se arriva prima il tester dei cavi: `guasti-del-cavo` e `tester-cavi` ne sono il libretto di istruzioni.

### 7.3 Come si controllano i fatti

1. **Registro delle fonti**, fuori dal programma: un file per capitolo (per esempio `docs/guida-fonti/<capitolo>.md`), una riga per ogni numero, data, nome di menu o comando: affermazione, indirizzo, frase copiata, data di lettura.
2. **Niente fonte, niente numero.** Se la fonte non c'è, la frase si toglie o si scrive senza cifre.
3. **Solo fonti primarie** per numeri e procedure (elenco al 7.4). Enciclopedie, forum e risposte di IA servono per orientarsi, non per citare.
4. **Il controllore riapre le pagine**, non rilegge il registro. Un quinto delle righe lo ricontrolla anche chi unisce.
5. **Dati che scadono in un posto solo.** Le date di Windows stanno già nel motore e la guida le prende da lì: è il modello giusto, ma nessuno le aveva rilette. A ogni versione si riaprono le pagine ufficiali delle date (Windows, ESU,
   durata dei certificati, versioni degli standard) e si scrive «verificato il» nel registro.
6. **Comandi e menu su un Windows vero in italiano**, 10 e 11. `CLAUDE.md` dice che un Windows in italiano non è mai stato provato: fino ad allora i nomi si prendono dalle pagine italiane di Microsoft.
7. **ChatGPT e Gemini come avvocati del diavolo:** ricevono l'articolo e cercano errori, passaggi oscuri, cose che mancano. Ogni obiezione si verifica sulla fonte. Mai dati del committente o dei clienti.
8. **Leggibilità misurata:** indice Gulpease 60 o più per i base, 50 o più per i tecnici (lo script c'è già nella cartella di lavoro, sono venti righe).

### 7.4 Fonti da usare, area per area

Pagine aperte oggi con esito positivo, tranne dove indicato.

| Area | Fonte |
|---|---|
| Windows | [supporto in italiano](https://support.microsoft.com/it-it/windows), [documentazione](https://learn.microsoft.com/it-it/windows/), [versioni e date](https://learn.microsoft.com/en-us/windows/release-health/windows11-release-information) |
| macOS e iPhone | support.apple.com/it-it: aperto una volta, poi ha risposto «troppe richieste» (429). Da leggere a mano, senza insistere |
| Android | [guida di Google](https://support.google.com/android/?hl=it), [documentazione](https://developer.android.com/) |
| Linux | [kernel](https://docs.kernel.org/), [Debian in italiano](https://www.debian.org/doc/index.it.html) |
| Protocolli di rete | [RFC Editor](https://www.rfc-editor.org/), [porte registrate (IANA)](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml) |
| Ethernet e cavi | [IEEE 802.3](https://www.ieee802.org/3/), [Fluke Networks](https://www.flukenetworks.com/knowledge-base) (produttore di strumenti) |
| Wi-Fi, Bluetooth, domotica | [Wi-Fi Alliance](https://www.wi-fi.org/), [Bluetooth SIG](https://www.bluetooth.com/learn-about-bluetooth/tech-overview/), [Matter](https://csa-iot.org/all-solutions/matter/) |
| Porte e connettori | [USB-IF, ricarica](https://www.usb.org/usb-charger-pd), [HDMI](https://www.hdmi.org/), [DisplayPort](https://www.displayport.org/) |
| Web | [MDN](https://developer.mozilla.org/it/docs/Web) |
| Password, cancellazione dei dati, incidenti | NIST [SP 800-63B-4](https://csrc.nist.gov/pubs/sp/800/63/b/4/final) (luglio 2025), [SP 800-88 Rev. 2](https://csrc.nist.gov/pubs/sp/800/88/r2/final) (settembre 2025), [SP 800-61 Rev. 3](https://csrc.nist.gov/pubs/sp/800/61/r3/final) (aprile 2025); [FIDO, passkey](https://fidoalliance.org/passkeys/) |
| Truffe e sicurezza in Italia | [Polizia Postale](https://www.commissariatodips.it/), [ACN](https://www.acn.gov.it/), [Garante privacy](https://www.garanteprivacy.it/) |
| Linea Internet | [AGCOM](https://www.agcom.it/) |
| Intelligenza artificiale | [OWASP GenAI](https://genai.owasp.org/) |
| Database e programmazione | [SQLite](https://www.sqlite.org/lang.html), [Python in italiano](https://docs.python.org/it/3/) |

**Documenti sostituiti di recente**, facili da citare per errore (letti sul RFC Editor):

| Argomento | Non usare più | Vale |
|---|---|---|
| DMARC (posta) | RFC 7489 | RFC 9989, 9990 e 9991, maggio 2026 |
| TLS 1.3 | RFC 8446 | RFC 9846, luglio 2026 |
| DHCPv6 | RFC 8415 | RFC 9915, gennaio 2026 |
| IGMPv3 | RFC 3376 | RFC 9776, marzo 2025 |
| VRRPv3 | RFC 5798 | RFC 9568, maggio 2024 |

Non si aprono da qui: jedec.org (403) e la raccolta documenti di usb.org (404).

### 7.5 Lista di controllo per chi scrive

1. Prima frase: a che cosa serve, con un esempio di casa o d'ufficio. Una idea per paragrafo, frasi brevi, ogni sigla sciolta la prima volta.
2. Dove c'è, il collegamento a una misura di Polaris (`metrics`) e a due o quattro altri articoli.
3. Una sezione «Se non funziona» o «Errori tipici»; negli articoli base, in fondo, «Per il tecnico».
4. Niente norme, prezzi, classifiche, marchi non necessari. Avvisi chiari dove si può fare un danno: corrente, batterie, dati, comandi.
5. Titoli senza grassetto; colonne con nomi diversi; didascalie da 31 a 320 caratteri; niente «Internet > …» se non è una pagina di Polaris.
6. `tags` con le parole della gente. Voci di glossario per ogni sigla nuova.
7. Registro delle fonti completo prima di consegnare; poi `npm run typecheck`, `npm test`, `npm run build`.

## 8. I fatti in una tabella

| Fatto | Fonte | Frase copiata | Certezza |
|---|---|---|---|
| Per i privati gli aggiornamenti ESU di Windows 10 arrivano fino al 12 ottobre 2027 e ci si può ancora iscrivere. | https://www.microsoft.com/it-it/windows/extended-security-updates | «Puoi iscriverti al programma ESU in qualsiasi momento fino al suo termine il 12 ottobre 2027.» | fonte primaria |
| Polaris usa ancora la vecchia data (13 ottobre 2026), nel motore e quindi nella guida: su Windows 10 Home il giudizio è «critico». | repository, commit 587098b, core/src/engine/pc.ts:67 | «export const WIN10_ESU_CONSUMER = '2026-10-13';» | fonte primaria |
| Windows 11 26H2 (build 26300) è uscito il 29/9/2026 e riceve aggiornamenti fino al 10/10/2028 (Home, Pro) e al 9/10/2029 (Enterprise, Education). Polaris non lo conosce. | https://learn.microsoft.com/en-us/windows/release-health/windows11-release-information | «26H2 General Availability Channel 2026-09-29 2028-10-10 2029-10-09» | fonte primaria |
| Windows 11 26H1 (build 28000) è solo per PC nuovi; date 14/3/2028 e 13/3/2029. Polaris non lo conosce. | https://learn.microsoft.com/en-us/windows/release-health/windows11-release-information | «Windows 11, version 26H1 is scoped to support new devices that started coming to market in early 2026» | fonte primaria |
| Oggi le guide sono 86 in dieci capitoli, con un glossario di 251 voci (62.876 parole nei testi, contate da me). | repository, commit 587098b, README.md:405 | «86 guide in dieci capitoli» | fonte primaria |
| Una guida è un dato (blocchi tipizzati), pensato anche per Android ed ESP32: si aggiunge senza toccare l’interfaccia. | repository, commit 587098b, core/src/guides/types.ts:3 | «Le guide sono dati, non pagine» | fonte primaria |
| Le quattro stelle della pagina Guida mostrano una misura dell’analisi in quattro modi: non dipendono da capitoli e articoli. | repository, commit 587098b, core/src/ui/cielo/stelle-altre.ts:178 | «Una misura sola detta in quattro modi: quella che sta peggio tra quelle con una scala.» | fonte primaria |
| Tutte le guide stanno in un foglio solo, sotto le stelle. | repository, commit 587098b, core/src/ui/cielo/fogli.tsx:135 | «guide: [{ id: 'guida', titolo: 'Tutte le guide', C: GuideView }]» | fonte primaria |
| La biblioteca disegna insieme le schede di tutti i capitoli: su uno schermo da telefono 24,4 schermate oggi, 49,3 con 210 articoli, 8,5 con i capitoli chiusi (misure mie). | repository, commit 587098b, core/src/ui/guides.tsx:299 | «{CHAPTERS.map((c, i) => (» | fonte primaria |
| Non c’è un limite di peso per l’interfaccia. Con 124 articoli finti il file passa da 2,57 a 3,22 MB (prova mia). | repository, commit 587098b, docs/PIANO.md:25 | «Il bundle dell'interfaccia resta un unico file per scelta» | fonte primaria |
| L’unico limite di peso che fa fallire le prove è l’audio delle videoguide: meno di 6 MB; oggi 2,79. | repository, commit 587098b, core/test/narrazione.test.ts:80 | «expect(totale).toBeLessThan(6_000_000);» | fonte primaria |
| Uno schema può stare in due guide al massimo; la didascalia va da 31 a 320 caratteri. | repository, commit 587098b, core/test/guides.test.ts:224 | «toBeLessThanOrEqual(2)» | fonte primaria |
| Per il telefono il progetto prevede di caricare la stessa interfaccia, quindi la Guida arriva già pronta (non ancora realizzato). | repository, commit 587098b, docs/ANDROID.md:11 | «L'interfaccia non cambia di una riga.» | fonte primaria |
| Nella 0.17.0 interfaccia e guide andranno tradotte in inglese: ogni parola nuova pesa due volte. | repository, commit 587098b, docs/PIANO.md:21 | «**Lingua inglese** per interfaccia e guide» | fonte primaria |
| Quello che si aggiunge a Polaris segue il disegno a stelle; gli schemi delle guide di oggi usano invece riquadri: per i nuovi serve una decisione. | repository, commit 587098b, CLAUDE.md:245 | «polvere di stelle, niente riquadri, ombre, esagoni o coni» | fonte primaria |
| CompTIA Tech+ (FC0-U71) è l’elenco più adatto a chi parte da zero; comprende programmazione, dati e intelligenza artificiale. Oggi le guide toccano 17 obiettivi su 31 (attribuzione mia). | https://lecbyo.files.cmp.optimizely.com/download/1e77e02ebef111efbcf946d2fe8fe33a | «Identify common uses of artificial intelligence (AI).» | fonte primaria |
| CompTIA A+ Core 2 (220-1202) chiede anche le basi dell’intelligenza artificiale, assenti nelle guide di oggi. | https://lecbyo.files.cmp.optimizely.com/download/cefedfb2b8a511ef809306d06d323538 | «Explain basic concepts related to artificial intelligence (AI).» | fonte primaria |
| La versione corrente di Security+ è SY0-801 (V8), in vigore da novembre 2026. | https://www.comptia.org/en/certifications/security/v8/ | «Launch date: November 17, 2026» | fonte primaria |
| La versione corrente di Network+ è N10-009; le guide di oggi toccano 24 obiettivi su 25 (attribuzione mia). | https://www.comptia.org/en-eu/certifications/network/ | «Launch date: June 20, 2024» | fonte primaria |
| ICDL Computer & Online Essentials è l’elenco per l’utente comune: le guide di oggi toccano 7 voci su 20 (attribuzione mia). | https://icdl.org/workforce/computer-online-essentials-icdl-core/ | «covers the main concepts and skills needed for using computers and devices, file and application management» | fonte primaria |
| Un testo con indice Gulpease sotto 60 è difficile per chi ha la licenza media: ci stanno 24 guide base su 30 (calcolo mio). | https://it.wikipedia.org/wiki/Indice_Gulpease | «inferiore a 60 sono difficili da leggere per chi ha la licenza media» | fonte secondaria |
| Alcuni standard da citare sono cambiati nel 2026: per DMARC valgono le RFC 9989-9991, per TLS 1.3 la 9846, per DHCPv6 la 9915. | https://www.rfc-editor.org/rfc/rfc7489.json | «RFC9989» | fonte primaria |
| La ricetta per capitolo, articolo e schema nuovi funziona: su una copia tutte le prove passano (1319 su 1319) e la pagina resta a quattro stelle. | prova mia su una copia del repository: npm test; node core/prove/cielo.cjs gesti | esito: gesti: 204 prove a posto | fonte primaria |
| Peso finale stimato dell’interfaccia: circa 3,4 MB; ogni eseguibile cresce di circa 0,8 MB su 30. | stima mia da articoli finti, schemi e glossario di oggi | esito: 3222564 byte con 210 articoli | supposizione |

## 9. Che cosa è supposizione, non fatto

- L'indice, i titoli, le parole previste, l'ordine delle tappe e il numero di persone sono proposte mie.
- «Toccato», «accennato» e «assente» sono giudizi miei, aiutati da una ricerca di parole.
- I pesi di eseguibili, zip, schemi e glossario sono stime ricavate dai valori di oggi.
- Che sul telefono la Guida arrivi con la stessa interfaccia è scritto in un progetto non ancora realizzato: dipende dalla scelta dell'app.
- Che gli articoli brevi, con capitoli chiusi, piacciano al committente e ai clienti: da vedere sulla tappa 1.

## 10. Limiti e cose non verificate

- **Copia del repository:** letta quella nell'ambiente cloud. Sul PC ho confrontato in sola lettura il numero di righe dei 16 file delle guide (uguale) e la riga della data ESU (uguale), non il contenuto parola per parola. Durante la ricerca sono
  arrivati commit nuovi: fino a `1961003` nessuno tocca le guide o la loro pagina, e la data ESU sbagliata c'è ancora.
- **Contenuto delle guide di oggi:** ho verificato sulle fonti solo le date di Windows. Gli altri fatti delle 86 guide non sono stati ricontrollati. Trasferimento dati e parte del capitolo «Il computer» sono stati letti in fretta.
- **Certificati:** le durate massime scritte in `certificati-servizi-interni` (con scadenze a marzo 2027 e 2029) sono dati che invecchiano; non le ho riverificate.
- **Network+:** la pagina ufficiale conferma aree e pesi; gli obiettivi completi vengono da una copia ospitata da un centro corsi.
- **Commit successivi:** se le guide cambiano dopo oggi, i conteggi vanno rifatti (gli script sono nella cartella di lavoro).
- **Prove su telefono vero:** nessuna. Le misure sono in Chrome su Linux, con uno schermo della grandezza di un telefono.
- **Collaudo completo in Chrome:** ho lanciato solo la parte dei gesti (204 prove), sulla copia con gli articoli finti. Non ho provato su Windows né con WebView2.
- **Testi finti:** le misure di peso e lunghezza usano frasi prese dalle guide di oggi; con i testi veri i valori cambieranno di poco.
- **Schemi e disegno a stelle:** la regola del progetto dice che quello che si aggiunge segue il disegno nuovo («niente riquadri, ombre, esagoni o coni»), ma i 17 schemi di oggi usano riquadri. Per i nuovi serve una decisione.

## Appendice: obiettivo per obiettivo

Il nome è un riassunto mio; il testo ufficiale si trova nel documento allo stesso numero. «Oggi» = guide esistenti che lo toccano; «con la proposta» = quello che si aggiunge.

### Tech+ FC0-U71

| N. | Obiettivo | Oggi | Con la proposta |
|---|---|---|---|
| 1.1 | come lavora un computer | pc-come-funziona | che-cos-e-un-computer |
| 1.2 | sistemi di numerazione | **manca** | binario-esadecimale |
| 1.3 | unità di misura | **manca** | bit-byte-unita |
| 1.4 | metodo di diagnosi | pc-lento-metodo, metodo-diagnosi | - |
| 2.1 | tipi di dispositivi | **manca** | che-cos-e-un-computer, scegliere-un-pc, telefono-come-funziona, casa-connessa, che-cos-e-un-server |
| 2.2 | componenti interni | pc-come-funziona, memoria-processore, scheda-tecnica | scheda-madre, processore, scegliere-un-pc |
| 2.3 | memorie e dischi | dischi-hdd-ssd | ram-moduli, nas-e-san |
| 2.4 | collegare periferiche | dispositivi-driver, stampanti | periferiche, gruppi-di-continuita |
| 2.5 | porte e connettori | dispositivi-driver | scheda-video-monitor, porte-e-cavi, intestare-un-cavo, tester-cavi, fibra-connettori, bluetooth-nfc |
| 2.6 | virtualizzazione e cloud | **manca** | cloud-modelli, macchine-virtuali |
| 2.7 | tipi di collegamento a Internet | connettivita-internet | reti-mobili |
| 2.8 | basi delle reti | come-funziona-una-rete, indirizzi-ip-subnet, mac-arp-switch, dns, tcp-udp-porte | parole-che-confondono, tipi-di-rete, apparati-di-rete, che-cos-e-internet, viaggio-pagina-web |
| 2.9 | piccola rete Wi-Fi | wifi-come-funziona, wifi-segnale-snr, wifi-bande-canali, wifi-standard | - |
| 3.1 | parti di un sistema operativo | pc-come-funziona | file-cartelle-estensioni, sistema-operativo, file-system-partizioni |
| 3.2 | a che cosa serve un sistema operativo | pc-come-funziona | sistema-operativo |
| 3.3 | programmi: scopo e uso | **manca** | programmi-e-licenze, posta-come-funziona, lavorare-insieme-online, dati-e-fogli, assistenza-a-distanza |
| 3.4 | browser | **manca** | browser |
| 3.5 | usi dell’IA | **manca** | intelligenza-artificiale |
| 4.1 | categorie di linguaggi | **manca** | come-nasce-un-programma, primo-script |
| 4.2 | tipi di dato | **manca** | logica-di-programmazione |
| 4.3 | concetti di programmazione | **manca** | logica-di-programmazione |
| 4.4 | organizzare un programma | **manca** | logica-di-programmazione |
| 5.1 | valore dei dati | **manca** | dati-e-fogli |
| 5.2 | che cos’è un database | **manca** | database-basi |
| 5.3 | strutture di database | **manca** | database-basi |
| 5.4 | copie di sicurezza | protezione-dati-accessi, trasferimento-copia, backup-continuita | trasferimento-ritorno |
| 6.1 | concetti di sicurezza | sicurezza-principi, privacy-normativa-sanita | utenti-permessi, privacy-online |
| 6.2 | proteggere i dispositivi | aggiornamenti-sicurezza-pc, antivirus-defender, minacce-comuni | programmi-e-licenze, truffe-online, navigare-sicuri, privacy-online |
| 6.3 | password | credenziali-aggiornamenti | password-e-passkey |
| 6.4 | usi della cifratura | protezione-dati-accessi, certificati-servizi-interni | crittografia-basi |
| 6.5 | sicurezza di una piccola rete Wi-Fi | wifi-sicurezza | router-di-casa |

### A+ 220-1201

| N. | Obiettivo | Oggi | Con la proposta |
|---|---|---|---|
| 1.1 | parti dei dispositivi mobili | batteria-alimentazione | portatili, telefono-guasti |
| 1.2 | accessori e collegamenti dei mobili | **manca** | porte-e-cavi, portatili, bluetooth-nfc, audio-e-riunioni |
| 1.3 | rete e app dei mobili | **manca** | telefono-come-funziona, reti-mobili, android-iphone-impostazioni, telefono-non-naviga, telefoni-in-azienda, bluetooth-nfc |
| 2.1 | porte TCP e UDP | tcp-udp-porte | http-codici, posta-come-funziona |
| 2.2 | tecnologie senza fili | wifi-come-funziona, wifi-bande-canali, wifi-standard, wifi-interferenze | bluetooth-nfc |
| 2.3 | servizi dei server | ntp-syslog-snmp, voip-telefonia, stampa-di-rete, servizi-directory | casa-connessa, domini-e-hosting, proxy-cdn-bilanciatori, radius-802-1x, che-cos-e-un-server |
| 2.4 | DNS, DHCP, VLAN e VPN | dhcp, dns, switch-vlan, vpn-accesso-remoto | posta-autenticazione |
| 2.5 | apparati di rete | mac-arp-switch, poe, firewall | apparati-di-rete, armadio-e-permutazione |
| 2.6 | rete di casa e piccolo ufficio | indirizzi-ip-subnet, gateway-routing-nat, ipv6 | calcolare-sottoreti, router-di-casa |
| 2.7 | collegamenti a Internet e tipi di rete | connettivita-internet | reti-mobili, tipi-di-rete, senza-cavo-di-rete, nas-e-san |
| 2.8 | attrezzi per le reti | wifi-in-diretta, wifi-stanza-per-stanza | intestare-un-cavo, tester-cavi, armadio-e-permutazione, wifi-con-il-telefono, strumenti-di-rete, borsa-del-tecnico |
| 3.1 | schermi | **manca** | scheda-video-monitor |
| 3.2 | cavi e connettori | ethernet-cavi | porte-e-cavi, cavi-e-schermature, t568-connettori, fibra-connettori |
| 3.3 | RAM | scheda-tecnica | ram-moduli |
| 3.4 | dischi e archiviazione | dischi-hdd-ssd, salute-dischi-smart | raid |
| 3.5 | schede madri, processori, schede aggiuntive | pc-come-funziona, scheda-tecnica, sensori | scheda-madre, processore, raffreddamento, scheda-video-monitor, bios-uefi, montare-un-pc |
| 3.6 | alimentatore | **manca** | alimentatore, montare-un-pc |
| 3.7 | installare stampanti | stampanti, stampa-di-rete | stampanti-tecnologie |
| 3.8 | manutenzione delle stampanti | **manca** | stampanti-tecnologie, stampanti-difetti |
| 4.1 | virtualizzazione | **manca** | macchine-virtuali, container |
| 4.2 | cloud | **manca** | cloud-modelli |
| 5.1 | guasti di scheda madre, RAM, processore, corrente | sensori, registro-eventi, minidump-schermate-blu, manutenzione-windows, batteria-alimentazione | pc-non-parte |
| 5.2 | guasti di dischi e RAID | salute-dischi-smart | raid, pc-non-parte |
| 5.3 | guasti di schermi e proiettori | **manca** | schermo-problemi |
| 5.4 | guasti dei dispositivi mobili | **manca** | telefono-guasti |
| 5.5 | guasti di rete | latenza-perdite-jitter-banda, wifi-interferenze, voip-telefonia, problemi-tipici, velocita-internet | guasti-del-cavo, internet-non-va, rete-lenta |
| 5.6 | guasti delle stampanti | stampanti, stampa-di-rete | stampanti-difetti |

### A+ 220-1202

| N. | Obiettivo | Oggi | Con la proposta |
|---|---|---|---|
| 1.1 | tipi di sistemi operativi | aggiornamenti-sicurezza-pc | sistema-operativo, windows-edizioni, file-system-partizioni, android-iphone-impostazioni |
| 1.2 | installare e aggiornare un sistema | requisiti-windows-11 | file-system-partizioni, installare-windows, ripristinare-windows |
| 1.3 | edizioni di Windows | requisiti-windows-11, aggiornamenti-sicurezza-pc | windows-edizioni |
| 1.4 | strumenti di Windows | strumenti-avanzati, memoria-processore, avvio-processi, avvio-automatico, registro-eventi, dispositivi-driver | strumenti-di-sistema, registro-servizi-criteri |
| 1.5 | comandi di Windows | manutenzione-windows, strumenti-windows | prompt-powershell |
| 1.6 | impostazioni di Windows | batteria-alimentazione | impostazioni-windows |
| 1.7 | rete in Windows | servizi-directory, strumenti-windows | impostazioni-windows, proxy-cdn-bilanciatori, condividere-cartelle, internet-non-va |
| 1.8 | macOS | **manca** | macos |
| 1.9 | Linux | **manca** | linux |
| 1.10 | installare programmi | **manca** | programmi-problemi |
| 1.11 | strumenti d’ufficio nel cloud | trasferimento-mega | file-nel-cloud, lavorare-insieme-online |
| 2.1 | misure di sicurezza | sicurezza-principi, credenziali-aggiornamenti | telefoni-in-azienda, accesso-unico, sicurezza-fisica |
| 2.2 | sicurezza di Windows | antivirus-defender, protezione-dati-accessi, firewall, servizi-directory | utenti-permessi, registro-servizi-criteri, condividere-cartelle |
| 2.3 | sicurezza del Wi-Fi | wifi-sicurezza | radius-802-1x |
| 2.4 | tipi di malware e difese | antivirus-defender, minacce-comuni | malware-tipi |
| 2.5 | inganni, minacce, vulnerabilità | minacce-comuni | truffe-online, attacchi-di-rete |
| 2.6 | rimuovere il malware | antivirus-defender | rimuovere-malware |
| 2.7 | rendere robusta una postazione | protezione-dati-accessi, credenziali-aggiornamenti | bios-uefi, password-e-passkey, crittografia-basi, indurire-gli-apparati |
| 2.8 | sicurezza dei dispositivi mobili | **manca** | telefono-sicuro, telefono-copia-e-cambio, telefoni-in-azienda |
| 2.9 | distruzione dei dati | **manca** | cancellare-i-dati |
| 2.10 | sicurezza della rete di casa e ufficio | gateway-routing-nat, wifi-sicurezza | router-di-casa |
| 2.11 | sicurezza del browser | **manca** | browser, navigare-sicuri |
| 3.1 | problemi di Windows | spazio-disco, registro-eventi, minidump-schermate-blu, dispositivi-driver, avvio-affidabilita, manutenzione-windows, pc-lento-metodo | ripristinare-windows, programmi-problemi, pc-non-parte |
| 3.2 | problemi di sistemi e app mobili | **manca** | android-iphone-impostazioni, telefono-non-naviga |
| 3.3 | problemi di sicurezza dei mobili | **manca** | telefono-sicuro |
| 3.4 | problemi di sicurezza del PC | processi-firme, avvio-automatico, antivirus-defender | browser, rimuovere-malware |
| 4.1 | documentazione e richieste | inventario-documentazione | richieste-e-rapporti, riparare-o-sostituire |
| 4.2 | gestione delle modifiche | inventario-documentazione | cambiare-senza-rompere |
| 4.3 | copie e ripristino | trasferimento-copia, trasferimento-ritorno, trasferimento-mega, backup-continuita | intervento-dal-cliente |
| 4.4 | sicurezza sul lavoro | **manca** | lavorare-dentro-un-pc |
| 4.5 | ambiente e locali | continuita-servizi-critici | energia-e-smaltimento, raffreddamento, gruppi-di-continuita |
| 4.6 | contenuti, privacy, licenze | privacy-normativa-sanita | programmi-e-licenze, incidente-primi-passi |
| 4.7 | comunicazione e professionalità | **manca** | intervento-dal-cliente, spiegare-al-cliente |
| 4.8 | basi degli script | **manca** | primo-script |
| 4.9 | accesso remoto | vpn-accesso-remoto | assistenza-a-distanza |
| 4.10 | concetti di IA | **manca** | intelligenza-artificiale, ia-nel-lavoro-tecnico |

### Network+ N10-009

| N. | Obiettivo | Oggi | Con la proposta |
|---|---|---|---|
| 1.1 | modello OSI | come-funziona-una-rete | - |
| 1.2 | apparati, applicazioni, funzioni | firewall, qos | apparati-di-rete, proxy-cdn-bilanciatori, nas-e-san |
| 1.3 | cloud e collegamenti | **manca** | cloud-modelli |
| 1.4 | porte, protocolli, tipi di traffico | tcp-udp-porte | tipi-di-traffico |
| 1.5 | cavi, fibra, ricetrasmettitori | ethernet-cavi | cavi-e-schermature, fibra-connettori, nas-e-san |
| 1.6 | topologie e architetture | architettura-lan, rete-clinica-architettura | tipi-di-rete |
| 1.7 | indirizzi IPv4 | indirizzi-ip-subnet | calcolare-sottoreti |
| 1.8 | reti moderne | ipv6, segmentazione | reti-software-automazione |
| 2.1 | instradamento | gateway-routing-nat, continuita-servizi-critici | rotte-statiche-e-dinamiche |
| 2.2 | switch | mac-arp-switch, switch-vlan, stp-loop-lacp | mtu-e-jumbo |
| 2.3 | Wi-Fi | wifi-bande-canali, wifi-standard, wifi-sicurezza, wifi-progettazione, wifi-roaming, wifi-multi-ap, wifi-sanitario | antenne-ponti-radio |
| 2.4 | installazione fisica | architettura-lan, continuita-servizi-critici | armadio-e-permutazione, gruppi-di-continuita |
| 3.1 | processi e documentazione | mappa-della-rete, wifi-stanza-per-stanza, wifi-sanitario, inventario-documentazione | richieste-e-rapporti, cambiare-senza-rompere, riparare-o-sostituire |
| 3.2 | monitoraggio | mappa-della-rete, ntp-syslog-snmp, monitoraggio-log, scoprire-vlan, analisi-reti-grandi | leggere-una-cattura |
| 3.3 | ripristino dopo un disastro | backup-continuita, continuita-servizi-critici | - |
| 3.4 | DHCP, DNS, NTP, IPv6 | dhcp, dns, ipv6, ntp-syslog-snmp | - |
| 3.5 | accesso e gestione | vpn-accesso-remoto | assistenza-a-distanza |
| 4.1 | concetti di sicurezza di rete | servizi-directory, sicurezza-principi, credenziali-aggiornamenti, certificati-servizi-interni, segmentazione | radius-802-1x, accesso-unico, sicurezza-fisica |
| 4.2 | attacchi | minacce-comuni | truffe-online, malware-tipi, attacchi-di-rete |
| 4.3 | difese | firewall | radius-802-1x, indurire-gli-apparati |
| 5.1 | metodo | metodo-diagnosi | - |
| 5.2 | cavi e interfacce | ethernet-cavi, poe | cavi-e-schermature, guasti-del-cavo, fibra-connettori |
| 5.3 | servizi di rete | dhcp, dns, gateway-routing-nat, switch-vlan, stp-loop-lacp, problemi-tipici | rotte-statiche-e-dinamiche, internet-non-va |
| 5.4 | prestazioni | latenza-perdite-jitter-banda, wifi-segnale-snr, wifi-roaming, wifi-interferenze, qos, analisi-reti-grandi, velocita-internet | rete-lenta |
| 5.5 | strumenti | wifi-in-diretta, wifi-stanza-per-stanza, scoprire-vlan, strumenti-windows | leggere-una-cattura, tester-cavi, wifi-con-il-telefono, strumenti-di-rete |

### Security+ SY0-801

| N. | Obiettivo | Oggi | Con la proposta |
|---|---|---|---|
| 1.1 | concetti e controlli | sicurezza-principi | radius-802-1x |
| 1.2 | gestione delle modifiche | **manca** | cambiare-senza-rompere |
| 1.3 | crittografia | certificati-servizi-interni | crittografia-basi |
| 2.1 | minacce e vulnerabilità | minacce-comuni | credenziali-aggiornamenti |
| 2.2 | chi attacca e perché | **manca** | minacce-comuni |
| 2.3 | vie d’ingresso | minacce-comuni | truffe-online, sicurezza-fisica |
| 2.4 | tipi di vulnerabilità | credenziali-aggiornamenti, dispositivi-medicali-in-rete | minacce-comuni |
| 2.5 | segni di attività malevola | minacce-comuni | truffe-online, malware-tipi, attacchi-di-rete |
| 2.6 | minacce legate all’IA | **manca** | intelligenza-artificiale, ia-nel-lavoro-tecnico |
| 3.1 | modelli di architettura | segmentazione, rete-clinica-architettura | cloud-modelli, container |
| 3.2 | proteggere l’infrastruttura | firewall, vpn-accesso-remoto, segmentazione | - |
| 3.3 | proteggere i dati | protezione-dati-accessi, backup-continuita | cancellare-i-dati |
| 3.4 | resilienza e ripristino | backup-continuita, continuita-servizi-critici | gruppi-di-continuita |
| 4.1 | misure per rendere sicuro l’ambiente | firewall, segmentazione | posta-autenticazione, indurire-gli-apparati |
| 4.2 | gestione di apparati, programmi e dati | inventario-documentazione | cancellare-i-dati, riparare-o-sostituire |
| 4.3 | gestione delle vulnerabilità | credenziali-aggiornamenti | - |
| 4.4 | allarmi e monitoraggio | ntp-syslog-snmp, monitoraggio-log | - |
| 4.5 | identità e accessi | credenziali-aggiornamenti | password-e-passkey, accesso-unico |
| 4.6 | automazione | **manca** | reti-software-automazione, ia-nel-lavoro-tecnico |
| 4.7 | risposta agli incidenti | minacce-comuni | incidente-primi-passi |
| 4.8 | dati per un’indagine | monitoraggio-log | leggere-una-cattura, incidente-primi-passi |
| 5.1 | documenti di governo | **manca** | fuori: norme e procedure aziendali: escluse per scelta del committente |
| 5.2 | gestione formale del rischio | **manca** | fuori: gestione formale del rischio: esclusa (resta il ragionamento in sicurezza-principi) |
| 5.3 | fornitori | **manca** | fuori: contratti con i fornitori: esclusi (nelle guide sanitarie c’è già vendor-access come azione pratica) |
| 5.4 | conformità | privacy-normativa-sanita | - |
| 5.5 | verifiche e ispezioni | **manca** | fuori: verifiche formali e ispezioni: escluse per scelta del committente |
| 5.6 | formazione delle persone | **manca** | truffe-online, spiegare-al-cliente |

### ICDL Computer & Online Essentials

| N. | Obiettivo | Oggi | Con la proposta |
|---|---|---|---|
| 1.1 | hardware | pc-come-funziona | che-cos-e-un-computer, muoversi-in-windows, porte-e-cavi, periferiche, bluetooth-nfc |
| 1.2 | programmi | pc-come-funziona | programmi-e-licenze, sistema-operativo |
| 2.1 | gestione dei file | **manca** | muoversi-in-windows, file-cartelle-estensioni, cercare-e-ordinare, immagini-audio-video |
| 2.2 | organizzare file e cartelle | **manca** | file-cartelle-estensioni, cercare-e-ordinare |
| 2.3 | archiviazione | dischi-hdd-ssd, spazio-disco | bit-byte-unita, cercare-e-ordinare, file-nel-cloud |
| 2.4 | gestire i programmi | memoria-processore | muoversi-in-windows, programmi-e-licenze |
| 3.1 | concetti di rete | come-funziona-una-rete | parole-che-confondono, tipi-di-rete, che-cos-e-internet |
| 3.2 | accesso alla rete | wifi-sicurezza, connettivita-internet | reti-mobili, router-di-casa |
| 4.1 | trovare informazioni | **manca** | viaggio-pagina-web, cercare-e-valutare |
| 4.2 | gestire informazioni | **manca** | browser, cercare-e-valutare |
| 4.3 | impostazioni del browser | **manca** | browser |
| 5.1 | strumenti di comunicazione | **manca** | streaming-e-videochiamate, lavorare-insieme-online, privacy-online, audio-e-riunioni |
| 5.2 | inviare posta | **manca** | posta-come-funziona |
| 5.3 | ricevere posta | **manca** | posta-come-funziona |
| 5.4 | impostazioni della posta | **manca** | posta-come-funziona |
| 5.5 | organizzare la posta | **manca** | posta-come-funziona |
| 5.6 | calendari | **manca** | lavorare-insieme-online |
| 6.1 | computer, dispositivi e dati | antivirus-defender, minacce-comuni | truffe-online, navigare-sicuri |
| 6.2 | benessere e accessibilità | **manca** | benessere-accessibilita |
| 6.3 | ambiente | **manca** | energia-e-smaltimento |
