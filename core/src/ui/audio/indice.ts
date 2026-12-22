// Scritto da scripts/musica/genera.py: non si cambia a mano.

/** Dove sta ogni suono in suoni.ogg: da quale secondo e per quanto. */
export const INDICE = {
  tap: [0.0, 0.16],
  tacca: [0.24, 0.07],
  scatto: [0.39, 0.2],
  open: [0.67, 1.3],
  success: [2.05, 1.7],
  complete: [3.83, 3.8],
  warn: [7.71, 1.4],
  error: [9.19, 1.7],
  alert: [10.97, 0.95],
  stella0: [12.0, 2.5],
  tocco0: [14.58, 1.6],
  guarita0: [16.26, 2.7],
  stella1: [19.04, 2.5],
  tocco1: [21.62, 1.6],
  guarita1: [23.3, 2.7],
  stella2: [26.08, 2.5],
  tocco2: [28.66, 1.6],
  guarita2: [30.34, 2.7],
  stella3: [33.12, 2.5],
  tocco3: [35.7, 1.6],
  guarita3: [37.38, 2.7],
  chiudi: [40.16, 1.3],
  gira: [41.54, 2.6],
  rigira: [44.22, 2.6],
  casa: [46.9, 2.9],
  raggio: [49.88, 2.6],
  risposta: [52.56, 0.75],
  manca: [53.39, 1.2],
  misura: [54.67, 2.0],
  guasto: [56.75, 1.3],
} as const;

/** L'attesa gira su sé stessa: quanto dura un giro e quanto margine c'è prima e dopo, in secondi. */
export const GIRO_ATTESA = { dura: 14.88, margine: 0.25 };
