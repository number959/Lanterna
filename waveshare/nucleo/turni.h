#pragma once
#include "aria.h"

// Una radio sola, un canale per volta: chi decide dove ascoltare, e per quanto. Solo ascolto, mai una trasmissione.
typedef enum {
  ASCOLTO_CERCA,   // si cercano le reti: un giro dietro l'altro su tutti i canali, 120 ms ciascuno (un annuncio arriva ogni 102)
  ASCOLTO_SEGUE,   // si segue una rete: il suo canale, e una volta al secondo 120 ms su un altro
  ASCOLTO_GIRA,    // pagina dei canali: metà e metà
} ModoAscolto;
typedef struct {
  uint8_t giro;         // il prossimo canale da visitare
  bool fuori;           // l'ultimo turno era lontano dal canale della rete
  bool muto[ARIA_CANALI]; // la radio non ci è voluta andare: non si riprova
} Turni;
typedef struct {
  uint8_t indice;  // in CANALI
  uint16_t ms;
} Turno;
void turni_avvia(Turni *t);
/** Il prossimo turno. `casa` è l'indice del canale della rete seguita, -1 se non si segue niente. */
Turno turni_prossimo(Turni *t, ModoAscolto modo, int casa);
/** La radio ha rifiutato il canale: si salta da qui in avanti. */
void turni_muto(Turni *t, int indice);
