#include "suono.h"
#include "aria.h"
#include "musica.h"
#include <string.h>

/** Di quanto gira la fase a ogni campione (un giro = 2^32) per una nota di `volte` 146,83 Hz. Lo calcola il compilatore. */
#define NOTA(volte) ((uint32_t)(146.83 * (volte) * 4294967296.0 / SUONO_HZ))
static const uint32_t NOTE[10] = { NOTA(1), NOTA(1.122462), NOTA(1.259921), NOTA(1.498307), NOTA(1.681793), // 0 2 4 7 9 semitoni
  NOTA(2), NOTA(2.244924), NOTA(2.519842), NOTA(2.996614), NOTA(3.363586) };                              // 12 14 16 19 21
enum {
  ATTACCO = SUONO_HZ / 40,
  FORTE = 12000 << 15,  // con le note più fitte il picco sta sotto 26.000
  FONDO = FORTE / 200,  // la coda scende verso -FONDO e si ferma a zero: dopo 23.600 campioni, senza lo scalino di un taglio
  CALO = 4450,
  PIENO = 1 << 14,      // il volume della musica: scende di uno per campione, quindi sfuma in un secondo
};

void suono_avvia(Suono *s) { memset(s, 0, sizeof *s); }

/** Una nota nuova. Tra una e l'altra passano almeno 5120 campioni e una nota ne dura 24.000: sei voci bastano, nessuna si taglia. */
static void nota(Suono *s, fis segnale) {
  int k = s->prossima;
  s->voci[k].passo = NOTE[INTERO(mappa(segnale, FIS(-84), FIS(-46), 0, FIS(9)))];
  s->voci[k].forza = 0;
  s->voci[k].attacco = ATTACCO;
  s->prossima = (k + 1) % SUONO_VOCI;
  s->attesa = mappa(segnale, FIS(-84), FIS(-46), SUONO_HZ * 95 / 100, SUONO_HZ * 32 / 100);
}

void suono_riempi(Suono *s, int16_t *pcm, int n, fis segnale, bool acceso, bool musica) {
  if (musica && !s->musica) s->volume = PIENO;
  for (int i = 0; i < n; i++) {
    if (s->attesa > 0) s->attesa--;
    if (!s->attesa && acceso && segnale != NIENTE) nota(s, segnale);
    int32_t somma = 0;
    if (s->volume) {
      if (!musica) s->volume--;
      somma = MUSICA[s->musica++] * s->volume;
      if (s->musica == MUSICA_CAMPIONI) s->volume = 0;
    }
    for (int k = 0; k < SUONO_VOCI; k++) {
      if (s->voci[k].attacco) { s->voci[k].attacco--; s->voci[k].forza += FORTE / ATTACCO; }
      else if (s->voci[k].forza > 0) s->voci[k].forza -= (s->voci[k].forza + FONDO) / CALO;
      if (s->voci[k].forza <= 0) continue;
      uint32_t f = s->voci[k].fase += s->voci[k].passo;
      int32_t onda = seno((ang)(f >> 16)) + ((seno((ang)(f >> 15)) * 90 + seno((ang)((f >> 16) * 3)) * 31) >> 8); // tre armoniche: 1, 0,35 e 0,12
      somma += onda * (s->voci[k].forza >> 15);
    }
    pcm[i] = (int16_t)tra((somma + 8192) >> 14, INT16_MIN, INT16_MAX);
  }
}
