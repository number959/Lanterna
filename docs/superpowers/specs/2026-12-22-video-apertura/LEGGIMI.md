# Trenta video di entrata per Polaris

Chiesti da Giovanni il 22/12/2026: «Fammi vedere 30 video partiamo dalle opzioni 1,2,3», con la musica che ha scelto lui, «Artemis».
La pagina da guardare è https://claude.ai/artifact/Y4hgBgeAM9UbSKJo4348BH. Dopo averla vista Giovanni ha chiesto altro (23/12/2026): «All ingresso del
programma voglio che i componenti del PC siano delle piccole stelle che dopo alcuni giri leggeri e delicati tra loro vanno a formare la stella di
polaris». È in `core/src/ui/apertura/`; di questi trenta nel programma non c'è niente.

Tutti i video sono fatti degli stessi granelli di luce: disegnano la scena, trovano i nove pezzi della rete e a 15,4 secondi diventano,
punto per punto, la stella STARNET della Panoramica. Niente coni, spigoli o griglie.

| File | Cosa fa |
|---|---|
| `motore.ts` | il motore: granelli, stella d'arrivo, pezzi della rete, inquadratura, unione |
| `nascita.ts`, `viaggio.ts`, `marchio.ts` | i trenta video, dieci per gruppo |
| `luce-gas.mjs` | aggiunge al motore di luce di Polaris la macchia di gas, solo mentre si monta |
| `onda.json` | quanto è forte Artemis, un numero ogni decimo di secondo |
| `foto.cjs`, `costo.cjs` | fotografie di un video a più secondi; millisecondi di calcolo per fotogramma |
| `pagina/` | la pagina: `scatti.cjs` fa le fotografie, `monta.mjs` monta, `prova.cjs tutto` la prova |

```
export NODE_PATH=$(npm root -g)
node foto.cjs prova.png 13 3,8,15,18 390x844
mkdir -p pagina/uscita/foto pagina/uscita/audio   # qui va artemis.mp3, che non è nel repository
node pagina/scatti.cjs && node pagina/monta.mjs && (cd pagina && node prova.cjs tutto)
```

Musica: «Artemis» by Scott Buckley – released under CC-BY 4.0. www.scottbuckley.com.au. Il file della pagina sono 34,5 secondi del brano,
tagliati perché la fioritura cada a 15,4 secondi.

Provato il 22/12/2026 in Chromium, con la scheda grafica simulata: trenta video a 390×844 e 1320×880, pagina a 390, 720 e 1320 punti di
larghezza. Non provato su un telefono vero né nella finestra di Polaris.
