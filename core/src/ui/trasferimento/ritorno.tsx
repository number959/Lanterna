import { ArrowLeft, ArrowRight, FileText, FolderInput, FolderOpen, RotateCw, TriangleAlert, UserRound } from 'lucide-react';
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { thousands } from '../../engine/fmt';
import { sizeText } from '../../engine/space';
import type { Severity } from '../../engine/types';
import { HexLoader } from '../anim';
import { riapriConUtente } from '../api';
import { SevIcon, Stat } from '../components';
import { Modale } from '../modale';
import { Allarme, Attenzione, Barra, Distintivo, Interrompi, Parallelo, Passi, Problemi, quando, quantita, Riapertura, STATI, useApri, useTitolo } from './comuni';
import { ritornoDi } from './scelte-ritorno';
import type { IstantaneaRitorno, SceltaRitorno } from './scelte-ritorno';
import { useIstantaneaTrasferimento } from './stato';
import type { Trasferimento } from './stato';
import type { CartellaNota, Copia, EsitoRitorno, PianoRitorno, Quanti, Riepilogo, ScelteRitorno, StatoRitorno } from './tipi';

// Scheda «Ritorno sul PC nuovo», in cinque passi: i primi tre sono scelte, gli altri due li fa il lavoro.

const PASSI = ['Scegli la copia', 'Abbina', 'Controlla', 'Ritorno', 'Rapporto'];
const PROGRAMMA: Record<Copia['origine'], string> = { polaris: 'STARNET Polaris', vega: 'STARNET Vega', iso: 'SalvaDati.iso' };
const NOTE: Record<CartellaNota, string> = {
  Desktop: 'Desktop', Documents: 'Documenti', Downloads: 'Download', Pictures: 'Immagini', Music: 'Musica', Videos: 'Video', Favorites: 'Preferiti',
};

const conta = (n: number, uno: string, tanti: string) => (n === 1 ? `1 ${uno}` : `${thousands(n)} ${tanti}`);

export function SchedaRitorno({ t, agente }: { t: Trasferimento; agente: boolean }) {
  const s = ritornoDi(t, agente);
  const snap = useSyncExternalStore(s.ascolta, s.leggi, s.leggi);
  const { info } = useIstantaneaTrasferimento(t);
  const aperta = useRef(false);
  useEffect(() => {
    aperta.current = true;
  }, []);
  const lavoro = info?.lavoro?.tipo === 'ritorno' ? info.lavoro : null;
  if (lavoro?.inCorso) return <InCorso t={t} stato={lavoro.stato} />;
  const stato = snap.nascosto ? undefined : lavoro?.stato;
  if (stato?.esito) return <Finito s={s} esito={stato.esito} errore={stato.errore} />;
  const p = { s, snap, agente, errore: snap.errore || stato?.errore, dopo: aperta.current || !!lavoro };
  if (snap.passo === 3) return <Controlla {...p} />;
  return snap.passo === 2 ? <Abbina {...p} /> : <Scegli {...p} />;
}

interface Passo {
  s: SceltaRitorno;
  snap: IstantaneaRitorno;
  agente: boolean;
  errore?: string;
  /** Al posto di un'altra schermata. */
  dopo: boolean;
}

/** I passi e il titolo di quello attuale. */
function Testa({ snap, dopo, titolo, children }: { snap: IstantaneaRitorno; dopo: boolean; titolo: string; children?: ReactNode }) {
  const h = useTitolo(dopo);
  return (
    <>
      <Passi nomi={PASSI} ora={snap.passo - 1} etichetta="Passi del ritorno" gira={!!snap.attesa} />
      <h3 ref={h} tabIndex={-1}>
        {titolo}
      </h3>
      {children}
    </>
  );
}

const Indietro = ({ s, snap }: { s: SceltaRitorno; snap: IstantaneaRitorno }) => (
  <button className="btn" onClick={s.indietro} disabled={snap.attesa === 'avvio'}>
    <ArrowLeft size={16} aria-hidden /> Indietro
  </button>
);

const Avanti = ({ s, pronto }: { s: SceltaRitorno; pronto: boolean }) => (
  <button className="btn primary" onClick={s.avanti} disabled={!pronto}>
    Avanti <ArrowRight size={16} aria-hidden />
  </button>
);

// ---------------------------------------------------------------- 1. Scegli la copia

function Scegli({ s, snap, agente, errore, dopo }: Passo) {
  useEffect(() => s.segui(), [s]);
  const nome = useId();
  const { info } = snap;
  return (
    <section className="card trasf-lavoro">
      <Testa snap={snap} dopo={dopo} titolo="Quale copia rimetto su questo PC?" />
      {info && !info.stessoUtente && (
        <>
          <Allarme>{info.motivo}</Allarme>
          {info.riapri && (
            <div className="trasf-azioni">
              <Riapertura agente={agente} chiedi={riapriConUtente} icona={<UserRound size={16} aria-hidden />} titolo="Riapro Polaris con l'utente di Windows…">
                Riapri Polaris con l'utente di Windows
              </Riapertura>
            </div>
          )}
        </>
      )}
      {snap.erroreCopie && <Allarme>{snap.erroreCopie}</Allarme>}
      {info ? (
        <fieldset className="invt-scelte">
          <legend className="sr-only">Copie trovate sulle unità collegate</legend>
          {info.copie.map((c) => (
            <label key={c.percorso} className="invt-scelta">
              <input type="radio" name={nome} value={c.percorso} checked={c.percorso === snap.copia} disabled={!!snap.attesa} onChange={() => s.scegliCopia(c.percorso)} />
              <span>
                {c.chiave.pc || c.nome} <span className="mono faint">{c.percorso}</span>
                <small>
                  {quando(c.data)}, {PROGRAMMA[c.origine]}
                  {c.chiave.totale && `, ${c.chiave.totale}`}
                </small>
              </span>
              <Distintivo di={STATI[c.chiave.stato]} />
            </label>
          ))}
          {!info.copie.length && <p className="muted">Collega la penna o il disco con la copia: comparirà qui da sola in pochi secondi.</p>}
        </fieldset>
      ) : (
        !snap.erroreCopie && (
          <p className="muted trasf-attesa">
            <HexLoader size={18} /> Cerco le copie sulle unità collegate…
          </p>
        )
      )}
      {errore && <Allarme>{errore}</Allarme>}
      <div className="trasf-fondo">
        <span className="muted" role="status">
          {snap.attesa && 'Leggo la copia…'}
        </span>
        <Avanti s={s} pronto={!!snap.copia && !snap.attesa && !!info?.stessoUtente} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- 2. Abbina

function Abbina({ s, snap, errore, dopo }: Passo) {
  const id = useId();
  const { info, lettura: l, scelte } = snap;
  if (!l) return null;
  return (
    <section className="card trasf-lavoro">
      <Testa snap={snap} dopo={dopo} titolo={`Quali file vanno a ${info?.utente}?`}>
        <p className="muted">È l'utente di Windows di questo PC: i file vanno nelle sue cartelle.</p>
      </Testa>
      {l.avvisi.map((a) => (
        <Attenzione key={a}>{a}</Attenzione>
      ))}
      {l.profili.length > 0 ? (
        <fieldset className="invt-scelte">
          <legend>Profilo del PC vecchio</legend>
          {l.profili.map((p) => (
            <label key={p.nome} className="invt-scelta">
              <input type="radio" name={id} value={p.nome} checked={p.nome === scelte.profilo} onChange={() => s.imposta({ profilo: p.nome })} />
              <span>
                {p.nome} <small>{quantita(p)}</small>
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p>In questa copia non ci sono le cartelle di un utente.</p>
      )}
      {l.radici.length > 0 && (
        <fieldset className="invt-scelte">
          <legend>Cartelle fuori dal profilo</legend>
          {l.radici.map((r, i) => {
            const nota = l.suggerite.assegnate[r.radice];
            const dove = scelte.inOriginale.includes(r.radice) ? 'originale' : (scelte.assegnate[r.radice] ?? '');
            return (
              <div key={r.radice} className="trasf-radice">
                <label htmlFor={`${id}-${i}`}>
                  {r.radice} <small>{quantita(r)}</small>
                </label>
                <select id={`${id}-${i}`} className="field" value={dove} onChange={(e) => s.assegna(r.radice, e.target.value as typeof dove)}>
                  <option value="">In Dati dal PC vecchio</option>
                  {Object.entries(NOTE).map(([k, n]) => (
                    <option key={k} value={k}>
                      In {n}
                    </option>
                  ))}
                  {r.puoTornare && <option value="originale">Al suo posto ({r.radice})</option>}
                </select>
                {nota && !dove && (
                  <p>
                    Era la cartella {NOTE[nota]}?{' '}
                    <button
                      className="btn small"
                      onClick={() => {
                        s.assegna(r.radice, nota);
                        document.getElementById(`${id}-${i}`)?.focus(); // il pulsante sparisce
                      }}
                    >
                      Sì, rimetti in {NOTE[nota]}
                    </button>
                  </p>
                )}
              </div>
            );
          })}
        </fieldset>
      )}
      {errore && <Allarme>{errore}</Allarme>}
      <div className="trasf-fondo">
        <span />
        <Indietro s={s} snap={snap} />
        <Avanti s={s} pronto={!l.profili.length || !!scelte.profilo} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- 3. Controlla

const DOMANDE = { onedrive: 'su OneDrive', server: 'sul server' };

function Controlla({ s, snap, agente, errore, dopo }: Passo) {
  const { piano: p, attesa, scelte } = snap;
  return (
    <>
      <section className="card trasf-lavoro">
        <Testa snap={snap} dopo={dopo} titolo="Controlla prima di partire" />
        {p?.avvisi.map((a) => (
          <Attenzione key={a}>{a}</Attenzione>
        ))}
        {!p && !errore && (
          <p className="muted trasf-attesa">
            <HexLoader size={18} /> Guardo che cosa c'è già su questo PC…
          </p>
        )}
      </section>
      <div className="trasf-scelta">
        {p && <Dove p={p} />}
        <div className="trasf-destra">
          {p && p.oneDrive.file > 0 && (
            <Domanda titolo="Alcune cartelle di questo PC stanno in OneDrive: dove rimetto i loro file?" quanti={p.oneDrive} valore={scelte.oneDrive} onScelta={(oneDrive) => s.imposta({ oneDrive })} voci={{ onedrive: 'Rimetti nelle cartelle di OneDrive (verranno caricate)', dati: 'Rimetti in Dati dal PC vecchio' }} />
          )}
          {p && p.server.file > 0 && (
            <Domanda titolo="Alcune cartelle di questo PC stanno su un server: dove rimetto i loro file?" quanti={p.server} valore={scelte.server} onScelta={(server) => s.imposta({ server })} voci={{ server: 'Rimetti nelle cartelle del server', dati: 'Rimetti in Dati dal PC vecchio' }} />
          )}
          <Opzioni s={s} scelte={scelte} />
          <div className="card trasf-avvia">
            {errore && <Allarme>{errore}</Allarme>}
            {!errore && p?.domande.map((d) => (
              <Attenzione key={d}>Prima rispondi alla domanda {DOMANDE[d]}.</Attenzione>
            ))}
            {!p && !attesa ? (
              <button className="btn" onClick={s.avanti}>
                <RotateCw size={16} aria-hidden /> Riprova
              </button>
            ) : (
              p && attesa === 'anteprima' && (
                <p className="muted trasf-attesa" role="status">
                  <HexLoader size={16} /> Rifaccio i conti…
                </p>
              )
            )}
            <div className="trasf-azioni">
              <Indietro s={s} snap={snap} />
              <button className="btn primary" onClick={s.avvia} disabled={!agente || !p?.riepiloghi.some(daFare) || !!attesa || p.domande.length > 0}>
                {attesa === 'avvio' ? <HexLoader size={16} /> : <FolderInput size={16} aria-hidden />} Avvia il ritorno
              </button>
            </div>
          </div>
        </div>
      </div>
      {snap.chiede && p && (
        <Modale titolo="Lo spazio non basta" icona={<TriangleAlert size={20} aria-hidden />} onChiudi={s.annullaAvvio} clicFuori={false}>
          {dischi(p.riepiloghi)
            .filter((d) => !d.basta)
            .map((d) => (
              <p key={d.nome}>{spazio(d)}</p>
            ))}
          <p>
            Continuando rimetto i file che ci stanno e lascio libero almeno 1 GB. Gli altri restano nella copia: sono nel rapporto, e dopo aver liberato spazio
            basta rifare il ritorno.
          </p>
          <div className="speed-dialog-actions">
            <button className="btn primary" onClick={s.annullaAvvio}>
              Annulla
            </button>
            <button className="btn" onClick={s.avvia}>
              Continua lo stesso
            </button>
          </div>
        </Modale>
      )}
    </>
  );
}

/** Ha dei file da rimettere, o già rimessi. */
const daFare = (r: Riepilogo) => r.file > 0 || r.presenti > 0;

/** Quello che va su ogni disco di questo PC, o su ogni server. */
function dischi(rr: Riepilogo[]) {
  const m = new Map<string, Quanti & Pick<Riepilogo, 'libero' | 'margine' | 'basta'> & { nome: string }>();
  for (const r of rr) {
    const nome = r.dest.match(/^(?:[a-z]:|\\\\[^\\]+\\[^\\]+)/i)?.[0] ?? r.dest;
    const d = m.get(nome.toLowerCase());
    m.set(nome.toLowerCase(), { ...r, nome, file: r.file + (d?.file ?? 0), byte: r.byte + (d?.byte ?? 0) });
  }
  return [...m.values()];
}

const spazio = (d: ReturnType<typeof dischi>[number]) =>
  d.basta
    ? `Su ${d.nome} ${sizeText(d.byte)} da scrivere${d.libero ? `, ${sizeText(d.libero)} liberi` : ''}`
    : `Su ${d.nome} non c'è abbastanza spazio: ${sizeText(d.byte)} da scrivere, ${sizeText(d.libero)} liberi, e ${sizeText(d.margine)} vanno lasciati a Windows.`;

function Dove({ p }: { p: PianoRitorno }) {
  const altre = (r: Riepilogo) =>
    [
      r.presenti > 0 && conta(r.presenti, 'già presente', 'già presenti'),
      r.conflitti > 0 && `${thousands(r.conflitti)} accanto a un file diverso`,
      r.nomiCorretti > 0 && conta(r.nomiCorretti, 'nome corretto', 'nomi corretti'),
      r.lunghi > 0 && conta(r.lunghi, 'percorso lungo', 'percorsi lunghi'),
    ].filter(Boolean);
  const righe = p.riepiloghi.filter(daFare);
  return (
    <section className="card">
      <h3>Dove finiscono i file</h3>
      <p className="muted">I file che ci sono già restano come sono: quelli diversi arrivano accanto, con «(dal PC vecchio)» nel nome.</p>
      <ul className="trasf-dove">
        {righe.map((r) => (
          <li key={r.dest}>
            <b>{r.dest}</b> <span>{quantita(r)}</span>
            {altre(r).length > 0 && <small> {altre(r).join(', ')}</small>}
          </li>
        ))}
        {!righe.length && <li>Con queste scelte non c'è niente da rimettere.</li>}
      </ul>
      <div className="trasf-totale">
        {dischi(righe).map((d) => (
          <span key={d.nome} className={d.basta ? undefined : 'c-warn'}>
            {!d.basta && <SevIcon sev="warn" size={15} />} {spazio(d)}
          </span>
        ))}
      </div>
      {p.esempi.length > 0 && (
        <details className="smart-box">
          <summary>
            Nomi che cambiano: {p.esempi.length}
            {p.esempi.length === 200 && ' o più'}
          </summary>
          <ul className="trasf-nomi">
            {p.esempi.map((x) => (
              <li key={x.rel}>
                <span className="mono">{x.rel}</span> diventa <span className="mono">{x.dest}</span> ({x.nota})
              </li>
            ))}
          </ul>
        </details>
      )}
      {p.esclusi.length > 0 && (
        <>
          <h4>Restano nella copia</h4>
          <ul className="trasf-nomi trasf-esclusi">
            {p.esclusi.map((x) => (
              <li key={x.regola}>
                {x.regola}: {quantita(x)}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Domanda<V extends string>({ titolo, quanti, valore, voci, onScelta }: { titolo: string; quanti: Quanti; /** "" finché non si è scelto. */ valore: V | ''; voci: Record<V, string>; onScelta: (v: V) => void }) {
  const nome = useId();
  return (
    <section className="card">
      <fieldset className="invt-scelte">
        <legend>{titolo}</legend>
        <p className="muted">Sono {quantita(quanti)}.</p>
        {(Object.keys(voci) as V[]).map((v) => (
          <label key={v} className="invt-scelta">
            <input type="radio" name={nome} value={v} checked={v === valore} onChange={() => onScelta(v)} />
            <span>{voci[v]}</span>
          </label>
        ))}
      </fieldset>
    </section>
  );
}

const OPZIONI: [keyof ScelteRitorno & ('vecchiaOneDrive' | 'appData' | 'nascostiSistema' | 'rileggi' | 'zona'), string, string][] = [
  ['vecchiaOneDrive', 'Metti da parte anche la vecchia cartella OneDrive', 'Di solito non serve: gli stessi file si ritrovano accedendo a OneDrive con lo stesso account.'],
  ['appData', 'Metti da parte anche AppData', 'I dati dei programmi, solo da consultare. Le password salvate non funzionano su un altro PC.'],
  ['nascostiSistema', 'Rimetti anche i file nascosti e di sistema', 'Li usa solo Windows: di solito non servono.'],
  ['rileggi', 'Rileggi i file scritti', 'Ogni file si rilegge dal disco di questo PC e si confronta. Più sicuro, ma più lento.'],
  ['zona', 'Rimetti il contrassegno «scaricato da Internet»', 'Windows continua a chiedere conferma prima di aprire i file scaricati.'],
];

function Opzioni({ s, scelte }: { s: SceltaRitorno; scelte: ScelteRitorno }) {
  return (
    <section className="card">
      <h3>Opzioni</h3>
      <div className="invt-scelte">
        {OPZIONI.map(([k, voce, spiega]) => (
          <label key={k} className="invt-scelta">
            <input type="checkbox" checked={scelte[k]} onChange={(e) => s.imposta({ [k]: e.target.checked })} />
            <span>
              {voce}
              <small>{spiega}</small>
            </span>
          </label>
        ))}
      </div>
      <Parallelo etichetta="File piccoli rimessi in parallelo" valore={scelte.parallelo} onScelta={(parallelo) => s.imposta({ parallelo })}>
        In automatico Polaris ne scrive 4 alla volta, oppure 2 se il disco della copia è meccanico. I file grandi vanno sempre uno alla volta.
      </Parallelo>
    </section>
  );
}

// ---------------------------------------------------------------- 4. Ritorno

function InCorso({ t, stato }: { t: Trasferimento; stato: StatoRitorno }) {
  const titolo = useTitolo();
  const { interrompe } = useIstantaneaTrasferimento(t);
  const a = stato.avanzamento;
  const cosa = a ? 'Ritorno in corso…' : 'Controllo: rileggo la copia e le cartelle di questo PC…';
  return (
    <section className="card trasf-lavoro">
      <Passi nomi={PASSI} ora={3} etichetta="Passi del ritorno" />
      <h3 ref={titolo} tabIndex={-1} role="status">
        {interrompe ? 'Interrompo il ritorno…' : cosa}
      </h3>
      {a && (
        <p>
          {thousands(a.file)} di {thousands(a.fileTotali)} file, {sizeText(a.byte)} di {sizeText(a.byteTotali)}
        </p>
      )}
      <Barra a={a} etichetta={cosa} />
      {a && <p className="trasf-corrente mono faint">{a.corrente || '…'}</p>}
      <div className="trasf-fondo">
        <span className="muted">Non staccare l'unità con la copia.</span>
        <Interrompi t={t} titolo="Interrompere il ritorno?" continua="Continua il ritorno">
          I file già rimessi restano dove sono. Rifacendo il ritorno si saltano.
        </Interrompi>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- 5. Rapporto

const ESITI: Record<EsitoRitorno['testo'], [Severity, string]> = {
  COMPLETATO: ['ok', 'Ritorno completato'],
  'COMPLETATO CON ERRORI': ['warn', 'Ritorno completato, con errori'],
  INTERROTTO: ['crit', 'Ritorno interrotto'],
};
const CONTI: [keyof EsitoRitorno['conteggi'], string][] = [
  ['creato', 'rimessi'],
  ['rinominato', 'rimessi accanto a un file diverso'],
  ['presente', 'già presenti, saltati'],
  ['rovinato', 'rovinati sulla penna'],
  ['errore', 'non riusciti'],
  ['interrotto', 'non fatti'],
  ['escluso', 'lasciati nella copia'],
];

function Finito({ s, esito: e, errore }: { s: SceltaRitorno; esito: EsitoRitorno; errore?: string }) {
  const { apri, finestra } = useApri();
  const titolo = useTitolo();
  const [sev, parole] = ESITI[e.testo];
  const bene = e.testo === 'COMPLETATO';
  return (
    <section className="card trasf-lavoro">
      <Passi nomi={PASSI} ora={4} etichetta="Passi del ritorno" gira={false} />
      <h3 ref={titolo} tabIndex={-1} className="trasf-esito">
        <SevIcon sev={sev} size={22} className={`c-${sev}`} /> {parole}
      </h3>
      {errore && <Allarme>{errore}</Allarme>}
      {e.avvisi.map((a) => (
        <Attenzione key={a}>{a}</Attenzione>
      ))}
      <div className="trasf-azioni">
        {!bene && (
          <button className="btn primary" onClick={s.rifai}>
            <RotateCw size={16} aria-hidden /> Rifai il ritorno
          </button>
        )}
        {e.dati && (
          <button className={`btn${bene ? ' primary' : ''}`} onClick={() => apri('dati')}>
            <FolderOpen size={16} aria-hidden /> Apri Dati dal PC vecchio
          </button>
        )}
        {e.rapporto && (
          <button className="btn" onClick={() => apri('rapporto-ritorno')}>
            <FileText size={16} aria-hidden /> Apri il rapporto
          </button>
        )}
        <button className="btn" onClick={s.nuovo}>
          <FolderInput size={16} aria-hidden /> Nuovo ritorno
        </button>
      </div>
      <div className="stats">
        {CONTI.map(([k, voce]) => {
          const n = e.conteggi[k] ?? 0;
          return (k === 'creato' || n > 0) && <Stat key={k} k={voce} v={thousands(n)} sev={k === 'errore' ? 'crit' : k === 'rovinato' ? 'warn' : undefined} />;
        })}
      </div>
      <p className="muted">Prima di staccare l'unità con la copia: chiudi Polaris e usa «Rimozione sicura dell'hardware» di Windows.</p>
      {e.gruppi.map((g, i) => (
        <Problemi key={g.causa.id} g={g} aperto={i === 0 || e.gruppi.length <= 3} elenco="File interessati" />
      ))}
      {finestra}
    </section>
  );
}
