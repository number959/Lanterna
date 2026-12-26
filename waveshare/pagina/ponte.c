// Il ponte tra la pagina di prova e il programma della scheda. Si compila per il browser con monta.sh, senza librerie.
#include "../prove/catena.h"
#include "musica.h"

#define FUORI(nome) __attribute__((export_name(#nome))) nome

// Con -mbulk-memory queste tre diventano una sola istruzione del browser: non richiamano sé stesse.
void *memcpy(void *dove, const void *da, size_t n) { return __builtin_memcpy(dove, da, n); }
void *memmove(void *dove, const void *da, size_t n) { return __builtin_memmove(dove, da, n); }
void *memset(void *dove, int v, size_t n) { return __builtin_memset(dove, v, n); }
int memcmp(const void *a, const void *b, size_t n) {
  const uint8_t *x = a, *y = b;
  for (; n; n--, x++, y++) if (*x != *y) return *x - *y;
  return 0;
}
size_t strnlen(const char *s, size_t max) {
  size_t n = 0;
  while (n < max && s[n]) n++;
  return n;
}
size_t strlen(const char *s) { return strnlen(s, SIZE_MAX); }
int strcmp(const char *a, const char *b) {
  while (*a && *a == *b) a++, b++;
  return (uint8_t)*a - (uint8_t)*b;
}
char *strncpy(char *dove, const char *da, size_t n) {
  size_t i = 0;
  for (; i < n && da[i]; i++) dove[i] = da[i];
  for (; i < n; i++) dove[i] = 0;
  return dove;
}

static Catena c;
static uint8_t rgba[LARGO * ALTO * 4];
static int16_t pcm[1024];

void FUORI(avvia)(uint32_t seme) { catena_avvia(&c, seme); }
/** Fa passare il tempo e prepara l'immagine. Restituisce dove sono i punti. */
uint8_t *FUORI(passo)(uint32_t ms) {
  catena_passo(&c, ms);
  catena_punti(&c, rgba, 4);
  return rgba;
}
void FUORI(dito)(bool giu, int x, int y) { catena_dito(&c, giu, x, y); }
/** L'altoparlante serve: la musica dell'accensione non è finita, o si ascolta il segnale. */
bool FUORI(suona)(void) { return c.app.suona || (c.app.musica && c.suono.musica < MUSICA_CAMPIONI); }
/** 1024 campioni a 16 kHz. */
int16_t *FUORI(suono)(void) {
  catena_suono(&c, pcm, 1024);
  return pcm;
}
void FUORI(ora)(int minuti) { c.ora = minuti; }
void FUORI(stanza)(int quale) { c.finta.stanza = quale; }
void FUORI(disturbo)(bool si) { c.finta.disturbo = si; }
void FUORI(raffica)(bool si) { c.finta.raffica = si; }
void FUORI(sparita)(bool si) { c.finta.sparita = si; }
