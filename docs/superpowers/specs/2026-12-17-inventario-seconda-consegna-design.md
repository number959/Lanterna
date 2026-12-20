# Inventario tecnico, seconda consegna: strutture, conferma, rete ed Excel

Progetto del 17/12/2026. Giovanni ha approvato il funzionamento della sezione 5 (messaggio «Si» del 17/12).
Le regole segnate **[scelta di Claude]** non le ha decise lui: sono proposte del costruttore, da controllare
leggendo.

Si parte dalla prima consegna (commit `833ad90` sul branch `ccr-9707df92-anhlv0`) e dal progetto v3
(`2026-12-12-inventario-design.md`, §9-11 per abbinamento, colonne e mappa). Dove questo documento dice altro,
vale questo.

## 1. Cosa chiede Giovanni e perché

Le sue parole, 16 e 17/12:

- «Voglio che pure il grafico di rete, la scansione e tutti gli altri dettagli vengano inseriti nel file
  inventario»
- «Il file excel deve essere aggiornato ogni volta che apro il programma e lancio la scansione, non che me ne
  crea uno nuovo, magari mi chiede il nome della struttura e poi mi chiede dove voglio lavorare andando a
  pescare i file che sono presenti nella cartella inventario»
- «Il foglio si aggiorna con un mio ok, ovviamente controlla se ci sono già nel file e me lo avverte, pensiamo
  anche all abbinamento dei PC con la scansione di rete effettuata»

Il perché: Giovanni fa l'inventario delle strutture che segue (cliniche, studi), PC per PC, con Polaris sulla
penna. Vuole un solo Excel per struttura, sempre aggiornato e completo di rete e mappa. Non vuole doppioni, né
che Polaris scriva cose che lui non ha confermato.

## 2. Obiettivi, non obiettivi, cose da evitare

Obiettivi:

1. Più strutture sulla stessa penna; all'avvio si sceglie su quale lavorare.
2. Nessuna scrittura nell'inventario o nell'Excel senza un OK del tecnico.
3. Prima di salvare un PC, controllo dei doppioni con avviso e scelta.
4. Scansioni della rete salvate nell'inventario e sommate tra loro, dopo un riepilogo da confermare.
5. Abbinamento automatico tra PC salvati e dispositivi visti in rete.
6. Un Excel per struttura, ricostruito a ogni OK, con riepilogo, problemi, dispositivi, collegamenti e mappa
   disegnata; accanto, il documento stampabile di ogni PC.
7. La mappa della rete anche nella pagina.

Non obiettivi. Sono fuori da questa consegna, per la regola di Giovanni «Non fare cose che non ti ho
espressamente chiesto»:

- gli avvisi della spec v3, «Elimina salvataggio», le foto, «Apri cartella» e «Apri Excel»;
- il comando `polaris-cli inventario`;
- numero di versione, note di rilascio, README, `docs/VERIFICHE.md`, release;
- penna e launcher (branch `penna-starnet`);
- la correzione a mano degli abbinamenti, i nomi e le note dei dispositivi di rete;
- la scansione di altre sottoreti dalla pagina dell'inventario: resta nella pagina Infrastruttura;
- le tabelle ARP dei PC come fonte di dispositivi (spec v3 §9): non chieste ora.

Cose da evitare. Ognuna è un fallimento anche se il resto funziona:

- Polaris salva un PC o riscrive l'Excel senza un OK;
- sparisce un Excel che il tecnico ha modificato a mano;
- compaiono due righe per lo stesso PC senza che il tecnico l'abbia voluto;
- un PC ne sovrascrive un altro in silenzio;
- numeri di serie o nome utente escono dai file dell'inventario: rapporto, `/api/scan`, `report --json`,
  documento stampabile;
- parte una scansione di rete senza la casella di autorizzazione, o una vera in CI;
- l'inventario della prima consegna, già sulle penne nella cartella `Inventario`, non si apre più.

## 3. Vincoli

- Valgono le regole di `CLAUDE.md`:
  - motore in ES2015 per goja;
  - privacy del rapporto;
  - sola lettura;
  - PowerShell via `winps`;
  - testi in italiano;
  - accessibilità: WCAG 2.1 AA nei due temi, gravità con icona e testo, movimento ridotto, niente framework
    CSS.
- Il contratto Scan (`scan.go` ↔ `types.ts`) non cambia.
- Niente dipendenze nuove, né Go né npm: l'Excel lo scrive il pacchetto `windows/internal/xlsx`.
- La penna può essere lenta (USB 2): aggiornare la pagina non deve rileggere tutti i file.
- Percorsi di Windows:
  - niente nomi riservati;
  - niente punti o spazi in fondo ai nomi;
  - attenzione al limite di 260 caratteri, che Esplora file ed Excel rispettano.
- Nel server, l'ordine dei blocchi resta `s.mu`, poi `invTec.mu`. Mai chiamare il pacchetto inventario, né
  leggere l'asset, tenendo `s.mu`.

## 4. Approcci considerati

**Excel.**
- (a) Riscriverlo da zero dai file JSON a ogni OK.
- (b) Aprire l'Excel esistente e aggiungere righe.

**Scelto (a).** (b) servirebbe solo a conservare le modifiche a mano, ma:
- richiede di leggere e riscrivere file xlsx qualsiasi, e il pacchetto oggi li sa solo scrivere;
- si rompe se il tecnico sposta le colonne;
- lascia dati vecchi.

(a) è semplice e sempre coerente con i dati. Le modifiche a mano finiscono in una copia, come Giovanni ha
approvato.

**Mappa nell'Excel.**
- (a) Forme di disegno di Excel (DrawingML), spostabili, con le linee agganciate.
- (b) Un'immagine PNG.

**Scelto (a)**, come approvato («forme spostabili»). (b) non si può modificare, e in Go servirebbe un
rasterizzatore che senza dipendenze non abbiamo.

**Abbinamento e mappa.**
- (a) Nel motore TypeScript, eseguito con goja dal server.
- (b) In Go.

**Scelto (a).** Rispetta il principio «le sonde misurano, il nucleo interpreta» (spec v3 §9) e riusa
`classifyHost`, `buildNetworkMap` e `layoutMap`, già usati dall'interfaccia: la pagina e l'Excel hanno la
stessa mappa. Il costo è contenuto:
- il bundle di goja cresce di circa 60 KB (topologia e tipi di dispositivo);
- `buildNetworkMap` in goja è già stata misurata: 4-163 ms, come in V8.

**Più strutture.**
- (a) Una sottocartella per struttura. L'inventario della prima consegna resta dov'è, nella radice di
  `Inventario`, e compare nell'elenco come le altre strutture.
- (b) Spostarlo in una sottocartella al primo avvio.

**Scelto (a).** (b) muove molti file sulla penna, con il rischio di lasciarli a metà.

## 5. Come funziona (approvato da Giovanni)

**5.1 Apertura.** All'avvio, se accanto a Polaris c'è la cartella `Inventario`, Polaris chiede «Su quale
inventario lavori?». Le scelte:
- le strutture trovate, ciascuna con nome, numero di PC e ultima attività, con la più recente già scelta:
  basta «Continua». Una struttura in cui questa versione non ha ancora scritto (appena creata, o la radice
  della prima consegna, anche con i suoi PC) non ha la data dell'ultima attività (7.2) [revisione, 20/12];
- «Nuova struttura: [nome]»;
- «Nessuno, solo diagnosi».

Intanto l'analisi parte da sola. L'inventario raccolto con la prima consegna resta valido e compare
nell'elenco.

**5.2 Fine analisi.** Polaris controlla la struttura e chiede «Salvo questo PC in «Clinica Rossi»?», con:
- una riga di stato;
- i campi Nome, Stanza, Utente e Note;
- i pulsanti «Annulla» e «OK, salva».

La riga di stato è una di queste:
- «PC nuovo»;
- «Già salvato il 14/12 come «Reception 1»: aggiorno i dati»;
- «C'è già un PC con lo stesso numero di serie ma un altro nome (PC-VECCHIO): è lo stesso?», con le scelte
  «Sì, sostituiscilo» e «No, tienili tutti e due»;
- lo stesso avviso, con le stesse scelte, se c'è già un PC con lo stesso nome e un altro numero di serie.

Solo l'OK salva il PC e aggiorna l'Excel. Se il tecnico chiude Polaris senza OK, il PC non è salvato (limite
accettato).

**5.3 Scansiona la rete.** Nella pagina Inventario tecnico, «Scansiona la rete» usa la scansione della
sottorete che Polaris ha già, con la sua casella di autorizzazione. Alla fine, un riepilogo aspetta l'OK. Per
esempio: «43 dispositivi: 38 già nell'inventario, 5 nuovi. 12 sono PC già salvati. 3 sembrano PC non ancora
salvati: PC-AMM02 (192.168.1.23)… 2 PC salvati non si sono visti: spenti o in un'altra rete». Si può fare più
volte e da più PC: i dispositivi si sommano.

**5.4 Abbinamento.** Polaris abbina da solo i PC salvati ai dispositivi delle scansioni: per MAC, poi per IP,
poi per nome del computer. Per ora gli abbinamenti non si correggono a mano (limite accettato). Nell'Excel:
- in Dispositivi, la postazione abbinata e da cosa è stata riconosciuta;
- in Postazioni, se la scansione ha visto il PC e con quale IP;
- nella mappa, i PC con il nome della postazione.

**5.5 Excel.** Si ricostruisce da zero a ogni OK. Fogli:
- Riepilogo;
- Postazioni, con in più scheda video, salute e spazio dei dischi, BitLocker, TPM, Secure Boot, Windows 11,
  voto e frase;
- Problemi, con gravità, problema e cosa fare;
- Dispositivi;
- Rete;
- «Mappa della rete», disegnata con forme spostabili;
- Seriali, Programmi, Stampanti e Condivisioni, come oggi.

Altri punti:
- Se il tecnico ha modificato l'Excel a mano, Polaris ne tiene una copia prima di riscriverlo.
- Accanto all'Excel c'è il documento stampabile completo di ogni PC.
- «Crea Excel» diventa «Aggiorna Excel», per quando l'Excel era aperto.
- Se l'Excel è aperto, il PC si salva lo stesso e la barra lo dice.

**5.6 Mappa nella pagina.** La mappa della rete compare anche nella pagina, non solo nell'Excel.

## 6. Regole di dettaglio

### 6.1 Cartelle e file [una cartella per struttura: scelta di Giovanni il 17/12; il resto: scelta di Claude]

Giovanni ha scelto una cartella per struttura, con dentro l'Excel, i documenti dei PC e i dati («per copiare o
mandare una struttura basta la sua cartella»), invece di tutti gli Excel insieme in `Inventario`.

```
<cartella di Polaris>\Inventario\
  inventario.json, nomi.json, PC\, Rete\, Documenti\, Vecchi\   solo l'inventario della prima consegna
  Inventario <struttura>.xlsx                                    il suo Excel
  <cartella della struttura>\                                    una per ogni struttura nuova
    inventario.json        {schema, struttura, creato, aggiornato}
    nomi.json              come oggi
    PC\<id>.json           come oggi, più «riassunto» (6.10)
    Rete\<AAAAMMGG-hhmmss>-<nome computer>.json    una scansione confermata
    Documenti\<id>.html    documento stampabile del PC
    Vecchi\PC\, Vecchi\Documenti\    PC sostituiti, con data e ora nel nome (6.5)
    Inventario <cartella>.xlsx
    Inventario <cartella> (modificato a mano il AAAA-MM-GG hh.mm).xlsx    solo se serve
```

**Campo `aggiornato`.**
- È un campo nuovo, in RFC 3339. Si aggiorna a ogni scrittura riuscita: l'OK del salvataggio, «Salva le
  modifiche» e l'OK di una scansione di rete.
- Serve per ordinare l'elenco dal più recente e per scegliere già, nel dialogo, la struttura più recente.
- Se manca, come nella prima consegna, vale `creato`: per l'ordine, per la struttura già scelta e per
  «aggiornato il» nel Riepilogo dell'Excel (6.11) [revisione, 20/12].
- L'elenco lo dà in due campi [revisione, 20/12]: `aggiornato`, che se manca vale `creato`, per l'ordine;
  `salvato`, vuoto se manca, per la data dell'«ultimo salvataggio» (7.2). Così una struttura appena creata, e
  la radice della prima consegna, non hanno un «ultimo salvataggio»; una struttura con le sole scansioni di
  rete sì.

**Cartella di una struttura nuova.** Il nome viene dal nome della struttura:
- `< > : " / \ | ? *` e i caratteri di controllo diventano `-`;
- gli spazi ripetuti diventano uno solo;
- spazi e punti in fondo si tolgono;
- al massimo 40 caratteri;
- se resta vuoto, la cartella si chiama «Struttura»;
- se è un nome riservato, davanti si mette «Struttura ». I nomi riservati sono CON, PRN, AUX, NUL, COM1-9,
  COM¹-³, LPT1-9, LPT¹-³, CONIN$ e CONOUT$, anche con un'estensione e con spazi prima del punto («CON .txt»),
  come `isReservedName` di Go [revisione, 20/12], più PC, Rete, Documenti, Foto e Vecchi;
- se esiste già qualcosa con lo stesso nome, senza distinguere maiuscole e minuscole, si aggiunge « (2)»,
  « (3)» e così via. Vale anche quando la cartella darebbe al suo Excel il nome di quello della radice
  [revisione, 20/12]: Excel non apre insieme due file con lo stesso nome.

Il nome completo della struttura, fino a 80 caratteri, resta in `inventario.json`.

**Doppione di struttura.** Una struttura nuova con lo stesso nome di una già in elenco si rifiuta, con il
messaggio «C'è già la struttura «X»: sceglila dall'elenco». Nel confronto non contano maiuscole, minuscole e
spazi in più.

**Nome dell'Excel.** È «Inventario <cartella>.xlsx». Per la radice, «Inventario <nome della struttura, reso
come il nome di una cartella>.xlsx». Il nome contiene la struttura perché Excel non apre insieme due file con
lo stesso nome.

**Identificativo di una struttura.** È il nome della sua cartella; «.» per la radice.
- Il client manda solo identificativi presi dall'elenco del server.
- Il server li cerca nell'elenco e non costruisce percorsi con quello che riceve.

### 6.2 Elenco e scelta della struttura [scelta di Claude]

**Elenco.**
- Legge solo `Inventario\inventario.json` e `Inventario\*\inventario.json`, a un solo livello.
- Conta i PC con l'elenco dei file `PC\*.json`, senza aprirli.
- Ignora i file temporanei (`.tmp-*`) e quelli di blocco (`~$…`, `.~lock.…#`).
- Una struttura con `inventario.json` illeggibile compare in elenco ma non si può scegliere, e l'elenco dice
  perché.

**Durata della scelta.** Vale fino alla chiusura di Polaris: ricaricare la pagina non la richiede.

**«Nessuno» ed Esc.** «Nessuno, solo diagnosi», ed Esc nel dialogo, valgono «nessuna struttura» fino alla
chiusura di Polaris. Si può scegliere dopo dalla pagina Inventario tecnico, che offre anche «Cambia
struttura».

**Senza cartella `Inventario`.** Il dialogo non compare. La pagina offre «Crea» come oggi, ma creare non salva
più il PC.

**«Nuova struttura».** Crea la cartella e `inventario.json`, e nient'altro: è un'azione esplicita del
tecnico.

**Quando compare il dialogo di salvataggio.** Compare quando sono vere tutte e due le condizioni: l'analisi è
finita e c'è una struttura scelta. Compare una volta per ogni analisi, quindi anche dopo «Analizza di nuovo».

### 6.3 Lettura dei dati del PC [scelta di Claude]

**Quando parte.**
- Quando c'è un'analisi finita e una struttura scelta.
- Si rifà dopo ogni analisi nuova.
- Non parte con «Nessuno»: non si leggono seriali e utente senza motivo.
- Non parte durante l'analisi, che a fine giro misura il carico del processore: la lettura falserebbe la
  misura.

**Dove resta il risultato.** In memoria, mai su disco, fino all'OK.

**Durante la lettura.** Il dialogo mostra «Leggo numeri di serie, programmi e stampanti…», e i campi si
possono già riempire.

**Se la lettura fallisce o supera 3 minuti.**
- Il dialogo lo dice e offre «Riprova».
- Senza i dati del PC, «OK, salva» resta disattivato. È un limite: un PC con WMI rotto non si salva.

**Se mancano solo alcune parti.** La lettura va avanti parte per parte e scrive in `errori` quelle non lette
(`asset.Errori`: uuid, bios, programmi…).
- Il dialogo le elenca, per esempio «Non letti: numero di serie, programmi», e offre «Riprova».
- «OK, salva» resta attivo; cosa succede alle parti mancanti lo dice 6.5.

### 6.4 Doppioni [scelta di Claude per le regole; le frasi sono approvate]

Per ogni PC già salvato S, Polaris confronta il PC di adesso C su tre punti.

**Hardware.**
- È «uguale» se è uguale su tutti e due l'UUID valido (`asset.UUIDValido`) o il numero di serie valido.
- È «diverso» se non è uguale, e almeno uno dei due dati (UUID o seriale) è valido su tutti e due i PC ma ha
  valori diversi.
- Negli altri casi è «ignoto».

**Nome.** Il nome del computer, senza distinguere maiuscole e minuscole.

**Chiave.** `asset.Chiave`.

Vince la prima riga che corrisponde, in quest'ordine:

| Hardware | Nome | Esito |
|---|---|---|
| uguale | uguale | «Già salvato il <data> come «<nome postazione>»: aggiorno i dati» |
| uguale | diverso | «C'è già un PC con lo stesso numero di serie ma un altro nome (<nome computer>): è lo stesso?» + scelta |
| ignoto | uguale, con chiave uguale | «Già salvato…» |
| ignoto | uguale, con chiave diversa | «C'è già un PC con lo stesso nome (<nome computer>): è lo stesso?» + scelta |
| diverso | uguale | «C'è già un PC con lo stesso nome ma un altro numero di serie (<seriale>): è lo stesso?» + scelta |
| in tutti gli altri casi | | «PC nuovo» |

Se manca il nome del computer o il numero di serie da mettere tra parentesi (per esempio un seriale
segnaposto, salvato vuoto), la frase si scrive senza parentesi [revisione, 20/12].

**Più PC con lo stesso esito.** Vale quello salvato più di recente.

**Il MAC.** Non conta per i doppioni: dock e adattatori USB lo condividono tra PC diversi.

**La scelta.** «Sì, sostituiscilo» e «No, tienili tutti e due» partono senza una risposta già segnata: «OK,
salva» si attiva solo dopo la scelta.

**Seriali segnaposto.** Non contano come seriali validi. Il filtro di oggi ne toglie già alcuni, tra cui
«Default string». Ci si aggiungono almeno questi, confrontati senza maiuscole e senza spazi ai lati:
- «Unknown»;
- «Chassis Serial Number»;
- «System Serial Number»;
- «Not Specified»;
- «None»;
- «N/A»;
- «123456789»;
- «0123456789».

Serve: oggi due PC con seriale «Unknown» risulterebbero lo stesso PC.

**Nuovo controllo prima di scrivere.** Il server rifà il controllo. Se l'esito non è quello che il tecnico ha
visto (per esempio, il PC da sostituire non c'è più), risponde con un errore, e il dialogo mostra il controllo
nuovo.

### 6.5 Salvataggio con l'OK [scelta di Claude]

**Cosa fa l'OK, secondo l'esito.**
- «Già salvato»: riscrive il file del PC trovato, con lo stesso id, i dati nuovi e i nomi del dialogo. Le
  parti che questa lettura non ha letto (in `errori`) restano quelle salvate: un errore passeggero non cancella
  numero di serie, UUID o programmi già raccolti. Vale solo qui, perché è lo stesso PC.
- «Sì, sostituiscilo»: calcola un id nuovo dai dati di adesso e scrive in quest'ordine:
  1. il file nuovo;
  2. `nomi.json`, con i nomi del dialogo sull'id nuovo e senza l'id vecchio;
  3. lo spostamento del file e del documento del PC vecchio in `Vecchi\PC\` e `Vecchi\Documenti\` della
     struttura, con data e ora nel nome. Non si cancella niente: un clic sbagliato si recupera a mano.

  Se qualcosa si interrompe, resta al massimo un doppione: niente va perso.
- «PC nuovo» e «No, tienili tutti e due»: id nuovo. Se c'è già un file con quell'id, si aggiunge «_2», «_3» e
  così via. Oggi due PC con lo stesso nome e senza chiave si sovrascrivono a vicenda.

**Valori iniziali dei campi.**
- «PC nuovo»: in Nome, il nome iniziale di oggi (descrizione del computer, o nome del computer); gli altri
  campi vuoti.
- «Già salvato»: i nomi salvati.
- «Sì, sostituiscilo»: i nomi del PC da sostituire, appena il tecnico fa la scelta.
- Utente vuoto vuol dire «utente rilevato», come oggi. Il campo mostra l'utente rilevato come suggerimento
  («rilevato: mario.rossi»).
- I campi che il tecnico ha già toccato prima della fine del controllo non si sovrascrivono.

**Cosa scrive l'OK.**
- Il file del PC, con il `riassunto`.
- `nomi.json`.
- Il documento in `Documenti\`.
- `aggiornato` in `inventario.json`.

Poi l'Excel si ricostruisce in sottofondo (6.13). La risposta arriva quando il PC è salvato, senza aspettare
l'Excel.

**Avviso dopo una scrittura riuscita** [revisione, 20/12]. Se il file del PC è scritto ma un passo successivo
non riesce, la risposta è un successo con un `avviso` che dice cosa manca, e l'Excel si ricostruisce lo
stesso. I passi sono:
- `nomi.json` («Nomi non salvati: …»); senza `nomi.json` scritto, il PC vecchio di «Sì, sostituiscilo» non
  si sposta;
- il documento in `Documenti\` («Documento del PC non scritto: …»);
- con «Sì, sostituiscilo», lo spostamento in `Vecchi\` del file e poi del documento del PC vecchio: il primo
  che non si sposta si ferma lì, e l'avviso dice quale è rimasto e dove spostarlo a mano;
- `aggiornato` in `inventario.json` («Data di aggiornamento della struttura non scritta: …»).

Gli avvisi di più passi si mettono in fila, con quello del motore che non riesce (6.10). «Salva le modifiche»
(6.6) e l'OK di una scansione (6.7) danno l'avviso solo per `aggiornato`, dopo `nomi.json` o il file della
scansione. L'interfaccia mostra l'esito come avviso di attenzione, con icona e motivo: «PC salvato in «Clinica
Rossi» come «Reception 1». <avviso>».

**OK senza risposta** [revisione, 20/12]. Se Polaris non risponde all'OK entro un minuto, il dialogo smette di
aspettare e dice: «Polaris non ha risposto entro un minuto: il PC potrebbe essere salvato lo stesso. Il
controllo si rilegge: se dice «Già salvato», il PC è nell'inventario e «OK, salva» aggiorna solo i suoi
dati.». Poi:
- il controllo si rilegge e «Annulla» ed Esc tornano attivi;
- la barra rilegge lo stato e lo segue per 30 secondi, come dopo ogni OK, anche se l'OK non è riuscito. Se
  in quei 30 secondi trova il PC salvato con questa analisi (il server ha scritto dopo il minuto), il dialogo
  rilegge il controllo, che dice «Già salvato»;
- un nuovo OK passa di nuovo dal controllo del server (6.4), che trova il PC se è stato scritto. Se il
  dialogo diceva ancora «PC nuovo» (scrittura arrivata più tardi: 11), il server rifiuta l'OK con «nel
  frattempo l'inventario è cambiato…», il controllo si rilegge e dice «Già salvato»; da lì l'OK aggiorna solo
  i dati di quel PC. L'eccezione è in 11.

**Fine del salvataggio automatico.** Spariscono i due salvataggi automatici della prima consegna: quello a
fine analisi e quello alla creazione dell'inventario.

### 6.6 Nomi dalla tabella, e barra [scelta di Claude]

**Tabella.**
- Nella tabella della pagina restano modificabili Nome, Stanza e Utente. Le Note si cambiano dal dialogo.
- La tabella non salva più da sola. Con modifiche in sospeso compaiono «Salva le modifiche» e «Annulla le
  modifiche».
- «Salva le modifiche» manda solo le righe cambiate, scrive `nomi.json` e ricostruisce l'Excel. Se
  `aggiornato` non si scrive, la risposta è un successo con l'avviso (6.5) [revisione, 20/12].
- Un errore di «Salva le modifiche» resta sotto la tabella fino alla prima modifica nella tabella, in
  qualunque riga (il tecnico sta correggendo), a «Annulla le modifiche», al cambio di struttura o a un nuovo
  «Salva le modifiche». Si vede solo con modifiche in sospeso: sparisce anche quando la rilettura dello stato
  trova i nomi già scritti (errore arrivato dopo la scrittura) [revisione, 20/12].

**Barra in basso.**
- Non ha più campi.
- Mostra la struttura, lo stato di questo PC e quello dell'Excel.
- Ha il pulsante «Salva questo PC…», che riapre il dialogo dopo un «Annulla». Resta disattivato finché non
  c'è un'analisi.

### 6.7 Scansioni di rete [scelta di Claude; «si sommano» è approvato]

**Cosa si scansiona.** Solo la rete di questo PC, cioè la sottorete predefinita della scansione che c'è già.
Casella e testo di autorizzazione sono quelli della pagina Infrastruttura.

**Prima dell'OK.**
- Il risultato resta nel server (`invLast`) finché un'altra scansione, anche della pagina Infrastruttura, non
  lo sostituisce. I 4 minuti del codice sono la durata massima della scansione, non del risultato.
- Vale solo la scansione partita dalla pagina dell'inventario. La pagina ricorda sottorete e ora d'inizio del
  risultato che ha aspettato, e il server dà il riepilogo solo se il risultato è ancora quello.
- Quando la pagina chiede il riepilogo, il server se ne fa una copia; l'OK salva quella copia.
- Se il risultato non c'è più, la pagina dice «La scansione non c'è più: rifalla».

**L'OK.** Scrive `Rete\<AAAAMMGG-hhmmss>-<nome computer>.json`, con
`{schema, salvato, polaris, nomeComputer, inventory}`, e ricostruisce l'Excel. Se poi `aggiornato` non si
scrive, la risposta è un successo con l'avviso (6.5) [revisione, 20/12].

**Somma delle scansioni.**
- Per ogni sottorete, un dispositivo per MAC, se c'è e non è casuale; altrimenti per IP.
- Valgono i dati della scansione più recente; servizi e ruoli si uniscono.
- «Visto da» elenca i PC che hanno fatto le scansioni.
- «Ultima volta visto» è l'ora della scansione più recente che ha visto il dispositivo.
- Il segno `self` (questo PC) si toglie: nella somma il PC che ha scansionato è un dispositivo come gli altri.
- I dispositivi non si cancellano mai. È un limite: un apparecchio tolto dalla rete resta, con la sua data.

### 6.8 Abbinamento [ordine approvato; dettagli scelti da Claude]

Per ogni PC salvato, Polaris usa:
- i MAC di tutte le schede della sua analisi salvata (`scan.adapters[]`) e quello dell'asset, scritti tutti
  allo stesso modo (minuscole, due punti);
- gli IPv4 delle schede, ciascuno con la sua sottorete;
- il nome del computer.

Per ogni dispositivo, si prova in quest'ordine:
1. **MAC**: il MAC del dispositivo è uno di quelli di un PC.
2. **IP**: solo se il dispositivo non ha MAC o ha un MAC casuale. Il suo IP è uno degli IPv4 di un PC.
3. **Nome**: il nome NetBIOS, o la prima parte del nome DNS, è il nome del computer. Non contano maiuscole e
   minuscole; il NetBIOS si confronta sui primi 15 caratteri.

**Più PC per un dispositivo.** Un dispositivo va al massimo a un PC. Se in un passo corrispondono più PC,
quel passo non abbina e si prova il successivo.

**Più dispositivi per un PC.** Vanno bene: un PC può avere cavo, Wi-Fi e dock.

**Stato di un PC salvato.**
- «Visto»: almeno un dispositivo gli è abbinato.
- «Non visto»: ha un IPv4 dentro una sottorete scansionata, ma nessun dispositivo abbinato.
- «Non controllato»: tutti gli altri casi.

### 6.9 Riepilogo prima dell'OK [formato approvato]

Il riepilogo riguarda la scansione nuova e dice:
- quanti dispositivi ha visto;
- quanti erano già nell'inventario, cioè hanno la stessa chiave della somma in una scansione salvata, e
  quanti sono nuovi;
- quanti sono abbinati a PC salvati;
- quali «sembrano PC non ancora salvati», con nome e IP: sono i dispositivi non abbinati che `classifyHost`
  classifica PC, portatile o server e che hanno un nome NetBIOS;
- quali «PC salvati non si sono visti», per nome: sono i PC salvati con un IPv4 nella sottorete scansionata e
  senza dispositivi abbinati in questa scansione.

### 6.10 Riassunto del PC nel motore [scelta di Claude]

All'OK, il server esegue con goja una funzione nuova del motore. Riceve l'analisi salvata (`scan`), la
versione di Polaris e l'ora del salvataggio, analizza una volta sola e restituisce:
- **voto e frase**: il punteggio da 0 a 100, il giudizio (ottima, buona, discreta, critica, come sullo
  schermo) e la frase (`headline`);
- **problemi**: i risultati con gravità «Critico» o «Attenzione», con area, problema («titolo: valore») e cosa
  fare (i titoli delle azioni del piano, o in mancanza il verdetto);
- **colonne**:
  - scheda video, da `scan.pc.gpus`, scritta come nel documento;
  - dischi, con la salute da `pc.disk.*`;
  - spazio, da `pc.space.*`, per esempio «C: 9,8 GB su 237 GB (4 %)»;
  - BitLocker, da `pc.encryption`;
  - TPM;
  - Secure Boot;
  - Windows 11, che su Windows Server non c'è: «—»;
- **identità di rete**, per l'abbinamento: MAC e IPv4 di tutte le schede;
- **documento stampabile** in HTML: lo stesso di `polaris-cli report --html`, con data uguale all'ora del
  salvataggio.

Dove va ogni cosa:
- il riassunto, senza l'HTML, nel file del PC;
- l'HTML in `Documenti\<id>.html`.

PC della prima consegna:
- Senza riassunto ma con l'analisi, ricevono il riassunto in memoria quando si costruisce l'Excel; il
  documento mancante si scrive allora, ma solo se il file del PC è ancora quello letto (stessa dimensione e
  data) [revisione, 20/12]: un PC sostituito o riscritto mentre il motore lavorava non lascia un documento in
  `Documenti\`.
- Senza analisi, hanno le colonne a «—».

Altre regole:
- Gli IP pubblici nei testi si mascherano come nel documento stampabile.
- Voto e problemi sono quelli dell'analisi automatica: i test fatti a mano (velocità, disco, rete) non
  entrano.
- Se il motore non riesce, il PC si salva lo stesso, senza riassunto né documento, e lo stato lo dice.

### 6.11 Excel: fogli e colonne [scelta di Claude per ordine e nomi delle colonne]

Ordine dei fogli: Riepilogo, Postazioni, Problemi, Dispositivi, Rete, Mappa della rete, Seriali, Programmi,
Stampanti, Condivisioni.

**Riepilogo.** Due colonne, Voce e Valore:
- struttura;
- aggiornato il;
- versione di Polaris;
- PC salvati;
- PC visti e non visti in rete;
- dispositivi in rete;
- scansioni della rete: quante, e l'ultima con data e PC;
- problemi critici e di attenzione;
- una nota: «Polaris riscrive questo file a ogni salvataggio. Se lo modifichi, prima di riscriverlo ne tiene
  una copia con «modificato a mano» nel nome.»

**Postazioni.** Le colonne di oggi, poi:
- Scheda video;
- Dischi;
- Spazio;
- BitLocker;
- TPM;
- Secure Boot;
- Windows 11;
- Voto;
- Frase;
- Visto in rete: «sì, 192.168.1.23 (MAC)», «no» oppure «—»;
- Documento: `Documenti\<id>.html`.

**Problemi.** Colonne Postazione, Nome computer, Gravità, Area, Problema e Cosa fare. Una riga per ogni
problema di ogni PC. I problemi della rete si ripetono per ogni PC della stessa rete, perché ognuno riporta
quello che ha misurato.

**Dispositivi.** Colonne:
- Nome;
- Tipo;
- IP;
- MAC;
- MAC casuale;
- Produttore;
- Nome DNS;
- NetBIOS;
- Servizi;
- Postazione;
- Stanza;
- Riconosciuto da: MAC, IP o nome;
- Rete, cioè la sottorete;
- Visto da;
- Ultima volta visto.

La colonna Note della spec v3 §10 resta fuori: non c'è modo di scriverla.

**Rete.** I collegamenti della mappa in testo, con le colonne Da, A, Tipo, Zona e IP (spec v3 §10).

**Mappa della rete.** Il disegno (6.12).

**Tipo delle celle.** Tutte le celle sono testo, come oggi. Non ci sono formule, quindi i dati non possono
nasconderne.

### 6.12 Mappa [scelta di Claude]

**Costruzione, nel motore.**
1. Prepara una Scan finta con le scansioni sommate: la sottorete della scansione più recente fa da rete
   locale, le altre da reti remote.
2. La passa a `buildNetworkMap` e poi a `layoutMap`.

`buildNetworkMap` riceve due parametri nuovi, facoltativi:
- etichette per MAC o IP: i PC abbinati prendono il nome della postazione;
- nessun limite di dispositivi per zona. Oggi le zone non locali ne mostrano al massimo 12; nella diagnosi il
  limite resta.

**Nella Scan finta** non c'è «questo PC»: il nodo «Questo PC» e la scritta «Rete di questo PC» non devono
comparire. Un dispositivo abbinato a un PC salvato, se il suo tipo è sconosciuto, diventa «PC».

**Nell'Excel.**
- Un rettangolo arrotondato per ogni zona.
- Un rettangolo arrotondato per ogni dispositivo, con nome e IP.
- Un connettore diritto agganciato alle forme per ogni collegamento, così in Excel forme e linee si spostano
  insieme. Niente connettori a gomito: LibreOffice li ridisegna a modo suo (provato il 17/12).
- Le posizioni vengono dalle coordinate di `layoutMap`.
- Il 17/12 una prova usa e getta con queste forme si è aperta e disegnata bene in LibreOffice 24.2; Excel vero
  non c'è (sezione 12). LibreOffice però apre i connettori come linee libere, che non seguono le forme
  (sezione 11).

**Nella pagina.** Il componente `NetMap`, che c'è già, riceve la stessa Scan finta e le stesse etichette, e
ha la sua vista a elenco per i lettori di schermo. Se non ci sono scansioni salvate, la pagina dice «Nessuna
scansione della rete salvata: premi Scansiona la rete».

### 6.13 Excel aperto, modificato a mano, vecchi file [scelta di Claude; la copia è approvata]

**Costruzione.**
- Avviene in sottofondo, una alla volta. Se arriva un altro OK durante la costruzione, alla fine se ne fa una
  sola in più.
- Dopo una scrittura si ricostruisce l'Excel della struttura scritta, anche se nel frattempo se n'è scelta
  un'altra; le richieste aspettano in fila, una per struttura [revisione, 20/12].
- I file si leggono sotto il blocco del pacchetto, l'Excel si calcola fuori dal blocco e si scrive sotto il
  blocco.

**Excel modificato a mano.** Si controlla prima di scrivere: quando salvano, Excel e LibreOffice mettono il
proprio nome nel campo Application di `docProps/app.xml`. Se l'Excel c'è e:
- quel campo non è `<Application>STARNET Polaris</Application>`,
- oppure il file non si legge come zip,

allora si rinomina «… (modificato a mano il AAAA-MM-GG hh.mm).xlsx», con « (2)» se serve.

**Scrittura.** L'Excel nuovo si scrive in un file temporaneo nella stessa cartella, che poi prende il posto di
quello vecchio.

**Excel aperto.** Se Windows rifiuta la sostituzione perché il file è aperto:
- il file temporaneo si cancella;
- lo stato dice «L'Excel è aperto: chiudilo e premi Aggiorna Excel»;
- i dati del PC restano salvati nei file JSON.

**Radice della prima consegna.** Alla prima costruzione, «Inventario.xlsx» e «Inventario (precedente).xlsx»
si spostano in `Inventario\Vecchi\`. Non si cancella niente.

**Copie «(precedente)».** Non se ne fanno più: un Excel non modificato a mano si rifà dai dati.

### 6.14 Documenti stampabili [scelta di Claude]

- Il documento di un PC è `Documenti\<id>.html`, con lo stesso id del file del PC: non cambia se cambia il
  nome della postazione.
- Si scrive all'OK.
- Per un PC della prima consegna lo scrive la costruzione dell'Excel, solo se il file del PC è ancora quello
  letto (6.10) [revisione, 20/12].
- Se il PC viene sostituito, il documento vecchio va in `Vecchi\Documenti\` (6.5).

### 6.15 Prestazioni e concorrenza [scelta di Claude]

**Stato.** La pagina e la barra chiedono lo stato ogni 2 secondi, quindi deve costare poco. Per ogni file
`PC\*.json` si tiene in memoria quello che serve: asset, riassunto e nomi. Il file si rilegge solo se cambiano
la sua dimensione o la sua data.

**Motore.** Si carica una volta, al primo uso, e si passa al server come funzione, come la lettura
dell'asset. In questo modo:
- i test del pacchetto inventario usano un motore finto;
- quelli del server usano il motore vero (`core/dist-engine/engine.js`) e si saltano se manca, come oggi.

## 7. Interfaccia

**7.1 Dialoghi.** Un componente modale comune, estratto da quello del consenso al test di velocità
(`speedtest.tsx`):
- è reso in un portale;
- mette `inert` sul resto della pagina;
- tiene il fuoco al suo interno [revisione, 20/12]: Tab e Maiusc+Tab girano tra i controlli attivi; di un
  gruppo di radio con una voce scelta conta solo quella, come nel browser; un fuoco perso (un campo che si
  spegne, «Riprova» che sparisce) torna sul titolo, senza far scorrere il dialogo; se durante un invio è tutto
  spento, Tab e Maiusc+Tab restano sul titolo, anche con il documento stampabile aperto sotto;
- si chiude con Esc, ma non durante l'invio della scelta della struttura o del salvataggio [revisione, 20/12];
- il clic sullo sfondo chiude il consenso e «Cambia struttura», non la scelta all'avvio né il salvataggio,
  che si chiudono con i loro pulsanti o con Esc [revisione, 20/12];
- il testo si seleziona con il mouse, per copiarlo.

Lo usano la scelta della struttura, il salvataggio e il consenso stesso. Contorni del fuoco visibili e testi
di aiuto completi, come nella barra di oggi.

**7.2 Scelta della struttura.**
- Pulsanti di opzione nativi.
- Ogni voce: «Clinica Rossi — 12 PC — ultimo salvataggio 16/12 alle 18:40». La data c'è solo con un
  salvataggio vero (`salvato`, 6.1), anche senza PC: «Clinica Nuova — 0 PC» per una struttura appena creata
  [revisione, 20/12].
- Voce «Nuova struttura», con il campo del nome. Se non c'è nessuna struttura, è già scelta e ha il fuoco.
- Voce «Nessuno, solo diagnosi».
- Pulsante «Continua».

**7.3 Salvataggio.** Il dialogo ha:
- il titolo;
- la riga di stato, con l'errore e «Riprova» se la lettura è fallita;
- la scelta «Sì, sostituiscilo» / «No, tienili tutti e due», quando serve;
- i campi Nome (obbligatorio), Stanza, Utente e Note, tutti di una riga [revisione, 20/12]: a capo,
  tabulazioni, caratteri di controllo e U+FFFD, anche incollati, diventano spazi;
- i pulsanti «Annulla» e «OK, salva».

Durante l'invio «Annulla» è spento ed Esc non chiude [revisione, 20/12]; dopo un minuto senza risposta vale
6.5.

Dopo l'OK il dialogo si chiude e un avviso dice «PC salvato in «Clinica Rossi» come «Reception 1»». Con
l'avviso del server (6.5) è un avviso di attenzione, con il motivo dopo la frase [revisione, 20/12].

**7.4 Barra.** Si nasconde se non c'è una struttura scelta. Altrimenti mostra:
- «Inventario «Clinica Rossi»»;
- lo stato di questo PC: non ancora salvato, salvato come «…» alle hh:mm, lettura in corso, oppure errore.
  Il PC salvato con questa analisi resta della sua struttura: tornando a quella struttura, la barra lo mostra
  di nuovo [revisione, 20/12];
- lo stato dell'Excel: aggiornato alle hh:mm, aggiornamento in corso, aperto, oppure errore; con «Aggiorna
  Excel» quando serve;
- il pulsante «Salva questo PC…».

**7.5 Pagina.**

Senza una struttura scelta, la pagina mostra:
- la scelta della struttura, come nel dialogo ma senza «Nessuno»;
- oppure «Crea», se la cartella `Inventario` non c'è.

Con una struttura scelta, la pagina mostra:
- il titolo e la cartella;
- i pulsanti «Cambia struttura» e «Aggiorna Excel», con lo stato dell'Excel;
- «PC salvati (N)», con la colonna nuova «Visto in rete» e i pulsanti per salvare le modifiche;
- la sezione «Rete», con:
  - i conteggi: «24 dispositivi da 2 scansioni; l'ultima il 20/12 alle 15:05 da AMB-01», dove l'ultima è la
    più recente per ora vera, come per motore ed Excel. Il numero dei dispositivi c'è solo quando la mappa di
    quelle scansioni è letta [revisione, 20/12]: dopo una scansione nuova sparisce finché la mappa nuova non
    arriva; dopo «Salva le modifiche» o un OK del salvataggio, che non cambiano le scansioni, resta mentre la
    mappa si rilegge. Per questo il server dà, oltre alla firma di tutta la struttura (`firma`, che fa
    rileggere la mappa), quella delle sole scansioni (`firmaScansioni`), nello stato e nella risposta della
    mappa;
  - «Scansiona la rete»: casella, avanzamento, poi il riepilogo con «OK, salva nell'inventario» e «Annulla».
    «Cambia struttura» resta spento dall'avvio della scansione fino al riepilogo [revisione, 20/12]. Dopo l'OK
    un avviso dice «Scansione salvata nell'inventario»; con l'avviso del server (6.5) è di attenzione, con il
    motivo;
  - la mappa.

**7.6 Testi da correggere.** Non sono più veri e vanno cambiati:
- nella pagina, «a fine analisi Polaris salva da solo…»;
- nella guida, `core/src/guides/uso.ts:329`, «…solo se hai creato un inventario»: ora Polaris scrive solo
  quando il tecnico conferma;
- nelle domande frequenti, «Polaris modifica qualcosa sul PC o sulla rete?»: le scritture dell'inventario
  partono solo da un comando del tecnico, anche dal dialogo d'avvio e dalla barra [revisione, 20/12].

## 8. Parti toccate (indicative)

**Go.**
- `inventario`: strutture, controllo dei doppioni, salvataggio, scansioni di rete, Excel e cache.
- `xlsx`: disegni.
- `engine`: due metodi nuovi.
- `server`:
  - le rotte;
  - niente più salvataggio automatico;
  - la lettura dei dati del PC dopo l'analisi.
- `cmd/lanterna`: il motore passato al server.
- `asset`: i seriali segnaposto.

**TypeScript.**
- Motore:
  - un file nuovo per riassunto, abbinamento e riepilogo;
  - `global.ts`;
  - i parametri di `buildNetworkMap`.
- Interfaccia:
  - `inventario.tsx`, eventualmente divisa in più file;
  - il dialogo comune;
  - `api.ts`;
  - `App.tsx`;
  - `netmap.tsx`;
  - `styles.css`;
  - `speedtest.tsx`.
- Guida: `uso.ts`.

**CI.** I due passi dell'inventario nel collaudo su Windows.

**API (indicativa; i nomi esatti li fissa il piano).**

| Rotta | Cosa fa |
|---|---|
| `GET /api/inventario` | Stato: cartella, scelta, strutture, PC, Excel, rete in breve, questo PC |
| `POST /api/inventario/struttura` | Sceglie una struttura (`{id}`), ne crea una (`{nuova}`) o non ne usa nessuna (`{nessuna}`) |
| `GET /api/inventario/controllo` | Esito del controllo dei doppioni e valori iniziali dei campi |
| un «Riprova» della lettura | Rilegge i dati del PC |
| `POST /api/inventario/salva` | Nomi, esito visto e scelta; salva il PC e avvia l'Excel |
| `PUT /api/inventario/nomi` | Le righe cambiate della tabella |
| `POST /api/inventario/excel` | «Aggiorna Excel» |
| `POST /api/inventario/rete/anteprima` | Copia della scansione e riepilogo |
| `POST /api/inventario/rete/salva` | Salva la scansione |
| `GET /api/inventario/rete` | Scan finta ed etichette per la mappa della pagina |

Le rotte vecchie (`POST /api/inventario {struttura}`, `POST /salva` senza corpo, `PUT /nomi` di un solo PC)
si sostituiscono: l'interfaccia e la CI sono gli unici client.

## 9. Privacy

- I dati dell'asset escono solo nei file della cartella Inventario e nelle risposte dell'API dell'inventario,
  che resta sul PC.
- Niente dell'inventario va in `s.last`, `/api/scan`, nel rapporto, in `report --json` o nel documento
  stampabile. Il documento in `Documenti\` è quello normale, senza seriali e senza utente.
- Niente in localStorage.
- Le scansioni di rete partono solo con la casella spuntata; la CI non scansiona reti vere.

## 10. Prove

**Go.**
- Nomi delle cartelle, nomi riservati e doppioni di struttura.
- Elenco delle strutture con la radice della prima consegna.
- Ogni riga della tabella dei doppioni.
- Sostituzione con un'interruzione simulata.
- Id già usato.
- Copia dell'Excel modificato a mano: campo Application diverso, zip rotto.
- Excel aperto, con una rinomina che fallisce, iniettata.
- Spostamento dei vecchi Excel.
- Cache con file cambiati.
- Somma delle scansioni.
- `xlsx`: parti del disegno presenti, tipi e relazioni giusti, id unici, XML valido.

**Server.**
- Prima dell'OK nella struttura non compare nessun file, anche dopo analisi, scelta e lettura dei dati del PC.
- Flusso completo con un asset finto e il motore vero.
- Scansione di rete sulla rete finta `infraServer()`.

**Motore** (vitest e goja).
- Riassunto:
  - colonne e problemi;
  - IP pubblici mascherati;
  - Windows Server senza Windows 11.
- Abbinamento:
  - per MAC;
  - per IP solo con MAC casuale o assente;
  - per nome a 15 caratteri;
  - casi ambigui;
  - un PC con più dispositivi.
- Riepilogo.
- Mappa con le etichette e senza il limite di 12.
- Il bundle resta ES2015.

**Interfaccia.** Dialoghi e pagina resi con `renderToStaticMarkup`: scelte, stati, pulsanti disattivati.

**CI su Windows.** I due passi, aggiornati, provano in ordine:
1. scelta o creazione della struttura;
2. analisi;
3. controllo dei doppioni;
4. OK con i nomi;
5. secondo OK: «Già salvato», senza doppione;
6. Excel con 10 fogli;
7. documento HTML;
8. nessun seriale nell'output del rapporto.

Tutto anche da un utente senza diritti di amministratore.

**A mano, qui.**
- L'Excel aperto con LibreOffice senza schermo e convertito in PDF o PNG, per guardare la mappa.
- L'XML del disegno controllato con gli schemi ECMA-376, se si riescono a scaricare.
- Schermate di pagina e dialoghi con Playwright e i dati dimostrativi.

## 11. Limiti accettati e cose non provate

**Limiti.**
- Se si chiude Polaris senza OK, il PC non è salvato (approvato).
- Gli abbinamenti non si correggono a mano (approvato).
- Un PC con WMI rotto non si salva (6.3).
- Un PC senza UUID valido, letto con il BIOS in errore, risulta «stesso nome» e non «Già salvato»: la chiave
  passa dal numero di serie al MAC. Con «Sì, sostituiscilo» il PC resta senza numero di serie finché una
  lettura buona non viene salvata, con un altro «Sì, sostituiscilo»; il file di prima, con il numero di
  serie, è in `Vecchi\PC\` (6.5: l'unione delle parti non lette vale solo per «Già salvato»).
- Un nuovo OK dopo un OK senza risposta (6.5) [revisione, 20/12]: se il PC è stato scritto, il controllo lo
  trova e dà «Già salvato», tranne per un PC senza chiave (né UUID, né numero di serie, né MAC validi) con lo
  stesso nome di un PC già salvato. Lì il controllo chiede di nuovo «C'è già un PC con lo stesso nome…», di
  solito con il PC appena scritto, e la risposta giusta è «Sì, sostituiscilo». Se i due PC hanno la stessa
  data al secondo, o l'orologio di questo PC è indietro rispetto a quello che ha salvato l'altro, può
  ricomparire il PC di prima: un altro «No, tienili tutti e due» crea un doppione.
- Un PC scritto più di 30 secondi dopo il minuto senza risposta (un OK che dura più di un minuto e mezzo)
  non lo vedono né la barra né il dialogo finché lo stato non si rilegge per un'altra azione: il dialogo può
  dire ancora «PC nuovo» e la barra «Non ancora salvato». Il nuovo OK, o il dialogo riaperto, trovano il PC
  come in 6.5, con l'eccezione del punto sopra [revisione, 20/12].
- Con LibreOffice aperto, Windows può lasciar sostituire il file: va chiuso prima di aggiornare.
- Due finestre di Polaris sullo stesso PC non si bloccano a vicenda, come oggi.

**Non provabili qui.**
- Excel vero. Qui c'è solo LibreOffice 24.2, che disegna forme e linee al loro posto ma apre i connettori come
  linee libere e, se salva il file, toglie l'aggancio (`stCxn`, `endCxn`; provato il 17/12). Che le linee
  seguano le forme non si prova né in Excel né in LibreOffice, e in LibreOffice non succede: l'XML è quello
  che scrive Excel, e lo prova Giovanni (sezione 12).
- PC, reti e penna veri.
- La finestra con WebView2.

## 12. Consegna

- Come la prima consegna, Polaris si usa da una cartella a parte, per esempio `Polaris-inventario\`, mai da
  `PortableApps\STARNETPolaris`: lì un aggiornamento del launcher toglierebbe la cartella `Inventario`
  (`docs/superpowers/plans/2026-12-13-inventario-prima-consegna.md:164-166`).
- Si sostituiscono i file del programma nella cartella della prima consegna. La cartella `Inventario` resta, e
  l'inventario già raccolto compare nell'elenco delle strutture.
- Insieme al pacchetto arriva un Excel di prova, fatto con i dati dimostrativi. Giovanni lo apre con il suo
  Excel prima di usarlo in una struttura: se Excel propone di riparare il file, la mappa va corretta prima.
  Sposta anche una forma della mappa: le linee devono seguirla.
