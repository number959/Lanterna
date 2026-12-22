import type { CSSProperties } from 'react';
import { QUATTRO } from './cielo/segno';

/** Caricamento: una luce che percorre la stella, con il centro che pulsa. */
export function Caricamento({ size = 18, label }: { size?: number; label?: string }) {
  return (
    <span className="caricamento" role={label ? 'status' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round">
        <path className="traccia" d={QUATTRO} />
        <path className="luce" d={QUATTRO} pathLength={100} />
        <circle cx="12" cy="12" r="2.4" />
      </svg>
    </span>
  );
}

/** Segnaposto con un riflesso che scorre, mentre i dati arrivano. */
export function Skeleton({ w = '100%', h = 12, r = 0, style }: { w?: number | string; h?: number; r?: number; style?: CSSProperties }) {
  return <span className="skeleton" style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden="true" />;
}
