import type { Conteggio, Selezione } from './tipi';

// Che cosa copiare: le stesse regole dell'agente (windows/internal/trasferimento/copia/selezione.go). Per ogni cartella
// vale il segno più vicino risalendo il percorso; i file sciolti hanno un segno a parte, altrimenti seguono la cartella.

/** Percorso senza maiuscole e senza separatore in fondo, che resta solo nella radice di un'unità. */
export function chiave(p: string): string {
  const k = p.toLowerCase().replace(/\//g, '\\').replace(/\\+$/, '');
  return /^[a-z]:$/.test(k) ? `${k}\\` : k;
}

/** La chiave della cartella che contiene k, o "" se k è una radice. */
function sopra(k: string): string {
  const i = k.replace(/\\$/, '').lastIndexOf('\\');
  return i > 0 ? chiave(k.slice(0, i)) : '';
}

const normali = (m: Record<string, boolean>) => new Map(Object.entries(m).map(([p, v]) => [chiave(p), v]));

function inclusa(segni: Map<string, boolean>, k: string): boolean {
  for (let d = k; d; d = sopra(d)) {
    const v = segni.get(d);
    if (v !== undefined) return v;
  }
  return false;
}

/** Vero se k è la cartella d, o sta sotto. */
const dentro = (k: string, d: string) => k === d || k.startsWith(d.endsWith('\\') ? d : `${d}\\`);

/** Spunta piena, vuota, o trattino se sotto c'è un segno contrario. */
export function statoCasella(s: Selezione, percorso: string): 'true' | 'false' | 'mixed' {
  const segni = normali(s.segni);
  const d = chiave(percorso);
  const v = inclusa(segni, d);
  const contrario = [...segni, ...normali(s.sciolti)].some(([k, x]) => x !== v && dentro(k, d));
  return contrario ? 'mixed' : v ? 'true' : 'false';
}

/** Vero se la cartella si copia, a parte i segni che ha sotto. */
export const cartellaInclusa = (s: Selezione, percorso: string): boolean => inclusa(normali(s.segni), chiave(percorso));

/** Vero se si copiano i file che stanno direttamente nella cartella. */
export const statoSciolti = (s: Selezione, percorso: string): boolean =>
  normali(s.sciolti).get(chiave(percorso)) ?? cartellaInclusa(s, percorso);

/** Le voci di m, per percorso, che non sono da togliere. */
export const senza = <T>(m: Record<string, T>, togli: (k: string) => boolean): Record<string, T> =>
  Object.fromEntries(Object.entries(m).filter(([p]) => !togli(chiave(p))));

/** Mette o toglie la spunta a una cartella: i segni che ha sotto si cancellano. */
export function segna(s: Selezione, percorso: string, incluso: boolean): Selezione {
  const sotto = (k: string) => dentro(k, chiave(percorso));
  return { segni: { ...senza(s.segni, sotto), [percorso]: incluso }, sciolti: senza(s.sciolti, sotto) };
}

export const segnaSciolti = (s: Selezione, percorso: string, incluso: boolean): Selezione => ({
  segni: s.segni,
  sciolti: { ...senza(s.sciolti, (k) => k === chiave(percorso)), [percorso]: incluso },
});

export const vuota = (s: Selezione): boolean => ![...Object.values(s.segni), ...Object.values(s.sciolti)].includes(true);

/** I segni che cambiano qualcosa rispetto alla cartella che li contiene. */
function cambi(s: Selezione): [string, boolean][] {
  const segni = normali(s.segni);
  return Object.entries(s.segni).filter(([p, v]) => v !== inclusa(segni, sopra(chiave(p))));
}

/** Le cartelle di cui serve il conto per il totale: quelle scelte e quelle da togliere. */
export const daContare = (s: Selezione): string[] => cambi(s).map(([p]) => p);

export interface Somma {
  file: number;
  byte: number;
  soloOnline: number;
  byteSoloOnline: number;
  /** Qualche cartella non si è potuta leggere. */
  parziale: boolean;
}

/** Quanto si copia, dai conti delle cartelle e dei file sciolti (per chiave); null finché ne manca uno. */
export function somma(s: Selezione, misure: Record<string, Conteggio>, sciolti: Record<string, Conteggio>): Somma | null {
  const segni = normali(s.segni);
  const voci = [
    ...cambi(s).map(([p, v]) => [misure[chiave(p)], v] as const),
    ...Object.entries(s.sciolti)
      .filter(([p, v]) => v !== inclusa(segni, chiave(p)))
      .map(([p, v]) => [sciolti[chiave(p)], v] as const),
  ];
  const t: Somma = { file: 0, byte: 0, soloOnline: 0, byteSoloOnline: 0, parziale: false };
  for (const [c, v] of voci) {
    if (!c) return null;
    const verso = v ? 1 : -1;
    t.file += verso * c.file;
    t.byte += verso * c.byte;
    t.soloOnline += verso * c.soloOnline;
    t.byteSoloOnline += verso * c.byteSoloOnline;
    if (c.nonLette || c.errore) t.parziale = true;
  }
  return t;
}
