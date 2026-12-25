import { SCALE, type MomentoVivo } from '../../engine/diretta';
import { useOpenGuide } from '../components';
import { TELEFONO } from '../telefono';
import { ScalaVista } from './scala';
import { Segno } from './segno';
import type { Scala } from './stelle';
import { scia, TONO } from './stelle-vive';

const VISTE: Record<string, Scala> = Object.fromEntries(Object.entries(SCALE).map(([id, s]) => [id, { ...s, g: s.g.map(([q, parola, t]) => [q, parola, TONO[t]]) }]));

export const GUIDA = 'wifi-in-diretta';

/** Dentro la stella `i`: ogni valore col suo numero, la parola, dove sta e dov'era, che cos'è. L'ultimo momento è quello che si guarda. */
export function ValoriVivi({ i, momenti, tecnico, agente }: { i: number; momenti: readonly MomentoVivo[]; tecnico: boolean; agente?: boolean }) {
  const ora = momenti[momenti.length - 1], prima = scia(momenti), apriGuida = useOpenGuide();
  return (
    <>
      {ora.risposte[i].valori.map((v, j) => (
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
      {i === 1 && ora.cercaNo && <p className="che">L’elenco delle reti è quello di prima: {ora.cercaNo}.</p>}
      {agente && TELEFONO && <p className="che">Android rilegge il segnale circa ogni 3 secondi, solo a schermo acceso: la linea va a gradini, ed è giusto così.</p>}
      {agente && !TELEFONO && <p className="che">Mentre legge, Windows può tenere accesa l’icona della posizione vicino all’orologio: la mostra a chi legge le reti Wi-Fi. Polaris la posizione non la usa.</p>}
      {apriGuida && (
        <button type="button" className="tasto" onClick={() => apriGuida(GUIDA)}>
          Come si leggono questi valori
        </button>
      )}
    </>
  );
}
