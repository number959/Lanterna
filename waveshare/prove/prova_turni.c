#include "prova.h"
#include "turni.h"

static Aria a;
static void senti(int id, const char *ssid, int canale, int rssi) {
  Trama t = { .tipo = TRAMA_ANNUNCIO, .beacon = true, .bssid = { 2, (uint8_t)id, 0, 0, 0, 1 }, .canale = (uint8_t)canale, .largo = 20, .rssi = (int8_t)rssi, .rumore = -95, .intervallo = 100, .occupato = -1, .dispositivi = -1 };
  strcpy(t.ssid, ssid); aria_canale(&a, canale_indice(canale), a.adesso); aria_trama(&a, &t, a.adesso);
}
static int volte[ARIA_CANALI];
/** Fa n turni e segna quante volte si va su ogni canale. Restituisce i millisecondi in tutto. */
static int conta(Turni *t, ModoAscolto modo, int n) {
  int ms = 0; memset(volte, 0, sizeof volte);
  while (n--) { Turno u = turni_prossimo(t, modo, &a); if (u.indice >= ARIA_CANALI) { VERO(!"indice fuori"); return 0; } volte[u.indice]++; ms += u.ms; }
  return ms;
}
static bool tutti(int quante, int salvo) { for (int i = 0; i < ARIA_CANALI; i++) if (i != salvo && volte[i] != quante) return false; return true; }

int main(void) {
  Turni t; const int c36 = canale_indice(36), c44 = canale_indice(44), c100 = canale_indice(100);
  aria_avvia(&a, 1000); turni_avvia(&t);
  // prima del permesso la radio non ascolta
  Turno u = turni_prossimo(&t, ASCOLTO_FERMO, &a); UGUALE(ASCOLTO_FERMO, 0); UGUALE(u.indice, 0); UGUALE(u.ms, 200);
  // si cerca: tutti i 39 canali, in fila, 120 ms ciascuno; senza una rete da seguire si cerca in tutti i modi
  UGUALE(conta(&t, ASCOLTO_CERCA, 39), 39 * 120); VERO(tutti(1, -1)); UGUALE(turni_prossimo(&t, ASCOLTO_CERCA, &a).indice, 0);
  conta(&t, ASCOLTO_SEGUE, 78); VERO(tutti(2, -1)); conta(&t, ASCOLTO_GIRA, 39); VERO(tutti(1, -1));

  // si segue: si comincia da casa, 880 ms e poi 120 fuori; in 38 uscite si passa da tutti gli altri
  senti(1, "Casa", 36, -50); senti(2, "Faro", 44, -40); aria_segui(&a, "Casa", 5, 1000);
  Turni nuovi; turni_avvia(&nuovi); UGUALE(turni_prossimo(&nuovi, ASCOLTO_SEGUE, &a).indice, c36);
  u = turni_prossimo(&t, ASCOLTO_SEGUE, &a); UGUALE(u.indice, c36); UGUALE(u.ms, 880);
  u = turni_prossimo(&t, ASCOLTO_SEGUE, &a); VERO(u.indice != c36); UGUALE(u.ms, 120);
  UGUALE(conta(&t, ASCOLTO_SEGUE, 76), 38000); UGUALE(volte[c36], 38); VERO(tutti(1, c36));
  // si gira: mezzo secondo a casa e quattro canali
  while (turni_prossimo(&t, ASCOLTO_GIRA, &a).indice != c36);
  for (int giro = 0; giro < 19; giro++) { for (int i = 0; i < 4; i++) { u = turni_prossimo(&t, ASCOLTO_GIRA, &a); VERO(u.indice != c36); UGUALE(u.ms, 120); } u = turni_prossimo(&t, ASCOLTO_GIRA, &a); UGUALE(u.indice, c36); UGUALE(u.ms, 500); }
  // cercando si passa anche dal canale di casa
  conta(&t, ASCOLTO_CERCA, 39); VERO(tutti(1, -1)); UGUALE(turni_prossimo(&t, ASCOLTO_SEGUE, &a).indice, c36);

  // altri due access point della stessa rete: un'uscita su due è per loro, a turno; quello a 2,4 GHz e quello sullo stesso canale no
  senti(3, "Casa", 44, -70); senti(4, "Casa", 100, -80); senti(5, "Casa", 6, -30); senti(6, "Casa", 36, -80); senti(7, "Casa", 44, -75);
  UGUALE(conta(&t, ASCOLTO_SEGUE, 304), 152000); UGUALE(volte[c36], 152);
  VICINO(volte[c44], 38 + 2, 1); VICINO(volte[c100], 38 + 2, 1); UGUALE(volte[canale_indice(6)], 2);
  conta(&t, ASCOLTO_GIRA, 5 * 38); VERO(tutti(4, c36)); // girando si passa da tutti allo stesso modo

  // la rete non si sente più: può aver cambiato canale, e si passa più tempo a cercarla che ad aspettarla. Un giro di tutti i canali in dieci secondi
  aria_avvia(&a, 1000); turni_avvia(&t); senti(1, "Casa", 36, -50); aria_segui(&a, "Casa", 5, 1000); aria_tempo(&a, 3900); UGUALE(conta(&t, ASCOLTO_SEGUE, 76), 38000);
  aria_tempo(&a, 4100); int giro = conta(&t, ASCOLTO_SEGUE, 76); VERO(tutti(1, c36)); VERO(giro <= 10000);
  aria_avvia(&a, 1000); turni_avvia(&t); senti(1, "Casa", 36, -50); senti(3, "Casa", 44, -70); senti(4, "Casa", 100, -80); aria_segui(&a, "Casa", 5, 1000);

  // i canali muti si saltano, anche se è quello di casa o di un altro access point
  turni_muto(&t, 0); turni_muto(&t, 38); turni_muto(&t, c44); turni_muto(&t, -1); turni_muto(&t, ARIA_CANALI);
  conta(&t, ASCOLTO_CERCA, 72); VERO(volte[0] == 0 && volte[38] == 0 && volte[c44] == 0 && volte[1] == 2 && volte[c36] == 2);
  conta(&t, ASCOLTO_SEGUE, 100); VERO(volte[c44] == 0 && volte[c100] >= 25);
  turni_muto(&t, c36); conta(&t, ASCOLTO_SEGUE, 70); UGUALE(volte[c36], 0); VERO(volte[1] >= 1);
  for (int i = 0; i < ARIA_CANALI; i++) turni_muto(&t, i);
  conta(&t, ASCOLTO_SEGUE, 10); conta(&t, ASCOLTO_CERCA, 10); // nessun canale va: basta non restare in tondo
  FINE("turni");
}
