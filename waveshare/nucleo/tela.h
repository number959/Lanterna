#pragma once
#include "caratteri.h"
#include "mate.h"

// La tela: le pagine ci mettono luci, nebbie, raggi e scritte; poi si trasforma in punti a strisce, una dopo l'altra, così sulla
// scheda bastano pochi KB di memoria veloce e mentre una striscia va allo schermo si prepara la prossima.

enum { LARGO = 320, ALTO = 480, STRISCIA = 24, LUCI_MAX = 5200, GRANDI_MAX = 160, SCRITTE_MAX = 72, LETTERE_MAX = 1600, NEBBIE_MAX = 24 };

typedef enum { BIANCO, CIANO, AMBRA, CORALLO, LILLA, GRIGIO, BLU, TINTE } Tinta;
/** I giudizi di Polaris, gli stessi del PC e del telefono. */
typedef enum { TONO_NIENTE, TONO_OK, TONO_INFO, TONO_ATTENZIONE, TONO_PROBLEMA } Tono;
typedef enum { INK_NIENTE, INK_OK, INK_INFO, INK_ATTENZIONE, INK_PROBLEMA, INK_TESTO, INK_PIANO, INK_FILO, INCHIOSTRI } Inchiostro;
typedef enum { SINISTRA, CENTRO, DESTRA } Lato;

typedef struct { int16_t x, y; uint8_t r, a, c, libero; } Luce;               // sedicesimi di punto
typedef struct { int16_t x, y, rx, ry; uint8_t a, c; } Grande;               // luci e raggi più grandi di un granello
typedef struct { int16_t x, y; uint8_t font, ink, a, n; uint16_t da; } Scritta; // x in quarti di punto
typedef struct {
  Luce luci[LUCI_MAX];
  Grande grandi[GRANDI_MAX];
  struct { int16_t x, y, r; uint8_t a, c; } nebbie[NEBBIE_MAX];
  Scritta scritte[SCRITTE_MAX];
  uint8_t lettere[LETTERE_MAX];
  uint16_t n_luci, n_grandi, n_nebbie, n_scritte, n_lettere;
  uint16_t perse;       // cose che non ci sono state: nelle prove deve restare zero
  uint32_t fondo[(ALTO / 8 + 1) * (LARGO / 8 + 1)]; // il cielo, un punto ogni otto
} Tela;

/** Ricomincia da un cielo pulito. */
void tela_pulisci(Tela *t);
/** Un granello di luce: x, y, r in virgola fissa, a da 0 a 255. */
void luce(Tela *t, Tinta c, fis x, fis y, fis r, int a);
/** Un alone largo, sfumato. */
void nebbia(Tela *t, Tinta c, fis x, fis y, fis r, int a);
/** Un raggio sottile, orizzontale o verticale. */
void raggio(Tela *t, Tinta c, fis x, fis y, fis lungo, fis spesso, int a, bool verticale);

/** Quanto è larga una scritta, in punti. */
int larga(Carattere f, const char *s);
/** Scrive su una riga; y è la linea di base. Restituisce la x dove finisce. */
int scrivi(Tela *t, Carattere f, const char *s, int x, int y, Inchiostro ink, Lato lato, int a);
/** Scrive andando a capo dentro `max` punti; restituisce la y della riga dopo. */
int scrivi_righe(Tela *t, Carattere f, const char *s, int x, int y, int max, int passo, Inchiostro ink, Lato lato, int a);
/** Quante righe prende. */
int conta_righe(Carattere f, const char *s, int max);

/** Quello che manca dopo tela_pulisci: da chiamare quando la pagina ha finito di disegnare, prima delle strisce. */
void tela_pronta(Tela *t);
/** Una striscia di `alto` righe da y: RGB565 con i due byte già scambiati, come li vuole lo schermo. `appoggio`: LARGO * alto parole. */
void tela_striscia(const Tela *t, int y, int alto, uint16_t *dove, uint32_t *appoggio);
