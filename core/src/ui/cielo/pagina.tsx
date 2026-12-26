import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { play } from '../sound';
import { CASA, type Chiedi, type Cielo } from './cielo';
import { NOMI, type PaginaId, type Tono } from './figure';
import { Tendina } from './menu';
import { Palco } from './palco';
import { ScalaVista } from './scala';
import { DI, Forma, Segno } from './segno';
import { bello, SOLO_PC, type Quadro, type Stella } from './stelle';
import './cielo.css';

// La prima schermata di ogni pagina: il cielo, la frase che racconta la stella che sta peggio, le quattro risposte, i comandi.
// Quello che si vede nel cielo è scritto anche qui: le righe sono i comandi veri.

export interface Comando {
  id: string;
  nome: string;
  fai?: () => void;
  spento?: boolean;
  /** Un interruttore: acceso o spento. */
  su?: boolean;
  /** Voci che si aprono sotto il comando. */
  scelte?: Comando[];
  /** Quello per cui si apre l'app sul telefono: sta subito sotto il cielo, senza scorrere. */
  subito?: boolean;
}

/** L'altezza che il cielo lascia alla striscia del tempo. */
const SOTTO = 52;
/** Quanto è stonata la nota di una stella. */
export const stonata = (t: Tono | undefined) => ({ attenzione: 0.6, problema: 1 } as Partial<Record<Tono, number>>)[t ?? 'ok'] ?? 0;
const bottone = (c: Comando) => (
  // Spento ma non `disabled`: se no chi l'ha appena premuto dalla tastiera perde il posto.
  <button key={c.id} type="button" className="tasto" aria-pressed={c.su} aria-disabled={c.spento || undefined} onClick={c.spento ? undefined : c.fai}>
    {c.su !== undefined && <Forma tono={c.su ? 'ok' : 'niente'} />}
    {c.nome}
  </button>
);

interface Props {
  pagina: PaginaId;
  /** La punta della Panoramica da cui si entra o a cui si torna. */
  punta?: number;
  quadri: Record<PaginaId, Quadro>;
  aperta: number;
  apri: (i: number) => void;
  vai: (p: PaginaId, focus?: string) => void;
  comandi: Comando[];
  /** Di quale PC e di quando sono i dati. */
  dati: ReactNode;
  errore: string | null;
  /** Che cosa manca al telefono per misurare. */
  avviso?: ReactNode;
  tecnico: boolean;
  onTecnico: (si: boolean) => void;
  /** Di quale analisi sono i dati, vuoto se non ce n'è: quando cambia il raggio riscrive le stelle una alla volta. */
  giro: string;
  attesa: boolean;
  fermo: boolean;
  chiaro: boolean;
  spento: boolean;
  cielo: MutableRefObject<Cielo | null>;
  apriGiudizio: (id: string) => void;
  /** Quello che una pagina aggiunge alle sue stelle: un comando di fianco alla riga, e altro dentro quando è aperta. */
  lato?: (i: number) => ReactNode;
  dentro?: (i: number) => ReactNode;
  /** In cima alle parole: la ricerca della Guida. */
  sopra?: ReactNode;
  /** La striscia del tempo, dove c'è una storia. */
  tempo?: ReactNode;
}

export function Prima({ pagina, punta, quadri, aperta, apri, vai, comandi, dati, errore, avviso, tecnico, onTecnico, giro, attesa, fermo, chiaro, spento, cielo, apriGiudizio, lato, dentro, sopra, tempo }: Props) {
  const quadro = quadri[pagina], parole = useRef<HTMLDivElement>(null), casa = pagina === 'overview';
  const [buio, setBuio] = useState(false), [toccata, setToccata] = useState(false);
  // Arrivata un'analisi, le stelle che il raggio non ha ancora raggiunto restano com'erano; `colpi` fa riscrivere la riga.
  const [ferme, setFerme] = useState<(Stella | undefined)[]>([]), [colpi, setColpi] = useState([0, 0, 0, 0]);
  const prima = useRef({ giro, pagina, attesa, stelle: quadro.stelle, ferme });
  prima.current.ferme = ferme;
  useLayoutEffect(() => {
    const p = prima.current, C = cielo.current;
    if (p.pagina !== pagina) setFerme([]);
    else if (p.giro !== giro && (p.giro || p.attesa) && C && !fermo && !spento) {
      setFerme(p.stelle);
      C.rifai();
    } else if (attesa) quadro.stelle.forEach((s, i) => s.accesa && !p.stelle[i]?.accesa && C?.riscrivi(i));
    prima.current = { ...p, giro, pagina, attesa, stelle: quadro.stelle };
  }, [giro, pagina, quadro, attesa, fermo, spento, cielo]);
  const riscritta = useCallback((i: number) => {
    const attesa = prima.current.ferme[i];
    if (attesa) play('tocco', { i, male: stonata(prima.current.stelle[i]?.tono) });
    setFerme((v) => (v[i] ? v.map((s, j) => (j === i ? undefined : s)) : v));
    setColpi((v) => v.map((n, j) => (j === i ? n + 1 : n)));
  }, []);

  const stelle = quadro.stelle.map((s, i) => ferme[i] ?? s);
  const chiedi: Chiedi = (p) => (p === pagina ? stelle : quadri[p].stelle);
  const tocca = (i: number) => {
    setToccata(true);
    if (i === CASA) vai('overview');
    else if (i >= 0 || aperta >= 0) apri(i);
  };
  const allaFine = () => {
    const f = document.getElementById('fogli');
    play('tap');
    f?.scrollIntoView({ behavior: fermo ? 'auto' : 'smooth', block: 'start' });
    f?.focus({ preventScroll: true });
  };
  // Una stella aperta si legge dal titolo: di fianco al cielo l'elenco torna in cima, nelle finestre strette la riga va portata sotto il cielo.
  const era = useRef({ aperta, pagina });
  useEffect(() => {
    const e = era.current, p = parole.current!;
    if (e.aperta === aperta) return;
    era.current = { aperta, pagina };
    // Chi chiude con la tastiera resta sulla riga: «Chiudi» non c'è più.
    if (aperta < 0 && e.pagina === pagina && document.activeElement === document.body) p.querySelectorAll<HTMLElement>('.capo')[e.aperta]?.focus({ preventScroll: true });
    if (matchMedia('(min-width: 1000px)').matches) return void (p.querySelector('.righe')!.scrollTop = 0);
    (aperta < 0 ? p : p.querySelector('.su'))?.scrollIntoView({ block: 'start', behavior: fermo ? 'auto' : 'smooth' });
  }, [aperta, pagina, fermo]);

  return (
    <section className={`prima${aperta >= 0 ? ' aperta' : ''}${buio ? ' buio' : ''}`} data-pag={pagina}>
      <div className="palco">
        {!buio && <Palco vista={{ pag: pagina, punta, aperta, chiedi, cliente: !tecnico, cerca: attesa, fermo, chiaro, spento, sotto: tempo ? SOTTO : 0, aria: quadro.aria }} parole={parole} cielo={cielo} onRiscritta={riscritta} onTocca={tocca} onBuio={() => setBuio(true)} />}
        {casa && !toccata && !attesa && <p className="aiuto">Tocca una stella</p>}
        {!buio && tempo}
      </div>
      {aperta >= 0 && (
        <button type="button" className="indietro" onClick={() => apri(-1)}>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <path d="M11 4 6 9l5 5" />
          </svg>
          <span className="largo">{NOMI[pagina]}</span>
          <span className="stretto">Chiudi</span>
        </button>
      )}
      <div className="parole" ref={parole}>
        <header className="testa">
          <h1>{NOMI[pagina]}</h1>
          <div className="chi" role="group" aria-label="Per chi è scritto">
            {[false, true].map((t) => (
              <button key={String(t)} type="button" aria-pressed={t === tecnico} onClick={() => t !== tecnico && (play('scatto', { verso: t ? 1 : -1 }), onTecnico(t))}>
                {t ? 'Tecnico' : 'Cliente'}
              </button>
            ))}
          </div>
        </header>
        <div className="dati">{dati}</div>
        {sopra}
        {errore && (
          <p className="errore" role="alert">
            {errore}
          </p>
        )}
        {avviso}
        {comandi.some((c) => c.subito) && <div className="comandi">{comandi.filter((c) => c.subito).map(bottone)}</div>}
        <section className="adesso">
          <p className="frase">{quadro.frase}</p>
          {/* Le istruzioni per la posizione, nelle finestre basse, stanno solo nella stella: il motivo in breve è già in alto. */}
          {quadro.perche && <p className={pagina === 'wifi' && quadro.perche.length > 240 ? 'perche lungo' : 'perche'}>{quadro.perche}</p>}
          {tecnico && quadro.misura && <p className="misura">{quadro.misura}</p>}
          {quadro.fare && <p className="fare">{quadro.fare}</p>}
          {quadro.azione && bottone({ id: 'piano', nome: 'Apri il piano d’azione', fai: () => vai('plan', quadro.azione) })}
          <p className="sr-only" role="status">{`${NOMI[pagina]}. ${quadro.detta ?? quadro.frase}`}</p>
        </section>
        {buio && tempo}
        <section className="righe" aria-label="Le quattro stelle">
          {stelle.map((s, i) => (
            <Riga key={i} s={s} su={i === aperta} gia={s.perche === quadro.perche} colpo={`${pagina}${colpi[i]}`} casa={casa} tecnico={tecnico} apri={() => tocca(i)} sopra={(si) => cielo.current?.illumina(si ? i : -1)} vai={vai} apriGiudizio={apriGiudizio} lato={!s.vuota && lato?.(i)} dentro={i === aperta && dentro?.(i)} />
          ))}
        </section>
        <div className="comandi">
          {comandi.filter((c) => !c.subito).map((c) => (c.scelte ? <Tendina key={c.id} nome={c.nome}>{c.scelte.map(bottone)}</Tendina> : bottone(c)))}
          {stelle[aperta]?.titolo !== SOLO_PC && (
            <button type="button" className="tasto giu" onClick={pagina === 'guide' ? () => (play('tap'), vai('guide', 'tab:guide')) : allaFine}>
              {pagina === 'guide' ? 'Tutte le guide' : 'Tabelle'}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** Una risposta: la sua stella, il nome, che cosa succede. Si apre e dice perché; nella Panoramica porta alla sua pagina. */
function Riga({ s, su, gia, colpo, casa, tecnico, apri, sopra, vai, apriGiudizio, lato, dentro }: { s: Stella; su: boolean; gia: boolean; colpo: string; casa: boolean; tecnico: boolean; apri: () => void; sopra: (si: boolean) => void; vai: Props['vai']; apriGiudizio: Props['apriGiudizio']; lato: ReactNode; dentro: ReactNode }) {
  const altri = s.giudizi.slice(s.tono === 'niente' ? 0 : 1);
  return (
    <section className={`riga${su ? ' su' : ''}${s.vuota ? ' vuota' : ''}`} data-tono={s.tono} onPointerEnter={() => sopra(true)} onPointerLeave={() => sopra(false)}>
      <button type="button" className="capo" aria-expanded={casa || s.vuota ? undefined : su} disabled={s.vuota} onClick={apri}>
        <Segno tono={s.tono} muto={s.muta} />
        <span className="nome">{s.nome}</span>
        <span className="detto" key={colpo}>
          <b>{s.titolo}</b>
          {!(su && s.sotto === s.perche) && <small>{s.sotto}</small>}
        </span>
        {casa && s.va && <span className="sr-only">, apri {NOMI[s.va]}</span>}
      </button>
      {lato}
      {su && (
        <div className="dentro">
          {s.scala && <ScalaVista s={s.scala} v={s.v!} />}
          {s.perche && <p className={gia ? 'perche gia' : 'perche'}>{s.perche}</p>}
          {tecnico && s.misura && <p className="misura">{s.misura}</p>}
          {s.azione && (
            <>
              <p className="fare">{s.azione.titolo}.</p>
              {bottone({ id: 'passo', nome: 'Apri il passo del piano', fai: () => vai('plan', s.azione!.id) })}
            </>
          )}
          {dentro}
          {s.che && <p className="che">{s.che}</p>}
          {altri.length > 0 && (
            <ul className="altri" aria-label="Gli altri giudizi di questa stella">
              {altri.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => apriGiudizio(f.id)}>
                    <Segno tono={DI[f.severity]} info={f.severity === 'info'} />
                    <span>{bello(f.title)}</span>
                    <small>{bello(f.value)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
