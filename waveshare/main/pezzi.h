#pragma once
#include "app.h"
#include "driver/i2c_master.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"

// I pezzi della scheda, un file ciascuno. Le funzioni «avvia» dicono se il pezzo risponde: se no, l'app va avanti senza.

static inline uint32_t adesso(void) { return (uint32_t)(esp_timer_get_time() / 1000); }

bool bus_avvia(void);
/** Il chip a quell'indirizzo, o NULL se non risponde. */
i2c_master_dev_handle_t bus_chip(uint8_t indirizzo);
i2c_master_bus_handle_t bus_filo(void);
bool bus_leggi(i2c_master_dev_handle_t chip, uint8_t registro, uint8_t *dati, size_t quanti);
/** Il primo byte è il registro. */
bool bus_scrivi(i2c_master_dev_handle_t chip, const uint8_t *dati, size_t quanti);

/** Riavvia schermo e touch, a luce spenta. */
bool espansore_avvia(void);
void espansore_luce(uint8_t quanta); // 0..255
void espansore_amplificatore(bool acceso);

bool schermo_avvia(void);
/** Una striscia libera da riempire: LARGO * STRISCIA punti. Se vanno via tutte e due aspetta. */
uint16_t *schermo_striscia(void);
/** La manda allo schermo e torna subito. */
void schermo_manda(int y, int alto, const uint16_t *punti);

bool tocco_avvia(void);
/** Vero se c'è un dito. */
bool tocco_leggi(int *x, int *y);

bool energia_avvia(void);
void energia_leggi(Scheda *s);

bool orologio_avvia(void);
/** Minuti dalla mezzanotte, -1 se nessuno l'ha regolato. */
int orologio_minuti(void);
bool orologio_regola(int minuti);
/** Legge la seriale USB: «ora AAAA-MM-GG HH:MM:SS» regola l'orologio. */
void orologio_seriale(void);

bool altoparlante_avvia(void);
/** `ascolta`: le note del segnale (in dBm, virgola fissa). `musica`: quella dell'accensione, finché nessuno tocca. */
void altoparlante(bool ascolta, bool musica, fis segnale);

/** `lucchetto` protegge `aria`. */
bool radio_avvia(Aria *aria, SemaphoreHandle_t lucchetto);
void radio_modo(ModoAscolto modo);
/** Trame sentite e trame perse dalla coda, da quando si è acceso. */
void radio_conti(uint32_t *sentite, uint32_t *perse);
