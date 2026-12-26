#pragma once
#include <string.h>
#include "app.h"
#include "finta.h"
#include "suono.h"

// La catena vera dell'app, dall'aria ai punti dello schermo: finta → turni → trama_leggi → aria → app → tela.
// Di inventato c'è solo l'aria. La usano la pagina di prova (pagina/ponte.c) e le foto (prove/foto.c).
typedef struct {
  Finta finta;
  Turni turni;
  Aria aria;
  App app;
  Scheda scheda;
  Suono suono;
  Tela tela;
  uint32_t adesso, cambio;  // millisecondi: adesso, e quando la radio passa al prossimo turno
  uint8_t canale;           // quello che la radio ascolta, indice in CANALI
  struct { bool giu; int x, y; } dito;
  int ora, scarto;          // minuti: l'ora vera (-1 = orologio mai regolato), e di quanto l'app l'ha fatto spostare
} Catena;

static inline void catena_avvia(Catena *c, uint32_t seme) {
  memset(c, 0, sizeof *c);
  c->scheda = (Scheda){ .batteria = 82, .audio = true };
  c->ora = 10 * 60 + 24;
  finta_avvia(&c->finta, seme);
  turni_avvia(&c->turni);
  aria_avvia(&c->aria, 0);
  app_avvia(&c->app, 0);
  suono_avvia(&c->suono);
}

static inline void catena_riceve(void *chi, const uint8_t *dati, int lungo, int canale, int rssi, int rumore) {
  Catena *c = chi;
  Trama t;
  if (c->app.modo == ASCOLTO_FERMO) return; // la radio è spenta
  if (trama_leggi(dati, lungo, canale, rssi, rumore, &t)) aria_trama(&c->aria, &t, c->finta.adesso);
}

/** Il dito cambia: l'app lo sa subito, così un tocco breve non si perde tra due immagini. */
static inline void catena_dito(Catena *c, bool giu, int x, int y) {
  c->dito.giu = giu;
  c->dito.x = tra(x, 0, LARGO - 1);
  c->dito.y = tra(y, 0, ALTO - 1);
  app_dito(&c->app, &c->aria, giu, c->dito.x, c->dito.y, c->adesso);
}

/** Fa passare il tempo, poi prepara un'immagine. L'aria va avanti a fette di 50 ms al massimo, anche se le immagini sono rade. */
static inline void catena_passo(Catena *c, uint32_t ms) {
  bool ascolta = c->app.modo != ASCOLTO_FERMO;
  for (uint32_t fine = c->adesso + ms; c->adesso < fine;) {
    if (ascolta && c->adesso >= c->cambio) {
      Turno t = turni_prossimo(&c->turni, c->app.modo, &c->aria);
      c->canale = t.indice;
      c->cambio = c->adesso + t.ms;
      aria_canale(&c->aria, t.indice, c->adesso);
    }
    uint32_t a = c->adesso + 50;
    if (a > fine) a = fine;
    if (ascolta && a > c->cambio) a = c->cambio;
    finta_passa(&c->finta, a, CANALI[c->canale], catena_riceve, c);
    c->adesso = a;
    aria_tempo(&c->aria, a);
  }
  if (c->app.regola >= 0) {
    c->ora = massimo(c->ora, 0);
    c->scarto = c->app.regola - c->ora;
    c->app.regola = -1;
  }
  c->scheda.minuti = (int16_t)(c->ora < 0 ? -1 : (c->ora + c->scarto + 1440) % 1440);
  app_dito(&c->app, &c->aria, c->dito.giu, c->dito.x, c->dito.y, c->adesso);
  app_disegna(&c->app, &c->aria, &c->scheda, &c->tela, c->adesso);
  tela_pronta(&c->tela);
}

/** I punti dello schermo a 8 bit per colore, dalle strisce che andrebbero al vetro. `quanti`: 3 = RGB, 4 = RGBA. */
static inline void catena_punti(const Catena *c, uint8_t *dove, int quanti) {
  static uint16_t striscia[LARGO * STRISCIA];
  static uint32_t appoggio[LARGO * STRISCIA];
  for (int y = 0; y < ALTO; y += STRISCIA) {
    tela_striscia(&c->tela, y, STRISCIA, striscia, appoggio);
    for (int i = 0; i < LARGO * STRISCIA; i++, dove += quanti) {
      int v = (striscia[i] << 8 | striscia[i] >> 8) & 0xFFFF, r = v >> 11, g = v >> 5 & 63, b = v & 31;
      dove[0] = (uint8_t)(r << 3 | r >> 2);
      dove[1] = (uint8_t)(g << 2 | g >> 4);
      dove[2] = (uint8_t)(b << 3 | b >> 2);
      if (quanti == 4) dove[3] = 255;
    }
  }
}

static inline void catena_suono(Catena *c, int16_t *pcm, int n) {
  suono_riempi(&c->suono, pcm, n, c->app.q.segnale, c->app.suona, c->app.musica);
}
