import { m } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, ReactPortal } from 'react';
import { createPortal } from 'react-dom';
import { spring } from './motion';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Dialoghi aperti: la pagina resta inerte e senza scorrimento finché ne è aperto uno. */
let aperti = 0;
/** pdoc-open c'era già (documento stampabile aperto sotto): alla chiusura resta. */
let giaFerma = false;

/**
 * Indice dell'elemento da mettere a fuoco con Tab tra gli n del dialogo, o -1
 * se il browser può fare da solo. attivo è l'indice dell'elemento a fuoco, -1
 * se il fuoco è fuori dall'elenco (titolo compreso).
 */
export function prossimoFuoco(n: number, attivo: number, indietro: boolean): number {
  if (n <= 0) return -1;
  if (indietro) return attivo <= 0 ? n - 1 : -1;
  return attivo < 0 || attivo === n - 1 ? 0 : -1;
}

/** Le fermate di Tab: di un gruppo di radio con una voce scelta resta solo quella, come fa il browser. */
export function fermateTab(items: HTMLElement[]): HTMLElement[] {
  const radio = (e: HTMLElement) => e as HTMLInputElement;
  const scelti = new Set(items.filter((e) => radio(e).type === 'radio' && radio(e).checked).map((e) => radio(e).name));
  return items.filter((e) => radio(e).type !== 'radio' || radio(e).checked || !scelti.has(radio(e).name));
}

/**
 * Dialogo modale: portale in document.body, resto della pagina inerte (né il
 * mouse né la tastiera né i lettori di schermo lo raggiungono), fuoco sul
 * titolo all'apertura (o sul campo con autoFocus) e di nuovo dove era alla
 * chiusura, Tab che resta dentro,
 * Esc e clic sullo sfondo che chiamano onChiudi.
 */
export function Modale({ titolo, icona, onChiudi, children, className }: {
  titolo: ReactNode;
  icona?: ReactNode;
  onChiudi: () => void;
  children: ReactNode;
  className?: string;
}): ReactPortal {
  const box = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const id = useId();
  // Preso al primo rendering: dopo, il fuoco può già essere su un campo con autoFocus del dialogo.
  const [prev] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const root = document.getElementById('root');
    if (aperti++ === 0) {
      giaFerma = document.documentElement.classList.contains('pdoc-open');
      root?.setAttribute('inert', '');
      document.documentElement.classList.add('pdoc-open');
    }
    if (!box.current?.contains(document.activeElement)) title.current?.focus();
    return () => {
      if (--aperti === 0) {
        root?.removeAttribute('inert');
        if (!giaFerma) document.documentElement.classList.remove('pdoc-open');
      }
      prev?.focus();
    };
  }, [prev]);

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onChiudi();
      return;
    }
    if (e.key !== 'Tab' || !box.current) return;
    const items = fermateTab(Array.from(box.current.querySelectorAll<HTMLElement>(FOCUSABLE)));
    const i = prossimoFuoco(items.length, items.indexOf(document.activeElement as HTMLElement), e.shiftKey);
    if (i >= 0) {
      e.preventDefault();
      items[i].focus();
    }
  };

  return createPortal(
    <div className="pdoc-portal modal-portal" onKeyDown={onKeyDown}>
      <m.div className="pdoc-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={onChiudi} aria-hidden="true" />
      <m.div
        ref={box}
        className={className ? `modal-dialog ${className}` : 'modal-dialog'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1, transition: spring.smooth }}
      >
        <h2 id={`${id}-title`} ref={title} tabIndex={-1}>
          {icona} {titolo}
        </h2>
        {children}
      </m.div>
    </div>,
    document.body,
  );
}
