#include "pezzi.h"
#include "esp_heap_caps.h"
#include "freertos/task.h"
#include <fcntl.h>
#include <stdio.h>
#include <unistd.h>

// STARNET Polaris per la scheda Waveshare: accende i pezzi uno per uno, poi disegna senza fermarsi.
static Tela tela;
static Aria aria;
static App app;
static uint32_t appoggio[LARGO * STRISCIA];

/** Se si va piano toglie polvere in fretta, poi la rimette un poco per volta. */
static void polvere(uint32_t ms) {
  if (ms > 55) app.densita = massimo(app.densita - 8, 64);
  else if (ms < 48 && app.densita < 255) app.densita++;
}

/** Una lettura del vetro. Il tempo non deve mai andare all'indietro rispetto a quello dato ad app_disegna. */
static void dito(SemaphoreHandle_t lucchetto, uint32_t quando) {
  static int x, y;
  const bool giu = tocco_leggi(&x, &y);
  xSemaphoreTake(lucchetto, portMAX_DELAY);
  app_dito(&app, &aria, giu, x, y, quando);
  xSemaphoreGive(lucchetto);
}

void app_main(void) {
  static Scheda scheda = {.batteria = -1, .minuti = -1};
  const SemaphoreHandle_t lucchetto = xSemaphoreCreateMutex();
  fcntl(STDIN_FILENO, F_SETFL, O_NONBLOCK);
  aria_avvia(&aria, adesso());

  // In ordine di importanza al contrario: se ne mancano due, resta la frase del più grave.
  bus_avvia();
  const bool espansore = espansore_avvia(), schermo = schermo_avvia();
  scheda.audio = altoparlante_avvia();
  if (!scheda.audio) scheda.guasto = "L’altoparlante non risponde.";
  if (!orologio_avvia()) scheda.guasto = "L’orologio non risponde.";
  if (!energia_avvia()) scheda.guasto = "La batteria non si legge.";
  if (!tocco_avvia()) scheda.guasto = "Il vetro non sente il dito.";
  if (!radio_avvia(&aria, lucchetto)) scheda.guasto = "La radio non parte.";
  if (!espansore) scheda.guasto = "Il chip di schermo e luce non risponde.";
  if (!schermo) scheda.guasto = "Lo schermo non parte.";
  if (scheda.guasto) printf("guasto: %s\n", scheda.guasto);

  app_avvia(&app, adesso()); // solo ora: accendere i pezzi porta via tempo, e l'apertura deve cominciare insieme alla musica
  uint32_t immagini = 0, secondo = 0, conto = adesso(), sentite = 0;
  for (;;) {
    const uint32_t inizio = adesso();
    if (inizio - secondo >= 1000 || !immagini) {
      secondo = inizio;
      energia_leggi(&scheda);
      scheda.minuti = orologio_minuti();
    }
    orologio_seriale();
    dito(lucchetto, inizio);

    xSemaphoreTake(lucchetto, portMAX_DELAY);
    app_disegna(&app, &aria, &scheda, &tela, inizio);
    xSemaphoreGive(lucchetto);
    radio_modo(app.modo);
    altoparlante(app.suona, app.musica, app.q.segnale);
    if (app.regola >= 0) {
      orologio_regola(app.regola);
      app.regola = -1;
      secondo = inizio - 1000; // l'ora nuova si vede subito
    }

    tela_pronta(&tela);
    for (int riga = 0; riga < ALTO; riga += STRISCIA) {
      uint16_t *punti = schermo_striscia();
      tela_striscia(&tela, riga, STRISCIA, punti, appoggio);
      schermo_manda(riga, STRISCIA, punti);
      if (riga % (5 * STRISCIA) == 4 * STRISCIA && riga < ALTO - STRISCIA) dito(lucchetto, adesso()); // ogni 12 ms: un tocco svelto ne dura 40
    }
    if (!immagini++) espansore_luce(200); // solo ora: prima si vedrebbe la memoria dello schermo com'era
    polvere(adesso() - inizio);

    const uint32_t passati = adesso() - conto;
    if (passati >= 10000) { // solo conteggi: mai nomi di reti o indirizzi
      static uint32_t prima;
      uint32_t trame, perse;
      radio_conti(&trame, &perse);
      const uint32_t decimi = (immagini - prima) * 10000 / passati;
      printf("%lu,%lu immagini/s, %lu trame/s, %lu perse, %u KB liberi (minimo %u), polvere %u, batteria %d%s\n", decimi / 10, decimi % 10,
             (trame - sentite) * 1000 / passati, perse, (unsigned)(heap_caps_get_free_size(MALLOC_CAP_INTERNAL) / 1024),
             (unsigned)(heap_caps_get_minimum_free_size(MALLOC_CAP_INTERNAL) / 1024), app.densita, scheda.batteria, scheda.carica ? " in carica" : "");
      prima = immagini;
      sentite = trame;
      conto += passati;
    }
    vTaskDelay(1); // un respiro per il compito di riposo, se no scatta il guardiano (watchdog)
  }
}
