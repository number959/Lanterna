import type { Minaccia } from '../ui/api';
import type { Albero, Conteggio, Elenco, Impostazioni, InfoMega, InfoRitorno, InfoTrasferimento, LetturaCopia, Nodo, PianoRitorno, RichiestaRitorno, Riepilogo, Unita, UnitaECopie } from '../ui/trasferimento/tipi';

// Dati dimostrativi della pagina «Trasferimento dati»: lo stesso PC delle altre (sample.ts).

const PC = 'PORTATILE-DEMO';
export const infoDemo: InfoTrasferimento = { amministratore: false, pc: PC, riavvio: true, lavoro: null };

const MB = 1e6;
const conto = (percorso: string, file = 0, mb = 0, soloOnline = 0, mbOnline = 0): Conteggio => ({
  percorso,
  file,
  byte: Math.round(mb * MB),
  soloOnline,
  byteSoloOnline: Math.round(mbOnline * MB),
  nonLette: 0,
});
const nodo = (percorso: string, tipo: Nodo['tipo'] = 'cartella'): Nodo => ({ percorso, nome: percorso.slice(percorso.lastIndexOf('\\') + 1), tipo });

const mario = 'C:\\Users\\mario';
const anna = 'C:\\Users\\anna';
const cartelleMario = [
  conto(`${mario}\\AppData`, 48_312, 11_420),
  conto(`${mario}\\Contacts`, 1, 0.07),
  conto(`${mario}\\Desktop`, 214, 1320),
  conto(`${mario}\\Documents`, 6480, 3140),
  conto(`${mario}\\Downloads`, 318, 2410),
  conto(`${mario}\\Favorites`, 12, 0.004),
  conto(`${mario}\\Links`, 3, 0.002),
  conto(`${mario}\\Music`, 86, 702),
  conto(`${mario}\\OneDrive`, 1120, 905, 346, 2630),
  conto(`${mario}\\Pictures`, 4950, 12_600),
  conto(`${mario}\\Videos`, 41, 8900),
];
const scioltiMario = conto(mario, 9, 2.1);
const profilo = [...cartelleMario, scioltiMario].reduce(
  (t, c) => ({ ...t, file: t.file + c.file, byte: t.byte + c.byte, soloOnline: t.soloOnline + c.soloOnline, byteSoloOnline: t.byteSoloOnline + c.byteSoloOnline }),
  conto(mario),
);
const misure = [
  ...cartelleMario,
  profilo,
  conto('C:\\', 312_480, 214_000),
  conto('C:\\Dati', 1840, 5200),
  conto('C:\\Program Files', 41_200, 28_400),
  conto('C:\\Windows', 168_300, 31_800),
  conto('E:\\', 2210, 15_600),
  conto('F:\\', 9120, 98_000),
];
const misura = (p: string): Conteggio => misure.find((c) => c.percorso === p) ?? conto(p);

const elenchi: Record<string, Elenco> = {
  [mario]: {
    nodi: [...cartelleMario.map((c) => nodo(c.percorso)), nodo(`${mario}\\Menu Avvio`, 'collegamento')].sort((a, b) => a.nome.toLowerCase().localeCompare(b.nome.toLowerCase())),
    sciolti: scioltiMario,
  },
  'C:\\': {
    nodi: [nodo('C:\\$Recycle.Bin', 'sistema'), ...['Dati', 'Program Files', 'Users', 'Windows'].map((n) => nodo(`C:\\${n}`))],
    sciolti: conto('C:\\', 2, 0.1),
  },
  'C:\\Users': { nodi: [nodo(anna), nodo(mario)], sciolti: conto('C:\\Users', 1, 0.001) },
};

const unita = (p: Pick<Unita, 'radice' | 'etichetta' | 'tipo' | 'fs' | 'libero' | 'totale'> & Partial<Unita>): Unita => ({ cluster: 4096, sistema: false, diPartenza: false, ...p });

const albero: Albero = {
  utenti: [
    { nome: 'anna', percorso: anna, attuale: false, leggibile: false },
    { nome: 'mario', percorso: mario, attuale: true, leggibile: true },
  ],
  dischi: [
    { percorso: 'C:\\', nome: 'Disco di Windows (C:)', tipo: 'cartella' },
    { percorso: 'E:\\', nome: 'KINGSTON (E:)', tipo: 'cartella' },
    { percorso: 'F:\\', nome: 'Disco esterno (F:)', tipo: 'cartella' },
  ],
  selezione: { segni: { [mario]: true, [`${mario}\\AppData`]: false }, sciolti: {} },
};

const unitaECopie: UnitaECopie = {
  unita: [
    unita({ radice: 'C:\\', etichetta: 'Windows', tipo: 'fisso', fs: 'NTFS', libero: 297e9, totale: 511e9, sistema: true }),
    unita({ radice: 'E:\\', etichetta: 'KINGSTON', tipo: 'rimovibile', fs: 'exFAT', libero: 41.2e9, totale: 57.8e9, diPartenza: true }),
    unita({ radice: 'F:\\', etichetta: 'Disco esterno', tipo: 'fisso', fs: 'NTFS', libero: 902e9, totale: 1000e9 }),
  ],
  copie: [
    {
      percorso: `E:\\SalvaDati_${PC}_2026-12-14_0915`,
      nome: `SalvaDati_${PC}_2026-12-14_0915`,
      origine: 'polaris',
      chiave: { esito: 'COMPLETATA: tutti i 12.904 file copiati e verificati', pc: PC, totale: 'copiati 12.904 file, 28,7 GB', stato: 'ok' },
      manifesto: 'Verifica_SalvaDati.sha256',
      data: '2026-12-14T09:15:00',
      mega: { stato: 'ok', account: 'copie@esempio.it', dove: `STARNET Vega/SalvaDati_${PC}_2026-12-14_0915`, quando: '14/12/2026 11:02' },
    },
    {
      percorso: 'F:\\SalvaDati_RECEPTION_2026-11-30_1740',
      nome: 'SalvaDati_RECEPTION_2026-11-30_1740',
      origine: 'iso',
      chiave: { esito: 'COMPLETATA CON ERRORI: 3 file non copiati', pc: 'RECEPTION', totale: 'copiati 8.211 file, 15,2 GB', stato: 'avvisi' },
      manifesto: 'Verifica_SalvaDati.md5',
      data: '2026-11-30T17:40:00',
    },
  ],
  proposta: 'E:\\',
};

// ---- Ritorno: il PC nuovo ha Desktop, Documenti e Immagini in OneDrive.

const letture: LetturaCopia[] = [
  {
    origine: 'polaris',
    profili: [{ nome: 'mario', file: 13_234, byte: 29_974 * MB }],
    radici: [
      { radice: 'D:\\Foto', file: 1840, byte: 5200 * MB, puoTornare: true },
      { radice: 'D:\\Gestionale', file: 312, byte: 1100 * MB, puoTornare: true },
    ],
    suggerite: { profilo: 'mario', assegnate: { 'D:\\Foto': 'Pictures' }, inOriginale: [], oneDrive: '', server: '', vecchiaOneDrive: false, appData: false, nascostiSistema: false, rileggi: false, zona: true, parallelo: 0 },
    avvisi: [],
  },
  {
    origine: 'iso',
    profili: [
      { nome: 'anna', file: 5102, byte: 9400 * MB },
      { nome: 'mario', file: 3109, byte: 5800 * MB },
    ],
    radici: [],
    suggerite: { profilo: '', assegnate: {}, inOriginale: [], oneDrive: '', server: '', vecchiaOneDrive: false, appData: false, nascostiSistema: false, rileggi: false, zona: true, parallelo: 0 },
    avvisi: ['La copia è finita con errori: i file che mancano sono nel suo rapporto.'],
  },
];

const DATI = `${mario}\\Dati dal PC vecchio`;
/** Le cartelle di mario che il PC nuovo tiene in OneDrive. */
const nuvola: [string, number, number][] = [['Desktop', 214, 1320], ['Documenti', 6480, 3140], ['Immagini', 4950, 12_600]];

/** La cartella che si «sceglie» per il controllo virus. */
export const CARTELLA_DEMO = `${mario}\\Downloads`;
/** Il file infetto della copia di mario, e se il controllo l'ha già trovato. */
const INFETTO = { file: `E:\\SalvaDati_${PC}_2026-12-14_0915\\C\\Users\\mario\\Downloads\\attivatore.zip`, mb: 3.4 };
let trovato = false;

/** Come il piano dell'agente, per la copia di mario. */
function piano({ scelte: s }: RichiestaRitorno): PianoRitorno {
  const riepiloghi: Riepilogo[] = [];
  const va = (dest: string, file: number, mb: number, p: Partial<Riepilogo> = {}) => {
    const r = riepiloghi.find((x) => x.dest === dest);
    if (r) Object.assign(r, { file: r.file + file, byte: r.byte + mb * MB });
    else riepiloghi.push({ dest, file, byte: mb * MB, presenti: 0, conflitti: 0, nomiCorretti: 0, lunghi: 0, esclusi: 0, libero: 297e9, margine: 25.6e9, basta: true, ...p });
  };
  if (s.oneDrive === 'onedrive') for (const [n, file, mb] of nuvola) va(`${mario}\\OneDrive\\${n}`, file, mb);
  va(`${mario}\\Downloads`, trovato ? 317 : 318, trovato ? 2410 - INFETTO.mb : 2410, { presenti: 12, conflitti: 1 });
  va(`${mario}\\Music`, 86, 702);
  va(`${mario}\\Videos`, 41, 8900);
  if (s.oneDrive === 'dati') for (const [, file, mb] of nuvola) va(DATI, file, mb);
  for (const { radice, file, byte } of letture[0].radici) va(s.inOriginale.includes(radice) ? radice : DATI, file, byte / MB);
  if (s.appData) va(DATI, 48_312, 11_420);
  if (s.vecchiaOneDrive) va(DATI, 1120, 905);
  return {
    riepiloghi,
    avvisi: [],
    domande: s.oneDrive ? [] : ['onedrive'],
    oneDrive: { file: 11_644, byte: 17_060 * MB },
    server: { file: 0, byte: 0 },
    esclusi: [
      ...(trovato ? [{ regola: 'minaccia trovata da Microsoft Defender', file: 1, byte: INFETTO.mb * MB }] : []),
      ...(s.appData ? [] : [{ regola: 'AppData del vecchio profilo', file: 48_312, byte: 11_420 * MB }]),
      ...(s.vecchiaOneDrive ? [] : [{ regola: 'vecchia cartella OneDrive', file: 1120, byte: 905 * MB }]),
    ],
    esempi: [{ rel: 'C/Users/mario/Downloads/listino.pdf', dest: `${mario}\\Downloads\\listino (dal PC vecchio).pdf`, nota: "c'è già un file diverso" }],
    dati: DATI,
  };
}

let impostazioni: Impostazioni = { verifica: 'completa', oneDrive: false, parallelo: 0 };

/** Risponde come l'agente, senza leggere né scrivere niente. */
export const agenteDemo = {
  albero: async () => albero,
  figli: async (percorso: string): Promise<Elenco> => {
    if (percorso === anna) throw new Error('Windows non la lascia aprire: Accesso negato. Per copiarla riavvia Polaris come amministratore (pulsante in alto).');
    return elenchi[percorso] ?? { nodi: [], sciolti: misura(percorso) };
  },
  misure: async (percorsi: string[], _signal?: AbortSignal) => ({ misure: percorsi.map(misura) }),
  unita: async () => unitaECopie,
  nome: async (radice: string, nome: string) => ({ nome, percorso: `${radice}SalvaDati_${nome.trim().replace(/\s+/g, '_') || PC}_2026-12-21_1530` }),
  impostazioni: async () => impostazioni,
  salva: async (i: Partial<Impostazioni>) => (impostazioni = { ...impostazioni, ...i }),
  ritorno: async (): Promise<InfoRitorno> => ({ copie: unitaECopie.copie, utente: 'mario', stessoUtente: true, motivo: '', riapri: true }),
  leggiCopia: async (copia: string) => letture[unitaECopie.copie.findIndex((c) => c.percorso === copia)],
  anteprima: async (r: RichiestaRitorno, _signal?: AbortSignal) => piano(r),
  /** Il controllo virus di quel percorso: un file infetto, se comprende la copia di mario. */
  controlla: (percorso: string): Minaccia[] => {
    if (INFETTO.file.indexOf(percorso)) return [];
    trovato = true;
    return [{ name: 'HackTool:Win32/AutoKMS', files: [INFETTO.file] }];
  },
  mega: async (): Promise<InfoMega> => ({ accesso: true, email: 'copie@esempio.it', attesa: 0, messaggio: '', spazio: { usato: 6.1e9, totale: 21.5e9 }, copie: unitaECopie.copie }),
};
