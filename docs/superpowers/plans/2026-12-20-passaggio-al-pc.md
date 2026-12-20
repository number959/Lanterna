# Passaggio dello sviluppo dal cloud al PC

Dal 20/12/2026 Polaris si sviluppa con Claude Code sul PC di Giovanni, non più in cloud. Questo file dice dove
è arrivato il lavoro, cosa installare sul PC e cosa scrivere a Claude Code per ripartire.

## Dove siamo

Tutto è su GitHub: repository `number959/Lanterna`, branch `ccr-9707df92-anhlv0` (quello predefinito).

Il lavoro in corso è la seconda consegna dell'inventario tecnico:

- progetto: `docs/superpowers/specs/2026-12-17-inventario-seconda-consegna-design.md`. Giovanni ha approvato il
  funzionamento (§5) il 17/12/2026 e ha scelto una cartella per struttura;
- piano: `docs/superpowers/plans/2026-12-17-inventario-seconda-consegna.md`, 17 compiti.

I compiti 1-6 sono fatti, rivisti da un revisore indipendente e corretti. Le due parti, Go e motore, sono unite
nel commit `f5914b7`.

| Compito | Cosa | Commit |
|---|---|---|
| 1 | Seriali segnaposto e unione delle parti non lette | `df251fd` |
| 2 | Forme e linee agganciate nell'Excel | `b70689b` |
| 3 | Mappa per l'inventario: senza questo PC, con etichette, senza limite | `050f6f8` |
| 4 | Riassunto del PC nel motore | `543bd2c` |
| 5 | Somma delle scansioni, abbinamento e mappa nel motore | `7dda12f` |
| 6 | Riassunto e rete del motore in goja | `eb9c982` |
| Revisione | Go: 3 problemi minori corretti. Motore: 1 bloccante e 2 minori corretti | `f7b6945`, `4ac2c11` |

Il problema bloccante: le sottoreti annidate perdevano i loro dispositivi nella mappa. Ora un test controlla che
ogni dispositivo abbia il suo punto nella mappa.

Verifiche del 20/12/2026 sul branch unito, in cloud (Linux):

- `npm run typecheck`: ok;
- `npm test`: 44 file, 731 test riusciti;
- `npm run build`: ok;
- `go vet ./...` su Linux e con `GOOS=windows` per amd64, arm64 e 386: ok;
- `go test -race ./...`: 35 pacchetti ok, 3 senza test, nessuno saltato;
- `scripts/notices.sh`: file identico.

Da fare: i compiti 7-17. Sono strutture e cache, doppioni e salvataggio con l'OK, scansioni salvate, Excel della
struttura, server, interfaccia, collaudo su Windows e verifica finale con l'Excel di prova.

Mai provati: Excel vero (anche le linee che seguono le forme), PC, reti e penne vere, la finestra con WebView2.

Un punto aperto, che non blocca il lavoro. Al compito 8 il revisore propone di unire le parti non lette del file
vecchio anche con l'esito «stesso numero di serie». La spec oggi le unisce solo con «Già salvato» (§6.5; il
limite è scritto nel §11). Resta così, a meno che Giovanni non decida diversamente.

## 1. Cosa installare sul PC (Windows 10 o 11)

1. Git for Windows: <https://git-scm.com/downloads/win>. Serve anche a Claude Code, che usa Git Bash per i
   comandi.
2. Node.js 22, la versione della CI: <https://nodejs.org>.
3. Go: <https://go.dev/dl>. Va bene qualunque versione dalla 1.21 in su: alla prima build Go scarica da solo la
   1.27.2 scritta in `windows/go.mod`.
4. GitHub CLI: <https://cli.github.com>, poi `gh auth login`. Serve a Claude Code per leggere l'esito della CI.
5. Claude Code: in PowerShell `irm https://claude.ai/install.ps1 | iex`. Poi apri un terminale nuovo e controlla
   con `claude --version`. Serve un abbonamento a pagamento: il piano gratuito non comprende Claude Code.

## 2. Scaricare il progetto

In PowerShell, nella cartella dove vuoi tenerlo:

```
git clone -c core.autocrlf=false https://github.com/number959/Lanterna.git
cd Lanterna
```

`core.autocrlf=false` serve: senza, Git per Windows cambia i fine riga, e gli script `.sh` e alcuni test non
funzionano più. Dopo il clone sei già sul branch giusto.

## 3. Avviare Claude Code

Dalla cartella `Lanterna`:

```
claude
```

La prima volta si apre il browser per l'accesso con il tuo account Claude. Claude Code legge `CLAUDE.md` da solo.
Poi incolla il prompt della sezione 4.

Claude Code chiede il permesso prima di modificare i file e di lanciare i comandi. Per i comandi che si ripetono
(npm, go, git) scegli l'opzione che non lo chiede più.

## 4. Il prompt da incollare

```
Lavoriamo su STARNET Polaris (repository Lanterna, branch ccr-9707df92-anhlv0) sul mio PC Windows. Prima lo
sviluppo si faceva in cloud. Leggi docs/superpowers/plans/2026-12-20-passaggio-al-pc.md, poi la spec
docs/superpowers/specs/2026-12-17-inventario-seconda-consegna-design.md e il piano
docs/superpowers/plans/2026-12-17-inventario-seconda-consegna.md.

Obiettivo: finire la seconda consegna dell'inventario tecnico. I compiti 1-6 del piano sono fatti e rivisti.
Continua dal compito 7 al 17, nell'ordine della sezione «Ordine e parallelismo» del piano.

Regole:
1. Sempre in italiano: risposte, messaggi di commit, commenti, testi dell'interfaccia.
2. Fai solo quello che chiede il piano. Non fare cose che non ti ho chiesto espressamente. Se il piano non
   basta o non torna con il codice, fermati e chiedimi.
3. Per ogni compito: prima il test che fallisce, poi il codice, poi il test che passa, poi il commit sul branch
   ccr-9707df92-anhlv0.
4. Dopo i compiti 7-11 e dopo i compiti 12-16, fai rivedere il lavoro da un subagente che non l'ha scritto.
   Correggi solo i problemi veri, poi vai avanti.
5. Prima di dire che una cosa è pronta, provala davvero. Quello che non hai potuto provare, scrivilo
   chiaramente.
6. Prima di ogni push fai i controlli. In core: npm run typecheck, npm test, npm run build. In windows:
   go vet ./... (anche con GOOS=windows e GOARCH amd64, arm64 e 386) e go test ./... . Su questo PC go test
   -race non funziona senza un compilatore C: lo fa la CI su Linux. Fai push solo su ccr-9707df92-anhlv0, solo
   con i controlli verdi, poi guarda la CI con gh.
7. Niente release, niente versione nuova, niente README, VERIFICHE.md o note di versione. Non toccare il branch
   penna-starnet.
8. Alla fine (compito 17) dammi l'Excel di prova e il pacchetto da provare in una cartella a parte, non in
   PortableApps (spec §12). Dammi anche l'elenco di cosa hai provato e cosa no. La prova in Excel la faccio io:
   dimmi cosa controllare.

Inizia leggendo i tre file. Poi dimmi in poche righe da quale compito parti e cosa fai.
```

## 5. Cosa cambia sul PC rispetto al cloud

- Comandi e script `.sh` girano in Git Bash.
- `go test -race` su Windows vuole un compilatore C, quindi sul PC si usa `go test ./...`. Il `-race` lo fa la
  CI su Linux.
- Sul PC girano anche i test solo per Windows (`//go:build windows`). In cloud giravano solo nella CI.
- Sul PC c'è Excel vero. La prova della spec §12 (aprire l'Excel di prova e spostare una forma) si fa lì.
- Il passo 5 del compito 17 usa LibreOffice, `pdftoppm` e `xmllint`, che su Windows di solito mancano. Al loro
  posto si apre l'Excel di prova con Excel.
- `scripts/build-windows.sh` vuole `zip` o Python 3 per fare lo zip. Se mancano, il pacchetto si prende dalla
  CI: è l'artefatto del job «Test e build (Linux)».
- Il primo `git push` apre il browser per l'accesso a GitHub.

## 6. Penna USB (branch `penna-starnet`)

Le modifiche fatte in cloud alla penna (SalvaDati, launcher e test) non erano ancora su GitHub. Sono nel file
`penna-starnet-modifiche-2026-12-20.patch`, mandato in chat il 20/12/2026. Finché la penna resta ferma non
servono. Per rimetterle, dalla cartella `Lanterna`:

```
git fetch origin penna-starnet
git worktree add ../penna-starnet penna-starnet
cd ../penna-starnet
git apply --binary <percorso del file>/penna-starnet-modifiche-2026-12-20.patch
```
