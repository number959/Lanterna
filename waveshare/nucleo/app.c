#include "app.h"
#include "giudizi.h"
#include "musica.h"
#include "segni.h"
#include <string.h>

enum { APERTURA_MS = 5000, MISURA_MS = 8000, NOME_MS = 12000, TIENI_MS = 450, SORDO_MS = 300, MOSSO = 10 };
static const char *const NOMI_STANZE[NOMI] = {"Ingresso", "Corridoio", "Salotto", "Cucina", "Studio", "Camera", "Bagno", "Terrazza", "Garage", "Cantina", "Ufficio", "Reception", "Sala d’attesa", "Ambulatorio", "Magazzino", "Sala server"};
/** Dove sta la stella STARNET in ogni pagina: x, y e raggio. È ferma mentre si guarda, e cambiando pagina ci scivola. */
static const int16_t POSTO[PAGINE][3] = {{160, 206, 104}, {160, 104, 58}, {160, 52, 20}, {160, 176, 98}, {160, 128, 25}, {160, 420, 34}, {160, 62, 22}, {160, 46, 26}, {160, 192, 34}, {160, 40, 18}, {160, 72, 34}, {160, 34, 16}};

static fis px(ang a, fis r) { return (fis)(((int64_t)r * coseno(a)) >> 14); }
static fis py(ang a, fis r) { return (fis)(((int64_t)r * seno(a)) >> 14); }
static void zona(App *a, int x, int y, int w, int h, Azione fai, int dato) {
  if (a->n_zone == ZONE_MAX) return;
  a->zone[a->n_zone].x = (int16_t)x; a->zone[a->n_zone].y = (int16_t)y; a->zone[a->n_zone].w = (int16_t)w; a->zone[a->n_zone].h = (int16_t)h;
  a->zone[a->n_zone].fai = (uint8_t)fai; a->zone[a->n_zone++].dato = (uint8_t)dato;
}
/** Un comando con la sua zona, sempre larga abbastanza per un pollice. */
static void tasto(App *a, Tela *t, const char *s, int x, int y, Lato lato, int forza, Azione fai, int dato) {
  int w = comando(t, s, x, y, lato, forza), da = lato == DESTRA ? x - w : lato == CENTRO ? x - w / 2 : x, largo = massimo(w + 24, 64);
  zona(a, da + w / 2 - largo / 2, y - 28, largo, 48, fai, dato);
}
static void vai(App *a, Pagina p) {
  a->pagina = p;
  a->da = a->adesso;
  a->indietro = -1;
  a->arco_preso = false;
  a->togli_da = 0;
  a->dito.ignora = true; // un dito già posato era per la pagina di prima
  a->sordo = a->adesso;
}
static bool chiede_togli(const App *a) { return a->togli_da && a->adesso - a->togli_da < 4000; }

/** Un nome lungo si accorcia con i puntini, senza spezzare una lettera accentata. */
static void corto(char dove[40], const char *s, Carattere f, int max) {
  int n = (int)minimo((int32_t)strlen(s), 36);
  memcpy(dove, s, (size_t)n);
  dove[n] = 0;
  while (larga(f, dove) > max && n > 1) {
    do n--; while (n > 1 && (((uint8_t)s[n] & 0xC0) == 0x80 || s[n - 1] == ' '));
    memcpy(dove + n, "…", 4);
  }
}

void app_nome(int nome, int numero, char *dove, int max) {
  Frase f;
  if (nome < 0) componi(&f, "Stanza %d", numero);
  else if (numero > 1) componi(&f, "%s %d", NOMI_STANZE[nome], numero);
  else componi(&f, "%s", NOMI_STANZE[nome]);
  strncpy(dove, f.s, (size_t)max - 1);
  dove[max - 1] = 0;
}

void app_avvia(App *a, uint32_t adesso) {
  memset(a, 0, sizeof *a);
  a->densita = 255;
  a->regola = -1;
  a->musica = true;
  a->adesso = a->ultimo = adesso;
  a->arco_i[0] = 5;
  vai(a, PAGINA_AVVIO);
  for (int i = 0; i < 3; i++) a->stella[i] = FIS(POSTO[PAGINA_AVVIO][i]);
}

// ---- I segnali della rete ----------------------------------------------------------------------------------------------------------
/** Un valore dell'orbita: più è debole, più è lontano. */
static fis raggio_di(int16_t v16) { return mappa(v16 * 16, FIS(-84), FIS(-44), FIS(146), FIS(88)); }
static ang giro_di(int32_t eta) { return (ang)(-16384 - (int32_t)((int64_t)eta * 60293 / 40000)); }

static void barra(App *a, Tela *t, const Scheda *s, const char *titolo) {
  Frase f;
  a->ora = s->minuti >= 0 ? s->minuti : 12 * 60;
  if (s->minuti >= 0) {
    componi(&f, s->minuti % 60 < 10 ? "%d:0%d" : "%d:%d", s->minuti / 60, s->minuti % 60);
    scrivi(t, TESTO, f.s, 16, 27, INK_PIANO, SINISTRA, 255);
    zona(a, 0, 0, 70, 36, FAI_PAGINA, PAGINA_ORA);
  } else tasto(a, t, "Ora", 16, 27, SINISTRA, 255, FAI_PAGINA, PAGINA_ORA);
  char nome[40];
  corto(nome, titolo, FORTE, 172);
  scrivi(t, FORTE, nome, 160, 27, INK_OK, CENTRO, 255);
  if (s->batteria >= 0) componi(&f, s->carica ? "+%d %%" : "%d %%", s->batteria);
  else componi(&f, "USB");
  scrivi(t, TESTO, f.s, 304, 27, s->batteria >= 0 && s->batteria < 15 && !s->carica ? INK_ATTENZIONE : INK_PIANO, DESTRA, 255);
}

// ---- Le pagine ---------------------------------------------------------------------------------------------------------------------
static void p_avvio(App *a, Tela *t, int forza) {
  // La polvere gira, si stringe e diventa la stella: la stessa apertura di Polaris, in due secondi, sulla stessa musica. Chi tocca la salta.
  uint32_t ms = a->adesso - a->da;
  int k = morbida((int)minimo((int32_t)ms, MUSICA_ACCENDE_MS) * 256 / MUSICA_ACCENDE_MS);
  if (k < 256)
    for (uint32_t i = 0; i < 620; i++) {
      ang an = (ang)(caso(i) + (uint32_t)(256 - k) * (90 + caso(i + 700) / 800));
      fis r = per(FIS(40) + (fis)(caso(i + 1400) * 200 >> 8), 256 - k);
      luce(t, i % 4 ? CIANO : BIANCO, FIS(160) + px(an, r), FIS(206) + py(an, r), FIS(1.2), (int)(70 + caso(i + 2100) / 400) * minimo(256, (256 - k) * 3) >> 8);
    }
  polare(t, a->stella[0], a->stella[1], per(a->stella[2], 40 + k * 216 / 256), a->adesso, k, a->densita);
  int b = tra(((int32_t)ms - 1300) * 255 / 600, 0, forza);
  scrivi(t, GRANDE, "Polaris", 160, 372, INK_TESTO, CENTRO, b);
  scrivi(t, TESTO, "STARNET", 160, 402, INK_PIANO, CENTRO, b);
  scrivi(t, PICCOLO, "Musica da «Artemis» di Scott Buckley", 160, 444, INK_PIANO, CENTRO, b);
  scrivi(t, PICCOLO, "CC BY 4.0, scottbuckley.com.au", 160, 464, INK_PIANO, CENTRO, b);
  zona(a, 0, 0, LARGO, ALTO, FAI_PAGINA, PAGINA_PERMESSO);
  if (ms > APERTURA_MS) vai(a, PAGINA_PERMESSO);
}

static void p_permesso(App *a, Tela *t, const Scheda *s, int f) {
  scrivi(t, TITOLO, "Prima di cominciare", 160, 206, INK_TESTO, CENTRO, f);
  int y = scrivi_righe(t, CORPO, "Questo schermo ascolta gli annunci del Wi-Fi. Non trasmette, non entra nelle reti e non salva niente.", 24, 240, 272, 23, INK_PIANO, SINISTRA, f);
  y = scrivi_righe(t, CORPO, "Usalo solo su reti tue, o di chi ti ha dato il permesso.", 24, y + 8, 272, 23, INK_TESTO, SINISTRA, f);
  if (s->guasto) scrivi_righe(t, TESTO, s->guasto, 24, y + 8, 272, 20, INK_ATTENZIONE, SINISTRA, f);
  tasto(a, t, "Ho il permesso, comincia", 160, 444, CENTRO, f, FAI_PERMESSO, 0);
}

static void p_scelta(App *a, Aria *aria, Tela *t, int f) {
  // Le righe si riordinano ogni due secondi. Quando il dito tocca restano ferme per dieci, e intanto le reti nuove si aggiungono in fondo.
  static ReteVista nuove[ELENCO_MAX];
  int n = aria_reti(aria, nuove, ELENCO_MAX);
  if (!a->dito.giu && a->adesso - a->dito.quando > 10000) a->elenco_fermo = false;
  if (!a->elenco_fermo && (!a->n_elenco || a->adesso - a->elenco_da > 2000)) {
    memcpy(a->elenco, nuove, sizeof nuove[0] * (size_t)n);
    a->n_elenco = (uint8_t)n;
    a->elenco_da = a->adesso;
  } else
    for (int i = 0; i < n; i++) {
      int j = 0;
      while (j < a->n_elenco && (a->elenco[j].banda != nuove[i].banda || strcmp(a->elenco[j].ssid, nuove[i].ssid))) j++;
      if (j < ELENCO_MAX) { a->elenco[j] = nuove[i]; if (j == a->n_elenco) a->n_elenco++; }
    }
  enum { ALTA = 50, PRIMA = 142 };
  int fuori = massimo(a->n_elenco * ALTA - (ALTO - 44 - PRIMA + 30), 0);
  a->elenco_y = tra(a->elenco_y, -fuori, 0);
  Frase s;
  for (int i = 0; i < a->n_elenco; i++) {
    int y = PRIMA + i * ALTA + a->elenco_y;
    if (y < 122 || y > 430) continue;
    const ReteVista *v = &a->elenco[i];
    Giudizio g = giudizio_segnale(v->segnale == NIENTE ? NIENTE : FIS(v->segnale));
    int b = f * minimo(256, minimo(y - 114, 434 - y) * 10) >> 8;
    astro(t, FIS(30), FIS(y - 6), FIS(3.4), g.tono, a->adesso, b);
    char nome[40];
    corto(nome, v->ssid, FORTE_18, 204);
    scrivi(t, FORTE_18, nome, 54, y, INK_TESTO, SINISTRA, b);
    componi(&s, "%d", v->segnale);
    scrivi(t, FORTE, s.s, 304, y, COLORE[g.tono], DESTRA, b);
    componi(&s, v->quante > 1 ? "%s GHz, %d access point" : "%s GHz, canale %d", v->banda == 2 ? "2,4" : "5", v->quante > 1 ? v->quante : v->canale);
    scrivi(t, PICCOLO, s.s, 54, y + 18, INK_PIANO, SINISTRA, b);
    zona(a, 0, y - 30, LARGO, ALTA, FAI_RETE, i);
  }
  scrivi(t, TITOLO, "Che rete seguiamo?", 160, 100, INK_TESTO, CENTRO, f);
  if (a->n_stanze) {
    componi(&s, a->n_stanze == 1 ? "Un’altra rete cancella la stanza." : "Un’altra rete cancella le %d stanze.", a->n_stanze);
    scrivi(t, PICCOLO, s.s, 160, 120, INK_ATTENZIONE, CENTRO, f);
  }
  if (!a->n_elenco) scrivi_righe(t, CORPO, a->adesso - a->da < 15000 ? "Ascolto un canale per volta: le prime reti arrivano tra pochi secondi." : "Qui non sento reti con un nome. Una rete nascosta non si può seguire.", 160, 220, 260, 23, INK_PIANO, CENTRO, f);
  componi(&s, "ascolto il canale %d", CANALI[a->q.in_ascolto]);
  scrivi(t, PICCOLO, s.s, 304, 470, INK_PIANO, DESTRA, f);
  if (a->q.seguo) tasto(a, t, "Torna", 16, 468, SINISTRA, f, FAI_PAGINA, PAGINA_STELLA);
}

static void p_stella(App *a, Tela *t, const Scheda *s, int f) {
  static const int8_t DOVE[4][2] = {{0, -1}, {1, 0}, {0, 1}, {-1, 0}}, TESTI[4][3] = {{16, -4, SINISTRA}, {14, 34, DESTRA}, {16, 6, SINISTRA}, {-14, 34, SINISTRA}};
  static const uint8_t PAGINA[4] = {PAGINA_ORBITA, PAGINA_ARCO, PAGINA_RUMORE, PAGINA_SCIA};
  static const int16_t ZONA[4][4] = {{108, 34, 150, 88}, {198, 124, 122, 118}, {108, 230, 180, 84}, {0, 124, 122, 118}};
  const Quadro *q = &a->q;
  barra(a, t, s, q->ssid);
  zona(a, 72, 0, 176, 34, FAI_PAGINA, PAGINA_SCELTA);
  for (int i = 0; i < 4; i++) {
    Frase v, n;
    Tono k = stella_dice(q, i, &v);
    componi(&n, i == STELLA_SEGNALE ? "Segnale" : i == STELLA_CANALE ? q->canale ? "Canale %d" : "Canale" : i == STELLA_RUMORE ? "Rumore" : "Disturbi", q->canale);
    fis x = a->stella[0] + a->stella[2] * DOVE[i][0], y = a->stella[1] + a->stella[2] * DOVE[i][1];
    astro(t, x, y, FIS(6.5), k, a->adesso, f);
    etichetta(t, n.s, v.s, INTERO(x) + TESTI[i][0], INTERO(y) + TESTI[i][1], k, (Lato)TESTI[i][2], f);
    zona(a, ZONA[i][0], ZONA[i][1], ZONA[i][2], ZONA[i][3], FAI_PAGINA, PAGINA[i]);
  }
  Racconto r;
  racconta(q, &r);
  int y = scrivi_righe(t, TITOLO, r.titolo.s, 16, 346, 296, 32, INK_TESTO, SINISTRA, f);
  scrivi_righe(t, CORPO, s->guasto && a->adesso - a->da < 6000 ? s->guasto : r.sotto.s, 16, y - 3, 290, 22, INK_PIANO, SINISTRA, f);
  scrivi(t, PICCOLO, "Tocca una stella", 16, 468, INK_NIENTE, SINISTRA, f);
  tasto(a, t, "Le stanze", 304, 468, DESTRA, f, FAI_PAGINA, PAGINA_STANZE);
}

static void fondo_pagina(App *a, Tela *t, int f) {
  tasto(a, t, "Torna", 16, 468, SINISTRA, f, FAI_PAGINA, PAGINA_STELLA);
  // Anche la stella STARNET riporta a casa.
  zona(a, INTERO(a->stella[0]) - 32, INTERO(a->stella[1]) - 32, 64, 64, FAI_PAGINA, PAGINA_STELLA);
}

static void p_orbita(App *a, const Aria *aria, Tela *t, const Scheda *s, int f) {
  const Quadro *q = &a->q;
  const fis CX = FIS(160), CY = FIS(188);
  if (a->indietro >= 0 && (int32_t)(a->adesso - a->indietro_fine) > 0) a->indietro = -1;
  barra(a, t, s, q->ssid);
  for (int k = 0; k < 2; k++) // le soglie: buono e debole
    for (int i = 0; i < 60; i++) {
      ang an = (ang)(i * 1092 + (a->adesso >> 1) / 5);
      luce(t, k ? AMBRA : CIANO, CX + px(an, raggio_di(k ? -80 * 16 : -67 * 16)), CY + py(an, raggio_di(k ? -80 * 16 : -67 * 16)), FIS(.9), f * 80 >> 8);
    }
  int frazione = (int)tra((int32_t)(a->adesso - aria->passo_da), 0, PASSO_MS), densi = 8 * a->densita / 255;
  for (int i = 0; i < 40000 / PASSO_MS; i++) {
    const Passo *p = aria_passo(aria, i);
    if (!p) break;
    if (p->segnale == NIENTE) continue;
    int32_t eta = i * PASSO_MS + frazione;
    uint32_t seme = (aria->n - 1 - (uint32_t)i) * 17;
    Tinta c = LUME[giudizio_segnale(p->segnale * 16).tono];
    ang an = giro_di(eta);
    fis r = raggio_di(p->segnale), x = CX + px(an, r), y = CY + py(an, r);
    int k = minimo(256, minimo(eta * 256 / 400, (40000 - eta) * 256 / 6000)) * (256 - eta * 128 / 40000) >> 8;
    for (uint32_t j = 0; j < (uint32_t)densi; j++) {
      uint32_t z = seme + j * 5;
      ang b = (ang)caso(z);
      fis d = (fis)(caso(z + 1) * FIS(10.5) >> 16);
      luce(t, caso(z + 2) > 43000 ? BIANCO : c, x + px(b, d), y + py(b, d), 180 + (fis)(caso(z + 3) >> 8), (77 + (int)(caso(z + 4) * 178 >> 16)) * k * f >> 16);
    }
  }
  const Passo *scelto = a->indietro >= 0 ? aria_passo(aria, a->indietro) : NULL;
  fis v = scelto ? (scelto->segnale == NIENTE ? NIENTE : scelto->segnale * 16) : q->sentita ? q->segnale : NIENTE;
  Giudizio g = giudizio_segnale(v);
  Frase n;
  if (v == NIENTE) componi(&n, "−"); else componi(&n, "%d", INTERO(v));
  scrivi(t, NUMERO, n.s, 160, 228, INK_TESTO, CENTRO, f);
  scrivi(t, CORPO, "dBm", 160, 250, INK_PIANO, CENTRO, f);
  if (q->sentita) astro(t, CX, CY - raggio_di((int16_t)(q->segnale >> 4)), FIS(6), giudizio_segnale(q->segnale).tono, a->adesso, f);
  if (scelto && v != NIENTE) {
    ang an = giro_di(a->indietro * PASSO_MS + frazione);
    fis r = raggio_di(scelto->segnale);
    astro(t, CX + px(an, r), CY + py(an, r), FIS(5), g.tono, a->adesso, f);
    punti(t, BIANCO, CX + px(an, FIS(66)), CY + py(an, FIS(66)), CX + px(an, r - FIS(8)), CY + py(an, r - FIS(8)), f >> 1, FIS(4.2));
  }
  int fa = (a->indietro * PASSO_MS + 500) / 1000;
  if (scelto) componi(&n, !fa ? "Adesso" : fa == 1 ? "Un secondo fa" : "%d secondi fa", fa);
  else componi(&n, !q->sentita ? "Non la sento più." : q->verso > FIS(1.6) ? "Ti avvicini." : q->verso < FIS(-1.6) ? "Lo stai perdendo." : "Il segnale tiene.");
  scrivi(t, TITOLO, n.s, 16, 392, INK_TESTO, SINISTRA, f);
  if (q->quanti_ap > 1 && !scelto) { char ap[2] = {q->ap, 0}; componi(&n, "Segnale %s, access point %s", g.parola, ap); }
  else componi(&n, v == NIENTE ? "Nessun annuncio in quel momento" : "Segnale %s", g.parola);
  scrivi(t, FORTE_18, n.s, 16, 418, COLORE[g.tono], SINISTRA, f);
  scrivi(t, PICCOLO, scelto ? "Tocca il numero per tornare ad adesso" : "Passa il dito sulla scia per tornare indietro", 16, 441, INK_PIANO, SINISTRA, f);
  fondo_pagina(a, t, f);
  if (scelto) zona(a, 90, 150, 140, 110, FAI_ADESSO, 0);
  if (s->audio) tasto(a, t, a->suona ? "Zitto" : "Ascolta", 304, 468, DESTRA, f, FAI_SUONO, 0);
}

static int nel_giro(const App *a, int banda) { return banda ? CANALI_24 + a->arco_i[1] : a->arco_i[0]; }
static void p_arco(App *a, Tela *t, const Scheda *s, int f) {
  const Quadro *q = &a->q;
  const fis PX = FIS(160), PY = FIS(420);
  barra(a, t, s, "I canali");
  for (int z = 0; z < 2; z++) {
    int quanti = z ? ARIA_CANALI - CANALI_24 : CANALI_24, R = z ? 226 : 128, sp = z ? 22 : 18;
    int32_t passo = GIRO / quanti, meta = -(int32_t)a->arco_i[z] * GIRO / quanti + a->arco_off[z];
    // Va al canale scelto per la strada più corta: la differenza a 16 bit fa da sola il giro.
    a->arco_ang[z] += (int16_t)(meta - a->arco_ang[z]) * minimo(256, a->dt * 9 * 256 / 1000) >> 8;
    for (int i = 0; i < quanti; i++) {
      int16_t d = (int16_t)(i * GIRO / quanti + a->arco_ang[z]);
      int largo = d < 0 ? -d : d;
      if (largo > (z ? 9909 : 18253)) continue;
      const CanaleVisto *c = &q->canali[z ? CANALI_24 + i : i];
      // Quanta polvere: l'occupazione dichiarata, o una stima dalle reti sentite. La stima è solo polvere: il numero non si scrive.
      int o = c->occupato != NIENTE ? c->occupato : minimo(c->reti * 14, 80);
      bool qui = z == a->arco_banda && i == a->arco_i[z];
      Tinta k = o > 70 ? CORALLO : o > 40 ? AMBRA : CIANO;
      int32_t eta = c->ascoltato ? (int32_t)(a->adesso - c->ascoltato) : 60000;
      int fresco = 128 + (eta < 20000 ? 128 * 2000 / (2000 + eta) : 0), n = (30 + o * (z ? 34 : 28) / 10) * a->densita / 255;
      for (uint32_t j = 0; j < (uint32_t)n; j++) {
        uint32_t b = (uint32_t)i * 97 + j * 3 + (uint32_t)z * 5000;
        ang an = (ang)(d - 16384 + (((int32_t)caso(b) - 32768) * (passo * 235 >> 8) >> 16));
        fis r = FIS(R) + (((int32_t)(caso(b + 1) + caso(b + 2)) - 65536) >> 8) * sp * (115 + o * 2) / 256;
        luce(t, caso(b + 4) > 43000 ? BIANCO : k, PX + px(an, r), PY + py(an, r), 250 + (fis)(caso(b + 5) * 340 >> 16), (135 + (int)(caso(b + 6) * 120 >> 16)) * fresco * (qui ? 256 : z == a->arco_banda ? 230 : 154) / 65536 * f >> 8);
      }
      ang an = (ang)(d - 16384);
      int fine = z ? 8550 : 15640, chiaro = tra((fine - largo) * 256 / 2086, 0, 256) * (z == a->arco_banda ? 256 : 160) >> 8;
      fis rn = FIS(R + (z ? 34 : -31));
      Frase w;
      componi(&w, "%d", CANALI[z ? CANALI_24 + i : i]);
      scrivi(t, qui ? FORTE_18 : PICCOLO, w.s, INTERO(PX + px(an, rn)), INTERO(PY + py(an, rn)) + 5, qui ? INK_TESTO : INK_PIANO, CENTRO, chiaro * f >> 8);
      if (q->in_ascolto == (z ? CANALI_24 + i : i)) stellina(t, CIANO, PX + px(an, FIS(R)), PY + py(an, FIS(R)), FIS(3.4), f);
    }
  }
  punti(t, BIANCO, PX, FIS(376), PX, PY - FIS(a->arco_banda ? 200 : 106), f * 140 >> 8, FIS(5));
  int i = nel_giro(a, a->arco_banda);
  const CanaleVisto *c = &q->canali[i];
  Giudizio g = giudizio_occupato(c->occupato);
  Frase w, libero = {.n = 0};
  componi(&w, "Canale %d", CANALI[i]);
  scrivi(t, GRANDE, w.s, 16, 78, INK_TESTO, SINISTRA, f);
  if (c->occupato != NIENTE) componi(&w, "%s GHz, occupato: %d %%", a->arco_banda ? "5" : "2,4", c->occupato);
  else componi(&w, "%s GHz%s", a->arco_banda ? "5" : "2,4", canale_radar(CANALI[i]) ? ", canale radar" : "");
  scrivi(t, FORTE_18, w.s, 16, 104, c->occupato != NIENTE ? COLORE[g.tono] : INK_OK, SINISTRA, f);
  Frase r;
  componi(&r, c->reti == 1 ? "una rete" : "%d reti", c->reti);
  if (!c->ascoltato) componi(&w, "Non l’ho ancora ascoltato");
  else if (!c->reti) componi(&w, c->coperto ? "Lo copre una rete accanto" : "Nessuna rete: è libero");
  else if (c->occupato != NIENTE) componi(&w, "%s: %s qui sopra", g.parola, r.s);
  else componi(&w, "%s, occupazione non detta", r.s);
  scrivi(t, TESTO, w.s, 16, 127, INK_PIANO, SINISTRA, f);
  if (q->sentita && a->arco_banda == (q->banda == 5) && q->canali[canale_indice(q->consiglio)].ascoltato) { // mai un consiglio su un canale mai ascoltato
    if (q->consiglio == q->canale) { if (CANALI[i] == q->canale) scrivi(t, TESTO, "È già il più libero", 150, 468, INK_OK, CENTRO, f); }
    else if (CANALI[i] != q->consiglio) { componi(&w, "Più libero: %d", q->consiglio); libero = w; }
    else scrivi(t, TESTO, "È il più libero", 150, 468, INK_OK, CENTRO, f);
  }
  fondo_pagina(a, t, f);
  if (libero.n) tasto(a, t, libero.s, 150, 468, CENTRO, f, FAI_LIBERO, 0);
  componi(&w, "ascolto %d", CANALI[q->in_ascolto]);
  scrivi(t, PICCOLO, w.s, 304, 468, INK_PIANO, DESTRA, f);
}

static void p_rumore(App *a, const Aria *aria, Tela *t, const Scheda *s, int f) {
  const Quadro *q = &a->q;
  const fis A = FIS(384), B = FIS(268);
  Giudizio g = giudizio_margine(q->sentita ? q->margine : NIENTE), r = giudizio_rumore(q->rumore);
  barra(a, t, s, q->ssid);
  scrivi(t, FORTE_18, "Quanto supera il rumore", 160, 118, COLORE[g.tono], CENTRO, f);
  Frase n;
  if (g.tono == TONO_NIENTE) componi(&n, "−"); else componi(&n, "%d", INTERO(q->margine));
  scrivi(t, NUMERO, n.s, 160, 204, INK_TESTO, CENTRO, f);
  componi(&n, "dB di margine, %s", g.parola);
  scrivi(t, CORPO, n.s, 160, 232, COLORE[g.tono], CENTRO, f);
  int frazione = (int)tra((int32_t)(a->adesso - aria->passo_da), 0, PASSO_MS), densi = a->densita;
  for (int i = 0; i < 40000 / PASSO_MS; i++) {
    const Passo *p = aria_passo(aria, i);
    if (!p) break;
    int32_t eta = i * PASSO_MS + frazione;
    uint32_t z = (aria->n - 1 - (uint32_t)i) * 23;
    fis x = FIS(300) - (fis)((int64_t)eta * FIS(7) / 1000);
    int k = minimo(256, minimo(eta * 256 / 400, (40000 - eta) * 256 / 6000)) * f >> 8;
    if (p->segnale != NIENTE) {
      Tinta c = LUME[giudizio_segnale(p->segnale * 16).tono];
      fis y = mappa(p->segnale * 16, FIS(-100), FIS(-42), A, B);
      for (uint32_t j = 0; j < 3; j++) luce(t, caso(z + j) > 43000 ? BIANCO : c, x + (fis)(caso(z + j + 5) >> 7) - 256, y + (fis)(caso(z + j + 9) * 2000 >> 16) - 1000, 200 + (fis)(caso(z + j) >> 8), k);
    }
    if (p->rumore != NIENTE && densi > 80) {
      fis y0 = mappa(p->rumore * 16, FIS(-100), FIS(-42), A, B);
      for (uint32_t j = 0; j < 2; j++) luce(t, LILLA, x, y0 + (fis)((int64_t)(A + 512 - y0) * caso(z + j + 13) >> 16), 210 + (fis)(caso(z + j + 17) >> 9), k * (60 + (int)(caso(z + j + 19) >> 9)) >> 8);
    }
  }
  scrivi(t, FORTE, "il Wi-Fi", 16, 264, INK_OK, SINISTRA, f);
  if (q->rumore == NIENTE) componi(&n, "il rumore non si misura"); else componi(&n, "il rumore, %d dBm: %s", INTERO(q->rumore), r.parola);
  scrivi(t, TESTO, n.s, 304, 406, r.tono == TONO_OK ? INK_INFO : COLORE[r.tono], DESTRA, f);
  scrivi(t, TESTO, g.tono < TONO_ATTENZIONE ? "È il margine a decidere la velocità." : r.tono >= TONO_ATTENZIONE ? "Spegni un apparecchio alla volta." : "Il rumore va bene, il segnale è debole.", 16, 434, INK_PIANO, SINISTRA, f);
  fondo_pagina(a, t, f);
}

enum { DIECI = 10000 / PASSO_MS };
/** Gli ordini di disconnessione dei dieci secondi che finiscono `i` passi fa: quelli che in quel momento contava la stella Disturbi. */
static int ordini_a(const Aria *aria, int i) {
  int n = 0;
  for (int j = 0; j < DIECI; j++) { const Passo *p = aria_passo(aria, i + j); n += p ? p->ordini : 0; }
  return n;
}
static void p_scia(App *a, const Aria *aria, Tela *t, int f) {
  const Quadro *q = &a->q;
  enum { Y0 = 118 };
  Giudizio g = giudizio_segnale(q->sentita ? q->segnale : NIENTE), m = giudizio_margine(q->sentita ? q->margine : NIENTE);
  int frazione = (int)tra((int32_t)(a->adesso - aria->passo_da), 0, PASSO_MS), densi = 11 * a->densita / 255, raffica_da = -DIECI;
  for (int i = 0; i < 210; i++) {
    const Passo *p = aria_passo(aria, i);
    if (!p) break;
    fis y = FIS(Y0) + (i * PASSO_MS + frazione) * 2202 / 1000; // 8,6 punti al secondo
    if (y > FIS(452)) break;
    uint32_t c = (aria->n - 1 - (uint32_t)i) * 29;
    int k = minimo(256, minimo(77 + (y - FIS(Y0)) / 10, (FIS(452) - y) / 40)) * f >> 8;
    fis riva = mappa(p->rumore == NIENTE ? FIS(-96) : p->rumore * 16, FIS(-100), FIS(-40), FIS(8), FIS(300));
    if (p->segnale != NIENTE) {
      Tinta l = LUME[giudizio_segnale(p->segnale * 16).tono];
      fis x = mappa(p->segnale * 16, FIS(-100), FIS(-40), FIS(8), FIS(300));
      int pieni = p->attesi && p->arrivati < p->attesi ? densi * massimo(p->arrivati, 2) / p->attesi : densi; // dove si perdono annunci la corrente si dirada
      for (uint32_t j = 0; j < (uint32_t)pieni; j++) {
        uint32_t z = c + j * 7;
        fis d = ((fis)(caso(z) + caso(z + 1)) - 65536) * 13 >> 8;
        luce(t, caso(z + 2) > 40600 ? BIANCO : l, x + d, y + (fis)(caso(z + 3) >> 7), 192 + (fis)(caso(z + 4) * 282 >> 16), (90 + (int)(caso(z + 5) * 165 >> 16)) * (4096 - (d < 0 ? -d : d)) / 4096 * k >> 8);
      }
    }
    if (p->rumore != NIENTE)
      for (uint32_t j = 0; j < 3; j++) {
        uint32_t z = c + j * 11 + 900;
        luce(t, LILLA, (fis)((int64_t)riva * radice(caso(z) << 16) >> 16), y, 205 + (fis)(caso(z + 1) * 230 >> 16), (14 + (int)(caso(z + 2) >> 9)) * k >> 8);
      }
    if (p->ordini) {
      if (ordini_a(aria, i) > ORDINI_RAFFICA) raffica_da = i;
      bool raffica = i - raffica_da < DIECI, prima = raffica; // prima: in quei dieci secondi non ce n'è uno più vecchio
      for (int j = i + 1; prima && j < raffica_da + DIECI; j++) { const Passo *v = aria_passo(aria, j); prima = !v || !v->ordini; }
      if (prima) { // una riga sola, dove comincia
        for (fis x = riva; x < FIS(312); x += FIS(5)) luce(t, CORALLO, x, y + (3 * seno((ang)(x * 41)) >> 7), FIS(1.5), k);
        astro(t, FIS(290), y, FIS(4.5), TONO_PROBLEMA, a->adesso, k);
        bool segnata = false; // con una stanza segnata proprio lì resta scritto il suo nome
        for (int j = 0; j < a->n_segni; j++) { int d = (int)(aria->n - 1 - a->segni[j].passo) - i; segnata |= d > -12 && d < 12; }
        if (y > FIS(Y0 + 14) && !segnata) scrivi(t, FORTE, "disconnessione sospetta", minimo(INTERO(riva) + 8, 312 - larga(FORTE, "disconnessione sospetta")), INTERO(y) - 8, INK_PROBLEMA, SINISTRA, k);
      }
      if (!raffica || c % 3 == 0) luce(t, CORALLO, FIS(313), y, FIS(1.7), k); // se dura, una riga di puntini lungo il bordo
    }
  }
  if (q->sentita) astro(t, mappa(q->segnale, FIS(-100), FIS(-40), FIS(8), FIS(300)), FIS(Y0), FIS(5.5), g.tono, a->adesso, f);
  for (int i = 0; i < a->n_segni; i++) {
    if (aria->n - 1 - a->segni[i].passo >= ARIA_PASSI) continue; // uscito dalla scia da un pezzo
    int32_t eta = (int32_t)(aria->n - 1 - a->segni[i].passo) * PASSO_MS + frazione;
    int y = Y0 + eta * 86 / 10000;
    if (eta < 0 || y > 446) continue;
    bool coperto = false; // due nomi a meno di due secondi: resta scritto l'ultimo
    for (int j = i + 1; j < a->n_segni; j++) if (a->segni[j].passo - a->segni[i].passo < 11) coperto = true;
    int k = f * minimo(256, (450 - y) * 10) >> 8;
    char nome[24];
    app_nome(a->segni[i].nome, a->segni[i].numero, nome, sizeof nome);
    punti(t, CIANO, FIS(10), FIS(y), FIS(310), FIS(y), k * 100 >> 8, FIS(6));
    // Il nome sta a destra, come la riva libera; se lì passa la corrente, dall'altra parte.
    bool occupata = false;
    for (int j = 0; j < 12; j++) {
      const Passo *p = aria_passo(aria, (int)(aria->n - 1 - a->segni[i].passo) + j);
      if (p && p->segnale != NIENTE && mappa(p->segnale * 16, FIS(-100), FIS(-40), 8, 300) > 290 - larga(FORTE, nome)) occupata = true;
    }
    if (!coperto) scrivi(t, FORTE, nome, occupata ? 84 : 306, y - 6, INK_TESTO, occupata ? SINISTRA : DESTRA, k);
  }
  Frase n;
  if (g.tono == TONO_NIENTE) componi(&n, "−"); else componi(&n, "%d", INTERO(q->segnale));
  scrivi(t, GRANDE, n.s, 14, 62, INK_TESTO, SINISTRA, f);
  componi(&n, "dBm, %s", g.parola);
  scrivi(t, TESTO, g.tono == TONO_NIENTE ? "non si sente" : n.s, 16, 86, COLORE[g.tono], SINISTRA, f);
  if (m.tono == TONO_NIENTE) componi(&n, "−"); else componi(&n, "%d", INTERO(q->margine));
  scrivi(t, GRANDE, n.s, 274, 62, INK_TESTO, DESTRA, f); // più a destra c'è il «?»
  scrivi(t, TESTO, "dB di margine", 272, 86, COLORE[m.tono], DESTRA, f);
  scrivi(t, PICCOLO, "rumore", 16, 112, INK_INFO, SINISTRA, f);
  zona(a, 0, 100, LARGO, 336, FAI_SEGNA, 0);
  fondo_pagina(a, t, f);
  scrivi(t, PICCOLO, "Tocca per segnare la stanza", 304, 468, INK_PIANO, DESTRA, f);
}

typedef struct { int16_t x, y, w, h; } Riquadro;
static bool tocca_altri(const Riquadro *v, int n, Riquadro r) {
  for (int i = 0; i < n; i++) if (r.x < v[i].x + v[i].w && v[i].x < r.x + r.w && r.y < v[i].y + v[i].h && v[i].y < r.y + r.h) return true;
  return false;
}
static const char *che_si_fa(fis v) {
  int d = INTERO(v);
  return d >= -60 ? "Qui va bene tutto." : d >= -67 ? "Qui si lavora bene." : d >= -72 ? "Si naviga, i video sono al limite." : d >= -80 ? "Le chiamate possono saltare." : "Qui serve un access point più vicino.";
}
static void p_stanze(App *a, Tela *t, const Scheda *s, int f) {
  const fis CX = FIS(160), CY = FIS(192);
  Frase n;
  barra(a, t, s, "Le stanze");
  Riquadro presi[STANZE_MAX * 2 + 3] = {{0, 0, LARGO, 56}, {136, 168, 48, 48}, {280, 36, 40, 38}};
  int np = 3, peggio = 0;
  fis x[STANZE_MAX], y[STANZE_MAX];
  for (int i = 0; i < a->n_stanze; i++) {
    fis r = mappa(a->stanze[i].segnale * 16, FIS(-86), FIS(-44), FIS(122), FIS(62));
    x[i] = CX + per(px(a->stanze[i].dove, r), FIS(.95));
    y[i] = CY + py(a->stanze[i].dove, r);
    presi[np++] = (Riquadro){(int16_t)(INTERO(x[i]) - 9), (int16_t)(INTERO(y[i]) - 9), 18, 18};
    if (a->stanze[i].segnale < a->stanze[peggio].segnale) peggio = i;
  }
  for (int i = 0; i < a->n_stanze; i++) {
    fis v = a->stanze[i].segnale * 16;
    Tono k = giudizio_segnale(v).tono;
    int pieno = tra((INTERO(v) + 92) * 256 / 40, 20, 256);
    polvere(t, LUME[k], CX + (x[i] - CX) * 41 / 256, CY + (y[i] - CY) * 41 / 256, CX + (x[i] - CX) * 240 / 256, CY + (y[i] - CY) * 240 / 256, (26 + pieno * 90 / 256) * a->densita / 255, 384 + pieno * 5, f * 243 >> 8, a->adesso, (uint32_t)i * 400);
    if (i == a->scelta) for (int j = 0; j < 24; j++) { ang an = (ang)(j * 2731 + fase(a->adesso, RAD_S(.4))); luce(t, BIANCO, x[i] + px(an, FIS(19)), y[i] + py(an, FIS(19)), FIS(1.3), f * 205 >> 8); }
    astro(t, x[i], y[i], FIS(5.6), k, a->adesso, f);
    zona(a, INTERO(x[i]) - 26, INTERO(y[i]) - 26, 52, 52, FAI_STANZA, i);
  }
  // I nomi si mettono dove c'è posto: prima quello della stanza scelta. Se non c'è, resta la stella e si tocca.
  for (int g = 0; g < a->n_stanze; g++) {
    int i = g ? (g <= a->scelta ? g - 1 : g) : a->scelta;
    char nome[24];
    app_nome(a->stanze[i].nome, a->stanze[i].numero, nome, sizeof nome);
    componi(&n, "%d", INTERO(a->stanze[i].segnale * 16));
    int w = massimo(larga(FORTE, nome), 30), sx = INTERO(x[i]), sy = INTERO(y[i]);
    bool su = sy < 176;
    for (int prova = 0; prova < 4; prova++) {
      int cx = prova < 2 ? tra(sx, w / 2 + 6, LARGO - 6 - w / 2) : prova == 2 ? sx + 16 + w / 2 : sx - 16 - w / 2;
      int cy = prova < 2 ? ((prova == 0) == su ? sy - 34 : sy + 28) : sy - 4;
      Riquadro r = {(int16_t)(cx - w / 2 - 2), (int16_t)(cy - 14), (int16_t)(w + 4), 38};
      if (r.x < 2 || r.x + r.w > LARGO - 2 || r.y + r.h > 366 || tocca_altri(presi, np, r)) continue;
      presi[np++] = r;
      etichetta(t, nome, n.s, cx, cy, giudizio_segnale(a->stanze[i].segnale * 16).tono, CENTRO, f);
      break;
    }
  }
  if (a->misura_da) {
    a->n_zone = 0; // finché si misura non si tocca niente
    uint32_t ms = a->adesso - a->misura_da;
    int k = (int)minimo((int32_t)ms, MISURA_MS) * 256 / MISURA_MS;
    for (uint32_t j = 0; j < 90; j++) {
      ang an = (ang)(caso(j) + fase(a->adesso, RAD_S(1)));
      fis r = mescola(FIS(118), FIS(40), morbida(k * 294 / 256 - (int)(caso(j + 5) * 38 >> 16)));
      luce(t, CIANO, CX + px(an, r), CY + py(an, r), FIS(1.4), f * 205 >> 8);
    }
    scrivi(t, TITOLO, "Misuro. Resta fermo.", 16, 400, INK_TESTO, SINISTRA, f);
    int resta = massimo(1, (MISURA_MS - (int)ms + 999) / 1000);
    componi(&n, resta == 1 ? "un secondo" : "%d secondi", resta);
    scrivi(t, FORTE_18, n.s, 16, 428, INK_OK, SINISTRA, f);
    return;
  }
  fondo_pagina(a, t, f);
  bool vuota = a->vuota_da && a->adesso - a->vuota_da < 6000;
  if (!a->n_stanze) {
    scrivi(t, TITOLO, "Nessuna stanza.", 16, 388, INK_TESTO, SINISTRA, f);
    scrivi_righe(t, TESTO, vuota ? "La rete si è sentita troppo poco: non basta per misurare questa stanza." : a->q.sentita ? "Tieni premuto il cielo e resta fermo otto secondi: nasce una stella." : "Qui la rete non si sente: spostati dove arriva.", 16, 412, 290, 20, INK_PIANO, SINISTRA, f);
    return;
  }
  char nome[24];
  app_nome(a->stanze[a->scelta].nome, a->stanze[a->scelta].numero, nome, sizeof nome);
  fis v = a->stanze[a->scelta].segnale * 16;
  Giudizio g = giudizio_segnale(v);
  bool debole = a->scelta == peggio && a->n_stanze > 1 && g.tono >= TONO_ATTENZIONE;
  scrivi(t, TITOLO, nome, 16, 390, INK_TESTO, SINISTRA, f);
  componi(&n, "%d dBm, %s", INTERO(v), debole ? "il punto debole" : g.parola);
  scrivi(t, FORTE_18, n.s, 16, 415, COLORE[g.tono], SINISTRA, f);
  scrivi(t, TESTO, che_si_fa(v), 16, 438, INK_TESTO, SINISTRA, f);
  if (a->n_stanze == STANZE_MAX) scrivi(t, PICCOLO, "Dodici stanze: è il massimo", 160, 50, INK_PIANO, CENTRO, f);
  else scrivi(t, PICCOLO, vuota ? "La rete si è sentita troppo poco" : a->q.sentita ? "Tieni premuto: misuro qui" : "Qui la rete non si sente", 160, 50, vuota ? INK_ATTENZIONE : INK_PIANO, CENTRO, f);
  tasto(a, t, chiede_togli(a) ? "Togli davvero" : "Togli", 304, 468, DESTRA, f, FAI_TOGLI, 0);
}

static void p_nome(App *a, Tela *t, int f) {
  scrivi(t, TITOLO, "Come si chiama?", 160, 88, INK_TESTO, CENTRO, f);
  for (int i = 0; i < NOMI; i++) {
    int x = i & 1 ? 172 : 24, y = 128 + (i >> 1) * 42;
    comando(t, NOMI_STANZE[i], x, y, SINISTRA, f);
    zona(a, i & 1 ? 160 : 0, y - 27, 160, 42, FAI_NOME, i);
  }
  Frase s;
  componi(&s, "Chiamala Stanza %d", a->torna == PAGINA_STANZE ? a->stanze[a->n_stanze - 1].numero : a->segni[a->n_segni - 1].numero);
  tasto(a, t, s.s, 160, 464, CENTRO, f, FAI_NOME, 255);
}

static void p_ora(App *a, Tela *t, int f) {
  Frase s;
  scrivi(t, TITOLO, "Che ore sono?", 160, 150, INK_TESTO, CENTRO, f);
  for (int i = 0; i < 2; i++) {
    int x = i ? 228 : 92, v = i ? a->ora % 60 : a->ora / 60;
    componi(&s, v < 10 ? "0%d" : "%d", v);
    scrivi(t, NUMERO, s.s, x, 292, INK_TESTO, CENTRO, f);
    scrivi(t, TITOLO, "+", x, 206, INK_OK, CENTRO, f);
    scrivi(t, TITOLO, "−", x, 340, INK_OK, CENTRO, f);
    zona(a, x - 60, 168, 120, 72, FAI_ORA, i * 2);
    zona(a, x - 60, 296, 120, 72, FAI_ORA, i * 2 + 1);
    stellina(t, CIANO, FIS(160), FIS(248 + i * 30), FIS(2.6), f);
  }
  tasto(a, t, "Torna", 16, 468, SINISTRA, f, FAI_PAGINA, PAGINA_STELLA);
  tasto(a, t, "Va bene", 304, 468, DESTRA, f, FAI_REGOLA, 0);
}

// ---- Le spiegazioni -----------------------------------------------------------------------------------------------------------------
static const Gradino LEGENDA[] = {{0, "va bene", TONO_OK}, {0, "basta, ma è al limite", TONO_INFO}, {0, "da controllare", TONO_ATTENZIONE}, {0, "c’è un problema", TONO_PROBLEMA}, {999, "non misurato", TONO_NIENTE}};
_Static_assert(ORDINI_RAFFICA == 20 && MISURA_MS == 8000, "le spiegazioni dicono questi numeri a parole");
/** Una per pagina: che cos'è, la sua scala (`limite` è come si scrive un gradino), come si legge e che cosa fare. */
static const struct { const char *titolo, *che; const Gradino *scala; const char *limite, *come[5]; } SPIEGA[PAGINE] = {
  [PAGINA_SCELTA] = {"Le reti", "Una riga per ogni rete e banda, la più forte in alto. Il numero è il segnale in dBm: più è vicino a zero, meglio è.", NULL, NULL, {
    "2,4 e 5 GHz sono due bande: la prima arriva più lontano ma è più affollata, la seconda corre di più e passa peggio i muri.",
    "L’access point è l’apparecchio che fa il Wi-Fi. Se una rete ne ha più d’uno seguo il più forte, e gli do una lettera.",
    "Ascolto un canale per volta: in basso leggi quale.",
    "Una rete con il nome nascosto di solito non compare."}},
  [PAGINA_STELLA] = {"Che cosa vedi", "Al centro la rete scelta, attorno quattro risposte. Colore e forma dicono come va:", LEGENDA, NULL, {
    "Segnale: quanto forte arriva.", "Canale: dove parla, e se è pieno.", "Rumore: quello che la copre.", "Disturbi: quello che la interrompe.",
    "In alto, tocca il nome per cambiare rete e l’ora per regolarla. Con il «+» la batteria si carica."}},
  [PAGINA_ORBITA] = {"Il segnale", "Quanto forte arriva la rete qui, in dBm. Più è vicino a zero, meglio è: 3 in meno sono metà della potenza.", SEGNALE, "da %d dBm", {
    "La stella al centro è la rete, quella in cima sei tu adesso. Più la scia si allontana, più il segnale è debole: sono gli ultimi 40 secondi.",
    "«Ascolta» lo fa sentire: più è forte, più le note sono alte e fitte."}},
  [PAGINA_ARCO] = {"I canali", "Il posto nell’aria in cui parla una rete. Si parla uno alla volta: più siete, più si aspetta.", OCCUPATO, "fino a %d %%", {
    "È il tempo in cui il canale è occupato: non tutti gli access point lo dicono.",
    "Arco piccolo 2,4 GHz, grande 5: girali. Più polvere, più affollato: pesa anche sui canali accanto. La stellina è dove ascolto.",
    "«Più libero» lo mostra soltanto: il canale si cambia sull’access point.",
    "Canale radar: se arriva un radar, la rete cambia canale e tace un po’."}},
  [PAGINA_RUMORE] = {"Il rumore", "Il fruscio di fondo, da ciò che non è Wi-Fi: a 2,4 GHz per esempio un microonde. Più è lontano da zero, meglio è. Il margine è di quanto il segnale lo supera: è lui a decidere la velocità.", MARGINE, "da %d dB", {
    "In alto il Wi-Fi, in basso in lilla il rumore, negli ultimi 40 secondi: più sono lontani, meglio è.",
    "Se il rumore è alto spegni un apparecchio alla volta: quando scende, hai trovato chi disturba."}},
  [PAGINA_SCIA] = {"I disturbi", "Il tempo scende: in cima è adesso. La scia è il segnale, la polvere lilla il rumore: più sono vicini, peggio è.", NULL, NULL, {
    "La rete si annuncia dieci volte al secondo. Dove la scia si dirada mancano annunci: sei lontano, o qualcosa li copre.",
    "Un puntino corallo sul bordo è un ordine di uscire, anche di reti vicine: uno ogni tanto è normale.",
    "«Disconnessione sospetta»: più di 20 in dieci secondi, attacco o guasto. La PMF, sull’access point, fa ignorare gli ordini falsi: qui si vedono ancora.",
    "Tocca la scia per segnare in che stanza sei."}},
  [PAGINA_STANZE] = {"Le stanze", "Ogni stella è una stanza misurata. Più è lontana dal centro, più lì il segnale è debole: sono dBm, non metri.", NULL, NULL, {
    "Per misurare tieni premuto il cielo e resta fermo otto secondi: vale la media di quello che arriva.",
    "Tocca una stella per leggere la sua stanza, «Togli» per cancellarla.",
    "Il punto debole è la stanza che riceve peggio: si comincia da lì.",
    "Non salvo niente: se spegni, o cambi rete, le stanze si perdono. Prima fai una foto."}},
};
/** Il «?» che la apre: in alto a destra, sotto la batteria se c'è. */
static void aiuto(App *a, Tela *t, int f) {
  int y = a->pagina == PAGINA_SCIA ? 36 : 62;
  scrivi(t, TITOLO, "?", 296, y, INK_TESTO, CENTRO, f);
  punti(t, CIANO, FIS(288), FIS(y + 7), FIS(304), FIS(y + 7), f * 235 >> 8, FIS(1.5));
  zona(a, 264, y - 32, 56, 52, FAI_SPIEGA, 0);
}
static void p_spiega(App *a, Tela *t, int f) {
  const Quadro *q = &a->q;
  // Il giudizio di adesso, per dire a che punto della scala si è.
  const char *ora = (a->torna == PAGINA_ORBITA ? giudizio_segnale(q->sentita ? q->segnale : NIENTE) : a->torna == PAGINA_RUMORE ? giudizio_margine(q->sentita ? q->margine : NIENTE)
    : giudizio_occupato(q->canali[nel_giro(a, a->arco_banda)].occupato)).parola;
  scrivi(t, TITOLO, SPIEGA[a->torna].titolo, 160, 80, INK_TESTO, CENTRO, f);
  int y = scrivi_righe(t, TESTO, SPIEGA[a->torna].che, 16, 110, 290, 20, INK_TESTO, SINISTRA, f) + 5;
  const Gradino *g = SPIEGA[a->torna].scala;
  for (bool ancora = g; ancora; g++, y += 21) {
    Frase n;
    const char *limite = SPIEGA[a->torna].limite;
    ancora = g->limite != 999 && g->limite != -999;
    astro(t, FIS(22), FIS(y - 5), FIS(2.8), g->tono, a->adesso, f);
    if (limite && ancora) componi(&n, limite, g->limite); else componi(&n, "%s", !limite ? "" : g->limite < 0 ? "sotto" : "oltre");
    scrivi(t, TESTO, n.s, 40, y, INK_PIANO, SINISTRA, f);
    scrivi(t, FORTE, g->parola, limite ? 143 : 40, y, COLORE[g->tono], SINISTRA, f);
    if (limite && g->parola == ora) scrivi(t, PICCOLO, "adesso", 308, y, INK_TESTO, DESTRA, f);
  }
  for (int i = 0; i < 5 && SPIEGA[a->torna].come[i]; i++) y = scrivi_righe(t, TESTO, SPIEGA[a->torna].come[i], 16, y + 5, 290, 20, INK_PIANO, SINISTRA, f);
  comando(t, "Torna", 16, 468, SINISTRA, f);
  zona(a, 0, 0, LARGO, ALTO, FAI_SPIEGA, 0); // si chiude dovunque si tocchi
}

// ---- Il dito -----------------------------------------------------------------------------------------------------------------------
/** Quante stanze o segni hanno già questo nome: la seconda «Camera» diventa «Camera 2». */
static int prossimo_numero(const App *a, bool stanze, int nome) {
  int n = 0;
  if (stanze) { for (int i = 0; i + 1 < a->n_stanze; i++) if (a->stanze[i].nome == nome) n = massimo(n, a->stanze[i].numero); }
  else for (int i = 0; i + 1 < a->n_segni; i++) if (a->segni[i].nome == nome) n = massimo(n, a->segni[i].numero);
  return n + 1;
}
static void segna(App *a, const Aria *aria) {
  if (a->n_segni == SEGNI_MAX) { memmove(a->segni, a->segni + 1, sizeof a->segni[0] * (SEGNI_MAX - 1)); a->n_segni--; }
  a->segni[a->n_segni].passo = aria->n ? aria->n - 1 : 0;
  a->segni[a->n_segni++].nome = -1;
  a->segni[a->n_segni - 1].numero = (uint8_t)prossimo_numero(a, false, -1);
  a->torna = PAGINA_SCIA;
  vai(a, PAGINA_NOME);
}
/** Gli angoli delle stanze: sparsi, così i nomi hanno posto. */
static ang posto_libero(const App *a) {
  static const uint16_t G[STANZE_MAX] = {205, 318, 28, 142, 92, 180, 0, 232, 292, 62, 118, 262};
  for (int i = 0; i < STANZE_MAX; i++) {
    ang an = (ang)(G[i] * 65536u / 360);
    int j = 0;
    while (j < a->n_stanze && a->stanze[j].dove != an) j++;
    if (j == a->n_stanze) return an;
  }
  return 0;
}
/** Finita la misura: la media degli annunci arrivati da quando si è cominciato. */
static void misura_fatta(App *a, const Aria *aria) {
  int32_t somma = 0, n = 0;
  for (int i = 0; i < ARIA_PASSI; i++) {
    const Passo *p = aria_passo(aria, i);
    if (!p || aria->n - 1 - (uint32_t)i < a->misura_passo) break;
    if (p->segnale != NIENTE) { somma += p->segnale; n++; }
  }
  a->misura_da = 0;
  if (n < MISURA_MS / PASSO_MS / 2) { a->vuota_da = a->adesso ? a->adesso : 1; return; } // sentita per meno di metà del tempo: nessuna stella è meglio di una inventata
  ang an = posto_libero(a);
  int i = a->n_stanze++;
  a->stanze[i].segnale = (int16_t)(somma / n);
  a->stanze[i].dove = an;
  a->stanze[i].nome = -1;
  a->stanze[i].numero = (uint8_t)prossimo_numero(a, true, -1);
  a->scelta = (uint8_t)i;
  a->torna = PAGINA_STANZE;
  vai(a, PAGINA_NOME);
}

static void tocca(App *a, Aria *aria, int x, int y) {
  for (int i = a->n_zone - 1; i >= 0; i--) {
    if (x < a->zone[i].x || y < a->zone[i].y || x >= a->zone[i].x + a->zone[i].w || y >= a->zone[i].y + a->zone[i].h) continue;
    int d = a->zone[i].dato;
    switch ((Azione)a->zone[i].fai) {
      case FAI_PAGINA:
        if (d == PAGINA_SCELTA) { a->elenco_fermo = false; a->n_elenco = 0; a->elenco_y = 0; }
        if (d == PAGINA_ARCO && a->q.canale) { int c = canale_indice(a->q.canale); a->arco_banda = c >= CANALI_24; if (c >= 0) a->arco_i[a->arco_banda] = (uint8_t)(c - (a->arco_banda ? CANALI_24 : 0)); }
        vai(a, (Pagina)d);
        break;
      case FAI_PERMESSO: vai(a, PAGINA_SCELTA); break;
      case FAI_RETE:
        if (d < a->n_elenco) {
          if (strcmp(aria->ssid, a->elenco[d].ssid) || aria->banda != a->elenco[d].banda) { // un'altra rete: stanze, segni e scia erano dell'altra
            a->n_stanze = a->n_segni = a->scelta = 0;
            aria_segui(aria, a->elenco[d].ssid, a->elenco[d].banda, a->adesso);
          }
          vai(a, PAGINA_STELLA);
        }
        break;
      case FAI_SUONO: a->suona = !a->suona; break;
      case FAI_ADESSO: a->indietro = -1; break;
      case FAI_LIBERO: { int c = canale_indice(a->q.consiglio); if (c >= 0) a->arco_i[a->arco_banda] = (uint8_t)(c - (a->arco_banda ? CANALI_24 : 0)); break; }
      case FAI_SEGNA: segna(a, aria); break;
      case FAI_STANZA: a->scelta = (uint8_t)d; a->togli_da = 0; break;
      case FAI_TOGLI:
        if (!chiede_togli(a)) { a->togli_da = a->adesso ? a->adesso : 1; a->sordo = a->adesso; break; } // una misura costa otto secondi e una camminata
        a->togli_da = 0;
        if (a->scelta < a->n_stanze) {
          memmove(a->stanze + a->scelta, a->stanze + a->scelta + 1, sizeof a->stanze[0] * (size_t)(a->n_stanze - a->scelta - 1));
          a->n_stanze--;
          if (a->scelta && a->scelta >= a->n_stanze) a->scelta--;
        }
        break;
      case FAI_NOME:
        if (d < NOMI) {
          if (a->torna == PAGINA_STANZE && a->n_stanze) { a->stanze[a->n_stanze - 1].nome = (int8_t)d; a->stanze[a->n_stanze - 1].numero = (uint8_t)prossimo_numero(a, true, d); }
          if (a->torna == PAGINA_SCIA && a->n_segni) { a->segni[a->n_segni - 1].nome = (int8_t)d; a->segni[a->n_segni - 1].numero = (uint8_t)prossimo_numero(a, false, d); }
        }
        vai(a, a->torna);
        break;
      case FAI_ORA: {
        int o = a->ora / 60, m = a->ora % 60, v = d & 1 ? -1 : 1;
        if (d < 2) o = (o + v + 24) % 24; else m = (m + v + 60) % 60;
        a->ora = (int16_t)(o * 60 + m);
        break;
      }
      case FAI_REGOLA: a->regola = a->ora; vai(a, PAGINA_STELLA); break;
      case FAI_SPIEGA: if (a->pagina == PAGINA_SPIEGA) vai(a, a->torna); else { a->torna = a->pagina; vai(a, PAGINA_SPIEGA); } break;
      default: break;
    }
    return;
  }
  if (a->pagina == PAGINA_ARCO && y > 134) { // si tocca un canale sull'arco e viene in cima
    int dx = x - 160, dy = y - 420, z = dx * dx + dy * dy < 178 * 178 ? 0 : 1, quanti = z ? ARIA_CANALI - CANALI_24 : CANALI_24;
    int32_t an = (int16_t)(direzione(dy, dx) + 16384);
    a->arco_banda = (uint8_t)z;
    a->arco_i[z] = (uint8_t)((a->arco_i[z] + (an * quanti + (an < 0 ? -GIRO / 2 : GIRO / 2)) / GIRO + quanti) % quanti);
  }
}

static void trascina(App *a, int dx, int dy, int x, int y) {
  if (a->pagina == PAGINA_SCELTA) { a->elenco_y += dy; return; }
  if (a->pagina == PAGINA_ORBITA && y < 370) {
    int32_t giro = (ang)(-16384 - direzione(y - 188, x - 160));
    a->indietro = tra((int32_t)((int64_t)giro * 40000 / 60293) / PASSO_MS, 0, 40000 / PASSO_MS - 1);
    a->indietro_fine = a->adesso + 6000;
  }
  if (a->pagina == PAGINA_ARCO) {
    if (!a->arco_preso) { int u = a->dito.da_x - 160, v = a->dito.da_y - 420; a->arco_banda = u * u + v * v >= 178 * 178; a->arco_preso = true; }
    int z = a->arco_banda, quanti = z ? ARIA_CANALI - CANALI_24 : CANALI_24;
    a->arco_off[z] += dx * 10430 / (z ? 226 : 128);
    int32_t passo = GIRO / quanti, s = (a->arco_off[z] + (a->arco_off[z] < 0 ? -passo / 2 : passo / 2)) / passo;
    if (s) { a->arco_i[z] = (uint8_t)(((a->arco_i[z] - s) % quanti + quanti) % quanti); a->arco_off[z] -= s * passo; }
  }
}

void app_dito(App *a, Aria *aria, bool giu, int x, int y, uint32_t adesso) {
  if (giu && !a->dito.giu) {
    a->dito.giu = true;
    a->dito.mosso = a->dito.tenuto = false;
    a->dito.ignora = adesso - a->sordo < SORDO_MS;
    if (!a->dito.ignora) a->musica = false;
    a->dito.x = a->dito.da_x = x;
    a->dito.y = a->dito.da_y = y;
    a->dito.quando = adesso;
    if (a->pagina == PAGINA_SCELTA && y > 100 && !a->dito.ignora) a->elenco_fermo = true;
  } else if (giu && !a->dito.ignora) {
    if (!a->dito.mosso && !a->dito.tenuto && (x - a->dito.da_x > MOSSO || a->dito.da_x - x > MOSSO || y - a->dito.da_y > MOSSO || a->dito.da_y - y > MOSSO)) a->dito.mosso = true;
    if (a->dito.mosso) trascina(a, x - a->dito.x, y - a->dito.y, x, y);
    else if (!a->dito.tenuto && adesso - a->dito.quando > TIENI_MS && (a->pagina == PAGINA_ORA || (a->pagina == PAGINA_STANZE && y < 370 && (x < 264 || y >= 82)))) { // altrove, «?» compreso, un tocco lungo è un tocco
      a->dito.tenuto = true;
      if (a->pagina == PAGINA_STANZE && !a->misura_da && a->n_stanze < STANZE_MAX && a->q.sentita) { a->misura_da = adesso ? adesso : 1; a->misura_passo = aria->n; a->vuota_da = 0; }
    }
    if (a->dito.tenuto && a->pagina == PAGINA_ORA && adesso - a->dito.quando > 110) { a->dito.quando = adesso; tocca(a, aria, x, y); } // tenendo premuto l'ora corre
    a->dito.x = x;
    a->dito.y = y;
  } else if (!giu && a->dito.giu) {
    a->dito.giu = false;
    a->arco_preso = false;
    a->arco_off[0] = a->arco_off[1] = 0;
    if (!a->dito.mosso && !a->dito.tenuto && !a->dito.ignora) tocca(a, aria, a->dito.da_x, a->dito.da_y);
  }
}

// ---- Una immagine ------------------------------------------------------------------------------------------------------------------
void app_disegna(App *a, Aria *aria, const Scheda *s, Tela *t, uint32_t adesso) {
  a->dt = tra((int32_t)(adesso - a->ultimo), 0, 200);
  a->ultimo = a->adesso = adesso;
  aria_quadro(aria, &a->q);
  if (a->misura_da && adesso - a->misura_da >= MISURA_MS) misura_fatta(a, aria);
  if (a->pagina == PAGINA_NOME && adesso - a->da > NOME_MS) vai(a, a->torna); // chi cammina non deve per forza scegliere
  if ((a->pagina != PAGINA_ORBITA && a->pagina != PAGINA_SPIEGA) || !s->audio) a->suona = false;

  tela_pulisci(t);
  a->n_zone = 0;
  for (uint32_t i = 0; i < 16; i++) { // qualche stella del cielo respira
    int p = 128 + (127 * seno((ang)(fase(adesso, RAD_S(.7) + caso(i) / 25) + i * 20861)) >> 14);
    luce(t, BIANCO, (fis)(caso(i * 2 + 31) * FIS(LARGO) >> 16), (fis)((uint64_t)caso(i * 2 + 32) * FIS(ALTO) >> 16), FIS(1.7), p >> 1);
  }
  // Dove deve stare la stella: ci arriva in un terzo di secondo.
  int k = minimo(256, a->dt * 8 * 256 / 1000), f = adesso - a->da < 350 ? (int)(adesso - a->da) * 255 / 350 : 255;
  for (int i = 0; i < 3; i++) a->stella[i] += (FIS(POSTO[a->pagina][i]) - a->stella[i]) * k >> 8;
  if (a->pagina != PAGINA_AVVIO) polare(t, a->stella[0], a->stella[1], a->stella[2], adesso, 255, a->densita);
  switch (a->pagina) {
    case PAGINA_AVVIO: p_avvio(a, t, 255); break;
    case PAGINA_PERMESSO: p_permesso(a, t, s, f); break;
    case PAGINA_SCELTA: p_scelta(a, aria, t, f); break;
    case PAGINA_ORBITA: p_orbita(a, aria, t, s, f); break;
    case PAGINA_ARCO: p_arco(a, t, s, f); break;
    case PAGINA_RUMORE: p_rumore(a, aria, t, s, f); break;
    case PAGINA_SCIA: p_scia(a, aria, t, f); break;
    case PAGINA_STANZE: p_stanze(a, t, s, f); break;
    case PAGINA_NOME: p_nome(a, t, f); break;
    case PAGINA_ORA: p_ora(a, t, f); break;
    case PAGINA_SPIEGA: p_spiega(a, t, f); break;
    default: p_stella(a, t, s, f);
  }
  if (SPIEGA[a->pagina].titolo && !a->misura_da) aiuto(a, t, f);
  const Pagina p = a->pagina == PAGINA_SPIEGA ? a->torna : a->pagina; // chi legge la spiegazione non perde l'ascolto
  a->modo = p <= PAGINA_PERMESSO ? ASCOLTO_FERMO : p == PAGINA_SCELTA ? ASCOLTO_CERCA : p == PAGINA_ARCO ? ASCOLTO_GIRA : ASCOLTO_SEGUE;
}
