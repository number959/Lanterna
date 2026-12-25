import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ping } from './api';
import { play } from './sound';
import { TELEFONO, tieniAcceso } from './telefono';

// Sessione del monitor: una misura al secondo verso router, operatore, DNS e un sito. Vive
// nell'App, non nella pagina, così continua mentre si consultano le altre
// sezioni; tiene l'intera sessione (fino a 12 ore) per il riepilogo e il CSV.

/** Le quattro misure, dalla più vicina alla più lontana: router, operatore, DNS, sito. */
export const SERIE = ['gw', 'op', 'dns', 'inet'] as const;
export type Serie = (typeof SERIE)[number];
const BERSAGLI: Record<Serie, Parameters<typeof ping>[0]> = { gw: 'gateway', op: 'operatore', dns: 'nomi', inet: 'internet' };
/** Il sito si raggiunge passando da router e operatore: se lui risponde loro funzionano, anche quando ignorano le prove. */
export const PER_STRADA: readonly Serie[] = ['gw', 'op'];

/** t: istante della misura (ms dall'epoca). null = risposta persa; undefined = non si sa chi misurare. */
export type MonitorSample = { t: number } & Partial<Record<Serie, number | null>>;
export type Riepilogo = Record<Serie, ReturnType<typeof summarize>>;

export interface MonitorSession {
  /** true = misure reali dall'agente; false = valori simulati (demo). */
  live: boolean;
  running: boolean;
  startedAt?: number;
  samples: MonitorSample[];
  riepilogo: Riepilogo;
  /** Perché l'ultima misura non è partita: sul telefono succede senza Wi-Fi, o quando uscirebbe dai dati mobili. */
  perche: string;
  /** Cresce a ogni misura: serve ai grafici per animare lo scorrimento. */
  tick: number;
  start: () => void;
  pause: () => void;
  reset: () => void;
}

export const MAX_SAMPLES = 12 * 3600;

/** Senza l'agente i valori sono simulati, e la pagina lo dice: ogni tanto la linea si ingolfa, il router no. */
function simula(n: number): Omit<MonitorSample, 't'> {
  const onda = n % 60 > 48 ? 26 : 0, v = (base: number, largo: number) => Math.round((base + largo * Math.random()) * 10) / 10;
  return { gw: v(2.4, 1.2), op: v(13 + onda, 3), dns: v(20 + onda, 4), inet: Math.random() < 0.004 ? null : v(27 + onda, 5) };
}

/** Un battito al secondo anche con la finestra che non si vede: lì, dopo cinque minuti, i timer della pagina passano una volta al minuto. Quelli di un Worker no. */
function ogniSecondo(fai: () => void): () => void {
  try {
    const w = new Worker(new URL('./battito.ts', import.meta.url), { type: 'module' });
    w.onmessage = fai;
    return () => w.terminate();
  } catch {
    const id = setInterval(fai, 1000); // aperta come file, senza agente
    return () => clearInterval(id);
  }
}

export function useMonitor(live: boolean): MonitorSession {
  const [running, setRunning] = useState(false);
  const [startedAt, setStartedAt] = useState<number>();
  const [samples, setSamples] = useState<MonitorSample[]>([]);
  const [tick, setTick] = useState(0);
  const [perche, setPerche] = useState('');
  const n = useRef(0);
  // Misure perse di fila per serie: all'inizio di un'interruzione suona un
  // richiamo, al ritorno della connessione un segnale di via libera.
  const miss = useRef({ gw: 0, op: 0, dns: 0, inet: 0 });

  useEffect(() => {
    if (!running) return;
    let alive = true;
    // Sul telefono si misura a schermo acceso: con Polaris nascosto Android ferma la rete, e sembrerebbe un'interruzione.
    const lascia = tieniAcceso();
    const ferma = ogniSecondo(async () => {
      if (TELEFONO && document.hidden) return;
      n.current++;
      const t = Date.now();
      // Se è l'agente a non rispondere non si è misurato niente: non è una risposta persa.
      let no = '';
      const v: Omit<MonitorSample, 't'> = live ? Object.fromEntries(await Promise.all(SERIE.map(async (k) => [k, await ping(BERSAGLI[k]).catch((e: Error) => void (no = e.message))]))) : simula(n.current);
      if (!alive) return;
      setPerche(TELEFONO ? no : '');
      let down = false;
      let back = false;
      for (const k of SERIE) {
        if (v[k] === undefined) continue;
        if (v[k] === null && !(typeof v.inet === 'number' && PER_STRADA.indexOf(k) >= 0)) {
          if (++miss.current[k] === OUTAGE_MIN) down = true;
        } else {
          if (miss.current[k] >= OUTAGE_MIN) back = true;
          miss.current[k] = 0;
        }
      }
      if (down) play('alert');
      else if (back) play('success');
      setSamples((xs) => {
        const next = xs.length >= MAX_SAMPLES ? xs.slice(xs.length - MAX_SAMPLES + 1) : xs.slice();
        next.push({ t, ...v });
        return next;
      });
      setTick((k) => k + 1);
    });
    return () => {
      alive = false;
      lascia();
      ferma();
    };
  }, [running, live]);

  const start = useCallback(() => {
    miss.current = { gw: 0, op: 0, dns: 0, inet: 0 };
    setStartedAt((s) => s ?? Date.now());
    setRunning(true);
  }, []);
  const pause = useCallback(() => setRunning(false), []);
  const reset = useCallback(() => {
    setSamples([]);
    setTick(0);
    setStartedAt((s) => (s === undefined ? s : Date.now()));
  }, []);

  const riepilogo = useMemo(() => riepiloga(samples), [samples]);
  return { live, running, startedAt, samples, riepilogo, perche: running ? perche : '', tick, start, pause, reset };
}

// ---- Riepilogo della sessione

export interface MonitorEvent {
  series: Serie;
  kind: 'outage' | 'peak';
  start: number;
  end: number;
  /** Per i picchi: valore massimo in ms. */
  max?: number;
}

export interface SeriesSummary {
  count: number;
  lost: number;
  lostPct: number;
  /** Come va di solito: la mediana, e di quanto se ne scosta (lo scarto mediano, riportato alla deviazione standard). */
  median?: number;
  vario?: number;
  avg?: number;
  p95?: number;
  max?: number;
  maxAt?: number;
  outages: number;
  outageSec: number;
}

/** Interruzione = almeno tre misure perse di fila; le perdite isolate contano solo nella percentuale. */
const OUTAGE_MIN = 3;

export function percentile(sorted: ArrayLike<number>, p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

export function summarize(all: MonitorSample[], key: Serie): { stats: SeriesSummary; events: MonitorEvent[] } {
  const samples = all.filter((s) => s[key] !== undefined);
  const vals = samples.map((s) => s[key]);
  const ok = vals.filter((v): v is number => typeof v === 'number');
  const sorted = Float64Array.from(ok).sort();
  const median = sorted.length ? percentile(sorted, 50) : 0;
  // Picco: ben oltre il valore tipico della sessione (2,5 volte la mediana e almeno 30 ms in più).
  const threshold = Math.max(median * 2.5, median + 30);
  const events: MonitorEvent[] = [];
  let maxV: number | undefined;
  let maxAt: number | undefined;
  let lostRun = 0;
  let peak: MonitorEvent | null = null;
  let outageSec = 0;
  let outages = 0;
  const closeLost = (endIdx: number) => {
    if (lostRun >= OUTAGE_MIN) {
      const start = samples[endIdx - lostRun].t;
      const end = samples[endIdx - 1].t;
      events.push({ series: key, kind: 'outage', start, end });
      outages++;
      outageSec += lostRun;
    }
    lostRun = 0;
  };
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const v = s[key] as number | null;
    if (v === null) {
      lostRun++;
      if (peak) {
        events.push(peak);
        peak = null;
      }
      continue;
    }
    closeLost(i);
    if (maxV === undefined || v > maxV) {
      maxV = v;
      maxAt = s.t;
    }
    if (sorted.length >= 10 && v > threshold) {
      if (peak) {
        peak.end = s.t;
        peak.max = Math.max(peak.max ?? 0, v);
      } else peak = { series: key, kind: 'peak', start: s.t, end: s.t, max: v };
    } else if (peak) {
      events.push(peak);
      peak = null;
    }
  }
  closeLost(samples.length);
  if (peak) events.push(peak);
  return {
    stats: {
      count: vals.length,
      lost: vals.length - ok.length,
      median: sorted.length ? median : undefined,
      vario: sorted.length ? 1.4826 * percentile(sorted.map((v) => Math.abs(v - median)).sort(), 50) : undefined,
      lostPct: vals.length ? (100 * (vals.length - ok.length)) / vals.length : 0,
      avg: ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : undefined,
      p95: sorted.length ? percentile(sorted, 95) : undefined,
      max: maxV,
      maxAt,
      outages,
      outageSec,
    },
    events,
  };
}

export const riepiloga = (samples: MonitorSample[]) => Object.fromEntries(SERIE.map((k) => [k, summarize(samples, k)])) as Riepilogo;

/** CSV per fogli di calcolo italiani: separatore ";" e virgola decimale, con BOM per Excel. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'number' ? String(v).replace('.', ',') : v;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

/** Data e ora di questo PC, per il CSV e per il nome del suo file. */
export function dataOra(t: number): string {
  const d = new Date(t), pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function monitorCsv(samples: MonitorSample[]): string {
  return toCsv([['ora', 'router_ms', 'operatore_ms', 'dns_ms', 'sito_ms'], ...samples.map((s) => [dataOra(s.t), ...SERIE.map((k) => (s[k] === null ? 'perso' : s[k]))])]);
}
