#include "pezzi.h"
#include "piedini.h"
#include "suono.h"
#include "driver/i2s_std.h"
#include "esp_codec_dev.h"
#include "esp_codec_dev_defaults.h"
#include "freertos/task.h"

// ES8311 e altoparlante, solo in uscita: il microfono resta spento. Impostazioni da bsp_audio_init e bsp_audio_codec_init (01_lvgl_demo).
// L'amplificatore è su EXIO5: si accende solo per la musica dell'accensione e quando si ascolta il segnale, così la scheda non soffia e la batteria dura.
enum { PEZZO = SUONO_HZ / 50, CODA_MS = 1600 }; // 20 ms alla volta; l'ultima nota si spegne in un secondo e mezzo

static esp_codec_dev_handle_t voce;
static TaskHandle_t chi_suona;
static volatile bool acceso, musica;
static volatile fis forza = NIENTE;

static void suona(void *x) {
  static int16_t pcm[PEZZO];
  static Suono s;
  suono_avvia(&s);
  uint32_t ultimo = 0;
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    if (!acceso && !musica) continue; // un avviso vecchio, arrivato mentre si suonava ancora: niente amplificatore per un attimo
    espansore_amplificatore(true);
    do {
      suono_riempi(&s, pcm, PEZZO, forza, acceso, musica);
      if (acceso || s.volume) ultimo = adesso();
      esp_codec_dev_write(voce, pcm, sizeof pcm); // aspetta che ci sia posto: è lei a dare il tempo
    } while (adesso() - ultimo < CODA_MS);
    espansore_amplificatore(false);
  }
}

bool altoparlante_avvia(void) {
  i2s_chan_handle_t uscita;
  i2s_chan_config_t canale = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  canale.auto_clear = true;
  const i2s_std_config_t fili = {
    .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(SUONO_HZ),
    .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO),
    .gpio_cfg = {.mclk = I2S_GPIO_UNUSED, .bclk = PIN_I2S_BCLK, .ws = PIN_I2S_WS, .dout = PIN_I2S_DATI, .din = I2S_GPIO_UNUSED},
  };
  if (!bus_filo() || i2c_master_probe(bus_filo(), CHIP_AUDIO, 50) != ESP_OK) return false;
  if (i2s_new_channel(&canale, &uscita, NULL) != ESP_OK || i2s_channel_init_std_mode(uscita, &fili) != ESP_OK || i2s_channel_enable(uscita) != ESP_OK) return false;

  audio_codec_i2s_cfg_t dati = {.port = I2S_NUM_0, .tx_handle = uscita};
  audio_codec_i2c_cfg_t comandi = {.port = I2C_NUM_0, .addr = CHIP_AUDIO << 1, .bus_handle = bus_filo()}; // qui l'indirizzo è a 8 bit
  es8311_codec_cfg_t chip = {.ctrl_if = audio_codec_new_i2c_ctrl(&comandi), .gpio_if = audio_codec_new_gpio(), .codec_mode = ESP_CODEC_DEV_WORK_MODE_DAC,
                             .pa_pin = -1, .use_mclk = false, .hw_gain = {.pa_voltage = 5.0, .codec_dac_voltage = 3.3}};
  esp_codec_dev_cfg_t tutto = {.dev_type = ESP_CODEC_DEV_TYPE_OUT, .codec_if = es8311_codec_new(&chip), .data_if = audio_codec_new_i2s_data(&dati)};
  if (!tutto.codec_if || !tutto.data_if || !(voce = esp_codec_dev_new(&tutto))) return false;
  esp_codec_dev_sample_info_t formato = {.bits_per_sample = 16, .channel = 1, .sample_rate = SUONO_HZ};
  if (esp_codec_dev_open(voce, &formato) != ESP_CODEC_DEV_OK || esp_codec_dev_set_out_vol(voce, 80) != ESP_CODEC_DEV_OK) return false;
  return xTaskCreate(suona, "suono", 3072, NULL, 6, &chi_suona) == pdPASS;
}

void altoparlante(bool ora, bool apertura, fis segnale) {
  const bool parte = (ora && !acceso) || (apertura && !musica);
  forza = segnale;
  acceso = ora;
  musica = apertura;
  if (chi_suona && parte) xTaskNotifyGive(chi_suona);
}
