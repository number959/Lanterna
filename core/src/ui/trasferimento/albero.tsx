import { Check, ChevronRight, Files, Folder, HardDrive, Link2, Lock, Minus, User } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { memo, useId, useState, useSyncExternalStore } from 'react';
import { thousands } from '../../engine/fmt';
import { sizeText } from '../../engine/space';
import { HexLoader } from '../anim';
import { SevIcon } from '../components';
import type { IstantaneaScelte, Scelte } from './scelte';
import { cartellaInclusa, chiave, daContare, statoCasella, statoSciolti } from './selezione';
import type { Albero, Conteggio } from './tipi';

// L'albero di «Cosa copiare»: utenti e dischi, con le sottocartelle lette quando si aprono.

/** Nomi italiani delle cartelle di un profilo (§15.7 di motore.md): sul disco sono in inglese. */
const NOMI: Record<string, string> = {
  desktop: 'Desktop',
  documents: 'Documenti',
  downloads: 'Download',
  pictures: 'Immagini',
  music: 'Musica',
  videos: 'Video',
  favorites: 'Preferiti',
  contacts: 'Contatti',
  links: 'Collegamenti',
  'saved games': 'Giochi salvati',
  searches: 'Ricerche',
  '3d objects': 'Oggetti 3D',
  appdata: 'AppData (dati dei programmi)',
};

interface Voce {
  percorso: string;
  nome: string;
  icona: LucideIcon;
  /** Accanto al nome: «utente attuale», «serve amministratore»… */
  nota?: string;
  /** Collegamenti e cartelle di sistema: non si aprono e non si scelgono. */
  fissa?: boolean;
  /** Il profilo di un utente: le sue cartelle hanno un nome italiano. */
  profilo?: boolean;
}

/**
 * Una parte delle scelte. Ogni riga segue solo la sua: se tutto l'albero si ridisegnasse a ogni conto che arriva, una
 * cartella con centinaia di sottocartelle bloccherebbe la pagina per decine di secondi.
 */
function usa<T>(s: Scelte, parte: (x: IstantaneaScelte) => T): T {
  const leggi = () => parte(s.leggi());
  return useSyncExternalStore(s.ascolta, leggi, leggi);
}

export const AlberoCopia = memo(function AlberoCopia({ s, albero: { utenti, dischi } }: { s: Scelte; albero: Albero }) {
  // Chi torna sulla pagina ritrova aperto quello che aveva aperto; poi decide il pulsante del gruppo.
  const [aperti] = useState(() => {
    const { aperte, selezione } = s.leggi();
    return dischi.some((d) => aperte.includes(chiave(d.percorso)) || cartellaInclusa(selezione, d.percorso));
  });
  return (
    <div className="trasf-albero">
      <details open>
        <summary>Utenti di questo PC</summary>
        <ul>
          {utenti.map((u) => (
            <Cartella
              key={u.percorso}
              s={s}
              profilo
              percorso={u.percorso}
              nome={u.nome}
              icona={User}
              nota={u.attuale ? 'utente attuale' : u.leggibile ? undefined : 'serve amministratore'}
            />
          ))}
        </ul>
      </details>
      <details open={aperti}>
        <summary>Tutti i dischi, cartella per cartella</summary>
        <ul>
          {dischi.map((d) => (
            <Cartella key={d.percorso} s={s} percorso={d.percorso} nome={d.nome} icona={HardDrive} />
          ))}
        </ul>
      </details>
    </div>
  );
});

const Cartella = memo(function Cartella({ s, ...v }: { s: Scelte } & Voce) {
  const id = useId();
  const k = chiave(v.percorso);
  const selezione = usa(s, (x) => x.selezione);
  const aperta = usa(s, (x) => !v.fissa && x.aperte.includes(k));
  const conto = usa(s, (x) => (v.fissa ? undefined : x.misure[k]));
  const stato = v.fissa ? 'false' : statoCasella(selezione, v.percorso);
  const attesa = !v.fissa && (cartellaInclusa(selezione, v.percorso) || daContare(selezione).some((p) => chiave(p) === k));
  const apri = v.fissa ? undefined : () => s.apri(v.percorso);
  return (
    <li>
      <div className={`trasf-riga${v.fissa ? ' fissa' : ''}`}>
        {apri ? (
          <button type="button" className="trasf-apri" aria-label="Apri o chiudi la cartella" aria-describedby={id} aria-expanded={aperta} onClick={apri}>
            <ChevronRight size={16} aria-hidden />
          </button>
        ) : (
          <span className="trasf-apri" />
        )}
        <Casella stato={stato} etichetta="Includi nella copia" id={id} disabled={v.fissa} onClick={() => s.spunta(v.percorso, stato !== 'true')} />
        <v.icona size={17} aria-hidden />
        <span className="trasf-testo" onClick={apri}>
          <span id={id}>{v.nome}</span> <NomeVero percorso={v.percorso} nome={v.nome} /> {v.nota && <span className="tag">{v.nota}</span>}
        </span>
        <Conto c={conto} attesa={attesa} />
      </div>
      {aperta && <Contenuto s={s} percorso={v.percorso} profilo={v.profilo} />}
    </li>
  );
});

const ultimo = (percorso: string) => percorso.slice(percorso.lastIndexOf('\\') + 1);

/** Il nome sul disco, se è un altro. */
function NomeVero({ percorso, nome }: { percorso: string; nome: string }) {
  const vero = ultimo(percorso);
  return vero && NOMI[vero.toLowerCase()] === nome && !nome.toLowerCase().startsWith(vero.toLowerCase()) ? <small className="faint">{vero}</small> : null;
}

function Contenuto({ s, percorso, profilo }: { s: Scelte; percorso: string; profilo?: boolean }) {
  const id = useId();
  const f = usa(s, (x) => x.figli[chiave(percorso)]);
  const inclusi = usa(s, (x) => statoSciolti(x.selezione, percorso));
  if (!f)
    return (
      <p className="trasf-detto muted">
        <HexLoader size={14} /> Leggo la cartella…
      </p>
    );
  if ('errore' in f)
    return (
      <p className="trasf-detto c-warn">
        <SevIcon sev="warn" size={15} /> <span>{f.errore}</span>
      </p>
    );
  const sciolti = f.sciolti.file + f.sciolti.soloOnline > 0;
  if (!f.nodi.length && !sciolti) return <p className="trasf-detto muted">Cartella vuota.</p>;
  return (
    <ul>
      {f.nodi.map((n) => (
        <Cartella
          key={n.percorso}
          s={s}
          percorso={n.percorso}
          nome={(profilo && n.tipo === 'cartella' && NOMI[n.nome.toLowerCase()]) || n.nome}
          icona={n.tipo === 'collegamento' ? Link2 : n.tipo === 'sistema' ? Lock : Folder}
          nota={n.tipo === 'collegamento' ? 'collegamento: non si segue' : n.tipo === 'sistema' ? 'esclusa' : undefined}
          fissa={n.tipo !== 'cartella'}
        />
      ))}
      {sciolti && (
        <li>
          <div className="trasf-riga" title="I file che stanno direttamente in questa cartella, non nelle sottocartelle">
            <span className="trasf-apri" />
            <Casella stato={inclusi ? 'true' : 'false'} etichetta="Includi i file sciolti" id={id} onClick={() => s.spuntaSciolti(percorso, !inclusi)} />
            <Files size={17} aria-hidden />
            <span className="trasf-testo">
              <span id={id}>File sciolti in questa cartella</span>
            </span>
            <Conto c={f.sciolti} attesa={false} />
          </div>
        </li>
      )}
    </ul>
  );
}

function Casella({ stato, etichetta, id, ...p }: { stato: 'true' | 'false' | 'mixed'; etichetta: string; id: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="trasf-casella" role="checkbox" aria-checked={stato} aria-label={etichetta} aria-describedby={id} {...p}>
      <span>{stato === 'true' ? <Check size={14} strokeWidth={3} aria-hidden /> : stato === 'mixed' ? <Minus size={14} strokeWidth={3} aria-hidden /> : null}</span>
    </button>
  );
}

function Conto({ c, attesa }: { c?: Conteggio; attesa: boolean }) {
  if (!c) return attesa ? <span className="trasf-conto faint">conto…</span> : null;
  if (c.errore)
    return (
      <span className="trasf-conto c-warn" title={c.errore}>
        <SevIcon sev="warn" size={14} /> non si può leggere
      </span>
    );
  return (
    <span className="trasf-conto faint">
      {c.file > 0 ? (
        <>
          <span>{thousands(c.file)} file</span> <span>{sizeText(c.byte)}</span>
        </>
      ) : (
        !c.soloOnline && !c.nonLette && 'vuota'
      )}
      {c.soloOnline > 0 && (
        <>
          {' '}
          <span title="File di OneDrive presenti solo online: non occupano spazio sul PC">{thousands(c.soloOnline)} solo online</span>
        </>
      )}
      {c.nonLette > 0 && (
        <>
          {' '}
          <span className="c-warn" title="Alcune cartelle non si possono leggere">
            <SevIcon sev="warn" size={14} /> conto parziale
          </span>
        </>
      )}
    </span>
  );
}
