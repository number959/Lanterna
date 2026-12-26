#pragma once
#include <stdint.h>
// Fatto da waveshare/caratteri/luci.py: non si scrive a mano. La stella viene dai master del marchio STARNET.
enum { GRANO_LATO = 6, GRANO_RAGGI = 8, STELLA_GRANI = 1500, CIELO_GRANI = 230 };
extern const int16_t SENI[257];                                   // un quarto di giro, 16384 = 1
extern const uint32_t LUCE[7][256];                               // colore di una luce, per distanza al quadrato
extern const uint8_t GRANI[GRANO_RAGGI][16][GRANO_LATO * GRANO_LATO]; // raggio 0,5 + n/4 punti; posizione y*4+x in quarti
extern const uint8_t NEBBIA[256];                                 // forza di una nebbia, per distanza al quadrato
extern const uint32_t CIELO[2501];
extern const struct Granello { int16_t x, y; uint8_t r, a, c, libero; } CIELO_POLVERE[CIELO_GRANI];
extern const struct { int8_t x, y; uint8_t c; } STELLA[STELLA_GRANI]; // -127..127: il raggio della stella
