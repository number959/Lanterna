#pragma once
#include "mate.h"

// L'aria: dalle trame di gestione ai numeri delle pagine.
// Entrano solo annunci (beacon), risposte alle ricerche e ordini di disconnessione. Degli ordini si tiene il conto e basta:
// nessun indirizzo di un dispositivo si conserva, si mostra o si scrive. Il BSSID di un access point serve solo a riconoscerlo.
// Niente si salva: allo spegnimento sparisce tutto.

enum {
  ARIA_RETI = 96,     // access point tenuti a mente; quando sono troppi si lascia il più debole
  ARIA_PASSI = 256,   // passi da un quinto di secondo: 51 secondi
  PASSO_MS = 200,
  PERSO_MS = 3000,    // ascolto senza un annuncio: da qui in poi la rete non si sente più
  ARIA_CANALI = 39,   // 13 a 2,4 GHz e 26 a 5 GHz, quelli ammessi in Italia
  CANALI_24 = 13,
  NIENTE = -32768,    // un valore che non si è potuto misurare
};
/** 1..13, poi 36..64, 100..140, 149..173. */
extern const uint8_t CANALI[ARIA_CANALI];
/** Il posto di un canale in CANALI, o -1. */
int canale_indice(int canale);
static inline int canale_banda(int canale) { return canale <= 14 ? 2 : 5; }
/** Canali radar: l'access point deve lasciarli se sente un radar. */
static inline bool canale_radar(int canale) { return canale >= 52 && canale <= 144; }

typedef enum { TRAMA_ANNUNCIO, TRAMA_ORDINE } TipoTrama;
/** Quello che serve di una trama. Si riempie nella funzione di ricezione della radio, quindi è piccola e non usa memoria dinamica. */
typedef struct {
  TipoTrama tipo;
  bool beacon;          // annuncio vero, non risposta a una ricerca: solo questi si contano
  uint8_t bssid[6];
  char ssid[33];        // UTF-8, chiuso da zero; vuoto se la rete è nascosta
  uint8_t canale;       // quello scritto nell'annuncio, altrimenti quello su cui si ascoltava
  uint8_t largo;        // 20, 40, 80 o 160 MHz
  uint8_t centro;       // canale al centro del pezzo largo, 0 a 20 MHz: a 2,4 GHz i 40 MHz possono stare sopra o sotto
  int8_t rssi, rumore;  // dBm; rumore 0 = la radio non lo dice
  uint16_t intervallo;  // tra due annunci, in unità da 1024 microsecondi
  int16_t occupato;     // 0..100, -1 se l'access point non lo dichiara (BSS Load)
  int16_t dispositivi;  // -1 se non li dichiara
} Trama;
/** Legge una trama 802.11 senza la coda di controllo (FCS). Falso se non interessa o è rovinata: non legge mai oltre `lungo`. */
bool trama_leggi(const uint8_t *dati, int lungo, int canale, int rssi, int rumore, Trama *t);

/** Un quinto di secondo della rete che si segue. */
typedef struct {
  int16_t segnale, rumore;    // dBm in sedicesimi, già ammorbiditi; NIENTE se in quel momento non si ascoltava o non è arrivato nulla
  uint8_t attesi, arrivati;   // annunci, in decimi: attesi 0 = si ascoltava altrove
  uint8_t ordini;             // ordini di disconnessione sentiti
} Passo;

/** Una riga della scelta: tutte le radio con lo stesso nome sulla stessa banda. */
typedef struct {
  char ssid[33];
  uint8_t banda;      // 2 o 5
  uint8_t canale;     // della più forte
  uint8_t quante;     // access point
  int16_t segnale;    // dBm della più forte
} ReteVista;

typedef struct {
  uint8_t reti;         // access point con il canale principale qui, sentiti nell'ultimo minuto e mezzo
  int16_t occupato;     // 0..100 dichiarato da uno di loro, NIENTE se nessuno lo dice
  bool coperto;         // una rete larga, o una sul canale accanto, ci passa sopra
  uint32_t ascoltato;   // quando lo si è ascoltato l'ultima volta, in millisecondi; 0 = mai
} CanaleVisto;

/** Quello che le pagine leggono. Lo prepara aria_quadro(). */
typedef struct {
  uint32_t adesso;       // millisecondi
  bool seguo;            // si è scelta una rete
  char ssid[33];
  uint8_t banda, canale, largo;
  char ap;               // 'A', 'B'... quale access point della rete, nell'ordine in cui si sono sentiti
  uint8_t quanti_ap;     // quanti ne ha questa rete, su questa banda
  bool sentita;          // è arrivato qualcosa negli ultimi 3 secondi di ascolto
  uint32_t da;           // da quando la si segue, millisecondi
  fis segnale, rumore;   // dBm; NIENTE se non misurati
  fis margine;           // dB
  fis verso;             // di quanti dB è cambiato il segnale in 3 secondi
  int16_t persi;         // annunci persi su 100, ultimi 10 secondi; NIENTE finché non basta l'ascolto
  int16_t ordini;        // ordini di disconnessione negli ultimi 10 secondi, da chiunque, sul canale che si segue
  int16_t occupato;      // del proprio canale, 0..100; NIENTE se nessuno lo dichiara
  int16_t dispositivi;   // sull'access point; NIENTE se non lo dichiara
  uint8_t vicini;        // altre reti che si sentono forte (sopra -75 dBm) e si sovrappongono al proprio canale
  uint8_t consiglio;     // il canale più libero della stessa banda; uguale a `canale` se va già bene
  CanaleVisto canali[ARIA_CANALI];
  uint8_t in_ascolto;    // indice in CANALI del canale su cui sta la radio adesso
} Quadro;

typedef struct Aria Aria;
struct Aria {
  struct AccessPoint {
    uint8_t bssid[6];
    char ssid[33];
    uint8_t canale, largo, centro, nome;
    bool incerto;              // rssi non vale: sentito solo dal canale accanto, o lasciato perché taceva. La prossima misura vera lo sostituisce
    int16_t rssi, rumore;      // sedicesimi di dBm, ammorbiditi; rumore NIENTE se la radio non lo dice
    int16_t occupato, dispositivi;
    uint16_t intervallo;
    uint32_t visto;            // millisecondi; 0 = posto libero
  } ap[ARIA_RETI];
  char ssid[33];               // la rete che si segue; vuoto = nessuna
  uint8_t banda;
  int seguo;                   // indice in ap, -1 se nessuno
  uint32_t da;
  Passo passi[ARIA_PASSI];     // in tondo
  uint32_t n;                  // passi chiusi da quando si segue la rete
  uint32_t passo_da;           // inizio del passo aperto
  uint32_t adesso;             // fin qui l'ascolto è già contato
  uint8_t in_ascolto;          // indice in CANALI
  uint32_t ascoltato[ARIA_CANALI];
  uint32_t muto_ms;            // ascolto del canale della rete da quando il suo access point tace
  // il passo aperto
  uint32_t ascolto_ms;         // quanto si è ascoltato il canale della rete
  uint32_t resto;              // la parte di annuncio atteso avanzata dal passo prima, in decimi di microsecondo
  uint16_t arrivati, ordini;
};
void aria_avvia(Aria *a, uint32_t adesso);
/** La radio è passata su un altro canale (indice in CANALI). */
void aria_canale(Aria *a, int indice, uint32_t adesso);
void aria_trama(Aria *a, const Trama *t, uint32_t adesso);
/** Da chiamare almeno 10 volte al secondo: chiude i passi e lascia andare gli access point spariti. */
void aria_tempo(Aria *a, uint32_t adesso);
/** Le reti sentite, dalla più forte. Restituisce quante. */
int aria_reti(const Aria *a, ReteVista *v, int max);
void aria_segui(Aria *a, const char *ssid, int banda, uint32_t adesso);
void aria_lascia(Aria *a);
void aria_quadro(const Aria *a, Quadro *q);
/** Il passo di `indietro` passi fa (0 = l'ultimo chiuso), o NULL. */
const Passo *aria_passo(const Aria *a, int indietro);
