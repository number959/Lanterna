# Wi-Fi in diretta: piano della prima consegna

> **Per chi esegue:** SKILL RICHIESTA: superpowers:executing-plans, un compito alla volta, con superpowers:test-driven-development.

**Obiettivo:** la pagina «Wi-Fi» legge la scheda del PC una volta al secondo e dice che cosa succede, perché e che cosa fare. Il sensore arriva dopo, con un piano suo.

**Come:** l'agente legge e basta (`windows/internal/diretta`), un secondo alla volta, senza giudizi. Il motore TypeScript (`core/src/engine/diretta.ts`) trasforma le letture
in valori, quattro risposte e una frase: è la traduzione di `valori.mjs` dell'anteprima, già provata con 36 casi e 40.000 letture a caso. L'interfaccia mette le quattro
risposte nelle quattro stelle che ci sono già, come fa il Monitor.

**Progetto:** `docs/superpowers/specs/2026-12-22-wifi-in-diretta-design.md` («§» si riferisce a lui). Richiesta di Giovanni: «Lavora su modalità monitor per analisi della
rete wifi […] con spiegazione live dei valori etc», poi «Sensore e pagina».

## Vincoli per tutti i compiti

- Le letture non entrano nello Scan, in `s.last`, in `/api/scan`, nei rapporti, in `storico.json` o in localStorage (§7.5).
- Il PC non trasmette niente di suo oltre alla ricerca normale di Windows e ai ping al router, solo verso indirizzi privati.
- Chiamate a Windows solo in `*_windows.go`, con ripiego; niente cgo; `go vet` nelle quattro varianti. Errori riconosciuti dal codice, mai dal testo.
- Quello che non si è misurato non si giudica e dice il motivo (§6.6). Una frase non dà mai una colpa che non è stata misurata (§6.3).
- Italiano ovunque, WCAG 2.1 AA nei due temi, mai solo il colore, movimento ridotto. Nessuna dipendenza nuova.
- La scena costa al massimo 2 millesimi di processore a fotogramma.

## Due cose decise qui

- **Chi ferma chi.** Un lavoro che non può stare insieme alla lettura (analisi, test del processore, del disco e di Internet, «Misura qui», inventario della rete) la ferma da
  solo: lo fa l'agente, quando quel lavoro parte. La pagina la fa ripartire quando il lavoro è finito. Così non serve ricordarsene in ogni pulsante, e vale anche se il lavoro parte da
  un'altra finestra.
- **Il motivo delle disconnessioni non si chiede.** Microsoft scrive che `wlanReasonCode` è sempre «riuscito», tranne per i collegamenti non riusciti. Si contano e basta.

## Da guardare con attenzione

1. PC senza Wi-Fi, scheda spenta o staccata mentre si legge: la pagina lo dice e si riaccende da sola. → compiti 2 e 3.
2. Windows che nega la posizione: stesso testo e stesso pulsante di oggi, non «non misurato». → compiti 3 e 7.
3. Il router che ignora i ping: nessun giudizio e nessuna perdita. → compito 5.
4. Un access point con più reti (ospiti, dispositivi): non sono vicini sul canale. → compito 5.
5. La finestra ridotta a icona per dieci minuti: la lettura si ferma, e al ritorno riparte senza errori. → compiti 3 e 7.

---

### Compito 1: i contatori della scheda

**File:** `windows/internal/wlan/survey.go`, `windows/internal/winapi/wlansurvey_windows.go`; prova `windows/internal/wlan/survey_test.go`.

**Produce:**
```go
// Contatori: i frame trasmessi dalla scheda e quelli che ha dovuto rispedire almeno una volta, sommati su tutte le radio.
type Contatori struct{ Trasmessi, Ripetuti uint64 }
func ParseStatistics(b []byte) (Contatori, error)              // wlan
func (s *WlanSession) Contatori(guid [16]byte) (wlan.Contatori, error) // winapi, opcode 0x10000101
```
`WLAN_STATISTICS`: `dwNumberOfPhys` al byte 216, le radio dal 224, 144 byte l'una; `ullTransmittedFrameCount` a +0, `ullRetryCount` a +24.

- [ ] Prova: due radio costruite byte per byte (1000 e 40, 500 e 10) → `{1500, 50}`; nessuna radio → `{0, 0}`; struttura più corta di quanto dichiara → errore.
- [ ] `go test ./internal/wlan`: prima fallisce, poi passa. `go vet` con `GOOS=windows`. Commit.

### Compito 2: la scheda, anche scollegata

**File:** `windows/internal/diretta/radio_windows.go`, `radio_other.go`; `windows/internal/winapi/wlansurvey_windows.go`; `windows/internal/survey/survey_windows.go`.

**Produce:**
```go
// package diretta
type Radio interface {
	survey.Radio                          // Link, Scan, Networks, Gateway, Close
	Contatori() (wlan.Contatori, error)
	Cadute() int                          // disconnessioni segnalate da Windows dall'ultima chiamata
}
func Apri() (Radio, error)                // fuori da Windows: survey.ErrUnavailable
// package winapi
func (s *WlanSession) ContaCadute(guid [16]byte) (func() int, error)
```

- `survey.openRadio` si divide: la parte che legge (`winRadio`) resta lì ed è usata da tutti e due; `Apri` accetta la scheda scollegata, e finché non è collegata a ogni `Link`
  guarda se se n'è collegata un'altra. `Gateway` si rilegge quando il collegamento cambia, e finché è vuoto.
- `ContaCadute` registra `WLAN_NOTIFICATION_SOURCE_ACM` (8) con un'unica funzione per tutto il programma; il contesto è un numero, non un puntatore. Conta
  `wlan_notification_acm_disconnected` (21) della scheda indicata e torna subito. Se la registrazione non riesce: conto sempre zero, si va avanti.
- [ ] Prova (CI su Windows): `TestApriWindows` apre, legge e chiude; senza servizio WLAN l'errore è quello che Polaris usa già, riconosciuto dal codice. Commit.

### Compito 3: il lavoro che legge

**File:** `windows/internal/diretta/diretta.go`; prova `diretta_test.go` con una radio e un pinger finti.

**Produce:**
```go
type Lettura struct {
	N         int        `json:"n"`                    // da 1, sempre in salita
	Quando    int64      `json:"quando"`               // ms dal 1970
	Collegato bool       `json:"collegato"`
	SSID, BSSID, Phy, Banda string                     // json: ssid, bssid, phy, banda; omitempty
	Canale    int        `json:"canale,omitempty"`
	RssiDbm   *int       `json:"rssiDbm,omitempty"`
	Qualita   *int       `json:"qualita,omitempty"`    // 0-100: serve se la scheda non dà i dBm
	RxMbps, TxMbps int                                 // json: rxMbps, txMbps; omitempty
	Ping      []*float64 `json:"ping"`                 // le prove finite in questo secondo; null = persa
	PingNo    string     `json:"pingNo,omitempty"`     // perché il router non si misura
	Trasmessi *uint64    `json:"trasmessi,omitempty"`
	Ripetuti  *uint64    `json:"ripetuti,omitempty"`
	Cadute    int        `json:"cadute,omitempty"`
	Cerca     bool       `json:"cerca,omitempty"`      // Windows sta cercando le reti
	Errore    string     `json:"errore,omitempty"`
}
type Stato struct {
	Attiva  bool       `json:"attiva"`
	Motivo  string     `json:"motivo,omitempty"`       // perché si è fermata da sola
	Letture []Lettura  `json:"letture"`
	Reti    []scan.Bss `json:"reti"`
	Cercato int64      `json:"cercato,omitempty"`      // fine dell'ultima ricerca riuscita
}
func Avvia(r Radio, nuovo func() (winapi.Pinger, error)) *Lavoro
func (l *Lavoro) Stato(dopo int) Stato                 // e segna che qualcuno sta guardando
func (l *Lavoro) Cerca() bool                          // false se è fermo o sta già cercando
func (l *Lavoro) Ferma(motivo string)
func (l *Lavoro) Aspetta()
```

- Un secondo per lettura; un ping ogni 200 ms; una ricerca all'avvio e ogni 60 secondi, l'elenco riletto dopo ogni ricerca e poi ogni 5 secondi (§7.2, §7.4). Durante la
  ricerca vale l'elenco di prima. Una rete non sentita dall'inizio dell'ultima ricerca esce dall'elenco.
- Le ultime 300 letture. Si ferma da sola dopo 15 secondi senza richieste e dopo 60 minuti.
- I ping senza risposta non fermano la serie: `pingSeries` del sopralluogo diventa riutilizzabile, invece di scriverne un'altra.
- [ ] Prove: letture numerate, al massimo 300, `dopo` ne restituisce solo di nuove; scollegata e ricollegata senza fermarsi, col gateway riletto; gateway pubblico o assente → nessun ping
  e il motivo; una prova persa è `null` e arriva entro un secondo dalle altre; elenco vecchio durante la ricerca, rete sparita dopo; una sola ricerca per volta; nessuno guarda → ferma col
  motivo; durata massima; errore di Windows in una lettura → scritto lì, e si continua. Tutto con `-race`. Commit.

### Compito 4: API e blocchi

**File:** `windows/internal/server/diretta.go`, `server.go`, `survey.go`, `speedtest.go`, `windows/cmd/lanterna/main.go`; prove `diretta_test.go`, `exclusive_test.go`.

**Produce:** `Server.Diretta func() (diretta.Radio, error)` (nil = 501) e le quattro chiamate di §7.5.

- I controlli di `startSurvey` diventano `occupata() error`, usata anche da qui. Ordine dei lucchetti: quello di oggi, col nuovo per ultimo.
- `startScan`, `startBench`, `startSpeed`, `startSurvey` e `startInventory` fermano la lettura quando partono davvero.
- [ ] Prove: 202 e poi le letture; seconda richiesta → 202 senza un secondo lavoro; 409 col motivo per ogni lavoro in corso; ognuno dei cinque lavori la ferma, e dopo si può riavviare; 501;
  `DELETE` ferma; `GET /api/scan` e il rapporto non contengono niente delle letture; i lucchetti con `-race`. Commit.

### Compito 5: dai numeri alle parole

**File:** `core/src/engine/diretta.ts`; prova `core/test/diretta.test.ts`.

**Produce:**
```ts
export interface LetturaWifi { /* i nomi JSON del compito 3 */ }
export interface ValoreVivo { id: string; nome: string; numero: string; unita: string; tono: 'ok' | 'info' | 'attenzione' | 'problema' | 'niente'; parola: string; che: string; fare: string; v?: number; perche?: string }
export interface RispostaViva { tono: ValoreVivo['tono']; titolo: string; sotto: string; breve: string; valori: ValoreVivo[] }
/** Nell'ordine delle stelle: Segnale, Canale, Velocità, Protezione. */
export interface MomentoVivo { risposte: [RispostaViva, RispostaViva, RispostaViva, RispostaViva]; frase: FraseViva; scene: ScenaViva }
export interface FraseViva { id: string; tono: ValoreVivo['tono']; frase: string; perche: string; fare: string; stella: number | null; fatto?: boolean }
export interface ScenaViva { collegato: boolean; dbm?: number; mbps?: number; ms?: number; ripetuti?: number; occupato?: number; vicini: Bss[]; mia?: Bss; altro?: { nome: string; dbm: number } }
export function momento(letture: readonly LetturaWifi[], reti: readonly Bss[], cercato: number | undefined, prima?: MomentoVivo): MomentoVivo
```

- Traduzione di `valori.mjs`: stesse soglie, stesse frasi, stesse regole (§6.3, §6.4). In più: finestre di 15 secondi senza le letture fatte mentre Windows cercava; `cochannel` e
  `siblingOf` del motore per i vicini; «AP A», «AP B» nell'ordine in cui si incontrano; stima dei dBm dalla qualità, detta; elenco più vecchio di 90 secondi fuori dalla frase.
- `prima` serve alle due regole col tempo: una causa nuova regge due letture e la frase vecchia almeno 3 secondi; i fatti si dicono subito.
- [ ] Prove: i 36 casi di `prova-frase.mjs`; 40.000 letture a caso con le sue tre regole; router che non ha mai risposto; contatori fermi o con meno di 50 frame; canale radar; ogni riga di §6.6;
  una causa che dura un secondo non cambia la frase. `diretta.ts` non finisce in `engine.js` (`core/test/engine.test.ts`). Commit.

### Compito 6: le quattro stelle vive

**File:** `core/src/ui/cielo/stelle-vive.ts`, `core/src/ui/cielo/valori-vivi.tsx`, `cielo.css`; prova `core/test/stelle-vive.test.ts`.

**Produce:** `quadroVivo(m: MomentoVivo): Quadro` e `<ValoriVivi risposta storia />`, che sta dentro la stella aperta: ogni valore col suo numero, la parola, la scala e la traccia dei 40 secondi prima.

- `info` non cambia la stella: è a posto, con la parola. Disegni e scale sono quelli di oggi (`segnale`, `canale`, `corsie`, `scudo`).
- [ ] Prove: una stella per risposta, col giudizio peggiore; scollegato → Segnale e Velocità in problema, le altre dicono perché; sensore assente → mai nominato come guasto; niente trattini,
  «undefined» o numeri con più cifre di quelle misurate. Commit.

### Compito 7: la sessione e la pagina

**File:** `core/src/ui/diretta.ts`, `api.ts`, `App.tsx`, `views.tsx`, `core/src/demo/diretta.ts`; prova `core/test/diretta-ui.test.ts`, `core/prove/cielo.cjs`.

**Produce:** `useDiretta({ viva, scan }): { su, accendi, letture, momenti, errore, cerca }`; comandi «In diretta» (interruttore) e «Cerca di nuovo» nella pagina Wi-Fi.

- Parte entrando nella pagina con l'agente e un'analisi fatta qui, si ferma uscendo. Se l'agente l'ha fermata per un altro lavoro riprova ogni 3 secondi. Un rapporto aperto da file non è questo PC:
  niente diretta.
- Ogni momento resta com'è nato, gli ultimi 300: la striscia del tempo torna a quel secondo senza rifare i conti.
- Accanto al nome del PC: «in diretta» oppure la data dell'analisi. Suoni: la nota della stella che cambia, al massimo una ogni 3 secondi.
- Dimostrazione: letture simulate da `simula.mjs`, dette tali; Casa mostra il canale affollato, Clinica l'access point lontano e il cambio.
- [ ] Prove: tutto il giro con l'agente finto di `cielo.cjs` (parte, si ferma uscendo, si ferma per un'analisi e riprende, striscia, posizione negata); misure e gesti di tutte le pagine ancora verdi. Commit.

### Compito 8: la scena

**File:** `core/src/ui/cielo/corpi.ts`, `cielo.ts`, `disegni.ts`, `palco.tsx`; prova `core/test/cielo.test.ts`.

- Costellazione: la luce delle tre bande è il segnale; le perle tra access point e PC sono velocità (quante), risposta (quanto corrono), invii ripetuti (si spengono e ripartono), occupazione
  (bande ambra, perle ferme); bande spente se il PC è scollegato (§6.2).
- Dentro le stelle: scia del PC degli ultimi 40 secondi e seconda antenna in Segnale; comete perse in Velocità.
- [ ] Prove: ogni disegno sotto i 6000 punti; con meno segnale meno luce; scollegato → bande spente; scena ferma con movimento ridotto; costo sotto i 2 ms. Foto nei due temi e sul telefono. Commit.

### Compito 9: guide e documenti

- Guida «Il Wi-Fi in diretta»; ogni valore ha la sua metrica in `METRICS` o rimanda a una che c'è. `README.md`, `LEGGIMI.txt` (solo ASCII), `ARCHITETTURA.md`, `VERIFICHE.md` §22, `CLAUDE.md`.
- La pagina dice che, da Windows 11 24H2, mentre legge resta accesa l'icona della posizione.
- [ ] `guides.test.ts` e `tools.test.ts` verdi; `file windows/LEGGIMI.txt` dice ASCII. Commit.

### Compito 10: revisione, CI, PC

- [ ] Un revisore che non ha visto il lavoro; correzioni con una prova che prima fallisce.
- [ ] CI verde. Build sul PC di Giovanni. **Da provare lì, con il suo OK:** il driver riempie i contatori? l'icona della posizione? il cambio di access point camminando? La sua scheda
  (Intel BE200) oggi è scollegata: serve collegarla a una rete Wi-Fi.
