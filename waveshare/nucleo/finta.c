#include "finta.h"
#include <string.h>

/** Le radio inventate. Quelle con lo stesso `apparecchio` differiscono solo nell'ultima cifra dell'indirizzo, come nei router veri. */
static const struct Radio {
  const char *ssid;
  uint8_t apparecchio, canale, largo, centro; // centro 0 a 20 MHz
  int8_t dbm;                                 // apparecchio 0, quello di casa: differenza da finta_segnale
  int8_t occupato;                            // -1 = non lo dichiara
  uint8_t dispositivi;
} RADIO[] = {
  { "Casa 5G", 0, 36, 80, 42, 0, 58, 14 },
  { "Casa", 0, 6, 20, 0, 9, 83, 11 },
  { "Casa ospiti", 0, 6, 20, 0, 9, 83, 2 },
  { "Cometa", 1, 1, 20, 0, -67, 64, 9 },
  { "Ponte", 2, 1, 40, 3, -78, -1, 0 },
  { "", 3, 1, 20, 0, -83, -1, 0 },
  { "Scala B", 4, 2, 20, 0, -80, -1, 0 },
  { "Rugiada", 5, 3, 20, 0, -84, 31, 1 },
  { "Mulino", 6, 5, 20, 0, -82, 40, 3 },
  { "Quercia", 7, 6, 20, 0, -66, -1, 0 },
  { "Bottega", 8, 6, 40, 4, -71, -1, 0 },
  { "Nebbia", 9, 6, 20, 0, -79, -1, 0 },
  { "Sentiero", 10, 7, 20, 0, -84, -1, 0 },
  { "Vetro", 11, 8, 20, 0, -85, 30, 2 },
  { "Officina", 12, 10, 20, 0, -83, -1, 0 },
  { "Faro", 13, 11, 20, 0, -69, 72, 17 },
  { "Collina", 14, 11, 20, 0, -74, -1, 0 },
  { "Caff\xC3\xA8 al ponte", 15, 11, 20, 0, -77, -1, 0 },
  { "Granito", 16, 11, 40, 9, -81, -1, 0 },
  { "Marea", 17, 12, 20, 0, -86, -1, 0 },
  { "Torre", 18, 36, 160, 50, -66, -1, 0 },   // occupa fino al 64: anche il blocco dopo è affollato
  { "Libreria", 19, 36, 80, 42, -70, -1, 0 },
  { "Cortile 5G", 20, 40, 40, 38, -79, -1, 0 },
  { "Vento", 21, 40, 20, 0, -83, 52, 6 },
  { "Pioggia", 22, 44, 80, 42, -81, -1, 0 },
  { "Rame", 23, 48, 20, 0, -84, 31, 4 },
  { "Sasso", 24, 104, 20, 0, -92, -1, 0 },    // si sente appena: per Polaris il blocco dal 100 resta libero
  { "Officina 5G", 12, 149, 80, 155, -80, 33, 5 },
  { "Zinco", 25, 153, 20, 0, -86, -1, 0 },
};
enum { QUANTE = sizeof RADIO / sizeof *RADIO, ORDINI = QUANTE, OGNI_US = 102400 };
_Static_assert(ORDINI < 32, "Finta.prossimo ha 32 posti");

/** Angolo dopo `ms` millisecondi girando a `v` radianti al secondo: il prodotto perde i giri interi, e va bene così. */
#define GIRA(ms, v) ((ang)((ms) * (uint32_t)((v) / 6.283185307 / 1000 * 4294967296.0) >> 16))
/** Un'ondina lenta: da -ampia a +ampia, un passo ogni `lenta` millisecondi. */
static fis ondina(uint32_t ms, uint32_t lenta, int quale, fis ampia) {
  return (fis)(((int32_t)onda((fis)((uint64_t)ms * 256 / lenta % (1u << 30)) + quale * 70001) - 32768) * (int64_t)ampia / 32768);
}
/** Un numero a caso tra a e b. */
static int32_t scelto(Finta *f, int32_t a, int32_t b) { return a + (int32_t)((int64_t)(b - a) * caso(f->seme * 7919 + f->conta++) >> 16); }

fis finta_segnale(const Finta *f, uint32_t ms) {
  static const int8_t STANZE[8] = { -48, -56, -64, -73, -82, -60, -69, -84 };
  if (f->stanza >= 0) return FIS(STANZE[minimo(f->stanza, 7)]);
  return FIS(-62) + ((seno(GIRA(ms, 0.17)) * 21) >> 7) + ((seno((ang)(GIRA(ms, 0.43) + GRADI(68.755))) * 5) >> 6) + ondina(ms, 770, 0, FIS(2));
}
static fis segnale(const Finta *f, int i, uint32_t ms) {
  if (!RADIO[i].apparecchio) return finta_segnale(f, ms) + FIS(RADIO[i].dbm);
  return FIS(RADIO[i].dbm) + (f->stanza < 0 ? ondina(ms, 4000, i, FIS(1.5)) : 0);
}
static fis rumore(const Finta *f, uint32_t ms) {
  if (f->disturbo) return FIS(-80);
  int32_t sale = mappa(seno((ang)(GIRA(ms, 0.09) + GRADI(114.592))), 13435, 15401, 0, 256); // 13 secondi ogni 70
  return FIS(-94.5) + ((seno(GIRA(ms, 0.21)) * 11) >> 9) + morbida(sale) * 8;
}

static uint8_t *elemento(uint8_t *d, int id, int n, const void *v) {
  *d++ = (uint8_t)id;
  *d++ = (uint8_t)n;
  memcpy(d, v, (size_t)n);
  return d + n;
}
static uint8_t *intestazione(uint8_t *d, int tipo, int i, uint32_t conta) {
  const uint8_t bssid[6] = { 0x02, 0x5A, 0x00, 0x00, RADIO[i].apparecchio, (uint8_t)(0x10 + (i & 15)) };
  memset(d, 0, 24);
  d[0] = (uint8_t)tipo;
  memset(d + 4, 0xFF, 6);
  memcpy(d + 10, bssid, 6);
  memcpy(d + 16, bssid, 6);
  d[22] = (uint8_t)(conta << 4);
  d[23] = (uint8_t)(conta >> 4);
  return d + 24;
}
static int annuncio(const Finta *f, int i, uint8_t *d) {
  const struct Radio *r = &RADIO[i];
  bool g5 = canale_banda(r->canale) == 5;
  uint8_t *p = intestazione(d, 0x80, i, f->conta);
  const uint8_t fissi[12] = { (uint8_t)f->adesso, (uint8_t)(f->adesso >> 8), (uint8_t)(f->adesso >> 16), (uint8_t)(f->adesso >> 24), 0, 0, 0, 0, 100, 0, 0x11, 0x04 };
  memcpy(p, fissi, 12);
  p = elemento(p + 12, 0, (int)strlen(r->ssid), r->ssid);
  p = elemento(p, 1, 8, g5 ? "\x8C\x12\x98\x24\xB0\x48\x60\x6C" : "\x82\x84\x8B\x96\x24\x30\x48\x6C");
  if (!g5) p = elemento(p, 3, 1, &r->canale);
  p = elemento(p, 5, 4, "\0\1\0\0");
  if (r->occupato >= 0) p = elemento(p, 11, 5, (const uint8_t[5]){ r->dispositivi, 0, (uint8_t)((r->occupato * 255 + 50) / 100) });
  p = elemento(p, 48, 20, "\1\0\0\x0F\xAC\4\1\0\0\x0F\xAC\4\1\0\0\x0F\xAC\2\0\0");
  p = elemento(p, 45, 26, (const uint8_t[26]){ 0xEF, 0x09, 0x17, 0xFF, 0xFF });
  bool sopra = g5 ? r->canale / 4 & 1 : r->centro > r->canale; // a 5 GHz le coppie da 40 MHz sono fisse
  p = elemento(p, 61, 22, (const uint8_t[22]){ r->canale, r->largo < 40 ? 0 : sopra ? 0x05 : 0x07 });
  if (r->largo >= 80) {
    p = elemento(p, 191, 12, (const uint8_t[12]){ 0xB2, 0x79, 0x8B, 0x33, 0xFA, 0xFF, 0, 0, 0xFA, 0xFF });
    p = elemento(p, 192, 5, (const uint8_t[5]){ 1, r->largo == 80 ? r->centro : 42, r->largo == 80 ? 0 : r->centro });
  }
  return (int)(p - d);
}
/** Un ordine a nome del router di casa: di due tipi, e uno su tre cifrato. */
static int ordine(const Finta *f, uint8_t *d) {
  uint8_t *p = intestazione(d, f->conta & 4 ? 0xC0 : 0xA0, 0, f->conta);
  bool cifrato = f->conta % 3 == 0;
  if (cifrato) d[1] = 0x40;
  memset(p, cifrato ? 0x5A : 0, 18);
  if (!cifrato) p[0] = 7;
  return cifrato ? 24 + 18 : 24 + 2;
}

void finta_avvia(Finta *f, uint32_t seme) {
  memset(f, 0, sizeof *f);
  f->seme = seme;
  f->stanza = -1;
  for (int i = 0; i <= ORDINI; i++) f->prossimo[i] = (uint32_t)scelto(f, 0, OGNI_US);
}

/** Mentre consegna una trama, f->adesso è il momento in cui è partita. */
void finta_passa(Finta *f, uint32_t a_ms, int canale, FintaRiceve riceve, void *chi) {
  uint32_t passati = a_ms - f->adesso, fine = a_ms * 1000; // microsecondi: ricominciano da zero ogni 71 minuti, contano le differenze
  if ((int32_t)passati < 0) return;
  if (passati > 10000) for (int i = 0; i <= ORDINI; i++) f->prossimo[i] += (passati - 10000) * 1000; // dopo un salto si raccontano gli ultimi 10 secondi
  for (;;) {
    int i = 0;
    for (int k = 1; k <= ORDINI; k++) if ((int32_t)(f->prossimo[k] - f->prossimo[i]) < 0) i = k;
    if ((int32_t)(f->prossimo[i] - fine) > 0) break;
    f->adesso = a_ms - (fine - f->prossimo[i]) / 1000;
    f->prossimo[i] += i == ORDINI ? (uint32_t)scelto(f, 126000, 166000) : OGNI_US;

    // Ordini e spegnimento valgono per tutto il router di casa, a 2,4 e a 5 GHz: funzionano qualunque rete si segua.
    int suo = i == ORDINI ? RADIO[canale_banda(canale) == 2].canale : RADIO[i].canale, lontano = canale - suo;
    if (i == ORDINI ? !f->raffica : !RADIO[i].apparecchio && f->sparita) continue;
    if (lontano && (canale > CANALI_24 || suo > CANALI_24 || lontano < -1 || lontano > 1)) continue;
    fis s = i == ORDINI ? FIS(-58) : segnale(f, i, f->adesso), r = rumore(f, f->adesso);
    if (lontano) s -= scelto(f, FIS(15), FIS(20));
    // sotto il rumore non si sente niente; sotto -70 dBm si perde il 3,4 % in più a ogni dB, fino a 6 trame su 10
    if (s < r || scelto(f, 0, FIS(100)) < tra(per(FIS(-70) - s, FIS(3.4)), 0, FIS(60))) continue;
    uint8_t d[256];
    int n = i == ORDINI ? ordine(f, d) : annuncio(f, i, d);
    riceve(chi, d, n, canale, INTERO(s + scelto(f, -FIS(1.5), FIS(1.5))), INTERO(r));
  }
  f->adesso = a_ms;
}
