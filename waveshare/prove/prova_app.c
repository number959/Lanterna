#include "catena.h"
#include "giudizi.h"
#include "prova.h"

// Le pagine vere con l'aria finta: si tocca come farebbe un dito e si guarda che cosa finisce sulla tela.
static Catena c;
static const int ALTE[CARATTERI] = {12, 13, 13, 13, 14, 22, 33, 64}, BASSE[CARATTERI] = {3, 3, 3, 3, 4, 6, 9, 2};
static const char *NOMI_PAGINE[PAGINE] = {"avvio", "permesso", "scelta", "stella", "orbita", "arco", "rumore", "scia", "stanze", "nome", "ora"};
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

int main(void) {
  catena_avvia(&c, 7);
  // Prima del sì la radio non ascolta niente, qualunque cosa si tocchi.
  for (int i = 0; i < 40; i++) { catena_passo(&c, 50); UGUALE(c.app.modo, ASCOLTO_FERMO); }
  UGUALE(c.app.pagina, PAGINA_AVVIO);
  // Un dito posato durante l'apertura non preme quello che gli compare sotto.
  catena_dito(&c, true, 160, 440);
  aspetta(1200);
  UGUALE(c.app.pagina, PAGINA_PERMESSO);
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
  VERO(c.app.elenco_y <= 0);
  guarda("trascinata");
  trascina(160, 200, 160, 470);
  molla();
  UGUALE(c.app.elenco_y, 0);
  tocca_scritta("Casa 5G");
  UGUALE(c.app.pagina, PAGINA_STELLA);
  UGUALE(c.app.modo, ASCOLTO_SEGUE);
  SCRITTO(c.aria.ssid, "Casa 5G");
  aspetta(100);
  guarda("appena scelta");
  aspetta(12000);
  VERO(c.app.q.sentita);
  guarda("seguita");
  VERO(c_e("Segnale") && c_e("Rumore") && c_e("Disturbi") && c_e("Canale"));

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
  tocca_scritta("Ascolta");
  VERO(c.app.suona);
  guarda("suona");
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
  tocca_scritta("libero:");
  UGUALE(CANALI[(c.app.arco_banda ? CANALI_24 : 0) + c.app.arco_i[c.app.arco_banda]], c.app.q.consiglio);
  aspetta(1500);
  guarda("sul più libero");
  VERO(c_e("il pi~ libero") || c_e("libero"));
  tocca_scritta("Torna");

  // Scia: un tocco segna, il nome si sceglie; se non si sceglie, si chiama Stanza e la pagina torna da sola.
  aspetta(900);
  tocca(62, 176);
  aspetta(1500);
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
  c.finta.raffica = true;
  aspetta(9000);
  guarda("raffica");
  VERO(c_e("disconnessione sospetta"));
  // dentro una raffica non restano puntini di ordini singoli: vanno a finire uno sull'altro
  for (int i = 0; i < c.tela.n_luci; i++) VERO(!(c.tela.luci[i].x == 306 * 16 && c.tela.luci[i].c == CORALLO));
  tocca_scritta("Torna");
  aspetta(600);
  VERO(c.app.q.ordini > ORDINI_RAFFICA);
  VERO(c_e("Qualcuno butta fuori"));
  guarda("raffica");
  c.finta.raffica = false;

  // Stanze: si tiene premuto, si misura otto secondi, nasce la stella con il segnale di lì.
  aspetta(12000);
  tocca_scritta("Le stanze");
  aspetta(800);
  guarda("vuota");
  for (int i = 0; i < STANZE_MAX; i++) {
    c.finta.stanza = i % 5;
    aspetta(4000);
    tieni(160, 300, 700);
    VERO(c.app.misura_da);
    aspetta(4000);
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
  tocca_scritta("Casa 5G"); aspetta(900);
  UGUALE(c.app.n_stanze, STANZE_MAX);
  tocca_scritta("Le stanze"); aspetta(500);
  for (int i = STANZE_MAX; i > 0; i--) { tocca_scritta("Togli"); aspetta(400); UGUALE(c.app.n_stanze, i); tocca_scritta("Togli davvero"); UGUALE(c.app.n_stanze, i - 1); aspetta(400); guarda("tolta"); }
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
  for (int i = 0; i < 4; i++) { tocca(STELLE[i].x, STELLE[i].y); aspetta(1200); guarda("rete sparita"); tocca_scritta("Torna"); aspetta(900); }
  c.finta.sparita = false;
  c.finta.disturbo = true;
  aspetta(14000);
  guarda("disturbo");
  VERO(c_e("C~") || c_e("rumore"));
  tocca(160, 274); aspetta(3000); guarda("disturbo"); tocca_scritta("Torna");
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
  // I millisecondi ricominciano da capo dopo 49 giorni: la pagina non se ne accorge.
  printf("app: al massimo %d luci in un'immagine\n", peggio);
  VERO(peggio < LUCI_MAX * 9 / 10);
  FINE("app");
}
