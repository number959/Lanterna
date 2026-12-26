#include "catena.h"
#include "giudizi.h"
#include "prova.h"

// Le pagine vere con l'aria finta: si tocca come farebbe un dito e si guarda che cosa finisce sulla tela.
static Catena c;
static const int ALTE[CARATTERI] = {12, 13, 13, 13, 14, 22, 33, 64}, BASSE[CARATTERI] = {3, 3, 3, 3, 4, 6, 9, 2};
static const char *NOMI_PAGINE[PAGINE] = {"avvio", "permesso", "scelta", "stella", "orbita", "arco", "rumore", "scia", "stanze", "nome", "ora", "spiega"};
static int peggio;

/** Una scritta della tela, di nuovo in lettere (solo ASCII: basta per dire quale). */
static const char *testo(const Scritta *s) {
  static char b[2][64];
  static int g;
  char *p = b[g ^= 1];
  int n = minimo(s->n, 63);
  for (int i = 0; i < n; i++) { int k = c.tela.lettere[s->da + i]; p[i] = k < 95 ? (char)(k + 32) : '~'; }
  p[n] = 0;
  return p;
}
static int fine_di(const Scritta *s) { // la x dove finisce, dai caratteri
  const Taglio *f = &TAGLI[s->font];
  int w = 0;
  for (int i = 0; i < s->n; i++) w += GLIFI[f->glifi + c.tela.lettere[s->da + i] * f->fasi].avanza;
  return (s->x * 4 + w) >> 4;
}
/** Niente fuori dallo schermo, niente scritte una sull'altra, niente perso. */
static void guarda(const char *quando) {
  const Tela *t = &c.tela;
  UGUALE(t->perse, 0);
  peggio = massimo(peggio, t->n_luci);
  VERO(t->n_scritte < SCRITTE_MAX - 8 && t->n_lettere < LETTERE_MAX - 200);
  for (int i = 0; i < t->n_scritte; i++) {
    const Scritta *a = &t->scritte[i];
    int x0 = a->x >> 2, x1 = fine_di(a), y0 = a->y - ALTE[a->font], y1 = a->y + BASSE[a->font];
    bool dentro = x0 >= 2 && x1 <= LARGO - 2 && y0 >= 2 && y1 <= ALTO - 2;
    // Sull'arco i numeri che escono di lato si stanno già spegnendo.
    if (c.app.pagina == PAGINA_ARCO && a->n <= 3) dentro = true;
    VERO(dentro);
    if (!dentro) printf("   %s, %s: «%s» da (%d,%d) a (%d,%d)\n", NOMI_PAGINE[c.app.pagina], quando, testo(a), x0, y0, x1, y1);
    for (int j = 0; j < i; j++) {
      const Scritta *b = &t->scritte[j];
      if (a->a < 70 || b->a < 70) continue;
      bool sopra = x0 < fine_di(b) && b->x >> 2 < x1 && y0 < b->y && b->y - ALTE[b->font] < a->y;
      VERO(!sopra);
      if (sopra) printf("   %s, %s: «%s» copre «%s»\n", NOMI_PAGINE[c.app.pagina], quando, testo(a), testo(b));
    }
  }
}
static void aspetta(int ms) { for (; ms > 0; ms -= 50) catena_passo(&c, 50); }
static void tocca(int x, int y) {
  catena_dito(&c, true, x, y); catena_passo(&c, 60);
  catena_dito(&c, false, x, y); catena_passo(&c, 60);
}
static void tieni(int x, int y, int ms) { catena_dito(&c, true, x, y); aspetta(ms); catena_dito(&c, false, x, y); catena_passo(&c, 50); }
static void trascina(int x0, int y0, int x1, int y1) {
  catena_dito(&c, true, x0, y0); catena_passo(&c, 50);
  for (int i = 1; i <= 10; i++) { catena_dito(&c, true, x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10); catena_passo(&c, 50); }
}
static void molla(void) { catena_dito(&c, false, c.dito.x, c.dito.y); catena_passo(&c, 50); }
static bool c_e(const char *s) { // questa scritta è sulla tela?
  for (int i = 0; i < c.tela.n_scritte; i++) if (strstr(testo(&c.tela.scritte[i]), s)) return true;
  return false;
}
/** La scritta che dice «adesso» accanto a un gradino della scala; quante volte c'è finisce in `quante`. */
static const Scritta *adesso_qui(int *quante) {
  const Scritta *trovata = NULL;
  *quante = 0;
  for (int i = 0; i < c.tela.n_scritte; i++) if (!strcmp(testo(&c.tela.scritte[i]), "adesso")) { trovata = &c.tela.scritte[i]; ++*quante; }
  return trovata;
}
/** Tocca una scritta, dovunque sia: come fa chi legge e tocca. */
static void tocca_scritta(const char *s) {
  for (int i = 0; i < c.tela.n_scritte; i++) {
    const Scritta *q = &c.tela.scritte[i];
    if (!strstr(testo(q), s)) continue;
    tocca(((q->x >> 2) + fine_di(q)) / 2, q->y - 5);
    return;
  }
  printf("   non trovo «%s» in %s\n", s, NOMI_PAGINE[c.app.pagina]);
  VERO(false);
}

/** La scala di una spiegazione con ogni valore possibile: «adesso» c'è una volta sola, sulla riga di quel giudizio, e non copre niente. */
static void scala(Pagina p) {
  static Aria vera;
  const App com_era = c.app;
  vera = c.aria;
  c.app.arco_banda = canale_indice(c.app.q.canale) >= CANALI_24; // la pagina dei canali parla di quello scelto: qui il suo
  c.app.arco_i[c.app.arco_banda] = (uint8_t)(canale_indice(c.app.q.canale) - (c.app.arco_banda ? CANALI_24 : 0));
  for (int v = 0; v <= 100; v++) {
    c.aria.ap[c.aria.seguo].rssi = (int16_t)((v / 2 - 95) * 16);
    c.aria.ap[c.aria.seguo].rumore = -95 * 16;
    c.aria.ap[c.aria.seguo].occupato = (int16_t)v;
    app_disegna(&c.app, &c.aria, &c.scheda, &c.tela, c.adesso);
    const char *atteso = (p == PAGINA_ORBITA ? giudizio_segnale(c.app.q.segnale) : p == PAGINA_RUMORE ? giudizio_margine(c.app.q.margine) : giudizio_occupato(v)).parola;
    int quante;
    bool giusta = false;
    const Scritta *a = adesso_qui(&quante);
    UGUALE(quante, 1);
    for (int j = 0; a && j < c.tela.n_scritte; j++) giusta |= c.tela.scritte[j].y == a->y && !strcmp(testo(&c.tela.scritte[j]), atteso);
    VERO(giusta);
    guarda(atteso);
  }
  c.aria = vera;
  c.app = com_era;
  catena_passo(&c, 50);
}
/** Il «?» apre la spiegazione della pagina; si richiude dovunque si tocchi, e si torna dov'era. La radio intanto ascolta come prima. */
static void spiegazione(const char *titolo, const char *parola) {
  const Pagina p = c.app.pagina;
  const ModoAscolto modo = c.app.modo;
  static App prima;
  static uint32_t dove;
  bool trovato = false;
  for (int i = 0; i < c.tela.n_scritte && !trovato; i++) {
    const Scritta *q = &c.tela.scritte[i];
    if (strcmp(testo(q), "?")) continue;
    prima = c.app;
    tocca(((q->x >> 2) + fine_di(q)) / 2, q->y - 8);
    trovato = true;
  }
  VERO(trovato);
  UGUALE(c.app.pagina, PAGINA_SPIEGA);
  UGUALE(c.app.modo, modo);
  aspetta(900);
  guarda(titolo);
  if (!c_e(titolo) || !c_e(parola)) printf("   manca «%s» o «%s» nella spiegazione di %s\n", titolo, parola, NOMI_PAGINE[p]);
  VERO(c_e(titolo) && c_e(parola));
  int fine = 0;
  for (int i = 0; i < c.tela.n_scritte; i++) if (c.tela.scritte[i].y < 460) fine = massimo(fine, c.tela.scritte[i].y);
  if (fine > 446) printf("   la spiegazione di %s arriva a %d\n", NOMI_PAGINE[p], fine);
  VERO(fine <= 446); // sotto c'è «Torna»
  if (p == PAGINA_ORBITA || p == PAGINA_RUMORE || p == PAGINA_ARCO) scala(p);
  if (dove++ & 1) tocca_scritta("Torna"); else tocca(200, 300);
  UGUALE(c.app.pagina, p);
  UGUALE(c.app.modo, modo);
  UGUALE(c.app.arco_banda, prima.arco_banda);
  UGUALE(memcmp(c.app.arco_i, prima.arco_i, sizeof prima.arco_i), 0);
  UGUALE(c.app.elenco_y, prima.elenco_y);
  UGUALE(c.app.n_segni, prima.n_segni); // il tocco che chiude non segna la stanza
  UGUALE(c.app.n_stanze, prima.n_stanze);
  aspetta(900);
}

int main(void) {
  catena_avvia(&c, 7);
  // Prima del sì la radio non ascolta niente, qualunque cosa si tocchi. L'apertura dura cinque secondi, con la musica.
  for (int i = 0; i < 98; i++) { catena_passo(&c, 50); UGUALE(c.app.modo, ASCOLTO_FERMO); UGUALE(c.app.pagina, PAGINA_AVVIO); }
  VERO(c_e("Artemis") && c_e("Scott Buckley") && c_e("CC BY 4.0")); // il credito che la licenza chiede
  guarda("apertura");
  aspetta(1000);
  UGUALE(c.app.pagina, PAGINA_PERMESSO);
  aspetta(9000);
  VERO(c.app.musica); // se nessuno tocca, la musica arriva in fondo
  tocca(300, 60);
  VERO(!c.app.musica); // il primo tocco la manda via, anche dove non c'è niente da premere
  UGUALE(c.app.pagina, PAGINA_PERMESSO);
  // Un disturbo del vetro appena acceso non conta come un tocco; un dito posato durante l'apertura la salta, e non preme quello che gli compare sotto.
  catena_avvia(&c, 7);
  aspetta(100);
  catena_dito(&c, true, 160, 440); catena_dito(&c, false, 160, 440);
  VERO(c.app.musica); UGUALE(c.app.pagina, PAGINA_AVVIO);
  aspetta(1900);
  catena_dito(&c, true, 160, 440);
  VERO(!c.app.musica);
  aspetta(1200);
  UGUALE(c.app.pagina, PAGINA_AVVIO);
  molla();
  UGUALE(c.app.pagina, PAGINA_PERMESSO);
  aspetta(300);
  tocca(160, 100); tocca(300, 300); trascina(20, 400, 20, 100); molla();
  UGUALE(c.app.pagina, PAGINA_PERMESSO);
  UGUALE(c.app.modo, ASCOLTO_FERMO);
  static ReteVista v[8];
  UGUALE(aria_reti(&c.aria, v, 8), 0);
  aspetta(600);
  guarda("permesso");
  c.scheda.guasto = "L’altoparlante non risponde: tutto il resto funziona.";
  aspetta(50);
  guarda("guasto");
  c.scheda.guasto = NULL;
  tocca_scritta("Ho il permesso, comincia");
  UGUALE(c.app.pagina, PAGINA_SCELTA);
  UGUALE(c.app.modo, ASCOLTO_CERCA);
  guarda("appena aperta");
  aspetta(9000);
  VERO(c.app.n_elenco >= 3);
  guarda("con le reti");
  // Dopo il primo tocco le righe non cambiano posto, e trascinando scorrono.
  trascina(160, 380, 160, 250);
  molla();
  UGUALE(c.app.pagina, PAGINA_SCELTA);
  char ferme[4][33];
  for (int i = 0; i < 3; i++) memcpy(ferme[i], c.app.elenco[i].ssid, 33);
  aspetta(6000);
  for (int i = 0; i < 3; i++) SCRITTO(c.app.elenco[i].ssid, ferme[i]);
  VERO(c.app.elenco_y < 0);
  guarda("trascinata");
  spiegazione("Le reti", "GHz");
  // ...ma non per sempre: dieci secondi dopo l'ultimo tocco si rimettono in ordine, e chi se n'è andato esce dall'elenco.
  c.finta.stanza = 0; // vicino al router di casa
  aspetta(12000);
  VERO(c.app.adesso - c.app.elenco_da <= 2100);
  for (int i = 1; i < c.app.n_elenco; i++) VERO(c.app.elenco[i - 1].segnale >= c.app.elenco[i].segnale - 12);
  trascina(160, 200, 160, 470);
  molla();
  UGUALE(c.app.elenco_y, 0);
  tocca_scritta("Casa 5G");
  c.finta.stanza = -1;
  UGUALE(c.app.pagina, PAGINA_STELLA);
  UGUALE(c.app.modo, ASCOLTO_SEGUE);
  SCRITTO(c.aria.ssid, "Casa 5G");
  aspetta(100);
  guarda("appena scelta");
  aspetta(12000);
  VERO(c.app.q.sentita);
  guarda("seguita");
  VERO(c_e("Segnale") && c_e("Rumore") && c_e("Disturbi") && c_e("Canale"));
  spiegazione("Che cosa vedi", "va bene");

  // Una rete che non si è mai sentita non ha un canale: non si scrive «Canale 0».
  aria_segui(&c.aria, "Mai sentita", 5, c.adesso);
  aspetta(300);
  VERO(c_e("Canale") && !c_e("Canale 0"));
  guarda("mai sentita");
  aria_segui(&c.aria, "Casa 5G", 5, c.adesso);
  aspetta(12000);

  // Ogni stella porta alla sua pagina, «Torna» e la stella STARNET riportano a casa.
  static const struct { int x, y; Pagina p; } STELLE[] = {{160, 78, PAGINA_ORBITA}, {258, 176, PAGINA_ARCO}, {160, 274, PAGINA_RUMORE}, {62, 176, PAGINA_SCIA}};
  for (int i = 0; i < 4; i++) {
    aspetta(900);
    tocca(STELLE[i].x, STELLE[i].y);
    UGUALE(c.app.pagina, STELLE[i].p);
    UGUALE(c.app.modo, STELLE[i].p == PAGINA_ARCO ? ASCOLTO_GIRA : ASCOLTO_SEGUE);
    aspetta(4000);
    guarda("aperta");
    if (i & 1) tocca_scritta("Torna"); else tocca(INTERO(c.app.stella[0]), INTERO(c.app.stella[1]));
    UGUALE(c.app.pagina, PAGINA_STELLA);
  }

  // Orbita: il suono si accende e si spegne, e uscendo tace. Il dito sulla scia torna indietro.
  aspetta(900);
  tocca(160, 78);
  aspetta(500);
  spiegazione("Il segnale", "ottimo");
  VERO(c_e("Ascolta"));
  tocca_scritta("Ascolta");
  VERO(c.app.suona);
  guarda("suona");
  tocca_scritta("?"); // chi ascolta e apre la spiegazione, che parla di «Ascolta», continua a sentire
  UGUALE(c.app.pagina, PAGINA_SPIEGA);
  aspetta(1000);
  VERO(c.app.suona);
  tocca(200, 300);
  aspetta(500);
  VERO(c.app.pagina == PAGINA_ORBITA && c.app.suona);
  trascina(280, 188, 160, 312);
  VERO(c.app.indietro > 20 && c.app.indietro < 180);
  VERO(c_e("secondi fa"));
  guarda("indietro");
  molla();
  aspetta(7000);
  UGUALE(c.app.indietro, -1);
  tocca_scritta("Torna");
  aspetta(50);
  VERO(!c.app.suona);

  // Arco: si gira con il pollice, si tocca un canale, si salta al più libero. Giro completo senza uscire.
  aspetta(900);
  tocca(258, 176);
  aspetta(1500);
  UGUALE(CANALI[CANALI_24 + c.app.arco_i[1]], c.app.q.canale); // si apre sul proprio canale
  int prima = c.app.arco_i[1];
  trascina(200, 200, 120, 200);
  VERO(c.app.arco_i[1] != prima);
  guarda("girato");
  molla();
  aspetta(300);
  spiegazione("I canali", "radar");
  for (int i = 0; i < 12; i++) { trascina(300, 320, 20, 320); molla(); VERO(c.app.arco_i[0] < CANALI_24 && c.app.arco_i[1] < ARIA_CANALI - CANALI_24); aspetta(300); guarda("giro"); }
  for (int i = 0; i < 12; i++) { trascina(20, 200, 300, 200); molla(); aspetta(200); }
  VERO(c.app.arco_i[1] < ARIA_CANALI - CANALI_24);
  aspetta(1500);
  int dopo = (c.app.arco_i[1] + 1) % (ARIA_CANALI - CANALI_24);
  tocca(160 + 226 * 239 / 1000, 420 - 226 * 971 / 1000); // il canale accanto, a destra
  UGUALE(c.app.arco_i[1], dopo);
  aspetta(12000);
  guarda("dopo il giro dell'ascolto");
  VERO(c_e("libero:"));
  { uint32_t *mai = &c.aria.ascoltato[canale_indice(c.app.q.consiglio)], prima = *mai; // un canale mai ascoltato non si consiglia
    *mai = 0; app_disegna(&c.app, &c.aria, &c.scheda, &c.tela, c.adesso); VERO(!c_e("libero:")); *mai = prima; app_disegna(&c.app, &c.aria, &c.scheda, &c.tela, c.adesso); VERO(c_e("libero:")); }
  tocca_scritta("libero:");
  UGUALE(CANALI[(c.app.arco_banda ? CANALI_24 : 0) + c.app.arco_i[c.app.arco_banda]], c.app.q.consiglio);
  aspetta(1500);
  guarda("sul più libero");
  VERO(c_e("il pi~ libero") || c_e("libero"));
  tocca_scritta("Torna");

  aspetta(900);
  tocca(160, 274);
  aspetta(900);
  spiegazione("Il rumore", "margine");
  tocca_scritta("Torna");

  // Scia: un tocco segna, il nome si sceglie; se non si sceglie, si chiama Stanza e la pagina torna da sola.
  aspetta(900);
  tocca(62, 176);
  aspetta(1500);
  spiegazione("I disturbi", "annunci");
  tocca(160, 250);
  UGUALE(c.app.pagina, PAGINA_NOME);
  aspetta(500);
  guarda("scelta del nome");
  tocca_scritta("Cucina");
  UGUALE(c.app.pagina, PAGINA_SCIA);
  UGUALE(c.app.n_segni, 1);
  aspetta(3000);
  VERO(c_e("Cucina"));
  tocca(160, 250);
  aspetta(13000);
  UGUALE(c.app.pagina, PAGINA_SCIA);
  UGUALE(c.app.n_segni, 2);
  VERO(c_e("Stanza 1"));
  for (int i = 0; i < 9; i++) { tocca(160, 250); aspetta(400); tocca_scritta("Bagno"); aspetta(1200); }
  UGUALE(c.app.n_segni, SEGNI_MAX);
  aspetta(2000);
  c.finta.raffica = true;
  aspetta(9000);
  guarda("raffica");
  VERO(c_e("disconnessione sospetta"));
  // Una raffica che dura è una riga di puntini lungo il bordo, uno ogni cinque punti: si vede anche quando il suo inizio è uscito dallo schermo.
  aspetta(36000);
  VERO(!c_e("disconnessione sospetta"));
  int puntini = 0;
  for (int i = 0; i < c.tela.n_luci; i++) {
    if (c.tela.luci[i].x != 313 * 16 || c.tela.luci[i].c != CORALLO) continue;
    puntini++;
    for (int j = 0; j < i; j++) if (c.tela.luci[j].x == 313 * 16 && c.tela.luci[j].c == CORALLO) { int d = c.tela.luci[i].y - c.tela.luci[j].y; VERO(d >= 5 * 16 || d <= -5 * 16); }
  }
  VERO(puntini >= 30);
  guarda("raffica che dura");
  tocca_scritta("Torna");
  aspetta(600);
  VERO(c.app.q.ordini > ORDINI_RAFFICA);
  VERO(c_e("Qualcuno butta fuori"));
  guarda("raffica");
  c.finta.raffica = false;
  // La scia e la stella chiamano «sospette» le stesse cose: più di venti ordini in dieci secondi, comunque siano sparsi.
  aspetta(52000);
  tocca(62, 176);
  aspetta(900);
  static const struct { int ogni, quanti; bool sospetta; } SPARSI[] = {{1, 10, false}, {1, 20, false}, {1, 21, true}, {2, 21, true}, {2, 30, true}, {4, 12, false}, {5, 40, false}};
  for (int k = 0; k < 7; k++) {
    for (int i = 0; i < ARIA_PASSI; i++) c.aria.passi[i].ordini = 0;
    for (int i = 0; i < SPARSI[k].quanti; i++) c.aria.passi[(c.aria.n - 4 - (uint32_t)(i * SPARSI[k].ogni)) % ARIA_PASSI].ordini++;
    for (int i = 0; i < ARIA_PASSI; i++) if (k == 4) c.aria.passi[i].rumore = -68 * 16; // e con il rumore più alto la scritta ci sta ancora
    aspetta(200);
    UGUALE(c.app.q.ordini > ORDINI_RAFFICA, SPARSI[k].sospetta);
    UGUALE(c_e("disconnessione sospetta"), SPARSI[k].sospetta);
    guarda("ordini sparsi");
  }
  aspetta(900);
  tocca_scritta("Torna");

  // Stanze: si tiene premuto, si misura otto secondi, nasce la stella con il segnale di lì.
  aspetta(12000);
  tocca_scritta("Le stanze");
  aspetta(800);
  guarda("vuota");
  spiegazione("Le stanze", "otto secondi");
  tieni(296, 54, 700); // il dito che resta sul «?» apre la spiegazione: non comincia a misurare
  UGUALE(c.app.pagina, PAGINA_SPIEGA);
  UGUALE(c.app.misura_da, 0);
  aspetta(400); tocca(200, 300); aspetta(900);
  for (int i = 0; i < STANZE_MAX; i++) {
    c.finta.stanza = i % 5;
    aspetta(4000);
    tieni(160, i ? 46 : 300, 700); // anche sulla scritta «Tieni premuto: misuro qui»
    VERO(c.app.misura_da);
    aspetta(3700);
    tocca(30, 16); // durante la misura l'ora non si tocca, e nemmeno la spiegazione
    tocca(296, 54);
    UGUALE(c.app.pagina, PAGINA_STANZE);
    aspetta(80);
    guarda("misura");
    aspetta(4200);
    UGUALE(c.app.pagina, PAGINA_NOME);
    UGUALE(c.app.n_stanze, i + 1);
    VICINO(c.app.stanze[i].segnale * 16, finta_segnale(&c.finta, c.adesso), FIS(4));
    aspetta(300);
    if (i == 5) aspetta(12500); else tocca_scritta(i == 7 || i == 2 ? "Sala d~attesa" : i == 9 ? "Ambulatorio" : i & 1 ? "Camera" : "Magazzino");
    UGUALE(c.app.pagina, PAGINA_STANZE);
    aspetta(600);
    guarda("con le stanze");
  }
  char nome[24];
  app_nome(c.app.stanze[5].nome, c.app.stanze[5].numero, nome, sizeof nome);
  SCRITTO(nome, "Stanza 1");
  app_nome(c.app.stanze[3].nome, c.app.stanze[3].numero, nome, sizeof nome);
  SCRITTO(nome, "Camera 2");
  tieni(160, 300, 700); // dodici è il massimo
  UGUALE(c.app.misura_da, 0);
  for (int i = 0; i < 4; i++) { // toccare una stella la sceglie
    fis r = mappa(c.app.stanze[i].segnale * 16, FIS(-86), FIS(-44), FIS(122), FIS(62));
    tocca(160 + (int)((int64_t)r * 243 * coseno(c.app.stanze[i].dove) >> 30), 192 + (int)((int64_t)r * seno(c.app.stanze[i].dove) >> 22));
    UGUALE(c.app.scelta, i);
    guarda("scelta");
  }
  // La stanza che riceve peggio si chiama «il punto debole», come nella spiegazione, con qualunque nome; le altre no.
  int debole = 0;
  for (int i = 1; i < c.app.n_stanze; i++) if (c.app.stanze[i].segnale < c.app.stanze[debole].segnale) debole = i;
  for (int i = 0; i < NOMI; i++) {
    c.app.scelta = debole; c.app.stanze[debole].nome = (int8_t)i;
    aspetta(50);
    VERO(c_e("il punto debole"));
    guarda("il punto debole");
  }
  c.app.scelta = (debole + 1) % c.app.n_stanze;
  aspetta(50);
  VERO(!c_e("il punto debole"));
  // «Le stanze» e «Togli» stanno nello stesso posto: un tocco di troppo, svelto o lento, non cancella una misura.
  tocca_scritta("Torna");
  aspetta(900);
  tocca_scritta("Le stanze");
  tocca(290, 463);
  UGUALE(c.app.pagina, PAGINA_STANZE);
  UGUALE(c.app.n_stanze, STANZE_MAX);
  aspetta(400);
  tocca(290, 463);
  UGUALE(c.app.n_stanze, STANZE_MAX);
  VERO(c_e("Togli davvero"));
  guarda("chiede");
  aspetta(4000);
  VERO(!c_e("Togli davvero"));
  // Scegliendo un'altra rete le stanze si perdono: prima lo dice.
  tocca_scritta("Torna"); aspetta(500); tocca_scritta("Casa 5G"); aspetta(3000);
  VERO(c_e("cancella le 12 stanze"));
  guarda("con le stanze misurate");
  uint32_t passi = c.aria.n;
  tocca_scritta("Casa 5G"); aspetta(900);
  UGUALE(c.app.n_stanze, STANZE_MAX);
  VERO(c.aria.n > passi && passi > 100); // la stessa rete: anche la scia resta, se no i segni ricompaiono nel posto sbagliato
  tocca_scritta("Le stanze"); aspetta(500);
  for (int i = STANZE_MAX; i > 0; i--) { tocca_scritta("Togli"); aspetta(400); UGUALE(c.app.n_stanze, i); tocca_scritta("Togli davvero"); UGUALE(c.app.n_stanze, i - 1); aspetta(400); guarda("tolta"); }
  // La rete si sente solo nei primi due secondi della misura: non basta per dire com'è quella stanza.
  tieni(160, 300, 700);
  aspetta(1500);
  c.finta.sparita = true;
  aspetta(9000);
  UGUALE(c.app.misura_da, 0);
  UGUALE(c.app.n_stanze, 0);
  UGUALE(c.app.pagina, PAGINA_STANZE);
  VERO(c_e("troppo poco")); // e lo dice
  guarda("misura non riuscita");
  c.finta.sparita = false;
  aspetta(15000);
  VERO(c.app.q.sentita);
  tieni(160, 300, 700); aspetta(8500); aspetta(400); tocca_scritta("Studio"); aspetta(600);
  UGUALE(c.app.n_stanze, 1);
  VERO(c_e("Tieni premuto"));
  tieni(160, 300, 700); aspetta(800); c.finta.sparita = true; aspetta(7000); // e con una stanza già misurata
  UGUALE(c.app.n_stanze, 1); VERO(c_e("troppo poco"));
  guarda("con una stanza, misura non riuscita");
  aspetta(6000);
  VERO(!c_e("Tieni premuto") && c_e("non si sente")); // dove la rete non arriva non si può misurare: non lo si promette
  guarda("con una stanza, rete sparita");
  tocca_scritta("Togli"); aspetta(400); tocca_scritta("Togli davvero"); aspetta(400);
  c.finta.sparita = false;
  aspetta(15000);
  // La rete sparisce durante la misura: nessuna stella inventata.
  c.finta.sparita = true;
  tieni(160, 300, 700);
  aspetta(9000);
  UGUALE(c.app.n_stanze, 0);
  UGUALE(c.app.pagina, PAGINA_STANZE);
  guarda("rete sparita");
  tocca_scritta("Torna");
  aspetta(500);
  VERO(c_e("Non la sento pi"));
  guarda("rete sparita");
  for (int i = 0; i < 4; i++) {
    tocca(STELLE[i].x, STELLE[i].y); aspetta(1200); guarda("rete sparita");
    if (i == 0 || i == 2) { // non misurato: nessun gradino è quello di adesso
      int quante;
      tocca_scritta("?"); aspetta(900);
      UGUALE(c.app.pagina, PAGINA_SPIEGA);
      adesso_qui(&quante); UGUALE(quante, 0);
      guarda("rete sparita");
      tocca(200, 300); aspetta(900);
    }
    tocca_scritta("Torna"); aspetta(900);
  }
  c.finta.sparita = false;
  c.finta.disturbo = true;
  aspetta(14000);
  guarda("disturbo");
  VERO(c_e("C~") || c_e("rumore"));
  tocca(160, 274); aspetta(3000); guarda("disturbo"); tocca_scritta("Torna");
  // Un tocco lungo è un tocco, dove tenere premuto non vuol dire altro.
  aspetta(900); tieni(160, 78, 1200); UGUALE(c.app.pagina, PAGINA_ORBITA); aspetta(900); tieni(40, 463, 1200); UGUALE(c.app.pagina, PAGINA_STELLA);
  aspetta(900); tieni(270, 463, 700); UGUALE(c.app.pagina, PAGINA_STANZE); aspetta(900); tieni(40, 463, 700); UGUALE(c.app.pagina, PAGINA_STELLA);
  c.finta.disturbo = false;

  // L'ora: si regola a tocchi, tenendo premuto corre, e la scheda riceve i minuti.
  c.ora = -1;
  aspetta(900);
  guarda("senza ora");
  tocca_scritta("Ora");
  UGUALE(c.app.pagina, PAGINA_ORA);
  aspetta(400);
  guarda("ora");
  UGUALE(c.app.ora, 720);
  tocca(92, 205); tocca(92, 205); tocca(228, 335); // due ore in più, un minuto in meno
  UGUALE(c.app.ora, 14 * 60 + 59);
  tieni(228, 205, 2000);
  VERO(c.app.ora % 60 > 5 && c.app.ora / 60 == 14); // i minuti girano, l'ora non cambia
  int regolata = c.app.ora;
  tocca_scritta("Va bene");
  aspetta(100);
  UGUALE(c.scheda.minuti, regolata); // l'ha scritta la catena, come farà il chip dell'orologio
  UGUALE(c.app.regola, -1);
  UGUALE(c.app.pagina, PAGINA_STELLA);

  // Acceso per ore, o per settimane, sulla stessa pagina: niente si spegne, il dito funziona e i segni vecchi non tornano.
  aspetta(900);
  c.app.da -= 9000000u;
  c.app.sordo -= 25u * 86400000u;
  aspetta(50);
  int spente = 0;
  for (int i = 0; i < c.tela.n_scritte; i++) spente += c.tela.scritte[i].a < 100;
  UGUALE(spente, 0);
  tocca(62, 176);
  UGUALE(c.app.pagina, PAGINA_SCIA);
  aspetta(900);
  tocca(160, 250);
  aspetta(400);
  tocca_scritta("Garage");
  aspetta(600);
  VERO(c_e("Garage"));
  c.app.segni[c.app.n_segni - 1].passo -= 7u * 3600 * 5;
  aspetta(50);
  VERO(!c_e("Garage"));
  tocca_scritta("Torna");

  // Nomi impossibili e batterie strane.
  c.scheda = (Scheda){.batteria = 100, .carica = true, .audio = false};
  c.ora = 23 * 60 + 59;
  strcpy(c.aria.ssid, "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW");
  aspetta(300);
  guarda("nome largo");
  strcpy(c.aria.ssid, "\xE2\x82\xAC\xFF\xC3\xA8\xE2\x82\xAC\xE2\x82\xAC\xE2\x82\xAC\xE2\x82\xAC\xE2\x82\xAC\xE2\x82");
  aspetta(300);
  guarda("nome rovinato");
  // Un dito impazzito per dieci minuti: nessuna pagina si rompe, niente si perde.
  uint32_t dado = 0;
  for (int i = 0; i < 6000; i++) {
    uint32_t k = caso(dado++);
    int x = (int)(caso(dado++) * LARGO >> 16), y = (int)(caso(dado++) * ALTO >> 16);
    if (k < 22000) tocca(x, y);
    else if (k < 30000) { trascina(x, y, (int)(caso(dado + 1) * LARGO >> 16), (int)(caso(dado + 2) * ALTO >> 16)); molla(); dado += 2; i += 5; }
    else if (k < 33000) { tieni(x, y, 700); i += 5; }
    else aspetta(100);
    if (k > 60000) { c.finta.stanza = (int)(k % 6) - 1; c.finta.sparita = k % 7 == 0; c.finta.raffica = k % 5 == 0; }
    UGUALE(c.tela.perse, 0);
    VERO(c.app.pagina < PAGINE && c.app.n_stanze <= STANZE_MAX && c.app.n_segni <= SEGNI_MAX);
    if (c.app.adesso - c.app.da > 900) guarda("dito a caso");
  }
  // Dove non c'è niente da scegliere non si promettono reti «tra pochi secondi» per sempre. Un doppio tocco sul permesso non ferma l'elenco.
  catena_avvia(&c, 7);
  for (int i = 0; i < 32; i++) c.finta.prossimo[i] += 2000000000u;
  aspetta(5600);
  tocca(160, 440); tocca(160, 300);
  UGUALE(c.app.pagina, PAGINA_SCELTA);
  VERO(!c.app.elenco_fermo);
  aspetta(2000);
  VERO(c_e("Ascolto un canale per volta"));
  aspetta(15000);
  VERO(!c_e("Ascolto un canale") && c_e("Qui non sento"));
  guarda("nessuna rete");
  // I millisecondi ricominciano da capo dopo 49 giorni: la pagina non se ne accorge.
  printf("app: al massimo %d luci in un'immagine\n", peggio);
  VERO(peggio < LUCI_MAX * 9 / 10);
  FINE("app");
}
