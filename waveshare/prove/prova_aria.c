#include "aria.h"
#include "prova.h"

// ---- Trame scritte byte per byte

/** Un annuncio come lo manda un router a 5 GHz: 80 MHz, 9 dispositivi, canale occupato al 58 %. */
static const uint8_t VERA[] = {
  0x80, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x02, 0x10, 0x20, 0x30, 0x40, 0x50, 0x02, 0x10, 0x20, 0x30, 0x40, 0x50, 0x30, 0x12,
  1, 2, 3, 4, 5, 6, 7, 8, 0x64, 0x00, 0x11, 0x05,
  0, 7, 'C', 'a', 's', 'a', ' ', '5', 'G', 1, 8, 0x8c, 0x12, 0x98, 0x24, 0xb0, 0x48, 0x60, 0x6c, 11, 5, 9, 0, 148, 0, 0,
  61, 22, 36, 0x05, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 192, 5, 1, 42, 0, 0, 0 };

typedef struct { uint8_t d[600]; int n; } Buf;
static void el(Buf *b, int id, int n, const void *v) { b->d[b->n++] = (uint8_t)id; b->d[b->n++] = (uint8_t)n; memcpy(b->d + b->n, v, (size_t)n); b->n += n; }
/** Intestazione e campi fissi. */
static Buf testa(int tipo, int segni) {
  Buf b = { .n = segni & 0x80 ? 28 : 24 };
  b.d[0] = (uint8_t)tipo; b.d[1] = (uint8_t)segni; b.d[16] = 2; b.d[21] = 7;
  b.d[b.n + 8] = 100; b.n += 12;
  return b;
}
static bool leggi(const Buf *b, int canale, Trama *t) { return trama_leggi(b->d, b->n, canale, -60, -95, t); }

static void prova_trame(void) {
  Trama t;
  VERO(trama_leggi(VERA, sizeof VERA, 36, -61, -94, &t));
  UGUALE(t.tipo, TRAMA_ANNUNCIO); VERO(t.beacon); SCRITTO(t.ssid, "Casa 5G");
  UGUALE(t.bssid[0], 2); UGUALE(t.bssid[5], 0x50);
  UGUALE(t.canale, 36); UGUALE(t.largo, 80); UGUALE(t.centro, 42); UGUALE(t.rssi, -61); UGUALE(t.rumore, -94);
  UGUALE(t.intervallo, 100); UGUALE(t.occupato, 58); UGUALE(t.dispositivi, 9);

  // 2,4 GHz, 40 MHz con il secondo canale sotto; risposta a una ricerca; intestazione lunga
  uint8_t ht[22] = { 6, 0x07 };
  Buf b = testa(0x50, 0x80); el(&b, 0, 4, "Casa"); el(&b, 3, 1, "\x06"); el(&b, 61, 22, ht);
  VERO(leggi(&b, 5, &t)); VERO(!t.beacon); SCRITTO(t.ssid, "Casa"); UGUALE(t.canale, 6); UGUALE(t.largo, 40); UGUALE(t.centro, 4);
  UGUALE(t.occupato, -1); UGUALE(t.dispositivi, -1);
  // senza canale scritto vale quello che si ascoltava; larghezza 20
  b = testa(0x80, 0); el(&b, 0, 4, "Casa"); VERO(leggi(&b, 11, &t)); UGUALE(t.canale, 11); UGUALE(t.largo, 20); UGUALE(t.centro, 0);
  // un secondo canale senza il permesso di usarlo, e il pezzo largo dei 5 GHz scritto a 2,4: restano 20 MHz
  ht[1] = 0x03; b = testa(0x80, 0); el(&b, 0, 1, "x"); el(&b, 61, 22, ht); el(&b, 192, 5, "\x01\x2a\0\0\0"); VERO(leggi(&b, 6, &t)); UGUALE(t.largo, 20); UGUALE(t.centro, 0);
  // due nomi: vale il primo. L'occupazione si arrotonda
  b = testa(0x80, 0); el(&b, 0, 4, "Casa"); el(&b, 0, 2, "xx"); el(&b, 11, 5, "\3\0\x6b\0\0"); VERO(leggi(&b, 1, &t)); SCRITTO(t.ssid, "Casa"); UGUALE(t.occupato, 42); UGUALE(t.dispositivi, 3);
  // 160 MHz nei modi in cui si scrive
  static const struct { uint8_t v[5]; int largo, centro; } VHT[] = { { { 1, 42, 50 }, 160, 50 }, { { 1, 42, 155 }, 160, 42 }, { { 2, 50, 0 }, 160, 50 }, { { 0, 0, 0 }, 40, 38 }, { { 1, 58, 50 }, 160, 50 } };
  for (int i = 0; i < 5; i++) {
    uint8_t h5[22] = { 36, 0x05 };
    b = testa(0x80, 0); el(&b, 0, 1, "x"); el(&b, 192, 5, VHT[i].v); el(&b, 61, 22, h5);
    VERO(leggi(&b, 36, &t)); UGUALE(t.largo, VHT[i].largo); UGUALE(t.centro, VHT[i].centro);
  }
  // canali che non ci sono, nome troppo lungo, nome mancante
  b = testa(0x80, 0); el(&b, 0, 1, "x"); el(&b, 3, 1, "\x0e"); VERO(!leggi(&b, 13, &t));
  b = testa(0x80, 0); el(&b, 0, 1, "x"); VERO(!leggi(&b, 144, &t));
  char lungo[33]; memset(lungo, 'a', sizeof lungo);
  b = testa(0x80, 0); el(&b, 0, 32, lungo); VERO(leggi(&b, 1, &t)); UGUALE(strlen(t.ssid), 32);
  b = testa(0x80, 0); el(&b, 0, 33, lungo); VERO(!leggi(&b, 1, &t));
  b = testa(0x80, 0); el(&b, 3, 1, "\x06"); VERO(!leggi(&b, 6, &t));
  // rete nascosta: nome vuoto, oppure tutto zeri
  b = testa(0x80, 0); el(&b, 0, 0, ""); VERO(leggi(&b, 1, &t)); SCRITTO(t.ssid, "");
  b = testa(0x80, 0); el(&b, 0, 8, "\0\0\0\0\0\0\0\0"); VERO(leggi(&b, 1, &t)); SCRITTO(t.ssid, "");
  // nomi: lettere accentate e disegni passano, il resto diventa un punto di domanda
  static const struct { const char *c, *p; int n; } NOMI[] = {
    { "Caff\xc3\xa8", "Caff\xc3\xa8", 6 }, { "\xf0\x9f\x8c\x9f", "\xf0\x9f\x8c\x9f", 4 }, { "a\x01" "b\x7f", "a?b?", 4 }, { "a\0b", "a?b", 3 }, { "\xc3", "?", 1 },
    { "\xe2\x82", "??", 2 }, { "\xc0\xaf", "??", 2 }, { "\xed\xa0\x80", "???", 3 }, { "\xf5\x80\x80\x80", "????", 4 }, { "x\xc2\x85y", "x??y", 4 }, { "\xe0\x80\xaf", "???", 3 },
  };
  for (unsigned i = 0; i < sizeof NOMI / sizeof *NOMI; i++) { b = testa(0x80, 0); el(&b, 0, NOMI[i].n, NOMI[i].c); VERO(leggi(&b, 1, &t)); SCRITTO(t.ssid, NOMI[i].p); }
  // rumore che la radio non dice, o impossibile
  b = testa(0x80, 0); el(&b, 0, 1, "x");
  VERO(trama_leggi(b.d, b.n, 1, -60, 0, &t)); UGUALE(t.rumore, 0); VERO(trama_leggi(b.d, b.n, 1, -60, 7, &t)); UGUALE(t.rumore, 0);
  VERO(trama_leggi(b.d, b.n, 1, -60, -49, &t)); UGUALE(t.rumore, 0); VERO(trama_leggi(b.d, b.n, 1, -60, -50, &t)); UGUALE(t.rumore, -50);
  // un router che dichiara numeri fuori misura
  b = testa(0x80, 0); el(&b, 0, 1, "x"); el(&b, 11, 5, "\xff\xff\xff\0\0"); VERO(leggi(&b, 1, &t)); UGUALE(t.occupato, 100); VERO(t.dispositivi > 0);

  // ordini: due tipi, anche cifrati; nessun indirizzo resta nella trama letta
  for (int i = 0; i < 4; i++) {
    uint8_t o[30] = { i & 1 ? 0xc0 : 0xa0, i & 2 ? 0x40 : 0, 0, 0, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 0, 0, 7 };
    VERO(trama_leggi(o, 26, 36, -60, -95, &t)); UGUALE(t.tipo, TRAMA_ORDINE); UGUALE(t.canale, 36);
    for (int k = 0; k < 6; k++) UGUALE(t.bssid[k], 0);
    o[1] |= 0x08; VERO(!trama_leggi(o, 26, 36, -60, -95, &t)); // la stessa trama ripetuta dalla radio
    VERO(!trama_leggi(o, 23, 36, -60, -95, &t));
  }
  // tutto il resto non interessa
  for (int f = 0; f < 256; f++) {
    b = testa(f, 0); el(&b, 0, 1, "x");
    UGUALE(leggi(&b, 1, &t), f == 0x80 || f == 0x50 || f == 0xa0 || f == 0xc0);
  }
}

/** Legge da una copia lunga giusta: se si va oltre di un byte, ASan ferma tutto. */
static bool stretta(const uint8_t *d, int n, int canale, Trama *t) {
  uint8_t *c = malloc((size_t)n + !n); memcpy(c, d, (size_t)n);
  bool si = trama_leggi(c, n, canale, -60, -95, t);
  free(c); return si;
}
static void prova_rovinate(void) {
  Trama t; int buone = 0;
  for (int n = 0; n <= (int)sizeof VERA; n++) { bool si = stretta(VERA, n, 36, &t); buone += si; VERO(!si || (!strcmp(t.ssid, "Casa 5G") && t.canale == 36)); if (n < 45) VERO(!si); }
  UGUALE(buone, (int)sizeof VERA - 44); // dal nome intero in poi si usa quello che si legge
  Buf o = testa(0xc0, 0); for (int n = 0; n < 40; n++) UGUALE(stretta(o.d, n, 36, &t), n >= 24);

  // elementi più corti del dovuto, proprio in fondo: non contano e non si legge oltre
  static const uint8_t CORTI[4][2] = { { 3, 0 }, { 11, 2 }, { 61, 1 }, { 192, 2 } };
  for (int i = 0; i < 4; i++) { Buf b = testa(0x80, 0); el(&b, 0, 1, "x"); el(&b, CORTI[i][0], CORTI[i][1], "\1\x2a"); VERO(stretta(b.d, b.n, 36, &t)); UGUALE(t.canale, 36); UGUALE(t.largo, 20); UGUALE(t.occupato, -1); }

  // 200.000 trame a caso: una su due con un'intestazione buona, poi dentro l'aria
  static Aria a; aria_avvia(&a, 0); srand(7); aria_segui(&a, "Casa 5G", 5, 0); buone = 0;
  uint32_t ora = 0;
  for (int i = 0; i < 200000; i++) {
    uint8_t d[400]; int n = rand() % 400;
    for (int k = 0; k < n; k++) d[k] = (uint8_t)rand();
    if (i & 1 && n > 60) {
      static const uint8_t TIPI[4] = { 0x80, 0x50, 0xa0, 0xc0 }; static const uint8_t ID[6] = { 0, 3, 11, 61, 192, 48 };
      d[0] = TIPI[rand() % 4]; d[36] = 0; d[37] = (uint8_t)(rand() % 34);
      for (int p = 38 + d[37]; p + 2 < n; p += 2 + d[p + 1]) { d[p] = ID[rand() % 6]; d[p + 1] = (uint8_t)(rand() % 26); }
    }
    int c = CANALI[rand() % ARIA_CANALI];
    if (!stretta(d, n, c, &t)) continue;
    buone++; if (canale_indice(t.canale) < 0 || strlen(t.ssid) > 32) VERO(!"trama letta male");
    ora += (uint32_t)(rand() % 40);
    if (rand() % 4 == 0) aria_canale(&a, rand() % ARIA_CANALI, ora);
    aria_trama(&a, &t, ora);
    if (i % 1000 == 1) { static Quadro q; ReteVista v[8]; aria_quadro(&a, &q); aria_reti(&a, v, 8); }
  }
  VERO(buone > 20000);
}

// ---- Un'aria piccola, per i conti: ogni access point manda un annuncio ogni 102,4 ms

typedef struct { uint8_t id; const char *ssid; int canale, rssi, perde; bool zitto; uint64_t prossimo; } Finto; // perde: su 100
typedef struct { Aria a; uint32_t ora, da; uint64_t us; } Scena; // ora = da + us / 1000
static Scena s; static Quadro q;

static Trama annuncio(const Finto *f) {
  Trama t = { .tipo = TRAMA_ANNUNCIO, .beacon = true, .bssid = { 2, f->id, 0, 0, 0, f->id }, .canale = (uint8_t)f->canale, .largo = 20, .rssi = (int8_t)f->rssi, .rumore = -95, .intervallo = 100, .occupato = -1, .dispositivi = -1 };
  strcpy(t.ssid, f->ssid);
  return t;
}
static void avvia(uint32_t da) { memset(&s, 0, sizeof s); s.da = s.ora = da; aria_avvia(&s.a, da); srand(3); }
static void canale(int c) { aria_canale(&s.a, canale_indice(c), s.ora); }
static void vai(Finto *f, int n, int ms) {
  for (; ms > 0; ms--) {
    s.us += 1000; s.ora = s.da + (uint32_t)(s.us / 1000);
    for (int i = 0; i < n; i++) if (f[i].prossimo <= s.us) {
      f[i].prossimo += 102400;
      if (f[i].zitto || f[i].canale != CANALI[s.a.in_ascolto] || rand() % 100 < f[i].perde) continue;
      Trama t = annuncio(&f[i]); aria_trama(&s.a, &t, s.ora);
    }
    if (ms % 20 == 0) aria_tempo(&s.a, s.ora);
  }
  aria_tempo(&s.a, s.ora); aria_quadro(&s.a, &q);
}
/** Come quando si segue una rete: 880 ms a casa e 120 altrove. */
static void segui(Finto *f, int n, int secondi, int casa, int altrove) { while (secondi--) { canale(casa); vai(f, n, 880); canale(altrove); vai(f, n, 120); } canale(casa); }

static void prova_conti(void) {
  Finto f[] = { { 1, "Casa", 36, -60, 0, false, 5000 } };
  avvia(1000); canale(36); vai(f, 1, 300); aria_segui(&s.a, "Casa", 5, s.ora); UGUALE(aria_passo(&s.a, 0) == NULL, 1);
  vai(f, 1, 190); VERO(!aria_passo(&s.a, 0)); vai(f, 1, 810); UGUALE(q.persi, NIENTE); VERO(q.seguo && q.sentita); SCRITTO(q.ssid, "Casa"); UGUALE(q.canale, 36); UGUALE(q.ap, 'A'); UGUALE(q.quanti_ap, 1); UGUALE(q.verso, 0);
  UGUALE(q.segnale, FIS(-60)); UGUALE(q.rumore, FIS(-95)); UGUALE(q.margine, FIS(35)); UGUALE(q.da, 1300);
  VERO(aria_passo(&s.a, 4) && !aria_passo(&s.a, 5) && !aria_passo(&s.a, -1));
  vai(f, 1, 900); UGUALE(q.persi, NIENTE); vai(f, 1, 300); UGUALE(q.persi, 0); // da venti annunci in poi
  // nessuno perso, anche se la radio va e viene
  int peggio = 0, attesi = 0;
  segui(f, 1, 10, 36, 40);
  for (int i = 0; i < 40; i++) { segui(f, 1, 1, 36, 40); VERO(q.persi != NIENTE); peggio = massimo(peggio, q.persi); }
  VERO(peggio <= 3);
  for (int i = 0; i < 50; i++) attesi += aria_passo(&s.a, i)->attesi;
  VICINO(attesi, 859, 4); // 8,8 secondi di ascolto
  // tre su dieci persi
  f[0].perde = 30; segui(f, 1, 10, 36, 40);
  int somma = 0; for (int i = 0; i < 300; i++) { segui(f, 1, 1, 36, 40); somma += q.persi; }
  VICINO(somma / 300, 30, 3);
  // metà del tempo altrove
  somma = 0; for (int i = 0; i < 200; i++) { canale(36); vai(f, 1, 500); canale(1); vai(f, 1, 480); somma += q.persi; }
  VICINO(somma / 200, 30, 3);
  UGUALE(aria_passo(&s.a, ARIA_PASSI) == NULL, 1); VERO(aria_passo(&s.a, ARIA_PASSI - 1) != NULL);
  aria_lascia(&s.a); aria_quadro(&s.a, &q); VERO(!q.seguo); UGUALE(q.segnale, NIENTE); UGUALE(q.canali[canale_indice(36)].reti, 1); VERO(!aria_passo(&s.a, 0));
}

static void prova_passi(void) {
  Finto f[] = { { 1, "Casa", 36, -60, 0, false, 1000 } };
  avvia(0); canale(36); vai(f, 1, 200); aria_segui(&s.a, "Casa", 5, s.ora); vai(f, 1, 400);
  UGUALE(aria_passo(&s.a, 0)->segnale, -960); UGUALE(aria_passo(&s.a, 0)->rumore, -1520); UGUALE(aria_passo(&s.a, 0)->arrivati, 20);
  // un quinto di secondo tutto altrove
  canale(1); vai(f, 1, 200); UGUALE(aria_passo(&s.a, 0)->segnale, NIENTE); UGUALE(aria_passo(&s.a, 0)->attesi, 0);
  // solo 40 ms di ascolto e niente arriva: non è un buco
  f[0].zitto = true; vai(f, 1, 160); canale(36); vai(f, 1, 40);
  UGUALE(aria_passo(&s.a, 0)->segnale, -960); VICINO(aria_passo(&s.a, 0)->attesi, 4, 1); UGUALE(aria_passo(&s.a, 0)->arrivati, 0);
  // un quinto intero in ascolto e niente arriva: è un buco
  vai(f, 1, 200); UGUALE(aria_passo(&s.a, 0)->segnale, NIENTE); UGUALE(aria_passo(&s.a, 0)->rumore, NIENTE); VERO(aria_passo(&s.a, 0)->attesi >= 19);
  VERO(q.segnale != NIENTE && q.sentita);
  vai(f, 1, 1000); UGUALE(q.segnale, FIS(-60)); UGUALE(q.margine, FIS(35)); VERO(q.sentita); // finché si dice che si sente, si dice anche quanto
  // un pezzetto di ascolto dopo un secondo di silenzio non fa tornare il valore vecchio
  canale(1); vai(f, 1, 160); canale(36); vai(f, 1, 40); UGUALE(aria_passo(&s.a, 0)->segnale, NIENTE);
  vai(f, 1, 2000); VERO(!q.sentita); VERO(q.seguo); UGUALE(q.canale, 36); UGUALE(q.segnale, NIENTE); UGUALE(q.margine, NIENTE);
  f[0].zitto = false; vai(f, 1, 300); VERO(q.sentita); UGUALE(q.segnale, FIS(-60));
  // media mobile: un quarto alla volta il segnale, un sedicesimo il rumore
  Trama t = annuncio(f); t.rssi = -40; t.rumore = -79; aria_trama(&s.a, &t, s.ora); aria_quadro(&s.a, &q);
  UGUALE(q.segnale, FIS(-55)); UGUALE(q.rumore, FIS(-94));
  t.rumore = 0; aria_trama(&s.a, &t, s.ora); aria_quadro(&s.a, &q); UGUALE(q.rumore, FIS(-94));
  // la radio non dice mai il rumore
  avvia(0); canale(36); t = annuncio(f); t.rumore = 0; aria_trama(&s.a, &t, 0); aria_segui(&s.a, "Casa", 5, 0); aria_quadro(&s.a, &q);
  UGUALE(q.segnale, FIS(-60)); UGUALE(q.rumore, NIENTE); UGUALE(q.margine, NIENTE);
  // dal canale accanto si sente più piano: non rovina la misura
  avvia(0); canale(5); f[0] = (Finto){ 1, "Casa", 6, -58, 0, false, 0 }; t = annuncio(f); t.rssi = -76; aria_trama(&s.a, &t, 10); aria_segui(&s.a, "Casa", 2, 10); aria_quadro(&s.a, &q); UGUALE(q.segnale, FIS(-76));
  s.ora = 20; canale(6); t.rssi = -58; aria_trama(&s.a, &t, 30); aria_quadro(&s.a, &q); UGUALE(q.segnale, FIS(-58));
  s.ora = 40; canale(7); t.rssi = -75; aria_trama(&s.a, &t, 50); aria_quadro(&s.a, &q); UGUALE(q.segnale, FIS(-58));
  // chi si sente solo dal canale accanto resta in elenco finché si sente
  { static Aria b; aria_avvia(&b, 0); aria_canale(&b, canale_indice(5), 0);
    for (uint32_t ms = 0; ms <= 200000; ms += 20000) { aria_trama(&b, &t, ms); aria_tempo(&b, ms + 19000); aria_quadro(&b, &q); UGUALE(q.canali[canale_indice(6)].reti, 1); }
    aria_tempo(&b, 291000); aria_quadro(&b, &q); UGUALE(q.canali[canale_indice(6)].reti, 0); }
  // ...e non conta tra gli annunci arrivati
  aria_tempo(&s.a, 1000); s.ora = 1000; canale(6); aria_tempo(&s.a, 1100); aria_canale(&s.a, canale_indice(7), 1100); aria_trama(&s.a, &t, 1150); aria_tempo(&s.a, 1210); UGUALE(aria_passo(&s.a, 0)->arrivati, 0); VERO(aria_passo(&s.a, 0)->attesi >= 9);
  // le risposte alle ricerche non sono annunci: né misura né conti. Se ne arrivano più del previsto, i persi restano zero
  avvia(0); canale(36); f[0] = (Finto){ 1, "Casa", 36, -60, 0, false, 0 }; t = annuncio(f); aria_trama(&s.a, &t, 0); aria_segui(&s.a, "Casa", 5, 0);
  t.beacon = false; t.rssi = -40; for (int i = 1; i < 10; i++) aria_trama(&s.a, &t, (uint32_t)i * 20); aria_tempo(&s.a, 200); aria_quadro(&s.a, &q); UGUALE(aria_passo(&s.a, 0)->arrivati, 0); UGUALE(q.segnale, FIS(-60));
  // ...e se non dicono quanto è occupato il canale, vale quello che dice l'annuncio
  t.beacon = true; t.rssi = -60; t.occupato = 58; t.dispositivi = 14; aria_trama(&s.a, &t, 200); t.beacon = false; t.occupato = t.dispositivi = -1; aria_trama(&s.a, &t, 200); aria_quadro(&s.a, &q); UGUALE(q.occupato, 58); UGUALE(q.dispositivi, 14);
  t.beacon = true; aria_trama(&s.a, &t, 200); aria_quadro(&s.a, &q); UGUALE(q.occupato, NIENTE);
  for (uint32_t ms = 200; ms < 3000; ms += 40) aria_trama(&s.a, &t, ms);
  aria_quadro(&s.a, &q); UGUALE(q.persi, 0);
  // ci si avvicina: 12 dB in tre secondi
  f[0] = (Finto){ 1, "Casa", 36, -70, 0, false, 0 }; avvia(0); canale(36); vai(f, 1, 100); aria_segui(&s.a, "Casa", 5, s.ora); vai(f, 1, 4000); UGUALE(q.verso, 0);
  for (int i = 0; i < 12; i++) { f[0].rssi++; vai(f, 1, 250); }
  VICINO(q.verso, FIS(12), FIS(2)); vai(f, 1, 4000); VICINO(q.verso, 0, 40);
  // annunci radi, uno al secondo: un quinto senza non è un buco. E un intervallo di zero non ferma i conti
  avvia(0); canale(36); t.rssi = -75; t.intervallo = 1000; aria_trama(&s.a, &t, 0); aria_segui(&s.a, "Casa", 5, 0); aria_tempo(&s.a, 600); UGUALE(aria_passo(&s.a, 0)->segnale, -75 * 16); VICINO(aria_passo(&s.a, 0)->attesi, 2, 1);
  t.intervallo = 0; aria_trama(&s.a, &t, 610); aria_tempo(&s.a, 1200); VICINO(aria_passo(&s.a, 0)->attesi, 19, 1);
  // l'ora che torna indietro di poco, o salta avanti di un giorno
  aria_tempo(&s.a, 1100); UGUALE(s.a.adesso, 1200); aria_tempo(&s.a, 86400000); aria_quadro(&s.a, &q); UGUALE(q.canali[canale_indice(36)].reti, 0); VERO(q.seguo && !q.sentita);
}

static void prova_ordini(void) {
  Finto f[] = { { 1, "Casa", 36, -60, 0, false, 0 } }; Trama o = { .tipo = TRAMA_ORDINE, .canale = 36 };
  avvia(0); canale(36); vai(f, 1, 200); aria_segui(&s.a, "Casa", 5, s.ora);
  for (int i = 0; i < 35; i++) { aria_trama(&s.a, &o, s.ora); vai(f, 1, 100); }
  canale(40); o.canale = 40; for (int i = 0; i < 9; i++) aria_trama(&s.a, &o, s.ora);
  canale(36); vai(f, 1, 200); UGUALE(q.ordini, 35); VERO(aria_passo(&s.a, 5)->ordini == 2);
  vai(f, 1, 10200); UGUALE(q.ordini, 0);
}

static void prova_passaggio(void) {
  Finto f[] = { { 1, "Casa", 36, -60, 0, false, 0 }, { 2, "Casa", 44, -54, 0, false, 30000 }, { 3, "Casa", 6, -30, 0, false, 9000 }, { 4, "Altra", 44, -30, 0, false, 9000 } };
  avvia(0); canale(36); vai(f, 4, 150); aria_segui(&s.a, "Casa", 5, s.ora); segui(f, 4, 6, 36, 44);
  UGUALE(q.canale, 36); UGUALE(q.ap, 'A'); UGUALE(q.quanti_ap, 2); // più forte, ma solo di 6 dB
  uint32_t passi = s.a.n; f[1].rssi = -44; segui(f, 4, 3, 36, 44);
  UGUALE(q.canale, 44); UGUALE(q.ap, 'B'); UGUALE(s.a.n, passi + 15); VERO(aria_passo(&s.a, 25) != NULL); // la storia resta
  // quello che si segue tace: si torna al primo, anche se è più debole
  segui(f, 4, 4, 44, 36); f[1].zitto = true; segui(f, 4, 2, 44, 36); UGUALE(q.canale, 44); segui(f, 4, 3, 44, 36); UGUALE(q.canale, 36); UGUALE(q.ap, 'A'); VERO(q.sentita);
  // tacciono tutti: si resta lì, senza rimbalzare da uno all'altro
  f[0].zitto = true; segui(f, 4, 10, 36, 44); UGUALE(q.canale, 36); VERO(!q.sentita);
  // sette dB in più non bastano, otto sì
  for (int i = 0; i < 2; i++) {
    Finto g[] = { { 1, "Casa", 36, -60, 0, false, 0 }, { 2, "Casa", 44, -53 + i, 0, false, 0 } };
    avvia(0); canale(36); vai(g, 2, 150); aria_segui(&s.a, "Casa", 5, s.ora); canale(44); vai(g, 2, 400); UGUALE(q.canale, i ? 44 : 36);
  }
  // si aspettano tre secondi di ascolto muto, poi si passa a chi si è sentito dopo; se tacciono insieme si resta
  for (int i = 0; i < 2; i++) {
    Finto g[] = { { 1, "Casa", 36, -60, 0, false, 0 }, { 2, "Casa", 44, -62, 0, false, 0 } };
    avvia(0); canale(44); vai(g, 2, 300); canale(36); vai(g, 2, 300); aria_segui(&s.a, "Casa", 5, s.ora); g[0].zitto = true;
    if (!i) { canale(44); vai(g, 2, 200); canale(36); } g[1].zitto = true;
    vai(g, 2, 2700); UGUALE(q.canale, 36); VERO(q.sentita); vai(g, 2, 700); UGUALE(q.canale, i ? 36 : 44);
  }
  // fermi a metà strada tra due access point uguali, con il segnale che balla di 4 dB: non si rimbalza da uno all'altro
  { Finto g[] = { { 1, "Casa", 36, 0, 0, false, 0 }, { 2, "Casa", 44, 0, 0, false, 40000 } }; int cambi = 0;
    #define BALLA(ms) do { for (int i = 0; i < 2; i++) { int d = 0; for (int k = 0; k < 12; k++) d += rand() % 1000; g[i].rssi = -60 + (d - 5994) * 4 / 1000; } vai(g, 2, ms); } while (0)
    avvia(0); canale(36); BALLA(200); canale(44); BALLA(200); aria_segui(&s.a, "Casa", 5, s.ora); BALLA(200);
    for (int i = 0; i < 600; i++) { int casa = q.canale; canale(casa); for (int k = 0; k < 8; k++) BALLA(110); canale(casa == 36 ? 44 : 36); BALLA(120); cambi += q.canale != casa; }
    VERO(cambi <= 10); if (cambi > 10) printf("   in dieci minuti %d cambi\n", cambi); }
  // quello che si segue cambia nome: non è più la nostra rete
  { Finto g = { 1, "Casa", 36, -60, 0, false, 0 }; avvia(0); canale(36); vai(&g, 1, 200); aria_segui(&s.a, "Casa", 5, s.ora); g.ssid = "Nuova"; vai(&g, 1, 500); VERO(q.seguo && !q.sentita); UGUALE(q.canale, 0); }
  // più forte, ma sentito l'ultima volta 50 secondi fa: è la memoria di un altro posto
  f[0] = (Finto){ 1, "Casa", 36, -70, 0, false, 0 }; f[1] = (Finto){ 2, "Casa", 44, -70, 0, false, 0 };
  avvia(0); canale(44); vai(f, 2, 300); s.a.ap[0].rssi = -40 * 16; canale(36); vai(f, 2, 50000); aria_segui(&s.a, "Casa", 5, s.ora); vai(f, 2, 500); UGUALE(q.canale, 36);
  // chi torna riprende la sua lettera
  vai(f, 2, 45000); UGUALE(q.quanti_ap, 1); UGUALE(q.ap, 'B'); canale(44); vai(f, 2, 200); UGUALE(q.quanti_ap, 2); UGUALE(s.a.ap[0].nome, 0);
  // ...e intanto nessuno gliela prende: chi arriva quando la A non si sente più è un altro, e si chiama C. Nemmeno dopo un mese
  { Finto g[] = { { 1, "Casa", 36, -60, 0, false, 0 }, { 2, "Casa", 36, -75, 0, false, 0 }, { 3, "Casa", 36, -50, 0, true, 0 } };
    avvia(0); canale(36); vai(g, 1, 120); vai(g, 2, 200); aria_segui(&s.a, "Casa", 5, s.ora); vai(g, 2, 500); UGUALE(q.ap, 'A');
    g[0].zitto = true; vai(g, 3, 95000); UGUALE(q.ap, 'B'); UGUALE(q.quanti_ap, 1); g[2].zitto = false; vai(g, 3, 1000); UGUALE(q.ap, 'C'); UGUALE(q.quanti_ap, 2);
    for (int i = 0; i < 700; i++) { s.us += 3600000000u; s.ora += 3600000u; s.da = s.ora - (uint32_t)(s.us / 1000); for (int k = 0; k < 3; k++) g[k].prossimo = s.us; Trama t = annuncio(&g[1]); aria_trama(&s.a, &t, s.ora); t = annuncio(&g[2]); aria_trama(&s.a, &t, s.ora); }
    vai(g, 3, 300); UGUALE(q.quanti_ap, 2); g[0].zitto = false; vai(g, 3, 300); UGUALE(q.quanti_ap, 3); for (int i = 0; i < ARIA_RETI; i++) if (s.a.ap[i].visto && s.a.ap[i].bssid[1] == 1) UGUALE(s.a.ap[i].nome, 0); }
  // chi cammina: l'altro access point, visitato di rado, adesso arriva forte. La misura di prima era di un altro posto, e non tira giù quella nuova
  f[0] = (Finto){ 1, "Casa", 36, -50, 0, false, 0 }; f[1] = (Finto){ 2, "Casa", 44, -86, 0, false, 0 };
  avvia(0); canale(44); vai(f, 2, 300); canale(36); vai(f, 2, 300); aria_segui(&s.a, "Casa", 5, s.ora); vai(f, 2, 6000); UGUALE(q.canale, 36);
  f[0].rssi = -73; f[1].rssi = -55; vai(f, 2, 3000); UGUALE(q.canale, 36); canale(44); vai(f, 2, 320); UGUALE(q.canale, 44); vai(f, 2, 1000); VICINO(q.segnale, FIS(-55), FIS(1));
  // lo stesso a 2,4 GHz, passando prima dal canale accanto: sentirlo da lì non rende nuova la misura vecchia
  f[0] = (Finto){ 1, "Casa", 1, -50, 0, false, 0 }; f[1] = (Finto){ 2, "Casa", 6, -86, 0, false, 0 };
  avvia(0); canale(6); vai(f, 2, 300); canale(1); vai(f, 2, 300); aria_segui(&s.a, "Casa", 2, s.ora); vai(f, 2, 6000); UGUALE(q.canale, 1);
  f[0].rssi = -73; f[1].rssi = -55; vai(f, 2, 3000); canale(5); { Trama t = annuncio(&f[1]); t.rssi = -72; aria_trama(&s.a, &t, s.ora); } vai(f, 2, 120);
  canale(6); vai(f, 2, 320); UGUALE(q.canale, 6); vai(f, 2, 1000); VICINO(q.segnale, FIS(-55), FIS(1));
  // l'access point cambia canale: la casa si sposta con lui
  avvia(0); f[0] = (Finto){ 1, "Casa", 36, -70, 0, false, 0 }; f[1].zitto = true; canale(36); vai(f, 2, 300); aria_segui(&s.a, "Casa", 5, s.ora); vai(f, 2, 300); UGUALE(q.canale, 36);
  f[0].canale = 48; canale(48); vai(f, 2, 300); UGUALE(q.canale, 48);
}

static void prova_reti(void) {
  Finto f[] = { { 1, "Casa", 6, -50, 0, false, 0 }, { 2, "Casa", 36, -64, 0, false, 0 }, { 3, "", 36, -41, 0, false, 0 }, { 4, "Casa", 48, -58, 0, false, 0 }, { 5, "Faro", 6, -70, 0, false, 0 } };
  ReteVista v[8]; avvia(500);
  for (int i = 0; i < 5; i++) { canale(f[i].canale); Trama t = annuncio(&f[i]); aria_trama(&s.a, &t, s.ora); }
  UGUALE(aria_reti(&s.a, v, 8), 3);
  SCRITTO(v[0].ssid, "Casa"); UGUALE(v[0].banda, 2); UGUALE(v[0].canale, 6); UGUALE(v[0].quante, 1); UGUALE(v[0].segnale, -50);
  SCRITTO(v[1].ssid, "Casa"); UGUALE(v[1].banda, 5); UGUALE(v[1].canale, 48); UGUALE(v[1].quante, 2); UGUALE(v[1].segnale, -58);
  SCRITTO(v[2].ssid, "Faro"); UGUALE(aria_reti(&s.a, v, 1), 1); UGUALE(v[0].segnale, -50); UGUALE(aria_reti(&s.a, v, 0), 0);
  // lo stesso indirizzo sulle due bande sono due radio; e il segnale si arrotonda
  { Trama t = annuncio(&f[0]); aria_avvia(&s.a, 0); canale(6); aria_trama(&s.a, &t, 0); t.rssi = -52; aria_trama(&s.a, &t, 0); t.canale = 36; t.rssi = -60; canale(36); aria_trama(&s.a, &t, 0); UGUALE(aria_reti(&s.a, v, 8), 2); UGUALE(v[0].segnale, -50); }
  avvia(500); for (int i = 0; i < 5; i++) { canale(f[i].canale); Trama t = annuncio(&f[i]); aria_trama(&s.a, &t, s.ora); }
  // stesso nome, due bande: si segue quella scelta
  aria_segui(&s.a, "Casa", 5, s.ora); aria_quadro(&s.a, &q); UGUALE(q.banda, 5); UGUALE(q.canale, 48); UGUALE(q.ap, 'B'); UGUALE(q.quanti_ap, 2);
  aria_segui(&s.a, "Casa", 2, s.ora); aria_quadro(&s.a, &q); UGUALE(q.banda, 2); UGUALE(q.canale, 6); UGUALE(q.ap, 'A'); UGUALE(q.quanti_ap, 1);
  // la rete nascosta si conta nel suo canale e tra i vicini, ma non si può scegliere
  UGUALE(q.canali[canale_indice(36)].reti, 2); aria_segui(&s.a, "Casa", 5, s.ora); aria_segui(&s.a, "", 5, s.ora); aria_quadro(&s.a, &q); VERO(!q.seguo);
  // una risposta a una ricerca ne svela il nome, e l'annuncio dopo non lo cancella
  Trama t = annuncio(&f[2]); strcpy(t.ssid, "Segreta"); t.beacon = false; aria_trama(&s.a, &t, s.ora); t.ssid[0] = 0; t.beacon = true; aria_trama(&s.a, &t, s.ora);
  UGUALE(aria_reti(&s.a, v, 8), 4); SCRITTO(v[0].ssid, "Segreta");
  // una rete mai sentita: si aspetta
  aria_segui(&s.a, "Mai", 5, s.ora); aria_quadro(&s.a, &q); VERO(q.seguo && !q.sentita); UGUALE(q.canale, 0); UGUALE(q.segnale, NIENTE); UGUALE(q.persi, NIENTE);
  // occupazione: vale quella dichiarata dalla più forte, e per la rete la sua
  aria_avvia(&s.a, 0); canale(36);
  for (int i = 0; i < 3; i++) { Finto g = { (uint8_t)(10 + i), i == 1 ? "Casa" : "Faro", 36, -60 - i, 0, false, 0 }; t = annuncio(&g); t.occupato = (int16_t)(i ? 40 + i : -1); t.dispositivi = 7; aria_trama(&s.a, &t, 5); }
  aria_quadro(&s.a, &q); UGUALE(q.canali[canale_indice(36)].occupato, 41); UGUALE(q.canali[canale_indice(40)].occupato, NIENTE); UGUALE(q.canali[canale_indice(40)].ascoltato, 0); VERO(q.canali[canale_indice(36)].ascoltato > 0); UGUALE(q.canali[0].ascoltato, 0);
  aria_segui(&s.a, "Casa", 5, 5); aria_quadro(&s.a, &q); UGUALE(q.occupato, 41); UGUALE(q.dispositivi, 7); aria_segui(&s.a, "Faro", 5, 5); aria_quadro(&s.a, &q); UGUALE(q.occupato, 41);
  // la rete dice 20, una più forte sullo stesso canale dice 78: in tutte le pagine vale quello che dice la rete che si segue
  aria_avvia(&s.a, 0); canale(36);
  for (int i = 0; i < 2; i++) { Finto g = { (uint8_t)(1 + i), i ? "Faro" : "Casa", 36, -60 + i * 10, 0, false, 0 }; t = annuncio(&g); t.occupato = (int16_t)(i ? 78 : 20); aria_trama(&s.a, &t, 5); }
  aria_segui(&s.a, "Casa", 5, 5); aria_quadro(&s.a, &q); UGUALE(q.occupato, 20); UGUALE(q.canali[canale_indice(36)].occupato, 20);
  // un canale senza reti non è libero, se una rete larga o una accanto ci passa sopra
  aria_avvia(&s.a, 0); canale(36); { Finto g = { 1, "Larga", 36, -60, 0, false, 0 }; t = annuncio(&g); t.largo = 80; t.centro = 42; aria_trama(&s.a, &t, 5); g = (Finto){ 2, "Casa", 6, -60, 0, false, 0 }; canale(6); t = annuncio(&g); aria_trama(&s.a, &t, 5); }
  aria_quadro(&s.a, &q);
  static const struct { uint8_t c; bool coperto; } SOPRA[] = { { 36, false }, { 40, true }, { 44, true }, { 48, true }, { 52, false }, { 149, false }, { 6, false }, { 2, false }, { 3, true }, { 5, true }, { 9, true }, { 10, false } };
  for (unsigned i = 0; i < sizeof SOPRA / sizeof SOPRA[0]; i++) UGUALE(q.canali[canale_indice(SOPRA[i].c)].coperto, SOPRA[i].coperto);
}

/** Le pagine fanno adesso - ascoltato senza segno: un millisecondo nel futuro sembrerebbe 49 giorni fa. */
static void prova_ascoltato(void) {
  for (uint32_t t0 = (uint32_t)-4; t0 != 4; t0++) {
    avvia(t0); canale(36); aria_quadro(&s.a, &q); int i = canale_indice(36); VERO(q.canali[i].ascoltato != 0); VERO(q.adesso - q.canali[i].ascoltato <= 1);
    aria_tempo(&s.a, t0 + 50); aria_quadro(&s.a, &q); VERO(q.adesso - q.canali[i].ascoltato <= 1);
    aria_canale(&s.a, 0, t0 + 60); aria_tempo(&s.a, t0 + 90); aria_quadro(&s.a, &q); VICINO(q.adesso - q.canali[i].ascoltato, 30, 1); VERO(q.adesso - q.canali[0].ascoltato <= 1);
    Finto f = { 1, "Casa", 1, -50, 0, false, 0 }; Trama t = annuncio(&f); aria_trama(&s.a, &t, t0 + 90); aria_quadro(&s.a, &q); UGUALE(q.canali[0].reti, 1);
  }
  // la radio non è più tornata sul canale della rete: dopo un minuto e mezzo il valore vecchio non vale
  Finto f = { 1, "Casa", 36, -50, 0, false, 0 }; Trama t = annuncio(&f); avvia(10); canale(36); aria_trama(&s.a, &t, 10); aria_segui(&s.a, "Casa", 5, 10);
  aria_canale(&s.a, 0, 20); aria_tempo(&s.a, 80000); aria_quadro(&s.a, &q); VERO(q.sentita && q.segnale != NIENTE);
  aria_tempo(&s.a, 95000); aria_quadro(&s.a, &q); VERO(!q.sentita && q.segnale == NIENTE); UGUALE(q.quanti_ap, 1);
}

static void prova_tanti(void) {
  avvia(0); canale(36); Finto mia = { 200, "Casa", 36, -60, 0, false, 0 }; Trama t = annuncio(&mia); aria_trama(&s.a, &t, 1); aria_segui(&s.a, "Casa", 5, 1);
  for (int i = 0; i < 100; i++) { Finto f = { (uint8_t)i, "Vicina", 36, -40 - i % 50, 0, false, 0 }; t = annuncio(&f); aria_trama(&s.a, &t, (uint32_t)(100 + i * 10)); }
  aria_quadro(&s.a, &q); UGUALE(q.canali[canale_indice(36)].reti, ARIA_RETI); SCRITTO(s.a.ap[s.a.seguo].ssid, "Casa"); UGUALE(q.canale, 36); // la più vecchia, ma è quella che si segue
  int forti = 0; for (int i = 0; i < ARIA_RETI; i++) forti += &s.a.ap[i] != &s.a.ap[s.a.seguo] && s.a.ap[i].rssi >= -86 * 16; UGUALE(forti, 94); // sono uscite le più deboli: se no un canale con un access point forte sembrerebbe libero
  aria_tempo(&s.a, 80000); aria_quadro(&s.a, &q); UGUALE(q.canali[canale_indice(36)].reti, ARIA_RETI);
  aria_tempo(&s.a, 91500); aria_quadro(&s.a, &q); UGUALE(q.canali[canale_indice(36)].reti, 0); ReteVista v[4]; UGUALE(aria_reti(&s.a, v, 4), 0);
  VERO(q.seguo && !q.sentita); UGUALE(q.canale, 36); // quella che si segue non si dimentica: potrebbe tornare
}

/** La stessa scena, con l'orologio che ricomincia da zero a metà: deve dare gli stessi numeri. */
static void prova_orologio(void) {
  static struct { Passo p; int16_t persi, ordini; char ap; uint8_t vicini, reti; fis segnale, verso; bool sentita; } prima[60], *x;
  for (int giro = 0; giro < 2; giro++) {
    Finto f[] = { { 1, "Casa", 36, -60, 10, false, 0 }, { 2, "Casa", 44, -75, 0, false, 30000 }, { 3, "Faro", 36, -66, 0, false, 9000 } };
    avvia(giro ? (uint32_t)-30000 : 2000); canale(36); vai(f, 3, 200); aria_segui(&s.a, "Casa", 5, s.ora);
    for (int i = 0; i < 60; i++) {
      if (i == 32) f[0].zitto = true; // se ne va due secondi dopo lo zero
      if (i == 31) { Trama o = { .tipo = TRAMA_ORDINE, .canale = 36 }; aria_trama(&s.a, &o, s.ora); }
      segui(f, 3, 1, q.canale == 44 ? 44 : 36, q.canale == 44 ? 36 : 44);
      x = &prima[i];
      if (!giro) { x->p = *aria_passo(&s.a, 0); x->persi = q.persi; x->ordini = q.ordini; x->ap = q.ap; x->vicini = q.vicini; x->reti = q.canali[canale_indice(36)].reti; x->segnale = q.segnale; x->verso = q.verso; x->sentita = q.sentita; continue; }
      UGUALE(aria_passo(&s.a, 0)->segnale, x->p.segnale); UGUALE(aria_passo(&s.a, 0)->attesi, x->p.attesi); UGUALE(aria_passo(&s.a, 0)->arrivati, x->p.arrivati);
      UGUALE(q.persi, x->persi); UGUALE(q.ordini, x->ordini); UGUALE(q.ap, x->ap); UGUALE(q.vicini, x->vicini); UGUALE(q.canali[canale_indice(36)].reti, x->reti); UGUALE(q.segnale, x->segnale); UGUALE(q.verso, x->verso); UGUALE(q.sentita, x->sentita);
    }
    VERO(!giro || s.ora < 100000); UGUALE(q.ap, 'B');
  }
}

/** I casi in comune con core/src/engine/wifi.ts: gemelli.txt spiega come sono scritti. */
static void prova_gemelli(const char *dove) {
  FILE *f = fopen(dove, "r"); VERO(f != NULL); if (!f) return;
  char riga[256], caso[200] = ""; int casi = 0, n = 0; Finto mia = { 0 }; static char nome[40];
  while (fgets(riga, sizeof riga, f)) {
    riga[strcspn(riga, "\r\n")] = 0;
    unsigned m[6]; int c, largo, centro, dbm, occ, vicini, consiglio, p = 0;
    if (!strncmp(riga, "caso ", 5)) { snprintf(caso, sizeof caso, "%.190s", riga + 5); avvia(1000); n = 0; casi++; }
    else if (sscanf(riga, "rete %x:%x:%x:%x:%x:%x %d %d %d %d %d%n", &m[0], &m[1], &m[2], &m[3], &m[4], &m[5], &c, &largo, &centro, &dbm, &occ, &p) == 11) {
      Trama t = { .tipo = TRAMA_ANNUNCIO, .beacon = true, .canale = (uint8_t)c, .largo = (uint8_t)largo, .centro = (uint8_t)centro, .rssi = (int8_t)dbm, .rumore = -95, .intervallo = 100, .occupato = (int16_t)occ, .dispositivi = -1 };
      for (int i = 0; i < 6; i++) t.bssid[i] = (uint8_t)m[i];
      snprintf(t.ssid, sizeof t.ssid, "%s", riga[p] ? riga + p + 1 : "");
      if (!n++) { mia.canale = c; strcpy(nome, t.ssid); }
      canale(c); aria_trama(&s.a, &t, s.ora);
    } else if (sscanf(riga, "atteso %d %d", &vicini, &consiglio) == 2) {
      aria_segui(&s.a, nome, canale_banda(mia.canale), s.ora); aria_quadro(&s.a, &q);
      int male = prove_male; UGUALE(q.canale, mia.canale); UGUALE(q.vicini, vicini); UGUALE(q.consiglio, consiglio);
      if (male != prove_male) printf("   nel caso «%s»\n", caso);
    }
  }
  fclose(f); VERO(casi >= 15);
}

int main(int n, char **v) {
  char dove[400]; snprintf(dove, sizeof dove, "%s", __FILE__); strcpy(strstr(dove, "prova_aria.c"), "gemelli.txt");
  prova_trame(); prova_rovinate(); prova_conti(); prova_passi(); prova_ordini(); prova_passaggio(); prova_reti(); prova_ascoltato(); prova_tanti(); prova_orologio();
  prova_gemelli(n > 1 ? v[1] : dove);
  FINE("aria");
}
