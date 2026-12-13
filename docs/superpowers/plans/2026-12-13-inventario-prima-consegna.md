# Inventario tecnico di STARNET Polaris: prima consegna

Piano per chi lo costruisce, persona o assistente di programmazione. Scritto il 13/12/2026, per il giro di
inventario di Giovanni del 14/12/2026.

## Dove e cosa leggere

- Repository pubblico: https://github.com/number959/Lanterna, branch `ccr-9707df92-anhlv0` (il predefinito).
- `CLAUDE.md` nella radice: comandi, regole del codice, release e penna USB.
- Progetto completo: `docs/superpowers/specs/2026-12-12-inventario-design.md` (versione 3). Questa consegna ne
  fa solo una parte: quella descritta qui sotto. Mockup: `docs/superpowers/specs/2026-12-12-inventario-interfaccia.html`.
- Script già provato su Windows che legge gli stessi dati: `scripts/inventario-veloce/inventario-veloce.ps1`
  (workflow `.github/workflows/inventario-veloce.yml`, riuscito il 13/12/2026 su Windows Server 2025).

## Cosa ha chiesto Giovanni

Nell'app portatile, la raccolta dell'inventario: Polaris avviato dalla penna su un PC salva da solo sulla penna
i dati del PC, con **nome utente** e **numeri di serie**. Il nome della raccolta di quel PC (nome della
postazione) si può scrivere e cambiare. Giovanni ha chiesto di **non fare niente che non abbia chiesto**: solo
quello che segue.

## Cosa si fa

- Lettura dei dati del PC (sezione `asset`): utente, profili, numeri di serie di PC, scheda madre, RAM, dischi e
  monitor, modello, sistema, rete, programmi, stampanti, unità di rete, cartelle condivise.
- Cartella `Inventario\` accanto a Polaris.exe: creazione con il nome della struttura, salvataggio automatico di
  ogni PC a fine analisi, salvataggio a mano («Salva di nuovo»).
- Barra in basso: nome postazione, stanza, utente e note di questo PC, modificabili.
- Pagina «Inventario tecnico»: crea l'inventario, elenca i PC salvati con i loro nomi modificabili, crea l'Excel.
- Prove: test automatici e prova su Windows nella CI.

## Cosa non si fa (non chiesto)

Comando `polaris-cli inventario`, «Togli» e «Non inventariare questo PC», «Apri cartella», versione nuova, note di
rilascio, README, guide e altri documenti, diagramma, unione con i dispositivi in rete, chiusura e riapertura,
foto, avvisi. Se servono, li chiede Giovanni.

## Regole che non cambiano

- Nome utente e numeri di serie solo nei file dell'inventario e nell'Excel. Lo Scan, `polaris-cli report`
  (testo, `--json`, `--html`) e le pagine di diagnosi restano senza.
- `AssetScript` è separato da `pcinfo.PSScript`, che resta senza seriali (test
  `windows/internal/pcinfo/win11_test.go:244-249`). PowerShell sempre tramite `winps`.
- Sola lettura sul PC. Si scrive solo dentro `Inventario\` accanto all'exe.
- Nessuna dipendenza nuova: `go.mod` e `package.json` uguali. Testi in italiano.
- Le righe dell'Excel le calcola il server in Go, dai dati della sezione `asset`, che bastano da soli (il
  progetto completo le dava al motore TypeScript: verrà dopo, con le colonne interpretate).

## Contratti

### Dati del PC: pacchetto `windows/internal/asset`

Tipi e funzioni già scritti in `asset.go` (da non cambiare senza aggiornare tutti e due i lati):

- `type Asset` con nomi JSON italiani (`utente`, `profili`, `nomeComputer`, `seriale`, `uuid`, `schedaMadre`,
  `ram`, `dischi`, `monitor`, `programmi`, `stampanti`, `unitaRete`, `condivisioni`, `rete`, `errori`...).
- `Testo(s)`, `Seriale(s)` (svuota i segnaposto), `UUIDValido(u)`, `Chiave(a) string` (`uuid:…`, `seriale:…`,
  `mac:…` o vuota).
- `Collect(ctx context.Context) (*Asset, error)`: su Windows esegue `AssetScript`; altrove dà errore.

### Cartella dell'inventario

`Inventario\` accanto a `Polaris.exe`. L'inventario è attivo se esiste `Inventario\inventario.json`.

```
Inventario\inventario.json   {"schema":1,"struttura":"Clinica Rossi","creato":"2026-12-14T08:00:00+01:00"}
Inventario\nomi.json         {"schema":1,"pc":{"<id>":{"nome":"Reception 1","stanza":"Ingresso","utente":"","note":""}}}
Inventario\PC\<id>.json      {"schema":1,"id":"<id>","chiave":"uuid:…","salvato":"…","polaris":"<versione>",
                              "asset":{…},"scan":{…}}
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
| `POST /api/inventario/excel` | | `{"file":"…\\Inventario\\Inventario.xlsx"}` (percorso completo) |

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

- A fine analisi (`windows/internal/server/server.go:355`, dopo `s.last = …`), se l'inventario è attivo, parte in
  sottofondo il salvataggio di questo PC: `asset.Collect`, poi il file del PC con `asset` e la scansione. Mai
  sotto `s.mu`, mai prima che la scansione sia finita. `corrente.stato` = `in corso` finché non finisce.
- `POST /api/inventario/salva` fa lo stesso a mano (con l'ultima scansione, se c'è).
- Il nome del file e il percorso li decide il server; ogni `id` ricevuto si cerca tra i file esistenti.
- `polaris-cli report` non salva mai nell'inventario.

### Excel

Scritto in Go con `archive/zip` ed `encoding/xml` (pacchetto `windows/internal/xlsx`): celle di testo inline,
mai formule; prima riga bloccata; filtro automatico; larghezze ragionevoli; testi tagliati a 32.767 caratteri;
nomi dei fogli di 31 caratteri al massimo; caratteri non ammessi in XML tolti. Se Excel tiene aperto il file,
errore chiaro: chiudi Excel e riprova. Fogli:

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
  chiudere Polaris», «Salvato: puoi chiudere Polaris», errore con il messaggio. Pulsante «Salva di nuovo».
- **Pagina «Inventario tecnico»**: senza inventario, campo «Nome della struttura» e «Crea inventario», con una
  riga che spiega che la cartella `Inventario` nasce accanto a Polaris (sulla penna). Con l'inventario: titolo
  con struttura e cartella, tabella dei PC (Nome postazione, Stanza, Utente, Nome computer, Modello, Numero di
  serie, Salvato il) con i nomi modificabili; pulsante «Crea Excel», che poi mostra il percorso del file.
- Aggiornamento: `GET /api/inventario` ogni 2 secondi mentre `corrente.stato` è `in corso`, e per 30 secondi
  dopo la fine di un'analisi.
- Nella demo, senza agente: la pagina spiega che l'inventario funziona solo con Polaris avviato su un PC; la
  barra non c'è.
- Nessun dato dell'inventario nel `localStorage`. Contrasto WCAG 2.1 AA nei due temi, fuoco visibile, etichette
  sui campi, movimento ridotto, niente framework CSS, larghezza minima 960 px senza scorrimento orizzontale.

## Compiti

1. **asset** (`windows/internal/asset`): `AssetScript`, lettura dell'uscita in Go, `Collect` su Windows, test.
2. **server** (`windows/internal/inventario`, `windows/internal/xlsx`, `windows/internal/server`, collegamento in
   `windows/cmd/lanterna/main.go`): cartella, nomi, salvataggio atomico, Excel, API, salvataggio a fine analisi,
   test.
3. **interfaccia** (`core/src/ui`): `api.ts`, barra, pagina, voce di menu, prova in Chromium con API finte.
4. **integrazione**: unione dei tre, prova nella CI su Windows con `polaris-cli serve` e le API, controllo che
   `polaris-cli report --json` non contenga `asset`, il seriale o l'UUID, tutte le prove di `CLAUDE.md`.

## Sulla penna

Non mettere questa versione in `PortableApps\STARNETPolaris`: il launcher propone di riportarla all'ultima
pubblicata e, se accetti, cancella la cartella `Inventario`. Usa una cartella a parte, per esempio
`Polaris-inventario\`.
