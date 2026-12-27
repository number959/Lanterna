import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Scan } from '../src/engine';
import type { StatoTelefono } from '../src/ui/telefono';

// La pagina dentro l'app Android: il guscio (window.PolarisTelefono) è finto. I moduli leggono il ponte appena
// caricati, quindi si caricano da capo dopo averlo messo.

export const STATO: StatoTelefono = {
  modello: 'Prova P1', android: '16', api: 36, versione: '0.15.0', posizione: 'precisa', chiedibile: true, posizioneAccesa: true, rete: 'wifi', predefinita: 'wifi', misurata: false,
};

class Pagina extends EventTarget {
  hidden = false;
}

/** Un guscio finto: ricorda le chiamate, e lo stato si cambia da fuori. */
function guscio(stato: unknown = STATO) {
  const g = {
    dice: typeof stato === 'string' ? stato : JSON.stringify(stato),
    chiamate: [] as unknown[][],
    stato: () => g.dice,
    chiediPosizione: () => void g.chiamate.push(['chiediPosizione']),
    impostazioni: (q: string) => void g.chiamate.push(['impostazioni', q]),
    salva: (...a: string[]) => (g.chiamate.push(['salva', ...a]), true),
    schermoAcceso: (si: boolean) => void g.chiamate.push(['schermoAcceso', si]),
    tema: (scuro: boolean) => void g.chiamate.push(['tema', scuro]),
  };
  return g;
}

let finestra: EventTarget & { PolarisTelefono?: unknown };
let pagina: Pagina;
async function sulTelefono(stato?: unknown) {
  const g = guscio(stato);
  finestra.PolarisTelefono = g;
  return { g, t: await import('../src/ui/telefono') };
}

beforeEach(() => {
  vi.resetModules();
  finestra = new EventTarget();
  pagina = new Pagina();
  vi.stubGlobal('window', finestra);
  vi.stubGlobal('document', pagina);
});
afterEach(() => vi.unstubAllGlobals());

describe('chi mostra la pagina', () => {
  it('nell’app sono dieci pagine e si dice telefono; sul PC non cambia niente', async () => {
    const { t } = await sulTelefono();
    expect([t.TELEFONO, t.QUI]).toEqual([true, 'telefono']);
    const dieci = ['overview', 'telefono', 'wifi', 'lan', 'internet', 'router', 'infra', 'plan', 'monitor', 'guide'], daUnPC = { agent: { platform: 'windows/amd64' } } as unknown as Scan, daUnTelefono = { agent: { platform: 'android' } } as unknown as Scan;
    for (const s of [undefined, null, daUnTelefono, daUnPC]) expect(t.pagineDi(s)).toEqual(dieci);
    vi.resetModules();
    delete finestra.PolarisTelefono;
    const pc = await import('../src/ui/telefono');
    expect([pc.TELEFONO, pc.QUI]).toEqual([false, 'PC']);
    for (const s of [undefined, null, daUnPC]) expect(pc.pagineDi(s)).toEqual(['overview', 'pc', ...dieci.slice(2), 'inventario', 'trasferimento']);
    // Il rapporto di un telefono, aperto sul PC: al posto del computer c'è lui.
    expect(pc.pagineDi(daUnTelefono)).toEqual([...dieci, 'inventario', 'trasferimento']);
    // Senza guscio le stesse chiamate non fanno niente.
    expect(pc.leggiStato()).toBeUndefined();
    pc.tieniAcceso()();
    pc.dilloAlTelefono((p) => p.tema(true));
    expect(pc.guasto()).toBe('');
  });
});

describe('lo stato del telefono', () => {
  it('si legge com’è', async () => {
    const { t } = await sulTelefono();
    expect(t.leggiStato()).toEqual(STATO);
  });

  it('un JSON rotto, un metodo che cade o un tipo sbagliato non fanno cadere la pagina', async () => {
    const { g, t } = await sulTelefono('{rotto');
    expect(t.leggiStato()).toBeNull();
    expect(t.guasto()).toContain('stato');
    g.dice = 'null';
    expect(t.leggiStato()).toBeNull();
    g.stato = () => {
      throw new Error('Java exception was raised');
    };
    expect(t.leggiStato()).toBeNull();
    expect(t.guasto()).toContain('Java exception was raised');
    g.stato = () => JSON.stringify({ modello: 7, api: '36', posizione: 'forse', chiedibile: 'si', posizioneAccesa: 1, rete: 'satellite', misurata: 'no' });
    // Di quello che non si capisce si tiene il valore prudente: dalle impostazioni si passa sempre, e sul consumo si chiede.
    expect(t.leggiStato()).toEqual({ modello: '', android: '', api: 0, versione: '', posizione: 'no', chiedibile: false, posizioneAccesa: false, rete: 'nessuna', predefinita: 'nessuna', misurata: true });
  });

  it('si rilegge all’evento del guscio e quando la pagina torna visibile, e poi si smette', async () => {
    const { g, t } = await sulTelefono();
    const visti: unknown[] = [];
    const smetti = t.seguiTelefono((s) => visti.push(s?.rete));
    g.dice = JSON.stringify({ ...STATO, rete: 'mobile' });
    finestra.dispatchEvent(new Event('polaris-telefono'));
    g.dice = JSON.stringify({ ...STATO, rete: 'cavo' });
    pagina.hidden = true;
    pagina.dispatchEvent(new Event('visibilitychange'));
    pagina.hidden = false;
    pagina.dispatchEvent(new Event('visibilitychange'));
    expect(visti).toEqual(['mobile', 'cavo']);
    smetti();
    finestra.dispatchEvent(new Event('polaris-telefono'));
    pagina.dispatchEvent(new Event('visibilitychange'));
    expect(visti).toHaveLength(2);
  });
});

describe('gli avvisi', () => {
  const di = async (x: Partial<StatoTelefono>) => {
    const { t } = await sulTelefono();
    return t.avvisi({ ...STATO, ...x }).map((a) => [a.id, a.rimedio]);
  };

  it('con tutto a posto non ce ne sono', async () => expect(await di({})).toEqual([]));

  it('il permesso si chiede finché Android lo mostra, poi si passa dalle impostazioni dell’app', async () => {
    expect(await di({ posizione: 'no' })).toEqual([['permesso', 'chiedi']]);
    expect(await di({ posizione: 'no', chiedibile: false })).toEqual([['permesso', 'app']]);
    expect(await di({ posizione: 'approssimativa' })).toEqual([['permesso', 'chiedi']]);
    expect(await di({ posizioneAccesa: false })).toEqual([['posizione', 'posizione']]);
    // Uno alla volta: prima il permesso.
    expect(await di({ posizione: 'no', posizioneAccesa: false })).toEqual([['permesso', 'chiedi']]);
  });

  it('senza Wi-Fi prima ci si collega; con il cavo la posizione non serve', async () => {
    for (const rete of ['mobile', 'nessuna'] as const) expect(await di({ rete, predefinita: rete, posizione: 'no' })).toEqual([['rete', 'wifi']]);
    expect(await di({ rete: 'cavo', predefinita: 'cavo', posizione: 'no' })).toEqual([]);
  });

  it('con il Wi-Fi ma Internet dai dati mobili dice di spegnerli, con le parole del progetto', async () => {
    const { t } = await sulTelefono();
    const a = t.avvisi({ ...STATO, predefinita: 'mobile' });
    expect(a).toHaveLength(1);
    expect(a[0].testo).toContain('Il telefono sta usando i dati mobili: spegnili e ripeti l\'analisi');
  });

  it('uno stato illeggibile si dice, con il motivo', async () => {
    const { t } = await sulTelefono('{');
    expect(t.avvisi(t.leggiStato()!)[0].testo).toContain('JSON');
  });

  it('dice perché Android chiede la posizione, e che Polaris non la usa', async () => {
    const { t } = await sulTelefono();
    for (const x of [{ posizione: 'no' }, { posizione: 'approssimativa' }, { posizioneAccesa: false }] as Partial<StatoTelefono>[])
      expect(t.avvisi({ ...STATO, ...x })[0].testo).toMatch(/Polaris non legge né salva la tua posizione/);
  });
});

describe('lo schermo acceso', () => {
  it('resta acceso finché serve a qualcuno, e si lascia spegnere una volta sola', async () => {
    const { g, t } = await sulTelefono();
    const a = t.tieniAcceso(), b = t.tieniAcceso();
    a();
    a();
    expect(g.chiamate).toEqual([['schermoAcceso', true]]);
    b();
    expect(g.chiamate).toEqual([['schermoAcceso', true], ['schermoAcceso', false]]);
  });

  it('un lavoro che fallisce lo lascia spegnere lo stesso', async () => {
    const { g, t } = await sulTelefono();
    await expect(t.aSchermoAcceso(async () => Promise.reject(new Error('rete')))).rejects.toThrow('rete');
    expect(g.chiamate).toEqual([['schermoAcceso', true], ['schermoAcceso', false]]);
    g.schermoAcceso = () => {
      throw new Error('Method not found');
    };
    await expect(t.aSchermoAcceso(async () => 7)).resolves.toBe(7);
    expect(t.guasto()).toContain('Method not found');
  });
});

describe('il tasto indietro', () => {
  it('chiude per primo quello che sta più in alto', async () => {
    const { t } = await sulTelefono();
    const chiusi: string[] = [];
    const giu = [t.sopra(() => chiusi.push('mappa')), t.sopra(() => chiusi.push('dettagli'))];
    expect(t.chiudiSopra()).toBe(true);
    giu[1]();
    expect(t.chiudiSopra()).toBe(true);
    giu[0]();
    expect(t.chiudiSopra()).toBe(false);
    expect(chiusi).toEqual(['dettagli', 'mappa']);
  });
});

describe('i file', () => {
  it('passano dal guscio, in base64 di UTF-8', async () => {
    const { g } = await sulTelefono();
    const { download } = await import('../src/ui/api');
    const testo = '\ufeffcasa;perché;€\r\n' + 'à'.repeat(70_000);
    download('prova.csv', testo, 'text/csv;charset=utf-8');
    const [, nome, tipo, dati] = g.chiamate[0] as string[];
    expect([nome, tipo]).toEqual(['prova.csv', 'text/csv']);
    expect(Buffer.from(dati, 'base64').toString('utf8')).toBe(testo);
  });

  it('se il guscio rifiuta o cade, l’esito lo dice', async () => {
    const { g } = await sulTelefono();
    const { download } = await import('../src/ui/api');
    const { seguiSalvataggi } = await import('../src/ui/telefono');
    const esiti: unknown[] = [];
    const smetti = seguiSalvataggi((e) => esiti.push(e));
    g.salva = () => false;
    download('a.txt', 'a', 'text/plain');
    g.salva = () => {
      throw new Error('fuori memoria');
    };
    download('a.txt', 'a', 'text/plain');
    finestra.dispatchEvent(new CustomEvent('polaris-salvato', { detail: { esito: 'salvato', motivo: '' } }));
    // Alcuni gusci mandano il dettaglio come testo JSON.
    finestra.dispatchEvent(new CustomEvent('polaris-salvato', { detail: '{"esito":"annullato"}' }));
    finestra.dispatchEvent(new CustomEvent('polaris-salvato', { detail: 'boh' }));
    expect(esiti).toEqual([
      { esito: 'errore', motivo: 'Android non ha aperto la finestra «Salva in…»' },
      { esito: 'errore', motivo: 'fuori memoria' },
      { esito: 'salvato', motivo: '' },
      { esito: 'annullato', motivo: '' },
      { esito: 'errore', motivo: 'Android non ha detto come è andata' },
    ]);
    smetti();
  });
});
