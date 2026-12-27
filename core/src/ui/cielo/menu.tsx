import { useEffect, useRef, type ReactNode } from 'react';
import { TELEFONO } from '../telefono';
import { icona, NOMI, type PaginaId, type Tono } from './figure';
import { PAROLA, Segno } from './segno';
import { male, type Quadro } from './stelle';

/** Panoramica e Piano ripetono i guasti delle altre pagine: le loro figure restano intere. */
const toni = (id: PaginaId, q: Quadro): (Tono | undefined)[] => (id === 'overview' || id === 'plan' ? [] : q.stelle.map((s) => (male(s.tono) ? s.tono : undefined)));
const peggiore = (v: (Tono | undefined)[]): Tono | undefined => (v.indexOf('problema') >= 0 ? 'problema' : v.find((t) => t));

/** Le pagine, ognuna con la sua costellazione. Nelle finestre strette si apre dalla barra in basso. */
export function Menu({ pagine, pagina, quadri, vai, inCorso, aperto, onAperto, children }: { pagine: PaginaId[]; pagina: PaginaId; quadri: Record<PaginaId, Quadro>; vai: (p: PaginaId) => void; inCorso: readonly PaginaId[]; aperto: boolean; onAperto: (si: boolean) => void; children: ReactNode }) {
  return (
    <>
      <button type="button" className="barra" aria-expanded={aperto} aria-controls="menu" onClick={() => onAperto(!aperto)}>
        <span className="linee" aria-hidden="true">
          {pagine.map((id) => (
            <i key={id} className={id === pagina ? 'qui' : undefined}>
              <Segno tono={peggiore(toni(id, quadri[id])) ?? 'ok'} />
            </i>
          ))}
        </span>
        <span className="dove">
          <span className="sr-only">Apri il menu. Pagina: </span>
          <b>{NOMI[pagina]}</b>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <path d="M4 11.5 9 6.5l5 5" />
          </svg>
        </span>
      </button>
      <nav className="menu" id="menu" aria-label="Pagine">
        <div className="voci">
          {pagine.map((id, i) => {
            const t = toni(id, quadri[id]), p = peggiore(t), tasto = i < 9 ? i + 1 : i === 9 ? 0 : undefined, vive = inCorso.indexOf(id) >= 0, poi = [p && PAROLA[p], vive && 'in corso'].filter(Boolean).join(', ');
            return (
              <button key={id} type="button" data-pag={id} aria-current={id === pagina ? 'page' : undefined} aria-label={poi ? `${NOMI[id]}, ${poi}` : undefined} title={tasto === undefined || TELEFONO ? NOMI[id] : `${NOMI[id]} (tasto ${tasto})`} onClick={() => vai(id)}>
                <i className={vive ? 'batte' : undefined} dangerouslySetInnerHTML={{ __html: icona(id, t) }} />
                <span>{NOMI[id]}</span>
              </button>
            );
          })}
        </div>
        <div className="leve">{children}</div>
      </nav>
    </>
  );
}

export const Leva = ({ su, onSu, title, children }: { su: boolean; onSu: (su: boolean) => void; title?: string; children: ReactNode }) => (
  <button type="button" className="leva" role="switch" aria-checked={su} title={title} onClick={() => onSu(!su)}>
    <i aria-hidden="true" />
    {children}
  </button>
);

/** Un comando che apre altre scelte. Si chiude scegliendo, con Esc, toccando altrove o passando oltre con Tab. */
export function Tendina({ nome, children, resta }: { nome: string; children: ReactNode; resta?: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const d = ref.current!;
    // Al clic finito, non quando il dito scende: chiudendosi sposterebbe il pulsante che si sta toccando.
    const fuori = (e: Event) => void (d.open && !d.contains(e.target as Node) && (d.open = false));
    const conTab = (e: FocusEvent) => (e.target as Element).matches(':focus-visible') && fuori(e);
    const tasto = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !d.open) return;
      e.preventDefault();
      d.open = false;
      d.querySelector('summary')!.focus();
    };
    document.addEventListener('click', fuori);
    document.addEventListener('focusin', conTab);
    document.addEventListener('keydown', tasto);
    return () => {
      document.removeEventListener('click', fuori);
      document.removeEventListener('focusin', conTab);
      document.removeEventListener('keydown', tasto);
    };
  }, []);
  return (
    <details className="tendina" ref={ref} onClick={(e) => !resta && (e.target as Element).closest('.tasto:not(summary)') && (ref.current!.open = false)}>
      <summary className="tasto">{nome}</summary>
      <div>{children}</div>
    </details>
  );
}
