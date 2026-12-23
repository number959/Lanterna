import { FIGURE } from '../cielo/figure';
import { cl, mix, mix3, morbido, TAU, type P3 } from '../cielo/lib';

// Il copione dell'apertura: che cosa succede a ogni secondo. Solo conti, niente disegno.
//
// I componenti del PC sono piccole stelle: si accendono una alla volta e girano leggere tra loro finché dura l'analisi. Poi ognuna va al
// suo posto, e insieme formano la stella di Polaris. La stella scende sulla sua gemella della Panoramica: da lì in poi è l'interfaccia.

export interface Componente {
  nome: string;
  /** I passi dell'agente che lo riguardano (windows/internal/collect, stepDefs). */
  sonde: string[];
}
/** Nove, come le stelle di quella di Polaris: il primo ne è il cuore. Li ha ogni PC, e di ognuno l'agente legge qualcosa. */
export const COMPONENTI: Componente[] = [
  { nome: 'Processore', sonde: ['pc', 'load', 'procs'] },
  { nome: 'Memoria', sonde: ['pc', 'load'] },
  { nome: 'Disco', sonde: ['pc', 'autoruns'] },
  { nome: 'Scheda video', sonde: ['pc'] },
  { nome: 'Scheda di rete', sonde: ['adapters', 'wifi', 'gateway', 'router', 'internet', 'trace', 'dns', 'web', 'upnp', 'firewall', 'lan'] },
  { nome: 'Schermo', sonde: ['pc'] },
  { nome: 'Scheda madre', sonde: ['pc'] },
  { nome: 'Porte USB', sonde: ['pc'] },
  { nome: 'Alimentazione', sonde: ['pc'] },
];

// I tempi, in secondi. «Artemis» va a 120 battiti al minuto: quello che succede cade sempre su un suo sedicesimo.
/** Tra una punta e l'altra, quando la stella è arrivata e dice come stanno (cielo.ts). */
export const BATTITO = 0.625;
/** Le sei note che «Artemis» ripete per tutto il brano, un sedicesimo l'una. */
export const FIGURA = 0.75;
/** Quanto prima dell'unione comincia il finale: è l'onda che cresce. */
export const RINCORSA = 1.5;
/** Quando si accende ogni componente. */
export const INIZI = COMPONENTI.map((_, i) => 0.525 + 0.5 * i);
/** Qui finisce il brano d'inizio: i componenti ci sono tutti e si aspetta l'analisi. */
export const LARGO = 8.025;
/** Il primo momento in cui si possono unire, se l'analisi è già finita: prima hanno fatto qualche giro. */
export const PRIMA_UNIONE = LARGO + BATTITO + 2 * FIGURA;
/** Dopo l'unione: i componenti sono al loro posto; la stella intera lascia il centro; è arrivata nella pagina. */
export const ARRIVO = 2.1;
export const SCENDE = 2.5;
export const CHIUSO = 5 * FIGURA;

/** Il primo momento per unirsi da `t` in poi: dove comincia una figura, così il finale riprende le note senza inciampare. */
const aTempo = (t: number) => PRIMA_UNIONE + Math.max(0, Math.ceil((t - PRIMA_UNIONE) / FIGURA - 1e-6)) * FIGURA;

export interface Copione {
  /** Quando i componenti si uniscono; Infinity finché l'analisi è in corso. */
  unione: number;
  /** Per ogni componente, quando ne sono finite le misure; null = tutte già fatte (dimostrazione). */
  misurati: number[] | null;
}

export const copioneFisso = (): Copione => ({ unione: PRIMA_UNIONE, misurati: null });
export const copioneVero = (): Copione => ({ unione: Infinity, misurati: COMPONENTI.map(() => Infinity) });

/** Aggiorna il copione con le sonde finite: quello che è già successo non cambia. Finiti insieme, i componenti si accendono uno dopo l'altro come le note di «Artemis». */
export function prosegui(c: Copione, t: number, sondeFinite: string[], finita: boolean): Copione {
  if (c.unione < Infinity || !c.misurati) return c;
  let n = 0;
  const misurati = c.misurati.map((q, i) => (q < Infinity ? q : finita || COMPONENTI[i].sonde.every((s) => sondeFinite.indexOf(s) >= 0) ? t + (n++ * FIGURA) / 6 : q));
  return { misurati, unione: finita ? aTempo(t + RINCORSA) : Infinity };
}

/** La stella nella finestra: centro e distanza delle punte, in pixel. */
export interface Posto {
  x: number;
  y: number;
  r: number;
}
/** Quanta strada ha fatto la stella verso il suo posto nella pagina, da 0 a 1. */
export const discesa = (c: Copione, t: number) => morbido((t - c.unione - SCENDE) / (CHIUSO - SCENDE));

// ---- I giri. Le misure sono quelle della stella della Panoramica: 1 è la distanza della punta dal centro.

/** Un giro di tutti attorno al cuore, e uno di ogni coppia (vanno poco diverse, se no sembrano ingranaggi); da dove parte ognuna, cercato perché nessuno vada addosso a un altro. */
const TUTTI = 13, COPPIA = [4.6, 4.8, 5, 4.4], PARTE = [5.38, 4.83, 3.77, 0.3];
/** Le stelle di quella di Polaris in giro, dalla punta in alto in senso orario; e in che ordine le prendono i componenti: prima le quattro punte. */
const VERTICI = [0, 4, 1, 5, 2, 6, 3, 7].map((i) => FIGURE.overview.n[i]), CUORE = FIGURE.overview.n[8], FILA = [6, 2, 0, 4, 7, 3, 1, 5];

/** Di quanto hanno girato tutti insieme, e in quanti quarti di giro si fermeranno: verso l'unione rallentano finché ognuno ha davanti una stella. */
function girati(c: Copione, t: number): [g: number, quarti: number] {
  const da = c.unione - RINCORSA, dura = RINCORSA + ARRIVO, v = TAU / TUTTI;
  if (t <= da) return [v * t, 0];
  const quarti = Math.ceil((v * (da + 0.6 * dura)) / (TAU / 4)), k = Math.min(1, (t - da) / dura);
  return [v * da + ((quarti * TAU) / 4 - v * da) * k * k * (3 - 2 * k) + v * dura * k * (1 - k) ** 2, quarti];
}

/** Dove sta il componente n al secondo t. */
export function posto(c: Copione, n: number, t: number): P3 {
  const uniti = morbido((t - c.unione + RINCORSA) / (RINCORSA + 0.9)), arrivati = morbido((t - c.unione - 0.4) / (ARRIVO - 0.4));
  if (!n) return mix3([0.05 * Math.cos(0.5 * t), 0.05 * Math.sin(0.4 * t), 0.06], CUORE, arrivati);
  const s = FILA[n - 1], coppia = s >> 1, [g, quarti] = girati(c, t);
  // In due girano uno attorno all'altro; le quattro coppie girano attorno al cuore.
  const a = g + TAU * (0.1875 - coppia / 4), b = (TAU * t) / COPPIA[coppia] + PARTE[coppia] + (s & 1 ? Math.PI : 0);
  const danza: P3 = [0.76 * Math.cos(a) + 0.28 * Math.cos(b), 0.76 * Math.sin(a) + 0.28 * Math.sin(b), 0.14 * Math.sin(0.6 * t + s)];
  // Unendosi corrono sul contorno della stella, l'astroide: a ogni punta rallentano da soli.
  const f = g + TAU * (0.25 - s / 8), fine = TAU * (0.25 - s / 8 + quarti / 4), v = VERTICI[(((s - 2 * quarti) % 8) + 8) % 8];
  const contorno: P3 = [Math.cos(f) ** 3 + (v[0] - Math.cos(fine) ** 3) * arrivati, Math.sin(f) ** 3 + (v[1] - Math.sin(fine) ** 3) * arrivati, v[2] * arrivati];
  const p = mix3(danza, contorno, uniti), via = (1 - cl((t - INIZI[n]) / 4.2)) ** 3;
  // Arrivano dal fondo del cielo, piccoli e lontani.
  return [p[0] * (1 + 1.1 * via), p[1] * (1 + 0.5 * via) + 2 * via, p[2] + 0.3 * via];
}

/** Quanto è acceso il componente n: nasce, resta velato finché non è misurato, poi è pieno. */
export function luce(c: Copione, n: number, t: number): number {
  const misurato = c.misurati ? mix(0.5, 1, morbido((t - c.misurati[n]) / 0.6)) : 1;
  return morbido((t - INIZI[n]) / 0.9) * mix(1, misurato, morbido(t - LARGO + 1));
}
/** Il bagliore di quando nasce e di quando è misurato, che si spegne piano. */
export const lampo = (c: Copione, n: number, t: number) => [INIZI[n], c.misurati?.[n] ?? Infinity].reduce((s, q) => s + (t < q ? 0 : Math.exp((q - t) / 0.7) * cl((t - q) / 0.12)), 0);
