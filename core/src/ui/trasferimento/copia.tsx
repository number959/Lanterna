import { Check, Circle, Copy, FileText, FolderOpen, HardDrive, Network, OctagonX, RotateCw, Square, TriangleAlert, Usb } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { thousands } from '../../engine/fmt';
import { dateIt } from '../../engine/pc';
import { sizeText } from '../../engine/space';
import type { Severity } from '../../engine/types';
import { HexLoader } from '../anim';
import { apriCopia, confermaLavoro } from '../api';
import { SevIcon, Stat } from '../components';
import { Progress } from '../discovery';
import { readError } from '../errors';
import { ora } from '../inventario-dialoghi';
import { Modale } from '../modale';
import { duration } from '../views';
import { AlberoCopia } from './albero';
import { scelteDi, usabile } from './scelte';
import type { IstantaneaScelte, Scelte } from './scelte';
import { somma, vuota } from './selezione';
import type { Avviso, Causa, Chiave, Copia, EsitoCopia, Gruppo, StatoCopia, Unita } from './tipi';
import { useIstantaneaTrasferimento } from './stato';
import type { Trasferimento } from './stato';

// Scheda «Copia dal PC vecchio»: le scelte, la copia in corso e com'è finita.

/** Come dire lo stato di una copia, mai solo con il colore. */
const STATI: Record<Chiave['stato'], [Severity, string]> = {
  ok: ['ok', 'completata'],
  note: ['info', 'completata con note'],
  avvisi: ['warn', 'con errori'],
  incompleta: ['crit', 'non terminata'],
  interrotta: ['crit', 'interrotta'],
  sconosciuto: ['unknown', 'esito non noto'],
};
const GRAVITA: Record<Causa['gravita'], Severity> = { errore: 'crit', avviso: 'warn', nota: 'info' };

const quando = (iso: string) => `${dateIt(iso.slice(0, 10))} alle ${ora(iso)}`;
const nomeUnita = ({ radice, etichetta, sistema }: Unita) => {
  const lettera = radice.replace(/\\$/, '');
  return sistema ? `Disco di Windows (${lettera})` : etichetta ? `${etichetta} (${lettera})` : `Unità ${lettera}`;
};

export function SchedaCopia({ t, agente, occupata }: { t: Trasferimento; agente: boolean; /** Un altro lavoro in corso: perché la copia non può partire. */ occupata?: string }) {
  const s = scelteDi(t, agente);
  const snap = useSyncExternalStore(s.ascolta, s.leggi, s.leggi);
  const lavoro = useIstantaneaTrasferimento(t).info?.lavoro;
  if (lavoro?.inCorso) return <InCorso s={s} snap={snap} t={t} stato={lavoro.stato} />;
  const stato = snap.nascosto ? undefined : lavoro?.stato;
  if (stato?.esito) return <Finita s={s} snap={snap} esito={stato.esito} cartella={stato.cartella} errore={stato.errore} />;
  return <Scelta s={s} snap={snap} agente={agente} occupata={occupata} errore={snap.errori.avvio ?? stato?.errore} dopo={!!lavoro} />;
}

/** Finestra per un'azione non riuscita. */
export function Rifiuto({ titolo, testo, onChiudi }: { titolo: string; testo: string; onChiudi: () => void }) {
  return (
    <Modale titolo={titolo} icona={<OctagonX size={20} aria-hidden />} onChiudi={onChiudi}>
      <p>{testo}</p>
      <div className="speed-dialog-actions">
        <button className="btn primary" onClick={onChiudi}>
          Chiudi
        </button>
      </div>
    </Modale>
  );
}

function Allarme({ children }: { children: ReactNode }) {
  return (
    <p className="notice alert" role="alert">
      <OctagonX size={18} aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Apre in Windows una copia o il suo rapporto; se non riesce, una finestra dice perché. */
function useApri() {
  const [errore, setErrore] = useState('');
  return {
    apri: (cosa: 'copia' | 'rapporto', percorso: string) => void apriCopia(cosa, percorso).catch((e) => setErrore(readError(e))),
    finestra: errore && <Rifiuto titolo="Non riesco ad aprirlo" testo={errore} onChiudi={() => setErrore('')} />,
  };
}

/** Quando la schermata cambia da sola, il fuoco del pulsante sparito passa al titolo nuovo. */
function useTitolo(cambiata = true) {
  const titolo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (cambiata && document.activeElement === document.body) titolo.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return titolo;
}

// ---------------------------------------------------------------- Scelte

function Scelta({ s, snap, agente, occupata, errore, dopo }: { s: Scelte; snap: IstantaneaScelte; agente: boolean; occupata?: string; errore?: string; /** Al posto di un lavoro finito. */ dopo: boolean }) {
  useEffect(() => s.segui(), [s]);
  const titolo = useTitolo(dopo);
  const { errori } = snap;
  const unita = snap.unita.find((u) => u.radice === snap.unitaScelta);
  return (
    <>
      <div className="trasf-scelta">
        <section className="card">
          <div className="card-head">
            <h3 ref={titolo} tabIndex={-1}>
              Cosa copiare
            </h3>
            <span className="spacer" />
            <button className="btn small" onClick={s.togliTutto} disabled={!snap.albero}>
              Togli tutto
            </button>
          </div>
          <p className="muted">Le cartelle con la spunta finiscono nella copia, con la stessa struttura che hanno sul PC.</p>
          {snap.albero ? (
            <>
              <AlberoCopia s={s} albero={snap.albero} />
              {snap.staccate.map(({ unita: u }) => (
                <p key={nomeUnita(u) + u.totale} className="notice warn" role="status">
                  <TriangleAlert size={18} aria-hidden />
                  <span>{nomeUnita(u)} non è più collegata: le sue cartelle non finiscono nella copia.</span>
                </p>
              ))}
              <Totale snap={snap} unita={unita} />
            </>
          ) : errori.cartelle ? (
            <Allarme>{errori.cartelle}</Allarme>
          ) : (
            <p className="muted trasf-attesa">
              <HexLoader size={18} /> Leggo le cartelle del PC…
            </p>
          )}
        </section>
        <div className="trasf-destra">
          <section className="card">
            <h3>Dove copiare</h3>
            <p className="muted">Una penna USB o un disco esterno.</p>
            {errori.unita && <Allarme>{errori.unita}</Allarme>}
            <Destinazioni s={s} snap={snap} />
            {unita && <NomeCopia s={s} snap={snap} />}
          </section>
          <Come s={s} snap={snap} />
          <div className="card trasf-avvia">
            {errore && <Allarme>{errore}</Allarme>}
            {occupata && (
              <p className="notice warn">
                <TriangleAlert size={18} aria-hidden />
                <span>{occupata}</span>
              </p>
            )}
            <button className="btn primary" onClick={s.avvia} disabled={!agente || !!occupata || snap.avvio || !unita || vuota(snap.selezione)}>
              {snap.avvio ? <HexLoader size={16} /> : <Copy size={16} aria-hidden />} Avvia la copia
            </button>
          </div>
        </div>
      </div>
      {snap.copie.length > 0 && <CopiePresenti copie={snap.copie} agente={agente} />}
    </>
  );
}

function Totale({ snap, unita }: { snap: IstantaneaScelte; unita?: Unita }) {
  const { selezione, misure, figli, impostazioni } = snap;
  if (vuota(selezione))
    return <p className="trasf-totale">Non hai scelto nessuna cartella: metti la spunta su quello che vuoi copiare.</p>;
  const sciolti = Object.fromEntries(Object.entries(figli).flatMap(([k, f]) => ('nodi' in f ? [[k, f.sciolti]] : [])));
  const t = somma(selezione, misure, sciolti);
  if (!t)
    return (
      <p className="trasf-totale" role="status">
        <HexLoader size={15} /> Conto i file delle cartelle scelte…
      </p>
    );
  const online = impostazioni.oneDrive;
  const byte = t.byte + (online ? t.byteSoloOnline : 0);
  return (
    <div className="trasf-totale" role="status">
      <span>
        Nella copia:{' '}
        <b>
          {thousands(t.file + (online ? t.soloOnline : 0))} file, {sizeText(byte)}
        </b>
      </span>
      {!online && t.soloOnline > 0 && (
        <span className="faint">
          {t.soloOnline === 1 ? '1 file solo online resta' : `${thousands(t.soloOnline)} file solo online restano`} su OneDrive ({sizeText(t.byteSoloOnline)})
        </span>
      )}
      {t.parziale && (
        <span className="c-warn">
          <SevIcon sev="warn" size={15} /> Alcune cartelle non si possono leggere: il conto è parziale.
        </span>
      )}
      {unita && byte > unita.libero && (
        <span className="c-warn">
          <SevIcon sev="warn" size={15} /> Su {nomeUnita(unita)} ci sono solo {sizeText(unita.libero)} liberi.
        </span>
      )}
    </div>
  );
}

const ICONA_UNITA = { rimovibile: Usb, rete: Network, fisso: HardDrive, ram: HardDrive };

function Destinazioni({ s, snap }: { s: Scelte; snap: IstantaneaScelte }) {
  const nome = useId();
  const unita = [...snap.unita].sort((a, b) => Number(usabile(b)) - Number(usabile(a)));
  return (
    <fieldset className="invt-scelte">
      <legend className="sr-only">Dove copiare</legend>
      {unita.map((u) => {
        const Icona = ICONA_UNITA[u.tipo];
        const perche = u.sistema ? 'è il disco di Windows, la copia va fatta su un\'unità esterna.' : u.errore;
        return (
          <label key={u.radice} className={`invt-scelta${usabile(u) ? '' : ' rotta'}`}>
            {/* onClick: anche un clic sull'unità proposta è una scelta. */}
            <input type="radio" name={nome} value={u.radice} checked={u.radice === snap.unitaScelta} disabled={!usabile(u)} onChange={() => {}} onClick={() => s.scegliUnita(u.radice)} />
            <Icona size={18} aria-hidden />
            <span>
              {nomeUnita(u)} {u.diPartenza && <span className="tag accent">Polaris è qui</span>}
              <small>
                {u.totale > 0 && `${u.fs}, ${sizeText(u.libero)} liberi su ${sizeText(u.totale)}`}
                {perche && `${u.totale > 0 ? '. ' : ''}Non utilizzabile come destinazione: ${perche}`}
              </small>
            </span>
          </label>
        );
      })}
      {snap.unita.length > 0 && !snap.unita.some(usabile) && (
        <p className="muted">Collega una penna USB o un disco esterno: comparirà qui da solo in pochi secondi.</p>
      )}
    </fieldset>
  );
}

/** Nome della copia nuova, o la copia di questo PC da aggiornare; sotto, dove va a finire. */
function NomeCopia({ s, snap }: { s: Scelte; snap: IstantaneaScelte }) {
  const id = useId();
  const copie = s.aggiornabili();
  const percorso = snap.aggiorna || snap.destinazione;
  return (
    <div className="trasf-nuova">
      <label htmlFor={id}>Nome della copia</label>
      <input id={id} className="field" maxLength={40} disabled={!!snap.aggiorna} value={snap.nome} onChange={(e) => s.scriviNome(e.target.value)} />
      {snap.errori.nome && <Allarme>{snap.errori.nome}</Allarme>}
      {percorso && (
        <p className="muted">
          La copia va in <b>{percorso}</b>
        </p>
      )}
      {copie.length > 0 && (
        <fieldset className="invt-scelte">
          <legend className="sr-only">Copia nuova o da aggiornare</legend>
          <label className="invt-scelta">
            <input type="radio" name={`${id}-modo`} value="nuova" checked={!snap.aggiorna} onChange={() => s.scegliAggiorna('')} />
            <span>
              Nuova copia <small>in una cartella a parte</small>
            </span>
          </label>
          {copie.map((c) => (
            <label key={c.percorso} className="invt-scelta">
              <input type="radio" name={`${id}-modo`} value={c.percorso} checked={snap.aggiorna === c.percorso} onChange={() => s.scegliAggiorna(c.percorso)} />
              <span>
                Aggiorna la copia del {quando(c.data)} <Distintivo stato={c.chiave.stato} />
                <small>copia solo i file nuovi, cambiati o mancanti</small>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

function Come({ s, snap: { impostazioni: i } }: { s: Scelte; snap: IstantaneaScelte }) {
  const id = useId();
  return (
    <section className="card">
      <h3>Come</h3>
      <fieldset className="invt-scelte">
        <legend className="sr-only">Verifica dei file copiati</legend>
        <label className="invt-scelta">
          <input type="radio" name={id} value="completa" checked={i.verifica === 'completa'} onChange={() => s.imposta({ verifica: 'completa' })} />
          <span>
            Verifica completa
            <small>A fine copia rilegge ogni file dalla destinazione e lo confronta con l'originale. La più sicura.</small>
          </span>
        </label>
        <label className="invt-scelta">
          <input type="radio" name={id} value="rapida" checked={i.verifica === 'rapida'} onChange={() => s.imposta({ verifica: 'rapida' })} />
          <span>
            Verifica rapida
            <small>Controlla che ogni file ci sia e abbia la dimensione giusta. Più veloce, non si accorge di un contenuto rovinato.</small>
          </span>
        </label>
      </fieldset>
      <label className="invt-scelta trasf-online">
        <input type="checkbox" checked={i.oneDrive} onChange={(e) => s.imposta({ oneDrive: e.target.checked })} />
        <span>
          Scarica e copia anche i file solo online
          <small>I file di OneDrive che sul PC non ci sono: servono Internet e OneDrive acceso.</small>
        </span>
      </label>
      <details className="trasf-avanzate">
        <summary>Opzioni avanzate</summary>
        <label htmlFor={`${id}-parallelo`}>Copie in parallelo dei file piccoli</label>
        <select id={`${id}-parallelo`} className="field" value={i.parallelo} onChange={(e) => s.imposta({ parallelo: Number(e.target.value) })}>
          <option value={0}>Automatico (consigliato)</option>
          {Array.from({ length: 16 }, (_, n) => (
            <option key={n} value={n + 1}>
              {n + 1}
            </option>
          ))}
        </select>
        <p className="faint">In automatico Polaris ne usa 4, oppure 2 se il disco del PC è meccanico. I file grandi vanno sempre uno alla volta, con lettura anticipata.</p>
      </details>
    </section>
  );
}

const Distintivo = ({ stato }: { stato: Chiave['stato'] }) => {
  const [sev, parola] = STATI[stato];
  return (
    <span className={`sev ${sev}`}>
      <SevIcon sev={sev} size={14} /> {parola}
    </span>
  );
};

function CopiePresenti({ copie, agente }: { copie: Copia[]; agente: boolean }) {
  const { apri, finestra } = useApri();
  return (
    <section className="card trasf-copie">
      <h3>Copie già presenti sulle unità collegate</h3>
      <ul>
        {copie.map((c) => (
          <li key={c.percorso}>
            <div>
              <b>{c.chiave.pc || c.nome}</b> <span className="mono faint">{c.percorso}</span>
              <small>
                {quando(c.data)}
                {c.chiave.totale && `, ${c.chiave.totale}`}
              </small>
            </div>
            <Distintivo stato={c.chiave.stato} />
            <div className="trasf-azioni">
              <button className="btn small" onClick={() => apri('copia', c.percorso)} disabled={!agente} title="Apre la cartella della copia">
                <FolderOpen size={15} aria-hidden /> Apri
              </button>
              <button className="btn small" onClick={() => apri('rapporto', c.percorso)} disabled={!agente}>
                <FileText size={15} aria-hidden /> Rapporto
              </button>
              <button className="btn small" disabled title="Non ancora disponibile">
                MEGA
              </button>
            </div>
          </li>
        ))}
      </ul>
      {finestra}
    </section>
  );
}

// ---------------------------------------------------------------- Copia in corso

const TITOLI: Record<StatoCopia['fase'], string> = {
  analisi: 'Analisi: conto i file da copiare…',
  conferma: 'Analisi: conto i file da copiare…',
  copia: 'Copia in corso…',
  verifica: 'Verifica: rileggo i file dalla destinazione…',
  finita: '',
};

function InCorso({ s, snap: { impostazioni, interrompe }, t, stato }: { s: Scelte; snap: IstantaneaScelte; t: Trasferimento; stato: StatoCopia }) {
  const [chiede, setChiede] = useState(false);
  const titolo = useTitolo();
  const { fase, avanzamento: a } = stato;
  const passi = ['Analisi', 'Copia', impostazioni.verifica === 'rapida' ? 'Controllo' : 'Verifica', 'Rapporto'];
  const ora = fase === 'copia' ? 1 : fase === 'verifica' ? 2 : 0;
  const interrompi = () => {
    setChiede(false);
    void s.interrompi();
  };
  const fatto = a ? (a.byteTotali ? a.byte / a.byteTotali : a.file / (a.fileTotali || 1)) : 0;
  return (
    <section className="card trasf-lavoro">
      <ol className="speed-steps" aria-label="Fasi della copia">
        {passi.map((p, i) => {
          const come = i < ora ? 'done' : i === ora ? 'current' : 'todo';
          return (
            <li key={p} data-state={come} aria-current={come === 'current' ? 'step' : undefined}>
              {come === 'done' ? <Check size={15} aria-hidden /> : come === 'current' ? <HexLoader size={15} /> : <Circle size={13} aria-hidden />}
              <span>{p}</span>
              <span className="sr-only">{come === 'done' ? ' (fatta)' : come === 'current' ? ' (in corso)' : ' (da fare)'}</span>
            </li>
          );
        })}
      </ol>
      <h3 ref={titolo} tabIndex={-1} role="status">
        {interrompe ? 'Interrompo la copia…' : TITOLI[fase]}
      </h3>
      {a && ora > 0 ? (
        <>
          <p>
            {thousands(a.file)} di {thousands(a.fileTotali)} file{ora === 2 ? ' riletti e confrontati con l\'originale' : `, ${sizeText(a.byte)} di ${sizeText(a.byteTotali)}`}
          </p>
          <Progress label={TITOLI[fase]} value={Math.floor(fatto * 100)} max={100} text={`${Math.floor(fatto * 100)} %`} />
          <div className="stats">
            <Stat k={ora === 2 ? 'velocità di rilettura' : 'velocità'} v={a.velocita > 0 ? `${sizeText(a.velocita)}/s` : '—'} />
            <Stat k="tempo rimasto" v={a.velocita > 0 ? duration((a.byteTotali - a.byte) / a.velocita) : '—'} />
          </div>
        </>
      ) : (
        <>
          <p>{stato.trovati === 1 ? '1 file trovato' : `${thousands(stato.trovati)} file trovati`}</p>
          <div className="progress indeterminate" role="progressbar" aria-label={TITOLI[fase]}>
            <i />
          </div>
        </>
      )}
      <p className="trasf-corrente mono faint">{stato.corrente || '…'}</p>
      <div className="trasf-fondo">
        {stato.cartella && (
          <span className="muted">
            Destinazione: <b>{stato.cartella}</b>
          </span>
        )}
        <button className="btn" onClick={() => setChiede(true)} disabled={interrompe}>
          {interrompe ? <HexLoader size={15} /> : <Square size={15} aria-hidden />} Interrompi
        </button>
      </div>
      {fase === 'conferma' && stato.avvisi ? (
        <Conferma t={t} avvisi={stato.avvisi} />
      ) : (
        chiede && (
          <Modale titolo="Interrompere la copia?" onChiudi={() => setChiede(false)}>
            <p>Quello che è già stato copiato resta sulla destinazione e viene elencato nel rapporto. Potrai completarla dopo con «Riprendi la copia».</p>
            <div className="speed-dialog-actions">
              <button className="btn primary" onClick={() => setChiede(false)}>
                Continua a copiare
              </button>
              <button className="btn" onClick={interrompi}>
                <Square size={15} aria-hidden /> Interrompi
              </button>
            </div>
          </Modale>
        )
      )}
    </section>
  );
}

/** Avvisi prima di copiare: si sceglie con i pulsanti, non chiudendo la finestra. */
function Conferma({ t, avvisi }: { t: Trasferimento; avvisi: Avviso[] }) {
  const [risposto, setRisposto] = useState(false);
  const rispondi = (continua: boolean) => {
    setRisposto(true);
    void confermaLavoro(continua)
      .catch(() => {}) // decide lo stato che segue
      .then(t.dopoAzione)
      .then(() => setRisposto(false));
  };
  return (
    <Modale titolo="Prima di copiare, una cosa da sapere" icona={<TriangleAlert size={20} aria-hidden />} onChiudi={() => {}} clicFuori={false}>
      {avvisi.map((a) => (
        <div key={a.id} className="trasf-avviso">
          <h3>{a.titolo}</h3>
          <p>{a.testo}</p>
          <ul>
            {a.passi.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ))}
      <div className="speed-dialog-actions">
        <button className="btn" onClick={() => rispondi(false)} disabled={risposto}>
          Annulla
        </button>
        <button className="btn primary" onClick={() => rispondi(true)} disabled={risposto}>
          Continua lo stesso
        </button>
      </div>
    </Modale>
  );
}

// ---------------------------------------------------------------- Com'è finita

function Finita({ s, snap, esito: e, cartella, errore }: { s: Scelte; snap: IstantaneaScelte; esito: EsitoCopia; cartella: string; errore?: string }) {
  const { apri, finestra } = useApri();
  const titolo = useTitolo();
  const [sev] = STATI[e.stato];
  const fuori = e.stato === 'avvisi' || e.gruppi.some((g) => g.causa.gravita === 'avviso');
  const riprova = e.stato === 'interrotta' ? 'Riprendi la copia' : fuori ? 'Riprova i file non copiati' : '';
  return (
    <section className="card trasf-lavoro">
      <h3 ref={titolo} tabIndex={-1} className="trasf-esito">
        <SevIcon sev={sev} size={22} className={`c-${sev}`} /> {e.titolo}
      </h3>
      {e.sotto && <p>{e.sotto}</p>}
      {errore && <Allarme>{errore}</Allarme>}
      {snap.errori.avvio && <Allarme>Non posso riprovare adesso. {snap.errori.avvio}</Allarme>}
      <div className="trasf-azioni">
        {riprova && (
          <button className="btn primary" onClick={s.riprova} disabled={snap.avvio}>
            {snap.avvio ? <HexLoader size={16} /> : <RotateCw size={16} aria-hidden />} {riprova}
          </button>
        )}
        <button className={`btn${riprova ? '' : ' primary'}`} onClick={() => apri('copia', cartella)}>
          <FolderOpen size={16} aria-hidden /> Apri la copia
        </button>
        <button className="btn" onClick={() => apri('rapporto', cartella)}>
          <FileText size={16} aria-hidden /> Apri il rapporto
        </button>
        <button className="btn" onClick={s.nuova} disabled={snap.avvio}>
          <Copy size={16} aria-hidden /> Nuova copia
        </button>
      </div>
      <div className="stats">
        <Stat k="copiati adesso" v={thousands(e.copiati)} />
        <Stat k="già presenti nella copia" v={thousands(e.giaPresenti)} />
        <Stat k="non copiati" v={thousands(e.nonCopiati)} sev={e.nonCopiati ? 'crit' : undefined} />
        <Stat k="esclusi di proposito" v={thousands(e.esclusi)} />
        {e.soloOnline > 0 && <Stat k="solo online, non copiati" v={thousands(e.soloOnline)} />}
        <Stat k="dati nella copia" v={sizeText(e.byte)} />
      </div>
      <p className="muted">
        Destinazione: <b>{cartella}</b>. Prima di staccare l'unità: chiudi Polaris e usa «Rimozione sicura dell'hardware» di Windows.
      </p>
      {e.gruppi.map((g, i) => (
        <Problemi key={g.causa.id} g={g} aperto={i === 0 || e.gruppi.length <= 3} />
      ))}
      {e.note.map((n) => (
        <div key={n.titolo} className="notice">
          <SevIcon sev="info" size={18} />
          <div>
            <b>{n.titolo}</b>
            <p>{n.testo}</p>
            {n.voci && (
              <ul>
                {n.voci.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ))}
      {finestra}
    </section>
  );
}

function Problemi({ g, aperto }: { g: Gruppo; aperto: boolean }) {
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
            {quanti}, {sizeText(g.byte)}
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
        <h4>{c.gravita === 'avviso' ? 'File interessati' : 'Che cosa è rimasto fuori'}</h4>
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
