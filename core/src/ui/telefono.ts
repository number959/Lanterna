import { NOMI, type PaginaId } from './cielo/figure';

// L'app Android mostra questa stessa pagina: quello che sa solo Android arriva dal guscio
// (docs/superpowers/specs/2026-12-25-app-android-design.md, §5).

export type ReteTelefono = 'wifi' | 'cavo' | 'mobile' | 'nessuna';

/** Quello che dà Ponte.stato(), in JSON. */
export interface StatoTelefono {
  modello: string;
  android: string;
  api: number;
  versione: string;
  posizione: 'precisa' | 'approssimativa' | 'no';
  /** false: Android non mostra più la richiesta, si passa dalle impostazioni dell'app. */
  chiedibile: boolean;
  posizioneAccesa: boolean;
  /** La rete che si misura e quella da cui il telefono esce su Internet. */
  rete: ReteTelefono;
  predefinita: ReteTelefono;
  /** La rete predefinita si paga a consumo. */
  misurata: boolean;
}

export interface Ponte {
  stato(): string;
  chiediPosizione(): void;
  impostazioni(quale: 'posizione' | 'app' | 'wifi'): void;
  /** Il contenuto in base64; l'esito arriva con l'evento «polaris-salvato». */
  salva(nome: string, tipo: string, base64: string): boolean;
  schermoAcceso(si: boolean): void;
  tema(scuro: boolean): void;
}

declare global {
  interface Window {
    PolarisTelefono?: Ponte;
    /** Il tasto indietro: true se la pagina ha chiuso qualcosa. */
    polarisIndietro?: () => boolean;
  }
}

export const ponte = typeof window === 'undefined' ? undefined : window.PolarisTelefono;
export const TELEFONO = !!ponte;
/** Chi misura, nelle frasi: «PC» e «telefono» vogliono gli stessi articoli. */
export const QUI = TELEFONO ? 'telefono' : 'PC';
/** Sul telefono non si aprono le pagine che descrivono o copiano un PC Windows. */
export const PAGINE = (Object.keys(NOMI) as PaginaId[]).filter((p) => !TELEFONO || ['pc', 'inventario', 'trasferimento'].indexOf(p) < 0);
