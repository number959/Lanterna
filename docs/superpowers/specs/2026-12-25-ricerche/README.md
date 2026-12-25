# Ricerche del 25/12/2026

Che cosa è possibile, per le richieste di Giovanni del 25/12/2026: app Android, telefono come misuratore del Wi-Fi, guida completa, programma per la scheda
Waveshare, tester dei cavi. Sono state fatte da aiutanti di Claude, ognuno con le sue fonti, e ricontrollate da altri due che non le avevano scritte: gli
esiti sono in `verifiche.md` e, dove dicono altro, valgono loro.

| File | Di che cosa parla | Attività |
|---|---|---|
| `android-rete.md` | app Android: scansione degli IP, diagramma, installazione, firma, APK | 3 |
| `riuso.md` | quanto di Polaris (interfaccia e agente Go) si riusa sul telefono | 3 e 4 |
| `android-wifi.md` | che cosa può misurare del Wi-Fi un'app Android normale | 4 |
| `guida.md` | che cosa c'è e che cosa manca nella Guida, indice proposto, tappe | 5 |
| `waveshare.md` | scheda ESP32-C5-Touch-LCD-3.5: piedini, ambiente, limiti | 6 |
| `cavi.md` | tester dei cavi: comprarlo o costruirlo, pezzi e prezzi | 7 |

`materiale/` contiene prototipi, non codice di prodotto: si riscrivono con i loro test. Non sono mai stati provati su un telefono o su una scheda vera.

- `adattamento-prova.patch`: le pagine di Polaris nel formato del telefono (sul commit 587098b).
- `telefono-go/`: agente Go per il telefono, ping senza privilegi e ponte senza porte aperte.
- `android-apk/`: APK costruito senza Gradle e senza gli strumenti dell'SDK. La chiave di prova non c'è, e quella vera non va mai nel repository.
- `lan.py`: prova delle sonde di rete su una rete finta. `mappa_sim.py`: simulazione della mappa dei fili. `prova_lvgl.c`: una pagina della scheda disegnata sul PC.

Per la scheda Waveshare ci sono anche lo schema e gli esempi del produttore: repository pubblico `waveshareteam/esp32-c5-touch-lcd-3.5`, da aggiungere in sola lettura. I piedini
di `waveshare.md` segnati come ignoti stanno lì.

I percorsi `ricerca/…` citati nei rapporti erano in una cartella temporanea: qui c'è solo quello che serve.
