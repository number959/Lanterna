import { useEffect, useMemo, type KeyboardEvent, type PointerEvent } from 'react';
import { useWidth } from '../hooks';
import { colore } from './cielo';
import type { Tono } from './figure';
import { cl } from './lib';
import { QUATTRO } from './segno';
import { conta } from './stelle';

// La striscia del tempo: le quattro stelle, una per fila, dalla prima misura ad adesso. Trascinandola la pagina torna com'era.

/** Come stavano le quattro stelle in un momento. */
export interface Momento {
  quando: number;
  toni: readonly Tono[];
}

const PESO: Record<Tono, number> = { niente: 0, attesa: 0, ok: 1, attenzione: 2, problema: 3 };
/** Un puntino ogni quattro pixel; margine ai lati, perché le stelline stiano intere. */
const PASSO = 4, LATO = 7;
/** Due misure più lontane di così non sono di seguito: in mezzo Polaris non sa. */
const SEGUITO = 5000;

/** Quanto tempo fa, con le parole di tutti i giorni. */
export function fa(t: number, adesso: number): string {
  const s = Math.round((adesso - t) / 1000), giorni = Math.round((new Date(adesso).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  if (s < 1) return 'adesso';
  if (s < 60) return `${conta(s, 'secondo', 'secondi')} fa`;
  if (s < 3600) return `${conta(Math.floor(s / 60), 'minuto', 'minuti')} fa`;
  return !giorni ? `${conta(Math.floor(s / 3600), 'ora', 'ore')} fa` : giorni === 1 ? 'ieri' : `${giorni} giorni fa`;
}

/** Dove cade ogni momento in una striscia lunga `w`: in proporzione al tempo, ma mai uno sopra l'altro. */
export function posti(v: readonly Momento[], w: number, minimo = 10): number[] {
  const n = v.length - 1, da = v[0].quando, lungo = v[n].quando - da || 1, m = Math.min(minimo, w / n), x = v.map((p) => ((p.quando - da) / lungo) * w);
  for (let i = 1; i < n; i++) x[i] = Math.max(x[i], x[i - 1] + m);
  for (let i = n - 1; i > 0; i--) x[i] = Math.min(x[i], x[i + 1] - m);
  return x;
}
export const vicino = (xs: readonly number[], x: number) => xs.reduce((m, q, i) => (Math.abs(q - x) < Math.abs(xs[m] - x) ? i : m), 0);

/** Le quattro file di puntini, ognuno col giudizio peggiore del suo tratto; vuoto dove non c'è nessuna misura. */
export function puntini(v: readonly Momento[], xs: readonly number[], w: number): (Tono | undefined)[][] {
  const file = [0, 1, 2, 3].map(() => new Array<Tono | undefined>(Math.floor(w / PASSO) + 1).fill(undefined));
  v.forEach((p, j) => {
    const da = Math.round(xs[j] / PASSO), a = v[j + 1] && v[j + 1].quando - p.quando <= SEGUITO ? Math.max(da, Math.round(xs[j + 1] / PASSO) - 1) : da;
    p.toni.forEach((t, i) => {
      for (let k = da; k <= a; k++) if (k < file[i].length && !(PESO[file[i][k]!] >= PESO[t])) file[i][k] = t;
    });
  });
  return file;
}
/** Le analisi, e le misure tra una pausa e l'altra: stanno da sole, e si vedono come stelle. */
const sole = (v: readonly Momento[]) => v.map((p, j) => !(p.quando - v[j - 1]?.quando <= SEGUITO) && !(v[j + 1]?.quando - p.quando <= SEGUITO));

function dipingi(cv: HTMLCanvasElement, v: readonly Momento[], xs: readonly number[], w: number, qui: number, aperta: number) {
  const c = cv.getContext('2d')!, d = Math.min(2, devicePixelRatio || 1), h = cv.clientHeight, passo = (h - 8) / 4, stella = new Path2D(QUATTRO);
  cv.width = Math.round((w + 2 * LATO) * d);
  cv.height = Math.round(h * d);
  const luce = (x: number, i: number) => (x > qui ? 0.28 : 0.95) * (aperta < 0 || aperta === i ? 1 : 0.4);
  const cerchio = (x: number, y: number, r: number) => (c.beginPath(), c.arc(x, y, r, 0, 7), c.fill());
  c.scale(d, d);
  puntini(v, xs, w).forEach((fila, i) => {
    const y = 4 + passo * (i + 0.5);
    fila.forEach((t, k) => {
      const x = k * PASSO;
      c.fillStyle = t ? colore(t, luce(x, i)) : colore('niente', 0.32 * luce(x, i));
      cerchio(LATO + x, y, t === 'problema' ? 3 : t === 'attenzione' ? 2.1 : t ? 1.1 : 0.8);
    });
  });
  sole(v).forEach((si, j) => si && v[j].toni.forEach((t, i) => {
    const x = LATO + xs[j], y = 4 + passo * (i + 0.5);
    c.fillStyle = c.strokeStyle = colore(t, luce(xs[j], i));
    // Come i segni accanto alle parole: quattro punte se sta bene, tonda se no, vuota se non si sa.
    if (t === 'problema' || t === 'attenzione') return cerchio(x, y, t === 'problema' ? 4.2 : 2.8);
    c.save();
    c.translate(x - 5, y - 5);
    c.scale(10 / 24, 10 / 24);
    c.lineWidth = 2.4;
    if (t === 'ok') c.fill(stella);
    else c.stroke(stella);
    c.restore();
  }));
  // Il cursore è un filo di luce.
  const x = LATO + qui, s = c.createLinearGradient(0, 0, 0, h);
  for (const [k, a] of [[0, 0], [0.25, 1], [0.75, 1], [1, 0]]) s.addColorStop(k, `rgba(234,243,255,${a})`);
  c.fillStyle = s;
  c.shadowColor = '#5cc8ff';
  c.shadowBlur = 10 * d;
  c.fillRect(x - 1, 0, 2, h);
}

interface Props {
  /** Dal più vecchio; l'ultimo è adesso. */
  momenti: readonly Momento[];
  scelto: number;
  onScelto: (i: number) => void;
  /** La stella aperta: la sua fila resta accesa, le altre si abbassano. */
  aperta: number;
}
export const Tempo = (p: Props) => (p.momenti.length > 1 ? <Striscia {...p} /> : null);

function Striscia({ momenti, scelto, onScelto, aperta }: Props) {
  const [tela, larga] = useWidth<HTMLCanvasElement>(), w = Math.max(1, larga - 2 * LATO), n = momenti.length - 1;
  const xs = useMemo(() => posti(momenti, w), [momenti, w]), { quando } = momenti[scelto], detto = scelto === n ? 'adesso' : fa(quando, Date.now());
  // Un secondo appena passato si dice con la sua ora: «12 secondi fa» cambia di continuo, e chi ascolta lo risentirebbe ogni volta.
  const letto = scelto === n || Date.now() - quando >= 3600e3 ? detto : `alle ${new Date(quando).toLocaleTimeString('it-IT')}`;
  useEffect(() => {
    if (larga) dipingi(tela.current!, momenti, xs, w, xs[scelto], aperta);
  }, [tela, larga, momenti, xs, w, scelto, aperta]);
  const dito = (e: PointerEvent<HTMLCanvasElement>) => onScelto(vicino(xs, e.clientX - e.currentTarget.getBoundingClientRect().left - LATO));
  const tasto = (e: KeyboardEvent) => {
    const pagina = Math.max(1, Math.round(n / 10)), passo = ({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -pagina, PageUp: pagina, Home: -n, End: n } as Record<string, number>)[e.key];
    if (!passo) return;
    e.preventDefault();
    onScelto(cl(scelto + passo, 0, n));
  };
  return (
    <div className="tempo">
      <button type="button" className="tasto" disabled={scelto === n} aria-label={scelto === n ? undefined : `${detto}, torna ad adesso`} onClick={() => onScelto(n)}>
        {detto}
      </button>
      <canvas
        ref={tela}
        role="slider"
        tabIndex={0}
        aria-label="Il tempo: trascina per tornare indietro"
        aria-valuemin={0}
        aria-valuemax={n}
        aria-valuenow={scelto}
        aria-valuetext={letto}
        onKeyDown={tasto}
        onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), dito(e))}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && dito(e)}
      />
    </div>
  );
}
