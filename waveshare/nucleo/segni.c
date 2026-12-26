#include "segni.h"
#include "luci.h"

const Tinta LUME[5] = {GRIGIO, CIANO, LILLA, AMBRA, CORALLO};
const Inchiostro COLORE[5] = {INK_NIENTE, INK_OK, INK_INFO, INK_ATTENZIONE, INK_PROBLEMA};

static inline fis giro_x(fis x, fis r, ang a) { return x + (fis)(((int64_t)r * coseno(a)) >> 14); }
static inline fis giro_y(fis y, fis r, ang a) { return y + (fis)(((int64_t)r * seno(a)) >> 14); }

void astro(Tela *t, fis x, fis y, fis r, Tono tono, uint32_t ms, int a) {
  Tinta k = LUME[tono];
  nebbia(t, k, x, y, r * 7, a >> 1);
  if (tono == TONO_OK || tono == TONO_INFO) {
    fis lungo = per(r, 1520 + ((169 * seno((ang)(fase(ms, RAD_S(1.9)) + x * 41))) >> 14));
    raggio(t, k, x, y, lungo, per(r, FIS(.26)), a * 243 >> 8, false);
    raggio(t, k, x, y, lungo, per(r, FIS(.26)), a * 243 >> 8, true);
    luce(t, k, x, y, per(r, FIS(2.6)), a * 180 >> 8);
    luce(t, BIANCO, x, y, per(r, FIS(1.35)), a);
  } else if (tono == TONO_ATTENZIONE) {
    luce(t, k, x, y, per(r, FIS(2.8)), a >> 1);
    luce(t, BIANCO, x, y, per(r, FIS(1.05)), a);
    for (int i = 0; i < 26; i++) {
      ang an = (ang)(i * 5041 + (i < 13 ? fase(ms, RAD_S(.25)) : -fase(ms, RAD_S(.18))));
      fis ra = per(r, i < 13 ? FIS(1.35) : FIS(1.95));
      luce(t, k, giro_x(x, ra, an), giro_y(y, ra, an), per(r, FIS(.3)), a * 230 >> 8);
    }
  } else if (tono == TONO_PROBLEMA) {
    luce(t, k, x, y, per(r, FIS(2.8)), a * 140 >> 8);
    luce(t, BIANCO, x, y, per(r, FIS(.95)), a);
    for (int i = 0; i < 8; i++) { // quattro raggi storti: otto fili che si spengono andando fuori
      ang an = (ang)(i * 8192 + 9400);
      fis lungo = per(r, FIS(3.4) + (int32_t)(onda((fis)(ms * 3 * 256 / 1000) + (i & 3) * 2304) * 205 >> 16));
      for (fis d = FIS(1); d < lungo; d += FIS(1.6)) {
        int resta = 256 - (int)((int64_t)d * 256 / lungo);
        luce(t, k, giro_x(x, d, an), giro_y(y, d, an), FIS(1), a * resta * 200 >> 16);
      }
    }
    for (uint32_t i = 0; i < 18; i++) {
      ang an = (ang)caso(i);
      fis ra = per(r, FIS(1.6) + (int32_t)(caso(i + 50) * 563 >> 16) + ((128 * seno((ang)(fase(ms, RAD_S(5)) + i * 10430))) >> 14));
      luce(t, k, giro_x(x, ra, an), giro_y(y, ra, an), per(r, FIS(.24)), a * 205 >> 8);
    }
  } else
    for (int i = 0; i < 14; i++) {
      ang an = (ang)(i * 4681 + fase(ms, RAD_S(.1)));
      luce(t, k, giro_x(x, per(r, FIS(1.5)), an), giro_y(y, per(r, FIS(1.5)), an), per(r, FIS(.28)), a * 180 >> 8);
    }
}

void stellina(Tela *t, Tinta c, fis x, fis y, fis r, int a) {
  raggio(t, c, x, y, per(r, FIS(3.4)), per(r, FIS(.3)), a * 205 >> 8, false);
  raggio(t, c, x, y, per(r, FIS(3.4)), per(r, FIS(.3)), a * 205 >> 8, true);
  luce(t, c, x, y, per(r, FIS(1.8)), a * 154 >> 8);
  luce(t, BIANCO, x, y, r, a);
}

void punti(Tela *t, Tinta c, fis x1, fis y1, fis x2, fis y2, int a, fis passo) {
  int32_t dx = (x2 - x1) >> 4, dy = (y2 - y1) >> 4;
  int n = massimo((int)(radice((uint32_t)(dx * dx + dy * dy)) * 16) / passo, 1);
  for (int i = 0; i <= n; i++) luce(t, c, x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n, FIS(1), a);
}

void polare(Tela *t, fis x, fis y, fis r, uint32_t ms, int a, int densita) {
  static const int8_t V[8][2] = {{0, -100}, {39, -35}, {100, 0}, {39, 35}, {0, 100}, {-39, 35}, {-100, 0}, {-39, -35}};
  bool grossa = r > FIS(60);
  int R = INTERO(r), n = minimo(STELLA_GRANI, R * R * 4 / 25 + 60) * densita >> 8;
  nebbia(t, BLU, x, y, r * 3 / 2, a >> 1);
  for (int i = 0; i < n; i++) {
    int c = STELLA[i].c;
    int forza = 51 + (c >> 1) + ((77 * seno((ang)(fase(ms, RAD_S(.6) + (uint32_t)c * 10) + i * 10430))) >> 14);
    luce(t, c > 154 ? BIANCO : CIANO, x + r * STELLA[i].x / 127, y + r * STELLA[i].y / 127, grossa ? FIS(1.15) : FIS(.9), a * forza >> 8);
  }
  for (int i = 0; i < 8; i++) {
    const int8_t *p = V[i], *q = V[(i + 1) & 7];
    punti(t, CIANO, x + r * p[0] / 100, y + r * p[1] / 100, x + r * q[0] / 100, y + r * q[1] / 100, a >> 1, grossa ? FIS(3.6) : FIS(3));
  }
  raggio(t, BIANCO, x, y, per(r, FIS(.98)), r / 62, a * 230 >> 8, false);
  raggio(t, BIANCO, x, y, per(r, FIS(.98)), r / 62, a * 230 >> 8, true);
  luce(t, CIANO, x, y, per(r, FIS(.3)), a * 154 >> 8);
  luce(t, BIANCO, x, y, per(r, FIS(.13)), a);
}

void polvere(Tela *t, Tinta c, fis x1, fis y1, fis x2, fis y2, int n, fis largo, int a, uint32_t ms, uint32_t seme) {
  for (uint32_t i = 0; i < (uint32_t)n; i++) {
    uint32_t u = (caso(i + seme) + (ms * 52 >> 4)) & 0xFFFF; // un cinquantesimo di strada al secondo... per venti: si vede appena
    ang an = (ang)caso(i * 3 + seme + 11);
    fis d = (fis)((int64_t)largo * ((int32_t)(caso(i * 5 + seme + 7) + caso(i * 7 + seme + 3)) - 19660) >> 16) * 4 / 5;
    int bordo = (int)minimo(256, minimo((int32_t)u, 65535 - (int32_t)u) * 9 >> 8);
    int forza = (64 + (int)(caso(i + seme + 17) * 192 >> 16)) * bordo >> 8;
    luce(t, caso(i + seme + 99) > 47000 ? BIANCO : c, giro_x(x1 + (fis)((int64_t)(x2 - x1) * u >> 16), d, an), giro_y(y1 + (fis)((int64_t)(y2 - y1) * u >> 16), d, an), 170 + (fis)(caso(i + seme + 31) * 253 >> 16), a * forza >> 8);
  }
}

void etichetta(Tela *t, const char *nome, const char *valore, int x, int y, Tono tono, Lato lato, int a) {
  scrivi(t, FORTE, nome, x, y, COLORE[tono], lato, a);
  scrivi(t, TESTO, valore, x, y + 20, COLORE[tono], lato, a * 236 >> 8);
}

int comando(Tela *t, const char *s, int x, int y, Lato lato, int a) {
  int w = larga(TESTO, s), da = lato == DESTRA ? x - w : lato == CENTRO ? x - w / 2 : x;
  scrivi(t, TESTO, s, da, y, INK_TESTO, SINISTRA, a);
  punti(t, CIANO, FIS(da), FIS(y + 7), FIS(da + w), FIS(y + 7), a * 235 >> 8, FIS(1.5));
  return w;
}
