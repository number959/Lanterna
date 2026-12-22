import { BookOpenText, CloudUpload, FileText, FolderOpen, List, LogIn, LogOut, RotateCw } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { thousands } from '../../engine/fmt';
import { sizeText } from '../../engine/space';
import type { Severity } from '../../engine/types';
import { guideById } from '../../guides';
import { HexLoader } from '../anim';
import { SevIcon, Stat, useOpenGuide } from '../components';
import { BlockView } from '../guides';
import { Modale } from '../modale';
import { duration } from '../views';
import { Allarme, Attenzione, Barra, DatiCopia, Distintivo, Interrompi, Nota, Passi, quando, Rifiuto, STATI, useApri, useTitolo } from './comuni';
import { megaDi } from './scelte-mega';
import type { IstantaneaMega, SceltaMega } from './scelte-mega';
import { useIstantaneaTrasferimento } from './stato';
import type { Trasferimento } from './stato';
import type { Copia, CopiaMega, EsitoMega, InfoMega, SpazioMega, StatoMega } from './tipi';

// Scheda «MEGA»: l'accesso all'account, la copia da mandare, il caricamento e com'è finito.

/** Come dire l'ultimo caricamento di una copia, mai solo con il colore. */
const SU_MEGA: Record<CopiaMega['stato'], [Severity, string]> = {
  ok: ['ok', 'su MEGA'],
  note: ['info', 'su MEGA, con note'],
  errori: ['warn', 'su MEGA in parte'],
  interrotta: ['crit', 'caricamento interrotto'],
  bloccato: ['crit', 'caricamento non avviato'],
  sconosciuto: ['unknown', 'caricamento: esito non noto'],
};

/** La guida in una finestra, come nel vecchio Vega: si legge anche mentre Polaris analizza, e l'email già scritta resta. */
function Guida({ children }: { children: ReactNode }) {
  const [aperta, setAperta] = useState(false);
  const vai = useOpenGuide();
  const chiudi = () => setAperta(false);
  return (
    <>
      <button type="button" className="link-btn" onClick={() => setAperta(true)}>
        <BookOpenText size={15} aria-hidden /> {children}
      </button>
      {aperta && (
        <Modale titolo="Come funziona il caricamento su MEGA" icona={<BookOpenText size={20} aria-hidden />} onChiudi={chiudi} className="trasf-guida">
          <div className="prose">
            {guideById('trasferimento-mega')!.blocks.map((b, i) => (
              <BlockView
                key={i}
                b={b}
                onOpen={(id) => {
                  chiudi();
                  vai?.(id);
                }}
              />
            ))}
          </div>
          <div className="speed-dialog-actions">
            <button className="btn primary" onClick={chiudi}>
              Ho capito
            </button>
          </div>
        </Modale>
      )}
    </>
  );
}

const nomeCartella = (percorso: string) => percorso.slice(percorso.lastIndexOf('\\') + 1);
const suMega = (dove: string) => ['Cloud Drive', ...dove.split('/')].join(' › ');
const liberi = ({ usato, totale }: SpazioMega) => sizeText(totale - usato);

export function SchedaMega({ t, agente }: { t: Trasferimento; agente: boolean }) {
  const { info } = useIstantaneaTrasferimento(t);
  const lavoro = info?.lavoro?.tipo === 'mega' ? info.lavoro : null;
  return lavoro?.inCorso ? <InCorso t={t} stato={lavoro.stato} /> : <Ferma s={megaDi(t, agente)} agente={agente} finito={lavoro?.stato} />;
}

/** Senza un caricamento in corso: com'è finito l'ultimo, l'accesso o le copie. */
function Ferma({ s, agente, finito }: { s: SceltaMega; agente: boolean; finito?: StatoMega }) {
  const snap = useSyncExternalStore(s.ascolta, s.leggi, s.leggi);
  useEffect(() => s.segui(), [s]);
  const { info, errore, problema } = snap;
  const prima = useRef(false);
  useEffect(() => {
    prima.current = !!info;
  });
  /** Al posto di un'altra schermata, non dell'attesa iniziale. */
  const dopo = prima.current || !!finito || !!snap.copia;
  const stato = snap.nascosto ? undefined : finito;
  return (
    <>
      {errore && <Allarme>{errore}</Allarme>}
      {stato?.esito ? (
        <Finito s={s} snap={snap} stato={stato} esito={stato.esito} />
      ) : info?.accesso ? (
        <Collegato s={s} snap={snap} info={info} agente={agente} dopo={dopo} />
      ) : info ? (
        <Accesso s={s} snap={snap} info={info} dopo={dopo} />
      ) : (
        !errore && (
          <p className="muted trasf-attesa">
            <HexLoader size={18} /> Controllo il collegamento con MEGA…
          </p>
        )
      )}
      {problema && <Rifiuto {...problema} onChiudi={s.chiudiProblema} />}
    </>
  );
}

// ---------------------------------------------------------------- Accesso

interface Vista {
  s: SceltaMega;
  snap: IstantaneaMega;
  info: InfoMega;
  agente: boolean;
  dopo: boolean;
}

function Accesso({ s, snap, info, dopo }: Omit<Vista, 'agente'>) {
  const id = useId();
  const primo = useTitolo<HTMLInputElement>(dopo);
  const [email, setEmail] = useState(snap.email);
  const [password, setPassword] = useState('');
  const [codice, setCodice] = useState('');
  const [vede, setVede] = useState(false);
  const { entra, attesa } = snap;

  // Dopo un accesso non riuscito si riparte dal campo da riempire: il primo vuoto o sbagliato, altrimenti quello svuotato.
  const modulo = useRef<HTMLFormElement>(null);
  const campoPassword = useRef<HTMLInputElement>(null);
  const campoCodice = useRef<HTMLInputElement>(null);
  const entrava = useRef(false);
  useEffect(() => {
    if (entrava.current && !entra) (modulo.current?.querySelector<HTMLInputElement>('input:invalid') ?? campoCodice.current ?? campoPassword.current)?.focus();
    entrava.current = entra;
  }, [entra]);

  const invia = async (e: FormEvent) => {
    e.preventDefault();
    setVede(false);
    const tieni = await s.accedi({ email, password, codice: snap.codice && codice });
    setCodice('');
    if (!tieni) setPassword('');
  };
  // Nessun campo si ricorda da solo; e il correttore, con la password mostrata, potrebbe mandarla fuori dal PC.
  const campo = { className: 'field', autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, required: true, disabled: entra };
  return (
    <div className="trasf-scelta">
      <form className="card trasf-accesso" autoComplete="off" noValidate ref={modulo} onSubmit={invia}>
        <h3>Accedi a MEGA</h3>
        <p className="muted">L'account su cui mandare una copia già fatta sulla penna.</p>
        <label htmlFor={`${id}e`}>Email dell'account</label>
        <input {...campo} id={`${id}e`} ref={primo} type="email" placeholder="nome@esempio.it" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor={`${id}p`}>Password</label>
        <div className="trasf-password">
          <input {...campo} id={`${id}p`} ref={campoPassword} type={vede ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="button" className="btn" aria-label={`${vede ? 'Nascondi' : 'Mostra'} la password`} onClick={() => setVede(!vede)} disabled={entra}>
            {vede ? 'Nascondi' : 'Mostra'}
          </button>
        </div>
        {snap.codice && (
          <>
            <label htmlFor={`${id}c`}>Codice a 6 cifre dell'app di autenticazione</label>
            <input {...campo} id={`${id}c`} ref={campoCodice} inputMode="numeric" maxLength={7} placeholder="000000" value={codice} onChange={(e) => setCodice(e.target.value)} />
          </>
        )}
        {snap.rifiuto && (snap.codice === 'chiesto' ? <Nota>{snap.rifiuto}</Nota> : <Allarme>{snap.rifiuto}</Allarme>)}
        <div className="trasf-azioni">
          <button type="submit" className="btn primary" disabled={entra || attesa > 0}>
            {entra ? <HexLoader size={16} /> : <LogIn size={16} aria-hidden />} {entra ? 'Accesso in corso…' : attesa ? `Riprova tra ${attesa} s` : 'Accedi'}
          </button>
          {entra && (
            <button type="button" className="btn" autoFocus onClick={s.annulla}>
              Annulla
            </button>
          )}
        </div>
        {entra && (
          <p className="muted" role="status">
            {info.messaggio || 'Mi collego a MEGA…'}
          </p>
        )}
        {snap.copia && (
          <p>
            Dopo l'accesso ti chiedo conferma e carico la copia <b>{nomeCartella(snap.copia)}</b>.
          </p>
        )}
        <p className="faint">La password serve solo a entrare: Polaris non la scrive né sulla penna né sul PC, e quando lo chiudi esce da MEGA.</p>
      </form>
      <section className="card">
        <h3>Prima di accedere</h3>
        <ul className="trasf-punti">
          <li>
            I file partono dal PC <b>già cifrati</b> con la chiave dell'account, come quelli caricati dai programmi di MEGA.
          </li>
          <li>
            Finiscono in <b>Cloud Drive › STARNET Vega › nome della copia</b>. Il resto dell'account non viene toccato e Polaris su MEGA non cancella nulla.
          </li>
          <li>
            Conviene un <b>account MEGA dedicato alle copie</b>, con la verifica in due passaggi: la password viene scritta su PC che non sono tuoi.
          </li>
          <li>Copie con dati di pazienti o di altre persone vanno solo su un account che l'organizzazione è autorizzata a usare per quei dati.</li>
        </ul>
        <Guida>Come funziona il caricamento</Guida>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Le copie da mandare

function Collegato({ s, snap, info, agente, dopo }: Vista) {
  const titolo = useTitolo(dopo);
  const { apri, finestra } = useApri();
  const { spazio, copie } = info;
  const scelta = copie.find((c) => c.percorso === snap.copia);
  return (
    <>
      <section className="card trasf-account">
        <p>
          Collegato a MEGA come <b>{info.email}</b>
        </p>
        {spazio.totale > 0 && (
          <div>
            <span className="meter" aria-hidden title="In azzurro lo spazio già occupato sull'account">
              <i style={{ transform: `scaleX(${spazio.usato / spazio.totale})` }} />
            </span>
            <b>{liberi(spazio)}</b> liberi su {sizeText(spazio.totale)}
          </div>
        )}
        <button className="btn" onClick={s.esci} disabled={!agente || snap.occupato}>
          <LogOut size={16} aria-hidden /> Esci da MEGA
        </button>
      </section>
      <section className="card trasf-copie">
        <div className="card-head">
          <h3 ref={titolo} tabIndex={-1}>
            Scegli la copia da caricare
          </h3>
          <span className="spacer" />
          <Guida>Come funziona</Guida>
        </div>
        {copie.length ? (
          <>
            <p className="muted">Le copie presenti sulle unità collegate. Su MEGA ognuna va in una cartella sua, dentro STARNET Vega.</p>
            <ul>
              {copie.map((c) => {
                const fatta = c.mega?.stato === 'ok' || c.mega?.stato === 'note';
                return (
                  <li key={c.percorso}>
                    <div>
                      <DatiCopia c={c} />
                      <div className="trasf-stati">
                        <Distintivo di={STATI[c.chiave.stato]} />
                        {c.mega && <Distintivo di={SU_MEGA[c.mega.stato]} />}
                        <span>{!c.mega ? 'Non ancora caricata' : c.mega.quando && `il ${c.mega.quando}, su ${c.mega.account}`}</span>
                      </div>
                    </div>
                    <div className="trasf-azioni">
                      {c.mega && (
                        <button className="btn small" onClick={() => apri('rapporto-mega', c.percorso)} disabled={!agente} title="Il rapporto dell'ultimo caricamento">
                          <FileText size={15} aria-hidden /> Rapporto
                        </button>
                      )}
                      <button className={`btn small${fatta ? '' : ' primary'}`} onClick={() => s.scegli(c.percorso)}>
                        <CloudUpload size={15} aria-hidden /> {fatta ? 'Aggiorna su MEGA' : c.mega ? 'Riprendi' : 'Carica su MEGA'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="muted">Sulle unità collegate non ci sono copie. Fanne una dalla scheda «Copia dal PC vecchio», poi torna qui.</p>
        )}
      </section>
      {scelta && <Conferma s={s} c={scelta} info={info} spento={!agente || snap.occupato} />}
      {finestra}
    </>
  );
}

function Conferma({ s, c, info, spento }: { s: SceltaMega; c: Copia; info: InfoMega; spento: boolean }) {
  const { stato, pc, totale } = c.chiave;
  const monca = stato === 'incompleta' || stato === 'interrotta' || stato === 'avvisi';
  // Il vecchio SalvaDati metteva le copie in un'altra cartella: sullo stesso account si continua lì.
  const vecchia = c.mega?.account === info.email && c.mega.dove.startsWith('SalvaDati/') && c.mega.dove;
  return (
    <Modale titolo="Caricare questa copia su MEGA?" icona={<CloudUpload size={20} aria-hidden />} onChiudi={() => s.scegli('')}>
      <p>
        <b>{pc || c.nome}</b>, copia del {quando(c.data)}
        {totale && ` (${totale})`}
      </p>
      <ul className="trasf-punti">
        <li>
          Account: <b>{info.email}</b>
          {info.spazio.totale > 0 && ` (${liberi(info.spazio)} liberi)`}
        </li>
        <li>
          {vecchia ? (
            <>
              Su MEGA l'ultima volta è andata in <b>{suMega(vecchia)}</b>: se quella cartella c'è ancora, continuo lì.
            </>
          ) : (
            <>
              Su MEGA va in <b>{suMega(`STARNET Vega/${c.nome}`)}</b>.
            </>
          )}
        </li>
        <li>Prima di caricare controllo lo spazio e faccio una prova di andata e ritorno con un file piccolo. I file già presenti su MEGA non vengono rispediti.</li>
        <li>Tieni la penna collegata e il PC acceso: i file piccoli sono lenti da caricare, perché MEGA li conferma uno per uno.</li>
      </ul>
      {monca && (
        <Attenzione>
          <b>Questa copia non è completa.</b> Il suo rapporto dice «{STATI[stato][1]}»: su MEGA arriverà quello che c'è sulla penna, non di più.
        </Attenzione>
      )}
      <div className="speed-dialog-actions">
        <button className="btn" onClick={() => s.scegli('')}>
          Annulla
        </button>
        <button className="btn primary" onClick={s.carica} disabled={spento}>
          <CloudUpload size={16} aria-hidden /> Carica su MEGA
        </button>
      </div>
    </Modale>
  );
}

// ---------------------------------------------------------------- In corso

/** Per ogni fase: il passo, il titolo e che cosa vuol dire. Mentre si conta, al posto della spiegazione ci sono i numeri. */
const FASI: Record<Exclude<StatoMega['fase'], 'finita'>, [number, string, string]> = {
  analisi: [0, 'Analisi: confronto la copia con quello che c\'è su MEGA…', 'In questa fase non viene modificato nulla.'],
  prova: [1, 'Prova di andata e ritorno…', 'Mando su MEGA un file piccolo, lo riprendo e lo confronto. Se non torna identico non carico nulla.'],
  cartelle: [2, 'Creo le cartelle su MEGA…', 'I file partono appena pronte le cartelle.'],
  caricamento: [2, 'Caricamento in corso…', ''],
  controllo: [3, 'Controllo finale…', 'Verifico che ogni file risulti su MEGA con la sua dimensione, poi ne riscarico alcuni e li confronto con l\'originale.'],
};

function InCorso({ t, stato }: { t: Trasferimento; stato: StatoMega }) {
  const titolo = useTitolo();
  const { interrompe } = useIstantaneaTrasferimento(t);
  const { avanzamento: a, messaggio } = stato;
  const fase = stato.fase === 'finita' ? 'controllo' : stato.fase;
  const [ora, nome, spiega] = FASI[fase];
  const conta = fase === 'caricamento' ? a : undefined;
  return (
    <section className="card trasf-lavoro">
      <Passi nomi={['Analisi', 'Prova', 'Caricamento', 'Controllo']} ora={ora} etichetta="Fasi del caricamento" />
      <h3 ref={titolo} tabIndex={-1} role="status">
        {interrompe ? 'Interrompo il caricamento…' : nome}
      </h3>
      <p>
        {conta
          ? `${thousands(conta.file)} di ${thousands(conta.fileTotali)} file, ${sizeText(conta.byte)} di ${sizeText(conta.byteTotali)}`
          : fase === 'cartelle' && a
            ? `${thousands(a.file)} di ${thousands(a.fileTotali)} cartelle`
            : spiega}
      </p>
      <Barra a={conta} etichetta={nome} />
      {conta && <p className="trasf-corrente mono faint">{conta.corrente || '…'}</p>}
      {messaggio && <Attenzione>{messaggio}</Attenzione>}
      <div className="trasf-fondo">
        <span className="muted">
          Su MEGA: <b>{suMega(stato.dove)}</b>. Tieni la penna collegata e il PC acceso.
        </span>
        <Interrompi t={t} titolo="Interrompere il caricamento?" continua="Continua a caricare">
          Quello che è già arrivato resta su MEGA. Potrai riprendere dopo: Polaris caricherà solo quello che manca.
        </Interrompi>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Com'è finito

const ESITI: Record<EsitoMega['testo'], [Severity, /** Per rifarlo. */ string]> = {
  COMPLETATO: ['ok', ''],
  'COMPLETATO (con note)': ['info', ''],
  'COMPLETATO CON ERRORI': ['warn', 'Riprova'],
  INTERROTTO: ['crit', 'Riprendi il caricamento'],
  'NON AVVIATO': ['warn', 'Riprova'],
};
const MALE = /^(NON |non riuscita|non completata)|non risulta/;

function Voci({ voci }: { voci: [string, ReactNode][] }) {
  return (
    <dl className="kv trasf-voci">
      {voci.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Finito({ s, snap, stato, esito: e }: { s: SceltaMega; snap: IstantaneaMega; stato: StatoMega; esito: EsitoMega }) {
  const { apri, finestra } = useApri();
  const titolo = useTitolo();
  const [sev, rifai] = ESITI[e.testo];
  const fuori = snap.info && !snap.info.accesso;
  const problemi = e.problemi.length + e.altriProblemi;
  const controllo = (testo: string) =>
    MALE.test(testo) ? (
      <>
        <SevIcon sev="crit" size={15} className="c-crit" /> {testo}
      </>
    ) : (
      testo || 'non fatto'
    );
  return (
    <section className="card trasf-lavoro">
      <h3 ref={titolo} tabIndex={-1} className="trasf-esito">
        <SevIcon sev={sev} size={22} className={`c-${sev}`} /> {e.titolo}
      </h3>
      {e.sotto && <p>{e.sotto}</p>}
      {stato.errore && <Allarme>{stato.errore}</Allarme>}
      <div className="trasf-azioni">
        {rifai && (
          <button className="btn primary" onClick={() => s.riprova(stato.cartella)} disabled={snap.occupato}>
            {snap.occupato ? <HexLoader size={16} /> : fuori ? <LogIn size={16} aria-hidden /> : <RotateCw size={16} aria-hidden />} {fuori ? 'Accedi di nuovo e riprendi' : rifai}
          </button>
        )}
        {e.rapporto && (
          <button className="btn" onClick={() => apri('rapporto-mega', stato.cartella)}>
            <FileText size={16} aria-hidden /> Apri il rapporto del caricamento
          </button>
        )}
        <button className="btn" onClick={() => apri('copia', stato.cartella)}>
          <FolderOpen size={16} aria-hidden /> Apri la cartella della copia
        </button>
        <button className={`btn${rifai ? '' : ' primary'}`} onClick={() => s.scegli('')}>
          <List size={16} aria-hidden /> Torna alle copie
        </button>
      </div>
      <div className="stats">
        <Stat k="file nella copia" v={thousands(e.copia.file)} />
        <Stat k="caricati adesso" v={thousands(e.caricati.file)} />
        <Stat k="già presenti su MEGA" v={thousands(e.giaPresenti.file)} />
        <Stat k="non caricati" v={thousands(e.nonCaricati.file)} sev={e.nonCaricati.file ? 'crit' : undefined} />
        <Stat k="cartelle create su MEGA" v={thousands(e.cartelle)} />
        {e.rinominati > 0 && <Stat k="versioni precedenti rinominate" v={thousands(e.rinominati)} />}
      </div>
      {problemi > 0 ? (
        <details className="smart-box" open>
          <summary>
            <SevIcon sev="warn" size={17} className="c-warn" />
            <span>
              {e.testo === 'INTERROTTO' ? 'Problemi incontrati prima dell\'interruzione' : 'Che cosa è rimasto fuori'} <span className="faint">{problemi === 1 ? '1 voce' : `${thousands(problemi)} voci`}</span>
            </span>
          </summary>
          <div className="trasf-problema">
            {e.testo === 'COMPLETATO CON ERRORI' && <p>«Riprova» ritenta solo questi file: quelli già arrivati non vengono rispediti.</p>}
            <ul className="trasf-fuori">
              {e.problemi.map((p) => (
                <li key={p.percorso + p.motivo}>
                  <span className="mono">{p.percorso}</span>
                  <small>{p.motivo}</small>
                </li>
              ))}
            </ul>
            {e.altriProblemi > 0 && <p className="faint">Gli altri {thousands(e.altriProblemi)} sono nel rapporto del caricamento.</p>}
          </div>
        </details>
      ) : (
        !rifai && <p>Nessun problema: tutti i file della copia risultano su MEGA.</p>
      )}
      {e.note.map((n) => (
        <div key={n} className="notice">
          <SevIcon sev="info" size={18} />
          <span>{n}</span>
        </div>
      ))}
      <h4>Controlli fatti</h4>
      <Voci voci={[['Prova di andata e ritorno', controllo(e.prova)], ['Controllo finale', controllo(e.controllo)], ['Verifica a campione', controllo(e.campione)]]} />
      <h4>Da sapere</h4>
      <ul className="trasf-punti">
        <li>Su MEGA i file portano la data del caricamento: la data originale resta nella copia sulla penna.</li>
        <li>
          Nel conto ci sono anche i file che Polaris tiene nella copia: il rapporto, l'elenco dei problemi e, se c'è, il file delle impronte SHA-256, che serve a controllare i file dopo averli
          riscaricati.
        </li>
        <li>Per riavere i file basta entrare su mega.nz, o usare un programma di MEGA, con lo stesso account.</li>
      </ul>
      <h4>Il caricamento</h4>
      <Voci
        voci={[
          ['Account', stato.account],
          ['Su MEGA', suMega(stato.dove)],
          ['Copia', stato.cartella],
          ['Durata', `${duration(e.secondi)}${e.velocita > 0 ? `, velocità media ${sizeText(e.velocita)}/s` : ''}`],
          ...(e.spazio.totale > 0 ? [['Spazio su MEGA', `${sizeText(e.spazio.usato)} occupati su ${sizeText(e.spazio.totale)}`] as [string, string]] : []),
        ]}
      />
      {finestra}
    </section>
  );
}
