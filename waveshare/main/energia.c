#include "pezzi.h"
#include "piedini.h"

// AXP2101, SOLO in lettura: tensioni e carica restano come le ha impostate il costruttore.
// Registri da XPowersLib (07_AXP2101): 0x00 bit 3 batteria presente, 0x01 bit 7-5 = 1 in carica, 0xA4 percentuale.
static i2c_master_dev_handle_t chip;

bool energia_avvia(void) { return (chip = bus_chip(CHIP_ENERGIA)); }

void energia_leggi(Scheda *s) {
  uint8_t stato[2], quanta;
  const bool c_e = bus_leggi(chip, 0x00, stato, 2) && stato[0] & 1 << 3;
  s->carica = c_e && stato[1] >> 5 == 1;
  s->batteria = c_e && bus_leggi(chip, 0xA4, &quanta, 1) && quanta <= 100 ? quanta : -1;
}
