import { ArrowLeftRight, Info, OctagonX, ShieldCheck, ShieldPlus } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';
import { HexLoader } from '../anim';
import { riavviaAmministratore } from '../api';
import { readError } from '../errors';
import { Modale } from '../modale';
import { rise } from '../motion';
import { Section } from '../views';
import { useIstantaneaTrasferimento, useTrasferimento } from './stato';
import type { Trasferimento } from './stato';
import './trasferimento.css';

/** Pagina «Trasferimento dati»: la copia dal PC vecchio. */
export function TrasferimentoView({ agente }: { agente: boolean }) {
  return <PaginaTrasferimento t={useTrasferimento(agente)} agente={agente} />;
}

export function PaginaTrasferimento({ t, agente }: { t: Trasferimento; agente: boolean }) {
  const { info, errore } = useIstantaneaTrasferimento(t);
  return (
    <>
      <m.section variants={rise} className="card trasf-testa">
        <span className="infra-mark" aria-hidden>
          <ArrowLeftRight size={26} />
        </span>
        <div className="trasf-titolo">
          <h2>Trasferimento dati</h2>
          {info && (
            <p className="muted">
              Questo PC: <b>{info.pc}</b>
            </p>
          )}
        </div>
        {info?.amministratore ? (
          <p className="trasf-ammin">
            <ShieldCheck size={16} aria-hidden /> Polaris è aperto come amministratore
          </p>
        ) : (
          info?.riavvio && <Riavvia agente={agente} />
        )}
      </m.section>
      {errore && (
        <p className="notice alert" role="alert">
          <OctagonX size={18} aria-hidden />
          <span>{errore}</span>
        </p>
      )}
      {!agente && (
        <p className="notice">
          <Info size={18} aria-hidden />
          <span>
            Questi sono <b>dati dimostrativi</b>: per copiare davvero apri <span className="mono">Polaris.exe</span> sul PC vecchio.
          </span>
        </p>
      )}
      {info ? (
        <Section title="Copia dal PC vecchio">
          <p className="muted">Il disco del PC viene solo letto: Polaris non modifica e non cancella nulla sul computer.</p>
        </Section>
      ) : (
        !errore && (
          <p className="muted trasf-attesa">
            <HexLoader size={18} /> Leggo le cartelle del PC…
          </p>
        )
      )}
    </>
  );
}

function Riavvia({ agente }: { agente: boolean }) {
  const [stato, setStato] = useState<'fermo' | 'chiede' | 'riapre'>('fermo');
  const [errore, setErrore] = useState('');
  const chiudi = () => setErrore('');
  const riavvia = async () => {
    setStato('chiede');
    try {
      await riavviaAmministratore();
      setStato('riapre');
    } catch (e) {
      setStato('fermo');
      setErrore(readError(e));
    }
  };
  return (
    <>
      <button className="btn" onClick={riavvia} disabled={!agente || stato !== 'fermo'} title="Serve per copiare le cartelle degli altri utenti e i file protetti">
        {stato === 'fermo' ? <ShieldPlus size={16} aria-hidden /> : <HexLoader size={16} />} Riavvia come amministratore
      </button>
      {stato === 'riapre' && (
        <Modale titolo="Riapro Polaris come amministratore…" onChiudi={() => {}} clicFuori={false}>
          <p>Questa finestra si chiude da sola: ne sta arrivando una nuova.</p>
        </Modale>
      )}
      {errore && (
        <Modale titolo="Non è stato possibile" icona={<OctagonX size={20} aria-hidden />} onChiudi={chiudi}>
          <p>{errore}</p>
          <div className="speed-dialog-actions">
            <button className="btn primary" onClick={chiudi}>
              Chiudi
            </button>
          </div>
        </Modale>
      )}
    </>
  );
}
