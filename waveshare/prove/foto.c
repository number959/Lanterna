// Fa girare l'app come sulla scheda, seguendo un copione, e scrive foto e film. Si usa con foto.sh, oppure: foto <copione> <cartella>
// Il copione ha un comando per riga; quello che segue un # non conta:
//   t <ms>                      fa passare il tempo, 50 ms per immagine
//   tocca x y                   un tocco
//   tieni x y ms                il dito fermo sul vetro
//   trascina x0 y0 x1 y1 ms     il dito che si sposta
//   stanza n                    fermi nella stanza n; -1: si cammina
//   disturbo|raffica|sparita 0|1
//   batteria n                  -1: senza batteria
//   ora hh:mm                   ora -1: l'orologio non è mai stato regolato
//   foto nome                   nome.ppm
//   film nome ... fine          nome.rgb (RGB24, 20 al secondo) e nome.pcm (il suono dell'app: 16 bit, 16 kHz, lungo uguale)
//   riprendi nome ... fine      continua un film chiuso: quello che è successo in mezzo non si vede
#include <stdio.h>
#include <stdlib.h>
#include "catena.h"

enum { IMMAGINE_MS = 50 };
static Catena c;
static uint8_t rgb[LARGO * ALTO * 3];
static const char *cartella;
static int riga, piene;         // piene: immagini in cui sulla tela non c'è stato tutto
static FILE *film, *voce;

static void male(const char *perche) {
  fprintf(stderr, "copione, riga %d: %s\n", riga, perche);
  exit(1);
}

static FILE *apri(const char *nome, const char *coda, const char *modo) {
  char percorso[600];
  snprintf(percorso, sizeof percorso, "%s/%s.%s", cartella, nome, coda);
  FILE *f = fopen(percorso, modo);
  if (!f) male(percorso);
  return f;
}

static void versa(const void *dati, size_t quanti, FILE *f) {
  if (fwrite(dati, 1, quanti, f) != quanti) male("il disco è pieno?");
}

static void immagini(int ms) {
  for (; ms > 0; ms -= IMMAGINE_MS) {
    catena_passo(&c, IMMAGINE_MS);
    if (c.tela.perse && !piene++) fprintf(stderr, "copione, riga %d: sulla tela non ci stanno %d cose\n", riga, c.tela.perse);
    if (!film) continue;
    int16_t pcm[SUONO_HZ * IMMAGINE_MS / 1000];
    catena_suono(&c, pcm, SUONO_HZ * IMMAGINE_MS / 1000);
    catena_punti(&c, rgb, 3);
    versa(rgb, sizeof rgb, film);
    versa(pcm, sizeof pcm, voce);
  }
}

static void chiudi_film(void) {
  if (fclose(film) | fclose(voce)) male("il disco è pieno?");
  film = voce = NULL;
}

int main(int argc, char **argv) {
  if (argc != 3) {
    fprintf(stderr, "Uso: foto <copione> <cartella>\n");
    return 1;
  }
  FILE *copione = fopen(argv[1], "r");
  if (!copione) {
    perror(argv[1]);
    return 1;
  }
  cartella = argv[2];
  catena_avvia(&c, 1);
  char testo[300], nome[100];
  while (fgets(testo, sizeof testo, copione)) {
    riga++;
    testo[strcspn(testo, "#\r\n")] = 0;
    int x, y, x1, y1, n, letto = 0;
    // %n si riempie solo se la riga è arrivata in fondo: così una riga con qualcosa in più, o in meno, non passa.
#define RIGA(forma, ...) (letto = 0, sscanf(testo, forma " %n", __VA_ARGS__, &letto), letto && !testo[letto])
    if (!testo[strspn(testo, " \t")]) continue;
    if (RIGA("t %d", &n)) immagini(n);
    else if (RIGA("tocca %d %d", &x, &y)) {
      catena_dito(&c, true, x, y);
      immagini(100);
      catena_dito(&c, false, x, y);
      immagini(IMMAGINE_MS);
    } else if (RIGA("tieni %d %d %d", &x, &y, &n)) {
      catena_dito(&c, true, x, y);
      immagini(n);
      catena_dito(&c, false, x, y);
      immagini(IMMAGINE_MS);
    } else if (RIGA("trascina %d %d %d %d %d", &x, &y, &x1, &y1, &n)) {
      for (int fatto = 0; fatto <= n; fatto += IMMAGINE_MS) {
        catena_dito(&c, true, x + (x1 - x) * fatto / massimo(n, 1), y + (y1 - y) * fatto / massimo(n, 1));
        immagini(IMMAGINE_MS);
      }
      catena_dito(&c, false, x1, y1);
      immagini(IMMAGINE_MS);
    } else if (RIGA("stanza %d", &n)) c.finta.stanza = n;
    else if (RIGA("disturbo %d", &n)) c.finta.disturbo = n;
    else if (RIGA("raffica %d", &n)) c.finta.raffica = n;
    else if (RIGA("sparita %d", &n)) c.finta.sparita = n;
    else if (RIGA("batteria %d", &n)) c.scheda.batteria = (int16_t)n;
    else if (RIGA("ora %d:%d", &x, &y)) c.ora = x * 60 + y, c.scarto = 0;
    else if (RIGA("ora %d", &n) && n < 0) c.ora = n;
    else if (RIGA("foto %99[^/ \t]", nome)) {
      FILE *f = apri(nome, "ppm", "wb");
      catena_punti(&c, rgb, 3);
      fprintf(f, "P6 %d %d 255\n", LARGO, ALTO);
      versa(rgb, sizeof rgb, f);
      if (fclose(f)) male("il disco è pieno?");
    } else if ((n = RIGA("film %99[^/ \t]", nome)) || RIGA("riprendi %99[^/ \t]", nome)) {
      if (film) male("un film è già aperto: manca «fine»");
      film = apri(nome, "rgb", n ? "wb" : "ab");
      voce = apri(nome, "pcm", n ? "wb" : "ab");
    } else if (!strcmp(testo, "fine")) {
      if (!film) male("«fine» senza «film»");
      chiudi_film();
    } else male(testo);
  }
  if (film) male("il film non ha la sua «fine»");
  fclose(copione);
  if (piene) fprintf(stderr, "tela piena in %d immagini\n", piene);
  return piene ? 1 : 0;
}
