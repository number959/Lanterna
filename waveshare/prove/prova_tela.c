#include "luci.h"
#include "prova.h"
#include "tela.h"

static Tela t;
static uint16_t uno[LARGO * ALTO], due[LARGO * ALTO];
static uint32_t appoggio[LARGO * ALTO];
static void disegna(uint16_t *dove, int alto) {
  for (int y = 0; y < ALTO; y += alto) tela_striscia(&t, y, minimo(alto, ALTO - y), dove + y * LARGO, appoggio);
}
static int rosso(uint16_t p) { p = (uint16_t)(p >> 8 | p << 8); return p >> 11; }
static int blu(uint16_t p) { p = (uint16_t)(p >> 8 | p << 8); return p & 31; }
/** Una tela qualunque, con cose anche fuori dallo schermo. */
static void a_caso(uint32_t seme, int n) {
  uint32_t i = seme * 1000;
  tela_pulisci(&t);
  for (int k = 0; k < n; k++, i += 9) {
    fis x = (fis)((int)caso(i) * 2 - 20000), y = (fis)((int)caso(i + 1) * 3 - 20000);
    int a = (int)caso(i + 2) >> 8;
    Tinta c = (Tinta)(caso(i + 3) % TINTE);
    switch (caso(i + 4) % 12) {
      case 0: raggio(&t, c, x, y, (fis)caso(i + 5) / 4, (fis)caso(i + 6) / 60, a, caso(i + 7) & 1); break;
      case 1: nebbia(&t, c, x, y, (fis)caso(i + 5) / 2, a); break;
      case 2: scrivi(&t, (Carattere)(caso(i + 5) % CARATTERI), k & 1 ? "Più libero: 149" : "−78", INTERO(x), INTERO(y), (Inchiostro)(caso(i + 6) % INCHIOSTRI), (Lato)(caso(i + 7) % 3), a); break;
      default: luce(&t, c, x, y, (fis)(caso(i + 5) >> 5), a);
    }
  }
  tela_pronta(&t);
}

int main(void) {
  // Il cielo vuoto è quasi nero, blu, mai grigio.
  tela_pulisci(&t);
  tela_pronta(&t);
  disegna(uno, STRISCIA);
  long r = 0, b = 0;
  for (int i = 0; i < LARGO * ALTO; i++) { r += rosso(uno[i]); b += blu(uno[i]); }
  VERO(r < LARGO * ALTO);
  VERO(b > 2 * LARGO * ALTO && b < 7 * LARGO * ALTO);
  VERO(b > r * 3);

  // La stessa tela a strisce di altezza diversa dà gli stessi punti: niente si taglia sul confine.
  for (uint32_t s = 0; s < 12; s++) {
    a_caso(s, 220);
    disegna(uno, STRISCIA);
    disegna(due, s & 1 ? 7 : ALTO);
    VERO(!memcmp(uno, due, sizeof uno));
  }

  // Cento luci bianche nello stesso posto restano bianche: i colori si fermano al massimo.
  tela_pulisci(&t);
  for (int i = 0; i < 100; i++) { luce(&t, BIANCO, FIS(160.5), FIS(240.5), FIS(2), 255); luce(&t, BIANCO, FIS(60.5), FIS(240.5), FIS(9), 255); }
  tela_pronta(&t);
  disegna(uno, STRISCIA);
  UGUALE(uno[240 * LARGO + 160], 0xFFFF);
  UGUALE(uno[240 * LARGO + 60], 0xFFFF);

  // Quando non c'è più posto le cose si perdono e si contano, senza uscire dalle liste.
  tela_pulisci(&t);
  for (int i = 0; i < LUCI_MAX + 50; i++) luce(&t, CIANO, FIS(10), FIS(10), FIS(1), 99);
  UGUALE(t.n_luci, LUCI_MAX);
  UGUALE(t.perse, 50 + CIELO_GRANI);
  tela_pulisci(&t);
  for (int i = 0; i < 400; i++) { scrivi(&t, TESTO, "Il segnale tiene.", 10, 100, INK_TESTO, SINISTRA, 255); luce(&t, AMBRA, 0, 0, FIS(20), 200); nebbia(&t, BLU, 0, 0, FIS(20), 200); }
  UGUALE(t.n_scritte, SCRITTE_MAX);
  UGUALE(t.n_grandi, GRANDI_MAX);
  UGUALE(t.n_nebbie, NEBBIE_MAX);
  VERO(t.n_lettere <= LETTERE_MAX && t.perse > 0);
  tela_pronta(&t);
  disegna(uno, STRISCIA);
  a_caso(99, 0);
  UGUALE(t.perse, 0);

  // Le scritte: larghezze, allineamenti, a capo.
  tela_pulisci(&t);
  int w = larga(TITOLO, "Qui arriva bene.");
  VERO(w > 150 && w < 260);
  VICINO(scrivi(&t, TITOLO, "Qui arriva bene.", 16, 100, INK_TESTO, SINISTRA, 255), 16 + w, 1);
  VICINO(scrivi(&t, TITOLO, "Qui arriva bene.", 304, 100, INK_TESTO, DESTRA, 255), 304, 1);
  VICINO(scrivi(&t, TITOLO, "Qui arriva bene.", 160, 100, INK_TESTO, CENTRO, 255), 160 + w / 2, 1);
  UGUALE(larga(TESTO, ""), 0);
  VERO(larga(TESTO, "AV") < larga(TESTO, "A") + larga(TESTO, "V")); // le coppie si avvicinano
  VERO(larga(TESTO, "è") == larga(TESTO, "e"));
  const char *lunga = "Il canale però è trafficato: altre due reti usano il 36.";
  UGUALE(conta_righe(CORPO, lunga, 290), 2);
  UGUALE(scrivi_righe(&t, CORPO, lunga, 16, 200, 290, 22, INK_PIANO, SINISTRA, 255), 244);
  UGUALE(conta_righe(CORPO, "", 290), 0);
  UGUALE(conta_righe(CORPO, "parolalunghissimachenoncistadanessunaparteeppurenonsiferma", 40), 1); // una parola sola non si spezza e non blocca
  UGUALE(conta_righe(CORPO, "due parolelunghissimechenoncistanno insieme", 40), 3);
  UGUALE(conta_righe(CORPO, "spazio in fondo ", 290), 1);
  // Testi rovinati: i nomi delle reti arrivano dall'aria, dentro può esserci di tutto.
  VERO(larga(TESTO, "\xC3") > 0);
  VERO(larga(TESTO, "a\xE2\x80") > 0);
  VERO(larga(TESTO, "\xFF\xFE\x80\x80") > 0);
  VERO(larga(TESTO, "日本") == larga(TESTO, "??"));
  char tutto[256];
  for (int i = 0; i < 255; i++) tutto[i] = (char)(255 - i);
  tutto[255] = 0;
  scrivi(&t, TESTO, tutto, 0, 50, INK_TESTO, SINISTRA, 255);
  tela_pronta(&t);
  disegna(uno, STRISCIA);
  FINE("tela");
}
