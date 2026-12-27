import type { ReactNode } from 'react';
import { cartaTelefono, type ParteTelefono } from '../engine/telefono';
import { bello } from './cielo/stelle';
import { dilloAlTelefono, TELEFONO, type Ponte } from './telefono';
import type { ViewProps } from './views';

// La pagina «Telefono»: per ogni stella quello che Android ha detto, che cosa non dice, e la pagina delle impostazioni dove si va a mettere le mani.

const FOGLIO: Record<ParteTelefono, { nota: string; tasti: [quale: Parameters<Ponte['impostazioni']>[0], testo: string][] }> = {
  spazio: { nota: 'Android non dice a Polaris quanto occupa ogni app: lo mostra la sua pagina dello spazio.', tasti: [['spazio', 'Vedi che cosa occupa spazio']] },
  batteria: {
    nota: 'Android non dice alle app quanto è consumata la batteria. Un’idea la dà la carica piena stimata: confrontala con i mAh scritti nella scheda tecnica del telefono. Più è bassa, più la batteria è consumata.',
    tasti: [['batteria', 'Vedi che cosa consuma la batteria']],
  },
  prestazioni: { nota: 'Sono i valori del momento dell’analisi. Se il telefono è lento quando scotta, rifai l’analisi in quel momento: qui si vede se Android lo sta frenando.', tasti: [['batteria', 'Apri batteria e risparmio energetico']] },
  sistema: { nota: 'Le correzioni di sicurezza arrivano dal produttore: se la data è vecchia e non c’è un aggiornamento, può aver smesso di seguire questo modello.', tasti: [['sistema', 'Apri le informazioni sul telefono'], ['sicurezza', 'Apri la sicurezza']] },
};

export const schedaTelefono = (parte: ParteTelefono) =>
  function SchedaTelefono({ scan }: ViewProps): ReactNode {
    const { nota, tasti } = FOGLIO[parte];
    return (
      <section className="card">
        <dl className="kv">
          {cartaTelefono(scan)[parte].map(([k, v]) => (
            <div key={k} style={{ display: 'contents' }}>
              <dt>{k}</dt>
              <dd>{bello(v)}</dd>
            </div>
          ))}
        </dl>
        <p className="muted">{nota}</p>
        {TELEFONO && (
          <div className="chip-actions">
            {tasti.map(([quale, testo]) => (
              <button key={quale} type="button" className="btn small" onClick={() => dilloAlTelefono((p) => p.impostazioni(quale))}>
                {testo}
              </button>
            ))}
          </div>
        )}
      </section>
    );
  };
