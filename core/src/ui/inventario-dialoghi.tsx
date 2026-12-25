import { Fragment, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Caricamento } from './anim';
import { controlloInventario, rileggiPC } from './api';
import type { ControlloInv, NomiInv, RichiestaSalva, RigaInv, StatoInventario, StrutturaInv } from './api';
import { SevIcon, useToast } from './components';
import { readError } from './errors';
import type { Inventario, Istantanea } from './inventario';
import { Modale } from './modale';

// I due dialoghi dell'inventario tecnico: su quale struttura si lavora e il
// salvataggio di questo PC, che parte solo con «OK, salva». I contenuti non
// usano portali (li provano i test); i Dialogo* li mettono in un Modale.

/** Lunghezze massime, come le controlla l'agente. */
export const LIMITI: Record<keyof NomiInv, number> = { nome: 40, stanza: 40, utente: 64, note: 500 };
const MAX_STRUTTURA = 80;

const due = (n: number) => (n < 10 ? '0' : '') + n;
const data = (iso: string) => {
  const d = new Date(iso); // senza fuso vale come ora locale
  return iso && !isNaN(d.getTime()) ? d : null;
};
/** «gg/mm», o "" senza una data valida. */
export const giorno = (iso: string) => {
  const d = data(iso);
  return d ? `${due(d.getDate())}/${due(d.getMonth() + 1)}` : '';
};
/** «hh:mm», o "". */
export const ora = (iso: string) => {
  const d = data(iso);
  return d ? `${due(d.getHours())}:${due(d.getMinutes())}` : '';
};
/** «gg/mm alle hh:mm», o "". */
export const giornoOra = (iso: string) => (data(iso) ? `${giorno(iso)} alle ${ora(iso)}` : '');

/** I PC salvati nel giorno di adesso, dal più recente. Senza una data che si legge restano fuori. */
export const salvatiOggi = (pc: RigaInv[], adesso = new Date()): RigaInv[] =>
  pc.filter((r) => data(r.salvato)?.toDateString() === adesso.toDateString()).sort((a, b) => Date.parse(b.salvato) - Date.parse(a.salvato));

const pulito = (nome: string) => nome.trim().replace(/\s+/g, ' ');
/** I PC per nome della postazione, come si legge in tabella: valgono i nomi cambiati e non ancora salvati. */
function perNome(pc: RigaInv[], modifiche: Istantanea['modifiche']): Map<string, RigaInv[]> {
  const nomi = new Map<string, RigaInv[]>();
  for (const x of pc) {
    const r = { ...x, ...modifiche[x.id] };
    r.nome = pulito(r.nome);
    const chiave = r.nome.toLowerCase();
    if (chiave) nomi.set(chiave, [...(nomi.get(chiave) ?? []), r]);
  }
  return nomi;
}
/** I PC che hanno questo nome di postazione: maiuscole e spazi in più non contano. */
export const omonimi = (nome: string, pc: RigaInv[], modifiche: Istantanea['modifiche'] = {}): RigaInv[] => perNome(pc, modifiche).get(pulito(nome).toLowerCase()) ?? [];
/** I nomi usati da più postazioni, un gruppo di PC per ciascuno. */
export const nomiDoppi = (pc: RigaInv[], modifiche: Istantanea['modifiche'] = {}): RigaInv[][] => [...perNome(pc, modifiche).values()].filter((g) => g.length > 1);

/** Messaggio e tipo dopo una scrittura riuscita: con l'avviso del server (dati scritti, inventario.json no) è di attenzione. */
export const esitoScrittura = (testo: string, avviso = ''): [string, 'ok' | 'warn'] => (avviso ? [`${testo}. ${avviso}`, 'warn'] : [testo, 'ok']);

export const TITOLO_SCELTA = 'Su quale inventario lavori?';
export const titoloSalva = (struttura: string) => `Salvo questo PC in «${struttura}»?`;

export type SceltaStruttura = { id: string } | { nuova: string } | { nessuna: true };

// Valori dei radio: quelli delle strutture hanno un prefisso, così nessun nome di cartella li confonde.
const NUOVA = '+nuova';
const NESSUNA = '-nessuna';
const voceDi = (s: StrutturaInv) => `s:${s.id}`;

function etichetta(s: StrutturaInv): string {
  if (s.errore) return `${s.nome} — non si apre: ${s.errore}`;
  const quando = giornoOra(s.salvato);
  return `${s.nome} — ${s.pc} PC${quando ? ` — ultimo salvataggio ${quando}` : ''}`;
}

/** Contenuto del dialogo di scelta: strutture, «Nuova struttura», «Nessuno» e «Continua». */
export function ContenutoScelta({ stato, conNessuno, onScelta }: {
  stato: StatoInventario;
  conNessuno: boolean;
  onScelta: (s: SceltaStruttura) => Promise<void>;
}) {
  const id = useId();
  const [voce, setVoce] = useState(() => {
    let recente: StrutturaInv | null = null;
    for (const s of stato.strutture) if (!s.errore && (!recente || (Date.parse(s.aggiornato) || 0) > (Date.parse(recente.aggiornato) || 0))) recente = s;
    return recente ? voceDi(recente) : NUOVA;
  });
  const [nome, setNome] = useState('');
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState('');
  const vuoto = !stato.strutture.some((s) => !s.errore);
  const pronto = !invio && (voce !== NUOVA || nome.trim() !== '');

  const continua = async (e: FormEvent) => {
    e.preventDefault();
    if (!pronto) return;
    const s = stato.strutture.find((x) => voceDi(x) === voce);
    setInvio(true);
    setErrore('');
    try {
      await onScelta(voce === NESSUNA ? { nessuna: true } : s ? { id: s.id } : { nuova: nome.trim() });
    } catch (err) {
      setErrore(readError(err));
      setInvio(false);
    }
  };

  return (
    <form className="invt-dialogo" onSubmit={continua}>
      <fieldset className="invt-scelte">
        <legend className="sr-only">{TITOLO_SCELTA}</legend>
        {stato.strutture.map((s) => (
          <label key={s.id} className={s.errore ? 'invt-scelta rotta' : 'invt-scelta'}>
            <input type="radio" name={id} value={voceDi(s)} checked={voce === voceDi(s)} disabled={!!s.errore || invio} onChange={() => setVoce(voceDi(s))} />
            <span>{etichetta(s)}</span>
          </label>
        ))}
        <label className="invt-scelta">
          <input type="radio" name={id} value={NUOVA} checked={voce === NUOVA} disabled={invio} onChange={() => setVoce(NUOVA)} />
          <span>Nuova struttura</span>
        </label>
        <div className="invt-nuova">
          <label htmlFor={`${id}-nome`}>Nome della struttura</label>
          <input
            id={`${id}-nome`}
            className="field"
            value={nome}
            maxLength={MAX_STRUTTURA}
            placeholder="per esempio Clinica Rossi"
            autoComplete="off"
            autoFocus={vuoto}
            disabled={invio}
            onChange={(e) => {
              setNome(e.target.value);
              setVoce(NUOVA);
            }}
          />
        </div>
        {conNessuno && (
          <label className="invt-scelta">
            <input type="radio" name={id} value={NESSUNA} checked={voce === NESSUNA} disabled={invio} onChange={() => setVoce(NESSUNA)} />
            <span>Nessuno, solo diagnosi</span>
          </label>
        )}
      </fieldset>
      {errore && (
        <p className="invt-err" role="alert">
          {errore}
        </p>
      )}
      <div className="speed-dialog-actions">
        <span className="spacer" />
        <button type="submit" className="btn primary" disabled={!pronto}>
          {invio && <Caricamento size={16} />}
          Continua
        </button>
      </div>
    </form>
  );
}

/**
 * Dialogo di scelta della struttura. onChiudi(true) dopo una scelta riuscita,
 * onChiudi(false) con Esc o il clic sullo sfondo: all'avvio vale «Nessuno»,
 * da «Cambia struttura» chiude e basta. All'avvio (daScegliere) il clic sullo
 * sfondo non fa nulla; mentre una scelta è in viaggio nemmeno Esc.
 */
export function DialogoScelta({ inv, conNessuno, onChiudi }: { inv: Inventario; conNessuno: boolean; onChiudi: (scelto: boolean) => void }) {
  const { stato } = useSyncExternalStore(inv.ascolta, inv.leggi, inv.leggi);
  const occupato = useRef(false);
  if (!stato) return null;
  return (
    <Modale titolo={TITOLO_SCELTA} onChiudi={() => !occupato.current && onChiudi(false)} clicFuori={!stato.daScegliere}>
      <ContenutoScelta
        stato={stato}
        conNessuno={conNessuno}
        onScelta={async (s) => {
          occupato.current = true;
          try {
            await inv.scegli(s);
          } finally {
            occupato.current = false;
          }
          onChiudi(true);
        }}
      />
    </Modale>
  );
}

/** Riga di stato del dialogo di salvataggio. */
function RigaStato({ id, testo, cls, icona, children }: { id?: string; testo: string; cls: string; icona: ReactNode; children?: ReactNode }) {
  return (
    <p id={id} className={`invt-stato${cls}`} role="status">
      {icona}
      <span>{testo}</span>
      {children}
    </p>
  );
}

/** « (x)», o "" senza x: per esempio un seriale segnaposto, salvato vuoto. */
export const traParentesi = (x = '') => (x ? ` (${x})` : '');

function fraseEsito(c: ControlloInv): string {
  const a = c.altro;
  switch (c.esito) {
    case 'nuovo':
      return 'PC nuovo';
    case 'salvato':
      return `Già salvato il ${giorno(a?.salvato ?? '')} come «${a?.nome ?? ''}»: aggiorno i dati`;
    case 'stesso-seriale':
      return `C'è già un PC con lo stesso numero di serie ma un altro nome${traParentesi(a?.nomeComputer)}: è lo stesso?`;
    case 'stesso-nome':
      return `C'è già un PC con lo stesso nome${traParentesi(a?.nomeComputer)}: è lo stesso?`;
    case 'altro-seriale':
      return `C'è già un PC con lo stesso nome ma un altro numero di serie${traParentesi(a?.seriale)}: è lo stesso?`;
    default:
      return '';
  }
}

/** L'avviso sotto il campo Nome, o "". suo è il PC che si aggiorna o si sostituisce: il suo nome non è un doppione. */
export function avvisoNome(nome: string, pc: RigaInv[], suo = '', modifiche?: Istantanea['modifiche']): string {
  const [r, ...altri] = omonimi(nome, pc, modifiche).filter((x) => x.id !== suo);
  if (!r) return '';
  const dove = [r.stanza && `stanza ${r.stanza}`, r.nomeComputer && `computer ${r.nomeComputer}`, altri.length && (altri.length === 1 ? 'e un altro PC' : `e altri ${altri.length} PC`)];
  return `C'è già «${r.nome}»${traParentesi(dove.filter(Boolean).join(', '))}: se è un'altra postazione, cambia il nome.`;
}

/**
 * Toglie dal campo quello che l'agente rifiuta (a capo, tabulazioni, caratteri di controllo e
 * U+FFFD, anche incollati): uno spazio per ciascuno, così il cursore resta dov'era. Il valore
 * pulito va nel campo prima di React: lo trova già uguale, non lo riscrive e non sposta il
 * cursore in fondo.
 */
export function senzaControllo(el: HTMLInputElement): string {
  const v = el.value.replace(/[\u0000-\u001f\u007f-\u009f\ufffd]/g, ' ');
  if (v !== el.value) {
    const { selectionStart: a, selectionEnd: b } = el;
    el.value = v;
    el.setSelectionRange(a, b);
  }
  return v;
}

const CAMPI: [keyof NomiInv, string][] = [
  ['nome', 'Nome'],
  ['stanza', 'Stanza'],
  ['utente', 'Utente'],
  ['note', 'Note'],
];

/** I nomi da cui parte il dialogo. Del PC che si aggiorna o si sostituisce valgono anche quelli cambiati nella tabella e non ancora salvati. */
export function nomiProposti(c: ControlloInv | null, si: boolean | null, modifiche?: Istantanea['modifiche']): NomiInv {
  if (!c) return { nome: '', stanza: '', utente: '', note: '' };
  if (!c.altro || !(si || c.esito === 'salvato')) return c.nomi;
  const { nome, stanza, utente, note } = si ? c.altro : c.nomi;
  return { nome, stanza, utente, note, ...modifiche?.[c.altro.id] };
}

/** Contenuto del dialogo di salvataggio: riga di stato, scelta sui doppioni, i quattro nomi e «OK, salva». */
export function ContenutoSalva({ stato, modifiche, controllo, errore: erroreControllo = '', onTocco, onRiprova, onSalva, onAnnulla }: {
  stato: StatoInventario;
  /** Nomi cambiati nella tabella e non ancora salvati. */
  modifiche?: Istantanea['modifiche'];
  controllo: ControlloInv | null;
  /** Richiesta del controllo non riuscita. */
  errore?: string;
  /** Il tecnico ha scritto in un campo. */
  onTocco?: () => void;
  onRiprova: () => void;
  onSalva: (r: RichiestaSalva) => Promise<void>;
  onAnnulla: () => void;
}) {
  const id = useId();
  // I campi toccati dal tecnico restano suoi, anche quando arriva il controllo o cambia la scelta.
  const [toccati, setToccati] = useState<Partial<NomiInv>>({});
  const [scelta, setScelta] = useState<{ per: string; si: boolean } | null>(null);
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState('');

  const lettura = controllo?.lettura ?? stato.corrente.lettura;
  const pronta = !!controllo && controllo.lettura === 'pronta' && controllo.esito !== '';
  const altro = controllo?.altro ?? null;
  const doppione = pronta && altro !== null && controllo.esito !== 'salvato';
  const si = doppione && scelta?.per === altro.id ? scelta.si : null;
  const nomi: NomiInv = { ...nomiProposti(controllo, si, modifiche), ...toccati };
  const puoi = pronta && (!doppione || si !== null) && nomi.nome.trim() !== '' && !invio;
  // Prima dell'esito non si sa se quel nome è già di questo PC.
  const avviso = pronta ? avvisoNome(nomi.nome, stato.pc, si || controllo.esito === 'salvato' ? altro?.id : '', modifiche) : '';

  const ok = async (e: FormEvent) => {
    e.preventDefault();
    if (!puoi || !controllo) return;
    setInvio(true);
    setErrore('');
    try {
      await onSalva({ analisi: controllo.analisi, esito: controllo.esito, altro: altro?.id ?? '', sostituisci: !!si, nomi });
    } catch (err) {
      setErrore(readError(err));
    } finally {
      setInvio(false);
    }
  };

  const riprova = (
    <button type="button" className="btn small" onClick={onRiprova} disabled={invio}>
      Riprova
    </button>
  );
  let riga: ReactNode;
  if (!controllo && erroreControllo) riga = <RigaStato testo={`Controllo non riuscito: ${erroreControllo}`} cls=" crit" icona={<SevIcon sev="crit" />}>{riprova}</RigaStato>;
  else if (lettura === 'errore') riga = <RigaStato testo={`Dati del PC non letti: ${controllo?.errore || stato.corrente.errore}`} cls=" crit" icona={<SevIcon sev="crit" />}>{riprova}</RigaStato>;
  else if (!pronta) riga = <RigaStato testo="Leggo numeri di serie, programmi e stampanti…" cls="" icona={<Caricamento size={16} />} />;
  else riga = <RigaStato testo={fraseEsito(controllo)} cls={doppione ? ' warn' : ' ok'} icona={<SevIcon sev={doppione ? 'warn' : 'ok'} />} />;

  return (
    <form className="invt-dialogo" onSubmit={ok}>
      {riga}
      {pronta && controllo.nonLetti.length > 0 && (
        <RigaStato testo={`Non letti: ${controllo.nonLetti.join(', ')}`} cls=" warn" icona={<SevIcon sev="warn" />}>
          {riprova}
        </RigaStato>
      )}
      {doppione && (
        <fieldset className="invt-scelte invt-doppione">
          <legend className="sr-only">È lo stesso PC?</legend>
          <label className="invt-scelta">
            <input type="radio" name={`${id}-si`} checked={si === true} disabled={invio} onChange={() => setScelta({ per: altro.id, si: true })} />
            <span>Sì, sostituiscilo</span>
          </label>
          <label className="invt-scelta">
            <input type="radio" name={`${id}-si`} checked={si === false} disabled={invio} onChange={() => setScelta({ per: altro.id, si: false })} />
            <span>No, tienili tutti e due</span>
          </label>
        </fieldset>
      )}
      <div className="invt-nomi">
        {/* Campi di una riga, come li vuole l'agente: niente a capo, tabulazioni o caratteri di controllo, nemmeno incollati. */}
        {CAMPI.map(([campo, label]) => (
          <Fragment key={campo}>
            <div className={campo === 'note' ? 'invt-nome note' : 'invt-nome'}>
              <label htmlFor={`${id}-${campo}`}>{label}</label>
              <input
                id={`${id}-${campo}`}
                className="field"
                value={nomi[campo]}
                maxLength={LIMITI[campo]}
                disabled={invio}
                onChange={(e) => {
                  const v = senzaControllo(e.currentTarget);
                  setToccati((t) => ({ ...t, [campo]: v }));
                  onTocco?.();
                }}
                autoComplete="off"
                required={campo === 'nome'}
                aria-describedby={campo === 'nome' && avviso ? `${id}-avviso` : undefined}
                placeholder={campo === 'utente' && controllo?.utenteRilevato ? `rilevato: ${controllo.utenteRilevato}` : undefined}
              />
            </div>
            {campo === 'nome' && avviso && <RigaStato id={`${id}-avviso`} testo={avviso} cls=" warn" icona={<SevIcon sev="warn" />} />}
          </Fragment>
        ))}
      </div>
      {errore && (
        <p className="invt-err" role="alert">
          {errore}
        </p>
      )}
      <div className="speed-dialog-actions">
        <span className="spacer" />
        <button type="button" className="btn" onClick={onAnnulla} disabled={invio}>
          Annulla
        </button>
        <button type="submit" className="btn primary" disabled={!puoi}>
          {invio && <Caricamento size={16} />}
          OK, salva
        </button>
      </div>
    </form>
  );
}

/**
 * Quando cambia, il dialogo di salvataggio rilegge il controllo: lettura o analisi nuove, o un PC salvato con
 * questa analisi. Anche quello scritto dopo un OK rimasto senza risposta, che la barra trova rileggendo lo stato:
 * il dialogo non resta su «PC nuovo» con il PC già scritto.
 */
export const chiaveControllo = (c?: StatoInventario['corrente']) => (c ? `${c.lettura}\n${c.analisi}\n${c.salvato}` : '');

/**
 * Dialogo di salvataggio: legge il controllo dall'agente, lo rilegge con «Riprova» e dopo un
 * rifiuto. Durante l'invio non si chiude (Esc e «Annulla» spento): un salvataggio partito non
 * si ferma, e il tecnico deve vederne l'esito.
 */
export function DialogoSalva({ inv, onChiudi }: { inv: Inventario; onChiudi: () => void }) {
  const { stato, modifiche } = useSyncExternalStore(inv.ascolta, inv.leggi, inv.leggi);
  const toast = useToast();
  const occupato = useRef(false);
  const [controllo, setControllo] = useState<ControlloInv | null>(null);
  const [errore, setErrore] = useState('');
  const [giro, setGiro] = useState(0);
  const chiave = chiaveControllo(stato?.corrente);

  useEffect(() => {
    let vivo = true;
    let t: ReturnType<typeof setTimeout> | undefined;
    controlloInventario().then(
      (c) => {
        if (!vivo) return;
        setControllo(c);
        setErrore('');
        // Finché l'agente legge, il controllo si rilegge da sé.
        if (c.lettura === 'in corso') t = setTimeout(() => setGiro((g) => g + 1), 2000);
      },
      (e) => {
        if (!vivo) return;
        setControllo(null);
        setErrore(readError(e));
      },
    );
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [chiave, giro]);
  useEffect(() => () => inv.tocca(false), [inv]);

  if (!stato?.scelta) return null;
  const struttura = stato.scelta.nome;
  return (
    <Modale titolo={titoloSalva(struttura)} onChiudi={() => !occupato.current && onChiudi()} clicFuori={false}>
      <ContenutoSalva
        stato={stato}
        modifiche={modifiche}
        controllo={controllo}
        errore={errore}
        onTocco={() => inv.tocca(true)}
        onRiprova={() => {
          setControllo(null);
          setErrore('');
          rileggiPC()
            .then(() => inv.ricarica())
            .catch((e) => toast(`Lettura non avviata: ${readError(e)}`, 'error'))
            .finally(() => setGiro((g) => g + 1));
        }}
        onSalva={async (r) => {
          occupato.current = true;
          try {
            const es = await inv.salva(r);
            onChiudi();
            toast(...esitoScrittura(`PC salvato in «${struttura}» come «${es.nome}»`, es.avviso));
          } catch (e) {
            setGiro((g) => g + 1); // per esempio un 409: i dati sono cambiati, il controllo si rilegge
            throw e;
          } finally {
            occupato.current = false;
          }
        }}
        onAnnulla={onChiudi}
      />
    </Modale>
  );
}
