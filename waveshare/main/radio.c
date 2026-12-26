#include "pezzi.h"
#include "esp_event.h"
#include "esp_wifi.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "nvs_flash.h"

// La radio ascolta e basta. Qui dentro non c'è nessuna funzione che trasmette, che cerca reti chiamandole o che si collega:
// waveshare/prove/solo_ascolto.sh ferma la build se ne compare una.
static Aria *aria;
static SemaphoreHandle_t lucchetto;
static QueueHandle_t coda;
static volatile ModoAscolto modo;
static volatile uint32_t sentite, perse;

// Gira nel compito del Wi-Fi: legge la trama, la mette in coda e torna.
static void riceve(void *pacchetto, wifi_promiscuous_pkt_type_t tipo) {
  const wifi_promiscuous_pkt_t *p = pacchetto;
  const wifi_pkt_rx_ctrl_t *r = &p->rx_ctrl;
  Trama t;
  (void)tipo; // sull'ESP32-C5 può non corrispondere alla trama (forum Espressif): il genere lo legge trama_leggi dal Frame Control
  if (r->rx_state) return; // diverso da zero: trama rovinata
  sentite++;
  // Gli ultimi 4 byte sono il controllo (FCS)
  if (trama_leggi(p->payload, (int)r->sig_len - 4, r->channel, r->rssi, r->noise_floor, &t) && xQueueSend(coda, &t, 0) != pdTRUE) perse++;
}

/** Aspetta una trama al massimo `ms`, consegna tutte quelle in coda e fa passare il tempo. `canale` è quello nuovo (indice in CANALI), -1 se
 *  non si è cambiato: si dice all'aria per ultimo, perché le trame in coda sono ancora di quello di prima. */
static void consegna(uint32_t ms, int canale) {
  Trama t;
  BaseType_t c_e = xQueueReceive(coda, &t, pdMS_TO_TICKS(ms));
  xSemaphoreTake(lucchetto, portMAX_DELAY);
  for (; c_e; c_e = xQueueReceive(coda, &t, 0)) aria_trama(aria, &t, adesso());
  if (canale < 0) aria_tempo(aria, adesso());
  else aria_canale(aria, canale, adesso());
  xSemaphoreGive(lucchetto);
}

static void ascolta(void *x) {
  static Turni turni;
  turni_avvia(&turni);
  bool acceso = false;
  for (;;) {
    const ModoAscolto m = modo;
    if (acceso != (m != ASCOLTO_FERMO)) {
      acceso = !acceso;
      esp_wifi_set_promiscuous(acceso);
    }
    if (!acceso) {
      consegna(50, -1);
      continue;
    }
    xSemaphoreTake(lucchetto, portMAX_DELAY);
    const Turno turno = turni_prossimo(&turni, m, aria);
    xSemaphoreGive(lucchetto);
    if (esp_wifi_set_channel(CANALI[turno.indice], WIFI_SECOND_CHAN_NONE) != ESP_OK) {
      turni_muto(&turni, turno.indice);
      vTaskDelay(1); // se li rifiutasse tutti, il disegno deve comunque andare avanti
      continue;
    }
    consegna(0, turno.indice);
    const uint32_t da = adesso();
    for (uint32_t passati = 0; passati < turno.ms && modo == m; passati = adesso() - da) consegna(minimo(turno.ms - passati, 50), -1);
  }
}

bool radio_avvia(Aria *a, SemaphoreHandle_t l) {
  aria = a;
  lucchetto = l;
  coda = xQueueCreate(32, sizeof(Trama)); // il disegno può tenere il lucchetto per una ventina di millisecondi
  const wifi_init_config_t c = WIFI_INIT_CONFIG_DEFAULT();
  const wifi_promiscuous_filter_t solo_gestione = {.filter_mask = WIFI_PROMIS_FILTER_MASK_MGMT};
  if (nvs_flash_init() != ESP_OK && (nvs_flash_erase() != ESP_OK || nvs_flash_init() != ESP_OK)) return false; // qui c'è solo la calibrazione
  if (!coda || esp_event_loop_create_default() != ESP_OK || esp_wifi_init(&c) != ESP_OK || esp_wifi_set_storage(WIFI_STORAGE_RAM) != ESP_OK ||
      esp_wifi_set_mode(WIFI_MODE_NULL) != ESP_OK || esp_wifi_start() != ESP_OK || esp_wifi_set_country_code("IT", false) != ESP_OK ||
      esp_wifi_set_band_mode(WIFI_BAND_MODE_AUTO) != ESP_OK || esp_wifi_set_promiscuous_filter(&solo_gestione) != ESP_OK ||
      esp_wifi_set_promiscuous_rx_cb(riceve) != ESP_OK) return false;
  esp_wifi_set_max_tx_power(8); // non si trasmette mai, ma se qualcosa partisse da solo sarebbe a 2 dBm, il minimo. Se non riesce si ascolta lo stesso
  return xTaskCreate(ascolta, "radio", 4096, NULL, 5, NULL) == pdPASS;
}

void radio_modo(ModoAscolto m) { modo = m; }

void radio_conti(uint32_t *s, uint32_t *p) {
  *s = sentite;
  *p = perse;
}
