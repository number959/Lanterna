import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { creaExcel, creaInventario, impostaNomi, inventarioStato, salvaPC } from '../src/ui/api';
import type { PcInventario, StatoInventario } from '../src/ui/api';
import { inventario, InventarioBarra, InventarioView, PAUSA } from '../src/ui/inventario';

// Inventario tecnico nell'interfaccia: chiamate all'agente, nomi che si
// salvano da soli (pausa, uscita dal campo, un salvataggio alla volta, mai
// una risposta vecchia sopra quello che si sta scrivendo), pagina e barra.

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const pc = (id: string, p: Partial<PcInventario> = {}): PcInventario => ({
  id,
  nome: id.toUpperCase(),
  stanza: '',
  utente: '',
  utenteRilevato: 'mario.rossi',
  note: '',
  nomeComputer: id.toUpperCase(),
  produttore: 'HP',
  modello: 'EliteDesk 800 G6',
  seriale: `CZC-${id}`,
  salvato: '2026-12-14T08:00:00+01:00',
  corrente: false,
  ...p,
});
const stato = (p: Partial<StatoInventario> = {}): StatoInventario => ({
  attivo: true,
  struttura: 'Clinica Rossi',
  creato: '2026-12-14T08:00:00+01:00',
  cartella: 'E:\\Polaris\\Inventario',
  errore: '',
  corrente: { stato: 'salvato', errore: '', id: 'pc1', salvato: '2026-12-14T08:00:00+01:00' },
  pc: [pc('pc1', { corrente: true }), pc('pc2')],
  ...p,
});
/** Risposta senza flussi: non dipende dai timer finti. */
const risposta = (status: number, body?: unknown) => ({
  ok: status < 400,
  status,
  json: async () => {
    if (body === undefined) throw new SyntaxError('corpo vuoto');
    return clone(body);
  },
});

interface Chiamata {
  metodo: string;
  url: string;
  corpo?: Record<string, string>;
  consegna: () => void;
}

/**
 * Agente finto: elabora ogni richiesta appena arriva (i nomi ripuliti come
 * fa l'agente) e consegna la risposta subito o quando lo dice il test.
 */
function agenteFinto(iniziale: StatoInventario) {
  const st = clone(iniziale);
  const chiamate: Chiamata[] = [];
  let trattieni = false;
  let rifiuto = '';
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? 'GET';
    const corpo = init?.body ? (JSON.parse(String(init.body)) as Record<string, string>) : undefined;
    let r = risposta(200, st);
    if (metodo === 'PUT' && corpo) {
      if (rifiuto) r = risposta(400, { error: rifiuto });
      else {
        const p = st.pc.find((x) => x.id === corpo.id)!;
        for (const k of ['nome', 'stanza', 'utente', 'note'] as const) p[k] = k === 'note' ? corpo[k] : corpo[k].trim().replace(/\s+/g, ' ');
        r = risposta(200, st);
      }
    } else if (url === 'api/inventario/excel') r = risposta(200, { file: 'E:\\Polaris\\Inventario\\Inventario.xlsx' });
    return new Promise((res) => {
      const c: Chiamata = { metodo, url, corpo, consegna: () => res(r) };
      chiamate.push(c);
      if (!trattieni) c.consegna();
    });
  });
  return {
    st,
    chiamate,
    put: () => chiamate.filter((c) => c.metodo === 'PUT').map((c) => c.corpo),
    get: () => chiamate.filter((c) => c.metodo === 'GET').length,
    trattieni: (v: boolean) => (trattieni = v),
    rifiuta: (msg: string) => (rifiuto = msg),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("chiamate all'agente", () => {
  it('usano i percorsi e i corpi del contratto', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}${init?.body ? ` ${init.body}` : ''}`);
      if (url === 'api/inventario/salva') return risposta(202);
      if (url === 'api/inventario/excel') return risposta(200, { file: 'E:\\Polaris\\Inventario\\Inventario.xlsx' });
      return risposta(200, stato());
    });
    expect((await inventarioStato()).struttura).toBe('Clinica Rossi');
    expect((await creaInventario('Clinica Rossi')).attivo).toBe(true);
    await salvaPC();
    await impostaNomi({ id: 'pc1', nome: 'Reception 1', stanza: 'Ingresso', utente: '', note: '' });
    expect(await creaExcel()).toEqual({ file: 'E:\\Polaris\\Inventario\\Inventario.xlsx' });
    expect(calls).toEqual([
      'GET api/inventario',
      'POST api/inventario {"struttura":"Clinica Rossi"}',
      'POST api/inventario/salva',
      'PUT api/inventario/nomi {"id":"pc1","nome":"Reception 1","stanza":"Ingresso","utente":"","note":""}',
      'POST api/inventario/excel {}',
    ]);
  });

  it("gli errori mostrano il messaggio dell'agente", async () => {
    const msg: Record<string, string> = {
      'api/inventario': "l'inventario è già aperto",
      'api/inventario/salva': 'analisi in corso: riprova alla fine',
      'api/inventario/nomi': 'il nome della postazione va da 1 a 40 caratteri',
      'api/inventario/excel': 'Inventario.xlsx è aperto in Excel: chiudi Excel e riprova',
    };
    vi.stubGlobal('fetch', async (url: string) => risposta(url === 'api/inventario/nomi' ? 400 : 409, { error: msg[url] }));
    await expect(creaInventario('Clinica Rossi')).rejects.toThrow(msg['api/inventario']);
    await expect(inventarioStato()).rejects.toThrow(msg['api/inventario']);
    await expect(salvaPC()).rejects.toThrow(msg['api/inventario/salva']);
    await expect(impostaNomi({ id: 'pc1', nome: '', stanza: '', utente: '', note: '' })).rejects.toThrow(msg['api/inventario/nomi']);
    await expect(creaExcel()).rejects.toThrow(msg['api/inventario/excel']);
    // Senza corpo leggibile resta il codice HTTP.
    vi.stubGlobal('fetch', async () => risposta(500));
    await expect(salvaPC()).rejects.toThrow('HTTP 500');
  });

  it("creazione rifiutata perché un inventario è già aperto: rilegge lo stato, poi dà il motivo", async () => {
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => (init?.method === 'POST' ? risposta(409, { error: "l'inventario è già aperto" }) : risposta(200, stato())));
    const inv = inventario();
    await expect(inv.crea('Altro')).rejects.toThrow("l'inventario è già aperto");
    expect(inv.leggi().stato).toMatchObject({ attivo: true, struttura: 'Clinica Rossi' });
  });
});

describe('nomi che si salvano da soli', () => {
  beforeEach(() => vi.useFakeTimers());

  it('dopo una pausa nella scrittura: un solo salvataggio con tutti e quattro i nomi', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    inv.entra('pc1');
    inv.scrivi('pc1', 'stanza', 'Ingr');
    await vi.advanceTimersByTimeAsync(500);
    inv.scrivi('pc1', 'stanza', '  Ingresso  ');
    await vi.advanceTimersByTimeAsync(PAUSA - 1);
    expect(a.put()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(a.put()).toEqual([{ id: 'pc1', nome: 'PC1', stanza: '  Ingresso  ', utente: '', note: '' }]);
    // Il campo ha ancora il fuoco: resta quello scritto, senza il ritocco dell'agente.
    expect(inv.leggi().bozze.pc1.stanza).toBe('  Ingresso  ');
    inv.esci('pc1');
    expect(inv.leggi().bozze.pc1).toBeUndefined();
    expect(inv.leggi().stato!.pc[0].stanza).toBe('Ingresso');
    expect(a.put()).toHaveLength(1);
  });

  it("all'uscita dal campo salva subito, senza aspettare la pausa", async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    inv.entra('pc2');
    inv.scrivi('pc2', 'nome', 'Reception 1');
    inv.esci('pc2');
    await vi.advanceTimersByTimeAsync(0);
    expect(a.put()).toEqual([{ id: 'pc2', nome: 'Reception 1', stanza: '', utente: '', note: '' }]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(a.put()).toHaveLength(1);
    expect(inv.leggi().stato!.pc[1].nome).toBe('Reception 1');
  });

  it('un salvataggio alla volta e la risposta di prima non cancella quello scritto dopo', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    a.trattieni(true);
    inv.entra('pc1');
    inv.scrivi('pc1', 'stanza', 'Ingr');
    await vi.advanceTimersByTimeAsync(PAUSA);
    inv.scrivi('pc1', 'stanza', 'Ingresso, piano terra');
    inv.esci('pc1');
    inv.entra('pc1');
    inv.scrivi('pc1', 'utente', 'segreteria');
    await vi.advanceTimersByTimeAsync(PAUSA);
    // Il primo salvataggio non ha ancora risposto: il secondo aspetta.
    expect(a.put()).toHaveLength(1);
    a.chiamate.at(-1)!.consegna();
    await vi.advanceTimersByTimeAsync(0);
    expect(inv.leggi().bozze.pc1).toEqual({ nome: 'PC1', stanza: 'Ingresso, piano terra', utente: 'segreteria', note: '' });
    expect(a.put()).toEqual([
      { id: 'pc1', nome: 'PC1', stanza: 'Ingr', utente: '', note: '' },
      { id: 'pc1', nome: 'PC1', stanza: 'Ingresso, piano terra', utente: 'segreteria', note: '' },
    ]);
    a.chiamate.at(-1)!.consegna();
    await vi.advanceTimersByTimeAsync(0);
    inv.esci('pc1');
    expect(inv.leggi().bozze.pc1).toBeUndefined();
    expect(inv.leggi().stato!.pc[0]).toMatchObject({ stanza: 'Ingresso, piano terra', utente: 'segreteria' });
  });

  it('una lettura partita prima di un salvataggio non riporta indietro i nomi', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    a.trattieni(true);
    const lettura = inv.ricarica();
    inv.scrivi('pc1', 'stanza', 'Ingresso');
    inv.esci('pc1');
    await vi.advanceTimersByTimeAsync(0);
    const [get, put] = a.chiamate.slice(-2);
    expect([get.metodo, put.metodo]).toEqual(['GET', 'PUT']);
    // Durante il salvataggio non partono letture.
    void inv.ricarica();
    expect(a.chiamate).toHaveLength(3);
    put.consegna();
    await vi.advanceTimersByTimeAsync(0);
    get.consegna();
    await lettura;
    expect(inv.leggi().stato!.pc[0].stanza).toBe('Ingresso');
    expect(inv.leggi().bozze.pc1).toBeUndefined();
  });

  it('nome vuoto: niente salvataggio e il motivo accanto al nome', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    inv.scrivi('pc1', 'nome', '   ');
    inv.esci('pc1');
    await vi.advanceTimersByTimeAsync(PAUSA);
    expect(a.put()).toEqual([]);
    expect(inv.leggi().errori.pc1).toEqual({ campo: 'nome', testo: 'Scrivi il nome della postazione' });
    expect(inv.leggi().bozze.pc1.nome).toBe('   ');
    // Scrivendo di nuovo il messaggio sparisce e il nome si salva.
    inv.scrivi('pc1', 'nome', 'Reception 1');
    expect(inv.leggi().errori.pc1).toBeUndefined();
    await vi.advanceTimersByTimeAsync(PAUSA);
    expect(a.put()).toEqual([{ id: 'pc1', nome: 'Reception 1', stanza: '', utente: '', note: '' }]);
  });

  it("rifiuto dell'agente: il suo messaggio accanto al campo scritto per ultimo, e quello scritto resta", async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    a.rifiuta('la stanza contiene caratteri non ammessi');
    inv.scrivi('pc2', 'stanza', 'Sala\u0007');
    inv.esci('pc2');
    await vi.advanceTimersByTimeAsync(0);
    expect(inv.leggi().errori.pc2).toEqual({ campo: 'stanza', testo: 'la stanza contiene caratteri non ammessi' });
    expect(inv.leggi().bozze.pc2.stanza).toBe('Sala\u0007');
    expect(inv.leggi().stato!.pc[1].stanza).toBe('');
  });

  it("salvataggio non riuscito: si riprova all'uscita dal campo, e riuscito l'errore sparisce", async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    a.rifiuta('non riesco a scrivere nella cartella Inventario');
    inv.entra('pc2');
    inv.scrivi('pc2', 'note', 'Stampa le ricette');
    inv.esci('pc2');
    await vi.advanceTimersByTimeAsync(0);
    expect(inv.leggi().errori.pc2?.testo).toBe('non riesco a scrivere nella cartella Inventario');
    a.rifiuta('');
    // Si rientra e si esce dal campo senza scrivere: il salvataggio riparte.
    inv.entra('pc2');
    inv.esci('pc2');
    await vi.advanceTimersByTimeAsync(0);
    expect(a.put()).toHaveLength(2);
    expect(a.put()[1]).toMatchObject({ id: 'pc2', note: 'Stampa le ricette' });
    expect(inv.leggi().errori.pc2).toBeUndefined();
    expect(inv.leggi().bozze.pc2).toBeUndefined();
    expect(inv.leggi().stato!.pc[1].note).toBe('Stampa le ricette');
  });

  it('nomi da salvare: inSospeso dalla scrittura fino alla risposta, e la barra non dice «puoi chiudere»', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    expect(inv.leggi().inSospeso).toBe(false);
    a.trattieni(true);
    inv.entra('pc1');
    inv.scrivi('pc1', 'stanza', 'Ingresso');
    expect(inv.leggi().inSospeso).toBe(true);
    const html = renderToStaticMarkup(createElement(InventarioBarra, { inv }));
    expect(html).toContain('Salvataggio in corso: non chiudere Polaris');
    expect(html).not.toContain('puoi chiudere');
    await vi.advanceTimersByTimeAsync(PAUSA);
    expect(a.put()).toHaveLength(1);
    expect(inv.leggi().inSospeso).toBe(true);
    a.chiamate.at(-1)!.consegna();
    await vi.advanceTimersByTimeAsync(0);
    expect(inv.leggi().inSospeso).toBe(false);
    expect(renderToStaticMarkup(createElement(InventarioBarra, { inv }))).toContain('Salvato: puoi chiudere Polaris');
  });

  it('Crea Excel riprova i nomi non salvati e, se restano errori, non crea il file', async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    a.rifiuta('nomi.json non si legge');
    inv.scrivi('pc2', 'stanza', 'Sala 2');
    inv.esci('pc2');
    await vi.advanceTimersByTimeAsync(0);
    await expect(inv.excel()).rejects.toThrow('Alcuni nomi non sono salvati: nomi.json non si legge');
    expect(a.put()).toHaveLength(2);
    expect(a.chiamate.some((c) => c.url === 'api/inventario/excel')).toBe(false);
    a.rifiuta('');
    expect(await inv.excel()).toBe('E:\\Polaris\\Inventario\\Inventario.xlsx');
    expect(a.chiamate.slice(-2).map((c) => `${c.metodo} ${c.url}`)).toEqual(['PUT api/inventario/nomi', 'POST api/inventario/excel']);
    expect(inv.leggi().errori.pc2).toBeUndefined();
  });

  it("Crea Excel aspetta i nomi appena scritti", async () => {
    const a = agenteFinto(stato());
    const inv = inventario();
    await inv.ricarica();
    inv.entra('pc1');
    inv.scrivi('pc1', 'nome', 'Reception 1');
    expect(await inv.excel()).toBe('E:\\Polaris\\Inventario\\Inventario.xlsx');
    expect(a.chiamate.slice(-2).map((c) => `${c.metodo} ${c.url}`)).toEqual(['PUT api/inventario/nomi', 'POST api/inventario/excel']);
  });

  it("si aggiorna mentre il PC si salva e per 30 secondi dopo un'analisi", async () => {
    const a = agenteFinto(stato({ corrente: { stato: 'in corso', errore: '', id: 'pc1', salvato: '' } }));
    const inv = inventario();
    await inv.ricarica();
    const giro = async () => {
      inv.tick();
      await vi.advanceTimersByTimeAsync(0);
      return a.get();
    };
    expect(await giro()).toBe(2);
    a.st.corrente.stato = 'salvato';
    expect(await giro()).toBe(3);
    expect(await giro()).toBe(3);
    inv.segui();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.get()).toBe(4);
    vi.advanceTimersByTime(29000);
    expect(await giro()).toBe(5);
    vi.advanceTimersByTime(2000);
    expect(await giro()).toBe(5);
  });
});

describe('pagina e barra', () => {
  async function conStato(st: StatoInventario) {
    vi.stubGlobal('fetch', async () => risposta(200, st));
    const inv = inventario();
    await inv.ricarica();
    return inv;
  }
  const pagina = (inv: ReturnType<typeof inventario>, agente = true) => renderToStaticMarkup(createElement(InventarioView, { inv, agente }));
  const barra = (inv: ReturnType<typeof inventario>) => renderToStaticMarkup(createElement(InventarioBarra, { inv }));

  it('senza agente (demo) spiega che serve Polaris avviato su un PC; niente campi né barra', () => {
    const inv = inventario();
    const html = pagina(inv, false);
    expect(html).toContain('L&#x27;inventario funziona solo con Polaris avviato su un PC');
    expect(html).not.toContain('<input');
    expect(barra(inv)).toBe('');
  });

  it('senza inventario: nome della struttura, Crea inventario e dove nasce la cartella; niente barra', async () => {
    const inv = await conStato(stato({ attivo: false, struttura: '', creato: '', corrente: { stato: 'assente', errore: '', id: '', salvato: '' }, pc: [] }));
    const html = pagina(inv);
    expect(html).toMatch(/<label for="[^"]+">Nome della struttura<\/label>/);
    expect(html).toContain('Crea inventario');
    expect(html).toContain('E:\\Polaris\\Inventario</span> nasce accanto a Polaris');
    expect(barra(inv)).toBe('');
  });

  it('con due PC: struttura, cartella, Crea Excel e la tabella con i nomi modificabili', async () => {
    const inv = await conStato(stato({ pc: [pc('pc1', { corrente: true, nome: 'Reception 1', utente: 'dott.bianchi' }), pc('pc2')] }));
    const html = pagina(inv);
    expect(html).toContain('Clinica Rossi');
    expect(html).toContain('E:\\Polaris\\Inventario');
    expect(html).toContain('Crea Excel');
    expect(html).toContain('PC salvati (2)');
    for (const h of ['Nome postazione', 'Stanza', 'Utente', 'Nome computer', 'Modello', 'Numero di serie', 'Salvato il']) expect(html).toContain(`<th>${h}</th>`);
    expect(html.match(/<input/g)).toHaveLength(6);
    expect(html.match(/<tr class="mine">/g)).toHaveLength(1);
    expect(html).toContain('questo PC');
    const campo = (etichetta: string) => html.match(new RegExp(`<input[^>]*aria-label="${etichetta}"[^>]*>`))?.[0] ?? '';
    expect(campo('Nome postazione di PC1')).toContain('value="Reception 1"');
    expect(campo('Nome postazione di PC1')).toContain('maxLength="40"');
    expect(campo('Nome postazione di PC1')).toContain('required=""');
    expect(campo('Stanza di PC2')).toContain('maxLength="40"');
    expect(campo('Utente di PC1')).toContain('value="dott.bianchi"');
    expect(campo('Utente di PC2')).toContain('placeholder="mario.rossi"');
    expect(campo('Utente di PC2')).toContain('maxLength="64"');
    expect(html).toContain('CZC-pc2');
    expect(html).toContain('EliteDesk 800 G6');
  });

  it('barra: stato con icona e testo, nome nella frase, Stanza, Utente e Note', async () => {
    const corrente = (s: StatoInventario['corrente']['stato'], errore = '') => ({ stato: s, errore, id: 'pc1', salvato: '' });
    const salvato = barra(await conStato(stato({ pc: [pc('pc1', { corrente: true, nome: 'Reception 1' })] })));
    expect(salvato).toContain('Salvato nell&#x27;inventario <b>«Clinica Rossi»</b> come');
    expect(salvato).toContain('value="Reception 1"');
    expect(salvato).toContain('lucide-circle-check');
    expect(salvato).toContain('Salvato: puoi chiudere Polaris');
    for (const l of ['Stanza', 'Utente', 'Note']) expect(salvato).toMatch(new RegExp(`<label for="[^"]+">${l}</label>`));
    expect(salvato).toContain('maxLength="500"');
    expect(salvato).toContain('Salva di nuovo');

    const inCorso = barra(await conStato(stato({ corrente: corrente('in corso') })));
    expect(inCorso).toContain('hex-loader');
    expect(inCorso).toContain('Salvataggio in corso: non chiudere Polaris');
    expect(inCorso).toMatch(/<button class="btn small" disabled="">/);

    const errore = barra(await conStato(stato({ corrente: corrente('errore', 'la penna è piena') })));
    expect(errore).toContain('lucide-octagon-x');
    expect(errore).toContain('Salvataggio non riuscito: la penna è piena');

    // Primo salvataggio non ancora fatto: nessun nome da modificare.
    const assente = barra(await conStato(stato({ corrente: corrente('assente'), pc: [pc('pc2')] })));
    expect(assente).toContain('Inventario <b>«Clinica Rossi»</b>');
    expect(assente).not.toContain('<input');
  });
});
