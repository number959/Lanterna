#pragma once
#include <stdbool.h>
#include <stdint.h>

// Conti a virgola fissa: l'ESP32-C5 non ha il calcolo in virgola mobile, e qui se ne fanno migliaia a ogni immagine.
// Niente ESP-IDF nella cartella nucleo: lo stesso codice gira sulla scheda, nelle prove con gcc e nella pagina di prova.

/** Virgola fissa: 1 = 256. Punti dello schermo, dBm e percentuali. */
typedef int32_t fis;
#define FIS(v) ((fis)((v) * 256))
#define INTERO(v) (((v) + 128) >> 8)

/** Angoli: un giro intero = 65536, quindi il giro si chiude da solo. */
typedef uint16_t ang;
#define GIRO 65536
#define GRADI(g) ((ang)((int32_t)((g) * 65536.0 / 360.0)))

static inline int32_t minimo(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t massimo(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t tra(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }

/** a*b con b in virgola fissa. */
static inline fis per(int32_t a, fis b) { return (fis)(((int64_t)a * b) >> 8); }
/** Da a a b, con k tra 0 e 256. */
static inline fis mescola(fis a, fis b, int32_t k) { return a + (((b - a) * k) >> 8); }
/** Porta v dall'intervallo a..b a c..d, senza uscirne. */
fis mappa(fis v, fis a, fis b, fis c, fis d);
/** Morbida: 0..256 in 0..256, parte e arriva piano. */
int32_t morbida(int32_t k);

/** Seno e coseno: da -16384 a 16384. */
int32_t seno(ang a);
static inline int32_t coseno(ang a) { return seno((ang)(a + GIRO / 4)); }
/** Arcotangente di y/x, come angolo. */
ang direzione(int32_t y, int32_t x);
uint32_t radice(uint32_t v);

/** Un numero a caso, sempre lo stesso per lo stesso i: 0..65535. */
static inline uint32_t caso(uint32_t i) {
  i = (i + 0x9E3779B9u) * 0x85EBCA6Bu;
  i ^= i >> 13;
  i *= 0xC2B2AE35u;
  return (i ^ (i >> 16)) & 0xFFFF;
}
/** Un'onda che va e viene a caso, dolce: x in virgola fissa, risultato 0..65535. */
uint32_t onda(fis x);
