// Scritto da scripts/musica/genera.py: non si cambia a mano.

/** Dove sta ogni suono in suoni.ogg: da quale secondo e per quanto. */
export const INDICE = {
  tap: [0.0, 0.0778],
  tacca: [0.1578, 0.0388],
  scatto: [0.2766, 0.1403],
  open: [0.4969, 1.8406],
  chiudi: [2.4176, 1.8634],
  success: [4.361, 2.3341],
  complete: [6.7751, 3.929],
  warn: [10.7841, 2.0401],
  error: [12.9041, 2.3775],
  alert: [15.3617, 2.2168],
  stella0: [17.6585, 2.7472],
  tocco0: [20.4857, 1.6785],
  guarita0: [22.2442, 2.8425],
  stella1: [25.1667, 2.7315],
  tocco1: [27.9782, 1.6561],
  guarita1: [29.7143, 2.8268],
  stella2: [32.6211, 2.7038],
  tocco2: [35.4049, 1.8394],
  guarita2: [37.3244, 2.8814],
  stella3: [40.2858, 2.7315],
  tocco3: [43.0973, 1.6081],
  guarita3: [44.7853, 2.8814],
  gira: [47.7467, 2.859],
  rigira: [50.6858, 2.859],
  casa: [53.6248, 3.069],
  raggio: [56.7738, 3.2096],
  risposta: [60.0634, 1.5084],
  misura: [61.6517, 1.764],
  manca: [63.4958, 1.9064],
  guasto: [65.4822, 1.2529],
} as const;

/** L'attesa gira su sé stessa: quanto dura un giro e quanto margine c'è prima e dopo, in secondi. */
export const GIRO_ATTESA = { dura: 12, margine: 0.25 };
