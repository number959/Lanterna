# Inventario tecnico di STARNET Polaris: prima consegna

Piano per chi lo costruisce, persona o assistente di programmazione. Scritto il 13/12/2026, per il giro di
inventario di Giovanni del 14/12/2026.

## Dove e cosa leggere

- Repository pubblico: https://github.com/number959/Lanterna, branch `ccr-9707df92-anhlv0` (il predefinito).
- `CLAUDE.md` nella radice: comandi, regole del codice, release e penna USB.
- Progetto completo: `docs/superpowers/specs/2026-12-12-inventario-design.md` (versione 3), approvato da
  Giovanni il 13/12/2026 con le modifiche sotto. Mockup: `docs/superpowers/specs/2026-12-12-inventario-interfaccia.html`.
- Script già provato su Windows che legge gli stessi dati: `scripts/inventario-veloce/inventario-veloce.ps1`
  (workflow `.github/workflows/inventario-veloce.yml`, riuscito il 13/12/2026 su Windows Server 2025).

## Obiettivo della prima consegna

Polaris portatile, avviato dalla penna su un PC, salva da solo sulla penna i dati del PC per l'inventario:
nome utente, numeri di serie, modello, programmi, stampanti, condivisioni e rete. In basso si scrivono o si
cambiano nome della postazione, stanza, utente e note. La pagina «Inventario tecnico» elenca tutti i PC salvati
e crea l'Excel.

## Modifiche al progetto

- **Nome utente in automatico** (cambia la decisione 9 del §16): si legge l'utente collegato
  (`Win32_ComputerSystem.UserName`, altrimenti l'utente che ha avviato Polaris) e i profili del PC. Il campo
  Utente parte da quel valore e si può correggere.
- **Le righe dell'Excel le calcola il server in Go**, dai dati della sezione `asset`, che bastano da soli. Il
  motore TypeScript le calcolerà quando arriveranno le colonne interpretate (stato, Windows 11, salute dei
  dischi). Il file del PC conserva anche la scansione completa, per allora.
- Restano per dopo: diagramma e foglio Rete, Riepilogo con gli avvisi, unione con i dispositivi in rete,
  controllo della rete diversa, chiusura e riapertura, foto, unione normale e amministratore, file `.cmd` per i
  PC vecchi.

## Regole che non cambiano

- Nome utente e numeri di serie solo nei file dell'inventario e nell'Excel. Lo Scan, `polaris-cli report`
  (testo, `--json`, `--html`) e le pagine di diagnosi restano senza.
- `AssetScript` è separato da `pcinfo.PSScript`, che resta senza seriali (test
  `windows/internal/pcinfo/win11_test.go:244-249`). PowerShell sempre tramite `winps`.
- Sola lettura sul PC. Si scrive solo dentro `Inventario\` accanto all'exe.
- Nessuna dipendenza nuova: `go.mod` e `package.json` uguali. Testi in italiano. `windows/LEGGIMI.txt` solo ASCII.

## Contratti

### Dati del PC: pacchetto `windows/internal/asset`

Tipi e funzioni già scritti in `asset.go` (da non cambiare senza aggiornare i due lati):

- `type Asset` con nomi JSON italiani (`utente`, `profili`, `nomeComputer`, `seriale`, `uuid`, `schedaMadre`,
  `ram`, `dischi`, `monitor`, `programmi`, `stampanti`, `unitaRete`, `condivisioni`, `rete`, `errori`...).
- `Testo(s)`, `Seriale(s)` (svuota i segnaposto), `UUIDValido(u)`, `Chiave(a) string` (`uuid:…`, `seriale:…`,
  `mac:…` o vuota).
- `Collect(ctx context.Context) (*Asset, error)`: su Windows esegue `AssetScript`; altrove dà errore.

### Cartella dell'inventario

`Inventario\` accanto a `Polaris.exe` (lo stesso per `polaris-cli.exe`, che sta nella stessa cartella).
L'inventario è attivo se esiste `Inventario\inventario.json`.

```
Inventario\inventario.json   {"schema":1,"struttura":"Clinica Rossi","creato":"2026-12-14T08:00:00+01:00"}
Inventario\nomi.json         {"schema":1,"pc":{"<id>":{"nome":"Reception 1","stanza":"Ingresso","utente":"","note":""}}}
Inventario\PC\<id>.json      {"schema":1,"id":"<id>","chiave":"uuid:…","salvato":"…","polaris":"0.14.0",
                              "asset":{…},"scan":{…}}
Inventario\Vecchi\           PC tolti con «Togli» (il file si sposta qui, non si cancella)
Inventario\Inventario.xlsx   Excel; quello di prima diventa «Inventario (precedente).xlsx»
```

- `<id>` = `<nome computer>_<valore della chiave>` con solo lettere, cifre, `-` e `_` (il resto diventa `-`), al
  massimo 100 caratteri. Senza chiave: `<nome computer>`. Lo decide sempre il server, mai il client.
- `utente` vuoto in `nomi.json` vuol dire «quello rilevato» (`asset.utente`).
- `nome` al primo salvataggio: quello già in `nomi.json`, altrimenti la descrizione del PC in Windows,
  altrimenti il nome del computer.
- Scritture atomiche: file temporaneo nella stessa cartella, poi rinomina. Date in RFC 3339 con il fuso locale.
- Validazione dei testi: `nome` da 1 a 40 caratteri, `stanza` fino a 40, `utente` fino a 64, `note` fino a 500;
  spazi ripetuti ridotti a uno (non nelle note), niente caratteri di controllo. Regole come `survey.Room`.

### API locali (stesse protezioni di Host e Origin di tutte le altre, già date da `guard`)

| Chiamata | Corpo | Risposta |
|---|---|---|
| `GET /api/inventario` | | `Stato` |
| `POST /api/inventario` | `{"struttura":"Clinica Rossi"}` | `Stato`; 409 se è già aperto |
| `POST /api/inventario/salva` | | 202; salva questo PC in sottofondo |
| `PUT /api/inventario/nomi` | `{"id","nome","stanza","utente","note"}` | `Stato`; 400 con messaggio se non valido |
| `POST /api/inventario/togli` | `{"id"}` | `Stato` |
| `POST /api/inventario/excel` | | `{"file":"Inventario.xlsx","cartella":"…"}` |
| `POST /api/inventario/apri` | | 204; apre la cartella con Esplora file |

```
Stato = {
  "attivo": true, "struttura": "Clinica Rossi", "creato": "…", "cartella": "E:\\Polaris\\Inventario",
  "errore": "",                                  // es. cartella non scrivibile
  "corrente": {"stato": "assente" | "in corso" | "salvato" | "errore", "errore": "", "id": "…", "salvato": "…"},
  "pc": [ {"id", "nome", "stanza", "utente", "utenteRilevato", "note", "nomeComputer", "produttore",
           "modello", "seriale", "salvato", "corrente": bool} ]
}
```

Errori: `{"error": "messaggio in italiano"}` con il codice HTTP, come le altre API.

### Comportamento del server

- A fine scansione (`windows/internal/server/server.go:355`, dopo `s.last = …`), se l'inventario è attivo, parte
  in sottofondo il salvataggio di questo PC: `asset.Collect`, poi il file del PC con `asset` e la scansione.
  Mai sotto `s.mu`, mai prima che la scansione sia finita. `corrente.stato` = `in corso` finché non finisce.
- `POST /api/inventario/salva` fa lo stesso a mano (con l'ultima scansione, se c'è).
- Il nome del file e il percorso li decide il server; ogni `id` ricevuto si cerca tra i file esistenti.
- `polaris-cli report` non salva mai nell'inventario.

### Riga di comando

`polaris-cli inventario [--struttura "Clinica Rossi"] [--nome "Reception 1"] [--stanza X] [--utente X] [--note X] [--excel]`

- Se l'inventario non c'è: con `--struttura` lo crea, senza dà un errore che spiega come crearlo.
- Fa la scansione, legge l'`asset`, salva il PC, applica i nomi dati, stampa dove ha salvato.
- `--excel` crea anche l'Excel e ne stampa il percorso. Serve per i server senza WebView2.

### Excel

Scritto in Go con `archive/zip` ed `encoding/xml` (pacchetto `windows/internal/xlsx`): celle di testo inline,
mai formule; prima riga bloccata; filtro automatico; larghezze ragionevoli; testi tagliati a 32.767 caratteri;
nomi dei fogli di 31 caratteri al massimo; caratteri non ammessi in XML tolti. Fogli:

- **Postazioni**: Nome postazione, Stanza, Utente, Profili sul PC, Note, Nome computer, Dominio o gruppo di
  lavoro, Descrizione PC, Produttore, Modello, SKU, Numero di serie, UUID, Scheda madre, Seriale scheda madre,
  BIOS, Processore, RAM (GB), Dischi, Monitor, Sistema operativo, Attivazione, Antivirus, IP, MAC, DHCP o
  statico, Gateway, DNS, Cavo o Wi-Fi, Stampanti, Unità di rete, Cartelle condivise, Programmi (numero),
  Accesso remoto, Inventariato il.
- **Seriali**: Postazione, Nome computer, Componente (PC, Scheda madre, RAM, Disco, Monitor), Produttore,
  Modello, Numero di serie, Dettagli.
- **Programmi**: Postazione, Nome computer, Programma, Versione, Editore, Installato il, Per, Bit.
- **Stampanti**: Postazione, Nome computer, Stampante, Driver, Porta, IP, Predefinita, Condivisa, Nome di
  condivisione, Posizione, Commento.
- **Condivisioni**: Postazione, Nome computer, Tipo (Cartella condivisa, Unità di rete), Nome o lettera,
  Percorso, Descrizione.

### Interfaccia (`core/src/ui/`)

- Voce «Inventario tecnico» in `NAV` (`App.tsx:72`); `keyOf` (`App.tsx:85`) dà i tasti 1-9 e 0 alle prime 10
  voci: l'undicesima va senza tasto, e la scorciatoia da tastiera la ignora.
- **Barra in basso**, visibile su tutte le pagine quando l'inventario è attivo: «Salvato nell'inventario
  «Clinica Rossi» come [Nome postazione]», campi Stanza, Utente (segnaposto: l'utente rilevato), Note, salvati
  da soli dopo una breve pausa o all'uscita dal campo. Stato con icona e testo: «Salvataggio in corso: non
  chiudere Polaris», «Salvato: puoi chiudere Polaris», errore con «Riprova». Pulsanti «Salva di nuovo» e «Non
  inventariare questo PC» (con conferma; usa `togli`).
- **Pagina «Inventario tecnico»**: senza inventario, campo «Nome della struttura» e «Crea inventario», con una
  riga che spiega che la cartella `Inventario` nasce accanto a Polaris (sulla penna). Con l'inventario: titolo
  con struttura e cartella, tabella dei PC (Nome postazione, Stanza, Utente, Nome computer, Modello, Numero di
  serie, Salvato il) con modifica dei nomi e «Togli»; pulsanti «Crea Excel» e «Apri cartella».
- Aggiornamento: `GET /api/inventario` ogni 2 secondi mentre `corrente.stato` è `in corso`, e per 30 secondi
  dopo la fine di una scansione.
- Nella demo, senza agente: la pagina spiega che l'inventario funziona solo con Polaris avviato su un PC; la
  barra non c'è.
- Nessun dato dell'inventario nel `localStorage`. Contrasto WCAG 2.1 AA nei due temi, fuoco visibile, etichette
  sui campi, movimento ridotto, niente framework CSS, larghezza minima 960 px senza scorrimento orizzontale.

## Compiti

1. **asset** (`windows/internal/asset`): `AssetScript` (PowerShell 5.1, uscita JSON grezza dei dati come lo
   script `inventario-veloce.ps1`, più attivazione con limite di tempo e programmi di accesso remoto), lettura in
   `Asset` con `Testo`/`Seriale` in Go, `Collect` su Windows con `winps.Command`. Test su Linux della lettura
   dell'uscita (fixture JSON, anche con campi mancanti, valori singoli al posto delle liste, segnaposto) e della
   lunghezza dello script; test solo Windows che esegue `Collect` davvero e controlla nome computer, modello,
   UUID, almeno un disco e almeno un programma.
2. **server** (`windows/internal/inventario`, `windows/internal/xlsx`, `windows/internal/server`,
   `windows/cmd/lanterna`): cartella, nomi, salvataggio atomico, Excel, API, salvataggio a fine scansione,
   comando `inventario`, collegamento in `main.go`. Test: scrittore xlsx riaperto con `archive/zip`; `id` e
   percorsi (niente `..`, niente separatori); validazione dei testi; scrittura atomica; API con un `asset.Collect`
   finto; il salvataggio non tocca `s.last`.
3. **interfaccia** (`core/src/ui`): `api.ts`, barra, pagina, voce di menu. Prova in Chromium con le API finte.
4. **integrazione**: unione dei tre, CI su Windows (`polaris-cli inventario --struttura … --excel`, controllo dei
   file e che `polaris-cli report --json` non contenga `asset`, il seriale o l'UUID; prove delle API con
   `serve`), testi (`README.md`, `windows/LEGGIMI.txt` in ASCII, guide che dicono che Polaris non legge i
   seriali: «nel rapporto»), versione 0.14.0 (file elencati in `CLAUDE.md`, note `docs/release/0.14.0.md` con
   anche processi, avvio automatico e Windows 11, sezione in `docs/VERIFICHE.md`, `docs/PIANO.md:18`).

## Comandi

```
cd core && npm ci && npm run typecheck && npm test && npm run build
cd ../windows && go vet ./... && go test -race ./...
GOOS=windows GOARCH=amd64 go vet ./...   # e arm64, 386
cd .. && scripts/notices.sh && VERSION=0.14.0 scripts/build-windows.sh
```

## Sulla penna

Non mettere questa versione in `PortableApps\STARNETPolaris`: il launcher propone di riportarla all'ultima
pubblicata e, se accetti, cancella la cartella `Inventario`. Usa una cartella a parte, per esempio
`Polaris-inventario\`. Poi, sul branch della penna, `conserva` del catalogo dovrà comprendere `Inventario`.
