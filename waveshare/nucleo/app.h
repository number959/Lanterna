#pragma once
#include "scheda.h"
#include "tela.h"
#include "turni.h"

// L'app: le pagine, il dito e quello che si chiede alla scheda. La prima pagina è la stella; dentro Segnale c'è l'orbita, dentro
// Canale l'arco, dentro Rumore il margine, dentro Disturbi la scia del passo. Le stanze hanno la loro pagina.
typedef enum { PAGINA_AVVIO, PAGINA_PERMESSO, PAGINA_SCELTA, PAGINA_STELLA, PAGINA_ORBITA, PAGINA_ARCO, PAGINA_RUMORE, PAGINA_SCIA, PAGINA_STANZE, PAGINA_NOME, PAGINE } Pagina;
enum { STANZE_MAX = 12, SEGNI_MAX = 8 };

typedef struct {
  // Quello che la scheda deve fare: lo legge chi chiama, dopo app_disegna.
  ModoAscolto modo;
  bool suona;
  // Il resto è dell'app.
  Pagina pagina, prima, dopo;
  uint32_t adesso, da, ultimo;      // millisecondi: adesso, da quando si è su questa pagina, ultima immagine
  int32_t dt;                       // millisecondi dall'immagine prima
  struct { bool giu, mosso, tenuto; int x, y, da_x, da_y, ux; uint32_t quando; } dito;
  fis inseguo[8];
  Quadro q;
  struct { uint8_t nome, numero; int16_t segnale; ang verso; } stanze[STANZE_MAX];
  struct { uint32_t passo; uint8_t nome, numero; } segni[SEGNI_MAX];
  uint8_t n_stanze, n_segni, scelta, conta_nomi;
  uint32_t misura_da;               // 0 = non si sta misurando
  int32_t misura_somma, misura_n;
  int indietro;                     // orbita: passi indietro, -1 = adesso
  uint32_t indietro_fine;
  uint8_t arco_banda, arco_i[2];
  int32_t arco_off, arco_ang[2];
  int elenco_y;                     // scelta della rete: di quanto si è scorso
  uint8_t densita;                  // 255 = tutta la polvere; scende se la scheda resta indietro
} App;

void app_avvia(App *a, uint32_t adesso);
/** Il dito, a ogni lettura del vetro (anche quando non cambia niente). */
void app_dito(App *a, Aria *aria, bool giu, int x, int y, uint32_t adesso);
/** Fa passare il tempo e riempie la tela. */
void app_disegna(App *a, Aria *aria, const Scheda *s, Tela *t, uint32_t adesso);
