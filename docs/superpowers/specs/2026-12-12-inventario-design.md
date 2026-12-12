# Inventario tecnico con Polaris: progetto

*12 dicembre 2026 · stato: da approvare · i riferimenti al codice valgono per il commit `20af601`*

## 1. Perché

Il tecnico STARNET va da un cliente, per esempio una clinica, e deve fare l'inventario di quello che c'è:

- ogni dispositivo in rete;
- per ogni PC e server, i dati completi: marca, modello, numeri di serie, programmi, cartelle condivise, unità di rete e stampanti.

Oggi lo fa a mano. Vuole farlo con Polaris, che già analizza il PC e scansiona la rete. Il giro che ha in mente è questo:

1. Su ogni PC apre Polaris dalla pennetta.
2. Polaris salva tutto da solo.
3. Il tecnico dà un nome alla postazione, sul posto o dopo.
4. Alla fine ha un file Excel con le tabelle e un diagramma di rete in cui compaiono i nomi che ha dato.

L'Excel poi lo arricchisce, per esempio con le foto delle postazioni, anche con l'aiuto di Claude.

**Successo.** In una visita a una struttura con qualche decina di PC il tecnico:

- passa da ogni PC con un doppio clic;
- scansiona la rete una volta;
- sistema i nomi;
- se ne va con un Excel completo e corretto.

## 2. Obiettivi

1. Su ogni PC e server, aprendo Polaris dalla pennetta, l'inventario del PC si salva da solo sulla pennetta.
2. Nome della postazione, stanza, utente e note si scrivono sul posto oppure dopo, nella vista d'insieme.
3. La scansione della rete si lancia dalla stessa pagina e finisce nella stessa cartella.
4. In Polaris c'è una vista d'insieme con:
   - tutti i PC e i dispositivi uniti;
   - gli avvisi;
   - un diagramma di rete che si aggiorna con i nomi.
5. Un pulsante crea `Inventario.xlsx`, con i fogli del §10 e il diagramma disegnato dentro.
6. Funziona su Windows 10, Windows 11 e Windows Server 2016 e successivi.

## 3. Non obiettivi

- Niente norme, conformità o adempimenti: è un inventario tecnico. Lo ha chiesto esplicitamente il tecnico.
- Niente invio di dati fra i PC e niente Polaris in ascolto sulla rete locale: i dati viaggiano sulla pennetta.
- Niente installazioni sui PC del cliente e niente scritture fuori dalla pennetta.
- Niente password, chiavi di prodotto, documenti o cronologia degli utenti.
- Il nome dell'utente collegato non si legge in automatico: è una colonna da riempire a mano. È una scelta proposta al tecnico, che non ha obiettato.
- Il rapporto di diagnosi, il documento stampabile e le esportazioni esistenti non cambiano.

## 4. Anti-obiettivi

Cosa renderebbe il lavoro un fallimento anche se funziona:

- numeri di serie che finiscono nel rapporto di diagnosi (`report --json`), nel documento stampabile o nelle esportazioni esistenti;
- Polaris che scrive sul disco del PC del cliente;
- nomi scritti dal tecnico che si perdono quando si rifà l'Excel;
- PC diversi fusi in una sola riga senza avviso, per esempio per seriali segnaposto o PC clonati;
- PC salvati nell'inventario sbagliato: pennetta usata da un altro cliente, portatile del tecnico;
- un giro più complicato di «doppio clic, nome, chiudi».

## 5. Vincoli

- **Sistemi supportati.** Con Go 1.27.2 (`windows/go.mod:3`) il programma gira su Windows 10, Server 2016 e successivi. Windows 7, 8.1 e Server 2012 R2 non sono supportati.
- **Motore in ES2015.** Il motore TypeScript gira anche dentro goja: in `core/src/engine` solo ES2015 (niente `??`, `?.`, async, Intl).
- **Solo lettura.** Solo API Windows documentate, in sola lettura, senza driver.
- **Nessuna dipendenza nuova.** `windows/go.mod` e `core/package.json` restano invariati.
- **Lingua.** Interfaccia e testi in italiano; `windows/LEGGIMI.txt` solo ASCII.
- **Server locale.** Ascolta solo su 127.0.0.1 e rifiuta Host diversi (`windows/internal/server/server.go:55`, `:1465`, `:1499`). Resta così.
- **Test esistenti.** Restano validi:
  - il test che vieta i seriali nello script della scheda tecnica (`windows/internal/pcinfo/win11_test.go:244-249`);
  - il limite di lunghezza dello stesso script (`win11_test.go:235-238`);
  - i controlli della CI sul rapporto (`.github/workflows/ci.yml:174`, `:212`, `:217`).
- **Browser.** L'interfaccia è compilata per ES2020 (`core/vite.config.ts:10`), quindi non funziona in Internet Explorer.
- **Nome della pagina.** Nella pagina Infrastruttura esiste già un «Inventario della sottorete» (`core/src/ui/infra.tsx:102`), citato anche nelle guide. La voce nuova si chiama **«Inventario tecnico»** per non confondersi.
  - `core/src/guides/video.ts` non si tocca senza registrare di nuovo il video.

## 6. Approcci considerati

| Approccio | Pro | Contro | Esito |
|---|---|---|---|
| **A.** Tre file `.cmd` sulla pennetta che lanciano `polaris-cli` (scansione, inventario del PC, crea Excel); nomi in un `nomi.csv` | Niente interfaccia da scrivere; va anche senza WebView2 e su Server Core | Nessuna finestra; i nomi si cambiano in un CSV; non è quello che il tecnico vuole | Scartato dal tecnico: «Voglio che si apra Polaris». Resta solo `polaris-cli inventario` come ripiego per i server senza browser moderno (§7.7) |
| **B.** Pagina «Inventario tecnico» dentro Polaris. Salvataggio automatico nella cartella Inventario della pennetta tramite il server locale. Vista d'insieme ed Excel dalla stessa pagina | È il giro che il tecnico ha chiesto; riusa l'analisi all'avvio, la scansione di rete, la mappa e il motore | Più lavoro di interfaccia; sui server senza WebView2 né browser moderno serve il ripiego | **Scelto** |
| **C.** Polaris in ascolto sulla rete: ogni PC manda i dati al portatile del tecnico | Niente giro con la pennetta | L'ascolto in rete oggi è escluso apposta (`server.go:1465`, `:1499`); servono regola del firewall, autenticazione e cifratura: tanto codice e più rischi | Scartato. La variante leggera, cioè salvare in una cartella condivisa invece che sulla pennetta, resta per dopo |

## 7. Come si usa

### 7.1 Cartella dell'inventario

La cartella sta accanto a `Polaris.exe`, quindi sulla pennetta:

```
Inventario/
  inventario.json               nome della struttura, data di creazione, versione del formato
  nomi.json                     per ogni chiave: nome postazione, stanza, utente, note, esclusione
  PC/<host>_<chiave>.json       un file per PC o server
  Rete/<data-ora>.json          una scansione di rete per file
  Vecchi/<NOMEPC>/              uscita dei comandi sui PC con Windows non supportato
  Foto/                         foto delle postazioni, con il nome della postazione
  Inventario.xlsx               creato da Polaris
  Inventario (precedente).xlsx  la versione prima dell'ultima
```

L'inventario è **attivo** quando accanto all'eseguibile esiste `Inventario/inventario.json`.

La cartella segue il modello del kit strumenti, che già scrive accanto all'eseguibile (`windows/internal/tools/portable.go:302-303`) e fa prima un controllo di scrittura (`KitCheck`, `portable.go:459`).

### 7.2 Primo avvio: creare l'inventario

Nel menu c'è una voce nuova, **Inventario tecnico** (elenco `NAV`, `core/src/ui/App.tsx:72-83`).

Se l'inventario non è attivo, la pagina spiega a cosa serve e chiede il nome della struttura, per esempio «Clinica San Marco». Poi crea la cartella. Il nome della struttura compare in testa alla pagina, nell'avviso di salvataggio e nel Riepilogo dell'Excel.

Dalla stessa pagina, **«Chiudi l'inventario»** rinomina la cartella in `Inventario - <struttura> - <data>`. Così la pennetta è pronta per un altro cliente.

### 7.3 Su ogni PC e server

1. Doppio clic su `Polaris.exe` dalla pennetta. All'avvio Polaris fa già l'analisi del PC: se non ne ha una in memoria parte `scanNow` (`App.tsx:271-289`).
2. Se l'inventario è attivo, finita l'analisi Polaris salva da solo il PC nell'inventario, senza clic:
   - raccoglie i dati in più (§8);
   - scrive il file;
   - mostra un avviso fisso, per esempio: «Salvato nell'inventario Clinica San Marco come PC-RECEPTION».
3. Nell'avviso e nella pagina ci sono i campi Nome postazione, Stanza, Utente e Note. Si salvano da soli quando cambiano.
4. Il nome proposto è, in quest'ordine:
   1. il nome già dato a quel PC in questo inventario;
   2. la descrizione del computer (`Win32_OperatingSystem.Description`);
   3. il nome host.
5. L'avviso ha due pulsanti:
   - **«Annulla»** cancella il file appena scritto;
   - **«Non inventariare questo PC»** (per il portatile del tecnico) cancella il file e segna il PC come escluso in `nomi.json`. Quel PC non si salva più in questo inventario.
6. Si chiude Polaris. Se si riapre sullo stesso PC, il file si aggiorna (stessa chiave) e non si duplica.

Non serve «Esegui come amministratore». Anzi, senza elevazione si vedono le unità di rete e i programmi per utente di chi usa il PC. Il file registra se l'esecuzione era elevata (`windows/internal/collect/collect.go:239-240`).

### 7.4 Scansione della rete

Nella pagina, **«Scansiona la rete»** usa la scansione che esiste già: `POST /api/inventory` (`server.go:865-904`), con la stessa conferma `authorized`. Il risultato si salva anche in `Inventario/Rete/`.

Conviene lanciarla da un PC del cliente o dal server. Se parte dal portatile del tecnico, nel diagramma quel PC compare come «PC della scansione».

### 7.5 Vista d'insieme

La pagina ha una scheda **«Tutto l'inventario»**. Si apre da qualunque PC, di solito dal portatile a fine giro, e contiene:

- **la tabella** di PC e dispositivi uniti (§9). Nome postazione, Stanza, Utente e Note si modificano lì e si salvano in `nomi.json`;
- **gli avvisi**:
  - PC Windows visti in rete ma non ancora inventariati;
  - nomi, UUID o seriali ripetuti;
  - stesso IP su due MAC;
  - PC salvato due volte;
  - PC nella cartella `Vecchi`;
- **il diagramma della rete** con i nomi del tecnico, che si aggiorna mentre si scrive (§11);
- **i pulsanti** «Crea Excel», «Apri Excel» e «Apri cartella».

### 7.6 Crea Excel

**«Crea Excel»** rifà `Inventario.xlsx` da capo partendo dalla cartella. La versione precedente diventa `Inventario (precedente).xlsx`.

Se il file è aperto in Excel, e quindi bloccato, Polaris lo dice e non tocca niente.

I dati del tecnico stanno in `nomi.json` e nella cartella `Foto`, non nell'Excel. La pagina lo dice: le modifiche fatte a mano nell'Excel si perdono quando lo si rifà.

### 7.7 Server senza WebView2 e PC non supportati

**Windows Server 2016 e successivi con WebView2.** Funziona come sui PC.

**Senza WebView2.** Polaris apre l'interfaccia nel browser predefinito (`windows/internal/gui/gui_windows.go:56-70`):

- con Edge o Chrome funziona tutto;
- con solo Internet Explorer l'interfaccia non parte (§5).

Ci sono due ripieghi:

- `polaris-cli inventario [--nome "..."] [--stanza "..."]`, che fa la stessa raccolta e scrive lo stesso file. Vale anche per Server Core.
- Il tecnico installa WebView2 Runtime, che è gratuito. È una scelta sua: Polaris non installa nulla.

**Windows 7, 8.1, Server 2008 R2 e 2012 R2.** Sulla pennetta c'è `Inventario PC vecchi.cmd`, convertito in CRLF dalla build (`scripts/build-windows.sh:34-36`). Salva in `Inventario/Vecchi/<NOMEPC>/` l'uscita di comandi di sola lettura:

- `systeminfo /fo csv`;
- `wmic bios get serialnumber`;
- `wmic csproduct get uuid`;
- `net share`;
- `net use`;
- `wmic printer get name,drivername,portname,shared,sharename`;
- `reg query` delle chiavi Uninstall.

Nell'Excel quel PC compare dalla scansione di rete, con il nome dato nella vista d'insieme. Leggere quei file per riempire la riga è per dopo.

## 8. Dati raccolti per ogni PC

Il file del PC contiene:

- **una copia ridotta del rapporto** che Polaris già produce: agente, scheda tecnica, dischi, rete locale e Wi-Fi. Restano fuori le sezioni pesanti: eventi, processi, avvio automatico e arresti;
- **la nuova sezione `asset`** (tabella sotto);
- **lo stato del PC**: voto e frase di sintesi dell'analisi, calcolati al momento del salvataggio;
- **i testi del tecnico** (nome, stanza, utente, note) al momento del salvataggio.

### 8.1 Dati che il rapporto ha già (si riusano)

Il contratto è `PcData` (`windows/internal/scan/scan.go:606-680` ↔ `core/src/engine/types.ts:852-918`). Contiene già:

- **identità:** nome host (`collect.go:233`) e dominio (`windows/internal/winapi/system_windows.go:42-49`);
- **hardware:** produttore, modello e telaio; BIOS, firmware e Secure Boot; CPU; RAM con moduli (produttore e codice); dischi (modello, tipo, salute, spazio); scheda video;
- **sistema e protezione:** sistema operativo e aggiornamenti; antivirus; BitLocker (solo da amministratore); TPM; idoneità a Windows 11;
- **rete:** schede di rete con IP, MAC, DHCP, gateway e DNS; vicini della tabella ARP (`collect.go:483-499`);
- **stampanti:** nel rapporto sono anonimizzate (`pcinfo/access.go:134-150`).

### 8.2 Dati nuovi (sezione `asset`, solo nel file dell'inventario)

| Dato | Fonte (API documentate) | Serve l'amministratore? |
|---|---|---|
| Seriale del PC, UUID, SKU | `Win32_BIOS.SerialNumber`, `Win32_ComputerSystemProduct.UUID`, `Win32_ComputerSystem.SystemSKUNumber` | no |
| Gruppo di lavoro o dominio, descrizione del computer | `Win32_ComputerSystem` (`Workgroup`, `PartOfDomain`), `Win32_OperatingSystem.Description` | no |
| Seriale della scheda madre | `Win32_BaseBoard.SerialNumber` | no |
| Seriali dei moduli RAM | `Win32_PhysicalMemory.SerialNumber` | no |
| Seriali dei dischi | descrittore del disco già letto (`SerialNumberOffset`) oppure `Win32_DiskDrive.SerialNumber` | da verificare |
| Monitor: produttore, modello, seriale, anno | `WmiMonitorID` (spazio `root\wmi`) | da verificare con un utente normale |
| Attivazione di Windows | `SoftwareLicensingProduct`: è lenta, va per ultima e con un timeout | no |
| Programmi installati: nome, versione, editore, data, per tutti o per utente, 32 o 64 bit | chiavi Uninstall di HKLM (64 e 32 bit) e HKCU, esclusi componenti di sistema e aggiornamenti. Si riusa `uninstallEntries` (`windows/internal/tools/tools_windows.go:20-54`) | no (HKCU è quello dell'utente che esegue) |
| Cartelle condivise: nome, percorso, descrizione, tipo, se amministrativa | `NetShareEnum` di netapi32, già caricata in `windows/internal/pcinfo/access_windows.go:18`. Il livello 2 (con il percorso) chiede l'amministratore; per il percorso senza amministratore va verificata la chiave di registro `LanmanServer\Shares` | il nome no; il percorso è da verificare |
| Unità di rete collegate e ricordate | `WNetOpenEnum` / `WNetEnumResource` (mpr.dll) | no; vede solo la sessione che esegue |
| Stampanti complete: nome, driver (cioè il modello), porta, IP della porta, nome di condivisione, posizione, commento, predefinita, connessioni `\\server\coda` | `enumPrinters` senza anonimizzazione (`windows/internal/pcinfo/printing_windows.go:59`, struttura `printerInfo2` a `:27`) e `Win32_TCPIPPrinterPort.HostAddress` | no |
| Ruoli del server | `Win32_ServerFeature` | da verificare |
| Programmi di accesso remoto (TeamViewer, AnyDesk, RustDesk, VNC…) | dall'elenco dei programmi, per nome, come fa `tools.Detect` (`windows/internal/tools/tools.go:133-150`) | no |

**Regole**

- **Script separato.** Le letture nuove stanno in uno script PowerShell separato (AssetScript) e in funzioni Go nuove. Non entrano in PSScript (`windows/internal/pcinfo/pcinfo.go:35-57`): così il rapporto resta senza seriali e il test di §5 resta valido.
- **Errori isolati.** Ogni query ha il suo timeout. Un errore lascia vuoto quel dato, non tutta la sezione: oggi uno script che scade perde tutta la sua uscita (`pcinfo/within.go:12` copre solo le letture native).
- **Valori segnaposto.** Diventano vuoti, con la nota «non impostato dal produttore». Per esempio: «To be filled by O.E.M.», «Default string», «System Serial Number», «0», «0123456789», UUID tutto F o tutto 0.
- **Testi del tecnico.**
  - Nome, stanza e utente: da 1 a 40 caratteri, con le stesse regole di `survey.Room` (`windows/internal/survey/stats.go:39-56`).
  - Note: fino a 500 caratteri.
  - In nessun campo sono ammessi caratteri di controllo.

## 9. Unione di PC e rete

- **Chiave del PC.** In quest'ordine: UUID SMBIOS valido, seriale BIOS valido, MAC della scheda principale (non casuale). Due casi danno un avviso e mai una fusione silenziosa:
  - stessa chiave con nomi diversi;
  - stesso nome con chiavi diverse.
- **Aggancio PC ↔ dispositivo trovato in rete.** In quest'ordine:
  1. per MAC, che in entrambe le fonti è minuscolo con i due punti (`windows/internal/winapi/net_windows.go:110-112` e `:230`);
  2. per IP;
  3. per nome: DNS o NetBIOS, senza maiuscole, primo blocco, 15 caratteri.
- **Più file per lo stesso PC.** Vince il più recente (`agent.startedAt`).
- **Dispositivi senza PC.**
  - Chiave: il MAC se non è casuale (`randomMac`, `scan.go:469-487`), altrimenti l'IP.
  - Tipo: da `classifyHost` (`core/src/engine/devicetype.ts:292`).
  - Nome: quello del tecnico, altrimenti l'etichetta automatica.
- **Più dispositivi trovati.** Si uniscono tutte le scansioni in `Rete/` e le tabelle ARP dei PC salvati, così compaiono anche i dispositivi spenti durante la scansione.
- **Dove sta il codice.** L'unione e le righe dei fogli vanno nel motore (`core/src/engine/`, ES2015), accanto a `classifyHost` e `buildNetworkMap`, con i loro test.

## 10. Excel

**Come si scrive.**

- Lo scrive il server in Go con `archive/zip` ed `encoding/xml`, senza librerie. Le righe e il disegno li calcola il motore.
- Le celle sono testo inline, quindi mai formule.
- Prima riga bloccata, filtro automatico e larghezze ragionevoli.
- Si rispettano i limiti di Excel: 32.767 caratteri per cella, nomi dei fogli di 31 caratteri al massimo, niente caratteri di controllo nell'XML.

| Foglio | Contenuto |
|---|---|
| Riepilogo | Struttura, data, sottoreti esaminate, numero di postazioni, dispositivi per tipo, stampanti; avvisi del §7.5 |
| Postazioni | Una riga per PC: Nome postazione, Stanza, Utente, Nome computer, Dominio o gruppo di lavoro, Tipo, Produttore, Modello, SKU, Numero di serie, UUID, Scheda madre e seriale, BIOS, Processore, RAM, Dischi, Scheda video, Monitor, Sistema operativo e build, Attivazione, Antivirus, BitLocker, TPM, Secure Boot, Windows 11, Salute e spazio dei dischi, IP, MAC, DHCP o statico, Gateway, DNS, Cavo o Wi-Fi, Stampanti, Cartelle condivise, Unità di rete, Numero di programmi, Accesso remoto, Stato (voto e frase), Inventariato il, Da amministratore, Foto, Note |
| Dispositivi | Nome, Tipo, IP, MAC, MAC casuale, Produttore (dal MAC), Nome DNS, Nome NetBIOS, Servizi, Postazione collegata, Stanza, Note, Visto da |
| Stampanti | Una riga per stampante fisica: Nome, Modello (driver), Collegamento (rete, USB, condivisa, WSD), IP, Porta, Server e coda, Nome di condivisione, Posizione, Commento, Usata da, Predefinita su, Dispositivo in rete |
| Programmi | Una riga per programma e per PC: Postazione, Nome computer, Programma, Versione, Editore, Installato il, Per (tutti o utente), 32 o 64 bit |
| Condivisioni | Postazione, Nome computer, Tipo (cartella condivisa, unità di rete, stampante condivisa), Nome o lettera, Percorso, Descrizione, Amministrativa |
| Seriali | Una riga per componente: Postazione, Nome computer, Componente, Produttore, Modello, Numero di serie, Dettagli |
| Rete | Collegamenti del diagramma: Da, A, Tipo, Segmento, IP |
| Diagramma | Il disegno della rete con forme e connettori di Excel (DrawingML), modificabile |

**Stampanti.** Le code di stampa dei PC si uniscono ai dispositivi in rete per IP della porta, oppure per server e coda.

**Foto.** Il file `Foto/<Nome postazione>.jpg` (o `.png`) è collegato dalla colonna Foto con un collegamento ipertestuale relativo.

## 11. Diagramma

**Da dove si parte.** `buildNetworkMap` e `layoutMap` (`core/src/engine/topology.ts:178` e `:740-830`) già calcolano nodi, segmenti, collegamenti e posizioni.

**Cosa manca.** Un ingresso per i nomi del tecnico: oggi le etichette arrivano solo dalle verifiche di raggiungibilità (`topology.ts:192-197`). Un nome come «Stampante …» cambia anche il tipo, per le regole dei nomi (`devicetype.ts:220-231`). Va bene così.

**Dove si vede.**

- **In Polaris:** un'anteprima nella vista d'insieme che si aggiorna mentre si scrivono i nomi. Può riusare la mappa esistente (`core/src/ui/netmap.tsx`, isometrica) oppure essere una vista piatta: decide il costruttore.
- **Nell'Excel:** lo stesso disegno nel foglio Diagramma, con forme che portano nome e IP, connettori dritti e colori per tipo.

**Limite della prima versione.** I dispositivi della rete locale sono appesi alla barra della rete (`topology.ts:626-652`). Le porte vere degli switch (LLDP, CDP, SNMP) vengono dopo.

## 12. Sicurezza e affidabilità

- **Endpoint nuovi.** Stanno solo sul server locale esistente, con gli stessi controlli di Host e Origin.
  - Il server scrive solo dentro `Inventario/`, accanto all'eseguibile.
  - I nomi dei file li genera il server. Dal client arrivano solo testi validati, mai percorsi.
- **Script PowerShell costanti.** Nessun testo del tecnico entra negli script.
- **Scrittura sicura.**
  - Scrittura atomica: file temporaneo, poi rinomina.
  - Controllo di scrittura prima di iniziare.
  - Messaggi chiari se la pennetta è piena, protetta o staccata.
- **Pennetta da custodire.** I file dell'inventario contengono seriali, MAC, percorsi delle condivisioni e programmi di tutti i PC. Il LEGGIMI dice di custodire la pennetta. Niente password né chiavi di prodotto.
- **Test di separazione.** Un test verifica che `report --json` e il documento stampabile non contengano la sezione `asset`.

## 13. Testi da aggiornare

Questi punti promettono «niente numeri di serie»:

- `README.md:162`, `:216`, `:464`, `:470`;
- `windows/LEGGIMI.txt:255`, `:272`;
- `docs/ARCHITETTURA.md:211`, `:311`, `:314`, `:321`.

Il nuovo testo: il rapporto resta senza seriali; solo l'inventario tecnico, quando il tecnico lo attiva, li legge e li scrive nella cartella Inventario.

In più servono:

- una voce nella guida d'uso;
- il collaudo in `docs/VERIFICHE.md`.

## 14. Prima versione e dopo

**Prima versione.** Tutto quello che c'è sopra, compreso:

- l'elenco dei PC visti in rete e non inventariati;
- lo stato di ogni PC;
- l'idoneità a Windows 11;
- salute e spazio dei dischi;
- i programmi di accesso remoto;
- i dispositivi presi dalle tabelle ARP;
- le foto collegate.

**Dopo, se serve:**

- confronto con la visita precedente;
- stampanti via SNMP: modello, seriale e contatore pagine;
- porta dello switch di ogni PC;
- piano degli IP;
- PC del dominio non ancora visitati;
- collegamento alla garanzia del produttore;
- etichette da stampare;
- più VLAN nello stesso diagramma;
- modello dei dispositivi da UPnP;
- gruppo di lavoro dei dispositivi da NetBIOS;
- salvataggio in una cartella condivisa;
- lettura dei file dei PC vecchi;
- diagramma come immagine per Word.

## 15. Collaudo

- **Test Go:**
  - lo scrittore xlsx: si riapre con `archive/zip` e se ne leggono gli XML;
  - la lettura dell'uscita di AssetScript;
  - il filtro dei segnaposto;
  - la scelta della chiave;
  - la scrittura atomica;
  - il controllo dei percorsi.
- **Test del motore:** unione, righe dei fogli, avvisi, diagramma con i nomi.
- **Interfaccia:** in Chromium, che è lo stesso motore di WebView2, con dati di prova.
- **Windows reale:**
  - la CI gira su Windows Server 2025 (`docs/VERIFICHE.md:153`, `:374`): lì salva un PC con `polaris-cli inventario` e crea l'Excel;
  - prova a mano su un PC Windows 10 o 11 e, se possibile, su un Server 2016 o 2019;
  - l'Excel va aperto almeno una volta in Excel vero.

## 16. Decisioni prese senza chiedere (da controllare)

1. La cartella `Inventario` sta accanto a `Polaris.exe`. L'inventario è attivo se esiste `inventario.json`.
2. Il salvataggio parte da solo dopo l'analisi d'avvio. L'avviso offre «Annulla» e «Non inventariare questo PC».
3. Quando si crea l'inventario si chiede il nome della struttura. «Chiudi l'inventario» archivia la cartella.
4. Nome proposto: nome già dato, poi descrizione del computer, poi nome host.
5. Nomi, stanze, utenti e note stanno in `nomi.json`: si modificano nell'avviso e nella vista d'insieme.
6. L'Excel si rifà da capo; la versione precedente resta come copia.
7. Il diagramma sta dentro l'Excel, fatto di forme. In Polaris c'è un'anteprima che si aggiorna.
8. Lo scrittore xlsx è in Go con la libreria standard; righe e disegno vengono dal motore.
9. Il nome dell'utente collegato non si legge: la colonna Utente si riempie a mano.
10. Sui server senza browser moderno si usa `polaris-cli inventario`. Sui PC con Windows non supportato si usa `Inventario PC vecchi.cmd`.
11. Chiave del PC: UUID, poi seriale BIOS, poi MAC. L'aggancio alla rete va per MAC, poi IP, poi nome.
12. I seriali stanno solo nella sezione `asset`, raccolta da uno script separato. Il rapporto non cambia.
13. Le foto stanno nella cartella `Foto`, con il nome della postazione, e l'Excel le collega.
14. La voce di menu si chiama «Inventario tecnico».

## 17. Cosa resta al costruttore

- Il formato preciso dei file JSON e degli endpoint.
- I componenti React e la disposizione della pagina, nello stile esistente.
- Dove nasce l'XML del disegno: nel motore o in Go.
- L'anteprima del diagramma: mappa esistente o vista piatta.
- L'ordine dei lavori e la suddivisione in passi.
