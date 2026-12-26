#pragma once
#include <stdint.h>
// Fatto da waveshare/caratteri/genera.py: non si scrive a mano. Inter e Saira, licenza SIL Open Font License 1.1.
typedef enum { PICCOLO, TESTO, CORPO, FORTE, FORTE_18, TITOLO, GRANDE, NUMERO, CARATTERI } Carattere;
typedef struct { uint32_t da; uint8_t w, h; int8_t x, y; uint16_t avanza; } Glifo; // avanza in sedicesimi di punto
typedef struct { uint8_t a, b; int8_t k; } Coppia;                                  // sedicesimi di punto
typedef struct { uint16_t glifi; uint8_t fasi, px; int16_t ombra; uint16_t coppie, n_coppie; } Taglio;
enum { SEGNI = 196 };
extern const Taglio TAGLI[CARATTERI];
extern const Glifo GLIFI[];
extern const Coppia COPPIE[];
extern const uint8_t PUNTI[];
extern const uint16_t CODICI[SEGNI]; // in ordine: il posto di un codice Unicode è l'indice del segno
