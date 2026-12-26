#include "pezzi.h"
#include "piedini.h"

// FT6336. Registri da esp_lcd_touch_ft6336.c (01_lvgl_demo), che dà le coordinate dirette: x 0..319, y 0..479, senza scambi né specchi.
static i2c_master_dev_handle_t chip;

bool tocco_avvia(void) { return (chip = bus_chip(CHIP_TOCCO)); }

bool tocco_leggi(int *x, int *y) {
  uint8_t r[5]; // quante dita, poi x e y del primo
  if (!bus_leggi(chip, 0x02, r, sizeof r)) return false;
  const int dita = r[0] & 0x0F;
  if (dita < 1 || dita > 2) return false; // ne sente due al massimo: altri numeri sono rumore dell'accensione
  *x = minimo((r[1] & 0x0F) << 8 | r[2], LARGO - 1);
  *y = minimo((r[3] & 0x0F) << 8 | r[4], ALTO - 1);
  return true;
}
