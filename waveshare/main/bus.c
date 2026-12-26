#include "pezzi.h"
#include "piedini.h"
#include "freertos/task.h"

static i2c_master_bus_handle_t filo;

bool bus_avvia(void) {
  const i2c_master_bus_config_t c = {.i2c_port = I2C_NUM_0, .sda_io_num = PIN_SDA, .scl_io_num = PIN_SCL, .clk_source = I2C_CLK_SRC_DEFAULT,
                                     .glitch_ignore_cnt = 7, .flags.enable_internal_pullup = true};
  return i2c_new_master_bus(&c, &filo) == ESP_OK;
}

i2c_master_bus_handle_t bus_filo(void) { return filo; }

i2c_master_dev_handle_t bus_chip(uint8_t indirizzo) {
  const i2c_device_config_t c = {.dev_addr_length = I2C_ADDR_BIT_LEN_7, .device_address = indirizzo, .scl_speed_hz = I2C_HZ};
  i2c_master_dev_handle_t chip = NULL;
  // Appena accesi o riavviati non rispondono subito: il touch può metterci 300 ms
  for (int prova = 0; filo && !chip && prova < 10; prova++) {
    if (i2c_master_probe(filo, indirizzo, 50) == ESP_OK) i2c_master_bus_add_device(filo, &c, &chip);
    else vTaskDelay(pdMS_TO_TICKS(30));
  }
  return chip;
}

bool bus_leggi(i2c_master_dev_handle_t chip, uint8_t registro, uint8_t *dati, size_t quanti) {
  return chip && i2c_master_transmit_receive(chip, &registro, 1, dati, quanti, 50) == ESP_OK;
}

bool bus_scrivi(i2c_master_dev_handle_t chip, const uint8_t *dati, size_t quanti) {
  return chip && i2c_master_transmit(chip, dati, quanti, 50) == ESP_OK;
}
