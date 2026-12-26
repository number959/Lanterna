#pragma once
#include "aria.h"
#include "tela.h"

// Le parole. Soglie e nomi sono quelli di core/src/engine/diretta.ts (SCALE): core/test/waveshare.test.ts controlla che restino uguali.
typedef struct { const char *parola; Tono tono; } Giudizio;
/** Una scala è una fila di gradini: vale il primo che va bene. L'ultimo ha limite ±999: tutto il resto. */
typedef struct { int limite; const char *parola; Tono tono; } Gradino;
extern const Gradino SEGNALE[], RUMORE[], MARGINE[], OCCUPATO[];
Giudizio giudizio_segnale(fis dbm);
Giudizio giudizio_rumore(fis dbm);
Giudizio giudizio_margine(fis db);
Giudizio giudizio_occupato(int percento);

typedef struct { char s[176]; int n; } Frase;
/** Compone una frase: %d un numero (col segno meno giusto), %s una parola, %% il segno di percento. Quello che non ci sta si taglia. */
void componi(Frase *f, const char *modello, ...);

/** La risposta della prima pagina: che cosa succede e che cosa fare. */
typedef struct { Tono tono; Frase titolo, sotto; } Racconto;
void racconta(const Quadro *q, Racconto *r);

/** Le quattro stelle: valore breve e tono. */
enum { STELLA_SEGNALE, STELLA_CANALE, STELLA_RUMORE, STELLA_DISTURBI };
Tono stella_dice(const Quadro *q, int quale, Frase *f);
/** Ordini di disconnessione in 10 secondi: oltre, è una raffica. Annunci persi su 100: oltre, si dice. */
enum { ORDINI_RAFFICA = 20, PERSI_TROPPI = 20, VICINI_TROPPI = 4 };
