import { useEffect, useRef, useState } from 'react';
import { qui } from '../engine/dispositivo';
import type { Scan } from '../engine/types';
import { NOMI, type PaginaId } from './cielo/figure';

// L'app Android mostra questa stessa pagina: quello che sa solo Android arriva dal guscio
// (docs/superpowers/specs/2026-12-25-app-android-design.md, §5).

export type ReteTelefono = 'wifi' | 'cavo' | 'mobile' | 'nessuna';

/** Quello che dà Ponte.stato(), in JSON. */
export interface StatoTelefono {
  modello: string;
  android: string;
  api: number;
  versione: string;
  posizione: 'precisa' | 'approssimativa' | 'no';
  /** false: Android non mostra più la richiesta, si passa dalle impostazioni dell'app. */
  chiedibile: boolean;
  posizioneAccesa: boolean;
  /** La rete che si misura e quella da cui il telefono esce su Internet. */
  rete: ReteTelefono;
  predefinita: ReteTelefono;
  /** La rete predefinita si paga a consumo. */
  misurata: boolean;
}

export interface Ponte {
  stato(): string;
  chiediPosizione(): void;
  impostazioni(quale: 'posizione' | 'app' | 'wifi' | 'spazio' | 'batteria' | 'sicurezza' | 'sistema'): void;
  /** Il contenuto in base64; l'esito arriva con l'evento «polaris-salvato». */
  salva(nome: string, tipo: string, base64: string): boolean;
  schermoAcceso(si: boolean): void;
  tema(scuro: boolean): void;
}

declare global {
  interface Window {
    PolarisTelefono?: Ponte;
    /** Il tasto indietro: true se la pagina ha chiuso qualcosa. */
    polarisIndietro?: () => boolean;
  }
}

export const ponte = typeof window === 'undefined' ? undefined : window.PolarisTelefono;
export const TELEFONO = !!ponte;
/** Chi misura, nelle frasi: «PC» e «telefono» vogliono gli stessi articoli. */
export const QUI = TELEFONO ? 'telefono' : 'PC';
/** Le pagine per il rapporto aperto: se l'ha fatto un telefono, al posto di «Computer» c'è «Telefono». L'app di Android non apre quelle che leggono Windows. */
export function pagineDi(s?: Pick<Scan, 'agent'> | null): PaginaId[] {
  const no: PaginaId[] = TELEFONO ? ['pc', 'inventario', 'trasferimento'] : [s && qui(s) === 'telefono' ? 'pc' : 'telefono'];
  return (Object.keys(NOMI) as PaginaId[]).filter((p) => no.indexOf(p) < 0);
}

// ---- Le chiamate al guscio: se una non riesce la pagina va avanti, e l'ultimo guasto si legge in «Altro».

let ultimoGuasto = '';
export const guasto = () => ultimoGuasto;

function prova<T>(nome: string, f: (p: Ponte) => T): T | undefined {
  try {
    return f(ponte!);
  } catch (e) {
    ultimoGuasto = `${nome}: ${e instanceof Error ? e.message : e}`;
    return undefined;
  }
}
/** Un ordine al guscio; sul PC non fa niente. */
export const dilloAlTelefono = (f: (p: Ponte) => void) => void (ponte && prova('ordine al telefono', f));

// ---- Lo stato

const RETI: ReteTelefono[] = ['wifi', 'cavo', 'mobile', 'nessuna'];

/** Lo stato di adesso, controllato campo per campo. null: non si legge; undefined: non siamo nell'app. */
export function leggiStato(): StatoTelefono | null | undefined {
  if (!ponte) return undefined;
  const v = prova('stato', (p) => JSON.parse(p.stato()) as Record<string, unknown> | null);
  if (!v || typeof v !== 'object') return null;
  const testo = (x: unknown) => (typeof x === 'string' ? x : ''), rete = (x: unknown) => RETI.find((r) => r === x) ?? 'nessuna';
  return {
    modello: testo(v.modello),
    android: testo(v.android),
    api: typeof v.api === 'number' ? v.api : 0,
    versione: testo(v.versione),
    posizione: v.posizione === 'precisa' || v.posizione === 'approssimativa' ? v.posizione : 'no',
    chiedibile: v.chiedibile === true,
    posizioneAccesa: v.posizioneAccesa === true,
    rete: rete(v.rete),
    predefinita: rete(v.predefinita),
    misurata: v.misurata !== false,
  };
}

/** Chiama `f` ogni volta che lo stato può essere cambiato: il guscio avvisa, o si torna dalle impostazioni. */
export function seguiTelefono(f: (s: StatoTelefono | null) => void): () => void {
  const rileggi = () => !document.hidden && f(leggiStato() ?? null);
  window.addEventListener('polaris-telefono', rileggi);
  document.addEventListener('visibilitychange', rileggi);
  return () => {
    window.removeEventListener('polaris-telefono', rileggi);
    document.removeEventListener('visibilitychange', rileggi);
  };
}

export function useTelefono(): StatoTelefono | null | undefined {
  const [stato, setStato] = useState(leggiStato);
  useEffect(() => (TELEFONO ? seguiTelefono(setStato) : undefined), []);
  return stato;
}

export interface Avviso {
  id: 'guscio' | 'rete' | 'dati' | 'permesso' | 'posizione';
  testo: string;
  /** Che cosa apre il pulsante: la richiesta di Android o una pagina delle impostazioni. */
  rimedio?: 'chiedi' | 'posizione' | 'app' | 'wifi';
}

const PERCHE = 'Android dà il nome della rete, l’access point e le reti vicine solo a chi può usare la posizione. Polaris non legge né salva la tua posizione.';

/** Che cosa manca al telefono per misurare. Prima la rete: senza il Wi-Fi la posizione non serve. */
export function avvisi(s: StatoTelefono | null | undefined): Avviso[] {
  if (s === undefined) return [];
  if (!s) return [{ id: 'guscio', testo: `Non riesco a leggere lo stato del telefono (${ultimoGuasto || 'risposta vuota'}). Chiudi e riapri Polaris.` }];
  if (s.rete === 'mobile' || s.rete === 'nessuna') return [{ id: 'rete', testo: 'Il telefono non è collegato al Wi-Fi: collegalo alla rete da controllare e rifai l’analisi.', rimedio: 'wifi' }];
  const v: Avviso[] = s.predefinita === 'mobile' ? [{ id: 'dati', testo: 'Il telefono sta usando i dati mobili: spegnili e ripeti l\'analisi. Il Wi-Fi è collegato, ma Android non lo usa per Internet.' }] : [];
  if (s.rete !== 'wifi') return v;
  if (s.posizione !== 'precisa')
    v.push({ id: 'permesso', testo: `${s.posizione === 'no' ? 'Manca il permesso di posizione.' : 'Il permesso di posizione è solo approssimativo: serve quello preciso.'} ${PERCHE}`, rimedio: s.chiedibile ? 'chiedi' : 'app' });
  else if (!s.posizioneAccesa) v.push({ id: 'posizione', testo: `La posizione del telefono è spenta. ${PERCHE}`, rimedio: 'posizione' });
  return v;
}

// ---- Lo schermo acceso durante le misure

let misure = 0;
/** Tiene acceso lo schermo finché serve a qualcuno; quello che restituisce lo lascia spegnere. */
export function tieniAcceso(): () => void {
  if (!ponte) return () => {};
  if (!misure++) prova('schermoAcceso', (p) => p.schermoAcceso(true));
  let mio = true;
  return () => {
    if (mio && !--misure) prova('schermoAcceso', (p) => p.schermoAcceso(false));
    mio = false;
  };
}
export async function aSchermoAcceso<T>(lavoro: () => Promise<T>): Promise<T> {
  const lascia = tieniAcceso();
  try {
    return await lavoro();
  } finally {
    lascia();
  }
}

/** Perché il test di velocità chiede una conferma in più, o niente se la rete non si paga a consumo. Nel dubbio la chiede. */
export const consumo = (s: StatoTelefono | null | undefined): string | undefined =>
  s === undefined ? undefined
  : s?.predefinita === 'mobile' ? 'Adesso il telefono esce su Internet con i dati mobili'
  : !s ? 'Polaris non sa se questa rete si paga a consumo'
  : s.misurata ? 'Per Android questa rete si paga a consumo' : undefined;

// ---- Il tasto indietro: quello che sta sopra la pagina si chiude per primo, a cominciare dall'ultimo aperto.

const strati: (() => void)[] = [];
export function sopra(chiudi: () => void): () => void {
  strati.push(chiudi);
  return () => void strati.splice(strati.indexOf(chiudi), 1);
}
export function chiudiSopra(): boolean {
  strati[strati.length - 1]?.();
  return strati.length > 0;
}
/** `quando`: se cambia, questo torna a essere l'ultimo aperto. */
export function useIndietro(chiudi: () => void, su = true, quando?: unknown) {
  const f = useRef(chiudi);
  f.current = chiudi;
  useEffect(() => (su ? sopra(() => f.current()) : undefined), [su, quando]);
}

// ---- I file: la finestra «Salva in…» è di Android

export interface Salvataggio {
  esito: 'salvato' | 'annullato' | 'errore';
  motivo: string;
}
const SALVATO = 'polaris-salvato';

export function salvaSulTelefono(nome: string, tipo: string, contenuto: string) {
  const dati = new TextEncoder().encode(contenuto);
  let binario = '';
  // A pezzi: fromCharCode con un file intero supera il numero di argomenti ammesso.
  for (let i = 0; i < dati.length; i += 0x8000) binario += String.fromCharCode(...dati.subarray(i, i + 0x8000));
  let motivo = 'Android non ha aperto la finestra «Salva in…»';
  try {
    if (ponte!.salva(nome, tipo.split(';')[0], btoa(binario))) return;
  } catch (e) {
    motivo = e instanceof Error ? e.message : String(e);
  }
  window.dispatchEvent(new CustomEvent(SALVATO, { detail: { esito: 'errore', motivo } }));
}

/** Come sono andati i salvataggi: lo dice il guscio con un evento, anche minuti dopo. */
export function seguiSalvataggi(f: (s: Salvataggio) => void): () => void {
  const arriva = (e: Event) => {
    let d = (e as CustomEvent<unknown>).detail as Partial<Salvataggio> | null;
    try {
      if (typeof d === 'string') d = JSON.parse(d) as Partial<Salvataggio>;
    } catch {
      d = null;
    }
    const esito = d?.esito === 'salvato' || d?.esito === 'annullato' ? d.esito : 'errore';
    f({ esito, motivo: typeof d?.motivo === 'string' ? d.motivo : esito === 'errore' ? 'Android non ha detto come è andata' : '' });
  };
  window.addEventListener(SALVATO, arriva);
  return () => window.removeEventListener(SALVATO, arriva);
}
