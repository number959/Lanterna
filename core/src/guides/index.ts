import type { Block, Chapter, ChapterId, GlossaryTerm, Guide } from './types';
import { fondamenti } from './fondamenti';
import { wifi } from './wifi';
import { cablata } from './cablata';
import { servizi } from './servizi';
import { sicurezza } from './sicurezza';
import { complesse } from './complesse';
import { diagnosi } from './diagnosi';
import { glossario } from './glossario';
import { pc } from './pc';
import { trasferimento } from './trasferimento';
import { uso } from './uso';
import { telefono } from './telefono';
import { basi } from './basi';
import { misuraBase } from '../engine/kb/telefono';
import { cerca } from './cerca';
import type { Voce } from './cerca';

export type * from './types';
export { fold } from './cerca';
export { PERCORSI } from './percorsi';
export type { Percorso } from './percorsi';

export const CHAPTERS: Chapter[] = [
  { id: 'uso', title: 'Usare STARNET Polaris', summary: 'Da dove cominciare a leggere, primi passi, le sezioni del programma, la mappa della rete, piano d\'azione ed esportazioni, strumenti avanzati, riga di comando e domande frequenti.' },
  { id: 'basi', title: 'Le basi dell\'informatica', summary: 'Da zero, con parole semplici: che cos\'è un computer, bit e byte, Windows e le sue scorciatoie, file e cartelle, programmi e licenze, foto e video, vista e postura, consumi e smaltimento.' },
  { id: 'pc', title: 'Il computer', summary: 'Come funziona un PC, dischi HDD e SSD e la loro salute, cosa occupa spazio e come liberarlo, test di velocità, memoria, avvio, processi e firme digitali, tutto ciò che parte da solo, requisiti di Windows 11, aggiornamenti, registro eventi, schermate blu e minidump, batteria e il metodo per un PC lento.' },
  { id: 'trasferimento', title: 'Trasferimento dati', summary: 'Copiare le cartelle di un PC su una penna USB o un disco esterno, controllare che la copia sia buona, recuperare i file rimasti fuori e rimettere tutto sul PC nuovo.' },
  { id: 'fondamenti', title: 'Fondamenti', summary: 'Come funziona una rete: livelli, indirizzi, DHCP, DNS, instradamento, porte, IPv6 e le misure di qualità.' },
  { id: 'wifi', title: 'Wi-Fi', summary: 'Segnale, bande e canali, standard, sicurezza, progettazione, roaming, più access point, interferenze e misure stanza per stanza.' },
  { id: 'cablata', title: 'Rete cablata', summary: 'Cavi e fibra, switch e VLAN, anelli e ridondanza, PoE, architettura di una rete aziendale.' },
  { id: 'servizi', title: 'Servizi di rete', summary: 'Firewall, VPN, QoS, gestione e monitoraggio, linea Internet, telefonia, stampa e dominio.' },
  { id: 'sicurezza', title: 'Sicurezza', summary: 'Principi, segmentazione, credenziali e aggiornamenti, certificati dei servizi interni, minacce comuni, log e backup.' },
  { id: 'complesse', title: 'Reti complesse e sanità', summary: 'La rete di una clinica: dispositivi medicali, DICOM e HL7, Wi-Fi sanitario, norme, continuità, inventario, scoperta delle VLAN e analisi su larga scala.' },
  { id: 'diagnosi', title: 'Diagnosi', summary: 'Il metodo, gli strumenti di Windows, i problemi tipici con le loro cause e il test di velocità di Internet.' },
];

export const GUIDES: Guide[] = [...uso, ...telefono, ...basi, ...pc, ...trasferimento, ...fondamenti, ...wifi, ...cablata, ...servizi, ...sicurezza, ...complesse, ...diagnosi];

const collator = new Intl.Collator('it', { sensitivity: 'base', numeric: true });
export const GLOSSARY: GlossaryTerm[] = [...glossario].sort((a, b) => collator.compare(a.term, b.term));

const byId = new Map(GUIDES.map((g) => [g.id, g]));

export function guideById(id: string): Guide | undefined {
  return byId.get(id);
}

export function chapterOf(id: ChapterId): Chapter {
  return CHAPTERS.find((c) => c.id === id)!;
}

export function guidesOf(chapter: ChapterId): Guide[] {
  return GUIDES.filter((g) => g.chapter === chapter);
}

/** Guide che spiegano una metrica (chiave della knowledge base). Per quelle del telefono prima le sue, poi quelle di tutti. */
export function guidesForMetric(metric: string): Guide[] {
  const di = (id: string) => GUIDES.filter((g) => g.metrics?.includes(id));
  const base = misuraBase(metric);
  return base === metric ? di(metric) : [...new Set([...di(metric), ...di(base)])];
}

/** Guide che spiegano Polaris sul PC: sul telefono va detto in cima, perché pagine e comandi sono altri. */
export function parlaDelPC(g: Guide): boolean {
  return g.chapter === 'trasferimento' || g.id === 'wifi-stanza-per-stanza' || (g.chapter === 'uso' && !telefono.includes(g) && g.id !== 'percorsi-di-lettura');
}

/** Guide collegate a un'azione del catalogo: quelle dell'app per Android prima sul telefono, in fondo sul PC. */
export function guidesForAction(action: string, sulTelefono = false): Guide[] {
  const tutte = GUIDES.filter((g) => g.actions?.includes(action)), sue = tutte.filter((g) => telefono.includes(g)), altre = tutte.filter((g) => !sue.includes(g));
  return sulTelefono ? [...sue, ...altre] : [...altre, ...sue];
}

/** Guida precedente e successiva nell'ordine di lettura. */
export function neighbours(id: string): { prev?: Guide; next?: Guide } {
  const i = GUIDES.findIndex((g) => g.id === id);
  if (i < 0) return {};
  return { prev: GUIDES[i - 1], next: GUIDES[i + 1] };
}

// ------------------------------------------------------------ markup in linea

export type Inline =
  | { t: 'text'; s: string }
  | { t: 'b'; s: string }
  | { t: 'code'; s: string }
  | { t: 'link'; id: string; s: string };

const INLINE = /\*\*(.+?)\*\*|`([^`]+)`|\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g;

/** Scompone il markup minimo delle guide: **grassetto**, `codice`, [[id]] e [[id|testo]]. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ t: 'text', s: text.slice(last, at) });
    if (m[1] !== undefined) out.push({ t: 'b', s: m[1] });
    else if (m[2] !== undefined) out.push({ t: 'code', s: m[2] });
    else {
      const id = m[3];
      out.push({ t: 'link', id, s: m[4] ?? byId.get(id)?.title ?? id });
    }
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ t: 'text', s: text.slice(last) });
  return out;
}

/** Testo senza markup (ricerca, anteprime, esportazione). */
export function plainText(text: string): string {
  return parseInline(text).map((x) => x.s).join('');
}

/** Tutti i collegamenti [[id]] presenti in un testo. */
export function linksIn(text: string): string[] {
  return parseInline(text).flatMap((x) => (x.t === 'link' ? [x.id] : []));
}

/** Tutti i testi di un blocco, nell'ordine in cui compaiono. */
export function blockTexts(b: Block): string[] {
  switch (b.t) {
    case 'p':
    case 'h':
    case 'code':
      return [b.text];
    case 'note':
      return b.title ? [b.title, b.text] : [b.text];
    case 'list':
      return b.items;
    case 'table':
      return [...(b.caption ? [b.caption] : []), ...b.head, ...b.rows.flat()];
    case 'diagram':
      return [b.caption];
    case 'video': {
      // I testi della videoguida contano per la ricerca e per i collegamenti.
      const v = videoById(b.id);
      return v ? [v.title, v.summary, ...v.scenes.flatMap((s) => [s.title, ...s.narration])] : [];
    }
  }
}

/** Titoli di sezione di una guida, per l'indice laterale. */
export function headingsOf(g: Guide): string[] {
  return g.blocks.flatMap((b) => (b.t === 'h' ? [b.text] : []));
}

/** Tempo di lettura stimato in minuti (circa 180 parole al minuto per testo tecnico). */
export function readingMinutes(g: Guide): number {
  const words = g.blocks.flatMap(blockTexts).join(' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}

// ------------------------------------------------------------------- ricerca

export type SearchHit =
  | { kind: 'guide'; guide: Guide; score: number; snippet?: string }
  | { kind: 'term'; term: GlossaryTerm; score: number };

export type Cosa = { kind: 'guide'; guide: Guide } | { kind: 'term'; term: GlossaryTerm };

let voci: Voce<Cosa>[] | undefined;

/** Articoli e glossario come li legge la ricerca. Si preparano alla prima domanda, non all'apertura. */
export function vociGuida(): Voce<Cosa>[] {
  return (voci ??= [
    ...GUIDES.map((g): Voce<Cosa> => ({ cosa: { kind: 'guide', guide: g }, titolo: g.title, parole: g.tags?.join(', '), riassunto: [g.summary, ...headingsOf(g)].join(' · '), testo: g.blocks.flatMap(blockTexts).map(plainText) })),
    ...GLOSSARY.map((t): Voce<Cosa> => ({ cosa: { kind: 'term', term: t }, titolo: t.full ? `${t.term}, ${t.full}` : t.term, testo: [t.def] })),
  ]);
}

/** Cerca una domanda, scritta anche con parole tue, in articoli e glossario: il primo è il più vicino (vedi cerca.ts). */
export function search(query: string, limit = 30): SearchHit[] {
  return cerca(query, vociGuida(), limit).map(({ cosa, punti, estratto }) => (cosa.kind === 'guide' ? { ...cosa, score: punti, snippet: estratto } : { ...cosa, score: punti }));
}
export { VIDEOS, videoById } from './video';
import { videoById } from './video';
