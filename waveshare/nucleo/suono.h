#pragma once
#include "mate.h"

// Il segnale che si ascolta: più è forte, più la nota è alta e fitta. Note di una scala di cinque, morbide.
// La stessa voce delle proposte: fondamentale da 146,83 Hz, scala 0 2 4 7 9 12 14 16 19 21 semitoni, tre armoniche (1, 0,35, 0,12),
// attacco di 25 ms e coda di un secondo e mezzo. Da -84 a -46 dBm: dalla prima all'ultima nota, da una ogni 0,95 s a una ogni 0,32 s.
enum { SUONO_HZ = 16000, SUONO_VOCI = 6 };
typedef struct {
  struct { uint32_t fase, passo; int32_t forza; int32_t attacco; } voci[SUONO_VOCI];
  int32_t attesa;   // campioni che mancano alla prossima nota
  int prossima;
  int32_t musica, volume; // la musica dell'accensione: il prossimo campione, e quanto è forte (PIENO = com'è; 0 = non suona)
} Suono;
void suono_avvia(Suono *s);
/** Riempie n campioni mono a 16 bit. `segnale` in dBm (virgola fissa), NIENTE se non si sente: allora tace. `musica`: quella dell'accensione,
    una volta sola; quando diventa falso se ne va in un secondo e non torna. */
void suono_riempi(Suono *s, int16_t *pcm, int n, fis segnale, bool acceso, bool musica);
