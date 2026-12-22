import { ELEMENTI } from './modelli';

// Il copione dell'apertura: che cosa si vede a ogni secondo. Solo conti, niente disegno.
//
// Il marchio è sulla facciata; la facciata si apre lungo il canale a S. Dentro, un montaggio di riprese ravvicinate:
// una lama di luce scansiona gli elementi della rete uno alla volta. Poi il campo si allarga: stanno sui vertici della
// stella del marchio. Finita l'analisi la ripresa sale, i loro puntini riempiono la stella, e la stella scende al suo posto
// nella Panoramica: da lì in poi è l'interfaccia.

export type P3 = [x: number, y: number, z: number];

/** Distanza dal centro alle punte della stella, in metri della scena. */
export const RAGGIO = 11;
/** Centro della stella e distanza delle punte nel disegno del marchio (brand-paths.ts). */
export const CENTRO: [number, number] = [627.2, 513.5];
export const PUNTA = 215;

/**
 * Un battito della musica: gli stacchi cadono sui battiti, come al montaggio di un film. Ogni battito ha tre passi; in tre
 * battiti il giro della stella è completo, un passo per elemento.
 */
export const BATTITO = 0.62;
export const PASSO = BATTITO / 3;
/** Il giro: dal centro, poi in senso orario fino alla punta in alto (indici di ELEMENTI). */
export const GIRO = [0, 3, 6, 1, 5, 2, 7, 4, 8];

/** Quando la facciata comincia ad aprirsi e in quanto tempo. */
export const APRE = 0.9;
export const APERTURA = 1.15;

interface Ripresa {
  dura: number;
  /** Angolo attorno all'elemento (0 = di fronte), altezza della ripresa in gradi, distanza: da… a. */
  giro: [number, number];
  alza: [number, number];
  lontano: [number, number];
  /** Altezza del punto guardato. */
  guarda: [number, number];
  /** Lunghezza dell'obiettivo: 1 = altezza del quadro alla distanza 1. */
  fuoco: number;
  apertura: number;
  /** Spostamento laterale del punto guardato. */
  x?: [number, number];
}

/** Una ripresa per elemento, nello stesso ordine di ELEMENTI. */
export const MONTAGGIO: Ripresa[] = [
  { dura: 2 * BATTITO, giro: [-34, -20], alza: [20, 13], lontano: [6.4, 3.9], guarda: [0.55, 0.62], fuoco: 1.35, apertura: 7 },
  { dura: BATTITO, giro: [-30, -19], alza: [17, 13], lontano: [2.75, 2.35], guarda: [0.2, 0.2], fuoco: 1.5, apertura: 9, x: [-0.35, 0.1] },
  { dura: BATTITO, giro: [-52, -44], alza: [5, 7], lontano: [4.4, 4.0], guarda: [1.05, 1.1], fuoco: 1.2, apertura: 9, x: [0.5, 0.1] },
  { dura: BATTITO, giro: [152, 140], alza: [17, 13], lontano: [3.9, 3.5], guarda: [0.75, 0.8], fuoco: 1.35, apertura: 12 },
  { dura: BATTITO, giro: [20, 34], alza: [-27, -22], lontano: [4.6, 4.1], guarda: [1.95, 2.0], fuoco: 1.25, apertura: 8 },
  { dura: BATTITO, giro: [30, 18], alza: [19, 15], lontano: [4.3, 3.9], guarda: [0.5, 0.52], fuoco: 1.35, apertura: 10 },
  { dura: BATTITO, giro: [24, 34], alza: [-14, -11], lontano: [6.6, 6.2], guarda: [3.6, 3.9], fuoco: 0.95, apertura: 5 },
  { dura: BATTITO, giro: [-46, -37], alza: [3, 6], lontano: [4.6, 4.2], guarda: [1.35, 1.4], fuoco: 1.2, apertura: 8, x: [0.5, 0.2] },
  { dura: 2 * BATTITO, giro: [-14, 4], alza: [-3, 2], lontano: [12.4, 10.6], guarda: [4.0, 4.0], fuoco: 1.35, apertura: 3 },
];

/** Inizio di ogni ripresa: la prima si intravede già mentre la facciata si apre. */
export const INIZI = MONTAGGIO.map((_, i) => APRE + 0.25 + MONTAGGIO.slice(0, i).reduce((s, r) => s + r.dura, 0));
/** Fine del montaggio: da qui il campo è largo e, con l'analisi vera, si aspetta. */
export const LARGO = INIZI[INIZI.length - 1] + MONTAGGIO[MONTAGGIO.length - 1].dura;

/** Dopo l'unione, in secondi. */
export const SALITA = 1.34;
const DECOLLO = 1.02;
/** Da qui la stella lascia il centro dello schermo. */
export const SCENDE = 1.55;
/** Il film è chiuso: la stella è al suo posto nella pagina. */
export const CHIUSO = 4 * BATTITO;

/** Il primo momento in cui gli elementi si possono unire, se l'analisi è già finita. */
export const PRIMA_UNIONE = LARGO + BATTITO;

/** Il primo battito della musica da `t` in poi. */
const aTempo = (t: number) => INIZI[0] + Math.ceil((t - INIZI[0]) / BATTITO - 1e-6) * BATTITO;

/** I passi della musica dopo `da` e fino ad `a` compreso. Dall'unione in poi non ce ne sono più. */
export function passi(c: Copione, da: number, a: number): number[] {
  const v: number[] = [];
  for (let k = Math.max(0, Math.floor((da - INIZI[0]) / PASSO)); quandoPasso(k) <= a && quandoPasso(k) < c.unione - 1e-6; k++) if (quandoPasso(k) > da) v.push(k);
  return v;
}
export const quandoPasso = (k: number) => INIZI[0] + k * PASSO;

const chiudi = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const tra = (a: number, b: number, k: number) => a + (b - a) * k;
export const dolce = (x: number) => {
  const k = chiudi(x);
  return k * k * k * (k * (k * 6 - 15) + 10);
};
const parte = (x: number) => chiudi(x) ** 3;
const arriva = (x: number) => 1 - (1 - chiudi(x)) ** 3;
const RAD = Math.PI / 180;

export interface Copione {
  /** Quando gli elementi si uniscono; Infinity finché l'analisi è in corso. */
  unione: number;
  /** Per ogni elemento, quando ne sono finite le misure; null = tutte già fatte (dimostrazione). */
  misurati: number[] | null;
}

export const copioneFisso = (): Copione => ({ unione: PRIMA_UNIONE, misurati: null });
export const copioneVero = (): Copione => ({ unione: Infinity, misurati: ELEMENTI.map(() => Infinity) });

/** Aggiorna il copione con le sonde finite: quello che è già successo non cambia. */
export function prosegui(c: Copione, t: number, sondeFinite: string[], finita: boolean): Copione {
  if (c.unione < Infinity || !c.misurati) return c;
  const misurati = c.misurati.map((q, i) => (q < Infinity ? q : finita || ELEMENTI[i].sonde.every((s) => sondeFinite.indexOf(s) >= 0) ? t : q));
  return { misurati, unione: finita ? Math.max(PRIMA_UNIONE, aTempo(t + 0.35)) : Infinity };
}

/** Elemento inquadrato durante il montaggio, -1 fuori. */
export function inScena(t: number): number {
  if (t >= LARGO) return -1;
  let i = -1;
  while (i + 1 < INIZI.length && t >= INIZI[i + 1]) i++;
  return i;
}

export interface Fotogramma {
  t: number;
  occhio: P3;
  guarda: P3;
  su: P3;
  fuoco: number;
  /** Quanta altezza della finestra occupa il quadro (il resto sono le bande nere). */
  quadro: number;
  nitido: number;
  apertura: number;
  /** Per ogni elemento e filo: livello scansionato, luce, spessore e luce della lama. */
  elementi: Float32Array;
  faro: [number, number, number, number];
  terra: [number, number];
  volo: number;
  /** Distanza delle punte della stella in altezze del quadro, e luce dei puntini. */
  stella: number;
  luceStella: number;
}

/** Il quadro: formato cinema 2,39:1 nelle finestre larghe, tutta l'altezza in quelle strette. Con il copione, quanto resta delle bande al secondo t: dopo l'unione si ritirano. */
export function bande(W: number, H: number, c?: Copione, t = 0): number {
  return (W > H * 1.2 ? Math.max(0, (H - W / 2.39) / 2) : 0) * (c ? 1 - dolce((t - c.unione) / 1.2) : 1);
}

/** Lato del simbolo sulla facciata, in pixel. */
export const latoMarchio = (W: number, H: number) => Math.min(H * 0.34, W * 0.42);

/** Dall'alto gli elementi coincidono con i vertici della stella grande. */
const DALL_ALTO = 53;
const F_ALTO = 1.55;

/** La stella nella finestra: centro e distanza delle punte, in pixel. */
export interface Posto {
  x: number;
  y: number;
  r: number;
}

/** Quanta strada ha fatto la stella verso il suo posto nella pagina, da 0 a 1. */
export const discesa = (c: Copione, t: number) => dolce((t - c.unione - SCENDE) / (CHIUSO - SCENDE));

/** `posto`: dove sta la stella nella pagina; la sua grandezza è già nel fotogramma, lo spostamento lo fa chi lo mostra. */
export function fotogramma(c: Copione, t: number, W: number, H: number, posto?: Posto): Fotogramma {
  const quadro = 1 - (2 * bande(W, H)) / H;
  // Nelle finestre strette il campo si allarga in altezza: gli oggetti restano larghi quanto il quadro.
  const stretto = Math.min(1, W / (H * quadro) / 1.45);
  const u = t - c.unione;
  const i = inScena(t);
  const elementi = new Float32Array(18 * 4);
  const largo = dolce((t - LARGO) / 0.7);
  // Nel campo largo la luce fa il giro della stella a tempo di musica: un passo, un elemento.
  const passo = Math.floor((t - LARGO) / PASSO + 1e-6), acceso = t >= LARGO && u < 0 ? GIRO[passo % 9] : -1, lampo = 1.1 * Math.exp(-6 * (t - LARGO - passo * PASSO));
  ELEMENTI.forEach((e, n) => {
    const k = (t - INIZI[n] - (n ? 0.02 : 0.3)) / (MONTAGGIO[n].dura * (n ? 0.8 : 0.62));
    const fatto = c.misurati ? 0.34 + 0.66 * dolce((t - c.misurati[n]) / 0.6) : 1;
    elementi[n * 4] = k <= 0 ? -1 : tra(-0.02, e.alto * 1.06 + 0.1, tra(chiudi(k), dolce(k), 0.6));
    elementi[n * 4 + 1] = k <= 0 ? 0 : tra(1, fatto, largo) * (n === acceso ? 1 + lampo : 1);
    elementi[n * 4 + 2] = 0.03 + e.alto * 0.022;
    elementi[n * 4 + 3] = 1 - chiudi((k - 0.92) / 0.15);
    if (n > 0) {
      const f = (8 + n) * 4;
      elementi[f] = dolce((t - LARGO + 0.35 - n * 0.03) / 0.9) * 1.01 - 0.005;
      elementi[f + 1] = 0.75 * tra(1, fatto, largo) * (1 - dolce(u / (SALITA * 0.8)));
    }
  });
  const orlo = arriva((u - 0.35) / 0.75);
  elementi[17 * 4] = orlo * 1.01 - 0.005;
  elementi[17 * 4 + 1] = u > 0 ? 1 : 0;

  let occhio: P3, guarda: P3, su: P3 = [0, 1, 0], fuoco: number, nitido: number, apertura: number;
  if (i >= 0 || t < INIZI[0]) {
    const n = Math.max(0, i), r = MONTAGGIO[n], e = ELEMENTI[n];
    // La prima ripresa entra mentre la facciata si apre; le altre scorrono a velocità quasi costante.
    const q = chiudi((t - INIZI[n]) / r.dura), k = n ? q : arriva(q);
    const g = tra(...r.giro, k) * RAD, a = tra(...r.alza, k) * RAD, d = tra(...r.lontano, k) / tra(1, stretto, 0.8);
    const lx = r.x ? tra(...r.x, k) : 0;
    guarda = [e.posto[0] * RAGGIO + lx * Math.cos(g), tra(...r.guarda, k), e.posto[1] * RAGGIO - lx * Math.sin(g)];
    occhio = [guarda[0] + d * Math.cos(a) * Math.sin(g), guarda[1] + d * Math.sin(a), guarda[2] + d * Math.cos(a) * Math.cos(g)];
    fuoco = r.fuoco;
    nitido = d * 0.93;
    apertura = r.apertura;
  } else {
    // Campo largo: gira piano finché l'analisi non finisce, poi sale fino a guardare dritto in giù, col nord in alto.
    const sale = dolce(u / SALITA);
    const q = t - LARGO;
    const g = tra((-26 + 7 * q ** 0.8) * RAD, 0, sale), a = tra((9 + 7 * dolce(q / 9)) * RAD, Math.PI / 2 - 0.0005, sale);
    const d = tra(tra(22, 29, arriva(q / 6)), DALL_ALTO, dolce(u / SALITA + 0.12)) / stretto;
    guarda = [0, tra(1.9, 0, sale), tra(-1.2, 0, sale)];
    occhio = [d * Math.cos(a) * Math.sin(g), guarda[1] + d * Math.sin(a), guarda[2] + d * Math.cos(a) * Math.cos(g)];
    fuoco = tra(1.3, F_ALTO, sale);
    nitido = d * 0.9;
    apertura = 2.2 * (1 - sale);
  }
  const n = Math.max(0, i), attivo = ELEMENTI[n];
  const lama = i < 0 ? 0 : elementi[n * 4 + 3] * chiudi((t - INIZI[n]) * 9) * (1 - chiudi(elementi[n * 4] / 3.2) * 0.8);
  const grande = (RAGGIO * F_ALTO * stretto) / DALL_ALTO;
  return {
    t,
    occhio,
    guarda,
    su,
    fuoco,
    quadro,
    nitido,
    apertura,
    elementi,
    faro: [attivo.posto[0] * RAGGIO, attivo.posto[1] * RAGGIO, lama, attivo.id === 'internet' ? 7 : 2.4],
    terra: [Math.max(0, t - APRE - 0.35) * 11, 1 - dolce((u - 0.5) / 0.7)],
    volo: u - DECOLLO,
    stella: tra(grande, posto ? posto.r / (H * quadro) : grande, discesa(c, t)),
    luceStella: 1,
  };
}

/** Quanto è aperta la facciata: 0 = chiusa, 1 = fuori dal quadro. */
export function facciata(t: number): number {
  const k = (t - APRE) / APERTURA;
  return k <= 0 ? 0 : k >= 1 ? 1 : k < 0.32 ? 0.05 * dolce(k / 0.32) : 0.05 + 0.95 * parte((k - 0.32) / 0.68);
}
