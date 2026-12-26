#include "turni.h"
#include <string.h>

enum { FUORI_MS = 120, SEGUE_MS = 880, GIRA_MS = 500, FERMO_MS = 200, USCITE_GIRA = 4 };

void turni_avvia(Turni *t) {
  memset(t, 0, sizeof *t);
  t->fuori = true; // appena c'è una rete da seguire si comincia da casa
}
void turni_muto(Turni *t, int indice) {
  if (indice >= 0 && indice < ARIA_CANALI) t->muto[indice] = true;
}

/** Il canale di un altro access point della rete che si segue, a turno; -1 se non ce ne sono. */
static int altro_ap(const Turni *t, const Aria *a, int casa) {
  bool qui[ARIA_CANALI] = { false };
  int quanti = 0;
  for (int i = 0; i < ARIA_RETI; i++) {
    int c = a->ap[i].visto && canale_banda(a->ap[i].canale) == a->banda && !strcmp(a->ap[i].ssid, a->ssid) ? canale_indice(a->ap[i].canale) : -1;
    if (c < 0 || c == casa || t->muto[c] || qui[c]) continue;
    qui[c] = true;
    quanti++;
  }
  int k = quanti ? t->conta / 2 % quanti : 0;
  for (int c = 0; quanti && c < ARIA_CANALI; c++) if (qui[c] && !k--) return c;
  return -1;
}

Turno turni_prossimo(Turni *t, ModoAscolto modo, const Aria *a) {
  if (modo == ASCOLTO_FERMO) return (Turno){ 0, FERMO_MS };
  int casa = modo != ASCOLTO_CERCA && a->seguo >= 0 ? canale_indice(a->ap[a->seguo].canale) : -1;
  if (casa >= 0 && t->muto[casa]) casa = -1;
  if (casa >= 0 && t->fuori && (modo == ASCOLTO_SEGUE || t->conta % USCITE_GIRA == 0)) {
    t->fuori = false;
    return (Turno){ (uint8_t)casa, modo == ASCOLTO_GIRA ? GIRA_MS : a->muto_ms < PERSO_MS ? SEGUE_MS : FUORI_MS }; // se tace può aver cambiato canale: la si cerca più in fretta
  }
  t->fuori = true;
  t->conta++;
  int c = casa >= 0 && modo == ASCOLTO_SEGUE && t->conta % 2 ? altro_ap(t, a, casa) : -1;
  for (int i = 0; c < 0 && i < ARIA_CANALI; i++) {
    if (t->giro != casa && !t->muto[t->giro]) c = t->giro;
    t->giro = (uint8_t)((t->giro + 1) % ARIA_CANALI);
  }
  return (Turno){ (uint8_t)massimo(c, 0), FUORI_MS };
}
