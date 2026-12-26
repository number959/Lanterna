// Quanto costa un'immagine. La stessa passeggiata, con l'aria finta, gira su un ESP32-C3 simulato (RISC-V a 32 bit senza virgola mobile,
// la famiglia del C5) e con gcc: sul primo si contano le istruzioni, e le impronte delle immagini devono essere uguali. Si lancia con misura.sh.
#include "catena.h"
#include <stdio.h>

#ifdef ESP_PLATFORM
#include "esp_cpu.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#define ISTRUZIONI(cicli) ((unsigned long)((uint64_t)(cicli) * 25 / 4)) // QEMU: un'istruzione dura 1 ns e il contatore va a 160 MHz
static uint32_t conta(void) { return esp_cpu_get_cycle_count(); }
#else
#define ISTRUZIONI(cicli) ((unsigned long)(cicli))
static uint32_t conta(void) { return 0; }
#endif

enum { IMMAGINI = 20 };
typedef struct { uint32_t app, app_cara, pronta, strisce, cara, impronta; } Costo; // cara: quella che è costata di più
static Catena c;
static uint16_t punti[LARGO * STRISCIA];
static uint32_t appoggio[LARGO * STRISCIA];

static uint32_t crc32(uint32_t crc, const void *dati, size_t n) {
  for (const uint8_t *p = dati; n--; p++) {
    crc ^= *p;
    for (int i = 0; i < 8; i++) crc = crc >> 1 ^ (crc & 1 ? 0xEDB88320u : 0);
  }
  return crc;
}

static uint32_t strisce(uint32_t *impronta) {
  uint32_t cicli = 0;
  for (int y = 0; y < ALTO; y += STRISCIA) {
    const uint32_t da = conta();
    tela_striscia(&c.tela, y, STRISCIA, punti, appoggio);
    cicli += conta() - da;
    if (impronta) *impronta = crc32(*impronta, punti, sizeof punti);
  }
  return cicli;
}

/** Le strisce con una lista sola: le altre due si svuotano, e poi tornano come prima. */
static uint32_t solo(bool grandi, bool luci, bool scritte) {
  const uint16_t g = c.tela.n_grandi, l = c.tela.n_luci, s = c.tela.n_scritte;
  if (!grandi) c.tela.n_grandi = 0;
  if (!luci) c.tela.n_luci = 0;
  if (!scritte) c.tela.n_scritte = 0;
  const uint32_t cicli = strisce(NULL);
  c.tela.n_grandi = g;
  c.tela.n_luci = l;
  c.tela.n_scritte = s;
  return cicli;
}

/** Il caso peggiore per aria_quadro e aria_reti: tutti i posti presi, sullo stesso canale, metà della rete che si segue e metà con nomi quasi uguali. */
static void aria_piena(void) {
  const uint8_t canale = c.app.q.canale;
  for (int i = 0; i < ARIA_RETI; i++) {
    Trama t = {.tipo = TRAMA_ANNUNCIO, .beacon = true, .bssid = {2, 0, 0, 0, 1, (uint8_t)i}, .canale = canale, .largo = 20, .centro = canale,
               .rssi = (int8_t)(-85 + i % 8), .rumore = -95, .intervallo = 100, .occupato = 30, .dispositivi = 5};
    strcpy(t.ssid, i % 2 ? c.aria.ssid : "Rete di prova 00");
    if (i % 2 == 0) { t.ssid[14] = (char)('0' + i / 10); t.ssid[15] = (char)('0' + i % 10); }
    aria_trama(&c.aria, &t, c.adesso);
  }
}

static void pagina(Pagina p, const char *nome, bool piena) {
  Costo k = {.impronta = ~0u};
  c.app.pagina = p;
  c.app.da = c.adesso;
  if (piena) aria_piena();
  for (int i = 0; i < 20; i++) catena_passo(&c, 100); // la stella arriva al suo posto e la pagina finisce di apparire
  for (int i = 0; i < IMMAGINI; i++) {
    catena_passo(&c, 450); // si cammina: il segnale cambia
    c.adesso += 50;
    const uint32_t a = conta();
    app_disegna(&c.app, &c.aria, &c.scheda, &c.tela, c.adesso);
    const uint32_t b = conta();
    tela_pronta(&c.tela);
    const uint32_t d = conta(), s = strisce(&k.impronta), tutto = d - a + s;
    k.app += b - a;
    if (b - a > k.app_cara) k.app_cara = b - a;
    k.pronta += d - b;
    k.strisce += s;
    if (tutto > k.cara) k.cara = tutto;
  }
  const uint32_t cielo = solo(false, false, false);
  printf("%-7s %08lx  luci %4u  grandi %3u  scritte %2u  perse %u | app %7lu (%7lu)  pronta %6lu  strisce %8lu  tutto %8lu  la piu' cara %8lu | cielo e punti %7lu  grandi %7lu  luci %7lu  scritte %7lu\n",
         nome, (unsigned long)(~k.impronta & 0xFFFFFFFF), c.tela.n_luci, c.tela.n_grandi, c.tela.n_scritte, c.tela.perse, ISTRUZIONI(k.app / IMMAGINI), ISTRUZIONI(k.app_cara),
         ISTRUZIONI(k.pronta / IMMAGINI), ISTRUZIONI(k.strisce / IMMAGINI), ISTRUZIONI((k.app + k.pronta + k.strisce) / IMMAGINI), ISTRUZIONI(k.cara), ISTRUZIONI(cielo),
         ISTRUZIONI(solo(true, false, false) - cielo), ISTRUZIONI(solo(false, true, false) - cielo), ISTRUZIONI(solo(false, false, true) - cielo));
}

static void misura(void) {
#ifdef ESP_PLATFORM
  const uint32_t da = conta();
  __asm__ volatile("li t0, 1000000\n1: addi t0, t0, -1\nbnez t0, 1b" ::: "t0");
  printf("taratura: due milioni di istruzioni, contate %lu\n", ISTRUZIONI(conta() - da));
#endif
  catena_avvia(&c, 1);
  c.app.pagina = PAGINA_SCELTA;
  for (int i = 0; i < 30; i++) catena_passo(&c, 200);
  pagina(PAGINA_SCELTA, "scelta", false);
  aria_segui(&c.aria, "Casa 5G", 5, c.adesso);
  c.app.pagina = PAGINA_STELLA;
  for (int i = 0; i < 250; i++) catena_passo(&c, 200); // 50 secondi: l'orbita e la scia sono piene
  static const struct { Pagina p; const char *nome; } ALTRE[] = {{PAGINA_STELLA, "stella"}, {PAGINA_ORBITA, "orbita"}, {PAGINA_ARCO, "arco"}, {PAGINA_RUMORE, "rumore"}, {PAGINA_SCIA, "scia"}, {PAGINA_SPIEGA, "spiega"}};
  c.app.torna = PAGINA_ARCO; // la spiegazione più lunga
  for (int i = 0; i < 6; i++) pagina(ALTRE[i].p, ALTRE[i].nome, false);
  printf("con 96 access point\n");
  for (int i = 0; i < 6; i++) pagina(ALTRE[i].p, ALTRE[i].nome, true);
  pagina(PAGINA_SCELTA, "scelta", true);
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
