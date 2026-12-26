#include "pezzi.h"
#include "piedini.h"
#include "freertos/task.h"

// Il CH32V006, un piccolo processore che Waveshare usa per dare altre linee alla scheda. Registri da io_extension.h (06_exio); passi e
// tempi da bsp_io_expander_init (01_lvgl_demo). Quel pacchetto mette in uscita anche le linee delle interruzioni, che però sono uscite di
// altri chip: qui, come in 06_exio, restano in ingresso. Un byte solo per registro: le linee 8-15, quelle del connettore, non si toccano.
enum { DIREZIONE = 0x02, USCITE = 0x03, PWM = 0x05 };

static i2c_master_dev_handle_t chip;
static uint8_t uscite;

static bool registro(uint8_t quale, uint8_t v) { return bus_scrivi(chip, (uint8_t[]){quale, v}, 2); }

static bool linee(uint8_t quali, bool alte) {
  uscite = alte ? uscite | quali : uscite & ~quali;
  return registro(USCITE, uscite);
}

bool espansore_avvia(void) {
  chip = bus_chip(CHIP_ESPANSORE);
  // Nella direzione 1 vuol dire uscita
  if (!registro(PWM, 0) || !linee(0xFF, false) || !registro(DIREZIONE, LINEE_RIAVVIO | LINEA_AMPLIFICATORE) || !linee(LINEE_RIAVVIO, true)) return false;
  vTaskDelay(pdMS_TO_TICKS(50));
  if (!linee(LINEE_RIAVVIO, false)) return false;
  vTaskDelay(pdMS_TO_TICKS(50));
  if (!linee(LINEE_RIAVVIO, true)) return false;
  vTaskDelay(pdMS_TO_TICKS(100));
  return true;
}

void espansore_luce(uint8_t quanta) { registro(PWM, quanta); }

void espansore_amplificatore(bool acceso) { linee(LINEA_AMPLIFICATORE, acceso); }
