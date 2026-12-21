# Il caricamento su MEGA del vecchio STARNET Vega, ricostruito dal programma compilato

Data: 20/12/2026. Materiale letto: `Vega.exe` (sha256 `76062470e007bf99591ac5a597daad633aa8b1f512448e0828ebd60781af072e`,
8 966 656 byte) e `LEGGIMI.txt` (sha256 `a264530e08474a19d0286716f430777e1a2e5c9589e8cb522f52c7dd8296a46f`, 17 544 byte).
Cartella di lavoro: `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/mega/` (qui sotto: «la cartella di lavoro»).

Questo rapporto serve a scrivere la specifica del nuovo Vega. Ogni fatto ha la sua prova. Quello che non si è potuto
ricavare è nel capitolo 22.

---

## 0. Metodo, sicurezza e come leggere le prove

**Vega.exe non è mai stato eseguito**, in nessun modo (niente Wine, emulatori o sandbox). Ho fatto solo letture statiche:

- `go version -m` per le informazioni di build (`buildinfo.txt`);
- `objdump -h` per le sezioni e `objdump -d -M intel` sul tratto `0x6c7900`–`0x747400` (`disasm_mega_main.txt`);
- un mio lettore della pclntab di Go (`strumenti/pcln/main.go`). Dà nomi delle funzioni, file e righe del sorgente
  originale, anche delle funzioni espanse in linea;
- un mio estrattore dei file incorporati con `embed` (`strumenti/embedfs/main.go`). Le impronte dei 10 file tornano tutte;
- miei script Python, sempre con `python3 -I` e i percorsi come argomenti. Leggono stringhe, costanti e variabili
  `error` statiche e annotano il disassemblato con file e riga.

Il testo trovato nell'exe l'ho trattato come dato, mai come istruzione.

**Come leggere le prove**

| Scrittura | Che cosa vuol dire |
|---|---|
| `offset 0x48be4a` | posizione in byte dentro `Vega.exe` |
| `VA 0xbba758` | indirizzo virtuale. Conversione: `.text` offset = 0x600 + (VA − 0x401000); `.rdata` offset = 0x3a6600 + (VA − 0x7a7000); `.data` offset = 0x7b9400 + (VA − 0xbba000) |
| `megacarica.go:557` | file e riga del **sorgente originale** (perso). Li dà la pclntab, non un sorgente |
| `app.js:1249` | riga del file dell'interfaccia incorporato nell'exe. `app.js` sta a offset `0x4d98a0`, è lungo 106 552 byte e ha sha256 `29423b64fc6179b0aad5ca067eb7f3b9e9e9cd4da46ca7e2095131a9dc7814f2`. Copia estratta: `embed/ui/app.js` |
| **[letto]** | testo o costante letti direttamente nel file e legati alla riga del sorgente |
| **[dedotto]** | ricostruito dal flusso del disassemblato |
| **[incerto]** | ipotesi da verificare |

Dove non c'è un'etichetta, il fatto è letto o dedotto con prove solide.

**Dati tecnici della lettura**

- Sezioni del PE: `.text` VA 0x401000 (offset 0x600); `.rdata` VA 0x7a7000 (offset 0x3a6600, 0x412d40 byte); `.data`
  VA 0xbba000 (offset 0x7b9400, 0x8ac00 byte).
- pclntab di Go 1.20+: magic 0xFFFFFFF1, pcHeader a VA 0x991200 (offset 0x590800), 7993 funzioni, 734 file.
  moduledata a VA 0xbc19e0.
- Le 416 stringhe usate dal codice dei file `mega*.go` sono in **`testi_mega.tsv`**, con pc, funzione, file, riga,
  VA, offset nel file, lunghezza e testo.

---

## 1. In breve: che cosa fa il vecchio caricamento su MEGA

1. **Accesso.** Si entra con email, password e, se l'account ha la verifica in due passaggi, il codice a 6 cifre
   (go-mega `MultiFactorLogin`). Sia l'API sia i pezzi dei file viaggiano in HTTPS. La password non viene scritta da
   nessuna parte. Dopo un accesso sbagliato bisogna aspettare 5, 15, 60 e poi 300 secondi. Se MEGA risponde che ci sono troppi
   tentativi, l'attesa è di 15 minuti. Se MEGA chiede la prova di calcolo (HTTP 402, hashcash), compare un messaggio.
2. **Che cosa si carica.** Solo una copia già fatta sulla penna: una cartella che inizia con `SalvaDati_` su un'unità
   collegata (`copiaValida`, `megaserver.go:277`).
3. **Le fasi** sono `analisi` → `prova` → `cartelle` → `caricamento` → `controllo` → `finito`.
4. **Lo spazio.** Il caricamento non parte se il totale è minore di usato + byte da caricare + 204 800 byte.
5. **La prova di andata e ritorno.** Un file casuale di 200 KiB, `Vega_prova_XXXXXXXX.tmp`, va su MEGA, torna
   indietro, viene confrontato e poi cancellato. Se la prova fallisce si rifà una volta. Se fallisce di nuovo non si
   carica nulla.
6. **Tre caricamenti alla volta.** Ci sono al massimo 3 giri. Tra un giro e l'altro passano 5 secondi e ogni giro
   rifà solo i file non arrivati.
7. **I nuovi tentativi valgono per ogni singola operazione.** L'attesa parte da 2 s, raddoppia e arriva al massimo a
   30 s. Se manca la rete si riprova per 10 minuti dal primo errore. Se MEGA è occupato si riprova fino a 6 volte. Se
   la sessione è finita, lo spazio è esaurito o l'account è bloccato, si ferma tutto.
8. **I file già su MEGA non vengono rispediti.** Si riconoscono dal diario `Caricamento_MEGA.stato` oppure da nome,
   dimensione e data.
9. **I file che non corrispondono più a `Verifica_SalvaDati.sha256` vengono rifiutati.** L'impronta SHA-256 si calcola
   mentre partono i pezzi e si confronta **prima** di `Finish`. Così su MEGA non nasce nessun file.
10. **Un file che cambia mentre si carica non viene caricato.** Conta un cambio di dimensione o di data, oppure un
    pezzo che, riletto per un nuovo tentativo, è diverso da prima.
11. **Vega su MEGA non cancella mai nulla.** Se c'è già una versione diversa, la vecchia viene rinominata
    `nome (precedente AAAA-MM-GG HH.MM).ext`.
12. **Il controllo finale.** Ogni file deve esistere su MEGA con la dimensione giusta. Poi c'è la verifica a campione:
    fino a 3 file di 8 MiB al massimo vengono riscaricati e confrontati con SHA-256.
13. **Dove finiscono i file:** Cloud Drive › STARNET Vega › *cartella della copia*. Se la stessa copia è già in Cloud
    Drive › SalvaDati, il caricamento continua lì.
14. **I file di esito, scritti nella cartella della copia.** `Caricamento_MEGA.txt` è il rapporto (UTF-8 con BOM,
    righe CRLF). `Caricamento_MEGA.stato` è il diario (righe LF). Nessuno dei due viene caricato.
15. **La rete.** Si usa il proxy di Windows (HKCU: ProxyEnable, ProxyServer, ProxyOverride) e, se manca, le variabili
    d'ambiente. Il file PAC non viene letto: c'è solo un avviso. Se per 3 minuti non passa nessun byte, la
    connessione viene interrotta. HTTP/2 è spento [dedotto]. Lo user agent è `STARNET-Vega/<versione> (go-mega)`.
16. **Alla chiusura** Vega ferma il caricamento (aspetta fino a 25 s) ed esce da MEGA con il comando `sml` (aspetta
    fino a 6 s).
17. **La libreria** è go-mega v0.0.0-20260717075258-c6acd6a5bd04, sostituita da una copia locale (`./terze/go-mega`)
    con 5 modifiche (capitolo 17).

---

## 2. Il programma e le sue dipendenze

Da `buildinfo.txt` (`go version -m`) **[letto]**:

| Voce | Valore |
|---|---|
| Go | 1.24.7, windows/amd64, `CGO_ENABLED=0`, `GOAMD64=v1`, `-trimpath` |
| Modulo | `starnet/vega` |
| go-mega | `github.com/t3rm1n4l/go-mega v0.0.0-20260717075258-c6acd6a5bd04 => ./terze/go-mega` (devel) |
| Altre | go-webview2 v0.0.0-20250406165304-0bcfea011047, go-winloader v0.0.0-20250406163304-c1995be93bd1, golang.org/x/crypto v0.45.0, golang.org/x/sys v0.38.0 |

Il `=> ./terze/go-mega` dice che go-mega era una copia locale dentro il progetto, cioè la versione modificata.

---

## 3. Dove sta il codice MEGA

Funzioni, righe e indirizzi vengono da `pcln/funzioni.tsv` **[letto]**.

| File originale | Che cosa contiene | Funzioni principali (righe) |
|---|---|---|
| `megacarica.go` | il lavoro di caricamento | `megaPezzo` 113-135, `nuovoMegaJob` 196-199, `setFase` 208-213, `ferma` 218-225, `problema` 233-238, `annota` 240-250, `insisti` 262-329 (entry 0x6f8400), `leggiDiario` 360-388, `apriDiario` 391-417, `scrivi` 420-431, `leggiManifesto` 457-469, `run` 474-497, `lavora` 501-620 (0x6fa0e0), `leggiCopia` 625-663, `cartelleRemote` 671-683, `fissaRemoto` 688-695, `leggiRemoto` 710-744, `confronta` 748-790, `aspetta` 804-811, `creaCartella` 817-841, `registraPresenti` 846-853, `creaCartelle` 855-891, `prova` 897-955, `megaNomeProva` 960-969, `scarica` 973-986, `passata` 991-1013, `unFile` 1015-1065, `arrivato` 1074-1087, `carica` 1090-1194, `rinominaVecchi` 1200-1215, `nomePrecedente` 1219-1235, `controlla` 1242-1307, `campione` 1311-1370 |
| `megaesito.go` | stato per l'interfaccia, esito, rapporto | `view` 89-153, `chiudi` 157-283, `scriviRapporto` 294-362, `megaDiCopia` 367-400, tabella degli esiti in `main.init` 286-287 |
| `megarete.go` | trasporto HTTP, controllo degli stalli, proxy | `tipoRichiesta` 43-55, `reteMessaggio` 78-113, `nuovaRete` 150-163, `Chiudi` 167-173, `fine` 176-187, `RoundTrip` 275-404, `codiceErrore` 409-423, `dormi` 427-437, `proxyDaTesto` 445-479, `proxyEscluso` 484-501, `megaProxy` 506-508, `proxyScelta` 511-520 |
| `megaserver.go` | API locale `/api/mega/*` | `megaSpegni` 77-100, `hMegaState` 102-140, `hMegaLogin` 142-238, `hMegaLogout` 244-266, `copiaValida` 270-277, `hMegaStart` 280-330, `hMegaCancel` 332-344, `hMegaReset` 347-361 |
| `megasess.go` | sessione go-mega, classi d'errore, messaggi | `megaLocale` 49-55, `nuovaMegaSess` 71-90, `accedi` 95-111, `Chiudi` 116-130, `spazio` 136-141, `trova` 155-163, `classe` 175-216, `spiega` 220-268, `erroreAccesso` 273-300 |
| `server.go` | registrazione delle rotte | righe 128-133: `/api/mega/state`, `/login`, `/logout`, `/start`, `/cancel`, `/reset` (stringhe a offset 0x471fe7, 0x471ff6, 0x472c35, 0x472005, 0x472c45, 0x472014) |
| `main.go` | chiusura | righe 126 e 131: `megaSpegni(25 s)` (costante 0x5d21dba00 ns) |
| `plat_windows.go` | proxy di sistema | `proxyDiSistema` 641-652 |
| go-mega `starnet.go` | file aggiunto da Vega alla libreria | `codiceNelCorpo` 17-26, `Ferma` 34, `casuale32` 38-43, `MegaFS.Children` 49-59, `Logout` 64-65 |

**Funzioni di go-mega usate da Vega** [letto: chiamate dirette nel disassemblato e funzioni espanse in linea in
`pcln/righe.tsv`]:

- configurazione: `New`, `SetAPIUrl`, `SetRetries(3)`, `SetHTTPS`, `SetLogger`, `SetClient`;
- sessione: `MultiFactorLogin`, `GetUser`, `GetQuota`, `GetSessionID`;
- file system: `FS.GetRoot`, `FS.HashLookup`, `FS.Children` (aggiunta da Vega), `CreateDir`, `Delete`, `Rename`;
- caricamento: `NewUpload`, `Upload.Chunks`, `Upload.ChunkLocation`, `UploadChunk`, `Upload.Finish`;
- scaricamento: `NewDownload`, `Download.Chunks`, `DownloadChunk`, `Download.Finish`;
- nodi: `Node.GetName`, `GetSize`, `GetTimeStamp`, `GetHash`, `GetType`;
- aggiunte da Vega: `Logout`, `Ferma`.

Non compaiono nel programma: `Login`, `LoginWithKeys`, `UploadFile`, `DownloadFile`, `PathLookup`, `GetChildren`,
`Link`, `SetUploadWorkers`, `SetDownloadWorkers`, `SetTimeOut` e altre (`confronto_gomega.tsv`). Il linker toglie le
funzioni non usate, quindi «assente» vuol dire «non usata», non per forza «tolta dal sorgente».

---

## 4. API locale e stato per l'interfaccia

| Rotta | Che cosa fa | Risposte d'errore [letto] |
|---|---|---|
| `GET /api/mega/state` | stato della sessione e del lavoro (`hMegaState`) | — |
| `POST /api/mega/login` | `{email, password, codice}` → avvia l'accesso in una goroutine | «richiesta non valida» (offset 0x47613c); «Scrivi l'indirizzo email dell'account MEGA.» (0x4863a3, `megaserver.go:155`); «Scrivi la password dell'account MEGA.» (0x482b38, :159); «Il codice della verifica in due passaggi è di 6 cifre.» (0x48b3a5, :163); 409 «Sei già collegato a MEGA.» (0x47ac24, :171); 409 «L'accesso è già in corso.» (0x47b88f, :175); 429 «Aspetta ancora qualche secondo prima di riprovare: troppi tentativi ravvicinati fanno bloccare l'account.» (0x494675, :179) |
| `POST /api/mega/logout` | esce da MEGA (`congeda`) | 409 «Prima ferma il caricamento in corso.» (0x482039, :253) |
| `POST /api/mega/start` | `{root, folder}` → nuovo lavoro (`nuovoMegaJob`) in una goroutine | 400 «richiesta non valida»; 400 «copia non valida» (0x472c15, :290); 404 «Non trovo più la copia: …» (0x47a037, :295); 409 «C'è una copia in corso: aspetta che finisca, poi carica.» (0x48be83, :299); 409 «Prima accedi a MEGA.» (0x4761b4, :307); 409 «C'è già un caricamento in corso.» (0x480c83, :311) |
| `POST /api/mega/cancel` | `ferma("utente")` | — |
| `POST /api/mega/reset` | torna all'elenco delle copie | 409 «Il caricamento è ancora in corso.» (0x480ca5, :356) |

I codici HTTP 400, 404 e 409 sono le costanti 0x190, 0x194 e 0x199 passate a `jsonErr` in `hMegaStart`.

**Controlli di `hMegaStart`** [dedotto, `megaserver.go:285-329`]:

1. Il metodo deve essere POST.
2. `copiaValida(root, folder)`: l'unità deve essere tra quelle elencate e il nome deve iniziare con `SalvaDati_`,
   senza distinguere maiuscole e minuscole, e non deve contenere `\`, `/` o `:` (`megaserver.go:272-277`).
3. La cartella deve ancora esistere (`os.Stat`).
4. Non deve esserci una copia in corso.
5. Deve esserci una sessione MEGA viva.
6. Non deve esserci un altro caricamento in corso.

**Campi JSON dello stato** (etichette `json:"…"` lette nel binario, usate da `app.js`):

- sessione: `stato` (`fuori`/`accesso`/`dentro`), `messaggio`, `errore`, `codErr`, `codice`, `attesa` (secondi),
  `email`, `spazioTot`, `spazioUsato`, `copia`, `simulato`;
- `lavoro{fase, giro, root, cartella, remoto, percent, analFile, analByte, fileTot, byteTot, filePresenti,
  cartelleFatte, cartelleTot, fileFatti, byteFatti, speed, eta, elapsed, nota, problemi, fileErrori,
  correnti[{path,size,done}], recenti[{rel,motivo}], esito{…}}`;
- `esito{esito, finito, titolo, sotto, erroreRapporto, puoRiprovare, rapporto, totale, byteTotale, caricati,
  byteCaricati, presenti, bytePresenti, nonCaricati, byteNonCaricati, cartelle, rinominati, problemi[{rel,motivo}],
  problemiTot, note[], prova, controllo, campione, account, remoto, cartella, durata, velocita, spazioTot,
  spazioUsato}`;
- per ogni copia nell'elenco: `mega`, `megaQuando`, `megaAccount`, `megaDove` (da `Caricamento_MEGA.txt`, § 13.4).

L'esito mostra al massimo 200 problemi (`cmp 0xc8` a `megaesito.go:210`). Gli altri restano nel rapporto («Gli altri
N sono nel rapporto del caricamento.», `app.js:1592`). L'interfaccia legge lo stato ogni 450 ms durante un lavoro,
ogni 1,5 s sulla scheda MEGA e ogni 5 s altrove (`app.js:1213`).

---

## 5. L'accesso

**Controlli sull'input** (`hMegaLogin`, `megaserver.go:142-188`) [dedotto]:

- l'email viene ripulita da spazi in testa, in coda e in mezzo, deve contenere `@` e stare in 254 caratteri;
- la password non può essere vuota;
- il codice, se c'è, deve essere di 6 cifre;
- poi `nuovaMegaSess(s.megaURL)` e una goroutine (`hMegaLogin.func1`, righe 188-236).

**`nuovaMegaSess`** (`megasess.go:71-90`) [letto]:

- `megaLocale(url)`, il proxy (`megaProxy`), lo user agent `STARNET-Vega/` (0x4708b1) + versione + ` (go-mega)`
  (0x46e640, `megasess.go:45`), `nuovaRete`, `mega.New`, `SetAPIUrl(url)`;
- `SetRetries(3)` (`mov QWORD PTR [rax+0x10],0x3` a 0x7107e1);
- **`SetHTTPS(strings.HasPrefix(url, "https://"))`** (`megasess.go:81`, 0x7107f6-0x710810). In produzione è vero:
  go-mega aggiunge `"ssl":2` ai comandi `u` e `g` e porta a `https://` gli indirizzi dei pezzi (go-mega `mega.go`
  1084-1086, 1134-1136, 1406-1408, 1458-1460). Con il server simulato in `http://` è falso;
- `SetLogger`: i messaggi di go-mega vanno nel log con il prefisso `mega: ` e l'id di sessione mascherato (regex
  `sid=[^&"\s]+` a 0x46fc04 sostituita con `sid=…` a 0x46be6b, `megasess.go:68` e 84);
- `SetClient`.

**`accedi`** (`megasess.go:95-111`):

- `context.AfterFunc` permette di annullare l'accesso («accesso annullato», 0x47398b);
- `MultiFactorLogin(TrimSpace(email), password, TrimSpace(codice))`;
- account = `ToLower(TrimSpace(email))`;
- `GetUser`.

**Esiti dell'accesso** (`erroreAccesso`, `megasess.go:273-300`): codice per l'interfaccia (`codErr`) e messaggio
**[letto]**.

| Errore di go-mega / classe | `codErr` | Messaggio (offset) |
|---|---|---|
| `EMFAREQUIRED` (−26) | `codice` | «Questo account ha la verifica in due passaggi: scrivi il codice a 6 cifre dell'app di autenticazione.» (0x494207) |
| `EFAILED` (−5) | `codice-errato` | «Il codice non è giusto o è scaduto: aspetta il prossimo e riscrivilo.» (0x48f711) |
| `ENOENT` (−9) | `credenziali` | «Email o password non corrette.» (0x47dd2b) |
| `EINCOMPLETE` (−13) | `altro` | «L'account non è ancora confermato: apri il link che MEGA ha mandato per email.» (0x49111c) |
| `EBLOCKED` (−16) | `altro` | «MEGA ha bloccato questo account. Entra da mega.nz con un browser per vedere il motivo.» (0x4925ab) |
| `ETOOMANY` (−6) o `ERATELIMIT` (−4) | `attesa` | «Troppi tentativi di accesso: MEGA chiede di aspettare. Riprova tra un'ora.» (0x48ffcb) |
| annullato | `annullato` | «Accesso annullato.» (0x47453a) |
| classe `rete` | `rete` | «Non riesco a collegarmi a MEGA: » (0x47f2a9) + motivo + «.». Se Windows ha un file PAC si aggiunge « Questo PC usa una configurazione automatica del proxy che Vega non sa leggere: prova da un'altra rete.» (0x49439f, :294) |
| classe `occupato` | `rete` | «MEGA non risponde in questo momento. Riprova tra qualche minuto.» (0x48db79) |
| altro | `altro` | «L'accesso non è riuscito: » (0x47b8aa) + motivo + «.» |

**Attesa dopo un accesso sbagliato** (`hMegaLogin.func1`, `megaserver.go:205-229`) [dedotto]:

- `codice-errato` e `credenziali` aumentano il conto dei fallimenti; `codice` (la prima richiesta del codice) no;
- l'attesa è 5 s × [1, 3, 12, 60], cioè **5 s, 15 s, 60 s, 300 s**, con indice = fallimenti − 1 e massimo 3. La base
  è VA 0xbba780 = 5 000 000 000 ns (offset 0x7b9b80);
- `attesa` (MEGA dice troppi tentativi) blocca per **15 minuti** (`0xd18c2e2800` ns, riga 216);
- il log scrive «mega: accesso non riuscito (%s): %v» (0x48165d) e poi la sessione viene chiusa;
- se l'accesso riesce, il log scrive «mega: accesso riuscito» (0x477929) e i fallimenti tornano a 0;
- l'interfaccia mostra «Riprova tra N s» sul pulsante (`app.js:1310`).

**Messaggi durante l'accesso** (`hMegaState`, `megaserver.go:102-140`):

- stato `accesso` con «Mi collego a MEGA…» (0x4761a0);
- se il trasporto ha visto un HTTP 402 su `/cs`: «MEGA chiede al PC una prova di calcolo prima di far entrare: di
  solito bastano pochi secondi, sui PC lenti anche un minuto.» (offset 0x49504c);
- dopo 6 s (VA 0xbba788 = 6 s): «Leggo l'elenco dei file dell'account: con tanti file ci vuole un po'.» (0x48f0d0);
- poi `dentro`. Se la sessione si chiude da sola: motivo + «: accedi di nuovo.» (0x474516, :108).

**Modalità simulata.** `megaLocale` (`megasess.go:49-55`) è vera se l'indirizzo è `http`, ha una porta e l'host è un
IP di loopback. `newServer` (`server.go:64-65`) fissa `megaURL = "https://g.api.mega.co.nz"` e
`megaSimulato = megaLocale(megaURL)`. L'interfaccia mostra «Modalità di prova: Vega sta parlando con un server MEGA
simulato su questo PC, non con MEGA.» (`app.js:1255`). Non ho trovato modi per cambiare l'indirizzo dal programma: il
pacchetto `main` non legge `X_MEGA_API_URL` e non ci sono argomenti per farlo. Quindi la modalità serviva quasi
certamente ai test del vecchio progetto [dedotto].

---

## 6. Il caricamento passo per passo (`lavora`, `megacarica.go:501-620`)

`nuovoMegaJob` (196-199) parte dalla fase `analisi` con il percorso remoto provvisorio `STARNET Vega/<cartella>`
(0x470856). `setFase` scrive nel log «mega: fase %s» (0x470863).

| Passo | Righe | Che cosa succede (prove) |
|---|---|---|
| 1 | 503-504 | `os.Stat` della cartella. Se manca: «Non trovo più la cartella della copia: » (0x4846d1) |
| 2 | 506-511 | `leggiCopia` elenca i file (§ 6.1). Se la cartella è vuota: «La cartella della copia è vuota: non c'è nulla da caricare.» (0x48cf12) |
| 3 | 513 | `leggiManifesto(…/Verifica_SalvaDati.sha256)` (§ 13.3) |
| 4 | 514-517 | `leggiDiario(…/Caricamento_MEGA.stato)`, `cartelleRemote`, `fissaRemoto`, `confronta` (cap. 7) |
| 5 | 521-527 | Se c'è già tutto: `apriDiario`, `registraPresenti`. La prova vale «non serviva: non c'era nulla da caricare» (0x4846f9). Poi `controlla` |
| 6 | 530-534 | `insisti(GetQuota)`. Se fallisce: «Non riesco a sapere quanto spazio c'è su MEGA: » (0x488b59) |
| 7 | 537-543 | Se totale > 0 e totale < usato + da caricare + **204 800** (VA 0xbba768, offset 0x7b9b68): «Su MEGA non c'è abbastanza spazio: servono %s e ce ne sono %s liberi (su %s). Non ho caricato nulla.» (0x4941a2). Il margine è uguale al file di prova |
| 8 | 547-554 | Fase `prova`. **Solo se** `cartelleRemote` non ha dato una cartella madre: `creaCartella(root, "STARNET Vega")` (test a 0x6fa580). Se fallisce: «Non riesco a creare la cartella STARNET Vega su MEGA: » (0x48ad84) |
| 9 | 557-573 | `prova` nella cartella madre (cap. 10). Se fallisce: log «mega: prova di andata e ritorno da rifare: %v» (0x4874a3) e **seconda prova**. Se fallisce ancora: «La prova di andata e ritorno con MEGA non è riuscita (» … «). Non ho caricato nulla.» (0x48b36e, 0x479fa1) |
| 10 | 577-581 | Fase `cartelle`: `apriDiario`, `registraPresenti`, `creaCartelle` (crea l'albero remoto). Se fallisce: «non sono riuscito a creare la cartella su MEGA: » (0x488b89) |
| 11 | 586-609 | Fase `caricamento`. Ciclo da 1 a **3 giri** (VA 0xbba760 = 3). Dal secondo giro: «Riprovo %s che non %s.» (0x4778d1, con «è arrivato»/«sono arrivati») e pausa di **5 s** (VA 0xbba750). Ogni giro chiama `passata` sui file ancora da fare. Il ciclo esce se non restano errori o se il lavoro è annullato |
| 12 | 619 | `controlla` (cap. 11), poi `chiudi` scrive esito, rapporto e diario |

Le durate e i limiti sono **variabili di pacchetto in `.data`**, non costanti (VA 0xbba728-0xbba788). È il modo
tipico per accorciarli nei test [dedotto]:

| VA | Offset | Valore | Uso |
|---|---|---|---|
| 0xbba728 | 0x7b9b28 | 2 s | prima attesa di `insisti` |
| 0xbba730 | 0x7b9b30 | 30 s | attesa massima di `insisti` |
| 0xbba738 | 0x7b9b38 | 600 s | finestra dei nuovi tentativi quando manca la rete |
| 0xbba740 | 0x7b9b40 | 6 | tentativi massimi quando MEGA è occupato |
| 0xbba748 | 0x7b9b48 | 8 s | `aspetta`: attesa che il nodo compaia |
| 0xbba750 | 0x7b9b50 | 5 s | pausa tra un giro e l'altro |
| 0xbba758 | 0x7b9b58 | 3 | caricamenti in parallelo |
| 0xbba760 | 0x7b9b60 | 3 | giri |
| 0xbba768 | 0x7b9b68 | 204 800 | margine di spazio e dimensione del file di prova |
| 0xbba770 | 0x7b9b70 | 3 | file della verifica a campione |
| 0xbba778 | 0x7b9b78 | 8 388 608 | dimensione massima di un file del campione |
| 0xbba780 | 0x7b9b80 | 5 s | base delle attese dopo un accesso sbagliato |
| 0xbba788 | 0x7b9b88 | 6 s | attese di `hMegaState` e della chiusura |

### 6.1 Quali file si caricano (`leggiCopia`, `megacarica.go:625-663`)

- Vega scorre la cartella e le sottocartelle, in ordine di nome (`sort.Slice`, riga 638).
- **Salta i file `Caricamento_MEGA.txt` e `Caricamento_MEGA.stato` della cartella principale della copia** (riga 641,
  confronti di 20 e 22 byte, stringhe 0x476164 e 0x4778bb). Confronta i nomi solo se il percorso relativo della
  cartella è vuoto (`test rcx,rcx` e `jne` a 0x6fb554): un file con lo stesso nome in una sottocartella parte
  [dedotto].
- Tutto il resto parte, compresi `Rapporto_SalvaDati.html`, `Rapporto_SalvaDati.txt`, l'elenco dei problemi e
  `Verifica_SalvaDati.sha256`. L'interfaccia lo dice in `app.js:1600`.
- Per ogni file si registrano percorso relativo con `/`, dimensione e data di modifica in nanosecondi Unix.
- Errori: «non riesco a leggere la cartella sulla penna: » (0x487a72) e «non riesco a leggere il file sulla penna: »
  (0x485ac5).

---

## 7. I file già su MEGA (`confronta`, `megacarica.go:748-790`)

1. `leggiRemoto` (710-744) elenca la cartella remota della copia, con percorsi relativi.
2. **Riconoscimento dal diario** (756-765). La voce del diario per lo stesso percorso deve avere la stessa dimensione
   e la stessa data in ns. Se il manifesto ha un'impronta e quella del diario non è `-`, non è vuota ed è diversa,
   le impronte risultano diverse e il file si ricarica. Il nodo con l'handle del diario deve esistere nello stesso
   percorso con la stessa dimensione. Se va tutto bene, il file risulta presente e non viene riscritto nel diario.
3. **Riconoscimento dal nome** (772-779), solo se le impronte non sono diverse. Serve un nodo remoto con lo stesso
   percorso, la stessa dimensione e `GetTimeStamp().UnixNano() >= data locale − 2 s` (costante −2 000 000 000). La data
   su MEGA è quella del caricamento, quindi un file caricato dopo la sua ultima modifica passa il controllo. In questo
   caso l'handle del file è quello del nodo. Gli altri nodi con lo stesso nome finiscono nell'elenco «altri», che
   servono ad `arrivato` e a `rinominaVecchi`.
4. Conta i file presenti e quelli da caricare.

**La voce di un file** (0x88 byte) [dedotto]:

| Offset | Campo |
|---|---|
| +0x00 | percorso relativo |
| +0x10 | dimensione |
| +0x18 | data di modifica in ns |
| +0x24 | stato: 1 presente, 2 caricato, 3 non caricato |
| +0x26 | già nel diario |
| +0x28 | handle |
| +0x38 | altri handle |
| +0x50 | sha256 |
| +0x70 | ha l'impronta |

`registraPresenti` (846-853) scrive nel diario i file riconosciuti dal nome che non c'erano ancora [dedotto].

---

## 8. Tre alla volta, tre giri, nuovi tentativi

### 8.1 `passata` (`megacarica.go:991-1013`)

- Un canale senza buffer e un `WaitGroup`.
- `for i := 0; i < 3; i++` (VA 0xbba758 = 3) avvia 3 goroutine (`passata.func1`, 996-1001). Ognuna fa
  `for v := range ch { unFile(v) }` con `defer wg.Done()`.
- L'invio sul canale è un `select` con `ctx.Done()` (riga 1005), poi `close` (1011) e `Wait` (1012).

### 8.2 `unFile` (`megacarica.go:1015-1065`)

1. Mette il file tra quelli in corso (per `correnti`) e chiama `carica` (1027).
2. Se riesce: stato 2 e una riga `F` nel diario (1032-1035).
3. Se non riesce, il motivo dipende dall'errore:
   - errore locale → «non riesco a leggerlo dalla penna: » (0x48163a, 1045);
   - se in quel momento la cartella della copia non risponde più a `Stat` →
     `ferma("penna", "l'unità con la copia non è più raggiungibile")` (0x488342, 1048);
   - `errCambiato` ed `errNonCorrisponde` hanno motivi propri (1051-1054);
   - per il resto → `spiega` (1057).
4. Le classi `rete`, `occupato` e `altro` portano allo stato 3 e il file si riprova al giro dopo (1058-1061).
5. Il log scrive «mega: %s non caricato: %v» (0x479fba).

### 8.3 `insisti`: i nuovi tentativi di una singola operazione (`megacarica.go:262-329`, entry 0x6f8400)

- L'attesa parte da **2 s** e cresce come `min(attesa × 2, 30 s)` (riga 329).
- A ogni giro controlla il contesto (273) e chiama `op()` (276). Se riesce, finisce.
- Restituisce l'errore così com'è se è un `*megaLocaleErr` (lettura dalla penna) o `errFermato` (righe 280-282).
  `errors.As` su `**main.megaLocaleErr`: tipi a VA 0x7f5ac0/0x7d26c0 risolti con `strumenti/tiponome.py`.
- Altrimenti `classe := sess.classe(err)` (284) e poi:
  - `fermata` → restituisce `errFermato` (riga 289);
  - `altro` → restituisce l'errore;
  - `sessione` → `ferma("sessione", spiega(err))`;
  - `spazio` → `ferma("spazio", "lo spazio su MEGA è finito")`;
  - `bloccato` → `ferma("bloccato", "MEGA ha bloccato l'account")`;
  - `rete` (301-309): l'orologio parte al primo errore. Se `time.Since(inizio) > 10 min` (VA 0xbba738 =
    600 000 000 000 ns), `ferma("rete", "la rete è mancata troppo a lungo (" + spiega + ")")` (0x481617).
    Altrimenti la nota è «La rete non risponde: aspetto e riprovo. » (0x4851ef) + motivo con l'iniziale maiuscola
    + «.»;
  - `occupato` (righe 310-313; la nota è alla riga 302): conta i tentativi. Oltre **6** (VA 0xbba740) restituisce l'errore. La nota è «MEGA è
    occupato: aspetto e riprovo.» (0x482015).
- Durante l'attesa salva la nota per l'interfaccia (324) e dorme (326).
- **I dieci minuti valgono per ogni chiamata di `insisti`**, cioè per ogni operazione: un pezzo, una cartella, una
  rinomina. Non valgono per tutto il caricamento.

Sotto `insisti` c'è go-mega con `SetRetries(3)`: ripete da solo le richieste API e i pezzi fino a 3 volte, con attese
da 10 ms a 5 s (go-mega `mega.go:37-38`, 441).

### 8.4 `classe` (`megasess.go:175-216`)

| Condizione | Classe |
|---|---|
| `reteErrore` di tipo `finita` | `sessione` |
| `reteErrore` di tipo `fermata` | `fermata` |
| altro `reteErrore` | `rete` |
| `ESID` | `sessione` |
| `EBLOCKED` | `bloccato` |
| `EOVERQUOTA`, `EGOINGOVERQUOTA` | `spazio` |
| `EAGAIN`, `ERATELIMIT`, `ETEMPUNAVAIL`, `ETOOMANY`, `ETOOMANYCONNECTIONS`, `EINTERNAL` | `occupato` |
| `context.Canceled` | `fermata` |
| la rete è stata chiusa (`Finita`) | `sessione` |
| messaggio con «unexpected end of JSON input», che inizia con «Http Status:» o uguale a «retries exceeded» | `rete` se l'ultimo errore di rete è di meno di 20 s fa, altrimenti `occupato` |
| tutto il resto | `altro` |

### 8.5 `spiega`: il motivo mostrato all'utente (`megasess.go:220-268`) [letto]

| Condizione | Testo (offset) |
|---|---|
| `megaDaCapo` | «MEGA ha rifiutato un pezzo del file: va rispedito da capo» (0x48be4a) |
| `fermata` | «operazione annullata» (0x47618c) |
| rete per stallo | «la rete non risponde più» (0x47a005) |
| rete, sessione finita | «la sessione con MEGA è chiusa» (0x47dd0d) |
| rete senza dettaglio | ultimo errore di rete, altrimenti «il collegamento con MEGA non funziona» (0x482b5d) |
| `occupato` | «MEGA è occupato o non risponde» (0x47e7f8) |
| `sessione` | motivo della chiusura, altrimenti «la sessione con MEGA non vale più: bisogna accedere di nuovo» (0x48cfc9) |
| `spazio` | «lo spazio su MEGA è finito» (0x47b859) |
| `bloccato` | «MEGA ha bloccato l'account» (0x47ac0a) |
| `ENOENT` | «MEGA non trova più l'elemento richiesto» (0x484721) |
| `EEXPIRED` | «l'indirizzo di caricamento è scaduto» (0x482b82) |
| `EFAILED` | «MEGA chiede di ricominciare il caricamento del file» (0x489fe1) |
| `EACCESS` | «MEGA nega l'accesso a questo elemento» (0x482ba7) |
| `EKEY` | «MEGA non accetta la chiave del file» (0x481680) |
| `EMACMISMATCH` | «il file riletto da MEGA non supera il controllo di integrità» (0x48d006) |
| `EBADRESP` | «MEGA ha dato una risposta che non si capisce» (0x486ce5) |
| tutto il resto | «MEGA ha risposto: » (0x474528) + errore |

### 8.6 `megaPezzo`: errori del server dei file (`megacarica.go:113-135`)

1. Chiama `UploadChunk` (114).
2. Riga 118: se l'errore è `EOVERQUOTA`, `EGOINGOVERQUOTA`, `ESID` o `EBLOCKED` (variabili 0xc23bb0, 0xc23c30,
   0xc23b90, 0xc23ba0), lo restituisce così com'è: quelle classi fermano tutto.
3. Riga 123: confronta l'errore con un elenco di 21 errori (`cmp 0x15`). Sono tutti gli altri che `parseError` può
   dare per un codice negativo: −1…−14, −18…−23 e −26 (variabili da 0xc23aa0 a 0xc23c40, decodificate con
   `strumenti/errvar.py`).
4. Se l'errore è nell'elenco, o se il messaggio inizia con «Unknown mega error» (131), il log scrive «mega: pezzo %d
   rifiutato dal server dei file: %v» (0x488b29) e la funzione restituisce un `*megaDaCapo`. Il file fallisce in
   questo giro e al giro dopo riparte **da capo**.
5. Gli altri errori, di solito di rete, tornano a `insisti`, che ritenta lo stesso pezzo.

---

## 9. Un file (`carica`, `megacarica.go:1090-1194`) e il rifiuto dei file non più uguali alla verifica

1. **Conferma persa** (1097-1099). `arrivato` cerca tra gli «altri» un nodo con lo stesso nome e la stessa
   dimensione. Se lo trova, lo adotta e chiama `rinominaVecchi`. Così una conferma persa non crea un doppione.
2. Apre il file (1101). Un errore diventa `megaLocaleErr`.
3. **Controllo prima** (1106-1111). `Stat`: se dimensione o data sono cambiate, **`errCambiato`** (VA 0xc22b30): «il
   file sulla penna è cambiato mentre lo caricavo».
4. `insisti(NewUpload)` (1114). Se manca la cartella remota: «su MEGA manca la cartella che deve contenerlo».
5. **I pezzi** (1131-1152, `carica.func2` sotto `insisti`):
   - legge il pezzo con `ReadAt`; una lettura corta dà `errCambiato`;
   - calcola `sha256.Sum256` del pezzo;
   - al primo invio aggiunge il pezzo all'impronta del file; nei nuovi tentativi confronta l'impronta del pezzo con
     quella salvata e, se è diversa, dà `errCambiato`;
   - poi chiama `megaPezzo`.
6. **Controllo dopo** (1163-1166): di nuovo `Stat`, come al punto 3.
7. **Confronto con la verifica della copia** (1168-1172). `sum := digest.Sum(nil)`. Il manifesto è indicizzato per
   percorso relativo. Se ha un'impronta per questo file e l'impronta è diversa da quella calcolata, Vega azzera
   il campo che dice se c'è l'impronta (+0x70) e restituisce **`errNonCorrisponde`** (VA 0xc22b40): «il contenuto sulla penna non corrisponde più
   a quello registrato dalla verifica della copia: non l'ho caricato». **Succede prima di `Upload.Finish`**: su MEGA
   nessun nodo nasce. I pezzi già spediti restano un caricamento mai chiuso. I file che il manifesto non elenca, come
   rapporti ed elenchi, partono senza questo controllo.
8. `Finish` (1176):
   - se il lavoro è stato annullato: `errFermato` (VA 0xc22b20): «caricamento fermato»;
   - per le classi che fermano tutto passa da `insisti` (1181-1183);
   - poi `aspetta` (1186) chiama `arrivato` (`carica.func4`) ogni 200 ms, fino a 8 s, finché nella cartella compare
     un nodo con lo stesso nome e la stessa dimensione. Se non lo è: «MEGA non ha
     restituito il file appena caricato» (1191).
9. Prende l'handle (`GetHash`, 1193) e chiama `rinominaVecchi` (1194).

**Nota nel rapporto per i file rifiutati** (`chiudi`, `megaesito.go:179-181`, offset 0x497e8c, 294 byte) [letto]:

> «%s sulla penna non corrispond%s più alle impronte registrate dalla verifica della copia: vuol dire che si %s dopo
> la copia (o che %s a mano). «Riprova» non basta. Per rimediare: cancella %s dalla cartella della copia, rifai la
> copia con «Aggiorna la copia esistente» e poi carica di nuovo.»

Le parti variabili sono «e»/«ono», «è rovinato»/«sono rovinati», «è stato modificato»/«sono stati modificati» e
«quel file»/«quei file».

---

## 10. La prova di andata e ritorno (`prova`, `megacarica.go:897-955`)

1. **Pulizia** (899-902). `insisti(Delete)` dei figli della cartella madre che sono file, misurano 204 800 byte e
   hanno un nome di prova (`megaNomeProva`, 960-969). Un nome di prova inizia con `Vega_prova_` (0x46f1ee) **o**
   `SalvaDati_prova_` (0x472b85), finisce con `.tmp` e ha 8 cifre esadecimali in mezzo.
2. 200 KiB casuali da `crypto/rand` (905-906).
3. Nome: `Vega_prova_` + 8 cifre esadecimali casuali + `.tmp` (910-911).
4. `insisti(NewUpload)`, poi i pezzi (913-922). Errori: «MEGA non ha accettato il caricamento: » (0x483558) e «il
   file di prova non è partito: » (0x47ff73).
5. `Finish` e `aspetta` (925-934). Errore: «MEGA non ha confermato il file di prova: » (0x485218).
6. `scarica` (937, 973-986): `NewDownload`, i pezzi, `Download.Finish` con il controllo del MAC.
7. Confronto byte per byte, poi `insisti(Delete)` (940-941). Se la cancellazione fallisce, nota «Su MEGA, nella
   cartella <nome>, è rimasto il file di prova <nome>: si può cancellare.» (0x47954c, 0x47dcb3, 0x476d0f; riga 943).
8. **Esiti negativi:**
   - `EMACMISMATCH` → «il file di prova è tornato indietro rovinato» (0x4874d0, 947);
   - byte diversi → «il file di prova è tornato indietro diverso da com'era partito» (0x48d6c8, 953);
   - errore di scaricamento → «il file di prova non è tornato indietro: » (0x485aef, 950).
9. **Esiti positivi** in `lavora`:
   - «riuscita: un file di prova è andato su MEGA, è tornato indietro identico ed è stato tolto» (0x4930c8, :571);
   - «riuscita: un file di prova è andato su MEGA ed è tornato indietro identico (ma non si è lasciato togliere)»
     (0x4948f7, :573);
   - prova non riuscita: «non riuscita» (0x46fc88, :568).

`aspetta` (804-811) ripete una funzione ogni 200 ms finché restituisce un nodo, per al massimo 8 s (VA 0xbba748) o
finché la sessione finisce. Nella prova la funzione è `prova.func4` (927-931), che cerca il file per nome con
`megaSess.trova`; nel caricamento è `arrivato` (capitolo 9).

---

## 11. Controllo finale e verifica a campione

**`controlla`** (`megacarica.go:1242-1307`):

- fase `controllo`, `cartelleRemote`, `leggiRemoto`; per ogni file controlla esistenza e dimensione;
- testi: «%s non risulta%s su MEGA» (0x47957c) e «%s presenti su MEGA con la dimensione giusta» (0x486c61);
- per i doppioni: «Su MEGA %s con lo stesso nome nella stessa cartella: succede quando una conferma si perde. Dal sito
  di MEGA si può cancellare il doppione.» (0x495a7d), con «c'è un file doppio» o «ci sono N file doppi»;
- poi `campione` (1303) e `spazio` (1304), che rilegge la quota per il rapporto.

**`campione`** (`megacarica.go:1311-1370`):

- candidati: i file caricati **in questo giro** di al massimo 8 MiB (VA 0xbba778);
- se sono 3 o meno (VA 0xbba770) li prende tutti, altrimenti quelli con indice (n−1)·i/2 per i = 0, 1, 2: primo,
  centrale, ultimo;
- per ciascuno: `HashLookup`, `scarica` e confronto dell'impronta SHA-256.

| Esito | Testo (offset) |
|---|---|
| nessun file abbastanza piccolo | «non fatta: tra i file caricati non ce n'erano di abbastanza piccoli da riscaricare» (0x491a37) |
| niente caricato | «non serviva: in questo giro non è stato caricato nessun file» (0x48cf8c) |
| nodo sparito | «non completata: un file appena caricato non si trova più su MEGA» (0x48e241) |
| lavoro fermato | «interrotta» |
| file diverso | «NON riuscita: <file> riletto da MEGA è diverso dall'originale» (0x471360, 0x485b19) |
| errore | «non completata: …» con la nota «La verifica a campione non è stata completata (…): i file sono su MEGA, ma non ho potuto rileggerne alcuni per confrontarli.» (0x488bb9, 0x490552) |
| tutto bene | «riuscita: N file riscaricat(o/i) da MEGA e identic(o/i) all'originale» (0x487afc) |

---

## 12. Dove vanno i file su MEGA: STARNET Vega e la continuità con SalvaDati

**`cartelleRemote`** (`megacarica.go:671-683`):

- `trova(root, "STARNET Vega")` (0x46fc58) e `trova(root, "SalvaDati")` (0x46db5e) danno tutte le cartelle con quel
  nome sotto Cloud Drive;
- vince la prima che contiene una sottocartella con il nome della copia, cercando prima tra le «STARNET Vega» e poi
  tra le «SalvaDati». Questa è la **continuità** con le copie caricate quando il programma si chiamava SalvaDati;
- se nessuna contiene la copia, Vega usa la prima «STARNET Vega»;
- se non ce n'è nessuna, `lavora` la crea (riga 550, solo in quel caso).

`fissaRemoto` (688-695): remoto = nome della cartella madre + `/` + nome della copia.

**Interfaccia** (`app.js:1246-1254`):

- `MEGA_ROOT = 'STARNET Vega'` e `MEGA_ROOT_OLD = 'SalvaDati'`, con il commento «gli stessi nomi di megaRadice e
  megaRadiceVecchia nel programma»;
- `megaWhere` mostra «Su MEGA l'ultima volta è andata in Cloud Drive › SalvaDati › <copia>: se quella cartella c'è
  ancora, continuo lì.» (`app.js:1395`) solo se l'account è lo stesso (senza distinguere maiuscole e minuscole) e
  `megaDove` vale `SalvaDati/<copia>`.

---

## 13. Formati dei file

### 13.1 `Caricamento_MEGA.stato`, il diario

Scrittura in `apriDiario` (`megacarica.go:391-417`) e `scrivi` (420-431); lettura in `leggiDiario` (360-388).

- Si apre con `O_WRONLY|O_CREATE|O_APPEND` (0x441) e permessi 0666, con un buffer da 4096 byte.
- Se il file esiste ma non inizia con `SalvaDati-MEGA 1`, viene cancellato e rifatto (riga 399).
- Se esiste e non finisce con `\n`, si aggiunge una riga vuota (410-411).
- Se è nuovo si scrive l'intestazione (413-414).
- **A ogni apertura** si aggiunge una riga `A\t<account>` (416: il salto `je 0x6f946e` a 0x6f9458 scavalca solo
  l'intestazione).
- Ogni riga finisce con `\n` (LF), sotto un mutex.

```
SalvaDati-MEGA 1
A\t<account in minuscolo>
F\t<dimensione>\t<data di modifica in ns Unix>\t<handle del nodo>\t<sha256 esadecimale oppure ->\t<percorso relativo con />
F\t…
A\t<account>          ← sessione successiva, anche con un altro account
F\t…
```

Formato della riga `F`: `F\t%d\t%d\t%s\t%s\t%s` (0x472b75, riga 438). Intestazione a 0x472b55 e `A\t` a 0x469781.

**Lettura:**

- divide per `\n` e toglie `\r` in fondo;
- la prima riga deve essere `SalvaDati-MEGA 1`, altrimenti il diario vale vuoto;
- `SplitN(riga, "\t", 6)`;
- una riga `A` accende o spegne la sezione, secondo che l'account coincida esattamente con quello di adesso (riga 378,
  flag a `rsp+0x37`);
- le righe `F` contano solo in una sezione accesa (379, test a 0x6f9012), con dimensione e data numeriche e handle e
  percorso non vuoti (380-382).

Quindi due account diversi possono usare la stessa penna senza mescolare i diari.

### 13.2 `Caricamento_MEGA.txt`, il rapporto

Scritto da `scriviRapporto` (`megaesito.go:294-362`) nella cartella della copia, in UTF-8 con BOM e righe CRLF. Ecco
lo schema, ricostruito dalle stringhe in ordine di codice (righe 296-331).

```
STARNET Vega per Windows <versione> - Caricamento su MEGA      ← 0x479fd3 + versione + 0x477913
=========================================================      ← "=" ripetuto quanti sono i caratteri della riga 1 (riga 299)

Esito: <NOME DELL'ESITO>                                       ← 0x46db94
<titolo>. <sottotitolo>                                        ← titolo + ". " + sottotitolo (riga 302)

Copia: <cartella della copia>                                  ← 0x46db9d
Account MEGA: <account>                                        ← 0x472be5
Cartella su MEGA: Cloud Drive/<remoto>                         ← "%s%s", con prefisso fisso a VA 0x87e6d1 (offset 0x47dcd1)
Inizio: <gg/mm/aaaa hh:mm>   Fine: <gg/mm/aaaa hh:mm>   Durata: <durata>   ← 0x480c3f; date "02/01/2006 15:04"
Velocità media: <velocità>                                     ← 0x4752aa
Spazio su MEGA: <usato> occupati su <totale>                   ← 0x47ff94

CONTI
  File nella copia ........................ <n>  (<dim>)
    caricati adesso ....................... <n>  (<dim>)
    già presenti su MEGA .................. <n>  (<dim>)
    non caricati .......................... <n>  (<dim>)
  Cartelle create su MEGA ................. <n>
  Versioni precedenti rinominate .......... <n>

CONTROLLI
  Prova di andata e ritorno: <esito>
  Controllo finale: <esito>
  Verifica a campione: <esito>

NOTE
  - <nota>

FILE E CARTELLE CON PROBLEMI (<numero>)
  <percorso>
      <motivo>
Il caricamento si è fermato prima di arrivare a %s: «Riprendi» riparte da lì.   ← solo se interrotto (0x4917ab)

DA SAPERE
  - I file viaggiano e restano su MEGA cifrati con la chiave dell'account, come quelli caricati dai programmi di MEGA.
  - Su MEGA i file portano la data del caricamento, non quella originale: la data originale resta nella copia sulla penna.
  - Insieme alla copia vengono caricati il suo rapporto e, se la copia è stata fatta con la verifica completa, il file
    Verifica_SalvaDati.sha256 con le impronte SHA-256: serve a controllare i file dopo averli riscaricati.
  - Vega non cancella nulla su MEGA: se un file c'era già con un altro contenuto, la versione di prima resta, rinominata.
```

Righe CONTI: «  %s%s  (%s)» (0x46fcb8) e «  %s%s» (0x46ae34), con le etichette a `megaesito.go:317-323`. Il primo
`%s` è `dots(etichetta, 40)` (`report.go:51-56`, la stessa funzione del rapporto della copia): etichetta, uno spazio,
`max(3, 40 − caratteri dell'etichetta)` punti, uno spazio. Così i numeri partono tutti dalla stessa colonna. Il secondo
`%s` è il numero (`fmtInt`), il terzo la dimensione (`fmtSize`); i loro formati non li ho ricostruiti. Righe
CONTROLLI: «  %s: %s» (0x46cf45); se un controllo manca, il valore è una stringa di 9 byte, quasi certamente «non
fatto», che nel file sta accanto a «CONTROLLI» (riga 331, [dedotto]). Righe NOTE: «  - %s» (0x46ae3a). Problemi: «  %s» e «      %s». Righe DA SAPERE:
offset 0x494cfa, 0x494de7, 0x494d70 + 0x491dc5, 0x494e61.

**Nomi degli esiti** (tabella in `main.init`, `megaesito.go:286-287`, VA 0xc44b00) [letto]:

| Chiave | Nella riga «Esito:» |
|---|---|
| `ok` | `COMPLETATO` |
| `note` | `COMPLETATO (con note)` |
| `errori` | `COMPLETATO CON ERRORI` |
| `interrotta` | `INTERROTTO` |
| `bloccato` | `NON AVVIATO` |

Offset delle stringhe: 0x46e5be, 0x476cbb, 0x476cd0, 0x46e5d2, 0x46f18b.

### 13.3 `Verifica_SalvaDati.sha256`, come lo legge il caricamento (`leggiManifesto`, `megacarica.go:457-469`)

- Divide per `\n` e toglie `\r` in fondo.
- Una riga vale se è lunga almeno 66 caratteri, ha uno spazio in posizione 64 e uno spazio o `*` in posizione 65
  (formato di `sha256sum`, testo o binario).
- `mappa[riga[66:]] = ToLower(riga[:64])`.

Le chiavi vengono confrontate con il percorso relativo con `/` del file. Non ho verificato se la copia scriva i
percorsi esattamente così (cap. 22).

### 13.4 Che cosa legge l'elenco delle copie dal rapporto (`megaDiCopia`, `megaesito.go:367-400`)

Legge i primi 8 KiB (`0x2000`), toglie il BOM e divide per `\n`. Poi, riga per riga, dopo `TrimSpace`:

- `Esito:` → il valore deve coincidere **esattamente** con un nome della tabella sopra. Dà la chiave, che finisce nel
  campo `mega`;
- `Account MEGA:` → `megaAccount`;
- `Cartella su MEGA: Cloud Drive/` → `megaDove` (per esempio `STARNET Vega/<copia>` o `SalvaDati/<copia>`);
- `Inizio:` → prende il testo dopo `Fine:` e lo taglia ai primi tre spazi: è la data di fine (`megaQuando`).

Stati mostrati (`app.js:1197`):

| Chiave | Etichetta |
|---|---|
| `ok` | «su MEGA» |
| `note` | «su MEGA, con note» |
| `errori` | «su MEGA in parte» |
| `interrotta` | «caricamento interrotto» |
| `bloccato` | «caricamento non avviato» |
| sconosciuto | «caricamento: esito non noto» |

---

## 14. Esiti, titoli e sottotitoli (`chiudi`, `megaesito.go:157-283`)

La frase di destinazione è `dove` = «nella cartella » + remoto con `/` sostituito da « › » (`strings.Replace` a
0x7044f5; stringhe 0x471f33 e 0x46a2bb).

| Esito | Titolo [letto] | Sottotitolo [ricostruito dall'ordine dei pezzi] |
|---|---|---|
| `bloccato` | «Caricamento non avviato» (0x4785ea) | il messaggio d'errore che ha fermato tutto; `puoRiprovare` = vero |
| `interrotta` | «Caricamento interrotto» (0x4778e7) | motivo + « Su MEGA » + «resta 1 file»/«restano N file» + « di » + totale + «, » + `dove` + «. «Riprendi» carica solo quello che manca.» |
| `errori`, campione fallito | «Caricamento finito, ma la verifica non torna» (0x486cb9) | «Un file riletto da MEGA è risultato diverso dall'originale: non fidarti di questo caricamento finché «Riprova» non va a buon fine.» (0x495747) |
| `errori`, file mancanti | «Caricamento finito, ma » + «1 file non è»/«N file non sono» + « su MEGA» | «A file su B sono » + `dove` + «. Qui sotto c'è l'elenco di quelli rimasti fuori, con il motivo.» |
| `errori`, altri problemi | «Caricamento finito, con problemi» (0x47f289) | «I file sono » + `dove` + «, ma qualcosa non è andato come doveva: l'elenco è qui sotto.» |
| `ok` / `note` | «Caricamento completato» (0x4778fd) | «Tutti i N file della copia (<dimensione>) sono» oppure «L'unico file della copia è», poi « su MEGA, » + `dove` + «.» Se ce ne sono di nuovi e di vecchi si aggiunge « N caricati adesso, M c'erano già.»; se non è stato caricato nulla, « C'erano già tutti: non ho dovuto caricare nulla.» |

Motivi dell'interruzione (righe 231-236):

| Causa | Testo (offset) |
|---|---|
| `utente` | «L'hai fermato tu.» (0x473958) |
| `rete` | «La rete è mancata troppo a lungo.» (0x480c1d) |
| `sessione` | «La sessione con MEGA si è chiusa: accedi di nuovo e riprendi.» (0x48d2a8) |
| `spazio` | «Lo spazio su MEGA è finito: libera spazio o passa a un piano più grande, poi riprendi.» (0x492a6a) |
| `bloccato` | «MEGA ha bloccato l'account: entra da mega.nz con un browser per vedere il motivo.» (0x49175a) |
| `penna` | «L'unità con la copia non è più raggiungibile: ricollegala e riprendi.» (0x48fb86) |

Altre note:

- «%s su MEGA c'%s già con un contenuto diverso: la versione di prima è rimasta, rinominata con «(precedente …)».»
  (0x494b29);
- se il diario non si chiude bene: «Non sono riuscito ad aggiornare sulla penna l'elenco dei file già caricati (…):
  la prossima volta Vega li riconoscerà da nome e dimensione.» (0x490982 + 0x48d707);
- se il rapporto non si scrive: «Non sono riuscito a scrivere il rapporto del caricamento sulla penna: » (0x48f4de).

Il log scrive «mega: finito, esito %s (%d caricati, %d presenti, %d non caricati)» (0x48e757).

---

## 15. «(precedente <data>)» (`rinominaVecchi` 1200-1215, `nomePrecedente` 1219-1235)

- Per ogni handle in «altri»: `HashLookup`. Se il nodo ha ancora lo stesso nome, il nome nuovo è
  `nomePrecedente(madre, nome, data del nodo VECCHIO su MEGA)`, cioè la data del suo caricamento, poi
  `insisti(Rename)`.
- Se la rinomina fallisce: «Su MEGA alcuni file compaiono due volte con lo stesso nome: la versione nuova è arrivata, ma
  non sono riuscito a rinominare quella di prima» (0x495b95, riga 1209).
- `nomePrecedente`: estensione con `path.Ext`, nomi già presenti da `Children`. Formati:
  - `"%s (precedente %s)%s"` (0x476178) con la data `"2006-01-02 15.04"` (0x472b95);
  - se quel nome esiste già, `"%s (precedente %s, %d)%s"` (0x479564).
- Esempio: `fattura.pdf` → `fattura (precedente 2026-11-03 14.27).pdf`. Il fuso orario è quello locale [dedotto].

---

## 16. La rete (`megarete.go`)

**Tipi di richiesta** (`tipoRichiesta`, 43-55):

| Richiesta | Tipo |
|---|---|
| percorso `/cs` (API) | 0 |
| percorso `/sc` (eventi) | 1 |
| altro GET: indirizzo di attesa `w` | 2 |
| POST (invio di pezzi) | 3 |
| percorso che finisce con `/\d+-\d+$` (0x46dad7), cioè scarico di pezzi | 4 |

**Trasporto** (`nuovaRete`, 150-163):

- connessione: timeout 20 s, keep-alive 30 s; TLSHandshakeTimeout 20 s; MaxIdleConnsPerHost 8; IdleConnTimeout
  90 s; ExpectContinueTimeout 1 s;
- **`TLSNextProto` = mappa vuota**: in Go questo spegne HTTP/2 [dedotto];
- `Proxy = megaProxy`;
- valori interni: limite di stallo 3 min (+0x20), distanza minima tra due `/sc` 300 ms (+0x28), pausa dopo un
  errore su `/sc` 3 s (+0x30).

**`RoundTrip`** (275-404):

- Se la rete è chiusa: errore di tipo `finita`.
- Su `/sc` aspetta almeno 300 ms dalla richiesta precedente (298-305).
- Imposta lo user agent.
- **Controllo degli stalli** (338-357, `RoundTrip.func3`): se per 3 minuti non si muove nessun byte, nei due versi
  (i corpi `corpoSu`/`corpoGiu` e `polso.batti`, righe 313 e 378), annulla con il tipo `stallo` e il motivo «la rete
  non risponde più» (riga 369-370). Per l'attesa `w` (tipo 2) il ticker è di 10 minuti (`0x8bb2c97000` ns, riga 345)
  e il controllo dello stallo non si applica [dedotto: due confronti con 2 alla riga 340]. Non ho ricostruito
  l'intervallo del ticker negli altri casi.
- Su `/cs` (tipo 0) ricorda se l'ultima risposta era **HTTP 402**: `cmp 0x192`, flag a +0xd8, righe 379-380. È il
  flag che fa comparire il messaggio sulla prova di calcolo.
- Per `/cs` e `/sc` con stato 200 legge i primi 8 byte del corpo e `codiceErrore` (409-423) cerca un numero negativo,
  togliendo `[`:
  - −15 → `fine("la sessione con MEGA è scaduta")` (0x47e7d9);
  - −16 → `fine("MEGA ha bloccato l'account")`;
  - altro, solo su `/sc` → pausa di 3 s interrompibile (`dormi`, riga 399, `call` a 0x70cde0).
  Così go-mega non martella `/sc`, che di suo riprova subito.

**Messaggi di rete** (`reteMessaggio`, 78-113), dal testo dell'errore in minuscolo:

| Errore | Testo (offset) |
|---|---|
| DNS | «non trovo l'indirizzo di MEGA: questo PC è collegato a Internet?» (0x48e2c3) |
| `x509`/`certificate` | «il collegamento sicuro con MEGA non è valido (certificato non riconosciuto): di solito è un filtro o un antivirus che intercetta la connessione, oppure la data del PC è sbagliata» (0x496ee7) |
| `proxyconnect`/`proxy` | «il proxy di questa rete non lascia passare il collegamento con MEGA» (0x48eab5) |
| `refused` | «il collegamento con MEGA è stato rifiutato (un firewall lo blocca?)» (0x48ec8c) |
| `unreachable`/`no route`/`network is down` | «questo PC non è collegato a Internet» (0x482b13) |
| `timeout`/`timed out`/`deadline`/`did not properly respond` | «MEGA non risponde: la rete è assente o molto lenta» (0x489fae) |
| `reset`/`broken pipe`/`eof`/`forcibly closed`/`aborted`/`closed network connection`/`connection closed`/`server closed`/`wsasend`/`wsarecv` | «il collegamento con MEGA è caduto» (0x480c61) |
| altrimenti | «il collegamento con MEGA non funziona (» + errore + «)» (0x483ede) |

**Proxy di Windows, senza PAC:**

- `proxyDiSistema` (`plat_windows.go:641-652`) legge `HKCU\Software\Microsoft\Windows\CurrentVersion\Internet
  Settings` (0x48c634): `ProxyEnable`, `ProxyServer`, `ProxyOverride`, `AutoConfigURL`.
- `proxyDaTesto` (445-479) accetta anche gli elenchi per protocollo `k=v;…`, preferendo `https=` e poi `http=`.
  Aggiunge `http://` se manca lo schema e accetta solo `http` e `https`.
- `proxyEscluso` (484-501) applica `ProxyOverride`: voci separate da `;`, senza distinguere maiuscole e minuscole.
  `<local>` vale per gli host senza punto. I caratteri jolly diventano regex `^…$` (con `QuoteMeta` e `\*` → `.*`).
- **`megaProxy` = `proxyScelta(http.ProxyFromEnvironment, proxyDiSistema())`** (506-508; il valore funzione a VA
  0x8f4d58 punta a 0x65d4e0 = `net/http.ProxyFromEnvironment`). Se il proxy di sistema non c'è, valgono
  `HTTPS_PROXY`, `HTTP_PROXY` e `NO_PROXY`.
- **Il PAC (`AutoConfigURL`) non viene interpretato.** Serve solo ad aggiungere la frase sul proxy automatico agli
  errori di rete dell'accesso.
- Nel binario non ci sono riferimenti a WinHTTP (`winhttp.dll`, `WinHttpGetIEProxyConfig…`) né al rilevamento
  automatico (`AutoDetect`).

---

## 17. Uscita da MEGA alla chiusura

- `main.go:126` e `:131` chiamano `megaSpegni(25 s)`.
- `megaSpegni` (`megaserver.go:77-100`):
  1. annulla un accesso in corso (84);
  2. se c'è un caricamento, `ferma("utente")` e aspetta al massimo 25 s;
  3. poi `congeda`, una goroutine che chiama `sess.Chiudi`;
  4. aspetta al massimo 6 s + 2 s.
- `megaSess.Chiudi` (`megasess.go:116-130`):
  1. una volta sola (`CompareAndSwap`);
  2. se c'è un id di sessione (`GetSessionID`) e la rete non è chiusa, `go Logout()` (go-mega `[{"a":"sml"}]`) con un
     `select` su `time.After(6 s)`;
  3. poi `m.Ferma()`, che ferma la goroutine degli eventi;
  4. infine `rete.Chiudi("sessione chiusa")` (0x471f60).
- `hMegaLogout` (`megaserver.go:244-266`) fa la stessa uscita su richiesta.
- L'interfaccia avvisa che se il programma viene chiuso di forza la sessione resta aperta e va chiusa dal sito di MEGA
  (`app.js:1638`).

---

## 18. I testi della scheda MEGA (interfaccia, `app.js`)

Pulsante della scheda: «MEGA», con un indicatore di avanzamento (`index.html:22`). Durante un lavoro, se si guarda
un'altra scheda, l'indicatore mostra «N%», «controllo», «prepara», «finito» o «da vedere» (`app.js:1215-1230`).
All'apertura: «Controllo il collegamento con MEGA…» (`app.js:573`).

**Accesso** (`megaBuildLogin`, `app.js:1258-1297`):

- titolo «Accedi a MEGA»;
- «L'account su cui mandare una copia già fatta sulla penna.»;
- campi «Email dell'account» (con un segnaposto di esempio), «Password» con il pulsante «Mostra»/«Nascondi», «Codice a
  6 cifre dell'app di autenticazione» (visibile solo quando serve);
- pulsanti «Accedi» e «Annulla»; durante l'accesso «Accesso in corso…», dopo un errore «Riprova tra N s» (`:1310`);
- «La password serve solo a entrare: Vega non la scrive né sulla penna né sul PC, e quando lo chiudi esce da MEGA.»
  (`:1287`);
- con una copia già scelta: «Dopo l'accesso ti chiedo conferma e carico la copia <copia>.» (`:1314`);
- riquadro «Prima di accedere» (`:1290-1295`):
  - «I file partono dal PC **già cifrati** con la chiave dell'account, come quelli caricati dai programmi di MEGA.»
  - «Finiscono in **Cloud Drive › STARNET Vega › nome della copia**. Il resto dell'account non viene toccato e Vega su
    MEGA non cancella nulla.»
  - «Conviene un **account MEGA dedicato alle copie**, con la verifica in due passaggi: la password viene scritta su PC
    che non sono tuoi.»
  - «Copie con dati di pazienti o di altre persone vanno solo su un account che l'organizzazione è autorizzata a usare
    per quei dati.»
  - pulsante «Come funziona il caricamento».
- Uscita impossibile: «Non posso uscire adesso» + messaggio (`:1333`).

**Collegato** (`megaBuildIn`/`megaUpIn`, `app.js:1337-1382`):

- «Collegato a MEGA come» + account; «<spazio> liberi su <totale>» con la barra («In azzurro lo spazio già occupato
  sull'account»);
- pulsante «Esci da MEGA»;
- «Scegli la copia da caricare» con «Le copie presenti sulle unità collegate. Su MEGA ognuna va in una cartella sua,
  dentro STARNET Vega.» e il pulsante «Come funziona»;
- senza copie: «Sulle unità collegate non ci sono copie. Fanne una dalla scheda «Copia dati», poi torna qui.»;
- con una copia in corso: «C'è una copia in corso: potrai caricare su MEGA quando sarà finita.»;
- per ogni copia: PC, cartella, data, stato, dimensione, stato MEGA («Non ancora caricata», oppure l'etichetta con «il
  <data>, su <account>»), pulsanti «Rapporto» e «Carica su MEGA» / «Aggiorna su MEGA» / «Riprendi».

**Conferma** (`megaConfirm`, `app.js:1383-1400`): «Caricare questa copia su MEGA?», poi PC, «copia del <data>»,
dimensione e queste righe:

- «Account: <account> (<spazio> liberi)»;
- «Su MEGA va in Cloud Drive › STARNET Vega › <copia>.», oppure la frase di continuità del capitolo 12;
- «Prima di caricare controllo lo spazio e faccio una prova di andata e ritorno con un file piccolo. I file già
  presenti su MEGA non vengono rispediti.»;
- «Tieni la penna collegata e il PC acceso: i file piccoli sono lenti da caricare, perché MEGA li conferma uno per
  uno.»;
- se la copia è incompleta, interrotta o con avvisi: «Questa copia non è completa» + «Il suo rapporto dice «<stato>»:
  su MEGA arriverà quello che c'è sulla penna, non di più.»;
- pulsanti «Annulla» e «Carica su MEGA».
- Se non parte: «Il caricamento non parte» + messaggio (`:1407`).

**In corso** (`megaBuildRun`/`megaUpRun`, `app.js:1412-1550`):

- passi «Analisi», «Prova», «Caricamento», «Controllo»; nodi «copia sulla penna» e «account MEGA»;
- titoli e sottotitoli per fase:

| Fase | Titolo | Sottotitolo | Riga in basso |
|---|---|---|---|
| analisi | «Analisi: confronto la copia con quello che c'è su MEGA…» (dal 2° giro: «Riprendo: guardo che cosa manca su MEGA…») | «In questa fase non viene modificato nulla.» | «Il caricamento parte dopo l'analisi e la prova.» |
| prova | «Prova di andata e ritorno…» | «Mando su MEGA un file piccolo, lo riprendo e lo confronto. Se non torna identico non carico nulla.» | «Il caricamento parte se la prova riesce.» |
| cartelle | «Creo le cartelle su MEGA…» | «N di M cartelle» | «I file partono appena pronte le cartelle.» |
| caricamento | «Caricamento in corso…» (dal 2° giro: «Carico quello che mancava…») | «N di M file, X di Y» | — |
| controllo | «Controllo finale…» | «Verifico che ogni file risulti su MEGA con la sua dimensione, poi ne riscarico alcuni e li confronto con l'originale.» | «Ancora un momento.» |

- riquadri: «file nella copia», «nella copia», «trascorso», «file da caricare», «da caricare», «già su MEGA»,
  «cartelle create», «file caricati», «velocità», «tempo rimasto», «problema finora»/«problemi finora»;
- colonne «In caricamento» e «Ultimi problemi»; «Nessun problema finora.»; «(N file non caricati: li riprovo alla
  fine)»; «Su MEGA: Cloud Drive › …»; «Copia di <PC>»; pulsante «Interrompi»;
- la nota di `insisti` («La rete non risponde: aspetto e riprovo. …», «MEGA è occupato: aspetto e riprovo.») compare
  in un riquadro di stato.
- **Interruzione** (`app.js:1552-1556`): «Interrompere il caricamento?» + «Quello che è già arrivato resta su MEGA.
  Potrai riprendere dopo: Vega caricherà solo quello che manca.»; pulsanti «Continua a caricare» e «Interrompi».

**Fine** (`megaBuildEnd`, `app.js:1559-1621`):

- titolo e sottotitolo del capitolo 14;
- pulsanti «Accedi di nuovo e riprendi» / «Riprendi il caricamento» / «Riprova», «Apri il rapporto del caricamento»,
  «Apri la cartella della copia», «Torna alle copie»;
- tabella «I conti del caricamento» con «File nella copia», «caricati adesso», «già presenti su MEGA», «non
  caricati», «Cartelle create su MEGA», «Versioni precedenti rinominate»;
- «Controlli fatti» con «Prova di andata e ritorno», «Controllo finale», «Verifica a campione» (se manca: «non fatto»);
- elenco «Che cosa è rimasto fuori» (o «Problemi incontrati prima dell'interruzione») con «N voci», ««Riprova»
  ritenta solo questi file: quelli già arrivati non vengono rispediti.» e «Gli altri N sono nel rapporto del
  caricamento.»;
- senza problemi: «Nessun problema» + «Tutti i file della copia risultano su MEGA.»;
- riquadro «Da sapere» (`:1598-1601`):
  - «Su MEGA i file portano la data del caricamento: la data originale resta nella copia sulla penna.»
  - «Nel conto ci sono anche i file che Vega tiene nella copia: il rapporto, l'elenco dei problemi e, se c'è, il file
    delle impronte SHA-256, che serve a controllare i file dopo averli riscaricati.»
  - «Per riavere i file basta entrare su mega.nz, o usare un programma di MEGA, con lo stesso account.»
- dettagli: «Account:», «Su MEGA: Cloud Drive › …», «Copia:», «Durata:», «, velocità media …», «Spazio su MEGA: X
  occupati su Y».

**Guida «Come funziona il caricamento su MEGA»** (`megaGuide`, `app.js:1623-1643`), riassunta: cinque passi (Accedi;
Scegli una copia; Analisi e prova; Caricamento: «Tre file alla volta…»; Controllo: «…Il risultato finisce in
Caricamento_MEGA.txt, nella cartella della copia.»), «Che cosa succede su MEGA» (tre punti) e «Sicurezza» (quattro
punti). Uno dei punti di Sicurezza: «Vega parla con MEGA attraverso go-mega, una libreria libera (la stessa di
rclone), non con un programma ufficiale di MEGA: se MEGA cambia il servizio, il caricamento può smettere di funzionare
finché Vega non viene aggiornato. Evita accessi ripetuti a raffica: MEGA può bloccare temporaneamente l'account.»
Pulsante «Ho capito».

**Da altre schede:**

- pulsante «MEGA» su ogni copia (`app.js:455`, titolo «Manda questa copia su un account MEGA» oppure «Ultimo
  caricamento: …»);
- a fine copia, «Carica su MEGA» (`:822-826`);
- nella guida generale: «La scheda MEGA manda una copia già fatta su un account MEGA: i file partono cifrati, quelli già
  presenti non vengono rispediti e a fine caricamento c'è un controllo. È l'unico caso in cui Vega si collega a
  Internet, e lo fa solo quando glielo chiedi.» (`:503`).

---

## 19. go-mega: confronto con l'originale e modifiche da rifare

**Originale scaricato** (proxy Go): `github.com/t3rm1n4l/go-mega@v0.0.0-20260717075258-c6acd6a5bd04`, commit
`c6acd6a5bd041dbec42aa4e0f650dc2ea82d2857`, `h1:s30A8dMuZ55lUOi5xUTh1hlfLqHpVBsRMfpk2iKCayk=`. Copia in
`gopath/pkg/mod/github.com/t3rm1n4l/go-mega@v0.0.0-20260717075258-c6acd6a5bd04/`.

**Come ho confrontato.** Ho messo a fianco, funzione per funzione, le righe dell'originale e quelle registrate nella
pclntab dell'exe (`confronto_gomega.tsv`, 107 righe, fatto con `strumenti/funcsrc/main.go`). Uno scostamento che cresce
tra due funzioni vuol dire righe aggiunte o tolte lì in mezzo. Poi ho letto il disassemblato dei punti cambiati.

- `errors.go`, `hashcash.go` e `utils.go` sono identici (scostamento +0).
- `mega.go` è cambiato in 6 punti.
- C'è un file nuovo, `starnet.go`.

| # | Dove | Che cosa fa la modifica | Prova | Come rifarla |
|---|---|---|---|---|
| 1 | `mega.go`, import | tolto `mrand "math/rand"` | righe −1 da `newConfig` in poi | togliere l'import |
| 2 | `mega.go`, `type Mega` | +2 righe: un campo atomico `fermato` a offset +0xf8 | scostamento da −1 a +1 tra `SetHTTPS` e `Node.removeChild` | aggiungere `fermato int32` (o `atomic.Bool`) con un commento |
| 3 | `NewUpload` (orig. 1426) e `CreateDir` (orig. 1845) | `casuale32()` (crypto/rand) al posto di `mrand.Int31()` per le chiavi | chiamate a `casuale32` nel disassemblato | sostituire `uint32(mrand.Int31())` con `casuale32()` |
| 4 | `DownloadChunk` | lettura di `d.src.meta.iv` sotto `m.FS.mutex` (Vega 1219-1221) | corpo di 82 righe contro 81 | mettere `m.FS.mutex.Lock()/Unlock()` attorno alla lettura dell'iv |
| 5 | `Download.Finish` | confronto con `d.src.meta.mac` sotto `m.FS.mutex` (Vega 1279-1283) | 31 righe contro 29 | prendere la `mac` sotto lock, poi confrontare e restituire `EMACMISMATCH` |
| 6 | `UploadChunk` (orig. 1565) | prima di trattare la risposta come completion handle: `if code, ok := codiceNelCorpo(chunk_resp); ok { return parseError(code) }` (Vega 1573-1574) | 92 righe contro 87 | aggiungere il controllo. Senza, una risposta `-N` del server dei file diventa un falso completion handle e `Finish` fallisce più avanti con un errore incomprensibile |
| 7 | `pollEvents` (orig. 2009) | in cima al `for {}`: `if atomic.LoadInt32(&m.fermato) != 0 { return }` (Vega 2022-2024) | +3 righe tra `pollEvents` e `addRequestHeaders`; unica lettura di `Mega+0xf8` | aggiungere il controllo. Senza, la goroutine degli eventi gira per sempre dopo l'uscita |

**`starnet.go`** (nuovo, aggiunto da Vega):

| Funzione | Righe | Che cosa fa |
|---|---|---|
| `codiceNelCorpo(b []byte) (int, bool)` | 17-26 | `TrimSpace`; se la lunghezza è ≥ 2 e il primo carattere è `-`, `Atoi` e `(n, true)` |
| `(*Mega) Ferma()` | 34 | `atomic.Store(&m.fermato, 1)` |
| `casuale32() uint32` | 38-43 | 4 byte da `crypto/rand`; in caso di errore `panic("generatore casuale del sistema non disponibile: …")` |
| `(*MegaFS) Children(n *Node) ([]*Node, error)` | 49-59 | sotto `FS.mutex`: `EARGS` se `n == nil`, `ENOENT` se il nodo non c'è più, altrimenti una **copia** dei figli |
| `(*Mega) Logout() error` | 64-65 | `api_request([{"a":"sml"}])` |

**Versione da usare nel nuovo Vega.** La più recente è `v0.0.0-20261202162641-a908fc347dec` (2 dicembre 2026, 18 giorni
fa: pubblicata da più di 14 giorni). Rispetto a `c6acd6a5` aggiunge solo `SECURITY.md` (+42 righe; `git diff --stat`
sul clone), quindi il codice è lo stesso. go-mega non ha tag: solo pseudo-versioni. Il suo `go.mod` chiede Go 1.24.0 e
`golang.org/x/crypto v0.45.0`. Le 7 modifiche vanno rifatte su `a908fc34` (o `c6acd6a5`), in una copia locale con
`replace` come faceva il vecchio Vega oppure proposte a monte. L'originale aggiornato usa ancora `mrand.Int31` per le
chiavi (`mega.go:15`, 1426, 1845) e non ha `Logout`.

---

## 20. Ricerca web (consultata il 20/12/2026)

**go-mega** (proxy Go e clone `git` del repository; l'API di GitHub non era accessibile in questa sessione):

| Data | Commit | Che cosa cambia |
|---|---|---|
| 02/12/2026 | `a908fc34` | «Create SECURITY.md», solo documentazione. È la versione più recente |
| 17/07/2026 | `c6acd6a5` | «Preserve node identity when a move is replayed from the event stream». È la versione del vecchio Vega |
| 30/06/2026 | `4de2f127` | «Fix Delete not unlinking a destroyed node from its parent» |
| 20/11/2025 | `6845944c` | x/crypto 0.42.0 → 0.45.0 |
| 14/11/2025 | | piccoli refactor e messaggi d'errore senza punto finale |
| 31/10/2025 | `a804aaa8` | `LoginWithKeys`: accesso con id di sessione e master key salvati, senza ripetere email e password |
| 25/09/2025 | `34ee130c` | «Add Hashcash support for 402 Payment Required errors». Il messaggio del commit dice che il codice viene dagli sviluppatori di MEGA. Aggiunge `hashcash.go` e `test_tools` |
| 20/02/2023 | `b87ebf58` | «Added 2FA support» (`MultiFactorLogin`) |

**Che cosa è cambiato nell'API di MEGA nel 2025-2026**, per quello che si vede dai client liberi e dall'SDK ufficiale:

1. **Prova di calcolo (hashcash).** Il server può rispondere a `/cs` con HTTP 402 e l'intestazione
   `X-Hashcash: 1:<facilità 0-255>:<…>:<token>`. Il client deve risolvere la sfida e rimandare la richiesta con
   `X-Hashcash: 1:<token>:<soluzione>`. go-mega usa metà dei core e un timeout di 5 minuti (`hashcash.go`, `mega.go`
   458-507). L'SDK ufficiale gestisce lo stesso caso (`src/megaclient.cpp` circa 2939-2958). rclone lo ha corretto
   nella v1.71.2 del 20/10/2025 («Fix 402 payment required errors»). Ci sono segnalazioni di utenti, per esempio sul
   forum di Duplicati: fonte secondaria.
2. **Verifica in due passaggi.** Il comando `us` porta `mfa` (SDK `src/commands.cpp` circa 1857). Se il codice manca la
   risposta è −26, se è sbagliato −5. rclone ha aggiunto `--mega-2fa` nella v1.72.0 del 21/11/2025 e nella v1.76.1 del
   09/12/2026 ha smesso di mostrare il codice in `rclone config redacted`.
3. **Limiti e blocchi.** La documentazione di rclone dice che con un uso intenso MEGA blocca il remote, a volte per
   circa una settimana, e che distanziare i comandi di circa 3 s lo evita. Dice anche che rclone «does not currently
   close mega sessions» e che sono possibili file doppi. L'errore «couldn't login: Object (typically, node or user)
   not found» indica credenziali sbagliate. Per ridurre gli accessi, rclone salva `session_id` e `master_key` nella
   configurazione e li riusa con `LoginWithKeys` (`backend/mega/mega.go` righe 50-51, 274-295).
4. **TLS.** rclone v1.71.0 (22/08/2025) «Fix tls handshake failure», poi v1.73.0 (30/01/2026) «Reverts TLS
   workaround»: un problema temporaneo, di cui non ho trovato i dettagli.
5. **Eventi.** rclone v1.74.4 (08/07/2026) «Wait for server events after upload, delete and move» e «Fix hard deleted
   files reappearing»; v1.75.0 corregge file che ricompaiono o spariscono dagli elenchi. go-mega ha le correzioni
   del 30/06 e del 17/07/2026.
6. **Uscita.** L'SDK ufficiale esce con il comando `sml` (`CommandLogout`, `src/commands.cpp` circa 1712-1716): è lo
   stesso comando che usava il vecchio Vega.

Non ho trovato una documentazione pubblica di MEGA con i limiti numerici dell'API. «Update Mega endpoints» nella v1.75.1
di rclone riguarda MEGA S4 (S3), non l'API usata da go-mega.

**Come fa rclone** (`backend/mega/mega.go`, master):

- pacer da 10 ms a 2 s (righe 45-47);
- `shouldRetry` non ritenta mai: i tentativi li fa go-mega con `SetRetries(LowLevelRetries)` (204-209, 261);
- `SetHTTPS(use_https)`: rclone di base usa HTTP in chiaro per i dati, mentre il vecchio Vega usava HTTPS;
- `MultiFactorLogin(user, pass, 2fa)`, poi `LoginWithKeys` alle volte successive;
- una sessione condivisa per utente (`megaCache`);
- `WaitEventsStart`/`WaitEvents(…, 500 ms)` dopo caricamento, rinomina e cancellazione.

**Fonti:**

- go-mega: <https://github.com/t3rm1n4l/go-mega>; commit
  <https://github.com/t3rm1n4l/go-mega/commit/34ee130c9620f2095482b55907677eeff462f12a>,
  <https://github.com/t3rm1n4l/go-mega/commit/a804aaa8749103f233666b40c0781b1530fc147c>,
  <https://github.com/t3rm1n4l/go-mega/commit/4de2f127f34a88bdb3679cf80a70581c4b8fe6e0>,
  <https://github.com/t3rm1n4l/go-mega/commit/c6acd6a5bd041dbec42aa4e0f650dc2ea82d2857>,
  <https://github.com/t3rm1n4l/go-mega/commit/a908fc347dec020b4033ce30fbd6502dd8c3c0c7>
- versione più recente: <https://proxy.golang.org/github.com/t3rm1n4l/go-mega/@latest> (copia in
  `web/gomega_latest.json`)
- rclone: <https://rclone.org/mega/> (copia in `web/rclone_mega_doc.html`), <https://rclone.org/changelog/> (copia in
  `web/rclone_changelog.md`),
  <https://github.com/rclone/rclone/blob/master/backend/mega/mega.go> (copia in `web/rclone_mega.go.txt`)
- SDK ufficiale di MEGA: <https://github.com/meganz/sdk/blob/master/src/commands.cpp>,
  <https://github.com/meganz/sdk/blob/master/src/megaclient.cpp> (copie in `web/sdk_*.cpp.txt`)
- fonti secondarie: <https://forum.rclone.org/t/got-banned-from-mega-due-to-massive-overhead/49308>,
  <https://forum.duplicati.com/t/402-payment-required-mega-nz/19808/7>, <https://github.com/rclone/rclone/issues/3165>
  (richiesta storica del 2FA, vista nei risultati di ricerca e non letta per intero)

---

## 21. Come provare il caricamento senza un account vero

Propongo due livelli.

### 21.1 Prove di logica con un MEGA finto in memoria

Nel nuovo Vega la logica (confronto, diario, manifesto, giri, tre lavoratori, rinomine, campione, controllo) deve
parlare con un'interfaccia piccola, per esempio radice, figli, crea cartella, carica, scarica, rinomina, cancella e
quota. Due implementazioni: go-mega e un finto in memoria. Il finto può iniettare errori e ha un orologio finto, così i
10 minuti, le attese da 2-30 s, gli 8 s e i 5 s si provano in millisecondi. Il vecchio Vega teneva queste durate in
variabili di pacchetto, segno che i test le accorciavano.

### 21.2 Prove di protocollo con un server MEGA finto (Go `net/http/httptest` su `http://127.0.0.1:<porta>`)

L'indirizzo va iniettato nel server di Vega, come il vecchio `Server.megaURL`, che `megaLocale` riconosceva e marcava
con il banner «Modalità di prova». Con un indirizzo `http://` go-mega non chiede HTTPS. Comandi da imitare:

| Comando / indirizzo | Risposta del finto | Note |
|---|---|---|
| `us0` | `{"v":2,"s":"<salt base64url>"}` | accesso v2 |
| `us` (`user`, `uh`, `sek`, `mfa`) | `{"k","privk","csid","u"}` oppure un codice negativo | il finto calcola `PBKDF2-HMAC-SHA512(password, salt, 100000, 32)`: i primi 16 byte cifrano la master key (`k`, AES-ECB), gli altri 16 sono `uh`. Genera una chiave RSA, cifra la privata con la master key nel formato MPI di go-mega (`getRSAKey`: p, q, d, u) e mette in `csid` il sid cifrato RSA (`decryptSessionId` ne tiene 43 byte). Tutto con la libreria standard |
| `ug`, `uq` | utente; `{"mstrg":totale,"cstrg":usato}` | quota configurabile |
| `f` | radici di tipo 2, 3 e 4 e i nodi salvati, `sn` | i nodi conservano `a` e `k` così come arrivano da `p`: il finto non deve decifrare nulla |
| `u` (`s`, `ssl`) | `{"p":"http://127.0.0.1:<porta>/ul/<id>"}` | |
| `POST /ul/<id>/<inizio>` | `""` per i pezzi intermedi, il completion handle per l'ultimo, oppure `-N` per iniettare un errore | prova la modifica 6 |
| `p` (`t`, `n:[{h,t:0,a,k}]`) | `{"f":[nodo]}` | go-mega aggiunge il nodo dalla risposta |
| `g` (`n`, `g:1`, `ssl`) | `{"g":"http://…/dl/<id>","s":<dim>,"at":"<a>"}` | |
| `GET /dl/<id>/<inizio>-<fine>` | i byte salvati, ancora cifrati | il MAC lo controlla go-mega: per provare `EMACMISMATCH` basta alterare un byte |
| `a`, `m`, `d` | `0` | rinomina, sposta, cancella |
| `sml` | `0` | il finto conta le uscite |
| `/sc?sn=…` | `{"w":"http://…/wait"}` oppure `{"a":[eventi],"sn":"…"}` | `GET /wait` resta in attesa fino al prossimo evento o a un timeout breve |
| qualunque `/cs` | HTTP 402 con `X-Hashcash: 1:<facilità facile>:<…>:<token>` | il finto accetta la risposta oppure la verifica con l'algoritmo di `hashcash.go` |

**Casi di prova**, ognuno legato a un comportamento del vecchio Vega:

1. Accesso riuscito; −26 (chiede il codice); −5 (codice sbagliato, attesa di 5 s); −9 ripetuto (5, 15, 60, 300 s);
   −6 o −4 (15 minuti); −16; −13; rete assente; PAC presente (avviso nel messaggio).
2. HTTP 402 durante l'accesso: compare il messaggio sulla prova di calcolo e poi l'accesso finisce.
3. Spazio insufficiente: messaggio di spazio e nessun comando `u` ricevuto dal finto.
4. Prova di andata e ritorno: byte alterati allo scarico (rovinato); prima prova fallita e seconda riuscita;
   cancellazione rifiutata (nota «è rimasto il file di prova»); file di prova rimasti da sessioni precedenti, con
   prefisso `Vega_prova_` o `SalvaDati_prova_` e 204 800 byte, cancellati; uno con prefisso giusto ma dimensione
   diversa resta.
5. Tre alla volta: il finto misura al massimo 3 caricamenti aperti insieme.
6. Nuovi tentativi: HTTP 500 su un pezzo (ritenta); errori di rete per più di 10 minuti di orologio finto (si ferma
   con «rete»); −3 per 7 volte (file non caricato); un file fallito al 1° giro arriva al 2°; dopo 3 giri resta
   nell'elenco dei problemi.
7. Pezzo con risposta `-5`: il file riparte da capo al giro dopo. Questo caso custodisce la modifica 6.
8. Manifesto diverso dal file: nessun `p` per quel file, nota con il rimedio, nessuna riga `F`.
9. File modificato tra due pezzi, o un pezzo diverso al nuovo tentativo: «cambiato mentre lo caricavo».
10. File già presenti, riconosciuti dal diario o da nome, dimensione e data: nessun `u` per loro.
11. Versione diversa già su MEGA: comando `a` con «(precedente …)»; con il nome occupato, «…, 2)».
12. Conferma persa: `p` eseguito ma connessione chiusa prima della risposta. Al giro dopo `arrivato` adotta il nodo e
    non nasce un doppione.
13. Campione: 3 file di 8 MiB al massimo riscaricati; uno alterato dà «NON riuscita»; file grandi danno «non fatta».
14. Sessione scaduta: corpo `-15` con stato 200, oppure `ESID`. Lo stesso con −16.
15. Errori su `/sc`: pausa di 3 s; mai più di una richiesta ogni 300 ms.
16. Stallo: il finto smette di leggere un pezzo e scatta «la rete non risponde più» (limite ridotto nei test).
17. Chiusura: il finto riceve un solo `sml`; con il finto bloccato la chiusura finisce comunque entro 6-8 s.
18. Continuità: con `SalvaDati/<copia>` già presente si va lì; con solo `STARNET Vega` si va lì; senza nessuna
    delle due, `STARNET Vega` viene creata.
19. Proxy: `HTTPS_PROXY` verso un proxy locale di prova e regole di `ProxyOverride`. La lettura del registro va
    provata su Windows.
20. File di esito: confronto di `Caricamento_MEGA.txt` e `.stato` con file attesi; riletti come fa `megaDiCopia`;
    diario con due account.

Gli unit test di go-mega stesso chiedono un account vero (`X_MEGA_USER`/`X_MEGA_PASSWORD`, `mega_test.go:16-17`), quindi
non vanno in CI senza segreti.

### 21.3 Che cosa può provare solo Giovanni, con un account vero

- accesso v2 reale e verifica in due passaggi con un codice vero dell'app;
- la prova di calcolo vera: non si può forzare. `test_tools/README` di go-mega suggerisce lo user agent
  `HashcashDemo`, ma lo user agent di Vega è fisso; serve decidere se dare un modo di prova;
- quota, velocità e comportamento con migliaia di file piccoli, che MEGA conferma uno per uno, e con file di molti GB;
- eventi `/sc` reali e i tempi di `aspetta` (8 s);
- blocchi dopo molti accessi (da non provocare apposta) e il messaggio «Riprova tra un'ora»;
- un proxy aziendale vero, un PAC, un antivirus che intercetta TLS, la data del PC sbagliata;
- Windows 10 e 11 veri, con chiusura normale e chiusura forzata;
- nel sito di MEGA: i file in Cloud Drive › STARNET Vega con i nomi giusti, scaricabili con le app ufficiali; i nomi
  «(precedente …)»; la sessione che sparisce dall'elenco delle sessioni dopo l'uscita;
- continuità con un account che ha già Cloud Drive › SalvaDati con copie vecchie.

---

## 22. Cosa non si è riusciti a ricavare, e incertezze

1. **Nulla è stato eseguito.** Tutto il comportamento viene da lettura statica. Il vecchio Vega non è stato avviato e
   nessun MEGA vero o finto è stato contattato.
2. `Caricamento_MEGA.txt`: non ho ricostruito i formati di numeri e dimensioni (`fmtInt`, `fmtSize`) e non so se il file
   venga scritto in modo atomico. L'allineamento di CONTI, la riga di `=` e il `". "` tra titolo e sottotitolo sono
   invece letti (capitolo 13.2).
3. I **sottotitoli** di `interrotta` ed `errori` (capitolo 14) sono ricostruiti dall'ordine dei pezzi concatenati: i
   pezzi sono letti, l'ordine è dedotto.
4. `leggiCopia`: che `Caricamento_MEGA.*` venga saltato solo nella cartella principale è dedotto dal salto alla riga
   641 (capitolo 6.1), non provato.
5. `RoundTrip`: non ho ricostruito l'intervallo del controllo degli stalli, salvo per l'attesa `w` (10 minuti).
6. `view`: il limite della colonna «Ultimi problemi» (probabilmente 8, `cmp 0x8` a `megaesito.go:108`) è [incerto]. Il limite
   di 200 voci nell'esito è letto (`cmp 0xc8`).
7. Chiavi del manifesto e `voce.rel`: non ho verificato che la copia scriva i percorsi relativi con `/` e senza
   prefisso, nella stessa forma usata da `leggiCopia`. Questo va controllato nel codice della copia.
8. **Modalità simulata:** non ho trovato un modo di attivarla nel programma in produzione.
9. `megaPezzo`: l'elenco dei 21 errori è letto; il comportamento di quelli non elencati (errori di rete → `insisti`)
   è dedotto.
10. HTTP/2 spento: dedotto da `TLSNextProto` vuoto, comportamento standard di Go.
11. `tiponome.py` legge i nomi dei tipi con la struttura `rtype` di Go 1.24 (nameOff a +0x28): ha funzionato sui due
    tipi letti, ma non l'ho provato oltre.
12. La ricerca web vale al 20/12/2026. MEGA non pubblica i limiti numerici dell'API. L'API di GitHub era bloccata,
    quindi segnalazioni e pull request non sono state lette per intero.
13. `testi_mega.tsv` non è completo. Mancano le stringhe create con un `errors.New` espanso in linea: per esempio i due
    messaggi della prova alle righe 947 e 953, che ho letto a mano (offset 0x4874d0 e 0x48d6c8). Nella stessa tabella,
    7 righe su 416 hanno metodo «incerto»: in quelle righe alcune «stringhe» sono puntatori a itab letti male (il «@»
    alle righe 947 e 953). Nessuna frase citata qui dipende da quelle righe.
14. **Come ho controllato questo rapporto.** `strumenti/verifica_rapporto.py` confronta ogni offset citato con i byte
    di `Vega.exe` e con le righe d'uso di `testi_mega.tsv`, e ogni citazione «…» con l'exe, con `app.js` e con le copie
    web. Tutti gli offset puntano al testo citato. Le citazioni che lo script non trova sono etichette mie o testi
    composti da più pezzi, e li ho controllati a mano. Righe, indirizzi e costanti nominati nel testo li ho riscontrati
    nei riassunti per riga (`_r_*.txt`) e nel disassemblato.

---

## 23. Conseguenze per la specifica del nuovo Vega

1. **Il tecnico sceglie il nome della cartella di copia.**
   - Il vecchio caricamento accettava solo cartelle `SalvaDati_*` (`copiaValida`, `megaserver.go:277`): va cambiato,
     per esempio riconoscendo la copia dal suo rapporto.
   - Su MEGA la cartella remota ha **lo stesso nome** della copia, quindi due copie di PC diversi con lo stesso nome
     finirebbero nella stessa cartella remota. Il vecchio contava su nomi unici. Serve una regola: controllo prima di
     caricare, oppure un nome remoto univoco.
   - I caratteri vanno validati: oggi sono esclusi `\`, `/` e `:`.
2. **Compatibilità con le penne esistenti.** Conviene tenere:
   - `Verifica_SalvaDati.sha256`, `Caricamento_MEGA.txt` e `Caricamento_MEGA.stato`;
   - l'intestazione `SalvaDati-MEGA 1` e le sezioni `A` per account;
   - le radici `STARNET Vega` e `SalvaDati`;
   - i prefissi dei file di prova;
   - i nomi degli esiti letti da `megaDiCopia`.
   Così il nuovo Vega riprende i caricamenti fatti dal vecchio.
3. **I file tornano sul PC nuovo.** Il vecchio caricamento scarica da MEGA solo il file di prova e il campione; per
   riavere i file la guida rimandava a mega.nz (`app.js:1601`). Se il nuovo Vega deve riportare i file da MEGA:
   - go-mega sa scaricare con il controllo del MAC;
   - `Verifica_SalvaDati.sha256`, caricato insieme alla copia, permette di verificare;
   - su MEGA i file hanno la data del caricamento, quindi le date originali vanno prese altrove. Che il file system di
     MEGA conservi la data originale in un attributo dei nodi è da verificare.
4. **Dati personali sulla penna.** Il vecchio Vega scriveva l'email dell'account in chiaro in `Caricamento_MEGA.txt` e
   nel diario (`A\t<account>`). La specifica deve dire se va bene.
5. **Durate e limiti iniettabili** (struttura di configurazione o variabili di pacchetto), per le prove del capitolo 21.
6. **go-mega** `a908fc34` con le 7 modifiche del capitolo 19, in `terze/go-mega` con `replace`. Va aggiunta ai crediti
   con la sua licenza.

---

## 24. Artefatti e come rifare le letture

Tutti in `/tmp/claude-0/s/562569850086/scratchpad/vega/recupero/mega/`.

| Percorso | Che cosa contiene |
|---|---|
| `RAPPORTO.md` | questo rapporto |
| `buildinfo.txt` | `go version -m Vega.exe` |
| `pcln/funzioni.tsv`, `pcln/righe.tsv`, `pcln/inline.tsv`, `pcln/file.txt` | pclntab: funzioni con righe, tabella pc → file:riga con le funzioni espanse in linea, file sorgente |
| `stringhe_codice.tsv` | le 2244 stringhe usate dal codice di tutto il programma, con pc, funzione, file:riga, VA, offset e lunghezza |
| `testi_mega.tsv` | le 416 stringhe dei file `mega*.go`, ordinate per file e riga |
| `testi_go_mega.tsv` | le stringhe di go-mega |
| `confronto_gomega.tsv`, `gomega_originale_funzioni.tsv` | confronto riga per riga di go-mega |
| `disasm_mega_main.txt` | `objdump -d -M intel` da 0x6c7900 a 0x747400 (go-mega e codice MEGA di Vega) |
| `embed/ui/` | `app.js`, `index.html`, `style.css`, font e immagini estratti da `embed` |
| `strumenti/pcln/main.go`, `strumenti/embedfs/main.go`, `strumenti/funcsrc/main.go` (+ `strumenti/go.mod`) | lettori in Go, solo libreria standard |
| `strumenti/stringhe_codice.py` | estrattore delle stringhe |
| `strumenti/dove.py` | indirizzo → file:riga |
| `strumenti/annota.py` | disassemblato annotato |
| `strumenti/riassunto.py` | riassunto per riga: chiamate, stringhe, variabili, costanti |
| `strumenti/errvar.py` | variabili `error` statiche |
| `strumenti/tiponome.py` | nomi dei tipi Go |
| `strumenti/verifica_rapporto.py`, `_verifica.txt` | controllo di offset e citazioni di questo rapporto, e il suo esito |
| `_r_*.txt` | riassunti per riga delle funzioni MEGA (chiamate, stringhe, variabili, costanti) |
| `gopath/pkg/mod/github.com/t3rm1n4l/go-mega@v0.0.0-20260717075258-c6acd6a5bd04/` | go-mega originale |
| `web/go-mega.git` | clone bare di go-mega |
| `web/gomega_latest.json` | risposta `@latest` del proxy Go |
| `web/rclone_changelog.md`, `web/rclone_mega.go.txt`, `web/rclone_mega_doc.html` | changelog, backend MEGA e pagina di documentazione di rclone |
| `web/gomega_log.txt` | commit di go-mega (data e titolo, senza autori) |
| `web/sdk_commands.cpp.txt`, `web/sdk_megaclient.cpp.txt`, `web/sdk_http.cpp.txt` | sorgenti dell'SDK ufficiale di MEGA |

**Esempi per rifare le letture** (dalla cartella di lavoro):

```
python3 -I strumenti/riassunto.py disasm_mega_main.txt pcln/righe.tsv pcln/funzioni.tsv stringhe_codice.tsv 0x6fa0e0 0x6fb140   # lavora
python3 -I strumenti/annota.py disasm_mega_main.txt pcln/righe.tsv 0x6f91e0 0x6f9500                                          # apriDiario
python3 -I strumenti/errvar.py ../../estratto/Vega.exe 0xc22b30 0xc22b40                                                     # errCambiato, errNonCorrisponde
python3 -I strumenti/tiponome.py ../../estratto/Vega.exe 0xbc19e0 0x7f5ac0                                                   # *main.megaLocaleErr
echo 0x6fa5b6 | python3 -I strumenti/dove.py pcln/righe.tsv                                                                 # indirizzo → riga
```
