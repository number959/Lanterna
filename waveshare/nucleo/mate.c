#include "mate.h"
#include "luci.h"

int32_t seno(ang a) {
  uint32_t q = a >> 14, r = a & 16383;
  if (q & 1) r = 16384 - r;
  uint32_t i = r >> 6, f = r & 63;
  int32_t v = SENI[i];
  if (f) v += ((SENI[i + 1] - v) * (int32_t)f) >> 6;
  return q & 2 ? -v : v;
}

ang direzione(int32_t y, int32_t x) {
  uint32_t ax = x < 0 ? -(uint32_t)x : (uint32_t)x, ay = y < 0 ? -(uint32_t)y : (uint32_t)y;
  if (!ax && !ay) return 0;
  uint32_t g = ax > ay ? ax : ay, p = ax > ay ? ay : ax;
  while (g > 0xFFFF) { g >>= 1; p >>= 1; }
  // Arcotangente tra 0 e 1 con un errore sotto un quarto di grado: per un dito e per le stelle basta.
  int32_t z = (int32_t)((p << 14) / g);
  int32_t a = (z * (8192 + ((2847 * (16384 - z)) >> 14))) >> 14;
  if (ay > ax) a = 16384 - a;
  if (x < 0) a = 32768 - a;
  return (ang)(y < 0 ? -a : a);
}

uint32_t radice(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  for (; b; b >>= 2) {
    if (v >= r + b) { v -= r + b; r = (r >> 1) + b; }
    else r >>= 1;
  }
  return r;
}

fis mappa(fis v, fis a, fis b, fis c, fis d) {
  if (a == b) return c;
  int64_t k = ((int64_t)(v - a) << 16) / (b - a);
  k = k < 0 ? 0 : k > 65536 ? 65536 : k;
  return c + (fis)(((int64_t)(d - c) * k) >> 16);
}

int32_t morbida(int32_t k) {
  k = tra(k, 0, 256);
  return (k * k * (768 - 2 * k)) >> 16;
}

uint32_t onda(fis x) {
  uint32_t a = (uint32_t)(x >> 8);
  int32_t da = (int32_t)caso(a + 40), al = (int32_t)caso(a + 41);
  return (uint32_t)(da + (((al - da) * morbida(x & 255)) >> 8));
}
