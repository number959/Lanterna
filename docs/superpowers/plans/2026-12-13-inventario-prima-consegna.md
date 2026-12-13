# Inventario tecnico di STARNET Polaris: prima consegna

Istruzioni per chi lo costruisce, persona o assistente di programmazione. Scritte il 13/12/2026.

## Dove

- Repository pubblico: https://github.com/number959/Lanterna, branch `ccr-9707df92-anhlv0` (il predefinito).
- Leggi prima `CLAUDE.md` nella radice: comandi, regole del codice, release e penna USB.
- Progetto completo: `docs/superpowers/specs/2026-12-12-inventario-design.md` (versione 3).
- Mockup dell'interfaccia: `docs/superpowers/specs/2026-12-12-inventario-interfaccia.html`.
- Giovanni ha approvato il progetto il 13/12/2026, con la modifica sotto.
- Oggi non c'è codice dell'inventario tecnico. L'«Inventario della sottorete» che esiste già è un'altra cosa:
  elenca i dispositivi in rete.

## Modifica al progetto

- **Nome utente in automatico.** Cambia la decisione 9 del §16, che diceva di riempire a mano la colonna
  Utente. Polaris legge l'utente collegato da `Win32_ComputerSystem.UserName`; se è vuoto, usa l'utente che
  ha avviato Polaris. Legge anche i profili del PC: `Win32_UserProfile` con `Special = false`, ultima parte di
  `LocalPath`. Il campo Utente della barra parte da quel valore e si può correggere a mano.
- Come nel progetto, nome utente e numeri di serie stanno solo nel file dell'inventario e nell'Excel. Il
  rapporto del PC resta senza: `polaris-cli report`, `--json`, documento stampabile, pagine di diagnosi.

## Cosa serve

1. **Raccolta dei dati del PC (sezione `asset`, §8.2).**
   - Uno script PowerShell nuovo e separato, `AssetScript`, eseguito con `winps.Command`
     (`windows/internal/winps/winps_windows.go:16`).
   - Mai dentro `PSScript` di `windows/internal/pcinfo`: il test
     `windows/internal/pcinfo/win11_test.go:244-249` vieta lì `SerialNumber` e `WmiMonitorID`.
   - Tutto senza diritti di amministratore. Ogni query ha il suo limite di tempo e il suo errore. Niente file
     temporanei.
   - Dati da leggere:
     - `Win32_ComputerSystem`: UserName, Domain, PartOfDomain, Workgroup, Manufacturer, Model, SystemSKUNumber;
     - `Win32_ComputerSystemProduct.UUID`;
     - `Win32_BIOS`: SerialNumber, SMBIOSBIOSVersion, ReleaseDate;
     - `Win32_BaseBoard`: Manufacturer, Product, SerialNumber;
     - `Win32_PhysicalMemory`: DeviceLocator, Manufacturer, PartNumber, SerialNumber, Capacity;
     - `Win32_DiskDrive`: Model, SerialNumber, Size, InterfaceType (le chiavette USB vanno a parte);
     - `WmiMonitorID` in `root\wmi` (vuoto se Windows lo nega);
     - `Win32_OperatingSystem.Description` e `Win32_UserProfile`;
     - programmi dalle chiavi Uninstall di HKLM e HKCU, 32 e 64 bit, senza `SystemComponent = 1` e senza
       aggiornamenti;
     - `Win32_Printer` e `Win32_TCPIPPrinterPort.HostAddress`;
     - cartelle condivise e unità di rete;
     - stato dell'attivazione da `SoftwareLicensingProduct.LicenseStatus`: è lento, va per ultimo e con un
       limite di tempo.
   - Valori segnaposto da lasciare vuoti: «To be filled by O.E.M.», «Default string», «System Serial
     Number», «0», «0123456789», UUID fatto solo di F o solo di 0, `03000200-0400-0500-0006-000700080009`.
2. **Cartella `Inventario\` accanto a Polaris.exe (§7.1).**
   - `inventario.json`: nome della struttura e data di creazione.
   - `nomi.json`: per ogni PC, nome della postazione, stanza, utente e note.
   - `PC\<nome computer>_<chiave>.json`: la scansione più la sezione `asset`.
   - Chiave del PC: UUID valido, altrimenti seriale del BIOS valido, altrimenti MAC della scheda principale.
   - Scrittura atomica: file temporaneo nella stessa cartella, poi rinomina.
   - Il server scrive solo dentro `Inventario\` e decide lui i nomi dei file (§12).
3. **Salvataggio automatico.** A fine scansione il server salva il risultato in `s.last`
   (`windows/internal/server/server.go:355`). Lì, se esiste `Inventario\inventario.json`, raccoglie la
   sezione `asset` e salva il file del PC.
4. **Endpoint locali sotto `/api/`.**
   - Stessi controlli di Host e Origin degli altri endpoint (`server.go`, righe 1465-1499).
   - Servono: stato dell'inventario e del PC corrente, creazione dell'inventario (nome della struttura),
     modifica di nome postazione, stanza, utente e note, «Togli» di un PC, creazione dell'Excel, apertura
     della cartella.
5. **Interfaccia** (`core/src/ui/`, React, senza framework CSS).
   - Voce «Inventario tecnico» nel menu: array `NAV` in `App.tsx:72`. `keyOf` (`App.tsx:85`) dà i tasti
     da 1 a 9 e lo 0 alle prime 10 voci: l'undicesima va senza tasto.
   - Barra in basso (§7.3 e §7.8): «Salvato nell'inventario X come [Nome]», con i campi Nome postazione,
     Stanza, Utente e Note, che si salvano da soli. Si possono cambiare in ogni momento: così si rinomina la
     raccolta di questo PC.
   - Pagina con la tabella di tutti i PC salvati: modifica dei nomi, «Togli», «Crea Excel», «Apri
     cartella».
   - Contrasto WCAG AA nei due temi, fuoco visibile, movimento ridotto.
6. **Excel (§10).**
   - Lo scrive il server in Go con `archive/zip` ed `encoding/xml`, senza librerie.
   - Celle di testo inline (mai formule), prima riga bloccata, filtro automatico, limiti di Excel.
   - Le righe le calcola il motore TypeScript (`core/src/engine`). Il motore è esposto come `PolarisEngine`
     in `core/src/engine/global.ts` e caricato in Go da `windows/internal/engine/engine.go`, come
     `Analyze`.
   - Fogli minimi: Postazioni, Seriali, Programmi, Stampanti, Condivisioni.
   - Il diagramma e il resto del §14 vengono dopo.
7. **Riga di comando:** `polaris-cli inventario [--nome] [--stanza] [--utente] [--note]`, nello stile di
   `runReport` in `windows/cmd/lanterna/main.go`. Serve per i server senza WebView2.
8. **Collaudo.**
   - Test Go: scrittore xlsx (riaperto con `archive/zip`), lettura dell'uscita di `AssetScript`, filtro dei
     segnaposto, scelta della chiave, scrittura atomica, percorsi.
   - Test del motore: righe dei fogli. Il bundle deve passare `core/test/engine.test.ts`.
   - CI su Windows (`.github/workflows/ci.yml`, job «Collaudo su Windows reale»): `polaris-cli inventario`,
     poi l'Excel, poi un controllo che `polaris-cli report --json` non contenga `asset`, seriali o nome
     utente.

## Regole da non rompere (da `CLAUDE.md`)

- Sola lettura, API documentate, PowerShell sempre tramite `winps`.
- Motore in ES2015: nel bundle niente `async`/`await`, `??`, `?.`, `toLocaleString` e `Intl`; `indexOf` al
  posto di `includes`.
- Nessuna dipendenza nuova: `go.mod` e `package.json` restano uguali.
- `windows/LEGGIMI.txt` solo ASCII.
- Tutti i testi in italiano.
- Niente norme o conformità (NIS2, GDPR) nell'inventario.

## Comandi

```
cd core && npm ci && npm run typecheck && npm test && npm run build
cd ../windows && go vet ./... && go test -race ./...
cd .. && VERSION=0.14.0 scripts/build-windows.sh
```

Prima `npm run build`, poi `go test`. Il pacchetto finisce in `build/`. Per la release vale `CLAUDE.md`,
sezione «Release e penna USB»: sempre in bozza.

## Sulla penna

Non mettere la versione nuova in `PortableApps\STARNETPolaris`. Il launcher della penna propone di
riportarla alla 0.13.1 e, se accetti, cancella la cartella `Inventario`. Usa una cartella a parte, per
esempio `Polaris-inventario\`.
