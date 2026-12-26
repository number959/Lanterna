#pragma once
#include "scheda.h"
#include "tela.h"
#include "turni.h"

// L'app: le pagine, il dito e quello che si chiede alla scheda. La prima pagina è la stella; dentro Segnale c'è l'orbita, dentro
// Canale l'arco, dentro Rumore il margine, dentro Disturbi la scia del passo. Le stanze hanno la loro pagina. In ognuna un «?» apre la spiegazione.
typedef enum { PAGINA_AVVIO, PAGINA_PERMESSO, PAGINA_SCELTA, PAGINA_STELLA, PAGINA_ORBITA, PAGINA_ARCO, PAGINA_RUMORE, PAGINA_SCIA, PAGINA_STANZE, PAGINA_NOME, PAGINA_ORA, PAGINA_SPIEGA, PAGINE } Pagina;
enum { STANZE_MAX = 12, SEGNI_MAX = 8, ELENCO_MAX = 40, ZONE_MAX = 32, NOMI = 16 };

typedef enum { FAI_NIENTE, FAI_PAGINA, FAI_PERMESSO, FAI_RETE, FAI_SUONO, FAI_ADESSO, FAI_LIBERO, FAI_CANALE, FAI_SEGNA, FAI_STANZA, FAI_TOGLI, FAI_NOME, FAI_ORA, FAI_REGOLA, FAI_SPIEGA } Azione;

typedef struct {
  // Quello che la scheda deve fare: lo legge chi chiama, dopo app_disegna.
  ModoAscolto modo;
  bool suona;
  bool musica;                      // quella dell'accensione: vero finché nessuno tocca lo schermo
  uint8_t densita;                  // 255 = tutta la polvere; la abbassa chi chiama, se la scheda resta indietro
  int16_t regola;                   // minuti dalla mezzanotte da scrivere nell'orologio, -1 = niente; chi chiama lo rimette a -1
  // Il resto è dell'app. I tempi sono in millisecondi.
  Pagina pagina, torna;             // torna: dove si va quando si chiude l'elenco dei nomi, o una spiegazione
  uint32_t adesso, da, ultimo;      // adesso, da quando si è su questa pagina, l'immagine prima
  int32_t dt;
  struct { bool giu, mosso, tenuto, ignora; int x, y, da_x, da_y; uint32_t quando; } dito;
  uint32_t sordo;                   // quando è cambiata la pagina: un dito posato subito dopo non preme niente
  struct { int16_t x, y, w, h; uint8_t fai, dato; } zone[ZONE_MAX]; // dove si tocca, com'era nell'ultima immagine
  uint8_t n_zone;
  fis stella[3];                    // dove sta la stella STARNET adesso: x, y, raggio
  Quadro q;
  // scelta della rete
  ReteVista elenco[ELENCO_MAX];
  uint8_t n_elenco;
  bool elenco_fermo;                // chi sceglie ha toccato da poco: le righe non si spostano sotto il dito
  uint32_t elenco_da;
  int elenco_y;
  // stanze e segni
  struct { int8_t nome; uint8_t numero; int16_t segnale; ang dove; } stanze[STANZE_MAX];
  struct { uint32_t passo; int8_t nome; uint8_t numero; } segni[SEGNI_MAX];
  uint8_t n_stanze, n_segni, scelta;
  uint32_t togli_da;                // «Togli» toccato una volta: chiede ancora per qualche secondo; 0 = no
  int16_t ora;                      // quella che si sta regolando
  uint32_t misura_da, misura_passo; // quando è cominciata la misura e il primo passo che conta; 0 = non si misura
  uint32_t vuota_da;                // una misura finita senza abbastanza segnale: lo si dice per qualche secondo; 0 = no
  // orbita
  int indietro;                     // passi indietro, -1 = adesso
  uint32_t indietro_fine;
  // arco: 0 = 2,4 GHz, 1 = 5 GHz
  uint8_t arco_banda, arco_i[2];
  bool arco_preso;
  int32_t arco_off[2], arco_ang[2];
} App;

void app_avvia(App *a, uint32_t adesso);
/** Il dito, a ogni lettura del vetro (anche quando non cambia niente). */
void app_dito(App *a, Aria *aria, bool giu, int x, int y, uint32_t adesso);
/** Fa passare il tempo e riempie la tela. */
void app_disegna(App *a, Aria *aria, const Scheda *s, Tela *t, uint32_t adesso);
/** Il nome di una stanza: uno dell'elenco, o «Stanza» se nome è -1; con il numero se è maggiore di uno. */
void app_nome(int nome, int numero, char *dove, int max);
