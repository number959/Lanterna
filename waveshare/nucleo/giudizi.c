#include "giudizi.h"
#include <stdarg.h>
#include <string.h>

typedef struct { int limite; const char *parola; Tono tono; } Gradino;
// Il primo gradino che va bene. Si giudica il numero che si legge, quindi già arrotondato.
static const Gradino SEGNALE[] = {{-60, "ottimo", TONO_OK}, {-67, "buono", TONO_OK}, {-72, "sufficiente", TONO_INFO}, {-80, "debole", TONO_ATTENZIONE}, {-999, "molto debole", TONO_PROBLEMA}};
static const Gradino RUMORE[] = {{-92, "basso", TONO_OK}, {-85, "un po’ alto", TONO_ATTENZIONE}, {999, "alto", TONO_PROBLEMA}};
static const Gradino MARGINE[] = {{25, "largo", TONO_OK}, {20, "al limite", TONO_INFO}, {10, "stretto", TONO_ATTENZIONE}, {-999, "quasi nullo", TONO_PROBLEMA}};
static const Gradino OCCUPATO[] = {{40, "scorrevole", TONO_OK}, {70, "trafficato", TONO_ATTENZIONE}, {999, "intasato", TONO_PROBLEMA}};

static Giudizio cerca(const Gradino *g, int v, bool su) {
  while (su ? v < g->limite : v > g->limite) g++;
  return (Giudizio){g->parola, g->tono};
}
static const Giudizio NON_MISURATO = {"non misurato", TONO_NIENTE};
Giudizio giudizio_segnale(fis v) { return v == NIENTE ? NON_MISURATO : cerca(SEGNALE, INTERO(v), true); }
Giudizio giudizio_rumore(fis v) { return v == NIENTE ? NON_MISURATO : cerca(RUMORE, INTERO(v), false); }
Giudizio giudizio_margine(fis v) { return v == NIENTE ? NON_MISURATO : cerca(MARGINE, INTERO(v), true); }
Giudizio giudizio_occupato(int v) { return v == NIENTE ? NON_MISURATO : cerca(OCCUPATO, v, false); }

static void piu(Frase *f, const char *s) {
  int n = (int)strlen(s), resta = (int)sizeof f->s - 1 - f->n;
  if (n > resta) {
    n = resta;
    while (n > 0 && ((uint8_t)s[n] & 0xC0) == 0x80) n--; // mai mezza lettera accentata
  }
  memcpy(f->s + f->n, s, (size_t)n);
  f->n += n;
  f->s[f->n] = 0;
}
void componi(Frase *f, const char *m, ...) {
  va_list v;
  va_start(v, m);
  f->n = 0;
  f->s[0] = 0;
  char pezzo[2] = {0, 0};
  for (; *m; m++) {
    if (*m != '%') { pezzo[0] = *m; piu(f, pezzo); continue; }
    if (*++m == 's') piu(f, va_arg(v, const char *));
    else if (*m == '%') piu(f, "%");
    else {
      int n = va_arg(v, int);
      char c[12];
      int i = sizeof c;
      c[--i] = 0;
      if (n < 0) { piu(f, "−"); n = -n; }
      do c[--i] = (char)('0' + n % 10); while (n /= 10);
      piu(f, c + i);
    }
  }
  va_end(v);
}

// «Vicine» perché sono solo quelle forti (oltre -75 dBm): la pagina dei canali invece conta tutte quelle che si sentono.
static const char *PAROLE[] = {"zero", "un’altra rete vicina", "altre due reti vicine", "altre tre reti vicine", "altre quattro reti vicine", "altre cinque reti vicine", "altre sei reti vicine"};
/** «usano il 36», ma «usano l’11»: i canali che cominciano per vocale sono 1, 8 e 11. */
static const char *il(int canale) { return canale == 1 || canale == 8 || canale == 11 ? "l’" : "il "; }
static void altre_reti(Frase *f, int n) { if (n <= 6) componi(f, "%s", PAROLE[n]); else componi(f, "altre %d reti vicine", n); }

Tono stella_dice(const Quadro *q, int quale, Frase *f) {
  if (!q->sentita && quale != STELLA_DISTURBI) {
    componi(f, quale ? "in attesa" : "non arriva");
    return quale ? TONO_NIENTE : TONO_PROBLEMA;
  }
  Giudizio g;
  switch (quale) {
    case STELLA_SEGNALE: componi(f, "%d dBm", INTERO(q->segnale)); return giudizio_segnale(q->segnale).tono;
    case STELLA_CANALE:
      if (q->occupato != NIENTE) g = giudizio_occupato(q->occupato);
      else g = q->vicini >= VICINI_TROPPI ? (Giudizio){"affollato", TONO_ATTENZIONE} : q->vicini ? (Giudizio){"condiviso", TONO_OK} : (Giudizio){"libero", TONO_OK};
      break;
    case STELLA_RUMORE: g = giudizio_rumore(q->rumore); break;
    default:
      g = q->ordini > ORDINI_RAFFICA ? (Giudizio){"ordini a raffica", TONO_PROBLEMA}
        : giudizio_rumore(q->rumore).tono == TONO_PROBLEMA ? (Giudizio){"ce n’è uno", TONO_PROBLEMA} // quello che non sembra Wi-Fi
        : q->persi == NIENTE || !q->sentita ? (Giudizio){"in ascolto", TONO_NIENTE}
        : q->persi > PERSI_TROPPI ? (Giudizio){"annunci persi", TONO_ATTENZIONE} : (Giudizio){"nessuno", TONO_OK};
  }
  componi(f, "%s", g.parola);
  return g.tono;
}

void racconta(const Quadro *q, Racconto *r) {
  Giudizio s = giudizio_segnale(q->segnale), n = giudizio_rumore(q->rumore), m = giudizio_margine(q->margine), o = giudizio_occupato(q->occupato);
  Frase reti;
  altre_reti(&reti, q->vicini);
  if (q->ordini > ORDINI_RAFFICA) {
    r->tono = TONO_PROBLEMA;
    componi(&r->titolo, "Qualcuno butta fuori i dispositivi.");
    componi(&r->sotto, "%d ordini di uscire in 10 secondi. Attacco o guasto: attiva la PMF.", q->ordini);
  } else if (!q->sentita) {
    bool mai = q->adesso - q->da < 6000; // appena scelta: può mancare solo il primo annuncio
    r->tono = mai ? TONO_NIENTE : TONO_PROBLEMA;
    componi(&r->titolo, mai ? "Sto ascoltando." : "Non la sento più.");
    componi(&r->sotto, mai ? "Aspetto il primo annuncio di questa rete." : "Qui non arriva, o l’access point è spento.");
  } else if (n.tono == TONO_PROBLEMA) {
    r->tono = TONO_PROBLEMA;
    componi(&r->titolo, "C’è un disturbo che non sembra Wi-Fi.");
    componi(&r->sotto, q->banda == 2 ? "Rumore a %d dBm. Forse un forno a microonde o una telecamera." : "Rumore a %d dBm. Spegni un apparecchio alla volta.", INTERO(q->rumore));
  } else if (s.tono != TONO_OK) {
    r->tono = s.tono;
    componi(&r->titolo, s.tono == TONO_INFO ? "Qui arriva appena." : s.tono == TONO_ATTENZIONE ? "Qui arriva debole." : "Qui quasi non arriva.");
    componi(&r->sotto, s.tono == TONO_INFO ? "Per lavorare basta, per i video è al limite." : s.tono == TONO_ATTENZIONE ? "Una videochiamata può saltare. Avvicina l’access point, o aggiungine uno." : "Il collegamento può cadere. Qui serve un access point più vicino.");
  } else {
    componi(&r->titolo, m.tono >= TONO_ATTENZIONE ? "Arriva, ma c’è rumore." : INTERO(q->segnale) >= -60 ? "Qui arriva forte." : "Qui arriva bene.");
    if (m.tono >= TONO_ATTENZIONE) { r->tono = m.tono; componi(&r->sotto, "Il segnale supera il rumore solo di %d dB.", INTERO(q->margine)); }
    else if (o.tono >= TONO_ATTENZIONE) {
      r->tono = o.tono;
      if (q->vicini) componi(&r->sotto, "Il canale però è %s: %s %s %s%d.", o.parola, reti.s, q->vicini == 1 ? "usa" : "usano", il(q->canale), q->canale);
      else componi(&r->sotto, "Il canale però è %s. Nel conto c’è anche il traffico di questa rete.", o.parola);
    } else if (q->occupato == NIENTE && q->vicini >= VICINI_TROPPI) { r->tono = TONO_ATTENZIONE; componi(&r->sotto, "Il canale però è affollato: %s usano %s%d.", reti.s, il(q->canale), q->canale); }
    else if (q->persi != NIENTE && q->persi > PERSI_TROPPI) { r->tono = TONO_ATTENZIONE; componi(&r->sotto, "Però %d annunci su 100 non arrivano: di solito è interferenza.", q->persi); }
    else if (n.tono == TONO_ATTENZIONE) { r->tono = TONO_ATTENZIONE; componi(&r->sotto, "Il rumore però è un po’ alto: %d dBm.", INTERO(q->rumore)); }
    else {
      r->tono = TONO_OK;
      const char *canale = q->occupato != NIENTE ? "Il canale scorre" : q->vicini ? "Il canale è condiviso" : "Il canale è libero";
      if (q->rumore == NIENTE) componi(&r->sotto, "%s. Il rumore non si misura.", canale);
      else componi(&r->sotto, "%s e il rumore è basso.", canale);
    }
  }
}
