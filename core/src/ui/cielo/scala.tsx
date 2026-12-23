import type { Tono } from './figure';
import { QUATTRO } from './segno';
import { gradino, type Scala } from './stelle';

const scrivi = (q: number) => String(Math.round(q)).replace('-', '−');
/** Quanto occupa una scritta, in parti su cento della scala più stretta, 270 pixel. */
const larga = (t: string) => (t.length * 7.6 + 10) / 2.7;

/**
 * Dove sta un valore tra i gradini del motore: i numeri sono i limiti, le parole dicono com'è quel tratto.
 * `scia`: i secondi prima, dal più recente; salgono sbiadendo. `tono`: il giudizio, se pesa anche altro.
 */
export function ScalaVista({ s, v, tono, scia }: { s: Scala; v: number; tono?: Tono; scia?: readonly (number | undefined)[] }) {
  const X = (q: number) => 100 * Math.min(1, Math.max(0, (q - s.da) / (s.a - s.da)));
  const qui = gradino(s, v), tratti = s.g.map(([q, parola, tono], i) => {
    const prima = i ? X(s.g[i - 1][0]) : X(s.su ? s.a : s.da), fine = X(q);
    return { da: Math.min(prima, fine), a: Math.max(prima, fine), parola, tono, suo: s.g[i] === qui };
  });
  const limiti = s.g.map(([q]) => q).filter((q) => q > s.da && q < s.a).reduce<number[]>((r, q) => (r.some((p) => Math.abs(X(p) - X(q)) < 9) ? r : [...r, q]), []);
  // Le parole che non ci stanno si saltano; quella del valore c'è sempre.
  const parole: { x: number; t: string; tono: Tono; suo: boolean }[] = [];
  for (const t of [...tratti].sort((a, b) => Number(b.suo) - Number(a.suo))) {
    const l = larga(t.parola), x = Math.min(100 - l / 2, Math.max(l / 2, (t.da + t.a) / 2));
    if (t.suo || (t.a - t.da > l * 0.8 && !parole.some((p) => Math.abs(p.x - x) < (larga(p.t) + l) / 2))) parole.push({ x, t: t.parola, tono: t.tono, suo: t.suo });
  }
  const detto = s.g.map(([q, parola], i) => (Number.isFinite(q) ? `${parola} ${s.su ? 'da' : 'fino a'} ${scrivi(q)}` : `${parola} ${s.su ? 'sotto' : 'oltre'} ${scrivi(s.g[i - 1]?.[0] ?? q)}`)).join(', ');
  const visti = (scia ?? []).filter((x): x is number => x !== undefined);
  return (
    <div className={scia ? 'scala viva' : 'scala'} role="img" aria-label={`${qui[1]}: ${scrivi(v)} ${s.unita}.${visti.length ? ` Negli ultimi ${scia!.length} secondi da ${scrivi(Math.min(...visti))} a ${scrivi(Math.max(...visti))}.` : ''} Gradini: ${detto}.`}>
      {scia && (
        <svg className="scia">
          {scia.map((x, i) => x !== undefined && <circle key={i} data-tono={gradino(s, x)[2]} cx={`${X(x)}%`} cy={40 - i} r="1.4" opacity={0.8 * (1 - i / 40)} />)}
        </svg>
      )}
      <div className="binario">
        {tratti.map((t) => (
          <i key={t.parola} data-tono={t.tono} style={{ left: `${t.da}%`, width: `${t.a - t.da}%` }} />
        ))}
      </div>
      <svg data-tono={tono ?? qui[2]} style={{ left: `${X(v)}%` }} viewBox="0 0 24 24">
        <path className="piena" d={QUATTRO} />
      </svg>
      {limiti.map((q) => (
        <span key={q} className="limite" style={{ left: `${X(q)}%` }}>
          {scrivi(q)}
        </span>
      ))}
      {parole.map((p) => (
        <span key={p.t} className={p.suo ? 'parola qui' : 'parola'} data-tono={p.suo ? tono ?? p.tono : undefined} style={{ left: `${p.x}%` }}>
          {p.t}
        </span>
      ))}
    </div>
  );
}
