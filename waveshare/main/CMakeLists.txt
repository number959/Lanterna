idf_component_register(
  SRCS main.c bus.c espansore.c schermo.c tocco.c energia.c orologio.c altoparlante.c radio.c
  PRIV_REQUIRES nucleo esp_driver_i2c esp_driver_i2s esp_driver_spi esp_lcd esp_wifi nvs_flash esp_timer)
