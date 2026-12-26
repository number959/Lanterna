#pragma once
#include "tela.h"

// I segni del cielo di Polaris: la stella ferma, le stelle dei giudizi, i fili di punti, le etichette.
// Il tempo è in millisecondi; le forze vanno da 0 a 255.
extern const Tinta LUME[5];
extern const Inchiostro COLORE[5];
/** Un angolo che avanza con il tempo, in radianti al secondo. Non salta quando i millisecondi ricominciano da zero. */
#define RAD_S(v) ((uint32_t)((v) * 2670.1767))
static inline ang fase(uint32_t ms, uint32_t giri) { return (ang)((ms * giri) >> 8); }

/** La stella di una risposta: la forma dice il giudizio, il colore lo ripete. r è il cuore. */
void astro(Tela *t, fis x, fis y, fis r, Tono tono, uint32_t ms, int a);
/** Una stella piccola. */
void stellina(Tela *t, Tinta c, fis x, fis y, fis r, int a);
/** La stella STARNET, di raggio r. */
void polare(Tela *t, fis x, fis y, fis r, uint32_t ms, int a, int densita);
/** Un filo di punti. */
void punti(Tela *t, Tinta c, fis x1, fis y1, fis x2, fis y2, int a, fis passo);
/** Polvere che scorre da un punto all'altro. */
void polvere(Tela *t, Tinta c, fis x1, fis y1, fis x2, fis y2, int n, fis largo, int a, uint32_t ms, uint32_t seme);
/** Nome e valore accanto a una stella. */
void etichetta(Tela *t, const char *nome, const char *valore, int x, int y, Tono tono, Lato lato, int a);
/** Una parola che si tocca: sotto ha un filo di luce. Restituisce la larghezza. */
int comando(Tela *t, const char *s, int x, int y, Lato lato, int a);
