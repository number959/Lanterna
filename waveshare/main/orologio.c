#include "pezzi.h"
#include "piedini.h"
#include <stdio.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

// PCF85063A, con l'ora locale. Registri dal componente waveshare/pcf85063a 1.1.1. Nell'anno qui si scrivono le ultime due cifre e non
// «anno - 1970» come fa quel driver: il chip conta i bisestili sui multipli di 4, e con 1970 cadrebbero negli anni sbagliati.
static i2c_master_dev_handle_t chip;

static int da_bcd(uint8_t v) { return (v >> 4) * 10 + (v & 15); }
static uint8_t in_bcd(int v) { return v / 10 << 4 | v % 10; }

bool orologio_avvia(void) {
  chip = bus_chip(CHIP_OROLOGIO);
  return bus_scrivi(chip, (uint8_t[]){0x00, 0x01}, 2); // va, 24 ore, quarzo da 12,5 pF: come il driver di Waveshare
}

int orologio_minuti(void) {
  uint8_t r[3]; // secondi, minuti, ore; il bit alto dei secondi dice che il quarzo si è fermato, quindi l'ora non vale
  if (!bus_leggi(chip, 0x04, r, 3) || r[0] & 0x80) return -1;
  const int m = da_bcd(r[2] & 0x3F) * 60 + da_bcd(r[1] & 0x7F);
  return m < 24 * 60 ? m : -1;
}

bool orologio_regola(int minuti) { // i secondi a zero tolgono anche il bit «fermo»
  return bus_scrivi(chip, (uint8_t[]){0x04, 0, in_bcd(minuti % 60), in_bcd(minuti / 60)}, 4);
}

static void riga(const char *s) {
  struct tm t = {0};
  int anno, mese, resto = 0;
  if (sscanf(s, "ora %4d-%2d-%2d %2d:%2d:%2d%n", &anno, &mese, &t.tm_mday, &t.tm_hour, &t.tm_min, &t.tm_sec, &resto) != 6 || s[resto]) return;
  t.tm_year = anno - 1900;
  t.tm_mon = mese - 1;
  struct tm vera = t;
  mktime(&vera); // porta avanti le date che non esistono: se cambia qualcosa, la riga era sbagliata
  const bool giusta = anno >= 2026 && anno < 2100 && vera.tm_sec == t.tm_sec && vera.tm_min == t.tm_min && vera.tm_hour == t.tm_hour &&
                      vera.tm_mday == t.tm_mday && vera.tm_mon == t.tm_mon;
  const uint8_t dati[] = {0x04, in_bcd(t.tm_sec), in_bcd(t.tm_min), in_bcd(t.tm_hour), in_bcd(t.tm_mday), vera.tm_wday, in_bcd(mese), in_bcd(anno % 100)};
  printf(giusta && bus_scrivi(chip, dati, sizeof dati) ? "orologio regolato\n" : "orologio non regolato: scrivi  ora AAAA-MM-GG HH:MM:SS\n");
}

void orologio_seriale(void) {
  static char s[40];
  static size_t n;
  char c;
  while (read(STDIN_FILENO, &c, 1) == 1) { // un byte per volta, e senza aspettare: così fa la console USB di ESP-IDF senza driver
    if (c == '\n' || c == '\r') {
      s[n] = 0;
      if (n) riga(s);
      n = 0;
    } else if (n < sizeof s - 1) s[n++] = c;
  }
}
