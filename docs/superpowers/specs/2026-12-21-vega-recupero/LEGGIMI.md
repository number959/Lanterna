# Recupero di STARNET Vega (20/12/2026)

Del vecchio STARNET Vega 1.3.0 (prima «SalvaDati per Windows») restano solo `Vega.exe` e il suo LEGGIMI: i
sorgenti non ci sono. Il 20/12/2026 l'exe è stato **letto senza mai eseguirlo** (pclntab di Go, stringhe,
disassemblato, file incorporati) per ricavarne il funzionamento. Questi rapporti sono la base del progetto
`../2026-12-21-trasferimento-dati-design.md`, che rifà Vega dentro Polaris.

| File | Contenuto |
|---|---|
| `LEGGIMI-vega.txt` | la guida originale del vecchio Vega, così com'era nello zip |
| `interfaccia.md` | schermate, testi, finestre e API della pagina del vecchio Vega |
| `motore.md` | la copia: analisi, esclusioni, parallelismo, errori, verifica, rapporti, API di Windows |
| `ritorno.md` | il ritorno sul PC nuovo (il vecchio Vega non l'aveva): ricerca e proposte D1-D25 |
| `mega.md` | il caricamento su MEGA, go-mega e le sue 7 modifiche, come provarlo senza account |
| `salvadati.md` | il formato delle copie di SalvaDati.iso e del vecchio Vega, cosa legge il launcher, il nome scelto |
| `polaris.md` | cosa di Polaris si riusa; scritto quando Vega doveva essere un programma a parte (§8-9 superati) |
| `catalogo-rapporto.md`, `catalogo.md`, `catalogo.json`, `categorie.json` | i 64 programmi della scheda «Programmi» (ora restano nel launcher della penna) |

**Da sapere quando si leggono.**
- I percorsi `/tmp/claude-0/...` erano cartelle di lavoro temporanee: non esistono più.
- `file.go:N` indica il file e la riga del sorgente perso, letti dalla pclntab; `VA 0x...` e `offset` sono
  posizioni dentro `Vega.exe`; `app.js:N` è la pagina incorporata nell'exe.
- Le «proposte» dei rapporti non sono decisioni: le decisioni sono nel progetto.
