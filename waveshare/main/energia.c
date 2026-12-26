#include "pezzi.h"
#include "piedini.h"

// AXP2101. Si scrive solo la carica, uguale al programma di fabbrica (bsp_power_init in examples/factory): 200 mA e 4,1 V, per una batteria
// da 500 mAh. Se no, dopo che la batteria si è staccata o scaricata del tutto, varrebbero i valori di serie del chip, che il foglio dati non
// pubblica. Le altre tensioni, che danno corrente alla scheda, non si toccano.
// Registri da XPowersLib: 0x00 bit 3 batteria presente, 0x01 bit 7-5 = 1 in carica, 0xA4 percentuale, 0x62 corrente e 0x64 tensione di carica.
static i2c_master_dev_handle_t chip;

/** Cambia solo i bit della maschera. */
static void cambia(uint8_t registro, uint8_t maschera, uint8_t v) {
  uint8_t prima;
  if (bus_leggi(chip, registro, &prima, 1)) bus_scrivi(chip, (uint8_t[]){registro, (prima & ~maschera) | v}, 2);
}

bool energia_avvia(void) {
  if (!(chip = bus_chip(CHIP_ENERGIA))) return false;
  cambia(0x62, 0x1F, 8); // 200 mA
  cambia(0x64, 0x07, 2); // 4,1 V
  return true;
}

void energia_leggi(Scheda *s) {
  uint8_t stato[2], quanta;
  const bool c_e = bus_leggi(chip, 0x00, stato, 2) && stato[0] & 1 << 3;
  s->carica = c_e && stato[1] >> 5 == 1;
  s->batteria = c_e && bus_leggi(chip, 0xA4, &quanta, 1) && quanta <= 100 ? quanta : -1;
}
