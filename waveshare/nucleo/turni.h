#pragma once
#include "aria.h"

// Una radio sola, un canale per volta: chi decide dove ascoltare, e per quanto. Solo ascolto, mai una trasmissione.
typedef enum {
  ASCOLTO_FERMO,   // prima della conferma del permesso: la radio non ascolta niente. Il turno è {0, 200} e chi chiama non accende l'ascolto
  ASCOLTO_CERCA,   // si cercano le reti: un giro dietro l'altro su tutti i canali, 120 ms ciascuno (un annuncio arriva ogni 102)
  ASCOLTO_SEGUE,   // si segue una rete: il suo canale, e una volta al secondo 120 ms su un altro. Se tace da tre secondi, metà e metà
  ASCOLTO_GIRA,    // pagina dei canali: metà e metà
} ModoAscolto;
typedef struct {
  uint8_t giro;         // il prossimo canale da visitare
  bool fuori;           // l'ultimo turno era lontano dal canale della rete
  uint8_t conta;        // uscite fatte
  bool muto[ARIA_CANALI]; // la radio non ci è voluta andare: non si riprova
} Turni;
typedef struct {
  uint8_t indice;  // in CANALI
  uint16_t ms;
} Turno;
void turni_avvia(Turni *t);
/** Il prossimo turno. Dall'aria prende il canale della rete che si segue e quelli dei suoi altri access point, che si visitano più spesso. */
Turno turni_prossimo(Turni *t, ModoAscolto modo, const Aria *a);
/** La radio ha rifiutato il canale: si salta da qui in avanti. */
void turni_muto(Turni *t, int indice);
