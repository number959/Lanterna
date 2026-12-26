#include <math.h>
#include "mate.h"
#include "prova.h"

int main(void) {
  for (int i = 0; i < 65536; i += 37) {
    double v = i * 2 * 3.14159265358979 / 65536;
    VICINO(seno((ang)i), lrint(sin(v) * 16384), 3);
    VICINO(coseno((ang)i), lrint(cos(v) * 16384), 3);
  }
  for (int i = 0; i < 4000; i++) { // l'angolo di un dito: mezzo grado basta e avanza
    int x = (int)caso((uint32_t)i) - 32768, y = (int)caso((uint32_t)i + 9000) - 32768;
    int vero = (int)lrint(atan2(y, x) * 32768 / 3.14159265358979);
    VICINO((int16_t)(direzione(y, x) - vero), 0, 91);
  }
  UGUALE(direzione(0, 0), 0);
  UGUALE(direzione(0, 5), 0);
  UGUALE(direzione(5, 0), 16384);
  UGUALE(direzione(0, -5), 32768);
  UGUALE(direzione(-5, 0), 49152);
  for (uint32_t v = 0; v < 70000; v += 7) UGUALE(radice(v), (uint32_t)sqrt(v));
  UGUALE(radice(0xFFFFFFFFu), 65535);
  UGUALE(radice(4000000000u), 63245);
  UGUALE(mappa(5, 0, 10, 0, 100), 50);
  UGUALE(mappa(-5, 0, 10, 0, 100), 0);
  UGUALE(mappa(50, 0, 10, 0, 100), 100);
  UGUALE(mappa(FIS(-64), FIS(-84), FIS(-44), FIS(146), FIS(88)), FIS(117)); // al contrario: più debole, più lontano
  UGUALE(mappa(3, 7, 7, 11, 22), 11);
  UGUALE(mappa(FIS(-32768), FIS(-84), FIS(-44), 0, 256), 0);
  UGUALE(morbida(-9), 0);
  UGUALE(morbida(0), 0);
  UGUALE(morbida(128), 128);
  UGUALE(morbida(256), 256);
  UGUALE(morbida(900), 256);
  uint64_t somma = 0;
  for (uint32_t i = 0; i < 20000; i++) somma += caso(i);
  VICINO(somma / 20000, 32768, 700);
  for (fis x = 0; x < 256 * 40; x += 8) VICINO(onda(x + 8), onda(x), 65535 / 16); // non salta
  UGUALE(INTERO(FIS(-67.5)), -67);
  UGUALE(INTERO(FIS(-67.6)), -68);
  FINE("mate");
}
