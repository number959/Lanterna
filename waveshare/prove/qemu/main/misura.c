// Quanto costa un'immagine. Lo stesso disegno gira su un ESP32-C3 simulato (RISC-V a 32 bit senza virgola mobile, come il C5 della scheda)
// e con gcc: sul primo si contano le istruzioni e la pila, e le impronte delle immagini devono essere uguali. Si lancia con misura.sh.
#include "app.h"
#include "finta.h"
#include <stdio.h>
#include <string.h>

#ifdef ESP_PLATFORM
#include "esp_cpu.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
static uint32_t conta(void) { return esp_cpu_get_cycle_count(); }
#else
static uint32_t conta(void) { return 0; }
#endif

typedef struct { uint32_t app, pronta, strisce, impronta; } Costo;
static Tela tela;
static Aria aria;
static App app;
static Finta finta;
static Turni turni;
static uint16_t punti[LARGO * STRISCIA];
static uint32_t appoggio[LARGO * STRISCIA], ora;

static uint32_t crc32(uint32_t c, const void *dati, size_t n) {
  for (const uint8_t *p = dati; n--; p++) {
    c ^= *p;
    for (int i = 0; i < 8; i++) c = c >> 1 ^ (c & 1 ? 0xEDB88320u : 0);
  }
  return c;
}

static void riceve(void *chi, const uint8_t *dati, int lungo, int canale, int rssi, int rumore) {
  Trama t;
  (void)chi;
  if (trama_leggi(dati, lungo, canale, rssi, rumore, &t)) aria_trama(&aria, &t, ora);
}

/** Fa passare il tempo come sulla scheda: i turni della radio, le trame, i passi dell'aria. */
static void passa(uint32_t ms) {
  static Turno turno;
  static uint32_t fine;
  for (const uint32_t arrivo = ora + ms; ora < arrivo;) {
    ora += 10;
    if (ora >= fine) {
      turno = turni_prossimo(&turni, ASCOLTO_SEGUE, &aria);
      aria_canale(&aria, turno.indice, ora);
      fine = ora + turno.ms;
    }
    finta_passa(&finta, ora, CANALI[turno.indice], riceve, NULL);
    aria_tempo(&aria, ora);
  }
}

static Costo immagine(void) {
  static const Scheda scheda = {.batteria = 78, .minuti = 615, .audio = true};
  Costo c = {.impronta = ~0u};
  const uint32_t a = conta();
  app_disegna(&app, &aria, &scheda, &tela, ora);
  const uint32_t b = conta();
  tela_pronta(&tela);
  c.app = b - a;
  c.pronta = conta() - b;
  for (int y = 0; y < ALTO; y += STRISCIA) {
    const uint32_t da = conta();
    tela_striscia(&tela, y, STRISCIA, punti, appoggio);
    c.strisce += conta() - da;
    c.impronta = crc32(c.impronta, punti, sizeof punti);
  }
  return c;
}

static void riga(const char *nome, Costo c) {
  printf("%-9s %08lx  luci %4u grandi %3u scritte %2u perse %u  app %8lu  pronta %7lu  strisce %8lu  tutto %8lu\n", nome, (unsigned long)~c.impronta & 0xFFFFFFFFul,
         tela.n_luci, tela.n_grandi, tela.n_scritte, tela.perse, (unsigned long)c.app, (unsigned long)c.pronta, (unsigned long)c.strisce, (unsigned long)(c.app + c.pronta + c.strisce));
}

static void misura(void) {
  static const struct { Pagina p; const char *nome; } TUTTE[] = {{PAGINA_AVVIO, "avvio"}, {PAGINA_PERMESSO, "permesso"}, {PAGINA_SCELTA, "scelta"}, {PAGINA_STELLA, "stella"},
    {PAGINA_ORBITA, "orbita"}, {PAGINA_ARCO, "arco"}, {PAGINA_RUMORE, "rumore"}, {PAGINA_SCIA, "scia"}, {PAGINA_STANZE, "stanze"}, {PAGINA_ORA, "ora"}};
#ifdef ESP_PLATFORM
  const uint32_t da = conta();
  __asm__ volatile("li t0, 1000000\n1: addi t0, t0, -1\nbnez t0, 1b" ::: "t0");
  printf("taratura: due milioni di istruzioni valgono %lu\n", (unsigned long)(conta() - da));
#endif
  finta_avvia(&finta, 1);
  aria_avvia(&aria, ora);
  turni_avvia(&turni);
  app_avvia(&app, ora);
  passa(6000);
  aria_segui(&aria, "Casa 5G", 5, ora);
  passa(50000); // la scia dei 40 secondi è piena
  app.n_stanze = STANZE_MAX;
  for (int i = 0; i < STANZE_MAX; i++) {
    app.stanze[i].nome = (int8_t)i;
    app.stanze[i].numero = 1;
    app.stanze[i].segnale = (int16_t)((-48 - 3 * i) * 16);
    app.stanze[i].dove = (ang)(i * GIRO / STANZE_MAX);
  }
  for (unsigned i = 0; i < sizeof TUTTE / sizeof *TUTTE; i++) {
    app.pagina = TUTTE[i].p;
    app.da = ora;
    for (int j = 0; j < 3; j++) { // la stella arriva al suo posto e la pagina finisce di apparire
      passa(200);
      immagine();
    }
    passa(50);
    riga(TUTTE[i].nome, immagine());
  }
  tela_pulisci(&tela);
  tela_pronta(&tela);
}

#ifdef ESP_PLATFORM
void app_main(void) {
  misura();
  printf("pila usata: %u byte\nFINE\n", (unsigned)(CONFIG_ESP_MAIN_TASK_STACK_SIZE - uxTaskGetStackHighWaterMark(NULL)));
  fflush(stdout);
  esp_restart(); // QEMU parte con -no-reboot: qui si chiude
}
#else
int main(void) {
  misura();
  puts("FINE");
}
#endif
