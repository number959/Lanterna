import { CloudUpload, Copy, FileText, FolderOpen, HardDrive, Network, RotateCw, TriangleAlert, Usb } from 'lucide-react';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { thousands } from '../../engine/fmt';
import { sizeText } from '../../engine/space';
import { HexLoader } from '../anim';
import { confermaLavoro } from '../api';
import { SevIcon, Stat } from '../components';
import { Modale } from '../modale';
import { AlberoCopia } from './albero';
import { Allarme, Attenzione, Barra, DatiCopia, Distintivo, Interrompi, Parallelo, Passi, Problemi, quando, STATI, useApri, useTitolo } from './comuni';
import { scelteDi, usabile } from './scelte';
import { mandaSuMega } from './scelte-mega';
import type { IstantaneaScelte, Scelte } from './scelte';
import { somma, vuota } from './selezione';
import type { Avviso, Copia, EsitoCopia, StatoCopia, Unita } from './tipi';
import { useIstantaneaTrasferimento } from './stato';
import type { Trasferimento } from './stato';

// Scheda «Copia dal PC vecchio»: le scelte, la copia in corso e com'è finita.

const nomeUnita = ({ radice, etichetta, sistema }: Unita) => {
  const lettera = radice.replace(/\\$/, '');
  return sistema ? `Disco di Windows (${lettera})` : etichetta ? `${etichetta} (${lettera})` : `Unità ${lettera}`;
};

export function SchedaCopia({ t, agente }: { t: Trasferimento; agente: boolean }) {
  const s = scelteDi(t, agente);
  const snap = useSyncExternalStore(s.ascolta, s.leggi, s.leggi);
  const { info } = useIstantaneaTrasferimento(t);
  const lavoro = info?.lavoro?.tipo === 'copia' ? info.lavoro : null;
  if (lavoro?.inCorso) return <InCorso rapida={snap.impostazioni.verifica === 'rapida'} t={t} stato={lavoro.stato} />;
  const stato = snap.nascosto ? undefined : lavoro?.stato;
  if (stato?.esito) return <Finita t={t} s={s} snap={snap} esito={stato.esito} cartella={stato.cartella} errore={stato.errore} />;
  return <Scelta t={t} s={s} snap={snap} agente={agente} errore={snap.errori.avvio ?? stato?.errore} dopo={!!lavoro} />;
}

// ---------------------------------------------------------------- Scelte

function Scelta({ t, s, snap, agente, errore, dopo }: { t: Trasferimento; s: Scelte; snap: IstantaneaScelte; agente: boolean; errore?: string; /** Al posto di un lavoro finito. */ dopo: boolean }) {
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
                <Attenzione key={nomeUnita(u) + u.totale}>{nomeUnita(u)} non è più collegata: le sue cartelle non finiscono nella copia.</Attenzione>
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
            <button className="btn primary" onClick={s.avvia} disabled={!agente || snap.avvio || !unita || vuota(snap.selezione)}>
              {snap.avvio ? <HexLoader size={16} /> : <Copy size={16} aria-hidden />} Avvia la copia
            </button>
          </div>
        </div>
      </div>
      {snap.copie.length > 0 && <CopiePresenti t={t} copie={snap.copie} agente={agente} />}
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
                Aggiorna la copia esistente del {quando(c.data)} <Distintivo di={STATI[c.chiave.stato]} />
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
      <Parallelo etichetta="Copie in parallelo dei file piccoli" valore={i.parallelo} onScelta={(parallelo) => s.imposta({ parallelo })}>
        In automatico Polaris ne usa 4, oppure 2 se il disco del PC è meccanico. I file grandi vanno sempre uno alla volta, con lettura anticipata.
      </Parallelo>
    </section>
  );
}

function CopiePresenti({ t, copie, agente }: { t: Trasferimento; copie: Copia[]; agente: boolean }) {
  const { apri, finestra } = useApri();
  return (
    <section className="card trasf-copie">
      <h3>Copie già presenti sulle unità collegate</h3>
      <ul>
        {copie.map((c) => (
          <li key={c.percorso}>
            <DatiCopia c={c} />
            <Distintivo di={STATI[c.chiave.stato]} />
            <div className="trasf-azioni">
              <button className="btn small" onClick={() => apri('copia', c.percorso)} disabled={!agente} title="Apre la cartella della copia">
                <FolderOpen size={15} aria-hidden /> Apri
              </button>
              <button className="btn small" onClick={() => apri('rapporto', c.percorso)} disabled={!agente}>
                <FileText size={15} aria-hidden /> Rapporto
              </button>
              <button className="btn small" onClick={() => mandaSuMega(t, agente, c.percorso)} title={c.mega?.quando ? `Ultimo caricamento: ${c.mega.quando}` : 'Manda questa copia su un account MEGA'}>
                <CloudUpload size={15} aria-hidden /> MEGA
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

function InCorso({ t, stato, rapida }: { t: Trasferimento; stato: StatoCopia; rapida: boolean }) {
  const titolo = useTitolo();
  const { interrompe } = useIstantaneaTrasferimento(t);
  const { fase, avanzamento: a } = stato;
  const ora = fase === 'copia' ? 1 : fase === 'verifica' ? 2 : 0;
  return (
    <section className="card trasf-lavoro">
      <Passi nomi={['Analisi', 'Copia', rapida ? 'Controllo' : 'Verifica', 'Rapporto']} ora={ora} etichetta="Fasi della copia" />
      <h3 ref={titolo} tabIndex={-1} role="status">
        {interrompe ? 'Interrompo la copia…' : TITOLI[fase]}
      </h3>
      <p>
        {a && ora > 0
          ? `${thousands(a.file)} di ${thousands(a.fileTotali)} file${ora === 2 ? ' riletti e confrontati con l\'originale' : `, ${sizeText(a.byte)} di ${sizeText(a.byteTotali)}`}`
          : stato.trovati === 1
            ? '1 file trovato'
            : `${thousands(stato.trovati)} file trovati`}
      </p>
      <Barra a={ora > 0 ? a : undefined} etichetta={TITOLI[fase]} velocita={ora === 2 ? 'velocità di rilettura' : undefined} />
      <p className="trasf-corrente mono faint">{stato.corrente || '…'}</p>
      <div className="trasf-fondo">
        {stato.cartella && (
          <span className="muted">
            Destinazione: <b>{stato.cartella}</b>
          </span>
        )}
        {/* key: gli avvisi prendono il posto della domanda, se era aperta. */}
        <Interrompi key={fase === 'conferma' ? 'conferma' : ''} t={t} titolo="Interrompere la copia?" continua="Continua a copiare">
          Quello che è già stato copiato resta sulla destinazione e viene elencato nel rapporto. Potrai completarla dopo con «Riprendi la copia».
        </Interrompi>
      </div>
      {fase === 'conferma' && stato.avvisi && <Conferma t={t} avvisi={stato.avvisi} />}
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

function Finita({ t, s, snap, esito: e, cartella, errore }: { t: Trasferimento; s: Scelte; snap: IstantaneaScelte; esito: EsitoCopia; cartella: string; errore?: string }) {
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
        <button className="btn" onClick={() => mandaSuMega(t, true, cartella)}>
          <CloudUpload size={16} aria-hidden /> Carica su MEGA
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
        <Problemi key={g.causa.id} g={g} aperto={i === 0 || e.gruppi.length <= 3} elenco={g.causa.gravita === 'avviso' ? 'File interessati' : 'Che cosa è rimasto fuori'} />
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
