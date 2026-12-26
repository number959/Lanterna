import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Scan } from '../engine';

/**
 * Larghezza reale in pixel di un contenitore: i grafici SVG la usano come
 * viewBox, così un'unità SVG = un pixel e testi e linee non vengono
 * stirati o rimpiccioliti a seconda della finestra.
 */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(Math.floor(el.getBoundingClientRect().width));
    const ro = new ResizeObserver((entries) => {
      const nw = Math.floor(entries[0].contentRect.width);
      setW((old) => (old === nw ? old : nw));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Numero che "sale" fino al valore finale (rispetta riduci-movimento). */
export function useCountUp(target: number, ms = 1200): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setV(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setV(Math.round(target * e));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/**
 * Di quale rete è un salvataggio: il MAC del router, perché 192.168.1.1 è il gateway di moltissime reti diverse. Il telefono il MAC non lo
 * legge: c'è il nome del Wi-Fi. Senza nemmeno quello ogni analisi vale per sé, se no le risposte di un cliente passerebbero a quello dopo.
 */
export const reteDi = (s: Scan) => s.gateway?.mac || `${s.gateway?.ip || 'senza-gateway'}${s.agent.platform === 'android' ? ` ${s.wifi?.connected?.ssid || `senza-nome ${s.agent.startedAt}`}` : ''}`;

/**
 * Stato salvato in localStorage. Se la chiave cambia (un'altra rete, un'altra
 * demo) il valore viene riletto per la nuova chiave.
 */
export function useLocalState<T>(key: string, initial: T): [T, (v: T) => void] {
  const read = (k: string): T => {
    try {
      const raw = localStorage.getItem(k), v = raw ? (JSON.parse(raw) as T | null) : null;
      // Un valore rovinato non deve fermare l'app a ogni avvio: vale quello di partenza.
      return v === null || Array.isArray(v) !== Array.isArray(initial) ? initial : v;
    } catch {
      return initial;
    }
  };
  const [state, setState] = useState<{ key: string; v: T }>(() => ({ key, v: read(key) }));
  let v = state.v;
  if (state.key !== key) {
    // Aggiornamento durante il render, ammesso da React per lo stato derivato.
    v = read(key);
    setState({ key, v });
  }
  // La stessa voce può stare in due posti della pagina, per esempio i passi di un'azione dentro la stella e nel piano.
  useEffect(() => {
    const senti = (e: Event) => {
      const q = (e as CustomEvent<{ key: string; v: T }>).detail;
      if (q.key === key) setState(q);
    };
    window.addEventListener('polaris:voce', senti);
    return () => window.removeEventListener('polaris:voce', senti);
  }, [key]);
  const set = useCallback(
    (nv: T) => {
      window.dispatchEvent(new CustomEvent('polaris:voce', { detail: { key, v: nv } }));
      try {
        localStorage.setItem(key, JSON.stringify(nv));
      } catch {
        /* archiviazione non disponibile: lo stato resta in memoria */
      }
    },
    [key],
  );
  return [v, set];
}
