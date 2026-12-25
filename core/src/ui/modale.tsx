import { m } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, ReactPortal } from 'react';
import { createPortal } from 'react-dom';
import { spring } from './motion';
import { useIndietro } from './telefono';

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

/**
 * Le fermate di Tab: di un gruppo di radio con una voce scelta resta solo quella, come fa il browser.
 * Senza fermate (tutto disattivato durante l'invio) resta il titolo: altrimenti il browser porterebbe
 * il fuoco fuori dal dialogo, per esempio nel documento stampabile aperto sotto.
 */
export function fermateTab(items: HTMLElement[], titolo?: HTMLElement | null): HTMLElement[] {
  const radio = (e: HTMLElement) => e as HTMLInputElement;
  const scelti = new Set(items.filter((e) => radio(e).type === 'radio' && radio(e).checked).map((e) => radio(e).name));
  const fermate = items.filter((e) => radio(e).type !== 'radio' || radio(e).checked || !scelti.has(radio(e).name));
  return fermate.length || !titolo ? fermate : [titolo];
}

/**
 * Indice di attivo tra le fermate, -1 se non c'è. Un gruppo di radio senza
 * scelta è una fermata sola, come per il browser: all'indietro conta il primo
 * dei radio vicini a quello attivo, in avanti l'ultimo. Solo i vicini: se in
 * mezzo al gruppo c'è altro (il campo del nome nella scelta), il browser si
 * ferma lì.
 */
export function posizioneFuoco(items: HTMLElement[], attivo: Element | null, indietro: boolean): number {
  let i = items.indexOf(attivo as HTMLElement);
  const r = attivo as HTMLInputElement | null;
  if (i < 0 || r?.type !== 'radio' || !r.name) return i;
  const stesso = (e?: HTMLElement) => (e as HTMLInputElement | undefined)?.type === 'radio' && (e as HTMLInputElement).name === r.name;
  const passo = indietro ? -1 : 1;
  while (stesso(items[i + passo])) i += passo;
  return i;
}

/**
 * Dialogo modale: portale in document.body, resto della pagina inerte (né il
 * mouse né la tastiera né i lettori di schermo lo raggiungono), fuoco sul
 * titolo all'apertura (o sul campo con autoFocus), di nuovo sul titolo se
 * si perde e dove era alla chiusura, Tab che resta dentro, Esc che chiama
 * onChiudi; il clic sullo sfondo la chiama solo con clicFuori. Un clic sul
 * testo mette il fuoco sul riquadro (tabIndex -1): il testo si seleziona e
 * il dialogo non scorre.
 */
export function Modale({ titolo, onChiudi, children, className, clicFuori = true }: {
  titolo: ReactNode;
  onChiudi: () => void;
  children: ReactNode;
  className?: string;
  /** false: il clic sullo sfondo non fa nulla, dove chiudere vorrebbe dire scegliere o perdere i campi scritti. */
  clicFuori?: boolean;
}): ReactPortal {
  const box = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const id = useId();
  // Preso al primo rendering: dopo, il fuoco può già essere su un campo con autoFocus del dialogo.
  const [prev] = useState(() => document.activeElement as HTMLElement | null);
  useIndietro(onChiudi);

  useEffect(() => {
    const root = document.getElementById('root');
    const b = box.current;
    // Fuoco perso (un campo disattivato durante l'invio, «Riprova» che sparisce): finirebbe su
    // body, dove Esc non arriva al dialogo. Torna sul titolo, senza far scorrere il dialogo:
    // l'errore in fondo, vicino ai pulsanti, resta in vista.
    const perso = (e: FocusEvent) => {
      if (!e.relatedTarget)
        setTimeout(() => {
          if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
        });
    };
    b?.addEventListener('focusout', perso);
    if (aperti++ === 0) {
      giaFerma = document.documentElement.classList.contains('pdoc-open');
      root?.setAttribute('inert', '');
      document.documentElement.classList.add('pdoc-open');
    }
    if (!b?.contains(document.activeElement)) title.current?.focus();
    return () => {
      b?.removeEventListener('focusout', perso);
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
    const items = fermateTab(Array.from(box.current.querySelectorAll<HTMLElement>(FOCUSABLE)), title.current);
    const i = prossimoFuoco(items.length, posizioneFuoco(items, document.activeElement, e.shiftKey), e.shiftKey);
    if (i >= 0) {
      e.preventDefault();
      items[i].focus({ preventScroll: items[i] === title.current }); // il titolo, come in perso
    }
  };

  return createPortal(
    <div className="pdoc-portal modal-portal" onKeyDown={onKeyDown}>
      {/* Il clic sullo sfondo non toglie il fuoco al dialogo. */}
      <m.div className="pdoc-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onMouseDown={(e) => e.preventDefault()} onClick={clicFuori ? onChiudi : undefined} aria-hidden="true" />
      <m.div
        ref={box}
        className={className ? `modal-dialog ${className}` : 'modal-dialog'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1, transition: spring.smooth }}
      >
        <h2 id={`${id}-title`} ref={title} tabIndex={-1}>{titolo}</h2>
        {children}
      </m.div>
    </div>,
    document.body,
  );
}
