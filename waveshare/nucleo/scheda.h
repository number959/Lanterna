#pragma once
#include "mate.h"

/** Lo stato della scheda, letto dai suoi chip. */
typedef struct {
  int16_t batteria;   // 0..100, -1 se non c'è una batteria
  bool carica;        // si sta caricando
  int16_t minuti;     // minuti dalla mezzanotte, -1 se l'orologio non è stato regolato
  bool audio;         // l'altoparlante risponde
  const char *guasto; // una frase già pronta se un pezzo non risponde, altrimenti NULL
} Scheda;
