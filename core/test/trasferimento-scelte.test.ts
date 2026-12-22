import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scelteDi } from '../src/ui/trasferimento/scelte';
import type { Scelte } from '../src/ui/trasferimento/scelte';
import { trasferimento } from '../src/ui/trasferimento/stato';
import type { Albero, Conteggio, Copia, Elenco, Impostazioni, InfoTrasferimento, Nodo, Unita, UnitaECopie } from '../src/ui/trasferimento/tipi';

// Scheda «Copia dal PC vecchio»: che cosa chiede all'agente, quando, e che cosa tiene quando la pagina si rimonta.

const mario = 'C:\\Users\\mario';
const appData = `${mario}\\AppData`;
const nodo = (percorso: string, tipo: Nodo['tipo'] = 'cartella'): Nodo => ({ percorso, nome: percorso.split('\\').pop()!, tipo });
const conto = (percorso: string, file = 1, p: Partial<Conteggio> = {}): Conteggio => ({ percorso, file, byte: file * 10, soloOnline: 0, byteSoloOnline: 0, nonLette: 0, ...p });
const albero: Albero = {
  utenti: [
    { nome: 'anna', percorso: 'C:\\Users\\anna', attuale: false, leggibile: false },
    { nome: 'mario', percorso: mario, attuale: true, leggibile: true },
  ],
  dischi: [{ percorso: 'C:\\', nome: 'Disco di Windows (C:)', tipo: 'cartella' }],
  selezione: { segni: { [mario]: true, [appData]: false }, sciolti: {} },
};
const figliMario: Elenco = { nodi: [nodo(appData), nodo(`${mario}\\Documents`), nodo(`${mario}\\Menu Avvio`, 'collegamento'), nodo(`${mario}\\Music`)], sciolti: conto(mario, 4) };
const unita = (lettera: string, p: Partial<Unita> = {}): Unita => ({ radice: `${lettera}:\\`, etichetta: '', tipo: 'rimovibile', fs: 'exFAT', cluster: 131072, libero: 1e9, totale: 2e9, sistema: false, diPartenza: false, ...p });
const C = unita('C', { tipo: 'fisso', fs: 'NTFS', sistema: true });
const E = unita('E', { etichetta: 'KINGSTON', diPartenza: true });
const copia = (percorso: string, p: Partial<Copia> = {}): Copia => ({ percorso, nome: percorso.slice(3), origine: 'polaris', chiave: { esito: 'COMPLETATA', pc: 'PC-01', totale: '', stato: 'ok' }, data: '2026-12-20T15:30:00+01:00', ...p });
const impostazioni: Impostazioni = { verifica: 'rapida', oneDrive: false, parallelo: 0 };
const info = (p: Partial<InfoTrasferimento> = {}): InfoTrasferimento => ({ amministratore: false, pc: 'PC-01', riavvio: true, lavoro: null, ...p });

type Risposta = object | ((corpo: Record<string, unknown>) => unknown);
/** Le risposte dell'agente: «METODO indirizzo» → corpo, o una funzione del corpo mandato. */
let agente: Record<string, Risposta>;
const richieste: { cosa: string; corpo?: Record<string, unknown> }[] = [];
const chiesto = (cosa: string) => richieste.filter((r) => r.cosa === cosa);
const rifiuto = (error: string, status = 409) => new Response(JSON.stringify({ error }), { status });

async function fetchFinta(url: string, init: RequestInit = {}) {
  const cosa = `${init.method ?? 'GET'} ${decodeURIComponent(url).replace('api/trasferimento', '')}`;
  const corpo = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : undefined;
  richieste.push({ cosa, corpo });
  const r = agente[cosa];
  if (!r) throw new Error(`richiesta non prevista: ${cosa}`);
  const fine = Promise.resolve(typeof r === 'function' ? (r as (c?: object) => unknown)(corpo) : r);
  const annullata = new Promise((_, no) => init.signal?.addEventListener('abort', () => no(new DOMException('annullata', 'AbortError'))));
  const x = await Promise.race([fine, annullata]);
  return x instanceof Response ? x : new Response(JSON.stringify(x));
}

let smetti = () => {};
beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-21T15:30:10') });
  vi.stubGlobal('fetch', fetchFinta);
  richieste.length = 0;
  agente = {
    'GET ': info(),
    'GET /copia/albero': albero,
    [`GET /copia/albero?percorso=${mario}`]: figliMario,
    'GET /impostazioni': impostazioni,
    'PUT /impostazioni': (c) => c,
    'GET /unita': { unita: [C, E], copie: [], proposta: 'E:\\' } satisfies UnitaECopie,
    'POST /copia/misure': ({ percorsi }) => ({ misure: (percorsi as string[]).map((p) => conto(p)) }),
    'POST /copia/nome': ({ unita: u, nome }) => ({ nome, percorso: `${u}SalvaDati_${nome}_2026-12-21_1530` }),
    'POST /copia': { started: true },
  };
});
afterEach(() => {
  smetti();
  smetti = () => {};
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const passano = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** La scheda aperta: come fa la pagina, prima lo stato e poi le scelte. */
async function apri(): Promise<Scelte> {
  const t = trasferimento(true);
  await t.dopoAzione();
  const s = scelteDi(t, true);
  smetti = s.segui();
  await passano(0);
  return s;
}

describe('apertura della scheda', () => {
  it('legge cartelle, impostazioni e unità, e propone tutto', async () => {
    const s = await apri();
    const { misure, figli, ...resto } = s.leggi();
    expect(resto).toEqual({
      albero,
      aperte: ['c:\\users\\mario'],
      selezione: albero.selezione,
      unita: [C, E],
      copie: [],
      unitaScelta: 'E:\\',
      nome: 'PC-01',
      aggiorna: '',
      staccate: [],
      destinazione: 'E:\\SalvaDati_PC-01_2026-12-21_1530',
      impostazioni,
      errori: {},
      avvio: false,
      nascosto: false,
    });
    expect(figli).toEqual({ 'c:\\users\\mario': figliMario });
    expect(Object.keys(misure).sort()).toEqual([mario, appData, `${mario}\\Documents`, `${mario}\\Music`].map((p) => p.toLowerCase()).sort());
  });

  it('chi torna sulla pagina ritrova le sue scelte, senza rifare i conti', async () => {
    const s = await apri();
    s.spunta(`${mario}\\Music`, false);
    s.scriviNome('Reception');
    await passano(300);
    smetti();
    const conti = chiesto('POST /copia/misure').length;
    smetti = s.segui();
    await passano(0);
    expect(s.leggi().selezione.segni).toMatchObject({ [`${mario}\\Music`]: false });
    expect(s.leggi().nome).toBe('Reception');
    expect(chiesto('GET /copia/albero')).toHaveLength(1);
    expect(chiesto('POST /copia/misure')).toHaveLength(conti);
  });

  it('se l\'agente non risponde lo dice, e riprova da sola', async () => {
    agente['GET /copia/albero'] = () => rifiuto('Accesso negato.', 500);
    const s = await apri();
    expect(s.leggi()).toMatchObject({ albero: null, errori: { cartelle: 'Accesso negato.' } });
    agente['GET /copia/albero'] = albero;
    await passano(3000);
    expect(s.leggi()).toMatchObject({ albero, errori: {} });
  });

  it('senza agente mostra i dati dimostrativi e non chiede niente', async () => {
    const s = scelteDi(trasferimento(false), false);
    smetti = s.segui();
    s.apri('C:\\');
    s.spunta('C:\\', true);
    s.scegliUnita('F:\\');
    s.scriviNome('Reception');
    s.imposta({ oneDrive: true });
    s.avvia();
    await passano(10_000);
    expect(richieste).toEqual([]);
    expect(s.leggi().destinazione).toContain('F:\\SalvaDati_Reception_');
    expect(s.leggi().aperte).toContain('c:\\');
  });
});

describe('unità', () => {
  it('si rileggono ogni 3 secondi, ma non durante una copia né a pagina chiusa', async () => {
    const s = await apri();
    await passano(9000);
    expect(chiesto('GET /unita')).toHaveLength(4);
    agente['GET '] = info({ lavoro: { tipo: 'copia', inCorso: true, stato: { fase: 'copia', verifica: 'completa', cartella: 'E:\\x', trovati: 1 } } });
    s.avvia();
    await passano(9000);
    expect(chiesto('GET /unita')).toHaveLength(4);
    smetti();
    agente['GET '] = info();
    await passano(9000);
    expect(chiesto('GET /unita')).toHaveLength(4);
  });

  it('la prima penna collegata si sceglie da sola; un\'altra collegata dopo non cambia la destinazione', async () => {
    const D = unita('D', { tipo: 'fisso' });
    agente['GET /unita'] = { unita: [C], copie: [], proposta: '' };
    const s = await apri();
    expect(s.leggi()).toMatchObject({ unitaScelta: '', destinazione: '' });
    agente['GET /unita'] = { unita: [C, D], copie: [], proposta: 'D:\\' };
    await passano(3000);
    expect(s.leggi()).toMatchObject({ unitaScelta: 'D:\\', destinazione: 'D:\\SalvaDati_PC-01_2026-12-21_1530' });
    agente['GET /unita'] = { unita: [C, D, E], copie: [], proposta: 'E:\\' };
    await passano(3000);
    expect(s.leggi().unitaScelta).toBe('D:\\');
    agente['GET /unita'] = { unita: [C, E], copie: [], proposta: 'E:\\' }; // D: l'aveva scelta Polaris
    await passano(3000);
    expect(s.leggi()).toMatchObject({ unitaScelta: 'E:\\', destinazione: 'E:\\SalvaDati_PC-01_2026-12-21_1530' });
  });

  it('staccata quella scelta a mano non ne prende un\'altra, e quando torna è di nuovo quella', async () => {
    const F = unita('F', { etichetta: 'ARCHIVIO' });
    const sua = copia('F:\\SalvaDati_A');
    const collegate = (copie: Copia[], ...u: Unita[]) => {
      agente['GET /unita'] = { unita: [C, E, ...u], copie, proposta: 'E:\\' };
      return passano(3000);
    };
    void collegate([sua], F);
    const s = await apri();
    s.scegliUnita('F:\\');
    await passano(0);
    expect(s.leggi().destinazione).toBe('F:\\SalvaDati_PC-01_2026-12-21_1530');
    s.scegliAggiorna(sua.percorso);
    await collegate([]); // resta una sola unità
    expect(s.leggi()).toMatchObject({ unitaScelta: '', destinazione: '' });
    await collegate([], { ...F, totale: 64e9 }); // un'altra penna sulla stessa lettera
    expect(s.leggi().unitaScelta).toBe('');
    await collegate([], { ...F, errore: 'L\'unità non risponde.' });
    expect(s.leggi().unitaScelta).toBe('');
    await collegate([sua], { ...F, libero: 1 });
    expect(s.leggi()).toMatchObject({ unitaScelta: 'F:\\', aggiorna: sua.percorso, destinazione: 'F:\\SalvaDati_PC-01_2026-12-21_1530' });
  });

  it('un clic sull\'unità già proposta è una scelta, e tiene la copia da aggiornare', async () => {
    const vega = copia('E:\\SalvaDati_B', { origine: 'vega' });
    agente['GET /unita'] = { unita: [C, E], copie: [vega], proposta: 'E:\\' };
    const s = await apri();
    s.scegliUnita('E:\\');
    agente['GET /unita'] = { unita: [C, unita('F')], copie: [], proposta: 'F:\\' };
    await passano(3000);
    expect(s.leggi().unitaScelta).toBe('');
    agente['GET /unita'] = { unita: [C, E], copie: [vega], proposta: 'E:\\' };
    await passano(3000);
    s.scegliAggiorna(vega.percorso);
    s.scegliUnita('E:\\');
    expect(s.leggi()).toMatchObject({ unitaScelta: 'E:\\', aggiorna: vega.percorso });
  });

  it('il disco di Windows e un\'unità che non risponde non si scelgono da sole', async () => {
    agente['GET /unita'] = { unita: [C, unita('F', { errore: 'L\'unità non risponde.' })], copie: [], proposta: '' };
    const s = await apri();
    expect(s.leggi()).toMatchObject({ unitaScelta: '', destinazione: '' });
  });

  it('un disco nuovo entra nell\'albero; uno staccato si porta via i suoi conti, e le sue spunte tornano con lui', async () => {
    const D = unita('D', { etichetta: 'Dati', tipo: 'fisso' });
    const s = await apri();
    const conD: Albero = { ...albero, dischi: [...albero.dischi, { percorso: 'D:\\', nome: 'Unità D:', tipo: 'cartella' }] };
    agente['GET /copia/albero'] = conD;
    agente['GET /copia/albero?percorso=D:\\'] = { nodi: [nodo('D:\\Dati')], sciolti: conto('D:\\') };
    agente['GET /unita'] = { unita: [C, D, E], copie: [], proposta: 'E:\\' };
    await passano(3000);
    expect(s.leggi().albero).toEqual(conD);
    expect(s.leggi().selezione).toEqual(albero.selezione);
    s.apri('D:\\');
    s.spunta('D:\\Dati', true);
    s.spuntaSciolti('D:\\', true);
    await passano(0);
    expect(Object.keys(s.leggi().misure)).toContain('d:\\dati');
    agente['GET /copia/albero'] = albero;
    agente['GET /unita'] = { unita: [C, E], copie: [], proposta: 'E:\\' };
    await passano(3000);
    expect(s.leggi()).toMatchObject({ albero, aperte: ['c:\\users\\mario'] });
    expect(s.leggi().selezione).toEqual(albero.selezione);
    expect(s.leggi().staccate.map((x) => x.unita)).toEqual([D]);
    expect([...Object.keys(s.leggi().misure), ...Object.keys(s.leggi().figli)].filter((k) => k.startsWith('d:'))).toEqual([]);
    agente['GET /copia/albero'] = conD;
    agente['GET /unita'] = { unita: [C, { ...D, etichetta: 'Foto' }, E], copie: [], proposta: 'E:\\' }; // un altro disco
    await passano(3000);
    expect(s.leggi().selezione).toEqual(albero.selezione);
    expect(s.leggi().staccate.map((x) => x.unita)).toEqual([D]);
    agente['GET /unita'] = { unita: [C, { ...D, libero: 1 }, E], copie: [], proposta: 'E:\\' };
    await passano(3000);
    expect(s.leggi().selezione).toEqual({ segni: { ...albero.selezione.segni, 'D:\\Dati': true }, sciolti: { 'D:\\': true } });
    expect(s.leggi().staccate).toEqual([]);
    expect(Object.keys(s.leggi().misure)).toContain('d:\\dati'); // ricontata
  });

  it('su un altro disco con la stessa lettera le spunte non valgono; se il disco tace un momento restano', async () => {
    const D = unita('D', { etichetta: 'Dati', tipo: 'fisso' });
    const dischi = (...u: Unita[]) => {
      agente['GET /unita'] = { unita: [C, E, ...u], copie: [], proposta: 'E:\\' };
    };
    dischi(D);
    const s = await apri();
    s.spunta('D:\\', true);
    const con = s.leggi().selezione;
    dischi({ ...D, etichetta: '', totale: 0, errore: 'L\'unità non risponde.' });
    await passano(3000);
    expect(s.leggi()).toMatchObject({ selezione: con, staccate: [] });
    dischi(D);
    await passano(3000);
    expect(s.leggi()).toMatchObject({ selezione: con, staccate: [] });
    dischi({ ...D, totale: 64e9 });
    await passano(3000);
    expect(s.leggi().selezione).toEqual(albero.selezione);
    expect(s.leggi().staccate.map((x) => x.unita)).toEqual([D]);
  });

  it('un disco staccato senza spunte non si nomina, e «Togli tutto» e «Nuova copia» dimenticano gli altri', async () => {
    const D = unita('D');
    const F = unita('F');
    const dischi = (...u: Unita[]) => {
      agente['GET /unita'] = { unita: [C, E, ...u], copie: [], proposta: 'E:\\' };
      return passano(3000);
    };
    const s = await apri();
    await dischi(D, F);
    s.spunta('D:\\', true);
    s.spunta('F:\\', false);
    await dischi();
    expect(s.leggi().staccate.map((x) => x.unita)).toEqual([D]);
    s.togliTutto();
    expect(s.leggi().staccate).toEqual([]);
    await dischi(D);
    expect(s.leggi().selezione).toEqual({ segni: {}, sciolti: {} });
    s.spunta('D:\\', true);
    await dischi();
    s.nuova();
    await dischi(D);
    expect(s.leggi()).toMatchObject({ selezione: albero.selezione, staccate: [] });
  });

  it('un\'unità che cambia mentre le cartelle si leggono non fa perdere le scelte proposte, e poi entra', async () => {
    const conF: Albero = { ...albero, dischi: [...albero.dischi, { percorso: 'F:\\', nome: 'Unità F:', tipo: 'cartella' }] };
    let rispondi = (_: unknown) => {};
    agente['GET /copia/albero'] = () => new Promise((si) => (rispondi = si));
    const s = await apri();
    agente['GET /unita'] = { unita: [C, E, unita('F')], copie: [], proposta: 'E:\\' };
    await passano(3000);
    rispondi(albero); // partita prima che F: ci fosse
    await passano(0);
    expect(s.leggi()).toMatchObject({ albero, selezione: albero.selezione, impostazioni });
    agente['GET /copia/albero'] = conF;
    await passano(3000);
    expect(s.leggi()).toMatchObject({ albero: conF, selezione: albero.selezione });
    expect(chiesto('GET /copia/albero')).toHaveLength(2);
  });

  it('un\'altra penna con lo stesso nome sulla stessa lettera è un\'altra unità', async () => {
    const s = await apri();
    agente['GET /unita'] = { unita: [C, { ...E, totale: 64e9 }], copie: [], proposta: 'E:\\' };
    await passano(3000);
    expect(chiesto('GET /copia/albero')).toHaveLength(2);
    agente['GET /unita'] = { unita: [C, { ...E, totale: 64e9, libero: 1 }], copie: [], proposta: 'E:\\' };
    await passano(3000);
    expect(s.leggi().unita[1].libero).toBe(1);
    expect(chiesto('GET /copia/albero')).toHaveLength(2); // è cambiato solo lo spazio libero
  });

  it('se non si leggono lo dice, e l\'elenco di prima resta', async () => {
    const s = await apri();
    agente['GET /unita'] = () => Promise.reject(new TypeError('fetch failed'));
    await passano(3000);
    expect(s.leggi().errori.unita).toContain('Polaris non risponde');
    expect(s.leggi().unita).toEqual([C, E]);
    agente['GET /unita'] = { unita: [C, E], copie: [], proposta: 'E:\\' };
    await passano(3000);
    expect(s.leggi().errori).toEqual({});
  });
});

describe('nome della copia', () => {
  it('il percorso si chiede 300 ms dopo l\'ultima battuta, e vale l\'ultima risposta', async () => {
    const s = await apri();
    const prima = chiesto('POST /copia/nome').length;
    const attese: ((v: unknown) => void)[] = [];
    agente['POST /copia/nome'] = () => new Promise((si) => attese.push(si));
    s.scriviNome('R');
    await passano(200);
    s.scriviNome('Re');
    await passano(299);
    expect(chiesto('POST /copia/nome')).toHaveLength(prima);
    await passano(1);
    expect(chiesto('POST /copia/nome').at(-1)?.corpo).toEqual({ unita: 'E:\\', nome: 'Re' });
    s.scriviNome('Rec');
    await passano(300);
    attese[1]({ nome: 'Rec', percorso: 'E:\\SalvaDati_Rec_2026-12-21_1530' });
    attese[0]({ nome: 'Re', percorso: 'E:\\SalvaDati_Re_2026-12-21_1530' });
    await passano(0);
    expect(s.leggi().destinazione).toBe('E:\\SalvaDati_Rec_2026-12-21_1530');
  });

  it('l\'ora del percorso segue l\'orologio', async () => {
    await apri();
    const n = chiesto('POST /copia/nome').length;
    await passano(45_000); // 15:30:55
    expect(chiesto('POST /copia/nome')).toHaveLength(n);
    await passano(9_000); // 15:31:04
    expect(chiesto('POST /copia/nome')).toHaveLength(n + 1);
  });

  it('un nome che la destinazione non accetta resta spiegato', async () => {
    const s = await apri();
    agente['POST /copia/nome'] = () => rifiuto('Ci sono già troppe copie con questo nome.', 422);
    s.scriviNome('X');
    await passano(300);
    expect(s.leggi()).toMatchObject({ destinazione: '', errori: { nome: 'Ci sono già troppe copie con questo nome.' } });
    agente['POST /copia/nome'] = { nome: 'Y', percorso: 'E:\\Y' };
    s.scriviNome('Y');
    await passano(300);
    expect(s.leggi().destinazione).toBe('E:\\Y');
    expect(s.leggi().errori).toEqual({});
  });
});

describe('conti delle cartelle', () => {
  const contate = () => chiesto('POST /copia/misure').flatMap((r) => r.corpo?.percorsi);
  /** I conti finiscono solo quando lo dice il test. */
  function contiLenti() {
    const attese: Record<string, (v: unknown) => void> = {};
    agente['POST /copia/misure'] = ({ percorsi }) => new Promise((si) => (attese[(percorsi as string[])[0]] = si));
    return async (p: string) => {
      attese[p]({ misure: [conto(p)] });
      await passano(0);
    };
  }

  it('chiusa una cartella, quelle che ha dentro non si contano più', async () => {
    const finisci = contiLenti();
    const s = await apri();
    s.apri(mario);
    await finisci(appData);
    await finisci(mario);
    expect(contate()).toEqual([mario, appData]);
  });

  it('due per volta, prima quelli del totale, poi le cartelle scelte che si vedono, una volta sola', async () => {
    const finisci = contiLenti();
    const s = await apri();
    expect(contate()).toEqual([mario, appData]);
    await finisci(appData);
    expect(contate()).toEqual([mario, appData, `${mario}\\Documents`]);
    await finisci(mario);
    await finisci(`${mario}\\Documents`);
    await finisci(`${mario}\\Music`);
    await passano(10_000);
    // Niente collegamenti, niente disco di Windows né altri utenti finché non si scelgono.
    expect(contate()).toEqual([mario, appData, `${mario}\\Documents`, `${mario}\\Music`]);
    s.spunta('C:\\', true);
    expect(contate().slice(4)).toEqual(['C:\\', 'C:\\Users\\anna']);
  });

  it('annullata la copia prima di cominciare, i conti riprendono', async () => {
    agente['POST /copia/misure'] = () => new Promise(() => {});
    const t = trasferimento(true);
    await t.dopoAzione();
    const s = scelteDi(t, true);
    const chiudi = s.segui();
    await passano(0);
    const lavoro = (inCorso: boolean) =>
      info({ lavoro: { tipo: 'copia', inCorso, stato: { fase: inCorso ? 'conferma' : 'finita', verifica: 'completa', cartella: '', trovati: 1 } } });
    agente['GET '] = lavoro(true);
    s.avvia();
    await passano(0);
    chiudi(); // al posto delle scelte c'è il lavoro in corso
    const conti = contate().length;
    agente['GET '] = lavoro(false);
    await t.dopoAzione();
    expect(contate()).toHaveLength(conti);
    smetti = s.segui();
    expect(contate()).toHaveLength(conti + 2);
  });

  it('un conto non riuscito resta scritto accanto alla cartella e non si ripete', async () => {
    agente['POST /copia/misure'] = () => rifiuto('Errore interno.', 500);
    const s = await apri();
    const n = chiesto('POST /copia/misure').length;
    await passano(10_000);
    expect(chiesto('POST /copia/misure')).toHaveLength(n);
    expect(s.leggi().misure['c:\\users\\mario']).toMatchObject({ file: 0, errore: 'Errore interno.' });
  });
});

describe('cartelle', () => {
  it('una che non si apre dice perché, e riaprendola ci riprova', async () => {
    const s = await apri();
    const testo = 'Windows non la lascia aprire: Accesso negato. Per copiarla riavvia Polaris come amministratore (pulsante in alto).';
    const anna = 'GET /copia/albero?percorso=C:\\Users\\anna';
    agente[anna] = () => rifiuto(testo, 422);
    s.apri('C:\\Users\\anna');
    expect(s.leggi().figli['c:\\users\\anna']).toBeUndefined(); // «Leggo la cartella…»
    await passano(0);
    expect(s.leggi().figli['c:\\users\\anna']).toEqual({ errore: testo });
    s.apri('C:\\Users\\anna');
    expect(s.leggi().aperte).toEqual(['c:\\users\\mario']);
    expect(chiesto(anna)).toHaveLength(1);
    agente[anna] = { nodi: [], sciolti: conto('C:\\Users\\anna') };
    s.apri('C:\\Users\\anna');
    await passano(0);
    expect(s.leggi().figli['c:\\users\\anna']).toMatchObject({ nodi: [] });
  });

  it('«Togli tutto» toglie tutte le spunte', async () => {
    const s = await apri();
    s.spuntaSciolti(mario, false);
    s.togliTutto();
    expect(s.leggi().selezione).toEqual({ segni: {}, sciolti: {} });
  });
});

describe('impostazioni', () => {
  it('si salvano a ogni scelta, solo quelle cambiate', async () => {
    const s = await apri();
    s.imposta({ verifica: 'completa' });
    s.imposta({ parallelo: 8 });
    await passano(0);
    expect(chiesto('PUT /impostazioni').map((r) => r.corpo)).toEqual([{ verifica: 'completa' }, { parallelo: 8 }]);
    expect(s.leggi().impostazioni).toEqual({ verifica: 'completa', oneDrive: false, parallelo: 8 });
  });

  it('quelle salvate che arrivano dopo una scelta non la coprono', async () => {
    let rispondi = (_: unknown) => {};
    agente['GET /impostazioni'] = () => new Promise((si) => (rispondi = si));
    const s = await apri();
    s.imposta({ oneDrive: true });
    s.imposta({ parallelo: 2 });
    rispondi({ verifica: 'rapida', oneDrive: false, parallelo: 8 });
    await passano(0);
    expect(s.leggi().impostazioni).toEqual({ verifica: 'rapida', oneDrive: true, parallelo: 2 });
  });

  it('se non si salvano lo dice, e per questa copia valgono lo stesso', async () => {
    agente['PUT /impostazioni'] = () => rifiuto('Non sono riuscito a salvare le impostazioni: Accesso negato.', 500);
    const s = await apri();
    s.imposta({ oneDrive: true });
    await passano(0);
    expect(s.leggi()).toMatchObject({ impostazioni: { oneDrive: true }, errori: { avvio: 'Non sono riuscito a salvare le impostazioni: Accesso negato.' } });
  });
});

describe('avvio della copia', () => {
  const inCorso = info({ lavoro: { tipo: 'copia', inCorso: true, stato: { fase: 'analisi', verifica: 'completa', cartella: '', trovati: 0 } } });

  it('manda tutte le scelte e interrompe i conti', async () => {
    agente['POST /copia/misure'] = () => new Promise(() => {}); // conti lunghi
    const s = await apri();
    s.spuntaSciolti(mario, false);
    s.scriviNome('Reception 1');
    agente['GET '] = inCorso;
    const conti = chiesto('POST /copia/misure').length;
    s.avvia();
    expect(s.leggi().avvio).toBe(true);
    s.avvia(); // il doppio clic non parte due volte
    await passano(10_000);
    expect(chiesto('POST /copia').map((r) => r.corpo)).toEqual([
      { segni: albero.selezione.segni, sciolti: { [mario]: false }, unita: 'E:\\', nome: 'Reception 1', aggiorna: '', ...impostazioni },
    ]);
    expect(chiesto('POST /copia/misure')).toHaveLength(conti);
    expect(s.leggi()).toMatchObject({ avvio: false, nascosto: false, errori: {} });
    expect(Object.values(s.leggi().misure)).toEqual([]);
  });

  it('un rifiuto resta scritto finché si cambia una scelta, e i conti riprendono', async () => {
    agente['POST /copia/misure'] = () => new Promise(() => {});
    agente['POST /copia'] = () => rifiuto('C\'è già una copia in corso.');
    const s = await apri();
    const conti = chiesto('POST /copia/misure').length;
    s.avvia();
    await passano(0);
    expect(s.leggi()).toMatchObject({ avvio: false, errori: { avvio: 'C\'è già una copia in corso.' } });
    expect(chiesto('POST /copia/misure').length).toBe(conti + 2);
    s.scegliUnita('E:\\');
    expect(s.leggi().errori).toEqual({});
  });

  it('aggiornare una copia: solo quelle di questo PC sull\'unità scelta, non quelle di SalvaDati.iso', async () => {
    const buona = copia('E:\\SalvaDati_A', { chiave: { esito: 'COMPLETATA', pc: 'pc-01', totale: '', stato: 'ok' } });
    const vega = copia('E:\\SalvaDati_B', { origine: 'vega' });
    const terza = copia('E:\\SalvaDati_F');
    agente['GET /unita'] = {
      unita: [C, E, unita('F')],
      copie: [buona, copia('E:\\SalvaDati_C', { origine: 'iso' }), copia('E:\\SalvaDati_D', { chiave: { esito: '', pc: 'ALTRO', totale: '', stato: 'ok' } }), copia('F:\\SalvaDati_E'), vega, terza, copia('E:\\SalvaDati_G')],
      proposta: 'E:\\',
    };
    const s = await apri();
    expect(s.aggiornabili()).toEqual([buona, vega, terza]); // le tre più recenti
    s.scegliAggiorna(vega.percorso);
    expect(s.leggi()).toMatchObject({ aggiorna: vega.percorso });
    s.avvia();
    await passano(0);
    expect(chiesto('POST /copia').at(-1)?.corpo).toMatchObject({ aggiorna: vega.percorso, unita: 'E:\\' });
    s.scegliUnita('F:\\');
    expect(s.leggi().aggiorna).toBe('');
  });

  it('la copia da aggiornare che sparisce torna una copia nuova', async () => {
    const vega = copia('E:\\SalvaDati_B', { origine: 'vega' });
    agente['GET /unita'] = { unita: [C, E], copie: [vega], proposta: 'E:\\' };
    const s = await apri();
    s.scegliAggiorna(vega.percorso);
    agente['GET /unita'] = { unita: [C, E, unita('F')], copie: [vega], proposta: 'F:\\' };
    await passano(3000);
    expect(s.leggi()).toMatchObject({ aggiorna: vega.percorso, unitaScelta: 'E:\\' });
    agente['GET /unita'] = { unita: [C, unita('F')], copie: [], proposta: 'F:\\' };
    await passano(3000);
    expect(s.leggi().unitaScelta).toBe(''); // anche la copia da aggiornare è una scelta dell'unità
    agente['GET /unita'] = { unita: [C, E], copie: [], proposta: 'E:\\' };
    await passano(3000);
    expect(s.leggi().aggiorna).toBe('');
  });

  it('«Interrompi» si chiede una volta sola e aspetta che il lavoro si fermi', async () => {
    agente['GET '] = inCorso;
    const t = trasferimento(true);
    await t.dopoAzione();
    agente['DELETE /lavoro'] = () => rifiuto('Errore interno.', 500);
    void t.interrompi();
    expect(t.leggi().interrompe).toBe(true);
    await passano(0);
    expect(t.leggi().interrompe).toBe(false); // si può richiedere
    agente['DELETE /lavoro'] = { stopping: true };
    const letture = chiesto('GET ').length;
    void t.interrompi();
    void t.interrompi();
    await passano(0);
    expect(chiesto('DELETE /lavoro')).toHaveLength(2);
    expect(chiesto('GET ')).toHaveLength(letture + 1); // lo stato si rilegge subito
    expect(t.leggi().interrompe).toBe(true);
    agente['GET '] = info({ lavoro: { tipo: 'copia', inCorso: false, stato: { fase: 'finita', verifica: 'completa', cartella: '', trovati: 1 } } });
    await t.dopoAzione();
    expect(t.leggi().interrompe).toBe(false);
  });

  it('riprova: chiede solo i file rimasti fuori', async () => {
    agente['POST /copia/riprova'] = () => rifiuto('Non c\'è una copia da riprovare.');
    const s = await apri();
    s.riprova();
    await passano(0);
    expect(s.leggi().errori.avvio).toBe('Non c\'è una copia da riprovare.');
    agente['POST /copia/riprova'] = { started: true };
    s.riprova();
    await passano(0);
    expect(s.leggi().errori).toEqual({});
    expect(chiesto('POST /copia/riprova')).toHaveLength(2);
  });

  it('nuova copia: rilegge le cartelle e torna alle scelte proposte, tenendo l\'unità', async () => {
    const F = unita('F');
    agente['GET /unita'] = { unita: [C, E, F], copie: [], proposta: 'E:\\' };
    const s = await apri();
    s.scegliUnita('F:\\');
    s.togliTutto();
    s.scriviNome('Reception');
    s.avvia();
    await passano(0);
    const conti = chiesto('POST /copia/misure').length;
    s.nuova();
    await passano(0);
    expect(s.leggi()).toMatchObject({ nascosto: true, selezione: albero.selezione, nome: 'PC-01', unitaScelta: 'F:\\', destinazione: 'F:\\SalvaDati_PC-01_2026-12-21_1530' });
    expect(chiesto('POST /copia/misure').length).toBeGreaterThan(conti); // i conti si rifanno
  });
});
