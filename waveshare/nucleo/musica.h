#pragma once
#include <stdint.h>
// Fatto da scripts/musica/scheda.py: non si scrive a mano. Da «Artemis» di Scott Buckley, CC BY 4.0, www.scottbuckley.com.au:
// tagliata, sfumata, a un canale e 16 kHz.
enum { MUSICA_CAMPIONI = 180400, MUSICA_ACCENDE_MS = 1900 }; // a 16 kHz; quando fiorisce l'accordo si accende la stella
extern const int16_t MUSICA[MUSICA_CAMPIONI];
