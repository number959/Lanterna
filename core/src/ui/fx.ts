import { useSyncExternalStore } from 'react';
import { TELEFONO } from './telefono';

// Grafica leggera: niente trasparenze sfocate, bagliori e stelle in movimento e
// filtri SVG di sfocatura. Si attiva da sola se i fotogrammi risultano lenti
// (rendering senza GPU: macchine virtuali, desktop remoto, PC datati) oppure
// per scelta dell'utente, che vince sulla misura automatica.

export type FxPref = 'auto' | 'full' | 'lite';
const KEY = 'polaris.fx';

interface FxState {
  lite: boolean;
  auto: boolean; // attivata dalla misura, non dall'utente
  /** Un test del processore, del disco o della memoria è in corso: il PC è tutto suo, e il cielo sta fermo. */
  prova: boolean;
}

let state: FxState = { lite: false, auto: false, prova: false };
const listeners = new Set<() => void>();

function set(next: Partial<FxState>) {
  state = { ...state, ...next };
  document.documentElement.classList.toggle('lite', state.lite);
  listeners.forEach((l) => l());
}

const prove = new Set<string>();
export function provaInCorso(quale: string, si: boolean) {
  if (prove.has(quale) === si) return;
  if (si) prove.add(quale);
  else prove.delete(quale);
  set({ prova: prove.size > 0 });
}

export function readFxPref(): FxPref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'full' || v === 'lite') return v;
  } catch {
    /* archiviazione non disponibile */
  }
  return 'auto';
}

export function setFxPref(pref: FxPref) {
  try {
    if (pref === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* resta solo per questa sessione */
  }
  set({ lite: pref === 'lite', auto: false });
}

export const useFx = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );

/** L'apertura misura da sé i suoi fotogrammi: finché dura non dice nulla su come va l'interfaccia. */
let sospesa = false;
export const sospendiMisura = (si: boolean) => {
  sospesa = si;
};

/** Mediana dei tempi tra fotogrammi sopra la quale si passa alla grafica leggera (~38 fps). */
const SLOW_MS = 26;
/** Fotogrammi di una finestra e quante finestre: su un telefono lento 90 fotogrammi sono sei secondi a scatti, quindi si decide prima. */
const [FINESTRA, QUANTE] = TELEFONO ? [30, 12] : [90, 4];

/**
 * Applica la preferenza salvata e, se è "auto", misura i fotogrammi per alcuni
 * secondi a pagina visibile: se la mediana di una finestra di fotogrammi è
 * lenta, attiva la grafica leggera.
 */
export function initFx() {
  const pref = readFxPref();
  set({ lite: pref === 'lite', auto: false });
  if (pref !== 'auto' || typeof requestAnimationFrame !== 'function') return;
  let samples: number[] = [];
  let last = 0;
  let windows = 0;
  const loop = (t: number) => {
    if (sospesa || document.visibilityState !== 'visible') {
      last = 0;
      requestAnimationFrame(loop);
      return;
    }
    if (last) samples.push(t - last);
    last = t;
    if (samples.length >= FINESTRA) {
      samples.sort((a, b) => a - b);
      if (samples[FINESTRA / 2] > SLOW_MS && readFxPref() === 'auto') {
        set({ lite: true, auto: true });
        return;
      }
      samples = [];
      if (++windows >= QUANTE) return;
    }
    requestAnimationFrame(loop);
  };
  // Il primo secondo è occupato dall'avvio e dalle animazioni d'entrata: non fa testo.
  setTimeout(() => requestAnimationFrame(loop), 1200);
}
