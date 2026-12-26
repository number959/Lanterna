#include "aria.h"
#include <string.h>

const uint8_t CANALI[ARIA_CANALI] = { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 36, 40, 44, 48, 52, 56, 60, 64,
  100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 149, 153, 157, 161, 165, 169, 173 };
int canale_indice(int canale) {
  for (int i = 0; i < ARIA_CANALI; i++) if (CANALI[i] == canale) return i;
  return -1;
}

// ---- Le trame

/** Quanti byte occupa la lettera in p (al massimo n), o 0 se non è UTF-8 o è un carattere di controllo. */
static int lettera_utf8(const uint8_t *p, int n) {
  if (p[0] < 0x80) return p[0] >= 0x20 && p[0] != 0x7F;
  int k = p[0] >= 0xC2 && p[0] <= 0xDF ? 2 : p[0] >= 0xE0 && p[0] <= 0xEF ? 3 : p[0] >= 0xF0 && p[0] <= 0xF4 ? 4 : 0;
  if (!k || k > n) return 0;
  for (int i = 1; i < k; i++) if ((p[i] & 0xC0) != 0x80) return 0;
  // scritte più lunghe del necessario, metà di coppie, oltre l'ultimo carattere, controlli da 80 a 9F
  if ((p[0] == 0xE0 && p[1] < 0xA0) || (p[0] == 0xED && p[1] > 0x9F) || (p[0] == 0xF0 && p[1] < 0x90) || (p[0] == 0xF4 && p[1] > 0x8F) || (p[0] == 0xC2 && p[1] < 0xA0)) return 0;
  return k;
}
static void nome_pulito(const uint8_t *p, int n, char *dove) {
  int zeri = 0;
  while (zeri < n && !p[zeri]) zeri++;
  if (zeri == n) return; // rete nascosta
  for (int i = 0, k; i < n; i += k ? k : 1) {
    k = lettera_utf8(p + i, n - i);
    if (k) memcpy(dove, p + i, (size_t)k); else *dove = '?';
    dove += k ? k : 1;
  }
}

/** Larghezza e centro, con le stesse regole di windows/internal/ie. */
static void larghezza(Trama *t, const uint8_t *ht, const uint8_t *vht) {
  t->largo = 20;
  if (ht && ht[1] & 4 && ((ht[1] & 3) == 1 || (ht[1] & 3) == 3)) { t->largo = 40; t->centro = (uint8_t)(t->canale + ((ht[1] & 3) == 1 ? 2 : -2)); }
  if (!vht || canale_banda(t->canale) == 2 || vht[0] < 1 || vht[0] > 3) return;
  int lontani = vht[2] - vht[1];
  t->largo = vht[0] == 1 && !vht[2] ? 80 : 160;
  t->centro = vht[0] == 1 && vht[2] && (lontani == 8 || lontani == -8) ? vht[2] : vht[1]; // due pezzi da 80 separati: si tiene il primo
}

bool trama_leggi(const uint8_t *d, int lungo, int canale, int rssi, int rumore, Trama *t) {
  if (lungo < 24 || d[0] & 0x0F) return false; // solo trame di gestione
  int tipo = d[0] >> 4;
  memset(t, 0, sizeof *t);
  t->canale = (uint8_t)canale;
  t->rssi = (int8_t)tra(rssi, -128, 127);
  t->rumore = (int8_t)(rumore <= -50 ? massimo(rumore, -128) : 0);
  if (tipo == 10 || tipo == 12) {
    t->tipo = TRAMA_ORDINE;
    return !(d[1] & 0x08) && canale_indice(canale) >= 0; // una trama ripetuta è lo stesso ordine: chi se n'è andato non risponde e la radio insiste
  }
  int p = d[1] & 0x80 ? 28 : 24;
  if ((tipo != 8 && tipo != 5) || lungo < p + 12) return false;
  t->tipo = TRAMA_ANNUNCIO;
  t->beacon = tipo == 8;
  memcpy(t->bssid, d + 16, 6);
  t->intervallo = (uint16_t)(d[p + 8] | d[p + 9] << 8);
  t->occupato = t->dispositivi = -1;
  const uint8_t *ht = 0, *vht = 0;
  int scritto = 0;
  bool nome = false;
  for (p += 12; p + 2 <= lungo; ) {
    int id = d[p], n = d[p + 1];
    const uint8_t *v = d + p + 2;
    p += 2 + n;
    if (p > lungo) break; // tagliata: si usa quello che si è letto fin qui
    if (id == 0 && !nome) {
      if (n > 32) return false;
      nome = true;
      nome_pulito(v, n, t->ssid);
    } else if (id == 3 && n >= 1) scritto = v[0];
    else if (id == 61 && n >= 2) ht = v;
    else if (id == 192 && n >= 3) vht = v;
    else if (id == 11 && n >= 3) {
      t->dispositivi = (int16_t)minimo(v[0] | v[1] << 8, 32767);
      t->occupato = (int16_t)((v[2] * 100 + 127) / 255);
    }
  }
  if (!nome) return false;
  if (scritto || ht) t->canale = (uint8_t)(scritto ? scritto : ht[0]);
  larghezza(t, ht, vht);
  return canale_indice(t->canale) >= 0;
}

// ---- L'aria

typedef struct AccessPoint Ap;
enum { DIMENTICA_MS = 90000, FRESCO_MS = 45000, ZITTO_MS = 1000, DIECI_SECONDI = 10000 / PASSO_MS };

/** L'ora da ricordare. Zero vuol dire «mai», e allora si segna un millisecondo prima: mai nel futuro. */
static uint32_t segno(uint32_t ms) { return ms ? ms : UINT32_MAX; }
/** Millisecondi da quando lo si è sentito. L'ora ricomincia da zero ogni 49 giorni: si guardano solo le differenze. */
static int32_t eta(const Aria *a, const Ap *x) { return x->visto ? (int32_t)(a->adesso - x->visto) : INT32_MAX; }
static bool vivo(const Aria *a, const Ap *x) { return eta(a, x) <= DIMENTICA_MS; }
static bool stessa_rete(const Ap *x, const char *ssid, int banda) { return x->visto && canale_banda(x->canale) == banda && !strcmp(x->ssid, ssid); }

void aria_avvia(Aria *a, uint32_t adesso) {
  memset(a, 0, sizeof *a);
  a->seguo = -1;
  a->adesso = a->passo_da = adesso;
}

/** Sceglie l'access point della rete: il più forte, ma si cambia solo se ne vale la pena o se quello di prima tace. */
static void scegli(Aria *a) {
  const Ap *mio = a->seguo >= 0 ? &a->ap[a->seguo] : 0;
  if (mio && !stessa_rete(mio, a->ssid, a->banda)) mio = 0; // ha cambiato nome
  bool perso = mio && a->muto_ms >= PERSO_MS;
  int m = -1;
  for (int i = 0; i < ARIA_RETI; i++) {
    const Ap *x = &a->ap[i];
    if (x == mio || !stessa_rete(x, a->ssid, a->banda) || eta(a, x) > FRESCO_MS) continue;
    if (mio && (x->incerto || (perso && eta(a, x) >= eta(a, mio)))) continue; // se tacciono tutti non si rimbalza da uno all'altro
    if (m < 0 || x->rssi > a->ap[m].rssi) m = i;
  }
  if (mio && (m < 0 || (!perso && a->ap[m].rssi < mio->rssi + 8 * 16))) return;
  if (perso) a->ap[a->seguo].incerto = true;
  a->seguo = m;
  a->muto_ms = a->resto = 0;
}

static void chiudi_passo(Aria *a) {
  if (a->ssid[0]) {
    Passo *p = &a->passi[a->n++ % ARIA_PASSI];
    *p = (Passo){ .segnale = NIENTE, .rumore = NIENTE, .ordini = (uint8_t)minimo(a->ordini, 255) };
    if (a->seguo >= 0 && a->ascolto_ms) {
      const Ap *x = &a->ap[a->seguo];
      uint32_t ogni = (x->intervallo ? x->intervallo : 100) * 1024u; // un decimo di annuncio, in decimi di microsecondo
      a->resto += a->ascolto_ms * 10000;
      uint32_t attesi = a->resto / ogni;
      a->resto %= ogni; // quello che avanza passa al passo dopo, se no in dieci secondi i conti sbagliano di due annunci
      p->attesi = (uint8_t)minimo((int32_t)attesi, 255);
      p->arrivati = (uint8_t)minimo(a->arrivati * 10, 255);
      if ((a->arrivati || attesi < 10) && a->muto_ms <= ZITTO_MS) { p->segnale = x->rssi; p->rumore = x->rumore; }
    }
    scegli(a);
  }
  a->ascolto_ms = a->arrivati = a->ordini = 0;
  for (int i = 0; i < ARIA_RETI; i++) {
    Ap *x = &a->ap[i];
    if (i == a->seguo || vivo(a, x)) continue;
    // Sparito. Se è della rete che si segue si tiene il suo posto, così la sua lettera non passa a un altro; ma se i posti mancano è il primo che esce.
    bool nostro = a->ssid[0] && stessa_rete(x, a->ssid, a->banda);
    x->visto = nostro ? segno(a->adesso - DIMENTICA_MS - 1) : 0;
    if (nostro) x->rssi = -128 * 16;
  }
}
static bool a_casa(const Aria *a) { return a->seguo >= 0 && a->ap[a->seguo].canale == CANALI[a->in_ascolto]; }
static void ascolta(Aria *a, uint32_t fino) {
  if (a_casa(a)) { a->ascolto_ms += fino - a->adesso; a->muto_ms += fino - a->adesso; }
  if (a->ascoltato[a->in_ascolto]) a->ascoltato[a->in_ascolto] = segno(fino);
  a->adesso = fino;
}
/** Conta l'ascolto fino ad adesso e chiude i passi: ogni funzione che riceve l'ora comincia da qui. */
void aria_tempo(Aria *a, uint32_t adesso) {
  if ((int32_t)(adesso - a->adesso) < 0) return; // una trama rimasta indietro
  while (adesso - a->passo_da >= PASSO_MS) {
    a->passo_da += PASSO_MS;
    ascolta(a, a->passo_da);
    chiudi_passo(a);
  }
  ascolta(a, adesso);
}

void aria_canale(Aria *a, int indice, uint32_t adesso) {
  aria_tempo(a, adesso);
  if (indice < 0 || indice >= ARIA_CANALI) return;
  a->in_ascolto = (uint8_t)indice;
  a->ascoltato[indice] = segno(a->adesso);
}

/** Il posto di un access point: il suo, o uno libero, o quello del più debole. */
static Ap *posto(Aria *a, const Trama *t) {
  Ap *esce = 0;
  for (int i = 0; i < ARIA_RETI; i++) {
    Ap *x = &a->ap[i];
    if (x->visto && !memcmp(x->bssid, t->bssid, 6) && canale_banda(x->canale) == canale_banda(t->canale)) return x;
    if (i != a->seguo && (!esce || (esce->visto && (!x->visto || x->rssi < esce->rssi)))) esce = x;
  }
  memset(esce, 0, sizeof *esce);
  memcpy(esce->bssid, t->bssid, 6);
  esce->occupato = esce->dispositivi = -1;
  return esce;
}
/** La prima lettera libera tra gli access point della stessa rete. */
static uint8_t lettera(const Aria *a, const Ap *x) {
  uint32_t prese = 0;
  for (int i = 0; i < ARIA_RETI; i++) if (&a->ap[i] != x && stessa_rete(&a->ap[i], x->ssid, canale_banda(x->canale))) prese |= 1u << a->ap[i].nome;
  uint8_t n = 0;
  while (n < 25 && prese >> n & 1) n++;
  return n;
}
/** Media mobile: il nuovo pesa uno su `quanti`. */
static int16_t media(int prima, int nuovo, int quanti) {
  int d = nuovo - prima;
  return (int16_t)(prima + (d + (d < 0 ? -quanti : quanti) / 2) / quanti);
}
void aria_trama(Aria *a, const Trama *t, uint32_t adesso) {
  aria_tempo(a, adesso);
  if (t->tipo == TRAMA_ORDINE) {
    a->ordini += a_casa(a) && t->canale == CANALI[a->in_ascolto];
    return;
  }
  Ap *x = posto(a, t);
  // A 2,4 GHz si sentono anche i canali accanto, 15-20 dB più piano: quella misura vale solo finché non ce n'è una vera.
  bool di_lato = t->canale != CANALI[a->in_ascolto];
  // Chi cammina, dopo quasi un secondo è in un altro posto: una misura vecchia non fa media con quella nuova.
  // Agli access point della rete che si segue ne resta un terzo, per dieci secondi: senza, chi sta fermo tra due uguali rimbalza.
  int32_t fa = eta(a, x);
  if (fa > DIMENTICA_MS || (!di_lato && (x->incerto || fa > 800))) {
    bool resta = fa <= 10000 && !x->incerto && a->ssid[0] && stessa_rete(x, a->ssid, a->banda);
    x->rssi = (int16_t)(resta ? (x->rssi + 2 * 16 * t->rssi) / 3 : t->rssi * 16);
    x->rumore = t->rumore ? (int16_t)(t->rumore * 16) : NIENTE;
    x->incerto = di_lato;
  } else if (t->beacon && x->incerto == di_lato) {
    x->rssi = media(x->rssi, t->rssi * 16, 4);
    if (t->rumore) x->rumore = x->rumore == NIENTE ? (int16_t)(t->rumore * 16) : media(x->rumore, t->rumore * 16, 16);
  }
  if (!x->visto || x->incerto || !di_lato) x->visto = segno(a->adesso); // l'ora è quella della misura
  x->canale = t->canale;
  x->largo = t->largo;
  x->centro = t->centro ? t->centro : t->canale;
  if (t->beacon || t->occupato >= 0) { x->occupato = t->occupato; x->dispositivi = t->dispositivi; } // certe risposte non lo dicono
  x->intervallo = t->intervallo;
  if (t->ssid[0] && strcmp(x->ssid, t->ssid)) { // chi nasconde il nome lo dice nelle risposte: non si dimentica all'annuncio dopo
    memcpy(x->ssid, t->ssid, sizeof x->ssid);
    x->nome = lettera(a, x);
  }
  if (a->seguo >= 0 && x == &a->ap[a->seguo] && !di_lato) {
    a->muto_ms = 0;
    a->arrivati += t->beacon;
  }
}

void aria_segui(Aria *a, const char *ssid, int banda, uint32_t adesso) {
  aria_tempo(a, adesso);
  aria_lascia(a);
  memcpy(a->ssid, ssid, (size_t)minimo((int32_t)strlen(ssid), 32));
  a->banda = (uint8_t)banda;
  a->da = a->passo_da = a->adesso;
  a->ascolto_ms = a->arrivati = a->ordini = 0;
  if (a->ssid[0]) scegli(a);
}
void aria_lascia(Aria *a) {
  memset(a->ssid, 0, sizeof a->ssid);
  a->seguo = -1;
  a->n = 0;
}
const Passo *aria_passo(const Aria *a, int indietro) {
  return indietro < 0 || indietro >= ARIA_PASSI || (uint32_t)indietro >= a->n ? 0 : &a->passi[(a->n - 1 - (uint32_t)indietro) % ARIA_PASSI];
}

int aria_reti(const Aria *a, ReteVista *v, int max) {
  int quante = 0;
  for (int i = 0; i < ARIA_RETI; i++) {
    const Ap *x = &a->ap[i];
    if (!vivo(a, x) || !x->ssid[0]) continue;
    ReteVista r = { .banda = (uint8_t)canale_banda(x->canale), .canale = x->canale, .segnale = (int16_t)((x->rssi + 8) >> 4) };
    memcpy(r.ssid, x->ssid, sizeof r.ssid);
    bool prima = true; // la riga la fa il più forte della sua rete
    for (int j = 0; j < ARIA_RETI && prima; j++) {
      const Ap *y = &a->ap[j];
      if (!vivo(a, y) || !stessa_rete(y, x->ssid, r.banda)) continue;
      r.quante++;
      prima = x->rssi > y->rssi || (x->rssi == y->rssi && i <= j);
    }
    int k = quante;
    while (k > 0 && v[k - 1].segnale < r.segnale) k--;
    if (!prima || k >= max) continue;
    if (quante < max) quante++;
    memmove(&v[k + 1], &v[k], (size_t)(quante - 1 - k) * sizeof *v);
    v[k] = r;
  }
  return quante;
}

// ---- I canali: le stesse regole, e gli stessi numeri, di core/src/engine/wifi.ts. Le prove confrontano i due (gemelli.txt).

/** MHz in comune tra due pezzi di banda. */
static int in_comune(int centro1, int largo1, int centro2, int largo2) {
  return massimo(0, minimo(centro1 * 5 + largo1 / 2, centro2 * 5 + largo2 / 2) - massimo(centro1 * 5 - largo1 / 2, centro2 * 5 - largo2 / 2));
}
/** Un'altra rete, sulla banda che si segue, che dà fastidio: non lo sono gli access point della stessa rete né le altre reti dei loro apparecchi (ospiti...). */
static bool di_altri(const Aria *a, const Ap *x) {
  if (!vivo(a, x) || canale_banda(x->canale) != a->banda || !strcmp(x->ssid, a->ssid)) return false;
  for (int i = 0; i < ARIA_RETI; i++) {
    const Ap *m = &a->ap[i];
    const uint8_t *p = m->bssid, *q = x->bssid;
    if (m->canale == x->canale && vivo(a, m) && !strcmp(m->ssid, a->ssid) && memcmp(p, q, 6) && !memcmp(p + 1, q + 1, 4) &&
        ((p[0] == q[0] && (p[5] & 0xF0) == (q[5] & 0xF0)) || p[5] == q[5])) return false;
  }
  return true;
}
/** Quanto è affollato un pezzo di banda, da 0 a 100: 100 * (1 - e^(-somma/2)), arrotondato. Una rete forte vale 39, tre 78. */
static int carico(const Aria *a, const bool *altri, int centro, int largo) {
  uint32_t somma = 0; // peso da 0 (-90 dBm) a 640 (-50), per i MHz in comune, per 100 (50..150 se dichiara quanto è occupato)
  for (int i = 0; i < ARIA_RETI; i++) {
    const Ap *x = &a->ap[i];
    if (altri[i]) somma += (uint32_t)(tra(x->rssi + 90 * 16, 0, 640) * in_comune(centro, largo, x->centro, x->largo) * (x->occupato < 0 ? 100 : 50 + x->occupato));
  }
  const uint64_t uno = 1u << 31;
  uint64_t y = ((uint64_t)somma << 23) / (128000u * (uint32_t)largo), e = uno - y + (y * y >> 32) - ((y * y >> 31) * y >> 31) / 6; // e^-y, con y = un 256esimo di quello che serve
  for (int i = 0; i < 8; i++) e = e * e >> 31;
  return (int)((100 * (uno - e) + uno / 2) >> 31);
}

static const uint8_t BLOCCHI[6] = { 36, 52, 100, 116, 132, 149 }; // il primo canale di ogni blocco da 80 MHz
/** Meno di zero: il blocco i viene prima di j. Se la differenza è poca si preferisce il 36, poi i canali radar, e il 149 per ultimo. */
static int confronta(const int *c, int i, int j) {
  static const uint8_t GUSTO[6] = { 0, 1, 1, 1, 1, 2 };
  int d = c[i] - c[j];
  if (d >= 10 || d <= -10) return d;
  return GUSTO[i] != GUSTO[j] ? GUSTO[i] - GUSTO[j] : d ? d : i - j;
}
/** Il primo dei blocchi messi in fila. Quel confronto può girare in tondo, e allora chi è primo dipende da come si ordina: qui si fa come il sort di V8, che muove le pagine. */
static int primo_blocco(const int *c) {
  int fila[6] = { 0, 1, 2, 3, 4, 5 }, n = 2;
  bool scende = confronta(c, 1, 0) < 0;
  while (n < 6 && (confronta(c, n, n - 1) < 0) == scende) n++;
  if (scende) for (int i = 0; i < n; i++) fila[i] = n - 1 - i;
  for (; n < 6; n++) {
    int da = 0, a = n;
    while (da < a) { int m = (da + a) / 2; if (confronta(c, n, fila[m]) < 0) a = m; else da = m + 1; }
    memmove(&fila[da + 1], &fila[da], (size_t)(n - da) * sizeof *fila);
    fila[da] = n;
  }
  return fila[0];
}
static int consiglio(const Aria *a, const bool *altri, int canale) {
  if (a->banda == 2) {
    int meglio = 1, c = carico(a, altri, 1, 20);
    for (int k = 6; k <= 11; k += 5) { int v = carico(a, altri, k, 20); if (v < c) { c = v; meglio = k; } }
    return (canale == 1 || canale == 6 || canale == 11) && carico(a, altri, canale, 20) - c < 10 ? canale : meglio;
  }
  int c[6], mio = -1;
  for (int i = 0; i < 6; i++) { c[i] = carico(a, altri, BLOCCHI[i] + 6, 80); if (canale >= BLOCCHI[i] && canale <= BLOCCHI[i] + 12) mio = i; }
  int m = primo_blocco(c);
  return mio < 0 || mio == m || c[mio] - c[m] < 15 ? canale : BLOCCHI[m];
}

void aria_quadro(const Aria *a, Quadro *q) {
  memset(q, 0, sizeof *q);
  q->adesso = a->adesso;
  q->in_ascolto = a->in_ascolto;
  q->segnale = q->rumore = q->margine = q->persi = q->occupato = q->dispositivi = NIENTE;
  int16_t forte[ARIA_CANALI];
  for (int i = 0; i < ARIA_CANALI; i++) { q->canali[i].occupato = forte[i] = NIENTE; q->canali[i].ascoltato = a->ascoltato[i]; }
  for (int i = 0; i < ARIA_RETI; i++) {
    const Ap *x = &a->ap[i];
    q->quanti_ap += i == a->seguo || (a->ssid[0] && vivo(a, x) && stessa_rete(x, a->ssid, a->banda));
    int c = vivo(a, x) ? canale_indice(x->canale) : -1;
    if (c < 0) continue;
    q->canali[c].reti++;
    for (int k = 0; k < ARIA_CANALI; k++) q->canali[k].coperto |= k != c && canale_banda(CANALI[k]) == canale_banda(x->canale) && in_comune(CANALI[k], 20, x->centro, x->largo) > 0;
    if (x->occupato >= 0 && x->rssi > forte[c]) { forte[c] = x->rssi; q->canali[c].occupato = x->occupato; }
  }
  if (!a->ssid[0]) return;
  q->seguo = true;
  memcpy(q->ssid, a->ssid, sizeof q->ssid);
  q->banda = a->banda;
  q->da = a->da;
  int attesi = 0, arrivati = 0;
  const Passo *p;
  for (int i = 0; i < DIECI_SECONDI && (p = aria_passo(a, i)); i++) { attesi += p->attesi; arrivati += p->arrivati; q->ordini += p->ordini; }
  if (attesi >= 200) q->persi = (int16_t)(massimo(0, 100 * (attesi - arrivati) + attesi / 2) / attesi);
  if (a->seguo < 0) return;
  const Ap *mio = &a->ap[a->seguo];
  q->canale = q->consiglio = mio->canale;
  q->largo = mio->largo;
  q->ap = (char)('A' + mio->nome);
  q->sentita = a->muto_ms < PERSO_MS && vivo(a, mio);
  if (q->sentita) {
    q->segnale = mio->rssi * 16;
    if (mio->rumore != NIENTE) { q->rumore = mio->rumore * 16; q->margine = q->segnale - q->rumore; }
    for (int i = 3000 / PASSO_MS; i < 4000 / PASSO_MS && (p = aria_passo(a, i)); i++) if (p->segnale != NIENTE) { q->verso = q->segnale - p->segnale * 16; break; }
  }
  if (mio->dispositivi >= 0) q->dispositivi = mio->dispositivi;
  int16_t *detto = &q->canali[canale_indice(mio->canale)].occupato;
  if (mio->occupato >= 0) *detto = mio->occupato; // lo stesso numero in tutte le pagine
  q->occupato = *detto;
  bool altri[ARIA_RETI];
  for (int i = 0; i < ARIA_RETI; i++) {
    const Ap *x = &a->ap[i];
    altri[i] = di_altri(a, x);
    q->vicini += altri[i] && x->rssi > -75 * 16 && in_comune(mio->centro, mio->largo, x->centro, x->largo) > 0;
  }
  q->consiglio = (uint8_t)consiglio(a, altri, mio->canale);
}
