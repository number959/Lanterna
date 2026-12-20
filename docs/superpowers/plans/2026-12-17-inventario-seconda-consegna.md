# Inventario tecnico, seconda consegna: piano di costruzione

> **Per gli agenti:** eseguire il piano un compito alla volta (superpowers:subagent-driven-development o
> superpowers:executing-plans). I passi usano le caselle (`- [ ]`). Ogni compito vede solo sé stesso: il blocco
> **Interfacce** dice nomi e tipi dei compiti vicini.

**Obiettivo:** più strutture sulla stessa penna, salvataggio dei PC solo con l'OK e controllo dei doppioni,
scansioni di rete sommate e abbinate ai PC, un Excel per struttura con riepilogo, problemi, dispositivi e mappa
disegnata, e la mappa anche nella pagina.

**Architettura:** il server Go tiene in memoria la struttura scelta e i dati del PC letti dopo l'analisi, e scrive
solo all'OK. Il pacchetto `inventario` gestisce cartelle, doppioni, salvataggi, scansioni ed Excel; il motore
TypeScript, eseguito con goja, calcola riassunto del PC, somma delle scansioni, abbinamenti e mappa. L'interfaccia
React mostra due dialoghi (scelta della struttura e salvataggio), la barra e la pagina.

**Tecnologie:** Go 1.27.2 (solo libreria standard e moduli già in `go.mod`), goja, TypeScript, React 18, vitest 2,
esbuild (motore ES2015), PowerShell nella CI su Windows.

**Progetto:** `docs/superpowers/specs/2026-12-17-inventario-seconda-consegna-design.md` (di seguito «spec»). Chi
esegue legge la spec e questo piano; dove il piano fissa un nome o un formato che la spec lascia aperto, vale il
piano.

## Vincoli globali

- Testi, messaggi, commenti e documenti in italiano. Niente di quello che la spec §2 mette tra i non obiettivi.
- Motore in ES2015 per goja: nel bundle niente `async`/`await`, `??`, `?.`, `toLocaleString` (`core/test/engine.test.ts`); nei sorgenti niente `Intl`, lookbehind, `includes` (si usa `indexOf`), operazioni sui bit oltre 31 bit.
- Il contratto Scan (`windows/internal/scan/scan.go` ↔ `core/src/engine/types.ts`) non cambia.
- Nessuna dipendenza nuova: `go.mod`, `package.json` e lock uguali; `scripts/notices.sh` deve dare un `THIRD_PARTY_NOTICES.md` identico.
- Privacy: dati dell'asset solo nei file della cartella `Inventario` e nelle risposte di `/api/inventario*`; mai in `s.last`, `/api/scan`, rapporto, `report --json`, documento stampabile; niente in localStorage.
- Server: ordine dei blocchi `s.mu`, poi `invTec.mu`; mai chiamare il pacchetto `inventario`, il motore o `s.Asset` tenendo `s.mu`.
- Nessuna scrittura nell'inventario senza OK. Uniche eccezioni: «Nuova struttura» (cartella e `inventario.json`) e, durante una costruzione dell'Excel, i documenti mancanti dei PC della prima consegna (spec 6.10).
- Scansioni di rete solo con la casella spuntata; la CI non scansiona reti vere.
- Nomi di file e cartelle validi su Windows: niente nomi riservati, punti o spazi in fondo; percorsi brevi (260).
- Interfaccia: WCAG 2.1 AA nei due temi, contorno del fuoco visibile, gravità con icona e testo, movimento ridotto rispettato, niente framework CSS, percorsi API relativi (`'api/…'`).
- Prima `npm run build` (in `core/`), poi `go test`: i test del motore in goja leggono `core/dist-engine/engine.js`.
- Commit solo sul branch `ccr-9707df92-anhlv0`, aggiungendo i file per percorso; messaggio in italiano che finisce con le righe `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_01F7rChLFTzHGSKGbwjwYayv`; mai il nome del modello nel testo.

## Punti da controllare in revisione

Casi che la spec implica e che è facile rompere; ognuno ha il suo test nel compito indicato.

1. **Penna della prima consegna.** `Inventario\` con `inventario.json`, `Inventario.xlsx` (magari aperto in Excel) e PC senza riassunto: la struttura compare in elenco, l'Excel nuovo nasce con un altro nome e un vecchio Excel che non si sposta non blocca niente (compiti 7 e 10).
2. **Nomi di struttura strani.** Solo punti, «CON», emoji, 200 caratteri, nome uguale a una cartella che non è una struttura (compito 7).
3. **Due OK di fila** (doppio clic, o OK mentre l'Excel si costruisce): un solo file del PC, il secondo OK risponde 409 e il dialogo mostra il controllo nuovo (compito 11).
4. **Reti grandi e più sottoreti:** 300 dispositivi in una zona remota, stesso IP in due scansioni con MAC diversi; tutti i dispositivi nel foglio, tutti i nodi nella mappa, id unici, XML valido (compiti 5 e 10).
5. **Seriali finti e WMI a metà:** due PC diversi con seriale «Unknown» non sono lo stesso PC; con l'esito «salvato» una lettura con `bios` in errore non cancella il seriale già salvato (compiti 1 e 8). Su un PC senza UUID valido la stessa lettura dà invece «stesso-nome», perché la chiave passa dal seriale al MAC: con «Sì, sostituiscilo» il file nuovo nasce senza seriale e il vecchio va in `Vecchi\PC` (l'unione vale solo per «salvato», spec 6.5; limite in spec 11; caso in `TestControlla`, compito 8).

## Ordine e parallelismo

Indipendenti tra loro: 1, 2, 3, 4, 12. Poi 5 (dopo 3), 6 (dopo 4 e 5), 7 → 8 → 9 → 10 (stesso pacchetto; 8 dopo 1
e 6, 10 dopo 2), 11 (dopo 10), 13 (dopo 11 per i nomi JSON, ma prova con `fetch` finto), 14 (dopo 12 e 13), 15
(dopo 3, 13 e 14), 16 (dopo 11), 17 per ultimo.

---

### Compito 1: seriali segnaposto e unione delle parti non lette

**File:**
- Modificare: `windows/internal/asset/asset.go`
- Test: `windows/internal/asset/asset_test.go` (nuovo, o quello esistente se c'è)

**Interfacce:**
- Produce: `func NumeroDiSerie(s string) string`, `func UnisciMancanti(nuovo, vecchio *Asset) []string`.

Oggi `Seriale(s)` usa la regex `segnaposto` (asset.go:119), condivisa con produttore, modello e SKU: aggiungerci
«Unknown» rompe `TestParseSegnaposto` (parse_test.go:166 e 179), che tiene «Unknown» come produttore della RAM.
Serve un filtro solo per i numeri di serie.

- [ ] **Passo 1: test che fallisce.** `TestNumeroDiSerie`: per ognuno di `"Unknown"`, `" unknown "`, `"Chassis Serial Number"`, `"System Serial Number"`, `"Not Specified"`, `"None"`, `"N/A"`, `"123456789"`, `"0123456789"`, `"Default string"` il risultato è `""`; `"PF3ABC12"` resta `"PF3ABC12"`; `"  PF3ABC12 "` dà `"PF3ABC12"`. `TestChiaveSegnaposto`: due `Asset` con `Seriale: "Unknown"`, senza UUID, con MAC diversi hanno `Chiave` diverse (`"mac:…"`). `TestUnisciMancanti`: `nuovo.Errori = {"bios": "…", "programmi": "…", "ipStampanti": "…"}` con `Seriale` e `Programmi` vuoti e una stampante `"HP"` senza IP; `vecchio` con `Seriale "PF3ABC12"`, `BIOS`, 3 programmi e `"HP"` con IP `"192.168.1.50"`; dopo `UnisciMancanti(nuovo, vecchio)` il nuovo ha seriale, BIOS, 3 programmi, la stampante `"HP"` con l'IP, `Errori` senza quelle tre chiavi, e la funzione restituisce `[]string{"bios", "ipStampanti", "programmi"}` (ordinate). Una parte in errore anche nel vecchio (`vecchio.Errori["uuid"]`) resta in errore e non si copia. `TestUnisciMancantiStessaSchedaEPorta`: restano in errore una stampante che ha cambiato porta, un `collegamento` con il PC salvato senza rete e uno con un'altra scheda (MAC diverso); si copiano il `collegamento` della stessa scheda e gli IP quando la sola coda nuova è senza porta.
- [ ] **Passo 2:** `cd windows && go test ./internal/asset/ -run 'NumeroDiSerie|ChiaveSegnaposto|UnisciMancanti'` → FAIL (funzioni non definite).
- [ ] **Passo 3: implementare.** `NumeroDiSerie` = `Seriale` più l'elenco sopra, confrontato senza maiuscole e senza spazi ai lati. Usarla in `Parse` per tutti i campi seriale (PC, scheda madre, dischi, RAM, monitor) e in `Chiave`. `UnisciMancanti` copia dal vecchio i campi di ogni chiave di `nuovo.Errori` che il vecchio aveva letto (chiave assente da `vecchio.Errori`), con questa tabella:

  | Chiave di `Errori` | Campi copiati |
  |---|---|
  | `computer` | Utente, Dominio, InDominio, Produttore, Modello, SKU |
  | `uuid` | UUID |
  | `bios` | Seriale, BIOS |
  | `schedaMadre` | SchedaMadre |
  | `processore` | Processore |
  | `ram` | RAM, RAMGB |
  | `dischi` | Dischi |
  | `monitor` | Monitor |
  | `sistema`, `versione` | Sistema, Descrizione |
  | `antivirus` | Antivirus |
  | `collegamento` | Rete.Collegamento, se nelle due letture la scheda principale c'è ed è la stessa (stesso MAC) |
  | `rete` | Rete |
  | `stampanti` | Stampanti |
  | `ipStampanti` | IP delle stampanti con lo stesso nome e la stessa porta |
  | `condivisioni` | Condivisioni |
  | `unitaRete` | UnitaRete |
  | `profili` | Profili |
  | `programmi` | Programmi, AccessoRemoto |
  | `attivazione` | Attivazione |

  Le chiavi copiate escono da `nuovo.Errori`. Restano in errore, e fuori dal risultato, `collegamento` se la scheda manca in una delle due letture o è un'altra, e `ipStampanti` se una stampante con porta non ha nel vecchio la sua (gli IP ritrovati si copiano lo stesso). Le chiavi si guardano in ordine fisso, `rete` prima di `collegamento` e `stampanti` prima di `ipStampanti`: queste due guardano scheda e code dopo la copia. Controllare i nomi esatti dei campi in `asset.go` e in `script.go` (ogni `try/catch` dello script scrive una chiave).
- [ ] **Passo 4:** `go test ./internal/asset/` → PASS (anche `TestParseSegnaposto`).
- [ ] **Passo 5: commit** «Inventario: seriali segnaposto e unione delle parti non lette».

### Compito 2: disegni nel pacchetto xlsx

**File:**
- Modificare: `windows/internal/xlsx/xlsx.go`
- Test: `windows/internal/xlsx/xlsx_test.go`

**Interfacce:**
- Produce:

```go
// Disegno sono le forme di un foglio: rettangoli arrotondati con testo e
// linee diritte agganciate. Misure in pixel.
type Disegno struct {
	Forme []Forma
	Linee []Linea
}
type Forma struct {
	ID         string // unico nel disegno; lo usano le linee
	Testo      string // "\n" va a capo
	X, Y, W, H int    // angolo in alto a sinistra e misure
	Zona       bool   // zona: riempimento chiaro e testo in alto; altrimenti dispositivo
}
type Linea struct{ Da, A string } // ID di due forme
// Sheet riceve il campo nuovo Disegno *Disegno.
```

Regole fissate:
- Un foglio con `Disegno != nil` non ha riga bloccata, filtro né `definedName` del filtro; tutte le colonne larghe `8.7109375` (64 px), righe alte 15 punti (20 px) con `<sheetFormatPr defaultRowHeight="15" customHeight="1"/>`. Le sue righe di testo (`Header`, `Rows`) si scrivono lo stesso.
- Se `Disegno` ha almeno una forma: parte `xl/drawings/drawing{k}.xml` (k da 1, nell'ordine dei fogli), Override con tipo `application/vnd.openxmlformats-officedocument.drawing+xml`, `xl/worksheets/_rels/sheet{n}.xml.rels` con `Id="rId1"`, `Type` = `nsRel+"/drawing"`, `Target="../drawings/drawing{k}.xml"`, e `<drawing r:id="rId1"/>` subito prima di `</worksheet>`. `xmlns:r` (= `nsRel`) va sulla radice di **ogni** `<worksheet>`.
- Ogni forma è un `xdr:twoCellAnchor editAs="absolute"` con `from`/`to` calcolati dai passi fissi (colonna = x/64, offset = (x%64)·9525 EMU; riga = y/20, offset = (y%20)·9525) e un `xdr:sp` con `a:prstGeom prst="roundRect"`, riempimento e bordo `a:srgbClr` (zone: riempimento `EEF3F8`, bordo `8FA3B8`, testo 10 pt grassetto in alto; dispositivi: riempimento `FFFFFF`, bordo `1F3A5F`, testo 9 pt centrato), testo scuro `1A2433`.
- Ogni linea è un `xdr:cxnSp` con `a:prstGeom prst="straightConnector1"`, `a:stCxn`/`a:endCxn` (id numerico della forma e punto di aggancio del rettangolo: 0 sopra, 1 sinistra, 2 sotto, 3 destra), `a:xfrm` dal punto di partenza a quello di arrivo (`flipH`/`flipV` se va a sinistra o in alto). Aggancio: se B sta sotto A di più di metà altezza, da sotto A a sopra B; se sta sopra, il contrario; altrimenti dal lato destro o sinistro. Linee verso un ID che non esiste: si saltano.
- `cNvPr id` unici nel disegno, da 2 in su; `name` con il testo della forma, senza a capo.
- Riferimento: la prova del 17/12 `/tmp/claude-0/s/562569850086/scratchpad/spike-xlsx/fa.py` (se c'è ancora), che LibreOffice 24.2 apre e disegna bene; lì c'è anche un `bentConnector3` da **non** usare.

- [ ] **Passo 1: test che fallisce.** `TestDisegno`: due fogli, il secondo con `Disegno{Forme: [zona "z" 40,40,400,200; nodo "a" 60,90,104,44; nodo "b" 300,300,104,44], Linee: [{"a","b"}, {"a","manca"}]}` e `Rows: [][]string{{"Mappa"}}`. Controlla: le parti `xl/drawings/drawing1.xml` e `xl/worksheets/_rels/sheet2.xml.rels`; Override del disegno in `[Content_Types].xml`; nel foglio 2 l'attributo `r:id` di `<drawing>` vale `"rId1"` letto con il tag a namespace completo (`"http://schemas.openxmlformats.org/officeDocument/2006/relationships id,attr"`: dà `""` se manca `xmlns:r`); niente `pane` né `autoFilter` nel foglio 2 e un solo `definedName` (quello del foglio 1); nel disegno 3 `xdr:sp` e 1 `xdr:cxnSp` (la linea verso «manca» saltata), `cNvPr id` tutti diversi, `stCxn`/`endCxn` che puntano agli id delle forme «a» e «b»; la forma «a» ha `from` colonna 0, offset 60·9525, riga 4, offset 10·9525. `TestDisegnoXmllint`: se `xmllint` c'è (`exec.LookPath`), ogni parte passa `xmllint --noout`; altrimenti `t.Skip`. `TestWrite` di oggi resta verde, con in più `xmlns:r` sulla radice di ogni foglio.
- [ ] **Passo 2:** `cd windows && go test ./internal/xlsx/` → FAIL.
- [ ] **Passo 3: implementare** in `xlsx.go`. Le parti restano testo XML con `xml.Header` davanti; testi con `esc` e `pulisci`; l'output resta identico byte per byte a parità di dati.
- [ ] **Passo 4:** `go test ./internal/xlsx/` → PASS.
- [ ] **Passo 5: commit** «Inventario: forme e linee agganciate nell'Excel».

### Compito 3: opzioni della mappa per l'inventario

**File:**
- Modificare: `core/src/engine/topology.ts`, `core/src/ui/netmap.tsx`
- Test: `core/test/netmap.test.ts`

**Interfacce:**
- Produce:

```ts
export interface OpzioniMappa {
  /** Mappa dell'inventario: niente «questo PC» (né nodo, né «Rete di questo PC», né note sul suo traffico),
   *  zona locale «Rete <sottorete>» presa da scan.infra.inventory.subnet, nessun limite di dispositivi nelle altre reti. */
  inventario?: boolean;
  /** Etichetta per MAC (minuscole con «:») o per IP: vince sul nome del dispositivo. */
  etichette?: Record<string, string>;
  /** MAC (minuscole con «:») o IP dei dispositivi abbinati a un PC salvato: se il tipo è «unknown» diventa «pc». */
  pc?: string[];
}
export function buildNetworkMap(scan: Scan, analysis?: Analysis, opzioni?: OpzioniMappa): NetworkMap;
// NetMapProps riceve opzioni?: OpzioniMappa, passato a buildNetworkMap (e nelle dipendenze di useMemo).
```

Nota: in `buildNetworkMap` esiste già una variabile locale `labels` (righe 193-198): il parametro si chiama
`opzioni`. Senza `opzioni` la mappa resta identica a oggi.

- [ ] **Passo 1: test che fallisce.** In `netmap.test.ts`, una Scan finta `{schema: 1, agent: {name: 'STARNET Polaris', version: '', platform: 'windows', startedAt: '2026-12-17T10:00:00Z', durationMs: 0}, adapters: [], errors: [], gateway: {ip: '192.168.1.1'}, infra: {inventory: <192.168.1.0/24 con il gateway .1, un host con self: true e altri 5>, remote: [<10.0.0.0/24 con 20 host>]}}`. `test('mappa dell\'inventario')` con `{inventario: true, etichette: {'aa:bb:cc:dd:ee:01': 'Reception 1', '192.168.1.30': 'Stampante sala'}, pc: ['192.168.1.31']}` controlla: nessun nodo con etichetta `'Questo PC'` e nessun nodo con `self`; nessuna zona con `'questo PC'` nell'etichetta; zona locale `'Rete 192.168.1.0/24'`; tutti i 20 host remoti sono nodi; il nodo con quel MAC ha etichetta `'Reception 1'`, quello .30 `'Stampante sala'`; il .31 (senza indizi di tipo) ha `kind === 'pc'`; nessuna nota contiene `'questo PC'`; ogni collegamento ha `from` e `to` tra gli id di nodi e zone, oppure non c'è. I test esistenti (compreso `'Rete di questo PC · AMBULATORI'`) restano verdi.
- [ ] **Passo 2:** `cd core && npx vitest run test/netmap.test.ts` → FAIL.
- [ ] **Passo 3: implementare.** Con `inventario`: i segni `self` dell'inventario si ignorano; la zona locale prende `subnet` ed etichetta dall'inventario; ogni sottorete remota è una zona anche se ne contiene un'altra; un host segnato come gateway che non è il gateway della Scan resta un dispositivo della sua rete; `MAX_DISCOVERED` non si applica e niente nota «altri N dispositivi»; niente note 237 e 705; un collegamento verso un nodo che non esiste (per esempio `'internet'` senza gateway) non si aggiunge. Etichette e `pc` si applicano in `nodeOf`, dopo `classifyHost`. In `netmap.tsx` solo il passaggio della prop.
- [ ] **Passo 4:** `npx vitest run test/netmap.test.ts && npm run typecheck` → PASS.
- [ ] **Passo 5: commit** «Inventario: mappa senza questo PC, con etichette e senza limite».

### Compito 4: riassunto del PC nel motore

**File:**
- Creare: `core/src/engine/inventario.ts` (parte del riassunto)
- Modificare: `core/src/engine/document.ts` (esportare due aiuti)
- Test: `core/test/inventario-riassunto.test.ts`

**Interfacce:**
- Produce:

```ts
export interface ProblemaPC { gravita: 'Critico' | 'Attenzione'; area: string; problema: string; cosaFare: string }
export interface RiassuntoPC {
  voto: string;          // "72 su 100, discreta"
  frase: string;         // analysis.headline
  problemi: ProblemaPC[];
  schedaVideo: string;
  saluteDischi: string;
  spazio: string;
  bitlocker: string;
  tpm: string;
  secureBoot: string;
  windows11: string;     // "—" se manca (Windows Server)
}
export function riassuntoPC(scan: Scan, versione: string, generato: string): { riassunto: RiassuntoPC; html: string };
// in document.ts:
export function maschera(s: string): string;   // scrub6(scrub(s)), senza esc
export function testoGpu(g: PcGpu): string;     // la riga «Video» del documento (oggi in linea a document.ts:317)
```

Regole (spec 6.10):
- Un'analisi sola: `const a = analyze(scan)`; `html = renderDocument(scan, a, {version: versione, generated: generato})`, cioè lo stesso documento di `reportHtml`.
- `problemi`: i finding con `severity` `crit` («Critico») o `warn` («Attenzione»), nell'ordine dell'analisi; `area` = `CATEGORY_LABELS[f.category]`; `problema` = `` `${f.title}: ${f.value}` ``; `cosaFare` = titoli delle azioni (`f.actions`, dal catalogo delle azioni) uniti da `"; "`, oppure `f.verdict` se non ce ne sono.
- `schedaVideo`: `scan.pc.gpus` con `testoGpu`, uniti da `"; "`.
- `saluteDischi`: i finding `pc.disk.*`, `` `${f.title}: ${f.value}` `` uniti da `"; "`.
- `spazio`: i finding `pc.space.<lettera>`, `` `${lettera}: ${f.value}` `` uniti da `"; "` (es. «C: 9,8 GB su 237 GB (4 %)»: controllare il formato di `value`).
- `bitlocker`, `tpm`, `secureBoot`, `windows11`: `value` dei finding `pc.encryption`, `pc.tpm`, `pc.secureboot`, `pc.win11`.
- Ogni campo senza dati vale `"—"`. Ogni testo passa da `maschera` (gli IP pubblici, per esempio nel verdetto di `router.upnp`, diventano «[IP pubblico]»).
- L'identità di rete di spec 6.10 (MAC e IPv4 delle schede) non sta nel riassunto: la ricava il Go dall'analisi salvata (compito 7), così si abbinano anche i PC della prima consegna senza far girare il motore.

- [ ] **Passo 1: test che fallisce.** Con `clinicScan` (`core/src/demo/clinic.ts`): `riassuntoPC(scan, '0.13.1', '17/12/2026 alle 10:15')` dà `voto` che corrisponde a `/^\d{1,3} su 100, (ottima|buona|discreta|critica)$/`, `frase === analyze(scan).headline`, ogni problema con `gravita` in `['Critico', 'Attenzione']` e il numero di problemi uguale ai finding crit+warn; `schedaVideo`, `saluteDischi`, `spazio` diversi da `"—"`; `html` che contiene `'<!doctype html>'` e `'17/12/2026 alle 10:15'`. Una copia della scan con `gateway.upnp` e IP esterno pubblico `'203.0.113.7'` (guardare in `analyze.ts` vicino alla riga 1264 quale campo usa) dà un problema con `'[IP pubblico]'` e nessun testo con `'203.0.113.7'`. Una copia con sistema Windows Server (guardare cosa fa sparire `pc.win11`) dà `windows11 === '—'`. `testoGpu` di `{name: 'Intel UHD 620', vramMB: 1024, driverDate: '2025-11-05'}` uguale alla riga «Video» del documento.
- [ ] **Passo 2:** `npx vitest run test/inventario-riassunto.test.ts` → FAIL.
- [ ] **Passo 3: implementare** `riassuntoPC` in `inventario.ts`; in `document.ts` sostituire il testo in linea della riga «Video» con `testoGpu` ed esportare `maschera`.
- [ ] **Passo 4:** `npx vitest run && npm run typecheck` → PASS (tutti i test, il documento non cambia).
- [ ] **Passo 5: commit** «Inventario: riassunto del PC nel motore».

### Compito 5: rete dell'inventario nel motore

**File:**
- Modificare: `core/src/engine/inventario.ts`
- Test: `core/test/inventario-rete.test.ts`

**Interfacce:**
- Consuma: `buildNetworkMap(scan, undefined, opzioni)` e `OpzioniMappa` (compito 3); `classifyHost` e `KIND_LABEL` (`devicetype.ts`).
- Produce (nomi JSON uguali ai tipi Go del compito 6):

```ts
export interface PcRete { id: string; nome: string; stanza: string; nomeComputer: string; mac: string[]; ipv4: string[] } // ipv4 in CIDR
export interface ScansioneRete { file?: string; salvato: string; nomeComputer: string; inventory: Inventory }
export interface IngressoRete { pc: PcRete[]; scansioni: ScansioneRete[]; nuova?: ScansioneRete }
export interface DispositivoRete {
  nome: string; tipo: string; ip: string; mac: string; macCasuale: boolean; produttore: string; dns: string;
  netbios: string; servizi: string; postazione: string; stanza: string; riconosciutoDa: '' | 'MAC' | 'IP' | 'nome';
  rete: string; vistoDa: string; ultimaVolta: string;
}
export interface VistoInRete { stato: 'visto' | 'non visto' | 'non controllato'; ip: string; mac: string; come: '' | 'MAC' | 'IP' | 'nome' }
export interface Collegamento { da: string; a: string; tipo: string; zona: string; ip: string }
export interface MappaExcel {
  larghezza: number; altezza: number;
  zone: { id: string; nome: string; x: number; y: number; w: number; h: number }[]; // angolo in alto a sinistra
  nodi: { id: string; nome: string; ip: string; tipo: string; x: number; y: number }[]; // centro, come MapNode
  linee: { da: string; a: string }[];
}
export interface Anteprima { dispositivi: number; gia: number; nuovi: number; abbinati: number; pcNonSalvati: { nome: string; ip: string }[]; pcNonVisti: string[] }
export interface EsitoRete {
  dispositivi: DispositivoRete[]; postazioni: Record<string, VistoInRete>; collegamenti: Collegamento[];
  mappa: MappaExcel; scan: Scan | null; opzioni: OpzioniMappa; reti: string[]; anteprima?: Anteprima;
}
export function inventarioRete(i: IngressoRete): EsitoRete;
```

Regole (spec 6.7-6.9, 6.11, 6.12):
- **MAC:** minuscole con «:» (`aa-BB-…` → `aa:bb:…`) per PC e dispositivi. MAC casuale: `randomMac` dell'host, o secondo carattere in `2 6 a e`.
- **Somma** (`nuova` esclusa): scansioni in ordine di `salvato`; chiave `` `${subnet}|mac:${mac}` `` se il MAC c'è e non è casuale, altrimenti `` `${subnet}|ip:${ip}` ``. I campi presenti nella più recente vincono, `services` e `roles` si uniscono, `self` si toglie, `vistoDa` = nomi dei PC delle scansioni (senza doppioni, uniti da `", "`), `ultimaVolta` = `salvato` più recente.
- **Abbinamento** di ogni dispositivo, in ordine: MAC tra quelli di un PC; poi IP (solo senza MAC o con MAC casuale) uguale a un IPv4 di un PC; poi nome: `netbios` uguale ai primi 15 caratteri di `nomeComputer`, o la prima parte del nome DNS uguale a `nomeComputer`, senza maiuscole. Se in un passo corrispondono più PC, quel passo non abbina. `postazione` e `stanza` del PC abbinato (nome postazione, o `nomeComputer` se vuoto).
- **Stato dei PC:** «visto» con almeno un dispositivo abbinato (`ip`, `mac`, `come` del più recente); «non visto» con un IPv4 dentro una sottorete scansionata; altrimenti «non controllato».
- **Dispositivi:** `tipo` = `KIND_LABEL[kind]` da `classifyHost` (gateway della scansione più recente come `gatewayIp`), «PC» se abbinato e sconosciuto; `servizi` uniti da `", "`; `rete` = sottorete. Ordine: rete, poi IP numerico.
- **Scan finta** (`null` senza scansioni): `{schema: 1, agent: {name: 'STARNET Polaris', version: '', platform: 'windows', startedAt: <salvato più recente>, durationMs: 0}, adapters: [], errors: [], gateway: <{ip, mac} dell'host gateway della scansione più recente, se c'è>, infra: {inventory: <sottorete della scansione più recente>, remote: <le altre>}}`; ogni inventario sommato ha `subnet`, `scanned` = numero di host, `startedAt`, `durationMs: 0`, `hosts`. Due dispositivi con lo stesso IP nella stessa sottorete: nella Scan finta resta il più recente (nel foglio ci sono tutti e due).
- **Opzioni:** `{inventario: true, etichette: <MAC o IP di ogni dispositivo abbinato → nome postazione>, pc: <MAC o IP dei dispositivi abbinati>}`.
- **Mappa per Excel:** `buildNetworkMap(scan, undefined, opzioni)`; coordinate arrotondate a interi; `linee`: una da ogni zona al nodo gateway, se c'è, più i collegamenti tra due nodi; i collegamenti `lan` (nodo → la sua zona) non diventano linee.
- **Collegamenti** (foglio Rete): ogni dispositivo → la sua zona «nella rete», in tutte le zone (nella mappa i collegamenti `lan` ci sono solo nella rete locale, che cambia con la scansione più recente), poi gli altri collegamenti della mappa e zona → gateway; `tipo`: `cable` «cavo», `wifi` «Wi-Fi», `routed` «attraverso il router», `internet` «Internet», zona → gateway «nella rete»; `da`/`a` etichette di nodi e zone; `zona` = etichetta della zona del nodo di partenza; `ip` = IP del nodo di partenza.
- **Anteprima** (solo con `nuova`): `dispositivi` = host della scansione nuova (il PC che scansiona compreso); `gia` = quelli la cui chiave c'è già nella somma; `nuovi` = differenza; `abbinati` = quelli abbinati a un PC; `pcNonSalvati` = non abbinati, con `netbios` e tipo `pc`, `laptop` o `server`, come `{nome: netbios, ip}`; `pcNonVisti` = PC con un IPv4 nella sottorete nuova e nessun dispositivo abbinato in questa scansione (nome postazione, o `nomeComputer`).
- **Reti:** sottoreti scansionate, ordinate.

- [ ] **Passo 1: test che fallisce.** Con aiuti `host(ip, p)` e `scansione(salvato, nomeComputer, subnet, hosts)`: `test('somma per MAC')` (stesso MAC, IP .20 poi .21 → un dispositivo con `ip: '…21'`, `vistoDa: 'PC-01, PC-02'`, `ultimaVolta` = la più recente; `services` `['http']` poi `['https']` → `servizi: 'http, https'`); `test('MAC casuale per IP')`; `test('self tolto')`; `test('abbinamento')` con 4 casi: MAC; IP con MAC casuale; un dispositivo con MAC vero diverso da quello del PC e IP del PC **non** abbinato; netbios `'AMMINISTRAZIONE'` con `nomeComputer: 'AMMINISTRAZIONE01'` → `'nome'`; DNS `'pc-01.clinica.local'` con `'PC-01'` → `'nome'`; `test('ambiguo')` (due PC con lo stesso MAC di dock: si passa a IP e nome; nessuno → non abbinato); `test('un PC, più dispositivi')` (cavo e Wi-Fi → `stato: 'visto'`); `test('stati')` (non visto, non controllato); `test('anteprima')` con numeri esatti; `test('rete grande')`: 300 host in una seconda sottorete → 300 dispositivi in quella rete, tutti i nodi in `mappa.nodi`, id unici, ogni linea tra id esistenti, nessun nodo `'Questo PC'`; `test('stesso IP, MAC diversi')` → 2 dispositivi, 1 nodo; `test('senza scansioni')` → `scan: null`, `dispositivi: []`.
- [ ] **Passo 2:** `npx vitest run test/inventario-rete.test.ts` → FAIL.
- [ ] **Passo 3: implementare** `inventarioRete` in `inventario.ts`.
- [ ] **Passo 4:** `npx vitest run && npm run typecheck` → PASS.
- [ ] **Passo 5: commit** «Inventario: somma delle scansioni, abbinamento e mappa nel motore».

### Compito 6: motore dell'inventario in goja

**File:**
- Modificare: `core/src/engine/global.ts`, `core/test/engine.test.ts`, `windows/internal/engine/engine.go`, `windows/internal/engine/engine_test.go`
- Creare: `windows/internal/inventario/motore.go`, `windows/internal/engine/testdata/clinica.json`

**Interfacce:**
- Consuma: `riassuntoPC` (compito 4), `inventarioRete` (compito 5).
- Produce, lato JS: `PolarisEngine.riassuntoPcJson(scanJson, versione, generato): string` → `{"riassunto": RiassuntoPC, "html": string}`; `PolarisEngine.inventarioReteJson(ingressoJson): string` → `EsitoRete`.
- Produce, lato Go (`engine`): `func (e *Engine) Riassunto(scanJSON []byte, versione, generato string) ([]byte, error)` e `func (e *Engine) Rete(ingresso []byte) ([]byte, error)`, con `e.mu` come gli altri metodi. `generato` ha il formato di `report --html`: `time.Now().Format("02/01/2006 alle 15:04")`.
- Produce, lato Go (`inventario/motore.go`, solo tipi):

```go
// Motore è la parte del motore TypeScript che serve all'inventario (*engine.Engine).
type Motore interface {
	Riassunto(scanJSON []byte, versione, generato string) ([]byte, error)
	Rete(ingresso []byte) ([]byte, error)
}
type Riassunto struct { // json: voto, frase, problemi, schedaVideo, saluteDischi, spazio, bitlocker, tpm, secureBoot, windows11
	Voto, Frase string; Problemi []Problema
	SchedaVideo, SaluteDischi, Spazio, BitLocker, TPM, SecureBoot, Windows11 string
}
type Problema struct{ Gravita, Area, Problema, CosaFare string } // gravita, area, problema, cosaFare
type IngressoRete struct { PC []PCRete; Scansioni []Scansione; Nuova *Scansione } // pc, scansioni, nuova,omitempty
type PCRete struct { ID, Nome, Stanza, NomeComputer string; MAC, IPv4 []string } // id, nome, stanza, nomeComputer, mac, ipv4
type Scansione struct { File, Salvato, NomeComputer string; Inventory json.RawMessage } // file,omitempty, salvato, nomeComputer, inventory
type EsitoRete struct { // dispositivi, postazioni, collegamenti, mappa, scan, opzioni, reti, anteprima,omitempty
	Dispositivi []Dispositivo; Postazioni map[string]VistoInRete; Collegamenti []Collegamento
	Mappa Mappa; Scan, Opzioni json.RawMessage; Reti []string; Anteprima *Anteprima
}
type Dispositivo struct { Nome, Tipo, IP, MAC string; MACCasuale bool; Produttore, DNS, NetBIOS, Servizi, Postazione, Stanza, RiconosciutoDa, Rete, VistoDa, UltimaVolta string }
type VistoInRete struct{ Stato, IP, MAC, Come string }
type Collegamento struct{ Da, A, Tipo, Zona, IP string }
type Mappa struct { Larghezza, Altezza int; Zone []ZonaMappa; Nodi []NodoMappa; Linee []LineaMappa }
type ZonaMappa struct { ID, Nome string; X, Y, W, H int }
type NodoMappa struct { ID, Nome, IP, Tipo string; X, Y int }
type LineaMappa struct{ Da, A string }
type Anteprima struct { Dispositivi, Gia, Nuovi, Abbinati int; PCNonSalvati []NomeIP; PCNonVisti []string } // pcNonSalvati, pcNonVisti
type NomeIP struct{ Nome, IP string }
```

I tag JSON sono esattamente i nomi TypeScript del compito 5 (`macCasuale`, `riconosciutoDa`, `ultimaVolta`, `vistoDa`, `dns`, `netbios`…).

- [ ] **Passo 1: fixture.** Scrivere `clinicScan` in JSON: uno script usa e getta nella cartella degli appunti, per esempio `esporta.ts` con `import { clinicScan } from '/home/user/Lanterna/core/src/demo/clinic'; process.stdout.write(JSON.stringify(clinicScan));`, poi `cd core && npx vite-node <script> > ../windows/internal/engine/testdata/clinica.json`. Controllare che sia JSON valido e che abbia `pc` e `infra.inventory`.
- [ ] **Passo 2: test che falliscono.** In `engine.test.ts` estendere il cast di riga 341 con le due funzioni nuove e chiamarle nel bundle eseguito in `vm` (riassunto della scan dimostrativa con `voto` non vuoto; rete con una scansione → `dispositivi.length > 0`). In `engine_test.go`: `TestRiassunto` e `TestRete` decodificano l'uscita con `json.Decoder.DisallowUnknownFields()` in `inventario.Riassunto` (dentro `{riassunto, html}`) e `inventario.EsitoRete`; con `clinica.json` controllano `Voto`, `Frase`, `SchedaVideo` non vuoti, `html` che inizia con `<!doctype html>`; per la rete, ingresso con un PC (`mac` = MAC del primo adattatore della fixture) e una scansione (`inventory` = `infra.inventory` della fixture): `len(Dispositivi) == len(hosts)`, `Mappa.Nodi` non vuoto, `Scan` diverso da `null`, il PC «visto».
- [ ] **Passo 3:** `cd core && npx vitest run test/engine.test.ts` → FAIL; `cd windows && go test ./internal/engine/` → FAIL.
- [ ] **Passo 4: implementare** le due funzioni in `global.ts`, i tipi in `motore.go`, i metodi in `engine.go`; `Load` controlla anche le due funzioni nuove (un `engine.js` vecchio fa fallire `Load`: rifare `npm run build`).
- [ ] **Passo 5:** `cd core && npm test && npm run build`, poi `cd ../windows && go test ./internal/engine/ ./internal/inventario/` → PASS; il test del bundle conferma ES2015.
- [ ] **Passo 6: commit** «Inventario: riassunto e rete del motore in goja».

### Compito 7: strutture e cache

**File:**
- Creare: `windows/internal/inventario/strutture.go`, `windows/internal/inventario/cache.go`
- Modificare: `windows/internal/inventario/inventario.go`
- Test: `windows/internal/inventario/strutture_test.go`, `windows/internal/inventario/inventario_test.go`

**Interfacce:**
- Produce:

```go
const Radice = "." // id della struttura della prima consegna, nella radice di Inventario
type Struttura struct { // json: id, nome, cartella, pc, aggiornato, salvato, errore
	ID, Nome, Cartella string // Cartella: percorso completo
	PC                 int    // file PC\*.json, contati senza aprirli
	Aggiornato         string // RFC 3339, per l'ordine; se manca vale creato
	Salvato            string // RFC 3339 dell'ultimo salvataggio vero; vuoto se aggiornato manca [revisione, 20/12]
	Errore             string // inventario.json illeggibile: non si può scegliere
}
func Strutture(radice string) ([]Struttura, error)          // dalla più recente; radice assente → nil, nil
func NuovaStruttura(radice, nome string) (Struttura, error) // crea anche Inventario\ se manca
func Trova(radice, id string) (Struttura, error)            // ErrSconosciuto se non c'è o ha Errore
func NomeCartella(nome string) string                       // regole di 6.1, senza « (2)»
// Leggi usa la cache. Stato cambia così:
type Stato struct { // json: struttura, creato, aggiornato, cartella, errore, pc, scansioni, ultima, firma, firmaScansioni
	Struttura, Creato, Aggiornato, Cartella, Errore string
	PC        []Riga
	Scansioni int              // file Rete\*.json
	Ultima    *UltimaScansione // la più recente: {salvato, nomeComputer}; nil senza scansioni
	Firma     string           // cambia quando cambia un file di PC\, Rete\ o nomi.json
	FirmaScansioni string      // solo i file Rete\: non cambia salvando nomi o PC [revisione, 20/12]
}
type UltimaScansione struct{ Salvato, NomeComputer string }
```

Regole (spec 6.1, 6.2, 6.15):
- `info` ha il campo nuovo `aggiornato` (`omitempty`).
- `NomeCartella`: `< > : " / \ | ? *` e caratteri di controllo → `-`; spazi ripetuti → uno; spazi ai lati e punti in fondo tolti; al massimo 40 caratteri (rune), poi di nuovo senza punti e spazi in fondo; vuoto → «Struttura»; CON, PRN, AUX, NUL, COM1-9, COM¹-³, LPT1-9, LPT¹-³, CONIN$, CONOUT$ (anche con estensione e con spazi prima del punto, come `isReservedName` di Go [revisione, 20/12]), PC, Rete, Documenti, Foto, Vecchi, senza maiuscole → «Struttura » davanti.
- `NuovaStruttura`: nome controllato come oggi (`testo`, 80 caratteri, obbligatorio); doppione di una struttura in elenco (senza maiuscole e spazi in più) → `TestoNonValido("C'è già la struttura «X»: sceglila dall'elenco")`, con X il nome già salvato; cartella già esistente (anche non struttura), senza maiuscole, o che darebbe al suo Excel il nome di quello della radice [revisione, 20/12] → « (2)», « (3)»…; scrive solo la cartella e `inventario.json` `{schema, struttura, creato}`.
- `Strutture`: legge `radice\inventario.json` (id `Radice`) e `radice\*\inventario.json`, un livello; ignora `.tmp-*`, `~$*`, `.~lock.*#`; ordina per `Aggiornato` decrescente.
- `Trova`: cerca l'id nell'elenco; mai un percorso costruito da quello che arriva.
- Cache (package): per ogni file `PC\*.json` e per `inventario.json`, valore decodificato tenuto finché non cambiano dimensione e data. Nella voce del PC: `filePC` senza `scan`, più l'**identità di rete** ricavata dall'analisi salvata (`scan.adapters[].mac` e `.ipv4`, più `asset` MAC), più il riassunto (dal file, o calcolato in memoria dal compito 10). Una variabile di pacchetto conta le decodifiche, per i test.
- `Crea` sparisce (al suo posto `NuovaStruttura`); `Attivo` diventa interno. I test vecchi si adattano.

- [ ] **Passo 1: test che falliscono.** `TestNomeCartella` (tabella): `"Clinica Rossi"`→`"Clinica Rossi"`; `` `A<B>C:D"E/F\G|H?I*J` ``→`"A-B-C-D-E-F-G-H-I-J"`; `"  Studio   Bianchi  "`→`"Studio Bianchi"`; `"Studio..."`→`"Studio"`; `"..."`→`"Struttura"`; `"CON"`→`"Struttura CON"`; `"com1.txt"`→`"Struttura com1.txt"`; `"vecchi"`→`"Struttura vecchi"`; 50 «a» → 40 «a»; `"Studio 😀"` resta; `"A\tB"`→`"A-B"`. `TestNuovaStruttura`: crea `Clinica Rossi\inventario.json` e nient'altro; `"clinica  ROSSI"` → errore con il testo esatto sopra; con una cartella `Studio` senza `inventario.json` già presente, «Studio» va in `Studio (2)`; `"CON"` va in `Struttura CON`. `TestStrutture`: radice della prima consegna (`inventario.json` senza `aggiornato`, 2 file PC più `.tmp-1` e `~$x.json`), `B` con `aggiornato` più recente, `C` con `inventario.json` rotto → ordine `B`, `.`, `C`; `PC` = 2 per la radice; `C.Errore` non vuoto; `Trova(r, "C")` e `Trova(r, "..\\x")` → `ErrSconosciuto`. `TestCache`: `Leggi` due volte → nessuna decodifica in più; si riscrive un file PC con un'altra dimensione → una decodifica, `Firma` diversa.
- [ ] **Passo 2:** `go test ./internal/inventario/` → FAIL.
- [ ] **Passo 3: implementare.**
- [ ] **Passo 4:** `go test ./internal/inventario/` → PASS.
- [ ] **Passo 5: commit** «Inventario: più strutture nella cartella Inventario e cache dei file».

### Compito 8: controllo dei doppioni e salvataggio con l'OK

**File:**
- Creare: `windows/internal/inventario/salva.go`
- Modificare: `windows/internal/inventario/inventario.go`
- Test: `windows/internal/inventario/salva_test.go`

**Interfacce:**
- Consuma: `asset.NumeroDiSerie`, `asset.UUIDValido`, `asset.Chiave`, `asset.UnisciMancanti` (compito 1); `Motore`, `Riassunto` (compito 6); cache (compito 7).
- Produce:

```go
const (
	EsitoNuovo         = "nuovo"
	EsitoSalvato       = "salvato"
	EsitoStessoSeriale = "stesso-seriale" // hardware uguale, nome diverso
	EsitoStessoNome    = "stesso-nome"    // hardware ignoto, nome uguale, chiave diversa
	EsitoAltroSeriale  = "altro-seriale"  // hardware diverso, nome uguale
)
type Controllo struct { // json: esito, altro, nomi
	Esito string
	Altro *Riga // il PC salvato trovato (nil per «nuovo»)
	Nomi  Nomi  // valori iniziali: nomi salvati per «salvato», nome iniziale altrimenti
}
func Controlla(dir string, a *asset.Asset) (Controllo, error)
type Salvataggio struct {
	Asset       *asset.Asset
	Scan        json.RawMessage
	Versione    string
	Esito       string // quello visto dal tecnico
	Altro       string // id del PC visto ("" per «nuovo»)
	Sostituisci bool   // per gli esiti con scelta: true = «Sì, sostituiscilo»
	Nomi        Nomi
	Motore      Motore // nil: niente riassunto né documento
}
type Salvato struct{ ID, Nome, Salvato, Avviso string } // json: id, nome, salvato, avviso
func Salva(dir string, r Salvataggio) (Salvato, error)
var ErrCambiato = errors.New("nel frattempo l'inventario è cambiato: controlla di nuovo prima di salvare")
func ImpostaNomi(dir string, modifiche map[string]Nomi) error // sostituisce ImpostaNomi(dir, id, v)
func PartiNonLette(a *asset.Asset) []string
```

Regole (spec 6.4, 6.5, 6.14):
- Confronto con ogni PC salvato, come nella tabella di 6.4 (la prima riga che vale vince; tra più PC con lo stesso esito vince quello salvato più di recente). Hardware «uguale» se UUID valido uguale o `NumeroDiSerie` uguale e non vuoto su tutti e due; «diverso» se non uguale e almeno uno dei due dati è valido su tutti e due con valori diversi; altrimenti «ignoto». Nome = nome del computer senza maiuscole. `Chiave` ricalcolata sui due lati. Il MAC non conta.
- `Salva` ripete `Controlla` sotto il blocco; se `Esito` o `Altro` non coincidono → `ErrCambiato`. Per gli esiti con scelta `Sostituisci` decide; nome postazione obbligatorio (`TestoNonValido("Scrivi il nome della postazione")`); nomi controllati con `ControllaNomi`.
- Riassunto: `Motore.Riassunto(scan, versione, ora formattata "02/01/2006 alle 15:04")` **prima** di prendere il blocco; se fallisce o `Motore` è nil, il PC si salva lo stesso, senza riassunto e documento, e `Avviso` = «Riassunto e documento del PC non creati: …».
- «salvato»: stesso id del PC trovato; `asset.UnisciMancanti(nuovo, vecchio)` con l'asset salvato.
- «nuovo» e «No, tienili tutti e due»: id nuovo (`idPC`); se il file c'è già, `_2`, `_3`… accorciando la base perché l'id resti entro 100 caratteri e valido per `reID`.
- «Sì, sostituiscilo»: id nuovo come sopra (se coincide con quello vecchio prende `_2`); poi in ordine: file nuovo; `nomi.json` con i nomi sull'id nuovo e senza il vecchio; spostamento di `PC\<vecchio>.json` in `Vecchi\PC\<vecchio>-<AAAAMMGG-hhmmss>.json` e di `Documenti\<vecchio>.html` in `Vecchi\Documenti\` con lo stesso schema. Lo spostamento passa da una variabile di pacchetto (`spostaVecchio = rinomina`) che i test sostituiscono; se fallisce, il PC resta salvato e `Avviso` lo dice.
- File del PC: `filePC` con il campo nuovo `riassunto` (`*Riassunto`, `omitempty`); `Documenti\<id>.html` con l'HTML; `inventario.json` con `aggiornato`.
- `ImpostaNomi`: controlla tutte le modifiche prima di scrivere; un id sconosciuto → `ErrSconosciuto` e nessuna scrittura; una sola scrittura di `nomi.json`, poi `aggiornato` (anche «Salva le modifiche» è un OK).
- `PartiNonLette`: etichette delle chiavi di `Errori` in quest'ordine: computer «utente e modello», uuid «UUID», bios «numero di serie», schedaMadre «scheda madre», processore «processore», ram «RAM», dischi «dischi», monitor «monitor», sistema «sistema operativo», versione «versione di Windows», antivirus «antivirus», collegamento «tipo di collegamento», rete «rete», stampanti «stampanti», ipStampanti «IP delle stampanti», condivisioni «cartelle condivise», unitaRete «unità di rete», profili «profili», programmi «programmi», attivazione «attivazione»; chiavi sconosciute in fondo, così come sono.

- [ ] **Passo 1: test che falliscono.** `TestControlla` a tabella, una riga per ogni riga di 6.4 più: seriale «Unknown» su due PC con nomi diversi → `"nuovo"`; due PC salvati con lo stesso esito → vince il più recente; PC salvato con l'UUID d'esempio delle schede AMI (non valido), seriale e MAC, riletto con `Errori["bios"]` → `"stesso-nome"`. `TestSalvaNuovo` (motore finto): file con `riassunto`, `Documenti\<id>.html`, nomi, `aggiornato`; `Salvato.Nome` = nome dato. `TestSalvaGiaSalvato`: lettura con `Errori["bios"]` e seriale vuoto → nel file il seriale di prima e `Errori` senza `bios`. `TestSalvaSostituisci`: id nuovo, `nomi.json` senza l'id vecchio, vecchio file e documento in `Vecchi\PC` e `Vecchi\Documenti` con data e ora. `TestSalvaSostituisciInterrotto`: `spostaVecchio` che fallisce → file nuovo e vecchio presenti, nomi aggiornati, `Avviso` non vuoto, nessun errore. `TestSalvaIDUsato`: `_2`; base di 100 caratteri → id di 100 caratteri che finisce con `_2`. `TestSalvaCambiato`: esito visto «nuovo» ma il PC c'è già → `ErrCambiato`, nessun file nuovo. `TestSalvaMotoreRotto`: salvato senza riassunto e documento, `Avviso`. `TestImpostaNomi`: due righe in una scrittura; id sconosciuto → `ErrSconosciuto` e `nomi.json` invariato. `TestPartiNonLette`.
- [ ] **Passo 2:** `go test ./internal/inventario/` → FAIL.
- [ ] **Passo 3: implementare;** togliere `SalvaPC` e adattare i test vecchi.
- [ ] **Passo 4:** `go test ./internal/inventario/ ./internal/asset/` → PASS.
- [ ] **Passo 5: commit** «Inventario: controllo dei doppioni e salvataggio con l'OK».

### Compito 9: scansioni di rete salvate

**File:**
- Creare: `windows/internal/inventario/rete.go`
- Test: `windows/internal/inventario/rete_test.go`

**Interfacce:**
- Consuma: `Motore`, `IngressoRete`, `PCRete`, `Scansione`, `EsitoRete` (compito 6); cache (compito 7).
- Produce:

```go
// SalvaRete scrive Rete\<AAAAMMGG-hhmmss>-<nome computer>.json con
// {schema, salvato, polaris, nomeComputer, inventory}; dà il nome del file.
func SalvaRete(dir string, sc Scansione, versione string) (string, error)
// Rete prepara l'ingresso del motore con PC salvati, nomi e scansioni (più nuova, se c'è) e ne decodifica l'esito.
func Rete(dir string, m Motore, nuova *Scansione) (*EsitoRete, error)
```

Regole: data e ora del nome da `sc.Salvato`; nome del computer passato da `NomeCartella`; stesso secondo → `-2`, `-3`;
dopo il file, `aggiornato` in `inventario.json`.
L'ingresso ha per ogni PC: id, nome postazione, stanza, nome del computer, MAC e IPv4 dall'identità della cache
(compito 7). Scansioni ordinate per `salvato`. `m == nil` → errore «Motore di analisi non disponibile».

- [ ] **Passo 1: test che falliscono.** `TestSalvaRete`: nome `20261217-101500-PC-01.json`, campi del JSON; seconda nello stesso secondo → `…-PC-01-2.json`; nome `PC:01` → `PC-01`. `TestReteIngresso`: motore finto che registra l'ingresso: due PC (MAC di due adattatori più quello dell'asset, IPv4 in CIDR), nomi da `nomi.json`, due scansioni in ordine, `nuova` passata; l'esito decodificato torna uguale.
- [ ] **Passo 2:** `go test ./internal/inventario/ -run 'SalvaRete|ReteIngresso'` → FAIL.
- [ ] **Passo 3: implementare** `rete.go`.
- [ ] **Passo 4:** `go test ./internal/inventario/` → PASS.
- [ ] **Passo 5: commit** «Inventario: scansioni di rete salvate».

### Compito 10: Excel della struttura

**File:**
- Modificare: `windows/internal/inventario/excel.go`
- Test: `windows/internal/inventario/excel_test.go` (nuovo; i casi Excel di `inventario_test.go` si spostano qui e si adattano)

**Interfacce:**
- Consuma: `xlsx.Disegno`, `xlsx.Forma`, `xlsx.Linea` (compito 2); `Rete`, `Motore` (compiti 6 e 9); `Struttura` (compito 7).
- Produce:

```go
func Excel(s Struttura, m Motore, versione string) (string, error) // percorso del file scritto
var ErrExcelAperto = errors.New("L'Excel è aperto: chiudilo e premi Aggiorna Excel")
func FileExcel(s Struttura) string // «Inventario <cartella>.xlsx» nella cartella della struttura; per la radice «Inventario <NomeCartella(nome)>.xlsx»
```

Regole (spec 6.10, 6.11, 6.13, 6.14):
- Fogli in quest'ordine: Riepilogo, Postazioni, Problemi, Dispositivi, Rete, Mappa della rete, Seriali, Programmi, Stampanti, Condivisioni.
- **Riepilogo**, colonne «Voce», «Valore»: Struttura; Aggiornato il (`02/01/2006 alle 15:04`); Versione di Polaris; PC salvati; PC in rete («10 visti, 2 non visti, 1 non controllato»); Dispositivi in rete; Scansioni della rete («2; l'ultima il 17/12/2026 alle 10:15 da PC-01», oppure «nessuna»); Problemi («3 critici, 12 di attenzione»); Nota: «Polaris riscrive questo file a ogni salvataggio. Se lo modifichi, prima di riscriverlo ne tiene una copia con «modificato a mano» nel nome.»
- **Postazioni:** le 35 colonne di oggi, poi «Scheda video», «Salute dei dischi» (non «Dischi», che c'è già), «Spazio», «BitLocker», «TPM», «Secure Boot», «Windows 11», «Voto», «Frase», «Visto in rete» («sì, 192.168.1.23 (MAC)», «no», «—»), «Documento» (`Documenti\<id>.html`, o «—»): 46 colonne.
- **Problemi:** «Postazione», «Nome computer», «Gravità», «Area», «Problema», «Cosa fare»; una riga per problema di ogni PC.
- **Dispositivi:** «Nome», «Tipo», «IP», «MAC», «MAC casuale» (sì/no), «Produttore», «Nome DNS», «NetBIOS», «Servizi», «Postazione», «Stanza», «Riconosciuto da», «Rete», «Visto da», «Ultima volta visto» (data e ora).
- **Rete:** «Da», «A», «Tipo», «Zona», «IP».
- **Mappa della rete:** `Disegno` con una forma zona per ogni zona, una forma dispositivo 104×44 centrata su ogni nodo (testo «nome\nIP»), una linea per ogni `LineaMappa`; tutto spostato di 60 px in basso; riga 1: «Mappa della rete di «<struttura>». In Excel le forme si spostano e le linee restano agganciate.» (LibreOffice apre le linee senza aggancio: spec 11). Senza scansioni: `Disegno` vuoto e riga 1 «Nessuna scansione della rete salvata: premi Scansiona la rete nella pagina Inventario tecnico di Polaris.».
- Seriali, Programmi, Stampanti, Condivisioni come oggi.
- Celle tutte testo; testi del motore già mascherati.
- **PC della prima consegna** senza riassunto ma con `scan`: riassunto in memoria (nella cache, compito 7) e documento mancante scritto in `Documenti\`; senza `scan`: colonne a «—».
- **Blocchi:** file letti sotto `mu`; motore e `xlsx.Write` fuori dal blocco; scrittura sotto `mu`.
- **Modificato a mano:** se l'Excel c'è e il suo `docProps/app.xml` non contiene `<Application>STARNET Polaris</Application>`, o non si apre come zip, si rinomina «Inventario <cartella> (modificato a mano il AAAA-MM-GG hh.mm).xlsx» con la data di modifica del file, « (2)» se serve.
- **Scrittura:** file temporaneo nella stessa cartella, poi `rinomina` sul nome finale; se fallisce, il temporaneo si cancella e l'errore è `ErrExcelAperto`. La sostituzione passa da una variabile di pacchetto che i test sostituiscono.
- **Radice:** alla prima costruzione `Inventario.xlsx` e `Inventario (precedente).xlsx` vanno in `Inventario\Vecchi\` (« (2)» se c'è già); se uno non si sposta (aperto), si lascia dov'è e si va avanti. Niente più copie «(precedente)».
- `m == nil` o motore che fallisce: l'Excel si scrive lo stesso, con le colonne del motore a «—», Dispositivi e Rete vuoti e nella mappa la riga «Mappa non disponibile: <errore>».

- [ ] **Passo 1: test che falliscono** (motore finto con un `EsitoRete` fisso di 3 dispositivi, 2 zone, 2 linee). `TestExcelFogli`: i 10 nomi in ordine; Postazioni con 46 colonne e le intestazioni nuove; una riga in Problemi per ogni problema; 3 righe in Dispositivi; in Mappa un `drawing` con 2+3 forme e 2 linee; Riepilogo con le voci e la nota esatta. `TestExcelModificatoAMano`: Application `Microsoft Excel` → copia con la data del file; file che non è zip → copia; un Excel di Polaris → nessuna copia. `TestExcelAperto`: sostituzione che fallisce → `ErrExcelAperto`, nessun temporaneo, vecchio file uguale. `TestExcelRadice`: radice con `Inventario.xlsx` e `Inventario (precedente).xlsx` → in `Vecchi\`, file nuovo `Inventario Clinica Rossi.xlsx`; PC senza riassunto con `scan` → colonne riempite dal motore e `Documenti\<id>.html` scritto; PC senza `scan` → «—». `TestExcelRadiceVecchioAperto`: lo spostamento di `Inventario.xlsx` fallisce → l'Excel nuovo si scrive lo stesso. `TestExcelSenzaMotore`. `TestExcelGrande`: 300 dispositivi e 300 nodi → `xlsx.Write` senza errori e disegno ben formato.
- [ ] **Passo 2:** `go test ./internal/inventario/ -run Excel` → FAIL.
- [ ] **Passo 3: implementare** `excel.go`.
- [ ] **Passo 4:** `go test ./internal/inventario/ ./internal/xlsx/` → PASS.
- [ ] **Passo 5: commit** «Inventario: Excel della struttura con problemi, dispositivi e mappa».

### Compito 11: server e avvio

**File:**
- Modificare: `windows/internal/server/inventario.go`, `windows/internal/server/server.go` (fine analisi), `windows/cmd/lanterna/main.go`
- Test: `windows/internal/server/inventario_test.go`

**Interfacce:**
- Consuma: tutto il pacchetto `inventario` (compiti 6-10); `engine.Load` (compito 6).
- Produce: `Server.Motore func() (inventario.Motore, error)` (in `main.go`: `sync.OnceValues` su `engine.Load(nil)`, convertito all'interfaccia senza un nil tipizzato) e queste rotte, uniche client l'interfaccia e la CI:

| Rotta | Corpo | Risposta |
|---|---|---|
| `GET /api/inventario` | | `StatoInventario` (sotto) |
| `POST /api/inventario/struttura` | `{"id": "…"}` o `{"nuova": "Clinica Rossi"}` o `{"nessuna": true}` | 200 `StatoInventario` |
| `GET /api/inventario/controllo` | | 200 `Controllo` (sotto) |
| `POST /api/inventario/lettura` | `{}` | 202 `{"started": true}`: rilegge i dati del PC («Riprova») |
| `POST /api/inventario/salva` | `{"analisi", "esito", "altro", "sostituisci", "nomi": {nome, stanza, utente, note}}` | 200 `{"id", "nome", "salvato", "avviso"}` |
| `PUT /api/inventario/nomi` | `{"modifiche": [{"id", "nome", "stanza", "utente", "note"}]}` | 200 `StatoInventario` |
| `POST /api/inventario/excel` | `{}` | 202 `{"started": true}` |
| `POST /api/inventario/rete/anteprima` | `{"sottorete": "192.168.1.0/24", "inizio": "<startedAt>"}` | 200 `Anteprima`; 410 «La scansione non c'è più: rifalla» |
| `POST /api/inventario/rete/salva` | come sopra | 200 `StatoInventario`; 410 come sopra |
| `GET /api/inventario/rete` | | 200 `{"scan", "opzioni", "postazioni", "dispositivi" (il numero), "reti", "firma", "firmaScansioni"}` [revisione, 20/12] |

```ts
// StatoInventario (nomi JSON):
{ radice: string; esiste: boolean; daScegliere: boolean; strutture: Struttura[]; scelta: Struttura | null;
  pc: Riga[]; errore: string;
  corrente: { analisi: string; lettura: 'ferma' | 'in corso' | 'pronta' | 'errore'; errore: string; nonLetti: string[];
              id: string; nome: string; salvato: string };       // id/nome/salvato: salvato in questa analisi
  excel: { stato: 'nessuno' | 'presente' | 'in corso' | 'aggiornato' | 'aperto' | 'errore'; file: string; quando: string; errore: string };
  rete: { scansioni: number; ultima: { salvato: string; nomeComputer: string } | null; firma: string; firmaScansioni: string };
  avviso?: string }   // firmaScansioni e avviso [revisione, 20/12]; avviso solo nelle risposte di PUT nomi e POST rete/salva
// Controllo:
{ analisi: string; lettura: …; errore: string; nonLetti: string[]; esito: '' | <esiti del compito 8>; altro: Riga | null;
  nomi: Nomi; utenteRilevato: string; nomeComputer: string }
```

Regole (spec 6.2, 6.3, 6.5, 6.7, 6.13, 6.15):
- 501 `{"error": "inventario tecnico non disponibile"}` senza `InventarioDir` o `Asset`. Codici: `TestoNonValido` 400, `ErrSconosciuto` 404, nessuna struttura scelta o `ErrCambiato` o analisi diversa 409, scansione sparita 410, altri 422.
- `daScegliere` = la cartella `Inventario` esiste e dall'avvio del server non è arrivato nessun `POST struttura`. La scelta e «nessuna» durano fino alla chiusura.
- `corrente.analisi` = `agent.startedAt` di `s.last` come stringa JSON (decodifica di quel solo campo).
- **Lettura dei dati del PC** in sottofondo (timeout `assetTimeout`, 3 minuti; messaggi di oggi), solo con una struttura scelta e un'analisi finita: la avvia la fine dell'analisi (al posto di `s.salvaInventario()` in `server.go:364`, con `s.mu` preso: solo `invTec.mu` e una goroutine) o la scelta di una struttura con un'analisi già finita e non ancora letta. Una lettura vecchia che finisce dopo una nuova analisi si scarta. Il risultato resta in memoria.
- `GET controllo`: con lettura «pronta», `inventario.Controlla` (fuori da `s.mu`) e `PartiNonLette`.
- `POST salva`: 409 se `analisi` non è quella corrente o la lettura non è pronta; poi `inventario.Salva` con lo Scan di `s.last`, l'asset in memoria e il motore (se il motore non si carica, `Motore` nil); poi Excel in sottofondo; risponde senza aspettare l'Excel.
- **Excel in sottofondo:** uno alla volta; se ne arriva un altro durante la costruzione, uno solo in più alla fine. Lo stato vale per la struttura scelta: cambiando struttura, «presente» se il suo Excel c'è, altrimenti «nessuno». `ErrExcelAperto` → «aperto».
- `PUT nomi` e `POST rete/salva`: scrivono e avviano l'Excel.
- **Rete:** `anteprima` confronta `sottorete` e `inizio` con `s.invLast` (sotto `invMu`); se coincidono ne fa una copia in `invTec` e chiama `inventario.Rete` con `nuova` = `{salvato: ora, nomeComputer: os.Hostname(), inventory: copia}`; `rete/salva` salva solo quella copia (stessi `sottorete` e `inizio`), con `salvato` = ora dell'OK, poi la dimentica.
- `GET rete`: esito di `inventario.Rete` tenuto in memoria finché non cambia `Firma`.
- Si tolgono `salvaInventario`, `salvaPC`, la rotta `POST /api/inventario` e le versioni vecchie di `salva` e `nomi`. `WaitInventario()` resta e aspetta lettura ed Excel.
- Privacy: niente dell'asset in `s.last`, `/api/scan`, rapporti; i test di oggi su questo restano.

- [ ] **Passo 1: test che falliscono.** Con `stubPlatform`, asset finto e (dove serve) motore vero da `../../../core/dist-engine/engine.js`, `t.Skip` se manca:
  - `TestInventarioNienteSenzaOK`: `nuova`, analisi, lettura finita → nella cartella della struttura c'è solo `inventario.json`.
  - `TestInventarioScelta`: `daScegliere` vero con la cartella, falso dopo `{"nessuna": true}` e senza cartella; id sconosciuto 404; `{"nuova": "Clinica Rossi"}` due volte → 400 con «C'è già la struttura».
  - `TestInventarioFlusso` (motore vero e `../engine/testdata/clinica.json` come Scan dell'analisi): controllo «nuovo» → salva → file del PC con `riassunto`, `Documenti\<id>.html`, Excel con 10 fogli quando lo stato dice «aggiornato»; secondo controllo → «salvato» con lo stesso id; lo stesso `POST salva` di prima ripetuto → 409 e un solo file in `PC\`.
  - `TestInventarioDoppione`: secondo asset con lo stesso seriale e un altro nome → «stesso-seriale»; salva con `sostituisci` → vecchio in `Vecchi\PC`.
  - `TestInventarioLetturaParziale`: `Errori` con `bios` e `programmi` → `nonLetti` `["numero di serie", "programmi"]`; `POST lettura` la rifà.
  - `TestInventarioAnalisiNuova`: salva con l'`analisi` di prima → 409.
  - `TestInventarioRete` con `infraServer()`: `POST /api/inventory` autorizzato, attesa del risultato, anteprima con `subnet` e `startedAt` del risultato → 200 e `dispositivi > 0`; `inizio` diverso → 410; `rete/salva` → un file in `Rete\` e `rete.scansioni == 1`; `GET rete` → `scan` non nullo.
  - `TestInventarioGuard`: le rotte nuove rifiutano Host e Origin non locali come oggi.
  - `TestEsempioExcel` (solo con la variabile `ESEMPIO_XLSX`, altrimenti `t.Skip`): motore vero, 3 PC finti con nomi, MAC e IP presi tra gli host di `infra.inventory` della fixture (lo Scan di ciascuno è la fixture con `agent.host` e `adapters[0]` cambiati), la scansione `infra.inventory` messa in `s.invLast`, anteprima e salva, poi l'Excel copiato nel percorso di `ESEMPIO_XLSX`.
- [ ] **Passo 2:** `cd core && npm run build && cd ../windows && go test ./internal/server/` → FAIL.
- [ ] **Passo 3: implementare** rotte, stato, lettura, Excel in sottofondo, rete e `main.go`.
- [ ] **Passo 4:** `go vet ./... && go test -race ./internal/server/ ./internal/inventario/ ./internal/engine/` → PASS; poi `go test -race ./...` → PASS.
- [ ] **Passo 5: commit** «Inventario: scelta della struttura, OK prima di salvare e scansioni nel server».

### Compito 12: dialogo comune

**File:**
- Creare: `core/src/ui/modale.tsx`
- Modificare: `core/src/ui/speedtest.tsx`, `core/src/ui/styles.css`, `core/src/ui/App.tsx` (tasti delle cifre)
- Test: `core/test/modale.test.ts`

**Interfacce:**
- Produce:

```ts
export function Modale(p: { titolo: ReactNode; icona?: ReactNode; onChiudi: () => void; children: ReactNode; className?: string; clicFuori?: boolean }): ReactPortal; // clicFuori [revisione, 20/12]
export function prossimoFuoco(n: number, attivo: number, indietro: boolean): number; // indice da mettere a fuoco con Tab, o -1
```

È il corpo di `ConsentDialog` (`speedtest.tsx:70-159`) reso generico: portale in `document.body`, `inert` su `#root`,
classe `pdoc-open` su `<html>` con un contatore (si toglie quando si chiude l'ultimo dialogo), fuoco sul titolo
all'apertura e di nuovo all'elemento di prima alla chiusura, Tab che resta dentro, Esc → `onChiudi`, clic sullo
sfondo → `onChiudi` solo con `clicFuori` (vero se manca) [revisione, 20/12]: la scelta all'avvio e il salvataggio
lo passano falso. Classi CSS: `.modal-portal` e `.modal-dialog` (le regole di oggi di `.speed-portal` e `.speed-dialog`,
rinominate). `ConsentDialog` usa `Modale` e non cambia nel comportamento. In `App.tsx` i tasti delle cifre si
ignorano quando `<html>` ha `pdoc-open`.

- [ ] **Passo 1: test che fallisce.** `prossimoFuoco(3, 2, false) === 0`, `prossimoFuoco(3, 0, true) === 2`, `prossimoFuoco(3, 1, false) === -1` (Tab normale), `prossimoFuoco(3, -1, false) === 0` (fuoco fuori dal dialogo).
- [ ] **Passo 2:** `npx vitest run test/modale.test.ts` → FAIL.
- [ ] **Passo 3: implementare** `modale.tsx` e spostare `ConsentDialog` sopra `Modale`.
- [ ] **Passo 4:** `npx vitest run && npm run typecheck` → PASS.
- [ ] **Passo 5: commit** «Interfaccia: dialogo comune».

### Compito 13: API e stato dell'inventario nell'interfaccia

**File:**
- Modificare: `core/src/ui/api.ts`, `core/src/ui/inventario.tsx` (solo lo store; i componenti nei compiti 14-15)
- Test: `core/test/inventario.test.ts` (riscritto)

**Interfacce:**
- Consuma: le rotte e i JSON del compito 11.
- Produce, in `api.ts`: i tipi `StrutturaInv`, `RigaInv`, `NomiInv`, `StatoInventario`, `ControlloInv`, `RichiestaSalva`, `EsitoSalva`, `AnteprimaRete`, `ReteInventario` (`{scan: Scan | null; opzioni: OpzioniMappa; postazioni: Record<string, VistoInRete>; dispositivi: number; reti: string[]; firma: string; firmaScansioni: string}` [revisione, 20/12]) e le funzioni `inventarioStato()`, `scegliStruttura(s)`, `controlloInventario()`, `rileggiPC()`, `salvaPC(r)`, `salvaNomi(modifiche)`, `aggiornaExcel()`, `anteprimaRete(sottorete, inizio)`, `salvaRete(sottorete, inizio)`, `reteInventario()`, tutte con percorsi `'api/inventario…'` ed errori presi dal campo `error` (`errorOf`).
- Produce, in `inventario.tsx`:

```ts
export interface Istantanea {
  stato: StatoInventario | null;
  errore: string;
  modifiche: Record<string, Partial<Pick<NomiInv, 'nome' | 'stanza' | 'utente'>>>; // tabella, non ancora salvate
  rete: ReteInventario | null;      // ricaricata quando cambia stato.rete.firma
}
export function inventario(): {
  ascolta(f: () => void): () => void; leggi(): Istantanea; ricarica(): Promise<void>; tick(): void;
  scegli(s: { id: string } | { nuova: string } | { nessuna: true }): Promise<void>;
  salva(r: RichiestaSalva): Promise<EsitoSalva>;
  modifica(id: string, campo: 'nome' | 'stanza' | 'utente', valore: string): void;
  annullaModifiche(): void; salvaModifiche(): Promise<void>;
  excel(): Promise<void>;
  daMostrare(): string; segnaMostrato(analisi: string): void; // analisi per cui aprire il dialogo di salvataggio, o ""
};
export function useInventario(agente: boolean): Inventario;
```

Regole: `tick` (ogni 2 s) ricarica solo senza stato, con lettura o Excel «in corso», o nei 30 s dopo un'azione;
vale solo la risposta all'ultima richiesta. `daMostrare()` = `corrente.analisi` se c'è una struttura scelta,
l'analisi non è stata già mostrata in questa pagina e `corrente.id` è vuoto; altrimenti `""`. `salvaModifiche`
manda solo le righe cambiate, con tutti e quattro i nomi della riga (note comprese). Niente localStorage.

- [ ] **Passo 1: test che falliscono** (`fetch` finto come oggi): le chiamate esatte di ogni funzione (metodo, percorso, corpo); `salvaModifiche` con due righe cambiate di cui una riportata al valore salvato → una sola riga nel `PUT`; `daMostrare` nei casi: niente struttura, analisi già mostrata, PC già salvato in questa analisi, caso buono; `tick` che non chiama `fetch` a riposo; la rete ricaricata solo al cambio di `firma`.
- [ ] **Passo 2:** `npx vitest run test/inventario.test.ts` → FAIL.
- [ ] **Passo 3: implementare** in `api.ts` e nello store di `inventario.tsx`.
- [ ] **Passo 4:** `npx vitest run test/inventario.test.ts && npm run typecheck` → PASS.
- [ ] **Passo 5: commit** «Interfaccia: stato dell'inventario con strutture, controllo e rete».

### Compito 14: dialoghi, barra e collegamento con l'app

**File:**
- Creare: `core/src/ui/inventario-dialoghi.tsx`
- Modificare: `core/src/ui/inventario.tsx` (barra), `core/src/ui/App.tsx`, `core/src/ui/styles.css`
- Test: `core/test/inventario-dialoghi.test.ts`

**Interfacce:**
- Consuma: `Modale` (compito 12); store e tipi (compito 13).
- Produce: `DialogoScelta` e `ContenutoScelta` (`{ stato; conNessuno: boolean; onScelta(s): Promise<void> }`), `DialogoSalva` e `ContenutoSalva` (`{ stato; controllo: ControlloInv | null; onRiprova; onSalva(r); onAnnulla }`), `InventarioBarra` rifatta. I componenti `Contenuto*` non usano portali: li provano i test con `renderToStaticMarkup`.

Testi esatti (spec 5, 7.2-7.4):
- Scelta: titolo «Su quale inventario lavori?»; voce «Clinica Rossi — 12 PC — ultimo salvataggio 16/12 alle 18:40» («1 PC» al singolare; data e ora locali, `gg/mm alle hh:mm`; la data c'è solo con un salvataggio vero, cioè con `salvato` [revisione, 20/12]); la più recente già scelta; voce rotta disattivata «X — non si apre: <errore>»; «Nuova struttura» con il campo «Nome della struttura» (già scelta e con il fuoco se l'elenco è vuoto); «Nessuno, solo diagnosi» (solo con `conNessuno`); pulsante «Continua». Esc = «Nessuno», tranne mentre la scelta è in viaggio [revisione, 20/12].
- Salvataggio: titolo «Salvo questo PC in «Clinica Rossi»?»; riga di stato: «Leggo numeri di serie, programmi e stampanti…»; «Dati del PC non letti: <errore>» + «Riprova»; «Non letti: numero di serie, programmi» + «Riprova»; «PC nuovo»; «Già salvato il 14/12 come «Reception 1»: aggiorno i dati»; «C'è già un PC con lo stesso numero di serie ma un altro nome (PC-VECCHIO): è lo stesso?»; «C'è già un PC con lo stesso nome (PC-01): è lo stesso?»; «C'è già un PC con lo stesso nome ma un altro numero di serie (ABC123): è lo stesso?»; scelta «Sì, sostituiscilo» / «No, tienili tutti e due», nessuna già segnata; campi «Nome» (obbligatorio), «Stanza», «Utente» (segnaposto «rilevato: mario.rossi»), «Note»; pulsanti «Annulla» e «OK, salva». «OK, salva» disattivato senza lettura pronta, senza scelta quando serve, con Nome vuoto o durante il salvataggio. I campi toccati dal tecnico non si sovrascrivono quando arriva il controllo o cambia la scelta; «Sì, sostituiscilo» riempie gli altri con i nomi di `altro`. Un 409 ricarica il controllo e mostra l'errore. Dopo l'OK, avviso «PC salvato in «Clinica Rossi» come «Reception 1»» (con `avviso` del server, tipo `warn` e il suo testo).
- Barra (nascosta senza struttura scelta): «Inventario «Clinica Rossi»»; stato del PC: «Non ancora salvato», «Salvato come «Reception 1» alle 10:42», «Lettura dei dati del PC in corso», «Errore: …»; Excel: «Excel aggiornato alle 10:43», «Aggiornamento dell'Excel in corso», «L'Excel è aperto: chiudilo e premi Aggiorna Excel», «Excel non aggiornato: <errore>», «Excel non ancora creato», «Excel: <nome del file>», con «Aggiorna Excel» quando è aperto, in errore o presente; pulsante «Salva questo PC…» (disattivato senza analisi). Stati con icona e testo; classe `.warn` nuova accanto a `.ok` e `.crit`.
- `App.tsx`: con l'agente, se `stato.daScegliere` apre `DialogoScelta` (l'analisi parte lo stesso); apre `DialogoSalva` quando `daMostrare()` non è vuoto (e chiama `segnaMostrato`), anche dalla barra con «Salva questo PC…»; mai sopra `ScanOrbit` durante un'analisi. Il commento di `App.tsx:266` va corretto.

- [ ] **Passo 1: test che falliscono:** ogni testo sopra nei contenuti resi; il radio della più recente con `checked`; la voce rotta `disabled`; «OK, salva» con `disabled=""` nei quattro casi e senza nel caso buono; barra nei sei stati dell'Excel.
- [ ] **Passo 2:** `npx vitest run test/inventario-dialoghi.test.ts` → FAIL.
- [ ] **Passo 3: implementare** (CSS: radio e campi con il contorno del fuoco di `.invt-bar .field:focus`; nessun colore come unico segnale).
- [ ] **Passo 4:** `npx vitest run && npm run typecheck` → PASS.
- [ ] **Passo 5: commit** «Interfaccia: scelta della struttura, dialogo di salvataggio e barra».

### Compito 15: pagina Inventario tecnico e guida

**File:**
- Modificare: `core/src/ui/inventario.tsx` (pagina), `core/src/ui/styles.css`, `core/src/guides/uso.ts`
- Test: `core/test/inventario.test.ts` (gruppo «pagina»)

**Interfacce:**
- Consuma: store (13), `ContenutoScelta` (14), `runInventory` e `InventoryProgress` (`api.ts`), `NetMap` con `opzioni` (3).
- Produce: `InventarioView({ inv, agente })` rifatta.

Regole (spec 7.5, 7.6):
- Senza cartella `Inventario`: titolo «Inventario tecnico», campo «Nome della struttura», pulsante «Crea» (`scegli({nuova})`). Con la cartella e senza scelta: `ContenutoScelta` senza «Nessuno».
- Con una struttura: titolo «Inventario «<nome>»» e la cartella; «Cambia struttura» (apre `DialogoScelta` con «Nessuno») e «Aggiorna Excel» con lo stato dell'Excel; «PC salvati (N)» con colonne «Nome postazione», «Stanza», «Utente», «Nome computer», «Modello», «Visto in rete», «Salvato il»; Nome, Stanza e Utente modificabili; con modifiche in sospeso compaiono «Salva le modifiche» e «Annulla le modifiche».
- Sezione «Rete»: conteggi («43 dispositivi da 2 scansioni; l'ultima il 17/12 alle 10:15 da PC-01»); la casella con il testo di `infra.tsx:335` uguale; «Scansiona la rete» (`runInventory` senza sottorete; il lavoro si ricorda a livello di modulo e si riaggancia se la pagina si rimonta); avanzamento come `.infra-progress`; poi `anteprimaRete(result.subnet, result.startedAt)` e il riepilogo: «43 dispositivi: 38 già nell'inventario, 5 nuovi. 12 sono PC già salvati. 3 sembrano PC non ancora salvati: PC-AMM02 (192.168.1.23), … 2 PC salvati non si sono visti, spenti o in un'altra rete: Reception 2, …» (le frasi senza elementi si omettono), con «OK, salva nell'inventario» e «Annulla»; 410 → «La scansione non c'è più: rifalla». Mappa: `NetMap` con `scan` e `opzioni` di `ReteInventario` (vista a elenco compresa); senza scansioni «Nessuna scansione della rete salvata: premi Scansiona la rete».
- Testi da togliere: ogni «salva da solo» e simili (`inventario.tsx:296, 409, 452, 567`).
- Guida `uso.ts:329`, risposta «Polaris modifica qualcosa sul PC o sulla rete?»: «…solo se hai creato un inventario,» diventa «…solo quando confermi con «OK, salva»,» (adattare la frase intorno). Niente audio da rifare (`video.ts` non cambia).

- [ ] **Passo 1: test che falliscono:** pagina senza cartella («Crea»), con cartella senza scelta (radio, niente «Nessuno»), con struttura (intestazioni esatte, 3 `<input` per riga, niente «Salva le modifiche» senza modifiche e sì con modifiche, testo della mappa vuota, testo della casella uguale a quello di Infrastruttura); funzione pura `testoAnteprima(a: AnteprimaRete): string` con i numeri dell'esempio di spec 5.3.
- [ ] **Passo 2:** `npx vitest run test/inventario.test.ts` → FAIL.
- [ ] **Passo 3: implementare** pagina, CSS e frase della guida.
- [ ] **Passo 4:** `npm test && npm run typecheck && npm run build` → PASS (`guides.test.ts` e `narrazione.test.ts` verdi).
- [ ] **Passo 5: commit** «Interfaccia: pagina dell'inventario con rete e mappa».

### Compito 16: collaudo su Windows

**File:**
- Modificare: `.github/workflows/ci.yml` (passi 1168-1223 e 1224-1296, che restano gli ultimi prima dell'upload)

Passo 1 (amministratore, porta 8745), in ordine, con attese limitate e messaggi senza seriali, UUID o nome utente:
`GET /api/inventario` (`esiste` falso) → `POST struttura {"nuova": "Prova CI"}` → `POST /api/scan` e attesa di
`/api/progress` (fino a 150 s) → `GET controllo` ripetuto fino a lettura «pronta» o «errore» (fino a 200 s) →
esito «nuovo» → `POST salva {analisi, esito: "nuovo", altro: "", sostituisci: false, nomi: {nome: "Server CI",
stanza: "Sala server", utente: "", note: ""}}` → attesa di Excel «aggiornato» (fino a 120 s; «aperto» o «errore»
falliscono) → secondo `GET controllo` con esito «salvato» e stesso id → secondo `POST salva` con quell'esito →
stesso id. Poi i file: `Inventario/Prova CI/inventario.json` con `aggiornato`, un solo file in `PC/`,
`Documenti/<id>.html` presente e senza seriale, UUID e nome utente, `Inventario Prova CI.xlsx` con 10 fogli
(`^xl/worksheets/sheet\d+\.xml$`) e `xl/workbook.xml`; i controlli di oggi su asset e `report --json`. Il passo 2
(utente senza diritti, porta 8746) fa lo stesso flusso con «Prova utente» e i controlli di oggi sull'asset. Nessuna
scansione di rete. `ConvertTo-Json` con `-Depth 5`; `-LiteralPath` per i percorsi con spazi.

- [ ] **Passo 1:** scrivere i due passi.
- [ ] **Passo 2: verifica locale della sintassi:** estrarre ogni blocco `run:` dei due passi e farlo leggere al parser di PowerShell (`/tmp/claude-0/s/562569850086/scratchpad/pwsh/pwsh` se c'è, `[System.Management.Automation.Language.Parser]::ParseInput`) → nessun errore; il YAML si carica (`python3 -c 'import yaml,sys; yaml.safe_load(open(".github/workflows/ci.yml"))'`).
- [ ] **Passo 3: commit** «CI: collaudo dell'inventario con scelta, controllo e OK».

### Compito 17: verifica finale ed Excel di prova

- [ ] **Passo 1:** in `core/`: `npm ci`, `npm run typecheck`, `npm test`, `npm run build` → tutto verde.
- [ ] **Passo 2:** in `windows/`: `go mod verify`; `go vet ./...` e con `GOOS=windows` per `amd64`, `arm64`, `386`; `go test -race ./...` → tutto verde, nessun pacchetto saltato oltre quelli di oggi.
- [ ] **Passo 3:** `scripts/notices.sh` → file identico (`git diff --exit-code THIRD_PARTY_NOTICES.md`); `file windows/LEGGIMI.txt` → `ASCII text`.
- [ ] **Passo 4:** `scripts/build-windows.sh` con i programmi inclusi → `build/STARNET-Polaris/` e lo zip.
- [ ] **Passo 5: Excel di prova:** `ESEMPIO_XLSX=<appunti>/Inventario-di-prova.xlsx go test ./internal/server/ -run TestEsempioExcel`; aprirlo con `soffice --headless --convert-to pdf` e `pdftoppm -png`, guardare le pagine (mappa con zone, dispositivi e linee al loro posto); l'aggancio delle linee qui non si prova: LibreOffice 24.2 apre i connettori come linee libere (StartShape ed EndShape vuoti) e, se salva il file, toglie `stCxn` ed `endCxn`; `xmllint --noout` sulle parti; se si trovano gli schemi XSD di ECMA-376, validare il disegno.
- [ ] **Passo 6: schermate** con Playwright (appunti, non nel repository): interfaccia di `npm run dev` con le risposte di `api/*` finte (`page.route`) per: scelta della struttura, dialogo con «PC nuovo», dialogo con «stesso numero di serie», barra con Excel aperto, pagina con tabella, riepilogo della rete e mappa; tema chiaro e scuro; contrasto e fuoco a occhio.
- [ ] **Passo 7:** push sul branch e CI verde su Linux e Windows; elenco chiaro di cosa non è stato provato (Excel vero, compreso l'aggancio delle linee alle forme, PC, reti e penne vere, WebView2).
