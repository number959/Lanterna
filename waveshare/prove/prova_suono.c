#include <math.h>
#include "aria.h"
#include "musica.h"
#include "prova.h"
#include "suono.h"

enum { SECONDO = SUONO_HZ };
static Suono s; static int16_t pcm[30 * SECONDO];
static int picco(const int16_t *p, int n) { int m = 0; while (n--) m = massimo(m, abs(p[n])); return m; }
/** Il salto più brusco: di quanto cambia la pendenza da un campione al prossimo. Uno scatto si vede qui. */
static int scatto(const int16_t *p, int n) { int m = 0; for (int i = 2; i < n; i++) m = massimo(m, abs(p[i] - 2 * p[i - 1] + p[i - 2])); return m; }
/** Frequenza in decimi di hertz, contando i passaggi per lo zero verso l'alto. */
static int altezza(const int16_t *p, int n) { int primo = -1, ultimo = 0, giri = -1; for (int i = 1; i < n; i++) if (p[i - 1] < 0 && p[i] >= 0) { if (primo < 0) primo = i; ultimo = i; giri++; } return giri > 0 ? (int)((long long)giri * SECONDO * 10 / (ultimo - primo)) : 0; }

int main(void) {
  // spento, o rete che non si sente: silenzio vero
  suono_avvia(&s); memset(pcm, 1, sizeof pcm);
  suono_riempi(&s, pcm, SECONDO, FIS(-50), false, false); suono_riempi(&s, pcm + SECONDO, SECONDO, NIENTE, true, false); UGUALE(picco(pcm, 2 * SECONDO), 0);

  // altezza e passo delle note, dal segnale più debole al più forte
  static const struct { int dbm, hz10, passo; } NOTE[] = { { -100, 1468, 15200 }, { -84, 1468, 15200 }, { -65, 2937, 10160 }, { -46, 4939, 5120 }, { -20, 4939, 5120 } };
  for (int i = 0; i < 5; i++) {
    suono_avvia(&s); suono_riempi(&s, pcm, NOTE[i].passo, FIS(NOTE[i].dbm), true, false);
    VICINO(altezza(pcm, NOTE[i].passo), NOTE[i].hz10, 12);
    int note = 0, prima = 0; suono_avvia(&s);
    for (int k = 0; k < 20 * SECONDO; k++) { suono_riempi(&s, pcm + k, 1, FIS(NOTE[i].dbm), true, false); if (s.prossima != prima) { UGUALE(k, note * NOTE[i].passo); note++; prima = s.prossima; } }
    UGUALE(note, (20 * SECONDO - 1) / NOTE[i].passo + 1);
    int m = picco(pcm, 20 * SECONDO); VERO(m > 12000 && m < 30000);
  }

  // le dieci note, una per ogni pezzetto di segnale
  static const int SEMITONI[10] = { 0, 2, 4, 7, 9, 12, 14, 16, 19, 21 };
  for (int i = 0; i < 10; i++) { suono_avvia(&s); suono_riempi(&s, pcm, 5000, FIS(-84) + FIS(38) * i / 9, true, false); VICINO(altezza(pcm, 5000), 1468.3 * pow(2, SEMITONI[i] / 12.0), 12); }

  // attacco morbido, poi la coda: dopo un secondo e mezzo resta zero
  suono_avvia(&s); suono_riempi(&s, pcm, 1, FIS(-84), true, false); suono_riempi(&s, pcm + 1, 3 * SECONDO, FIS(-84), false, false);
  VERO(picco(pcm, 40) < 1500); VERO(picco(pcm, 400) > 9000); VERO(picco(pcm + 8000, 400) < 3000); VERO(picco(pcm + 20000, 400) > 0);
  UGUALE(picco(pcm + 24100, 3 * SECONDO - 24100), 0);

  // niente scatti: la nota più bassa cambia pendenza piano...
  suono_avvia(&s); suono_riempi(&s, pcm, 10 * SECONDO, FIS(-84), true, false); VERO(scatto(pcm, 10 * SECONDO) < 230);
  // ...e nemmeno quando il segnale salta, sparisce, o si accende e si spegne a caso
  suono_avvia(&s); srand(5); int n = 0;
  while (n < 29 * SECONDO) { int k = 1 + rand() % 900; suono_riempi(&s, pcm + n, k, rand() % 5 ? FIS(-90 + rand() % 50) : NIENTE, rand() % 6 > 0, false); n += k; }
  VERO(scatto(pcm, n) < 2400); VERO(picco(pcm, n) < 32000);

  // lo stesso suono a pezzi di ogni misura
  static int16_t intero[4 * SECONDO]; suono_avvia(&s); suono_riempi(&s, intero, 4 * SECONDO, FIS(-58), true, false); suono_avvia(&s);
  for (n = 0; n < 4 * SECONDO; ) { int k = minimo(1 + rand() % 777, 4 * SECONDO - n); suono_riempi(&s, pcm + n, k, FIS(-58), true, false); n += k; }
  UGUALE(memcmp(intero, pcm, sizeof intero), 0);

  // la musica dell'accensione: si sente una volta sola, com'è, e poi tace
  suono_avvia(&s); suono_riempi(&s, pcm, 12 * SECONDO, NIENTE, false, true);
  UGUALE(memcmp(pcm, MUSICA, sizeof MUSICA), 0); UGUALE(picco(pcm + MUSICA_CAMPIONI, 12 * SECONDO - MUSICA_CAMPIONI), 0);
  // cresce mentre si accende la stella, comincia e finisce in silenzio
  enum { ACCENDE = MUSICA_ACCENDE_MS * (SECONDO / 1000) };
  VERO(picco(MUSICA + ACCENDE, 3 * SECONDO) > picco(MUSICA, ACCENDE) * 3 / 2); VERO(picco(MUSICA, 100) < 60); VERO(picco(MUSICA + MUSICA_CAMPIONI - 400, 400) < 20);
  VERO(picco(MUSICA, MUSICA_CAMPIONI) > 14000 && picco(MUSICA, MUSICA_CAMPIONI) < 30000);
  // chi tocca lo schermo la manda via in un secondo, senza scatti, e non torna
  suono_avvia(&s); suono_riempi(&s, pcm, 4 * SECONDO, NIENTE, false, true); suono_riempi(&s, pcm + 4 * SECONDO, 3 * SECONDO, NIENTE, false, false); suono_riempi(&s, pcm + 7 * SECONDO, SECONDO, NIENTE, false, true);
  VERO(picco(pcm + 4 * SECONDO, 2000) > 6000); VERO(picco(pcm + 4 * SECONDO + 12000, 2000) < 5000); UGUALE(picco(pcm + 5 * SECONDO + 400, 3 * SECONDO - 400), 0);
  VERO(scatto(pcm, 8 * SECONDO) <= scatto(MUSICA, MUSICA_CAMPIONI) + 4);
  // chi tocca prima ancora che parta non la sente
  suono_avvia(&s); suono_riempi(&s, pcm, 3 * SECONDO, NIENTE, false, false); UGUALE(picco(pcm, 3 * SECONDO), 0);
  // «Ascolta» acceso mentre se ne va: insieme non passano il massimo
  suono_avvia(&s); suono_riempi(&s, pcm, 4 * SECONDO, NIENTE, false, true); suono_riempi(&s, pcm + 4 * SECONDO, 3 * SECONDO, FIS(-46), true, false);
  VERO(picco(pcm, 7 * SECONDO) < 32767); VERO(scatto(pcm, 7 * SECONDO) < 2400);
  FINE("suono");
}
