import { ArrowLeftRight, Info, OctagonX, ShieldCheck, ShieldPlus } from 'lucide-react';
import { m } from 'motion/react';
import { HexLoader } from '../anim';
import { riavviaAmministratore } from '../api';
import { Segmented } from '../components';
import { rise } from '../motion';
import { Section } from '../views';
import { Riapertura } from './comuni';
import { SchedaCopia } from './copia';
import { SchedaRitorno } from './ritorno';
import { useIstantaneaTrasferimento, useTrasferimento } from './stato';
import type { Scheda, Trasferimento } from './stato';
import './trasferimento.css';

const SCHEDE: Record<Scheda, { nome: string; dove: string; spiega: string; /** Quando è il lavoro in corso, nelle altre schede. */ inCorso: string }> = {
  copia: {
    nome: 'Copia dal PC vecchio',
    dove: 'per copiare davvero apri Polaris.exe sul PC vecchio',
    spiega: 'Il disco del PC viene solo letto: Polaris non modifica e non cancella nulla sul computer.',
    inCorso: 'C\'è una copia in corso',
  },
  ritorno: {
    nome: 'Ritorno sul PC nuovo',
    dove: 'per rimettere davvero i file apri Polaris.exe sul PC nuovo',
    spiega: 'Rimette i file di una copia nelle cartelle dell\'utente. Non sostituisce e non cancella mai un file che c\'è già.',
    inCorso: 'C\'è un ritorno in corso',
  },
};

/** Pagina «Trasferimento dati»: la copia dal PC vecchio e il ritorno sul PC nuovo. */
export function TrasferimentoView({ agente }: { agente: boolean }) {
  return <PaginaTrasferimento t={useTrasferimento(agente)} agente={agente} />;
}

export function PaginaTrasferimento({ t, agente }: { t: Trasferimento; agente: boolean }) {
  const { info, errore, scheda } = useIstantaneaTrasferimento(t);
  const lavoro = info?.lavoro;
  const aperta = scheda ?? lavoro?.tipo ?? 'copia';
  const { nome, dove, spiega } = SCHEDE[aperta];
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
          info?.riavvio && (
            <Riapertura agente={agente} chiedi={riavviaAmministratore} icona={<ShieldPlus size={16} aria-hidden />} title="Serve per copiare le cartelle degli altri utenti e i file protetti" titolo="Riapro Polaris come amministratore…">
              Riavvia come amministratore
            </Riapertura>
          )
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
            Questi sono <b>dati dimostrativi</b>: {dove}.
          </span>
        </p>
      )}
      {info ? (
        <>
          <div className="space-tabs trasf-schede">
            <Segmented value={aperta} onChange={t.mostra} label="Che cosa fare" options={(Object.keys(SCHEDE) as Scheda[]).map((id) => ({ id, label: SCHEDE[id].nome }))} />
          </div>
          <Section title={nome}>
            <p className="muted">{spiega}</p>
            {lavoro?.inCorso && lavoro.tipo !== aperta ? (
              <p className="notice" role="status">
                <Info size={18} aria-hidden />
                <span>{SCHEDE[lavoro.tipo].inCorso}: un altro lavoro si può avviare quando finisce.</span>
              </p>
            ) : aperta === 'copia' ? (
              <SchedaCopia t={t} agente={agente} />
            ) : (
              <SchedaRitorno t={t} agente={agente} />
            )}
          </Section>
        </>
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
