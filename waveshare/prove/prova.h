#pragma once
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// Il minimo per provare il nucleo con gcc: una riga per ogni controllo che non torna, e alla fine il conto.
static int prove_fatte, prove_male;
#define VERO(c) do { prove_fatte++; if (!(c)) { prove_male++; printf("NO %s:%d  %s\n", __FILE__, __LINE__, #c); } } while (0)
#define UGUALE(a, b) do { long _a = (long)(a), _b = (long)(b); prove_fatte++; if (_a != _b) { prove_male++; printf("NO %s:%d  %s = %ld, atteso %ld\n", __FILE__, __LINE__, #a, _a, _b); } } while (0)
#define VICINO(a, b, e) do { long _a = (long)(a), _b = (long)(b); prove_fatte++; if (labs(_a - _b) > (long)(e)) { prove_male++; printf("NO %s:%d  %s = %ld, atteso %ld (piu' o meno %ld)\n", __FILE__, __LINE__, #a, _a, _b, (long)(e)); } } while (0)
#define SCRITTO(a, b) do { const char *_a = (a), *_b = (b); prove_fatte++; if (strcmp(_a, _b)) { prove_male++; printf("NO %s:%d  %s = «%s», atteso «%s»\n", __FILE__, __LINE__, #a, _a, _b); } } while (0)
#define FINE(nome) do { printf("%s: %d controlli, %d non tornano\n", nome, prove_fatte, prove_male); return prove_male ? 1 : 0; } while (0)
