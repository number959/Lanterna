#include "tela.h"
#include "luci.h"
#include <string.h>

// Sulla scheda le funzioni che girano per ogni punto stanno nella memoria veloce: lo decide CMakeLists.txt.
#ifndef VELOCE
#define VELOCE
#endif

static const uint32_t INK[INCHIOSTRI] = {0xA9B8CD, 0x7CC8FF, 0xB9C6FF, 0xFEC783, 0xFF967D, 0xEAF3FF, 0xA8BEDB, 0x5CC8FF};
static const uint8_t GRANO_TINTA[TINTE][3] = {{231, 241, 255}, {125, 202, 255}, {254, 202, 136}, {255, 156, 135}, {185, 187, 255}, {169, 185, 210}, {79, 125, 202}};
static const uint32_t NEBBIA_TINTA[TINTE] = {0xE2EEFF, 0x60BEFF, 0xFEBE6E, 0xFF866C, 0xAAACFF, 0x96AAC8, 0x2860BE};
enum { BUIO = 0x020714 };

// ---- Colori impacchettati, 0x00RRGGBB ----
static inline uint32_t scala(uint32_t c, uint32_t a) { return (((c & 0xFF00FF) * a >> 8) & 0xFF00FF) | (((c & 0x00FF00) * a >> 8) & 0x00FF00); }
/** Somma di luci: ogni colore si ferma al massimo invece di ricominciare da capo. */
static inline uint32_t somma(uint32_t a, uint32_t b) {
  uint32_t s = a + b, r = (a ^ b ^ s) & 0x01010100;
  return r ? (s - r) | (r - (r >> 8)) : s;
}
/** Da a a b, k da 0 a 256. */
static inline uint32_t verso(uint32_t a, uint32_t b, uint32_t k) {
  uint32_t rb = a & 0xFF00FF, g = a & 0x00FF00;
  rb += ((b & 0xFF00FF) - rb) * k >> 8;
  g += ((b & 0x00FF00) - g) * k >> 8;
  return (rb & 0xFF00FF) | (g & 0x00FF00);
}

void tela_pulisci(Tela *t) {
  t->n_grandi = t->n_nebbie = t->n_scritte = t->n_lettere = t->perse = 0;
  memcpy(t->luci, CIELO_POLVERE, sizeof CIELO_POLVERE);
  t->n_luci = CIELO_GRANI;
}

static void grande(Tela *t, Tinta c, fis x, fis y, fis rx, fis ry, int a) {
  if (a <= 0 || x + rx < 0 || y + ry < 0 || x - rx > FIS(LARGO) || y - ry > FIS(ALTO)) return;
  if (t->n_grandi == GRANDI_MAX) { t->perse++; return; }
  t->grandi[t->n_grandi++] = (Grande){(int16_t)(x >> 4), (int16_t)(y >> 4), (int16_t)massimo(rx >> 4, 1), (int16_t)massimo(ry >> 4, 1), (uint8_t)minimo(a, 255), c};
}

void luce(Tela *t, Tinta c, fis x, fis y, fis r, int a) {
  if (a < 3 || x < -768 || y < -768 || x > FIS(LARGO + 3) || y > FIS(ALTO + 3)) return;
  if (r > FIS(2.4)) { grande(t, c, x, y, r, r, a); return; }
  if (t->n_luci == LUCI_MAX) { t->perse++; return; }
  t->luci[t->n_luci++] = (Luce){(int16_t)(x >> 4), (int16_t)(y >> 4), (uint8_t)tra((r - FIS(.5) + 32) >> 6, 0, GRANO_RAGGI - 1), (uint8_t)minimo(a, 255), c, 0};
}

void raggio(Tela *t, Tinta c, fis x, fis y, fis lungo, fis spesso, int a, bool verticale) {
  spesso = massimo(spesso, FIS(1.3)); // più sottile sparirebbe tra un punto e l'altro
  grande(t, c, x, y, verticale ? spesso : lungo, verticale ? lungo : spesso, a);
}

void nebbia(Tela *t, Tinta c, fis x, fis y, fis r, int a) {
  if (a < 3) return;
  if (t->n_nebbie == NEBBIE_MAX) { t->perse++; return; }
  t->nebbie[t->n_nebbie].x = (int16_t)INTERO(x);
  t->nebbie[t->n_nebbie].y = (int16_t)INTERO(y);
  t->nebbie[t->n_nebbie].r = (int16_t)massimo(INTERO(r), 12);
  t->nebbie[t->n_nebbie].a = (uint8_t)minimo(a, 255);
  t->nebbie[t->n_nebbie++].c = c;
}

void tela_pronta(Tela *t) {
  enum { CX = LARGO / 8 + 1, CY = ALTO / 8 + 1 };
  memcpy(t->fondo, CIELO, sizeof CIELO);
  for (int i = 0; i < t->n_nebbie; i++) {
    int x = t->nebbie[i].x, y = t->nebbie[i].y, r = t->nebbie[i].r, r2 = r * r;
    uint32_t c = NEBBIA_TINTA[t->nebbie[i].c];
    for (int j = massimo((y - r) / 8, 0); j < CY && j * 8 <= y + r; j++)
      for (int k = massimo((x - r) / 8, 0); k < CX && k * 8 <= x + r; k++) {
        int d = (k * 8 - x) * (k * 8 - x) + (j * 8 - y) * (j * 8 - y);
        if (d < r2) t->fondo[j * CX + k] = somma(t->fondo[j * CX + k], scala(c, (uint32_t)NEBBIA[(d << 8) / r2] * t->nebbie[i].a >> 8));
      }
  }
}

// ---- Scritte ----
static int segno(const uint8_t **p) {
  const uint8_t *s = *p;
  uint32_t c = *s++;
  int altri = c < 0x80 ? 0 : c >= 0xF0 ? 3 : c >= 0xE0 ? 2 : c >= 0xC0 ? 1 : -1;
  if (altri < 0) c = '?';
  else if (altri) {
    c &= 0x3F >> altri;
    while (altri-- && (*s & 0xC0) == 0x80) c = c << 6 | (*s++ & 0x3F);
  }
  *p = s;
  if (c >= 32 && c < 127) return (int)c - 32;
  int a = 95, b = SEGNI - 1;
  while (a <= b) {
    int m = (a + b) / 2;
    if (CODICI[m] == c) return m;
    if (CODICI[m] < c) a = m + 1;
    else b = m - 1;
  }
  return '?' - 32;
}
static int stretta(const Taglio *f, int a, int b) {
  const Coppia *c = COPPIE + f->coppie;
  int i = 0, j = f->n_coppie - 1, k = a << 8 | b;
  while (i <= j) {
    int m = (i + j) / 2, v = c[m].a << 8 | c[m].b;
    if (v == k) return c[m].k;
    if (v < k) i = m + 1;
    else j = m - 1;
  }
  return 0;
}
static inline const Glifo *glifo(const Taglio *f, int s, int fase) { return &GLIFI[f->glifi + s * f->fasi + fase]; }

/** Larghezza in sedicesimi di punto, fino a `fine`. */
static int misura(Carattere c, const char *s, const char *fine) {
  const Taglio *f = &TAGLI[c];
  const uint8_t *p = (const uint8_t *)s;
  int w = 0, prima = -1;
  while (*p && (const char *)p < fine) {
    int g = segno(&p);
    if (prima >= 0) w += stretta(f, prima, g);
    w += glifo(f, g, 0)->avanza;
    prima = g;
  }
  return w;
}
int larga(Carattere f, const char *s) { return (misura(f, s, s + strlen(s)) + 15) >> 4; }

static int riga(Tela *t, Carattere f, const char *s, const char *fine, int x, int y, Inchiostro ink, Lato lato, int a) {
  int w = misura(f, s, fine), x16 = x * 16 - (lato == DESTRA ? w : lato == CENTRO ? w / 2 : 0);
  if (a >= 5) {
    if (t->n_scritte == SCRITTE_MAX) { t->perse++; return x; }
    Scritta *q = &t->scritte[t->n_scritte++];
    *q = (Scritta){(int16_t)(x16 >> 2), (int16_t)y, f, ink, (uint8_t)minimo(a, 255), 0, t->n_lettere};
    const uint8_t *p = (const uint8_t *)s;
    while (*p && (const char *)p < fine && q->n < 255) {
      if (t->n_lettere == LETTERE_MAX) { t->perse++; break; }
      t->lettere[t->n_lettere++] = (uint8_t)segno(&p);
      q->n++;
    }
  }
  return (x16 + w + 15) >> 4;
}
int scrivi(Tela *t, Carattere f, const char *s, int x, int y, Inchiostro ink, Lato lato, int a) { return riga(t, f, s, s + strlen(s), x, y, ink, lato, a); }

/** Dove finisce la riga che comincia in s: `*poi` è l'inizio della prossima. */
static const char *a_capo(Carattere f, const char *s, int max, const char **poi) {
  const char *buono = NULL, *p = s;
  for (;; p++)
    if (*p == ' ' || !*p) {
      if (buono && misura(f, s, p) > max * 16) { *poi = buono + 1; return buono; }
      buono = p;
      if (!*p) { *poi = p; return p; }
    }
}
int scrivi_righe(Tela *t, Carattere f, const char *s, int x, int y, int max, int passo, Inchiostro ink, Lato lato, int a) {
  while (*s) {
    const char *poi, *fine = a_capo(f, s, max, &poi);
    riga(t, f, s, fine, x, y, ink, lato, a);
    y += passo;
    s = poi;
  }
  return y;
}
int conta_righe(Carattere f, const char *s, int max) {
  int n = 0;
  for (const char *poi; *s; s = poi, n++) a_capo(f, s, max, &poi);
  return n;
}

// ---- Dalle liste ai punti, una striscia per volta ----
static VELOCE void s_fondo(const Tela *t, int y0, int alto, uint32_t *v) {
  enum { CX = LARGO / 8 + 1 };
  for (int y = y0; y < y0 + alto; y++) {
    const uint32_t *su = &t->fondo[(y >> 3) * CX], *giu = su + CX;
    uint32_t k = (uint32_t)(y & 7) * 32;
    uint32_t a = verso(su[0], giu[0], k);
    for (int i = 0; i < CX - 1; i++, v += 8) {
      uint32_t b = verso(su[i + 1], giu[i + 1], k);
      if (a == b) for (int j = 0; j < 8; j++) v[j] = a;
      else {
        // Otto passi dritti da a a b, con otto bit di resto per colore. Rosso e blu vanno insieme: il blu non esce mai dai suoi 16 bit.
        uint32_t rb = (a & 0xFF00FF) << 8, g = a & 0xFF00, drb = ((b & 0xFF00FF) - (a & 0xFF00FF)) << 5, dg = ((b & 0xFF00) - g) >> 3;
#define PASSO(j) v[j] = (rb >> 8 & 0xFF00FF) | (g & 0xFF00); rb += drb; g += dg
        PASSO(0); PASSO(1); PASSO(2); PASSO(3); PASSO(4); PASSO(5); PASSO(6); PASSO(7);
#undef PASSO
      }
      a = b;
    }
  }
}

static VELOCE void s_grandi(const Tela *t, int y0, int alto, uint32_t *v) {
  for (int i = 0; i < t->n_grandi; i++) {
    const Grande *q = &t->grandi[i];
    int a = massimo((q->y - q->ry) >> 4, y0), b = minimo((q->y + q->ry) >> 4, y0 + alto - 1);
    if (a > b) continue;
    int x0 = massimo((q->x - q->rx) >> 4, 0), x1 = minimo((q->x + q->rx) >> 4, LARGO - 1);
    int32_t ix = (1 << 20) / q->rx, iy = (1 << 20) / q->ry;
    const uint32_t *forma = LUCE[q->c];
    uint32_t forza = q->a + 1u;
    for (int y = a; y <= b; y++) {
      int32_t dy = ((y * 16 + 8 - q->y) * iy) >> 10, dy2 = dy * dy;
      int32_t dx = (x0 * 16 + 8 - q->x) * ix;
      uint32_t *p = v + (y - y0) * LARGO + x0;
      for (int x = x0; x <= x1; x++, p++, dx += 16 * ix) {
        int32_t d = dx >> 10;
        uint32_t u = (uint32_t)(d * d + dy2) >> 12;
        if (u < 256) *p = somma(*p, scala(forma[u], forza));
      }
    }
  }
}

static VELOCE void s_luci(const Tela *t, int y0, int alto, uint32_t *v) {
  const Luce *q = t->luci, *fine = q + t->n_luci;
  int sotto = y0 * 16 - 64, sopra = (y0 + alto) * 16 + 32;
  for (; q < fine; q++) {
    if (q->y < sotto || q->y >= sopra) continue;
    const uint8_t *m = GRANI[q->r][(q->y >> 2 & 3) << 2 | (q->x >> 2 & 3)], *k = GRANO_TINTA[q->c];
    uint32_t a = q->a + 1u, rb = (k[0] * a >> 8) << 16 | (k[2] * a >> 8), g = k[1] * a >> 8;
    int x = (q->x >> 4) - 2, y = (q->y >> 4) - 2 - y0;
    for (int j = 0; j < GRANO_LATO; j++, y++, m += GRANO_LATO) {
      if ((unsigned)y >= (unsigned)alto) continue;
      uint32_t *p = v + y * LARGO + x;
      for (int i = 0; i < GRANO_LATO; i++) {
        uint32_t f = m[i];
        if (f && (unsigned)(x + i) < LARGO) p[i] = somma(p[i], ((rb * f >> 8) & 0xFF00FF) | (g * f & 0xFF00));
      }
    }
  }
}

static VELOCE void s_scritte(const Tela *t, int y0, int alto, uint32_t *v) {
  for (int giro = 0; giro < 2; giro++) // prima tutti gli aloni scuri, poi le lettere: così un alone non mangia la lettera accanto
    for (int i = 0; i < t->n_scritte; i++) {
      const Scritta *q = &t->scritte[i];
      const Taglio *f = &TAGLI[q->font];
      if ((!giro && f->ombra < 0) || q->y + f->px / 2 + 8 < y0 || q->y - f->px - f->px / 4 - 8 > y0 + alto) continue;
      int pen = q->x * 4, prima = -1;
      for (int n = 0; n < q->n; n++) {
        int s = t->lettere[q->da + n];
        if (prima >= 0) pen += stretta(f, prima, s);
        prima = s;
        const Glifo *g;
        int x;
        if (giro) {
          int passo = 16 / f->fasi, fase = pen + passo / 2;
          g = glifo(f, s, (fase & 15) / passo);
          x = (fase >> 4) + g->x;
        } else {
          g = &GLIFI[f->ombra + s];
          x = ((pen + 8) >> 4) + g->x;
        }
        pen += glifo(f, s, 0)->avanza;
        if (!g->w || x >= LARGO || x + g->w * (giro ? 1 : 2) <= 0) continue;
        const uint8_t *m = PUNTI + g->da;
        int passo = (g->w + 1) / 2, y = q->y + g->y - y0;
        if (giro) {
          uint32_t ink = INK[q->ink], forza = (q->a * 273u) >> 8; // 15 * 273 / 16 = 256
          for (int r = 0; r < g->h; r++, y++, m += passo) {
            if ((unsigned)y >= (unsigned)alto) continue;
            uint32_t *p = v + y * LARGO + x;
            for (int c = 0; c < g->w; c++) {
              uint32_t k = m[c >> 1] >> (c & 1) * 4 & 15;
              if (k && (unsigned)(x + c) < LARGO) p[c] = verso(p[c], ink, k * forza >> 4);
            }
          }
        } else {
          uint32_t forza = q->a * 14u; // al massimo 0,82
          for (int r = 0; r < g->h * 2; r++, y++) {
            if ((unsigned)y >= (unsigned)alto) continue;
            const uint8_t *mm = m + (r >> 1) * passo;
            uint32_t *p = v + y * LARGO + x;
            for (int c = 0; c < g->w; c++, p += 2) { // ogni punto dell'alone ne copre due per riga: stessa forza, conti fatti una volta
              uint32_t k = mm[c >> 1] >> (c & 1) * 4 & 15;
              if (!k) continue;
              k = k * forza >> 8;
              const uint32_t resta = 256 - k, rb = (BUIO & 0xFF00FF) * k, verde = (BUIO & 0xFF00) * k;
              for (int i = 0; i < 2; i++)
                if ((unsigned)(x + 2 * c + i) < LARGO)
                  p[i] = (((p[i] & 0xFF00FF) * resta + rb) & 0xFF00FF00) >> 8 | (((p[i] & 0xFF00) * resta + verde) >> 8 & 0xFF00);
            }
          }
        }
      }
    }
}

/** Da 8 bit per colore ai 16 dello schermo. I bit che si perdono si spargono su quattro per quattro punti: le sfumature del cielo restano lisce. */
static VELOCE void s_punti(int y0, int alto, uint16_t *dove, const uint32_t *v) {
  static const uint8_t RETE[4][4] = {{0, 8, 2, 10}, {12, 4, 14, 6}, {3, 11, 1, 9}, {15, 7, 13, 5}};
  for (int y = y0; y < y0 + alto; y++) {
    uint32_t r[4];
    for (int i = 0; i < 4; i++) r[i] = (RETE[y & 3][i] >> 1) * 0x010001u | (uint32_t)(RETE[y & 3][i] >> 2) << 8;
    for (int x = 0; x < LARGO; x += 4, v += 4, dove += 4) { // quattro per volta: il cielo è scuro, e sotto metà luce una somma non può uscire
      const bool chiari = (v[0] | v[1] | v[2] | v[3]) & 0x808080;
#define PUNTO(i) { \
        const uint32_t p = chiari ? somma(v[i], r[i]) : v[i] + r[i], rb = p & 0xF800F8, g = p & 0xFC00; \
        dove[i] = (uint16_t)(rb >> 16 | rb << 5 | g >> 13 | g << 3); }
      if (chiari) { PUNTO(0) PUNTO(1) PUNTO(2) PUNTO(3) }
      else { PUNTO(0) PUNTO(1) PUNTO(2) PUNTO(3) }
#undef PUNTO
    }
  }
}

VELOCE void tela_striscia(const Tela *t, int y, int alto, uint16_t *dove, uint32_t *appoggio) {
  s_fondo(t, y, alto, appoggio);
  s_grandi(t, y, alto, appoggio);
  s_luci(t, y, alto, appoggio);
  s_scritte(t, y, alto, appoggio);
  s_punti(y, alto, dove, appoggio);
}
