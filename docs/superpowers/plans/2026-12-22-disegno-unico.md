# Disegno unico dentro Polaris: piano di costruzione

> **Per chi esegue:** SKILL RICHIESTA: superpowers:executing-plans, un compito alla volta, con superpowers:test-driven-development.

**Obiettivo:** portare dentro Polaris il disegno approvato: la stella STARNET e una costellazione per pagina, senza perdere niente di quello che l'interfaccia fa oggi.

**Come:** la scena dell'anteprima diventa TypeScript in `core/src/ui/cielo/`; una funzione pura traduce i giudizi del motore nelle quattro stelle di ogni pagina; le schede di oggi si
spostano nei «fogli» sotto la stella a cui appartengono; `App.tsx` tiene lo stato e cambia solo l'involucro.

**Strumenti:** React 18, WebGL 2, Web Audio, Vitest, Playwright, Go. Nessuna dipendenza nuova.

**Progetto:** `docs/superpowers/specs/2026-12-22-disegno-unico-design.md`. Sorgenti dell'anteprima: `docs/superpowers/specs/2026-12-22-disegno-unico/`.

**Metodo:** lo costruisco in questa sessione, con una revisione indipendente alla fine («Da ora, completa tutto fino alla fine»).

## Vincoli per tutti i compiti

- Il motore (`core/src/engine`) non cambia. Il contratto `scan.go`/`types.ts` non cambia.
- Lo stato di una stella è il peggiore dei suoi giudizi: `crit` = problema, `warn` = attenzione. Le informazioni non lo cambiano.
- Niente numeri inventati: senza misura la stella è `niente`, con il motivo.
- Italiano ovunque. WCAG 2.1 AA nei due temi, mai solo il colore. Niente `window` al caricamento dei moduli. `fetch` solo in `api.ts`, percorsi relativi.
- Nomi utente e percorsi di inventario e trasferimento mai fuori dalle loro pagine e dalle loro API; mai in `storico.json`.
- La scena costa al massimo 2 millesimi di processore a fotogramma sul PC e si ferma quando non si vede e durante i test del processore e del disco.
- `git add` solo per percorso. Messaggi in italiano.

## Da guardare con attenzione

1. Un rapporto vecchio o importato senza una sezione intera (`pc`, `wifi`): nessuna pagina deve rompersi. → compito 3.
2. Un PC senza Wi-Fi, o senza cavo: la stella è spenta e lo dice, non è «a posto». → compito 3.
3. Un collegamento da un'altra pagina (`go('plan', id)`, `g:primi-passi`, `/`) deve arrivare al foglio giusto, anche se sta sotto la scena. → compito 5.
4. Finestra di 1284×690 (portatile 1366×768) e testo di Windows ingrandito: niente parole una sull'altra. → compito 6.
5. Il contesto WebGL che si perde (driver aggiornato, sospensione): la pagina resta usabile e il cielo torna. → compito 1.

---

### Compito 1: la scena in TypeScript

**File:** crea `core/src/ui/cielo/{lib,luce,figure,cielo,disegni}.ts`; prova `core/test/cielo.test.ts`.

**Produce:**
- `figure.ts`: `type PaginaId = View`; `FIGURE: Record<PaginaId, Figura>`; `icona(id, male: (string | undefined)[]): string`.
- `disegni.ts`: `type Disegno = { tipo: 'disco'; libero: number } | { tipo: 'scie'; … } | …` (un tipo per riga della tabella §7 del progetto); `disegna(q, S, d: Disegno): void`.
- `luce.ts`: `haLuce(): boolean`; `class Scena` (`misura`, `mostra`, `libera`, ripresa dopo la perdita del contesto); `tinta(t, a?)`.
- `cielo.ts`: `CASA = 9`; `class Cielo(F)` con `vai(pagina, punta?)`, `rifai()`, `riscrivi(i)`, `passo(dt, chiedi, vivo)`, `tocca(x, y)`, `svela()`, `scoppia(i)`, `onRiscritta`; `interface StellaScena { nome; breve; tono; vuota?; disegno: Disegno | null }`.

- [ ] Prove: ogni figura ha almeno quattro stelle e fili che puntano a stelle esistenti; ogni `Disegno`, con dati normali, vuoti e al limite, aggiunge solo punti finiti (nuvola finta che li raccoglie) e meno di 6.000; `tocca` trova stella, nome e stella polare; importare i moduli senza `window` non dà errori.
- [ ] Vederle fallire, portare i file, vederle passare: `npx vitest run test/cielo.test.ts`, `npm run typecheck`.
- [ ] Commit «Cielo: la scena in TypeScript».

### Compito 2: le frasi

**File:** crea `core/src/ui/cielo/frasi.ts`; prova `core/test/frasi.test.ts`.

**Produce:** `interface Frase { stella: StellaId; warn: string; crit?: string; breve?: (f: Finding) => string }`; `frase(id: string): Frase | undefined` (cerca l'identificativo intero, poi il prefisso più lungo); `STELLE: Record<PaginaAnalisi, { id: StellaId; nome: string }[]>`; `risposta(f: Finding): string`.

- [ ] Prova: legge i sorgenti di `src/engine`, raccoglie ogni stringa `pc.*`, `wifi.*`, `lan.*`, `net.*`, `dns.*`, `router.*`, `sec.*`, `infra.*`, `assess.*` usata come `id`, e pretende casa e frase; frasi di 48 caratteri al massimo, senza punto finale; ogni giudizio di Casa e Clinica ha una risposta.
- [ ] Commit «Cielo: una frase e una stella per ogni giudizio».

### Compito 3: le quattro stelle di ogni pagina

**File:** crea `core/src/ui/cielo/stelle.ts`; prova `core/test/stelle.test.ts`.

**Produce:**
```ts
export type Tono = 'ok' | 'niente' | 'attesa' | 'attenzione' | 'problema';
export interface Stella { id: string; nome: string; tono: Tono; titolo: string; sotto: string; breve: string; perche: string; misura: string; che: string;
  azione?: { id: string; titolo: string }; v?: number; scala?: Scala; disegno: Disegno | null; giudizi: Finding[]; vuota?: boolean; va?: PaginaId }
export interface Quadro { stelle: Stella[]; frase: string; perche: string; misura: string; fare: string; azione?: string }
export function quadro(p: PaginaAnalisi | 'overview', scan: Scan, a: Analysis): Quadro
```

- [ ] Prove: su Casa, Clinica e sul rapporto minimo (`{ schema: 1, agent, adapters: [], errors: [] }`) ogni pagina dà quattro stelle senza `undefined`, `NaN` o testi vuoti; lo stato di ogni stella è il peggiore dei suoi giudizi; la somma dei problemi delle quattro punte della Panoramica è quella del motore; senza Wi-Fi le stelle del Wi-Fi sono `niente`; con un disco critico e lo spazio a posto la stella «Disco» parla del disco.
- [ ] Commit «Cielo: le quattro risposte di ogni pagina, dai giudizi del motore».

### Compito 4: i fogli

**File:** crea `core/src/ui/cielo/fogli.tsx`; cambia `views.tsx`, `pc.tsx`, `infra.tsx`, `stability.tsx`, `maint.tsx` (le pagine diventano elenchi di fogli); prova `core/test/fogli.test.ts`.

**Produce:** `interface Foglio { id: string; titolo: string; stella?: StellaId; c: (p: ViewProps) => ReactNode; se?: (p: ViewProps) => boolean }`; `FOGLI: Record<PaginaId, Foglio[]>`; `fogliDi(p: ViewProps, pagina, stella?): Foglio[]`.

- [ ] Prova: i titoli delle sezioni di oggi, scritti nella prova uno per uno, ci sono tutti nelle demo Casa e Clinica, ognuno una volta sola.
- [ ] Commit «Cielo: le schede di oggi stanno nella loro stella».

### Compito 5: la pagina nuova

**File:** crea `core/src/ui/cielo/{palco,scala,segno,menu,pagina}.tsx` e `cielo.css`; cambia `App.tsx`; togli `Overview`, `scan.tsx`, barra laterale, barra in alto e fondale; prova `core/test/pagina.test.ts` e `core/prove/cielo.cjs` (Chromium, agente finto).

**Produce:** `<Pagina>` riceve `pagina`, `quadro`, `fogli`, `go`, comandi e stato; `prove/cielo.cjs <misure|gesti|fogli|temi|costo>`.

- [ ] Prove statiche: quattro righe con segno e parola, comandi, fogli della stella aperta, dimostrazione dichiarata, dati e ora del rapporto.
- [ ] Prove in Chromium: le sette misure dell'anteprima più 1284×690, senza parole sovrapposte o fuori; stella, nome, stella polare, fuori, Esc; `1`…`0`, `/`; `go` verso piano, guida e fogli; importa, esporta, documento; analisi in corso, non riuscita; pagina senza WebGL.
- [ ] Commit «Polaris con il disegno nuovo: la stella e le costellazioni».

### Compito 6: fogli ridisegnati, temi, grafica leggera

**File:** `styles.css`, `cielo.css`, i `.css` delle schede.

- [ ] Fotografare ogni foglio nelle due demo, nei due temi, a 390 e 1320 pixel; correggere finché non sembrano una cosa sola con la scena. Contrasto misurato dallo script `temi`.
- [ ] Tema chiaro, luce rossa, grafica leggera, movimento ridotto, stampa del documento.
- [ ] Commit «Schede senza riquadri e tema chiaro come una carta stellare».

### Compito 7: l'apertura finisce nella stella

**File:** `apertura/apertura.tsx`, `apertura/regia.ts`, `apertura/facciata.ts`, `cielo/palco.tsx`, `App.tsx`; prova `apertura.test.ts`.

- [ ] Prova: dopo l'unione la facciata non si richiude; con errore o «Salta» si va dritti; la stella del film ha centro e punta della stella della pagina.
- [ ] Nuova analisi: `riscrivi(i)` quando le sonde di quella stella sono finite (`Progress.steps`).
- [ ] Commit «L'apertura finisce nella stella della Panoramica».

### Compito 8: Piano d'azione
### Compito 9: Monitor, con quattro misure
### Compito 10: Guida
### Compito 11: Inventario tecnico
### Compito 12: Trasferimento dati

Per ognuno: `quadroPiano`, `quadroMonitor`, `quadroGuida`, `quadroInventario`, `quadroTrasferimento` in `cielo/stelle-altre.ts`, con le regole del §5 del progetto, le loro prove e i fogli di oggi.

- Compito 9, agente: `windows/internal/server/server.go`, `GET /api/ping?target=operatore|nomi`; `operatore` è il primo salto pubblico dell'ultimo traceroute, `nomi` il tempo di risposta del DNS in uso; 404 se il dato non c'è. Prove Go.
- Un commit per compito.

### Compito 13: lo storico e la striscia del tempo

**File:** crea `windows/internal/storico/storico.go` e la prova; cambia `server.go`; crea `core/src/ui/cielo/tempo.tsx`, `core/src/ui/storico.ts` e le prove.

**Produce:** Go `storico.Voce { Quando time.Time; Rete string; Stelle map[string][][2]string }`, `Leggi(dir)`, `Aggiungi(dir, v)` (400 voci, 60 giorni, 16 KB a voce, file scritto accanto e rinominato); `GET /api/storico` dà le voci della rete di adesso; `POST /api/storico` le aggiunge con data e sigla prese da `s.last`.

- [ ] Prove Go: limiti, file rovinato (si riparte da vuoto e il vecchio resta come `.rotto`), sigla senza indirizzi in chiaro, chiave della finestra richiesta. Prove TS: posizione delle analisi sulla striscia, salto alla più vicina, una sola analisi = niente striscia.
- [ ] Commit «La striscia del tempo mostra le analisi già fatte su questo PC».

### Compito 14: pulizia, guide e documenti

- [ ] Togliere stili, icone e componenti rimasti senza uso. Aggiornare `guides/uso.ts` (e le voci registrate che parlano della vecchia finestra), `README.md`, `windows/LEGGIMI.txt`, `docs/ARCHITETTURA.md`, `docs/VERIFICHE.md` §21, `CLAUDE.md`.
- [ ] Tutti i controlli: `npm ci`, `typecheck`, `test`, `build`, `go vet` nelle quattro varianti, `go test -race ./...`, `notices.sh`, `prove/cielo.cjs` intero.

### Compito 15: revisione indipendente e PC

- [ ] Un revisore che non ha visto il lavoro; correzioni con una prova che prima fallisce.
- [ ] CI verde. Build sul PC di Giovanni, prova nella finestra vera, foto.
