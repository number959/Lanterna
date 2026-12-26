#include "pezzi.h"
#include "piedini.h"
#include "driver/spi_master.h"
#include "esp_attr.h"
#include "esp_lcd_panel_io.h"
#include "freertos/task.h"

// ST7796 in verticale, 320 x 480, RGB565. Una striscia parte da sola (DMA) mentre si prepara l'altra.
// Comandi copiati da espressif/esp_lcd_st7796 1.0.0, il driver del pacchetto Waveshare per questa scheda (Apache 2.0, Espressif Systems).
// Se all'accensione a freddo restasse bianco o nero: il primo programma di fabbrica riavviava una volta la scheda dopo aver aperto l'SPI
// (CONFIG_BSP_LCD_POWERON_RESTART in examples/factory). Waveshare oggi lo tiene spento, e qui non c'è.
static const uint8_t AVVIO[] = { // comando, quanti dati, dati
  0x36, 1, 0x48,  // specchio orizzontale e ordine BGR, come bsp_display_new
  0x3A, 1, 0x55,  // 16 bit per punto
  0xF0, 1, 0xC3,
  0xF0, 1, 0x96,
  0xB4, 1, 0x01,
  0xB7, 1, 0xC6,
  0xE8, 8, 0x40, 0x8A, 0x00, 0x00, 0x29, 0x19, 0xA5, 0x33,
  0xC1, 1, 0x06,
  0xC2, 1, 0xA7,
  0xC5, 1, 0x18,
  0xE0, 14, 0xF0, 0x09, 0x0B, 0x06, 0x04, 0x15, 0x2F, 0x54, 0x42, 0x3C, 0x17, 0x14, 0x18, 0x1B,
  0xE1, 14, 0xF0, 0x09, 0x0B, 0x06, 0x04, 0x03, 0x2D, 0x43, 0x42, 0x3B, 0x16, 0x14, 0x17, 0x1B,
  0xF0, 1, 0x3C,
  0xF0, 1, 0x69,
  0x21, 0,        // colori invertiti: il pannello è IPS
  0x2A, 4, 0, 0, (LARGO - 1) >> 8, (LARGO - 1) & 0xFF, // sempre tutta la larghezza
  0x29, 0,        // acceso
};

static esp_lcd_panel_io_handle_t io;
static SemaphoreHandle_t libere;
WORD_ALIGNED_ATTR static uint16_t strisce[2][LARGO * STRISCIA];

static IRAM_ATTR bool partita(esp_lcd_panel_io_handle_t chi, esp_lcd_panel_io_event_data_t *che, void *x) {
  BaseType_t sveglia = pdFALSE;
  xSemaphoreGiveFromISR(libere, &sveglia);
  return sveglia;
}

bool schermo_avvia(void) {
  libere = xSemaphoreCreateCounting(2, 2);
  const spi_bus_config_t fili = {.sclk_io_num = PIN_LCD_CLOCK, .mosi_io_num = PIN_LCD_DATI, .miso_io_num = -1, .quadwp_io_num = -1,
                                 .quadhd_io_num = -1, .max_transfer_sz = sizeof strisce[0]};
  // Con 60 MHz richiesti l'ESP32-C5 dà 160 / 3 = 53,3 MHz: un'immagine intera ci mette 46 ms.
  const esp_lcd_panel_io_spi_config_t c = {.cs_gpio_num = PIN_LCD_CS, .dc_gpio_num = PIN_LCD_DC, .spi_mode = 0, .pclk_hz = LCD_HZ,
                                           .trans_queue_depth = 2, .on_color_trans_done = partita, .lcd_cmd_bits = 8, .lcd_param_bits = 8};
  if (!libere || spi_bus_initialize(SPI2_HOST, &fili, SPI_DMA_CH_AUTO) != ESP_OK || esp_lcd_new_panel_io_spi(SPI2_HOST, &c, &io) != ESP_OK) return false;
  esp_lcd_panel_io_tx_param(io, 0x01, NULL, 0); // riavvio
  vTaskDelay(pdMS_TO_TICKS(20));
  esp_lcd_panel_io_tx_param(io, 0x11, NULL, 0); // sveglia
  vTaskDelay(pdMS_TO_TICKS(100));
  for (const uint8_t *p = AVVIO; p < AVVIO + sizeof AVVIO; p += 2 + p[1]) esp_lcd_panel_io_tx_param(io, p[0], p + 2, p[1]);
  return true;
}

uint16_t *schermo_striscia(void) {
  static int quale;
  if (io) xSemaphoreTake(libere, portMAX_DELAY);
  return strisce[quale ^= 1];
}

void schermo_manda(int y, int alto, const uint16_t *punti) {
  if (!io) return;
  const int fine = y + alto - 1;
  esp_lcd_panel_io_tx_param(io, 0x2B, (uint8_t[]){y >> 8, y & 0xFF, fine >> 8, fine & 0xFF}, 4);
  if (esp_lcd_panel_io_tx_color(io, 0x2C, punti, LARGO * alto * sizeof *punti) != ESP_OK) xSemaphoreGive(libere);
}
