#pragma once
#include "turni.h"

// L'aria finta: access point inventati che mandano trame 802.11 vere, byte per byte, mentre si cammina per una casa.
// Serve alle prove, alla pagina da toccare e al video. Sulla scheda non c'è.
typedef void (*FintaRiceve)(void *chi, const uint8_t *dati, int lungo, int canale, int rssi, int rumore);
typedef struct {
  uint32_t seme;
  uint32_t adesso;       // millisecondi
  int stanza;            // -1: si cammina da soli; 0..: fermi nella stanza numero...
  bool disturbo;         // un disturbo che non è Wi-Fi: il rumore sale
  bool raffica;          // qualcuno manda ordini di disconnessione a raffica, sui canali del router di casa
  bool sparita;          // il router di casa si è spento
  uint32_t prossimo[32]; // quando ciascun access point manda il prossimo annuncio, in microsecondi
  uint32_t conta;
} Finta;
void finta_avvia(Finta *f, uint32_t seme);
/** Fa passare il tempo fino a `a_ms`: consegna solo le trame del canale che si ascolta, come una radio vera.
 *  Mentre consegna una trama, f->adesso è il momento in cui è partita. */
void finta_passa(Finta *f, uint32_t a_ms, int canale, FintaRiceve riceve, void *chi);
/** Il segnale vero, in dBm, della rete «Casa 5G» in questo momento: per controllare le misure. */
fis finta_segnale(const Finta *f, uint32_t ms);
