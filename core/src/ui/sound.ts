import { useSyncExternalStore } from 'react';
import { carica } from './audio/file';
import { INDICE } from './audio/indice';
import { note, type Come, type Cue } from './suoni';

// Quando suonano i suoni dell'interfaccia (quali: suoni.ts). Si spengono con l'interruttore e la scelta resta su
// questo PC. Nella finestra di Polaris partono da subito (gui_windows.go); un browser li lascia partire solo dopo il primo
// clic o tasto premuto nella pagina: prima di allora restano muti, senza recuperi in ritardo.

/** Volume generale, anche della musica dell'apertura. Quanto è forte un suono rispetto agli altri è già nei file. */
export const VOLUME = 0.7;

// ---- Stato: acceso o spento, ricordato su questo PC

const KEY = 'polaris.sound';
const listeners = new Set<() => void>();

// localStorage è diviso per porta, e se quella della finestra è occupata Polaris ne prende un'altra; i cookie invece valgono
// per tutto 127.0.0.1. Senza, chi ha spento i suoni quella volta sentirebbe di nuovo la musica dell'apertura.
function readPref(): boolean {
  try {
    const c = globalThis.document?.cookie.split('; ').find((x) => x.startsWith(`${KEY}=`));
    return (c ? c.slice(KEY.length + 1) : globalThis.localStorage?.getItem(KEY)) !== 'off';
  } catch {
    return true;
  }
}

let enabled = readPref();

export function soundOn(): boolean {
  return enabled;
}

export function setSound(on: boolean): void {
  enabled = on;
  try {
    globalThis.localStorage?.setItem(KEY, on ? 'on' : 'off');
    if (globalThis.document) document.cookie = `${KEY}=${on ? 'on' : 'off'}; path=/; max-age=34560000; SameSite=Strict`;
  } catch {
    // Senza memoria del browser la scelta vale fino alla chiusura.
  }
  listeners.forEach((l) => l());
  // Conferma udibile appena acceso, dopo lo sblocco e l'arrivo dei suoni.
  if (on) void unlockAudio().then(() => arrivo).then(() => play('tap'));
}

/** Avvisa quando i suoni si accendono o si spengono; ridà la funzione per smettere. */
export function ascoltaSuoni(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Stato dei suoni per i componenti, con la funzione per cambiarlo. */
export function useSound(): [boolean, (on: boolean) => void] {
  return [useSyncExternalStore(ascoltaSuoni, soundOn, soundOn), setSound];
}

// ---- Riproduzione

type AudioCtor = new () => AudioContext;

let ctx: AudioContext | null = null;
/** I suoni registrati; finché non sono arrivati si resta muti. */
let pezzi: AudioBuffer | null = null;
let arrivo: Promise<void> | undefined;
let uscita: GainNode | null = null;
const last: Record<string, number> = {};

/** Il contesto audio, uno per tutta la pagina: lo usa anche la musica dell'apertura. */
export function audio(): AudioContext | null {
  if (ctx) return ctx;
  const g = globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    arrivo = carica(ctx, 'suoni').then((b) => void (pezzi = b), (e) => console.error(e));
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Va chiamata dentro un clic o un tasto: il browser consente l'audio da lì in poi. */
export function unlockAudio(): Promise<void> {
  const c = audio();
  if (!c || c.state !== 'suspended') return Promise.resolve();
  return c.resume().catch(() => undefined);
}

/**
 * Suona un segnale, se i suoni sono accesi e il browser li consente. Lo stesso segnale ripetuto entro 120 ms suona una volta
 * sola (per esempio due messaggi che arrivano insieme); le quattro stelle sono quattro segnali diversi.
 */
export function play(cue: Cue, come: Come = {}): void {
  if (!enabled) return;
  const c = audio();
  // Ancora sospeso (nessun clic finora): il suono si salta, così non si accumulano suoni che partirebbero tutti insieme.
  if (c?.state !== 'running' || !pezzi) return;
  const chiave = cue + (come.i ?? ''), now = c.currentTime;
  if (now - (last[chiave] ?? -1) < 0.12) return;
  last[chiave] = now;
  try {
    if (!uscita) {
      uscita = c.createGain();
      uscita.gain.value = VOLUME;
      uscita.connect(c.destination);
    }
    for (const { pezzo, v = 1, passo = 1 } of note(cue, come)) {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = pezzi;
      s.playbackRate.value = passo;
      g.gain.value = v;
      s.connect(g).connect(uscita);
      s.start(0, ...INDICE[pezzo]);
    }
  } catch (e) {
    pezzi = null; // un difetto dell'audio non deve fermare l'app: da qui in poi resta muta
    console.error(e);
  }
}

/** Sblocca l'audio al primo gesto nella pagina (pulsanti, tasti, tocchi). */
export function installAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  if (enabled) audio(); // i suoni si scaricano subito: il primo clic deve già suonare
  const on = () => {
    if (enabled) void unlockAudio();
  };
  const opts = { capture: true, passive: true } as const;
  window.addEventListener('pointerdown', on, opts);
  window.addEventListener('keydown', on, opts);
  return () => {
    window.removeEventListener('pointerdown', on, opts);
    window.removeEventListener('keydown', on, opts);
  };
}
