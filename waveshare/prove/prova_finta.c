#include <math.h>
#include "finta.h"
#include "prova.h"

static const int RETI[ARIA_CANALI] = { 3, 1, 1, 0, 1, 5, 1, 1, 0, 1, 4, 1, 0, 3, 2, 1, 1, [22] = 1, [32] = 1, [33] = 1 }; // access point per canale
static Finta f; static Aria a; static Quadro q; static Turni turni;

// ---- Chi ascolta e controlla ogni trama
static struct { int trame, casa, casa_somma, lato, lato_casa, lato_somma, ordini, male, altri_canali, rumore_min, rumore_max; uint8_t visti[64][6]; int n, per_canale[ARIA_CANALI], piu_forte[ARIA_CANALI]; uint32_t ultima, somma; } o;
static void azzera(void) { memset(&o, 0, sizeof o); o.rumore_min = 0; o.rumore_max = -999; }
/** Un elemento della trama, o NULL. */
static const uint8_t *cerca(const uint8_t *d, int n, int id) { for (int p = 36; p + 2 <= n; p += 2 + d[p + 1]) if (d[p] == id) return d + p; return NULL; }
static void controlla(void *chi, const uint8_t *d, int n, int canale, int rssi, int rumore) {
  (void)chi; Trama t; uint8_t *c = malloc((size_t)n); memcpy(c, d, (size_t)n); bool si = trama_leggi(c, n, canale, rssi, rumore, &t); free(c);
  o.trame++; for (int i = 0; i < n; i++) o.somma = o.somma * 31 + d[i];
  o.somma += (uint32_t)rssi; if (!si || (int32_t)(f.adesso - o.ultima) < 0) o.male++; o.ultima = f.adesso;
  o.rumore_min = minimo(o.rumore_min, rumore); o.rumore_max = massimo(o.rumore_max, rumore);
  if (t.tipo == TRAMA_ORDINE) { o.ordini++; return; }
  int i = canale_indice(t.canale), k = 0; const uint8_t *ds = cerca(d, n, 3); if (canale <= 13 ? !ds || ds[2] != t.canale : ds != NULL) o.male++;
  if (t.canale != canale) { if (canale > 13 || abs(t.canale - canale) != 1) o.altri_canali++; o.lato++; if (!strcmp(t.ssid, "Casa")) { o.lato_casa++; o.lato_somma += rssi; } return; }
  while (k < o.n && memcmp(o.visti[k], t.bssid, 6)) k++;
  if (k == o.n) { memcpy(o.visti[o.n++], t.bssid, 6); o.per_canale[i]++; }
  if (!strcmp(t.ssid, "Casa 5G")) { o.casa++; o.casa_somma += rssi; if (t.canale != 36 || t.largo != 80 || t.occupato != 58 || t.dispositivi < 1) o.male++; }
}

// ---- Tutto insieme, come sulla scheda: turni, aria finta, trame, numeri
static void riceve(void *chi, const uint8_t *d, int n, int canale, int rssi, int rumore) { Trama t; if (trama_leggi(d, n, canale, rssi, rumore, &t)) aria_trama(chi, &t, f.adesso); }
static int finto_canale; static uint32_t fino;
static void vai(ModoAscolto modo, int ms) {
  for (uint32_t t = f.adesso, fine = t + (uint32_t)ms; t != fine; ) {
    if ((int32_t)(t - fino) >= 0) { Turno u = turni_prossimo(&turni, modo, &a); fino = t + u.ms; finto_canale = CANALI[u.indice]; aria_canale(&a, u.indice, t); }
    t += (uint32_t)minimo(10, (int32_t)(fine - t)); finta_passa(&f, t, finto_canale, riceve, &a); aria_tempo(&a, t);
  }
  aria_quadro(&a, &q);
}
static void accendi(uint32_t da) { finta_avvia(&f, 11); f.stanza = 1; finta_passa(&f, da, 1, controlla, NULL); f.stanza = -1; aria_avvia(&a, da); turni_avvia(&turni); fino = da; vai(ASCOLTO_CERCA, 39 * 120 * 3); }

static void prova_trame(void) {
  // ogni canale per 10 secondi: ci sono tutte e sole le reti che ci devono essere
  finta_avvia(&f, 1); azzera(); uint32_t t = 0;
  for (int i = 0; i < ARIA_CANALI; i++) finta_passa(&f, t += 10000, CANALI[i], controlla, NULL);
  UGUALE(o.male, 0); UGUALE(o.altri_canali, 0); UGUALE(o.n, 29); VERO(o.lato > 100); UGUALE(o.ordini, 0); VERO(o.casa > 80);
  for (int i = 0; i < ARIA_CANALI; i++) UGUALE(o.per_canale[i], RETI[i]);
  // lo stesso seme dà le stesse trame, un altro no
  uint32_t somma = 0; for (int g = 0; g < 3; g++) { finta_avvia(&f, g == 2 ? 8 : 7); azzera(); for (t = 0; t < 5000; ) finta_passa(&f, t += g ? 10 : 50, 6, controlla, NULL); if (!g) somma = o.somma; else UGUALE(o.somma == somma, g == 1); }
  // dal canale accanto arriva più piano, con il suo canale scritto dentro
  finta_avvia(&f, 2); f.stanza = 0; azzera(); finta_passa(&f, 10000, 5, controlla, NULL); VERO(o.lato_casa > 80); VICINO(o.lato_somma / massimo(o.lato_casa, 1), -48 + 9 - 17, 1);
}

static void prova_segnale(void) {
  finta_avvia(&f, 1); int peggio = 0, minimo_ = 0, massimo_ = -999; fis prima = finta_segnale(&f, 0);
  for (uint32_t ms = 0; ms < 400000; ms += 50) {
    fis s = finta_segnale(&f, ms); double t = ms / 1000.0, v = -62 + 10.5 * sin(.17 * t) + 5 * sin(.43 * t + 1.2);
    peggio = massimo(peggio, (int32_t)fabs(s - v * 256)); if (abs(s - prima) > 170) VERO(!"salto del segnale"); prima = s; minimo_ = minimo(minimo_, s); massimo_ = massimo(massimo_, s);
  }
  VERO(peggio > 300 && peggio <= 520); VERO(minimo_ < FIS(-75) && massimo_ > FIS(-50));
  static const int STANZE[8] = { -48, -56, -64, -73, -82, -60, -69, -84 }, PERSI[8] = { 0, 0, 0, 10, 41, 0, 0, 48 };
  for (int i = 0; i < 8; i++) {
    finta_avvia(&f, 3); f.stanza = i; UGUALE(finta_segnale(&f, 12345), FIS(STANZE[i]));
    azzera(); finta_passa(&f, 10000, 36, controlla, NULL); for (uint32_t t = 10000; t < 100000; ) finta_passa(&f, t += 100, 36, controlla, NULL);
    VERO(o.casa); if (!o.casa) continue;
    VICINO(o.casa_somma / o.casa, STANZE[i], 1); VICINO(100 - o.casa * 1024 / 10000, PERSI[i], 4);
    VERO(o.rumore_min >= -97 && o.rumore_min <= -95 && o.rumore_max >= -88 && o.rumore_max <= -84); // ogni tanto sale
  }
  finta_avvia(&f, 3); f.stanza = 0; f.disturbo = true; azzera(); finta_passa(&f, 9000, 36, controlla, NULL); UGUALE(o.rumore_min, -80); UGUALE(o.rumore_max, -80); VERO(o.casa > 80); UGUALE(o.male, 0);
  azzera(); finta_passa(&f, 14000, 48, controlla, NULL); UGUALE(o.trame, 0); // il rumore copre chi sta sotto -80
  // ordini a raffica: da 6 a 8 al secondo, solo sul canale della rete
  finta_avvia(&f, 3); f.raffica = true; azzera(); for (uint32_t t = 0; t < 60000; ) finta_passa(&f, t += 20, 36, controlla, NULL);
  VERO(o.ordini >= 360 && o.ordini <= 480); UGUALE(o.male, 0); azzera(); finta_passa(&f, 70000, 40, controlla, NULL); UGUALE(o.ordini, 0);
  f.raffica = false; f.sparita = true; azzera(); finta_passa(&f, 80000, 36, controlla, NULL); UGUALE(o.ordini, 0); UGUALE(o.casa, 0); VERO(o.trame > 100);
}

static void prova_insieme(uint32_t da) {
  accendi(da); ReteVista v[40]; int n = aria_reti(&a, v, 40), casa = 0, casa5 = 0;
  for (int i = 0; i < n; i++) { casa += !strcmp(v[i].ssid, "Casa") && v[i].banda == 2 && v[i].canale == 6; casa5 += !strcmp(v[i].ssid, "Casa 5G") && v[i].banda == 5 && v[i].canale == 36; VERO(!i || v[i - 1].segnale >= v[i].segnale); }
  VERO(n >= 22 && n <= 28); UGUALE(casa, 1); UGUALE(casa5, 1);
  // due minuti camminando: segnale vero, annunci, vicini, consiglio
  aria_segui(&a, "Casa 5G", 5, f.adesso); vai(ASCOLTO_SEGUE, 3000); int peggio = 0, senza = 0; long somma = 0;
  for (int i = 0; i < 1200; i++) {
    vai(ASCOLTO_SEGUE, 100); if (q.segnale == NIENTE) { senza++; continue; }
    int d = q.segnale - finta_segnale(&f, f.adesso); peggio = massimo(peggio, abs(d)); somma += d;
    if (q.consiglio != 100 || q.vicini != 2 || q.occupato != 58 || q.canale != 36 || q.ap != 'A' || !q.sentita) { VERO(!"numeri della rete"); break; }
  }
  VERO(peggio < FIS(4)); VERO(labs(somma / 1200) < 64); VERO(senza < 12); UGUALE(q.ordini, 0); VERO(q.dispositivi > 0);
  // girando per i canali si contano tutte
  vai(ASCOLTO_GIRA, 95000); for (int i = 0; i < ARIA_CANALI; i++) UGUALE(q.canali[i].reti, RETI[i]);
  UGUALE(q.canali[canale_indice(36)].occupato, 58);
  // fermi: annunci persi, raffica, disturbo, router spento e riacceso
  f.stanza = 7; vai(ASCOLTO_SEGUE, 12000); int persi = 0; for (int i = 0; i < 40; i++) { vai(ASCOLTO_SEGUE, 1000); persi += q.persi; } VICINO(persi / 40, 48, 6);
  f.stanza = 1; vai(ASCOLTO_SEGUE, 12000); VERO(q.persi <= 3); VICINO(q.segnale, FIS(-56), FIS(1.5)); VICINO(q.verso, 0, FIS(1.5));
  f.raffica = true; vai(ASCOLTO_SEGUE, 11000); VICINO(q.ordini, 61, 10); f.raffica = false;
  f.disturbo = true; vai(ASCOLTO_SEGUE, 12000); VICINO(q.rumore, FIS(-80), FIS(1)); VICINO(q.margine, FIS(24), FIS(2)); f.disturbo = false;
  f.sparita = true; vai(ASCOLTO_SEGUE, 5000); VERO(!q.sentita && q.segnale == NIENTE); VERO(q.persi > 30); f.sparita = false; vai(ASCOLTO_SEGUE, 1000); VERO(q.sentita && q.segnale != NIENTE);
}

int main(void) {
  prova_trame(); prova_segnale();
  prova_insieme(0);
  prova_insieme(4294967u - 60000);     // i microsecondi della finta ricominciano da zero dopo 71 minuti
  prova_insieme((uint32_t)-60000);     // i millisecondi dopo 49 giorni
  FINE("finta");
}
