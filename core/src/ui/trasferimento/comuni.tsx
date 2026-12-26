import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { thousands } from '../../engine/fmt';
import { dateIt } from '../../engine/pc';
import { sizeText } from '../../engine/space';
import type { Severity } from '../../engine/types';
import { Caricamento } from '../anim';
import { apriInWindows } from '../api';
import { SevIcon, Stat } from '../components';
import { Progress } from '../discovery';
import { readError } from '../errors';
import { ora } from '../inventario-dialoghi';
import { Modale } from '../modale';
import { duration } from '../views';
import { useIstantaneaTrasferimento } from './stato';
import type { Trasferimento } from './stato';
import type { Avanzamento, Causa, Chiave, Copia, Gruppo, Unita } from './tipi';

// Pezzi usati da più schede del trasferimento.

/** Come dire lo stato di una copia, mai solo con il colore. */
export const STATI: Record<Chiave['stato'], [Severity, string]> = {
  ok: ['ok', 'completata'],
  note: ['info', 'completata con note'],
  avvisi: ['warn', 'con errori'],
  incompleta: ['crit', 'non terminata'],
  interrotta: ['crit', 'interrotta'],
  sconosciuto: ['unknown', 'esito non noto'],
};
const GRAVITA: Record<Causa['gravita'], Severity> = { errore: 'crit', avviso: 'warn', nota: 'info' };

export const quando = (iso: string) => `${dateIt(iso.slice(0, 10))} alle ${ora(iso)}`;
export const quantita = ({ file, byte }: { file: number; byte: number }) => `${thousands(file)} file, ${sizeText(byte)}`;

export const nomeUnita = ({ radice, etichetta, sistema }: Unita) => {
  const lettera = radice.replace(/\\$/, '');
  return sistema ? `Disco di Windows (${lettera})` : etichetta ? `${etichetta} (${lettera})` : `Unità ${lettera}`;
};

/** Finestra per un'azione non riuscita. */
export function Rifiuto({ titolo, testo, onChiudi }: { titolo: string; testo: string; onChiudi: () => void }) {
  return (
    <Modale titolo={titolo} onChiudi={onChiudi}>
      <p>{testo}</p>
      <div className="speed-dialog-actions">
        <button className="btn primary" onClick={onChiudi}>
          Chiudi
        </button>
      </div>
    </Modale>
  );
}

export function Allarme({ children }: { children: ReactNode }) {
  return (
    <p className="notice alert" role="alert">
      <span>{children}</span>
    </p>
  );
}

export function Attenzione({ children }: { children: ReactNode }) {
  return (
    <p className="notice warn" role="status">
      <span>{children}</span>
    </p>
  );
}

export function Nota({ children }: { children: ReactNode }) {
  return (
    <p className="notice" role="status">
      <span>{children}</span>
    </p>
  );
}

/** Apre in Windows una cartella o un rapporto; se non riesce, una finestra dice perché. */
export function useApri() {
  const [errore, setErrore] = useState('');
  return {
    apri: (...cosa: Parameters<typeof apriInWindows>) => void apriInWindows(...cosa).catch((e) => setErrore(readError(e))),
    finestra: errore && <Rifiuto titolo="Non riesco ad aprirlo" testo={errore} onChiudi={() => setErrore('')} />,
  };
}

/** Quando la schermata cambia da sola, il fuoco del pulsante sparito passa al titolo nuovo, o al primo campo. */
export function useTitolo<T extends HTMLElement = HTMLHeadingElement>(cambiata = true) {
  const titolo = useRef<T>(null);
  useEffect(() => {
    if (cambiata && document.activeElement === document.body) titolo.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return titolo;
}

export const Distintivo = ({ di: [sev, parola] }: { di: [Severity, string] }) => (
  <span className={`sev ${sev}`}>
    <SevIcon sev={sev} size={14} /> {parola}
  </span>
);

/** Di che PC è una copia, dove sta e di quando è. */
export const DatiCopia = ({ c }: { c: Copia }) => (
  <div>
    <b>{c.chiave.pc || c.nome}</b> <span className="mono faint">{c.percorso}</span>
    <small>
      {quando(c.data)}
      {c.chiave.totale && `, ${c.chiave.totale}`}
    </small>
  </div>
);

/** Nell'inventario ci sono nomi non salvati: riaprire Polaris li butterebbe. Lo dice App. */
export const NomiNonSalvati = createContext(false);

/** Pulsante che apre un altro Polaris e chiude questo. */
export function Riapertura({ agente, chiedi, title, titolo, children }: { agente: boolean; chiedi: () => Promise<unknown>; title?: string; /** Finestra d'attesa. */ titolo: string; children: ReactNode }) {
  const nomi = useContext(NomiNonSalvati);
  const [stato, setStato] = useState<'fermo' | 'chiede' | 'riapre'>('fermo');
  const [errore, setErrore] = useState('');
  const riapri = async () => {
    setStato('chiede');
    try {
      await chiedi();
      setStato('riapre');
    } catch (e) {
      setStato('fermo');
      setErrore(readError(e));
    }
  };
  return (
    <>
      <button className="btn" onClick={riapri} disabled={!agente || nomi || stato !== 'fermo'} title={title}>
        {stato !== 'fermo' && <Caricamento size={16} />} {children}
      </button>
      {nomi && <span className="muted">Prima salva o annulla i nomi cambiati nell'Inventario.</span>}
      {stato === 'riapre' && (
        <Modale titolo={titolo} onChiudi={() => {}} clicFuori={false}>
          <p>Questa finestra si chiude da sola: ne sta arrivando una nuova.</p>
        </Modale>
      )}
      {errore && <Rifiuto titolo="Non è stato possibile" testo={errore} onChiudi={() => setErrore('')} />}
    </>
  );
}

/** Quanti file piccoli insieme; children spiega la scelta automatica. */
export function Parallelo({ etichetta, valore, onScelta, children }: { etichetta: string; /** 0 = automatico. */ valore: number; onScelta: (n: number) => void; children: ReactNode }) {
  const id = useId();
  return (
    <details className="trasf-avanzate">
      <summary>Opzioni avanzate</summary>
      <label htmlFor={id}>{etichetta}</label>
      <select id={id} className="field" value={valore} onChange={(e) => onScelta(Number(e.target.value))}>
        <option value={0}>Automatico (consigliato)</option>
        {Array.from({ length: 16 }, (_, n) => (
          <option key={n} value={n + 1}>
            {n + 1}
          </option>
        ))}
      </select>
      <p className="faint">{children}</p>
    </details>
  );
}

/** I passi di un lavoro. ora è l'indice di quello attuale; gira se Polaris ci sta lavorando. */
export function Passi({ nomi, ora, etichetta, gira = true }: { nomi: string[]; ora: number; etichetta: string; gira?: boolean }) {
  return (
    <ol className="speed-steps" aria-label={etichetta}>
      {nomi.map((p, i) => {
        const come = i < ora ? 'done' : i === ora ? 'current' : 'todo';
        return (
          <li key={p} data-state={come} aria-current={come === 'current' ? 'step' : undefined}>
            {come === 'current' && gira ? <Caricamento size={15} /> : <span className={`tappa${come === 'todo' ? '' : ' accesa'}`} aria-hidden />}
            <span>{p}</span>
            <span className="sr-only">{come === 'done' ? ' (fatto)' : come === 'current' ? ' (in corso)' : ' (da fare)'}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Percentuale, velocità e tempo rimasto; prima di cominciare a contare i byte, una barra che non dice quanto manca. */
export function Barra({ a, etichetta, velocita = 'velocità' }: { a?: Avanzamento; etichetta: string; velocita?: string }) {
  if (!a)
    return (
      <div className="progress indeterminate" role="progressbar" aria-label={etichetta}>
        <i />
      </div>
    );
  const fatto = Math.floor((a.byteTotali ? a.byte / a.byteTotali : a.file / (a.fileTotali || 1)) * 100);
  return (
    <>
      <Progress label={etichetta} value={fatto} max={100} text={`${fatto} %`} />
      <div className="stats">
        <Stat k={velocita} v={a.velocita > 0 ? `${sizeText(a.velocita)}/s` : '—'} />
        <Stat k="tempo rimasto" v={a.velocita > 0 ? duration((a.byteTotali - a.byte) / a.velocita) : '—'} />
      </div>
    </>
  );
}

/** «Interrompi», con la domanda. */
export function Interrompi({ t, titolo, continua, children }: { t: Trasferimento; titolo: string; continua: string; children: ReactNode }) {
  const [chiede, setChiede] = useState(false);
  const { interrompe } = useIstantaneaTrasferimento(t);
  return (
    <>
      {/* aria-disabled, non disabled: il fuoco della tastiera resta sul pulsante. */}
      <button className="btn" onClick={() => !interrompe && setChiede(true)} aria-disabled={interrompe}>
        {interrompe && <Caricamento size={15} />} Interrompi
      </button>
      {chiede && !interrompe && (
        <Modale titolo={titolo} onChiudi={() => setChiede(false)}>
          <p>{children}</p>
          <div className="speed-dialog-actions">
            <button className="btn primary" onClick={() => setChiede(false)}>
              {continua}
            </button>
            <button
              className="btn"
              onClick={() => {
                setChiede(false);
                void t.interrompi();
              }}
            >
              Interrompi
            </button>
          </div>
        </Modale>
      )}
    </>
  );
}

/** I problemi con la stessa causa. elenco è il titolo dei percorsi. */
export function Problemi({ g, aperto, elenco }: { g: Gruppo; aperto: boolean; elenco: string }) {
  const { causa: c, file, cartelle = 0, esempi } = g;
  const sev = GRAVITA[c.gravita];
  const quanti = [file > 0 && `${thousands(file)} file`, cartelle > 0 && (cartelle === 1 ? '1 cartella' : `${thousands(cartelle)} cartelle`)].filter(Boolean).join(' e ');
  const altri = file + cartelle - esempi.length;
  return (
    <details className="smart-box" open={aperto}>
      <summary>
        <SevIcon sev={sev} size={17} className={`c-${sev}`} />
        <span>
          {c.titolo}{' '}
          <span className="faint">
            {quanti}
            {g.byte > 0 && `, ${sizeText(g.byte)}`}
          </span>
        </span>
      </summary>
      <div className="trasf-problema">
        <h4>Perché</h4>
        <p>{c.perche}</p>
        <h4>Cosa fare</h4>
        <ol>
          {c.passi.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
        <h4>{elenco}</h4>
        <ul className="mono">
          {esempi.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        {altri > 0 && <p className="faint">… e altri {thousands(altri)}: l'elenco completo è nel rapporto</p>}
      </div>
    </details>
  );
}
