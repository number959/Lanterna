import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { agenteDemo, CARTELLA_DEMO } from '../demo/trasferimento';
import { threatType } from '../engine';
import type { Severity } from '../engine';
import { thousands } from '../engine/fmt';
import { Caricamento } from './anim';
import { defenderStatus, scegliCartella, trasferimentoUnita } from './api';
import type { DefenderResult, Minaccia, Preparazione } from './api';
import { SevIcon, useOpenGuide, useToast } from './components';
import { defender, fermaDefender, interrotta, mmss, ritrova, staIn, startDefender, useDefender } from './defender';
import type { Controllo } from './defender';
import { readError } from './errors';
import { ora } from './inventario-dialoghi';
import { Allarme, nomeUnita } from './trasferimento/comuni';
import type { Unita } from './trasferimento/tipi';
import { duration } from './views';
import type { ViewProps } from './views';

// Controllo virus: Microsoft Defender si aggiorna, poi guarda una penna, un disco o una cartella, o una copia prima del ritorno,
// e dice che cosa ha trovato. Polaris non cancella e non sposta niente, e dice quando Defender riconosce meno minacce.

/** Le minacce si elencano fino a qui. */
const RIGHE = 100, FILE = 10;

const quante = (n: number) => (n === 1 ? 'Trovata 1 minaccia' : `Trovate ${thousands(n)} minacce`);

/** Avvia un controllo e, finito, lo dice anche se intanto si è cambiata pagina. */
function useAvvia(live: boolean, pagina?: Pick<ViewProps, 'scan' | 'patchPc'>) {
  const toast = useToast();
  return (path: string, riprende?: { startedAt?: string; prep?: Preparazione }) =>
    startDefender(live, 'custom', {
      path,
      scan: pagina?.scan,
      ...(riprende && { resume: true, ...riprende }),
      done: (r) => {
        if (r.defender) pagina?.patchPc({ defender: r.defender }); // le firme sono cambiate: la scheda Antivirus lo deve sapere
        if (r.found?.length) toast(`Controllo virus: ${quante(r.found.length).toLowerCase()}`, 'error', 'alert');
        else if (riconosceMeno(r)) toast('Controllo virus: nessuna minaccia trovata, ma Defender ne riconosceva meno', 'warn');
        else toast('Controllo virus: nessuna minaccia trovata', 'ok', 'complete');
      },
      fail: (e) => interrotta(e.message) || toast(`Controllo virus: ${e.message}`, 'error'),
    });
}

/** Le unità che Defender può guardare, prima le penne. Si rileggono finché la pagina si vede: una penna appena collegata compare da sola. */
function useUnita(live: boolean) {
  const [letto, setLetto] = useState<{ unita: Unita[]; errore: string }>({ unita: [], errore: '' });
  useEffect(() => {
    let vivo = true, lette = false;
    const leggi = () => {
      if (document.hidden || (lette && defender().run)) return;
      (live ? trasferimentoUnita() : agenteDemo.unita()).then(
        (r) => vivo && ((lette = true), setLetto({ unita: controllabili(r.unita), errore: '' })),
        (e) => vivo && setLetto({ unita: [], errore: readError(e) }),
      );
    };
    leggi();
    const id = setInterval(leggi, 3000);
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, [live]);
  return letto;
}
const posto = (u: Unita) => (u.sistema ? 2 : u.tipo === 'rimovibile' ? 0 : 1);
/** Le cartelle di rete restano fuori: lì Defender di solito non ha il permesso di leggere. */
export const controllabili = (unita: Unita[]) => unita.filter((u) => u.tipo !== 'rete' && !u.errore).sort((a, b) => posto(a) - posto(b));

// ---------------------------------------------------------------- Pezzi

const Icona = ({ sev, size }: { sev: Severity; size: number }) => <SevIcon sev={sev} size={size} className={`c-${sev}`} />;

/** Oltre questi giorni le firme sono vecchie, come per la scheda Antivirus. */
const FIRME_VECCHIE = 7;

const fa = (giorni: number) => (giorni === 1 ? 'di ieri' : `di ${giorni} giorni fa`);

/** Perché Defender può riconoscere meno minacce, e che cosa fare. Vuoto se guarda con tutto quello che ha. */
export function limiti({ updated, updateError, signatureAgeDays: giorni, passive, cloud, network }: Preparazione): [Severity, string][] {
  const meno = 'riconosce meno minacce, soprattutto quelle nate da poco', senzaRete = !passive && network === 'offline';
  const righe: [Severity, string][] = [];
  if (passive) righe.push(['warn', "C'è un altro antivirus, e Defender è in modalità passiva: così riconosce meno minacce. Fai guardare gli stessi file anche all'altro."]);
  else {
    if (senzaRete) righe.push(['warn', `Manca Internet: così Defender ${updated ? '' : 'non si aggiorna e '}${meno}.${giorni && !updated ? ` Le sue firme sono ${fa(giorni)}.` : ''} Collega il PC a Internet e ripeti il controllo.`]);
    if (network === 'blocked') righe.push(['warn', `Internet c'è, ma da qui il servizio cloud di Defender non risponde: forse lo ferma un firewall o un proxy. Se è così, Defender ${meno}.`]);
    if (!network) righe.push(['unknown', 'Non so se Defender arriva al suo servizio cloud: da questo PC Polaris non riesce a provarlo, forse per un proxy o per la data del PC sbagliata.']);
    if (cloud === false) righe.push(['warn', `La protezione cloud di Defender è spenta: così ${meno}. Si accende in Sicurezza di Windows > Protezione da virus e minacce > Gestisci impostazioni > Protezione fornita dal cloud. Se lì non si può cambiare, la decide chi gestisce il PC.`]);
    if (cloud === undefined) righe.push(['unknown', 'Protezione cloud di Defender non misurata: Windows non ha detto se è accesa.']);
  }
  if (!updated && !senzaRete)
    righe.push(giorni === 0 ? ['info', `Le firme di Defender non si sono aggiornate (${updateError}), ma hanno meno di un giorno.`] : ['warn', `Le firme di Defender non si sono aggiornate: ${updateError}.${giorni ? ` Sono ${fa(giorni)}.` : ''}`]);
  if (updated && giorni === undefined) righe.push(['unknown', 'Non so quanto sono vecchie le firme di Defender: Windows non lo dice.']);
  if (updated && giorni! > FIRME_VECCHIE) righe.push(['warn', `Le firme di Defender sono ${fa(giorni!)}, e Windows non ne trova di più nuove: di solito gli aggiornamenti li decide un server dell'azienda.`]);
  return righe;
}

const riconosceMeno = ({ prep }: DefenderResult) => !!prep && limiti(prep).some(([sev]) => sev === 'warn');

const Limiti = ({ prep }: { prep: Preparazione }) => {
  const righe = limiti(prep);
  return righe.length ? (
    <ul className="hw-list defender-limiti">
      {righe.map(([sev, testo]) => (
        <li key={testo}>
          <Icona sev={sev} size={14} /> <span>{testo}</span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="faint defender-note">{prep.signatureAgeDays ? `Firme ${fa(prep.signatureAgeDays)}` : 'Firme aggiornate'}, protezione cloud accesa.</p>
  );
};

function InCorso({ live, children }: { live: boolean; children: ReactNode }) {
  const { run } = useDefender();
  const toast = useToast();
  const [adesso, setAdesso] = useState(Date.now());
  useEffect(() => {
    if (!run) return;
    setAdesso(Date.now());
    const id = setInterval(() => setAdesso(Date.now()), 1000);
    return () => clearInterval(id);
  }, [run]);
  if (run?.action !== 'custom') return null;
  const da = mmss(adesso - run.startedAt);
  return (
    <div className="bench-live defender-live">
      <div className="progress indeterminate" role="progressbar" aria-label="Controllo virus in corso" aria-valuetext={`in corso da ${da}`}>
        <i />
      </div>
      <div className="bench-live-row">
        <span className="faint">
          {run.prep ? (
            <>
              Controllo {children} da {da}
            </>
          ) : (
            <>
              Aggiorno Microsoft Defender da {da}, poi controllo {children}
            </>
          )}
        </span>
        <button className="btn small" onClick={() => void fermaDefender(live).catch((e) => toast(`Interruzione non riuscita: ${readError(e)}`, 'error'))}>
          Interrompi
        </button>
      </div>
      <div role="status">{run.prep && <Limiti prep={run.prep} />}</div>
    </div>
  );
}

const Minacce = ({ found }: { found: Minaccia[] }) => (
  <ul className="threat-list">
    {found.slice(0, RIGHE).map((x, i) => (
      <li key={i}>
        <div className="threat-head">
          <Icona sev={threatType(x.name)?.sev ?? 'crit'} size={14} />
          <b className="mono">{x.name}</b>
        </div>
        {threatType(x.name) && <span className="faint">{threatType(x.name)!.testo}</span>}
        {x.files.slice(0, FILE).map((f) => (
          <span key={f} className="mono threat-file">
            {f}
          </span>
        ))}
        {x.files.length > FILE && <span className="faint">e altri {thousands(x.files.length - FILE)} file</span>}
      </li>
    ))}
    {found.length > RIGHE && <li>E altre {thousands(found.length - RIGHE)}.</li>}
  </ul>
);

/** Com'è andato l'ultimo controllo. `dove` è «in E:\» o «nella copia». */
function Esito({ c, r, found, dove, children }: { c: Controllo; r?: DefenderResult; found: Minaccia[]; dove: string; /** Che cosa fare se ha trovato qualcosa, in uno o in più file. */ children: (uno: boolean) => string }) {
  const uno = found.reduce((n, x) => n + x.files.length, 0) === 1;
  if (!r) return interrotta(c.errore ?? '') ? <p className="notice" role="status"><span>Controllo di {c.path} interrotto.</span></p> : <Allarme>Controllo di {c.path} non riuscito: {c.errore}.</Allarme>;
  return (
    <div className="hw-block" role="status">
      <h3>
        <Icona sev={found.length ? 'crit' : riconosceMeno(r) ? 'warn' : 'ok'} size={18} /> {found.length ? quante(found.length) : 'Nessuna minaccia trovata'} {dove}
      </h3>
      {found.length > 0 && <Minacce found={found} />}
      {found.length > 0 && <p>{children(uno)}</p>}
      {r.prep && <Limiti prep={r.prep} />}
      <p className="faint defender-note">
        Controllo delle {ora(r.startedAt)}, durato {r.durationMs < 1000 ? 'meno di un secondo' : duration(r.durationMs / 1000)}. Nessun antivirus è perfetto: una minaccia appena nata può sfuggire.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- Le due schede

/** «Controllo virus» nella stella «Difese»: una penna, un disco o una cartella. */
export function VirusCard({ live, scan, patchPc }: ViewProps) {
  const guida = useOpenGuide(), avvia = useAvvia(live, { scan, patchPc });
  const { run, controllo } = useDefender();
  const { unita, errore } = useUnita(live);
  const [sceglie, setSceglie] = useState(false), [rifiuto, setRifiuto] = useState('');

  // Un controllo partito prima, anche da un'altra finestra, si riprende; uno già finito si ritrova.
  useEffect(() => {
    if (!live || defender().run) return;
    let vivo = true;
    defenderStatus().then(
      (st) => {
        if (!vivo) return;
        if (st.running && st.action === 'custom') avvia(st.path ?? '', { startedAt: st.startedAt, prep: st.prep });
        else if (st.result?.action === 'custom') ritrova(st.result.path ?? '', st.result);
      },
      () => undefined,
    );
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const cartella = async () => {
    setSceglie(true);
    setRifiuto('');
    try {
      const path = live ? await scegliCartella() : CARTELLA_DEMO;
      if (path) avvia(path);
    } catch (e) {
      setRifiuto(readError(e));
    } finally {
      setSceglie(false);
    }
  };
  const occupato = !!run || sceglie;
  return (
    <section className="card">
      <p className="muted bench-desc">
        Polaris aggiorna Microsoft Defender, poi Defender guarda i file che scegli, anche dentro gli archivi senza password, e dice che cosa ha trovato: non cancella e non sposta niente.
        Un disco intero può richiedere ore: si interrompe quando vuoi.
        {guida && (
          <>
            {' '}
            <button className="link-btn" onClick={() => guida('antivirus-defender')}>
              Che cosa fare se trova qualcosa
            </button>
          </>
        )}
      </p>
      {!live && (
        <p className="faint defender-note">
          Senza agente il controllo è <b>simulato</b>.
        </p>
      )}
      <div className="chip-actions" role="group" aria-label="Che cosa controllare">
        {unita.map((u) => (
          <button key={u.radice} className="btn" disabled={occupato} onClick={() => avvia(u.radice)}>
            {nomeUnita(u)}
          </button>
        ))}
        <button className="btn" disabled={occupato} onClick={cartella}>
          {sceglie && <Caricamento size={16} />} Scegli una cartella…
        </button>
      </div>
      {(rifiuto || errore) && <Allarme>{rifiuto || errore}</Allarme>}
      {run && run.action !== 'custom' && <p className="faint defender-note">Attendi la fine della scansione di Defender.</p>}
      <InCorso live={live}>{run?.path}</InCorso>
      {controllo && (
        <Esito c={controllo} r={controllo.result} found={controllo.result?.found ?? []} dove={`in ${controllo.path}`}>
          {(uno) =>
            `${uno ? 'Il file è ancora al suo posto: non aprirlo. Se non ti serve, cancellalo da Esplora file; se ti serve,' : 'I file sono ancora al loro posto: non aprirli. Se non ti servono, cancellali da Esplora file; se ti servono,'} chiedi un secondo parere a uno scanner della Cassetta degli attrezzi: a volte è un falso allarme.`
          }
        </Esito>
      )}
    </section>
  );
}

/** «Controllo virus» nel ritorno: guarda la copia, e i file con una minaccia non tornano sul PC. */
export function ControlloCopia({ copia, agente }: { copia: string; agente: boolean }) {
  const avvia = useAvvia(agente);
  const { run, controllo } = useDefender();
  const sua = controllo && staIn(controllo.path, copia) ? controllo : null;
  const found = (sua?.result?.found ?? []).map((x) => ({ ...x, files: x.files.filter((f) => staIn(copia, f)) })).filter((x) => x.files.length);
  return (
    <section className="card">
      <h3>Controllo virus</h3>
      <p className="muted">Microsoft Defender può guardare la copia prima di rimettere i file sul PC nuovo: quelli con una minaccia restano nella copia. Polaris prima lo aggiorna.</p>
      <div className="chip-actions">
        <button className="btn" disabled={!!run} onClick={() => avvia(copia)}>
          Controlla la copia
        </button>
      </div>
      <InCorso live={agente}>la copia</InCorso>
      {sua && (
        <Esito c={sua} r={sua.result} found={found} dove="nella copia">
          {(uno) => `${uno ? 'Il file resta nella copia: sul PC nuovo non arriva.' : 'I file restano nella copia: sul PC nuovo non arrivano.'} Se chiudi Polaris prima del ritorno, ripeti il controllo.`}
        </Esito>
      )}
    </section>
  );
}
