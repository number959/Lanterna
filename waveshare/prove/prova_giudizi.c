#include "giudizi.h"
#include "prova.h"

static Quadro bene(void) {
  Quadro q = {.seguo = true, .banda = 5, .canale = 36, .sentita = true, .segnale = FIS(-55), .rumore = FIS(-95), .margine = FIS(40), .persi = 2, .occupato = 20};
  return q;
}
static Tono dico(Quadro q, const char *titolo, const char *sotto) {
  Racconto r;
  racconta(&q, &r);
  SCRITTO(r.titolo.s, titolo);
  if (sotto) SCRITTO(r.sotto.s, sotto);
  // Ci deve stare: titolo di due righe con due di spiegazione, o di una con tre.
  int alte = conta_righe(TITOLO, r.titolo.s, 296), basse = conta_righe(CORPO, r.sotto.s, 290);
  VERO(alte <= 2 && basse <= (alte == 2 ? 2 : 3));
  if (alte > 2 || basse > (alte == 2 ? 2 : 3)) printf("   %d righe e %d: %s / %s\n", alte, basse, r.titolo.s, r.sotto.s);
  return r.tono;
}

int main(void) {
  static const struct { int v; const char *p; Tono t; } S[] = {{-40, "ottimo", TONO_OK}, {-60, "ottimo", TONO_OK}, {-61, "buono", TONO_OK}, {-67, "buono", TONO_OK}, {-68, "sufficiente", TONO_INFO}, {-72, "sufficiente", TONO_INFO}, {-73, "debole", TONO_ATTENZIONE}, {-80, "debole", TONO_ATTENZIONE}, {-81, "molto debole", TONO_PROBLEMA}, {-100, "molto debole", TONO_PROBLEMA}},
    R[] = {{-100, "basso", TONO_OK}, {-92, "basso", TONO_OK}, {-91, "un po’ alto", TONO_ATTENZIONE}, {-85, "un po’ alto", TONO_ATTENZIONE}, {-84, "alto", TONO_PROBLEMA}, {-30, "alto", TONO_PROBLEMA}},
    M[] = {{40, "largo", TONO_OK}, {25, "largo", TONO_OK}, {24, "al limite", TONO_INFO}, {20, "al limite", TONO_INFO}, {19, "stretto", TONO_ATTENZIONE}, {10, "stretto", TONO_ATTENZIONE}, {9, "quasi nullo", TONO_PROBLEMA}, {-3, "quasi nullo", TONO_PROBLEMA}},
    O[] = {{0, "scorrevole", TONO_OK}, {40, "scorrevole", TONO_OK}, {41, "trafficato", TONO_ATTENZIONE}, {70, "trafficato", TONO_ATTENZIONE}, {71, "intasato", TONO_PROBLEMA}, {100, "intasato", TONO_PROBLEMA}};
#define TUTTI(T, f) for (unsigned i = 0; i < sizeof T / sizeof T[0]; i++) { Giudizio g = f; SCRITTO(g.parola, T[i].p); UGUALE(g.tono, T[i].t); }
  TUTTI(S, giudizio_segnale(FIS(S[i].v)))
  TUTTI(R, giudizio_rumore(FIS(R[i].v)))
  TUTTI(M, giudizio_margine(FIS(M[i].v)))
  TUTTI(O, giudizio_occupato(O[i].v))
  SCRITTO(giudizio_segnale(FIS(-60.4)).parola, "ottimo"); // si giudica il numero che si legge: -60
  SCRITTO(giudizio_segnale(FIS(-60.6)).parola, "buono");
  SCRITTO(giudizio_segnale(NIENTE).parola, "non misurato");
  SCRITTO(giudizio_rumore(NIENTE).parola, "non misurato");
  UGUALE(giudizio_margine(NIENTE).tono, TONO_NIENTE);
  UGUALE(giudizio_occupato(NIENTE).tono, TONO_NIENTE);

  Frase f;
  componi(&f, "%d dBm, %s: %d %%", -67, "però", 5);
  SCRITTO(f.s, "−67 dBm, però: 5 %");
  componi(&f, "%d", 0);
  SCRITTO(f.s, "0");
  componi(&f, "%d", 1234567);
  SCRITTO(f.s, "1234567");
  char lungo[400];
  memset(lungo, 'a', sizeof lungo);
  lungo[174] = (char)0xC3; lungo[175] = (char)0xA8; lungo[399] = 0; // una è a cavallo della fine
  componi(&f, "%s", lungo);
  UGUALE(f.n, 174);
  UGUALE(strlen(f.s), 174);

  // La prima pagina, caso per caso: le cause vengono prima, e non si dice mai quello che non si è misurato.
  Quadro q = bene();
  UGUALE(dico(q, "Qui arriva forte.", "Il canale scorre e il rumore è basso."), TONO_OK);
  q.segnale = FIS(-64); q.occupato = 58; q.vicini = 2;
  UGUALE(dico(q, "Qui arriva bene.", "Il canale però è trafficato: altre due reti vicine usano il 36."), TONO_ATTENZIONE);
  q.vicini = 1;
  dico(q, "Qui arriva bene.", "Il canale però è trafficato: un’altra rete vicina usa il 36.");
  q.canale = 11;
  dico(q, "Qui arriva bene.", "Il canale però è trafficato: un’altra rete vicina usa l’11.");
  q.canale = 36;
  q.vicini = 0; q.occupato = 90;
  UGUALE(dico(q, "Qui arriva bene.", "Il canale però è intasato. Nel conto c’è anche il traffico di questa rete."), TONO_PROBLEMA);
  q.occupato = NIENTE;
  UGUALE(dico(q, "Qui arriva bene.", "Il canale è libero e il rumore è basso."), TONO_OK);
  q.rumore = q.margine = NIENTE; q.vicini = 3;
  UGUALE(dico(q, "Qui arriva bene.", "Il canale è condiviso. Il rumore non si misura."), TONO_OK);
  q.vicini = 9;
  UGUALE(dico(q, "Qui arriva bene.", "Il canale però è affollato: altre 9 reti vicine usano il 36."), TONO_ATTENZIONE);
  q = bene(); q.persi = 31;
  UGUALE(dico(q, "Qui arriva forte.", "Però 31 annunci su 100 non arrivano: di solito è interferenza."), TONO_ATTENZIONE);
  q = bene(); q.rumore = FIS(-88); q.margine = FIS(33);
  UGUALE(dico(q, "Qui arriva forte.", "Il rumore però è un po’ alto: −88 dBm."), TONO_ATTENZIONE);
  q = bene(); q.segnale = FIS(-66); q.rumore = FIS(-85); q.margine = FIS(19);
  UGUALE(dico(q, "Arriva, ma c’è rumore.", "Il segnale supera il rumore solo di 19 dB."), TONO_ATTENZIONE);
  q = bene(); q.segnale = FIS(-70);
  UGUALE(dico(q, "Qui arriva appena.", "Per lavorare basta, per i video è al limite."), TONO_INFO);
  q.segnale = FIS(-76);
  UGUALE(dico(q, "Qui arriva debole.", NULL), TONO_ATTENZIONE);
  q.segnale = FIS(-86);
  UGUALE(dico(q, "Qui quasi non arriva.", NULL), TONO_PROBLEMA);
  q.rumore = FIS(-78); // il disturbo è la causa: viene prima del segnale debole
  UGUALE(dico(q, "C’è un disturbo che non sembra Wi-Fi.", "Rumore a −78 dBm. Spegni un apparecchio alla volta."), TONO_PROBLEMA);
  q.banda = 2;
  dico(q, "C’è un disturbo che non sembra Wi-Fi.", "Rumore a −78 dBm. Forse un forno a microonde o una telecamera.");
  q.sentita = false;
  q.adesso = 60000;
  UGUALE(dico(q, "Non la sento più.", NULL), TONO_PROBLEMA);
  q.segnale = NIENTE;
  q.da = 1000; q.adesso = 6500;
  UGUALE(dico(q, "Sto ascoltando.", NULL), TONO_NIENTE);
  q.ordini = 21;
  UGUALE(dico(q, "Qualcuno butta fuori i dispositivi.", "21 ordini di uscire in 10 secondi. Attacco o guasto: attiva la PMF."), TONO_PROBLEMA);
  q = bene(); q.ordini = 20;
  dico(q, "Qui arriva forte.", NULL);

  // Le quattro stelle.
  q = bene();
  UGUALE(stella_dice(&q, STELLA_SEGNALE, &f), TONO_OK); SCRITTO(f.s, "−55 dBm");
  UGUALE(stella_dice(&q, STELLA_CANALE, &f), TONO_OK); SCRITTO(f.s, "scorrevole");
  UGUALE(stella_dice(&q, STELLA_RUMORE, &f), TONO_OK); SCRITTO(f.s, "basso");
  UGUALE(stella_dice(&q, STELLA_DISTURBI, &f), TONO_OK); SCRITTO(f.s, "nessuno");
  q.occupato = NIENTE; q.vicini = VICINI_TROPPI; q.persi = NIENTE; q.rumore = NIENTE;
  UGUALE(stella_dice(&q, STELLA_CANALE, &f), TONO_ATTENZIONE); SCRITTO(f.s, "affollato");
  UGUALE(stella_dice(&q, STELLA_RUMORE, &f), TONO_NIENTE); SCRITTO(f.s, "non misurato");
  UGUALE(stella_dice(&q, STELLA_DISTURBI, &f), TONO_NIENTE); SCRITTO(f.s, "in ascolto");
  q.persi = 40;
  UGUALE(stella_dice(&q, STELLA_DISTURBI, &f), TONO_ATTENZIONE); SCRITTO(f.s, "annunci persi");
  q.rumore = FIS(-78); // il titolo dice «C'è un disturbo»: la stella Disturbi non può dire «nessuno»
  UGUALE(stella_dice(&q, STELLA_DISTURBI, &f), TONO_PROBLEMA); SCRITTO(f.s, "ce n’è uno");
  q.persi = 0;
  UGUALE(stella_dice(&q, STELLA_DISTURBI, &f), TONO_PROBLEMA); SCRITTO(f.s, "ce n’è uno");
  q.ordini = 60;
  UGUALE(stella_dice(&q, STELLA_DISTURBI, &f), TONO_PROBLEMA); SCRITTO(f.s, "ordini a raffica");
  q.sentita = false;
  UGUALE(stella_dice(&q, STELLA_SEGNALE, &f), TONO_PROBLEMA); SCRITTO(f.s, "non arriva");
  UGUALE(stella_dice(&q, STELLA_RUMORE, &f), TONO_NIENTE); SCRITTO(f.s, "in attesa");
  UGUALE(stella_dice(&q, STELLA_DISTURBI, &f), TONO_PROBLEMA); SCRITTO(f.s, "ordini a raffica"); // gli ordini si contano lo stesso
  q.ordini = 0; q.rumore = NIENTE; q.persi = 100; // l'access point è spento: gli annunci non arrivano, ma non per un disturbo
  UGUALE(stella_dice(&q, STELLA_DISTURBI, &f), TONO_NIENTE); SCRITTO(f.s, "in ascolto");
  FINE("giudizi");
}
