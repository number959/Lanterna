import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { infoDemo } from '../src/demo/trasferimento';
import {
  alberoCopia,
  anteprimaRitorno,
  apriInWindows,
  avviaCopia,
  avviaRitorno,
  confermaLavoro,
  fermaLavoro,
  figliCopia,
  leggiCopia,
  leggiImpostazioni,
  misureCopia,
  nomeCopia,
  riapriConUtente,
  riavviaAmministratore,
  riprovaCopia,
  ritornoInfo,
  salvaImpostazioni,
  trasferimentoUnita,
} from '../src/ui/api';
import { trasferimento } from '../src/ui/trasferimento/stato';
import type { InfoTrasferimento, RichiestaCopia, RichiestaRitorno } from '../src/ui/trasferimento/tipi';

// Trasferimento dati: quando la pagina chiede lo stato all'agente e che cosa ne tiene, e gli indirizzi delle API
// (windows/internal/server/trasferimento.go).

const info = (inCorso?: boolean): InfoTrasferimento => ({
  amministratore: false,
  pc: 'PC-01',
  riavvio: true,
  lavoro:
    inCorso === undefined
      ? null
      : { tipo: 'copia', inCorso, stato: { fase: inCorso ? 'copia' : 'finita', verifica: 'completa', cartella: 'E:\\SalvaDati_PC-01_2026-12-21_1530', trovati: 3 } },
});
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

let risponde: () => Response | Promise<Response>;
const fetchFinta = vi.fn(async (_url: string, _init?: RequestInit) => risponde());
let smetti = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  fetchFinta.mockClear();
  vi.stubGlobal('fetch', fetchFinta);
});
afterEach(() => {
  smetti();
  smetti = () => {};
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Apre la pagina: legge subito, poi a intervalli. */
async function apri(agente = true) {
  const t = trasferimento(agente);
  smetti = t.segui();
  await vi.advanceTimersByTimeAsync(0);
  return t;
}
const passano = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const letture = () => fetchFinta.mock.calls.length;

describe('stato del trasferimento', () => {
  it('si legge aprendo la pagina', async () => {
    risponde = () => json(info());
    const t = await apri();
    expect(fetchFinta.mock.calls.map((c) => c[0])).toEqual(['api/trasferimento']);
    expect(t.leggi()).toMatchObject({ info: info(), errore: '' });
  });

  it('con un lavoro in corso si rilegge ogni secondo, finito il lavoro basta', async () => {
    risponde = () => json(info(true));
    const t = await apri();
    await passano(5000);
    expect(letture()).toBe(6);
    risponde = () => json(info(false));
    await passano(1000);
    expect(t.leggi().info?.lavoro?.inCorso).toBe(false);
    await passano(60_000);
    expect(letture()).toBe(7);
  });

  it('senza lavoro si rilegge solo dopo un\'azione, ogni 2 secondi per 30', async () => {
    risponde = () => json(info());
    const t = await apri();
    await passano(60_000);
    expect(letture()).toBe(1);
    void t.dopoAzione();
    await passano(10_000);
    expect(letture()).toBe(1 + 6); // a 0, 2, 4, 6, 8 e 10 s
    await passano(60_000);
    expect(letture()).toBe(1 + 15); // l'ultima a 28 s
  });

  it('chiusa la pagina non chiede più niente', async () => {
    risponde = () => json(info(true));
    await apri();
    smetti();
    await passano(10_000);
    expect(letture()).toBe(1);
  });

  it('senza agente mostra i dati dimostrativi e non chiede niente', async () => {
    const t = await apri(false);
    await t.dopoAzione();
    await passano(10_000);
    expect(letture()).toBe(0);
    expect(t.leggi()).toMatchObject({ info: infoDemo, errore: '' });
  });

  it('un rifiuto del server resta scritto finché una lettura riesce', async () => {
    const chiave = 'La pagina non ha la chiave di Polaris: chiudi Polaris e riaprilo.';
    risponde = () => json({ error: chiave }, 403);
    const t = await apri();
    expect(t.leggi()).toMatchObject({ info: null, errore: chiave });
    risponde = () => json(info());
    await passano(2000);
    expect(t.leggi()).toMatchObject({ info: info(), errore: '' });
  });

  it('se l\'agente non risponde più durante una copia lo dice e continua a chiedere', async () => {
    risponde = () => json(info(true));
    const t = await apri();
    risponde = () => Promise.reject(new TypeError('fetch failed'));
    await passano(1000);
    expect(t.leggi().errore).toContain('Polaris non risponde');
    expect(t.leggi().info).toEqual(info(true));
    risponde = () => json(info(false));
    await passano(1000);
    expect(t.leggi()).toMatchObject({ info: info(false), errore: '' });
  });

  it('una lettura lenta non si raddoppia e non cancella quella chiesta dopo un\'azione', async () => {
    let lenta: (r: Response) => void = () => {};
    risponde = () => new Promise<Response>((ok) => { lenta = ok; });
    const t = await apri();
    await passano(5000);
    expect(letture()).toBe(1);
    risponde = () => json(info(true));
    await t.dopoAzione();
    lenta(json(info()));
    await passano(0);
    expect(t.leggi().info).toEqual(info(true));
  });

  it('avvisa chi ascolta', async () => {
    risponde = () => json(info());
    const t = trasferimento(true);
    const sente = vi.fn();
    const basta = t.ascolta(sente);
    await t.dopoAzione();
    expect(sente).toHaveBeenCalledTimes(1);
    basta();
    await t.dopoAzione();
    expect(sente).toHaveBeenCalledTimes(1);
  });
});

describe('API del trasferimento', () => {
  const richiesta: RichiestaCopia = { segni: { 'c:\\users\\mario': true }, sciolti: {}, unita: 'E:\\', nome: 'PC-01', aggiorna: '', verifica: 'completa', oneDrive: false, parallelo: 0 };
  const ritorno: RichiestaRitorno = {
    copia: 'E:\\SalvaDati_PC-01',
    scelte: { profilo: 'mario', assegnate: {}, inOriginale: [], oneDrive: '', server: '', vecchiaOneDrive: false, appData: false, nascostiSistema: false, rileggi: false, zona: true, parallelo: 0 },
  };
  const casi: [string, () => Promise<unknown>, string, string, unknown?][] = [
    ['unità e copie', trasferimentoUnita, 'GET', 'api/trasferimento/unita'],
    ['albero', alberoCopia, 'GET', 'api/trasferimento/copia/albero'],
    ['sottocartelle', () => figliCopia('C:\\Users\\mario\\A & B'), 'GET', 'api/trasferimento/copia/albero?percorso=C%3A%5CUsers%5Cmario%5CA%20%26%20B'],
    ['misure', () => misureCopia(['C:\\Users\\mario']), 'POST', 'api/trasferimento/copia/misure', { percorsi: ['C:\\Users\\mario'] }],
    ['nome', () => nomeCopia('E:\\', 'Reception'), 'POST', 'api/trasferimento/copia/nome', { unita: 'E:\\', nome: 'Reception' }],
    ['impostazioni', leggiImpostazioni, 'GET', 'api/trasferimento/impostazioni'],
    ['salva le impostazioni', () => salvaImpostazioni({ parallelo: 4 }), 'PUT', 'api/trasferimento/impostazioni', { parallelo: 4 }],
    ['avvia', () => avviaCopia(richiesta), 'POST', 'api/trasferimento/copia', richiesta],
    ['riprova', riprovaCopia, 'POST', 'api/trasferimento/copia/riprova', {}],
    ['conferma', () => confermaLavoro(true), 'POST', 'api/trasferimento/lavoro/conferma', { continua: true }],
    ['ferma', fermaLavoro, 'DELETE', 'api/trasferimento/lavoro'],
    ['apri', () => apriInWindows('rapporto', 'E:\\SalvaDati_PC-01'), 'POST', 'api/trasferimento/apri', { cosa: 'rapporto', percorso: 'E:\\SalvaDati_PC-01' }],
    ['apri quello dell\'ultimo ritorno', () => apriInWindows('dati'), 'POST', 'api/trasferimento/apri', { cosa: 'dati' }],
    ['amministratore', riavviaAmministratore, 'POST', 'api/trasferimento/amministratore', {}],
    ['copie da rimettere', ritornoInfo, 'GET', 'api/trasferimento/ritorno'],
    ['leggi una copia', () => leggiCopia(ritorno.copia), 'POST', 'api/trasferimento/ritorno/leggi', { copia: ritorno.copia }],
    ['anteprima del ritorno', () => anteprimaRitorno(ritorno), 'POST', 'api/trasferimento/ritorno/anteprima', ritorno],
    ['avvia il ritorno', () => avviaRitorno(ritorno), 'POST', 'api/trasferimento/ritorno', ritorno],
    ['riapri con l\'utente di Windows', riapriConUtente, 'POST', 'api/trasferimento/riapri', {}],
  ];
  it.each(casi)('%s', async (_nome, chiama, metodo, url, corpo) => {
    risponde = () => json({});
    await chiama();
    const [indirizzo, init] = fetchFinta.mock.calls[0];
    expect([init?.method, indirizzo]).toEqual([metodo, url]);
    expect(init?.body === undefined ? undefined : JSON.parse(String(init.body))).toEqual(corpo);
  });

  it('una risposta senza corpo non è un errore', async () => {
    risponde = () => new Response(null, { status: 204 });
    await expect(apriInWindows('copia', 'E:\\SalvaDati_PC-01')).resolves.toBeUndefined();
  });

  it('un rifiuto porta il messaggio del server', async () => {
    risponde = () => json({ error: "C'è già una copia in corso." }, 409);
    await expect(avviaCopia(richiesta)).rejects.toThrow("C'è già una copia in corso.");
  });

  it('«No» alla richiesta di Windows è un rifiuto: Polaris resta aperto', async () => {
    risponde = () => json({ riavvio: false });
    await expect(riavviaAmministratore()).rejects.toThrow('Windows non ha concesso i permessi di amministratore (richiesta annullata).');
    risponde = () => json({ riavvio: true });
    await expect(riavviaAmministratore()).resolves.toBeUndefined();
  });
});
