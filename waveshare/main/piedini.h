#pragma once
// I numeri della scheda Waveshare ESP32-C5-Touch-LCD-3.5, tutti qui.
// Fonte: repository waveshareteam/ESP32-C5-Touch-LCD-3.5, examples/esp-idf/01_lvgl_demo/components/waveshare__esp32_c5_touch_lcd_3_5,
// file include/bsp/esp32_c5_touch_lcd_3_5.h; dove è diversa, sta accanto al numero.
enum {
  // I2C: un filo solo per tutti i chip
  PIN_SDA = 27, PIN_SCL = 26, I2C_HZ = 400000,
  // Schermo ST7796 su SPI
  PIN_LCD_CLOCK = 6, PIN_LCD_DATI = 7, PIN_LCD_DC = 5, PIN_LCD_CS = 8, LCD_HZ = 60000000,
  // Audio su I2S, senza MCLK
  PIN_I2S_BCLK = 23, PIN_I2S_WS = 10, PIN_I2S_DATI = 25,

  // Indirizzi I2C a 7 bit
  CHIP_ESPANSORE = 0x24,  // CH32V006: examples/esp-idf/06_exio/components/io_extension/io_extension.h
  CHIP_TOCCO = 0x38,      // FT6336: 01_lvgl_demo/components/esp_lcd_touch_ft6336
  CHIP_ENERGIA = 0x34,    // AXP2101: examples/esp-idf/07_AXP2101/main/main.cpp
  CHIP_OROLOGIO = 0x51,   // PCF85063A: componente waveshare/pcf85063a 1.1.1
  CHIP_AUDIO = 0x18,      // ES8311: componente espressif/esp_codec_dev 1.5.11

  // Linee dell'espansore (bsp_io_expander_init e schema elettrico). Le altre: 2, 3 e 4 le interruzioni di sensore di moto, AXP2101 e
  // orologio, 6 il tasto PWR, 7 la telecamera, 8-15 il connettore.
  LINEE_RIAVVIO = 1 << 0 | 1 << 1, // schermo e touch, sempre insieme
  LINEA_AMPLIFICATORE = 1 << 5,
};
