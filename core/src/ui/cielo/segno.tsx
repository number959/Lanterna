import type { Severity } from '../../engine';
import type { Tono } from './figure';

/** Come si legge un giudizio a voce alta; quello che manca lo dice già il testo. */
export const PAROLA: Record<Tono, string> = { ok: 'bene', niente: '', attesa: 'in attesa', attenzione: 'attenzione', problema: 'problema' };
export const DI: Record<Severity, Tono> = { ok: 'ok', info: 'ok', warn: 'attenzione', crit: 'problema', unknown: 'niente' };

export const QUATTRO = 'M12 0C12.6 8 16 11.4 24 12 16 12.6 12.6 16 12 24 11.4 16 8 12.6 0 12 8 11.4 11.4 8 12 0Z';

/** Il segno di un giudizio è la sua stella: quattro punte se sta bene, gonfia e senza punte se no, vuota se non si sa. */
export const Segno = ({ tono, info }: { tono: Tono; info?: boolean }) => (
  <span className="segno" data-tono={tono}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {tono === 'problema' ? (
        <circle cx="12" cy="12" r="8.5" />
      ) : tono === 'attenzione' ? (
        <>
          <circle cx="12" cy="12" r="5" />
          <path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21" />
        </>
      ) : (
        <path className={tono === 'ok' ? 'piena' : undefined} d={QUATTRO} />
      )}
      {info && <circle cx="19.5" cy="4.5" r="2" />}
    </svg>
    <span className="sr-only">{PAROLA[tono]}</span>
  </span>
);
