import { SCALE, type MomentoVivo } from '../../engine/diretta';
import { ScalaVista } from './scala';
import { Segno } from './segno';
import type { Scala } from './stelle';
import { TONO } from './stelle-vive';

const VISTE: Record<string, Scala> = Object.fromEntries(Object.entries(SCALE).map(([id, s]) => [id, { ...s, g: s.g.map(([q, parola, t]) => [q, parola, TONO[t]]) }]));
/** Quanti secondi si vedono sopra la scala. */
const SCIA = 40;

/** Dentro la stella `i`: ogni valore col suo numero, la parola, dove sta e dov'era, che cos'è. L'ultimo momento è quello che si guarda. */
export function ValoriVivi({ i, momenti, tecnico }: { i: number; momenti: readonly MomentoVivo[]; tecnico: boolean }) {
  const prima = momenti.slice(-SCIA - 1, -1).reverse();
  return (
    <>
      {momenti[momenti.length - 1].risposte[i].valori.map((v, j) => (
        <div key={v.id} className="valore">
          <h3>{v.nome}</h3>
          {v.numero ? (
            <p className="numero">
              <b className={v.v === undefined ? 'scritto' : undefined}>{v.numero}</b> <span>{v.unita}</span>
              {v.parola && (
                <em>
                  {v.tono !== 'niente' && <Segno tono={TONO[v.tono]} info={v.tono === 'info'} />}
                  {v.parola}
                </em>
              )}
            </p>
          ) : (
            <p>Non misurato: {v.perche}.</p>
          )}
          {v.v !== undefined && VISTE[v.id] && <ScalaVista s={VISTE[v.id]} v={v.v} tono={TONO[v.tono]} scia={prima.map((m) => m.risposte[i].valori[j].v)} />}
          <p className="che">{v.che}</p>
          {v.fare && <p className="fare">{v.fare}</p>}
          {tecnico && v.numero && <p className="misura">Da dove viene: {v.da}.</p>}
        </div>
      ))}
    </>
  );
}
