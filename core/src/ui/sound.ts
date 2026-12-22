import { useSyncExternalStore } from 'react';
import { sala, type Sala } from './strumenti';
import { SUONI, type Come, type Cue } from './suoni';

// Quando suonano i suoni dell'interfaccia (come sono fatti: suoni.ts). Si spengono con l'interruttore e la scelta resta su
// questo PC. Nella finestra di Polaris partono da subito (gui_windows.go); un browser li lascia partire solo dopo il primo
// clic o tasto premuto nella pagina: prima di allora restano muti, senza recuperi in ritardo.

/** Volume generale: basso, perché i suoni accompagnano e non devono disturbare. */
export const VOLUME = 0.4;

// ---- Stato: acceso o spento, ricordato su questo PC

const KEY = 'polaris.sound';
const listeners = new Set<() => void>();

// La finestra usa una porta diversa a ogni avvio e localStorage è diviso per porta; i cookie invece valgono per tutto
// 127.0.0.1. Senza, chi spegne i suoni sentirebbe di nuovo la musica dell'apertura la volta dopo.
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
  // Conferma udibile appena acceso (dopo lo sblocco, che è asincrono).
  if (on) void unlockAudio().then(() => play('tap'));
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
let stanza: Sala | null | undefined;
const last: Record<string, number> = {};

/** Il contesto audio, uno per tutta la pagina: lo usa anche la musica dell'apertura. */
export function audio(): AudioContext | null {
  if (ctx) return ctx;
  const g = globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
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
  if (c?.state !== 'running' || stanza === null) return;
  const chiave = cue + (come.i ?? ''), now = c.currentTime;
  if (now - (last[chiave] ?? -1) < 0.12) return;
  last[chiave] = now;
  try {
    if (!stanza) {
      const master = c.createGain();
      master.gain.value = VOLUME;
      master.connect(c.destination);
      stanza = sala(c, master);
    }
    SUONI[cue](stanza, come);
  } catch (e) {
    stanza = null; // un difetto dell'audio non deve fermare l'app: da qui in poi resta muta
    console.error(e);
  }
}

/** Sblocca l'audio al primo gesto nella pagina (pulsanti, tasti, tocchi). */
export function installAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => undefined;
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
