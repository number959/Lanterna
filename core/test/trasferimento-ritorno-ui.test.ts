import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { agenteDemo, infoDemo } from '../src/demo/trasferimento';
import { SchedaRitorno } from '../src/ui/trasferimento/ritorno';
import { ritornoDi } from '../src/ui/trasferimento/scelte-ritorno';
import { trasferimento } from '../src/ui/trasferimento/stato';
import type { EsitoRitorno, InfoRitorno, InfoTrasferimento, LetturaCopia, PianoRitorno, RichiestaRitorno, Riepilogo, StatoCopia, StatoRitorno } from '../src/ui/trasferimento/tipi';

// Il Modale vero va in un portale, che qui non c'è.
vi.mock('../src/ui/modale', async () => {
  const { createElement: crea } = await import('react');
  return { Modale: (p: { titolo: ReactNode; children: ReactNode }) => crea('section', { role: 'dialog' }, crea('h2', null, p.titolo), p.children) };
});

// Scheda «Ritorno sul PC nuovo»: i cinque passi, dalla scelta della copia al rapporto. I dati sono quelli dimostrativi,
// dati anche come risposte dell'agente.

const PORTATILE = 'E:\\SalvaDati_PORTATILE-DEMO_2026-12-14_0915';
const RECEPTION = 'F:\\SalvaDati_RECEPTION_2026-11-30_1740';

let info: InfoTrasferimento;
let ritorno: InfoRitorno;
/** Le copie arrivano quando questa finisce. */
let copiePronte: Promise<void>;
let lettura: (copia: string) => Promise<LetturaCopia>;
let anteprima: (r: RichiestaRitorno, signal?: AbortSignal) => Promise<PianoRitorno>;
/** Le richieste fatte all'agente, con il loro corpo. */
let richieste: [string, unknown][];
const fatte = (via: string) => richieste.filter((r) => r[0] === via).map((r) => r[1]);

beforeEach(async () => {
  info = infoDemo;
  ritorno = await agenteDemo.ritorno();
  copiePronte = Promise.resolve();
  lettura = agenteDemo.leggiCopia;
  anteprima = agenteDemo.anteprima;
  richieste = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const via = `${init.method ?? 'GET'} ${url.replace('api/trasferimento', '')}`;
    const corpo = init.body ? JSON.parse(init.body as string) : undefined;
    richieste.push([via, corpo]);
    try {
      const r =
        via === 'GET ' ? info
        : via === 'GET /ritorno' ? (await copiePronte, ritorno)
        : via === 'POST /ritorno/leggi' ? await lettura(corpo.copia)
        : via === 'POST /ritorno/anteprima' ? await anteprima(corpo, init.signal ?? undefined)
        : { started: true };
      return new Response(JSON.stringify(r));
    } catch (e) {
      return new Response(JSON.stringify({ error: (e as Error).message }), { status: 422 });
    }
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const attendi = () => new Promise((si) => setTimeout(si, 20));
const pulito = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const soloTesto = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
/** L'apertura del pulsante che contiene quel testo. */
const pulsante = (html: string, scritta: string) => [...html.matchAll(/(<button[^>]*>)((?:(?!<\/button>).)*)<\/button>/g)].find((x) => x[2].replace(/<[^>]*>/g, '').trim() === scritta)?.[1];
const spento = (html: string, scritta: string) => /disabled="(true)?"/.test(pulsante(html, scritta) ?? '');
const radio = (html: string) => [...html.matchAll(/<input[^>]*type="radio"[^>]*value="([^"]*)"[^>]*>/g)].map((x) => [x[1], x[0].includes('checked=""')]);

/** La scheda aperta su un agente (o sui dati dimostrativi), quando ha letto le copie. */
async function apri(agente = true) {
  const t = trasferimento(agente);
  await t.dopoAzione();
  const s = ritornoDi(t, agente);
  const smetti = s.segui();
  await attendi();
  smetti();
  return { t, s, html: () => pulito(renderToStaticMarkup(createElement(SchedaRitorno, { t, agente }))) };
}

/** La scheda portata a «Controlla» con la copia di mario. */
async function controlla(agente = true) {
  const x = await apri(agente);
  x.s.scegliCopia(PORTATILE);
  await x.s.avanti();
  await x.s.avanti();
  return x;
}

describe('1. scegli la copia', () => {
  it('le copie trovate, con da dove vengono e com\'è finita', async () => {
    const h = (await apri(false)).html();
    const t = soloTesto(h);
    expect(t).toMatch(/PORTATILE-DEMO E:\\SalvaDati_PORTATILE-DEMO_2026-12-14_0915 14\/12\/2026 alle 09:15, STARNET Polaris, copiati 12\.904 file, 28,7 GB completata/);
    expect(t).toMatch(/RECEPTION F:\\SalvaDati_RECEPTION_2026-11-30_1740 30\/11\/2026 alle 17:40, SalvaDati\.iso, copiati 8\.211 file, 15,2 GB con errori/);
    // Mai solo con il colore: icona e parola.
    expect(h).toMatch(/<span class="sev warn"><svg(?:(?!<\/span>).)*<\/svg> con errori<\/span>/);
    expect(radio(h)).toEqual([[PORTATILE, false], [RECEPTION, false]]);
    expect(h).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Scegli la copia</);
  });

  it('«Avanti» vuole una copia', async () => {
    const { s, html } = await apri();
    expect(spento(html(), 'Avanti')).toBe(true);
    s.scegliCopia(RECEPTION);
    expect(spento(html(), 'Avanti')).toBe(false);
    expect(radio(html())).toEqual([[PORTATILE, false], [RECEPTION, true]]);
  });

  it('senza copie dice che cosa collegare', async () => {
    ritorno = { ...ritorno, copie: [] };
    const h = (await apri()).html();
    expect(h).toContain('Collega la penna o il disco con la copia: comparirà qui da sola in pochi secondi.');
    expect(spento(h, 'Avanti')).toBe(true);
  });

  it('le copie si rileggono da sole; se quella scelta si stacca la scelta cade', async () => {
    const { s, html } = await apri();
    s.scegliCopia(RECEPTION);
    vi.useFakeTimers();
    const lette = fatte('GET /ritorno').length;
    const smetti = s.segui();
    await vi.advanceTimersByTimeAsync(3000);
    expect(fatte('GET /ritorno')).toHaveLength(lette + 2);
    let arrivano = () => {};
    copiePronte = new Promise((si) => (arrivano = si));
    await vi.advanceTimersByTimeAsync(9000); // un'unità lenta: si aspetta che risponda
    expect(fatte('GET /ritorno')).toHaveLength(lette + 3);
    arrivano();
    await vi.advanceTimersByTimeAsync(0);
    expect(radio(html())).toEqual([[PORTATILE, false], [RECEPTION, true]]);
    ritorno = { ...ritorno, copie: ritorno.copie.slice(0, 1) };
    await vi.advanceTimersByTimeAsync(3000);
    smetti();
    await vi.advanceTimersByTimeAsync(9000);
    vi.useRealTimers();
    expect(fatte('GET /ritorno')).toHaveLength(lette + 4);
    expect(radio(html())).toEqual([[PORTATILE, false]]);
    expect(spento(html(), 'Avanti')).toBe(true);
  });

  it('se l\'elenco delle copie non si legge lo dice, finché ci riesce', async () => {
    const buone = ritorno;
    ritorno = null as unknown as InfoRitorno;
    const { s, html } = await apri();
    expect(html()).toContain('role="alert"');
    ritorno = buone;
    const smetti = s.segui();
    await attendi();
    smetti();
    expect(html()).not.toContain('role="alert"');
    expect(radio(html())).toHaveLength(2);
  });

  it('una copia finita su questo PC non c\'entra', async () => {
    const fine = { fase: 'finita', cartella: PORTATILE, esito: { testo: 'COMPLETATA' } } as unknown as StatoCopia;
    info = { ...infoDemo, lavoro: { tipo: 'copia', inCorso: false, stato: fine } };
    expect((await apri()).html()).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Scegli la copia</);
  });

  it('con un altro utente di Windows non si parte: si riapre Polaris', async () => {
    ritorno = { ...ritorno, stessoUtente: false, motivo: 'Polaris è aperto con un altro utente di Windows (PC\\admin).', riapri: true };
    const { s, html } = await apri();
    s.scegliCopia(PORTATILE);
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*Polaris è aperto con un altro utente di Windows \(PC\\admin\)\./);
    expect(spento(html(), 'Riapri Polaris con l\'utente di Windows')).toBe(false);
    expect(spento(html(), 'Avanti')).toBe(true);
    ritorno = { ...ritorno, riapri: false }; // nel browser non c'è una finestra da riaprire
    expect(pulsante((await apri()).html(), 'Riapri Polaris con l\'utente di Windows')).toBeUndefined();
  });

  it('un errore di lettura', async () => {
    lettura = async () => {
      throw new Error(`In ${PORTATILE} non c'è una copia: controlla che l'unità sia collegata.`);
    };
    const { s, html } = await apri();
    s.scegliCopia(PORTATILE);
    const avanti = s.avanti();
    await s.avanti(); // un doppio clic legge una volta sola
    expect(spento(html(), 'Avanti')).toBe(true); // sta leggendo
    expect(html()).toContain('Leggo la copia…');
    await avanti;
    expect(fatte('POST /ritorno/leggi')).toHaveLength(1);
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*controlla che l'unità sia collegata\./);
    expect(html()).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Scegli la copia</);
    s.scegliCopia(RECEPTION);
    expect(html()).not.toContain('role="alert"');
  });
});

describe('2. abbina', () => {
  it('un profilo solo è già scelto; fra due sceglie il tecnico', async () => {
    const { s, html } = await apri();
    s.scegliCopia(PORTATILE);
    await s.avanti();
    expect(html()).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Abbina</);
    expect(radio(html())).toEqual([['mario', true]]);
    expect(soloTesto(html())).toMatch(/mario 13\.234 file, 30,0 GB/);
    expect(spento(html(), 'Avanti')).toBe(false);

    s.indietro();
    s.scegliCopia(RECEPTION);
    await s.avanti();
    expect(radio(html())).toEqual([['anna', false], ['mario', false]]);
    expect(html()).toContain('La copia è finita con errori: i file che mancano sono nel suo rapporto.');
    expect(spento(html(), 'Avanti')).toBe(true);
    s.imposta({ profilo: 'anna' });
    expect(spento(html(), 'Avanti')).toBe(false);

    s.indietro();
    await s.avanti(); // la stessa copia non si rilegge e le scelte restano
    expect(fatte('POST /ritorno/leggi')).toHaveLength(2);
    expect(radio(html())).toEqual([['anna', true], ['mario', false]]);
  });

  it('una copia senza utenti', async () => {
    lettura = async (c) => {
      const l = await agenteDemo.leggiCopia(c);
      return { ...l, profili: [], suggerite: { ...l.suggerite, profilo: '' } };
    };
    const { s, html } = await apri();
    s.scegliCopia(PORTATILE);
    await s.avanti();
    expect(html()).toContain('In questa copia non ci sono le cartelle di un utente.');
    expect(spento(html(), 'Avanti')).toBe(false);
  });

  it('una cartella di fuori si suggerisce, non si abbina da sola', async () => {
    const { s, html } = await apri();
    s.scegliCopia(PORTATILE);
    await s.avanti();
    const scelta = () => html().match(/<select[^>]*>(?:(?!<\/select>).)*<\/select>/g)!.map((x) => x.match(/<option value="([^"]*)" selected=""/)?.[1]);
    expect(soloTesto(html())).toMatch(/D:\\Foto 1\.840 file, 5,2 GB/);
    expect(scelta()).toEqual(['', '']);
    expect(html()).toContain('Era la cartella Immagini?');
    s.assegna('D:\\Foto', 'Pictures');
    expect(scelta()).toEqual(['Pictures', '']);
    expect(html()).not.toContain('Era la cartella Immagini?');
    s.assegna('D:\\Foto', '');
    expect(html()).toContain('Era la cartella Immagini?');
  });

  it('al suo posto torna solo quello che può', async () => {
    lettura = async (c) => {
      const l = await agenteDemo.leggiCopia(c);
      return { ...l, radici: l.radici.map((r, i) => ({ ...r, puoTornare: i === 0 })) };
    };
    const { s, html } = await apri();
    s.scegliCopia(PORTATILE);
    await s.avanti();
    expect(html()).toContain('Al suo posto (D:\\Foto)');
    expect(html()).not.toContain('Al suo posto (D:\\Gestionale)');
    s.assegna('D:\\Foto', 'originale');
    await s.avanti();
    expect(fatte('POST /ritorno/anteprima')).toMatchObject([{ copia: PORTATILE, scelte: { profilo: 'mario', assegnate: {}, inOriginale: ['D:\\Foto'] } }]);
    s.indietro();
    s.assegna('D:\\Foto', 'Music');
    await s.avanti();
    expect(fatte('POST /ritorno/anteprima')[1]).toMatchObject({ scelte: { assegnate: { 'D:\\Foto': 'Music' }, inOriginale: [] } });
  });
});

describe('3. controlla', () => {
  it('la domanda su OneDrive ha due scelte, nessuna già fatta, e senza risposta non si parte', async () => {
    const { s, html } = await controlla();
    const t = soloTesto(html());
    expect(html()).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Controlla</);
    expect(t).toMatch(/11\.644 file, 17,1 GB/);
    expect(t).toContain('Rimetti nelle cartelle di OneDrive (verranno caricate)');
    expect(t).toContain('Rimetti in Dati dal PC vecchio');
    expect(radio(html())).toEqual([['onedrive', false], ['dati', false]]);
    expect(spento(html(), 'Avvia il ritorno')).toBe(true);
    expect(html()).toContain('Prima rispondi alla domanda su OneDrive.');

    s.imposta({ oneDrive: 'dati' });
    expect(spento(html(), 'Avvia il ritorno')).toBe(true); // l'anteprima non è più quella
    await attendi();
    expect(fatte('POST /ritorno/anteprima')[1]).toMatchObject({ scelte: { oneDrive: 'dati' } });
    expect(radio(html())).toEqual([['onedrive', false], ['dati', true]]);
    expect(html()).not.toContain('Prima rispondi');
    expect(spento(html(), 'Avvia il ritorno')).toBe(false);
  });

  it('con i dati dimostrativi si guarda ma non si parte', async () => {
    const { s, html } = await controlla(false);
    s.imposta({ oneDrive: 'onedrive' });
    await attendi();
    expect(spento(html(), 'Avvia il ritorno')).toBe(true);
    expect(soloTesto(html())).toMatch(/C:\\Users\\mario\\OneDrive\\Documenti 6\.480 file, 3,1 GB/);
  });

  it('la domanda sul server', async () => {
    const dest = (cartella: string, file: number, presenti = 0): Riepilogo => ({ dest: `\\\\server\\mario\\${cartella}`, file, byte: file * 1e6, presenti, conflitti: 0, nomiCorretti: 0, lunghi: 0, esclusi: 0, libero: 0, margine: 0, basta: true });
    anteprima = async (r) => ({
      ...(await agenteDemo.anteprima(r)),
      riepiloghi: [dest('Documenti', 5), dest('Immagini', 2), dest('Musica', 0, 1), dest('Video', 0)],
      domande: r.scelte.server ? [] : ['server'],
      oneDrive: { file: 0, byte: 0 },
      server: { file: 7, byte: 7e6 },
    });
    const { s, html } = await controlla();
    const t = soloTesto(html());
    expect(t).toMatch(/7 file, 7,0 MB/);
    expect(t).toContain('Su \\\\server\\mario 7,0 MB da scrivere Nomi'); // lo spazio libero non si sa
    expect(t).toMatch(/mario\\Musica 0 file, 0 B 1 già presente/);
    expect(t).not.toContain('mario\\Video');
    expect(radio(html())).toEqual([['server', false], ['dati', false]]);
    expect(html()).toContain('Prima rispondi alla domanda sul server.');
    s.imposta({ server: 'server' });
    await attendi();
    expect(spento(html(), 'Avvia il ritorno')).toBe(false);
  });

  it('che cosa finisce dove, i nomi che cambiano e quello che resta nella copia', async () => {
    const { s, html } = await controlla();
    s.imposta({ oneDrive: 'dati' });
    await attendi();
    const t = soloTesto(html());
    expect(t).toMatch(/C:\\Users\\mario\\Downloads 318 file, 2,4 GB 12 già presenti, 1 accanto a un file diverso/);
    expect(t).toMatch(/C:\\Users\\mario\\Dati dal PC vecchio 13\.796 file/);
    expect(t).toMatch(/Nomi che cambiano: 1 C\/Users\/mario\/Downloads\/listino\.pdf diventa C:\\Users\\mario\\Downloads\\listino \(dal PC vecchio\)\.pdf \(c'è già un file diverso\)/);
    expect(t).toMatch(/Restano nella copia .*AppData del vecchio profilo: 48\.312 file, 11,4 GB/);
    expect(t).toMatch(/Su C: 35,4 GB da scrivere, 297,0 GB liberi/);
  });

  it('se non c\'è niente da rimettere non si parte', async () => {
    const vuoto = { file: 0, byte: 0, presenti: 0 };
    anteprima = async (r) => {
      const p = await agenteDemo.anteprima(r);
      return { ...p, domande: [], riepiloghi: p.riepiloghi.map((x) => ({ ...x, ...vuoto, ...(r.scelte.appData && { presenti: 1 }) })) };
    };
    const { s, html } = await controlla();
    expect(html()).toContain('Con queste scelte non c\'è niente da rimettere.');
    expect(spento(html(), 'Avvia il ritorno')).toBe(true);
    s.imposta({ appData: true }); // un file che c'è già si può ricontrollare
    await attendi();
    expect(spento(html(), 'Avvia il ritorno')).toBe(false);
  });

  it('i nomi che cambiano arrivano fino a 200, e si vede', async () => {
    anteprima = async (r) => ({ ...(await agenteDemo.anteprima(r)), esempi: Array.from({ length: 200 }, (_, i) => ({ rel: `C/${i}.txt`, dest: `C:\\${i}_.txt`, nota: 'x' })) });
    expect((await controlla()).html()).toContain('Nomi che cambiano: 200 o più');
  });

  it('mentre arriva la prima anteprima non c\'è niente da avviare; se si torna indietro si ferma', async () => {
    const { s, html } = await apri();
    s.scegliCopia(PORTATILE);
    await s.avanti();
    let ferma: AbortSignal | undefined;
    anteprima = (_r, signal) => {
      ferma = signal;
      return new Promise(() => {});
    };
    void s.avanti();
    await attendi();
    expect(html()).toContain('Guardo che cosa c\'è già su questo PC…');
    expect(pulsante(html(), 'Riprova')).toBeUndefined();
    expect(spento(html(), 'Avvia il ritorno')).toBe(true);
    s.indietro();
    expect(ferma?.aborted).toBe(true);
    expect(html()).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Abbina</);
  });

  it('tornando indietro l\'anteprima vecchia non vale più', async () => {
    const { s, html } = await controlla();
    s.indietro();
    anteprima = () => new Promise(() => {});
    void s.avanti();
    await attendi();
    expect(html()).not.toContain('Dove finiscono i file');
  });

  it('gli avvisi dell\'anteprima e quelli della copia', async () => {
    anteprima = async (r) => ({ ...(await agenteDemo.anteprima(r)), avvisi: ['La cartella Musica è in Z:\\Musica, che non risponde: i suoi file vanno in «Dati dal PC vecchio».'] });
    const { html } = await controlla();
    expect(html()).toContain('La cartella Musica è in Z:\\Musica, che non risponde');
  });

  it('le opzioni: quelle che cambiano il piano rifanno l\'anteprima', async () => {
    const { s, html } = await controlla();
    const accese = () => [...html().matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].map((x) => x[0].includes('checked=""'));
    expect(accese()).toEqual([false, false, false, false, true]); // solo il contrassegno di Internet
    for (const o of ['vecchia cartella OneDrive', 'AppData', 'nascosti e di sistema', 'Rileggi i file scritti', 'scaricato da Internet']) expect(html()).toContain(o);
    expect(html()).toContain('Le password salvate non funzionano su un altro PC');
    s.imposta({ rileggi: true, zona: false, parallelo: 2 });
    await attendi();
    expect(fatte('POST /ritorno/anteprima')).toHaveLength(1);
    expect(accese()).toEqual([false, false, false, true, false]);
    expect(html()).toMatch(/<option value="2" selected="">2<\/option>/);
    s.imposta({ appData: true });
    s.imposta({ nascostiSistema: true });
    await attendi();
    expect(fatte('POST /ritorno/anteprima').at(-1)).toMatchObject({ scelte: { appData: true, nascostiSistema: true, rileggi: true, zona: false, parallelo: 2 } });
    s.imposta({ vecchiaOneDrive: true });
    await attendi();
    expect(fatte('POST /ritorno/anteprima').at(-1)).toMatchObject({ scelte: { vecchiaOneDrive: true } });
  });

  it('vale solo l\'ultima anteprima, e quelle di prima si fermano', async () => {
    const { s, html } = await controlla();
    const risposte: (() => void)[] = [];
    const segnali: (AbortSignal | undefined)[] = [];
    anteprima = async (r, signal) => {
      segnali.push(signal);
      await new Promise<void>((si) => risposte.push(si));
      if (r.scelte.appData) throw new Error('una richiesta fermata');
      return agenteDemo.anteprima(r);
    };
    s.imposta({ appData: true });
    s.imposta({ appData: false });
    s.imposta({ oneDrive: 'onedrive' });
    s.imposta({ oneDrive: 'dati' });
    await attendi();
    expect(segnali.map((x) => x?.aborted)).toEqual([true, true, true, false]);
    risposte[3]();
    await attendi();
    risposte.forEach((va) => va());
    await attendi();
    expect(html()).not.toContain('una richiesta fermata');
    expect(html()).not.toContain('C:\\Users\\mario\\OneDrive\\Documenti');
    expect(html()).toContain('C:\\Users\\mario\\Dati dal PC vecchio');
  });

  it('un\'anteprima non riuscita lo dice e non lascia partire', async () => {
    const { s, html } = await controlla();
    s.imposta({ oneDrive: 'dati' });
    await attendi();
    expect(spento(html(), 'Avvia il ritorno')).toBe(false);
    const buona = anteprima;
    anteprima = async () => {
      throw new Error('Windows non dice qual è la cartella dell\'utente.');
    };
    s.imposta({ appData: true });
    expect(spento(html(), 'Avvia il ritorno')).toBe(true); // sta rifacendo i conti
    await attendi();
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*Windows non dice qual è la cartella dell'utente\./);
    expect(spento(html(), 'Avvia il ritorno')).toBe(true);
    anteprima = buona;
    expect(spento(html(), 'Riprova')).toBe(false);
    await s.avanti();
    expect(html()).not.toContain('role="alert"');
    expect(spento(html(), 'Avvia il ritorno')).toBe(false);
  });

  it('se lo spazio non basta lo dice, e prima di partire chiede', async () => {
    anteprima = async (r) => {
      const p = await agenteDemo.anteprima(r);
      return { ...p, riepiloghi: p.riepiloghi.map((x) => ({ ...x, libero: 12e9, margine: 5e9, basta: false })) };
    };
    const { s, html } = await controlla();
    s.imposta({ oneDrive: 'dati' });
    await attendi();
    const avviso = 'Su C: non c\'è abbastanza spazio: 35,4 GB da scrivere, 12,0 GB liberi, e 5,0 GB vanno lasciati a Windows.';
    expect(soloTesto(html())).toContain(avviso);
    expect(html()).not.toContain('role="dialog"');
    await s.avvia();
    expect(fatte('POST /ritorno')).toHaveLength(0);
    expect(html()).toMatch(/role="dialog"/);
    expect(html()).toContain('Continuando rimetto i file che ci stanno e lascio libero almeno 1 GB.');
    s.annullaAvvio();
    expect(html()).not.toContain('role="dialog"');
    await s.avvia();
    void s.avvia();
    await s.avvia(); // un doppio clic parte una volta sola
    await attendi();
    expect(fatte('POST /ritorno')).toHaveLength(1);
    expect(html()).not.toContain('role="dialog"');
  });

  it('«Avvia il ritorno» manda le scelte', async () => {
    const { s, html } = await controlla();
    s.imposta({ oneDrive: 'dati' });
    await attendi();
    info = { ...infoDemo, lavoro: { tipo: 'ritorno', inCorso: true, stato: { fase: 'controllo' } } };
    await s.avvia();
    expect(fatte('POST /ritorno')).toMatchObject([{ copia: PORTATILE, scelte: { profilo: 'mario', oneDrive: 'dati', zona: true } }]);
    expect(html()).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Ritorno</);
  });

  it.each([true, false])('una domanda comparsa dopo l\'anteprima: il ritorno non parte e la pagina la mostra (finito subito: %s)', async (subito) => {
    anteprima = async (r) => ({ ...(await agenteDemo.anteprima(r)), domande: [], oneDrive: { file: 0, byte: 0 } });
    const { t, s, html } = await controlla();
    expect(spento(html(), 'Avvia il ritorno')).toBe(false);
    anteprima = agenteDemo.anteprima;
    const errore = 'Alcune cartelle di questo PC stanno in OneDrive: prima scegli dove rimettere i loro file.';
    if (!subito) {
      lavoro({ fase: 'controllo' });
      await s.avvia();
      expect(fatte('POST /ritorno/anteprima')).toHaveLength(1);
    }
    lavoro({ fase: 'finita', errore }, false);
    await (subito ? s.avvia() : t.dopoAzione());
    expect(spento(html(), 'Avvia il ritorno')).toBe(true); // rifà i conti
    await attendi();
    expect(fatte('POST /ritorno/anteprima')).toHaveLength(2);
    expect(html()).toMatch(new RegExp(`role="alert"(?:(?!</p>).)*${errore}`));
    expect(html()).not.toContain('Prima rispondi'); // lo dice già l'errore
    expect(radio(html())).toEqual([['onedrive', false], ['dati', false]]);
    expect(spento(html(), 'Avvia il ritorno')).toBe(true);
    s.imposta({ oneDrive: 'dati' });
    await attendi();
    expect(html()).not.toContain(errore);
    expect(spento(html(), 'Avvia il ritorno')).toBe(false);
    // Da qui in poi conta solo il prossimo avvio.
    await t.dopoAzione();
    expect(fatte('POST /ritorno/anteprima')).toHaveLength(3);
  });

  it('un avvio rifiutato dice perché', async () => {
    const { s, html } = await controlla();
    s.imposta({ oneDrive: 'dati' });
    await attendi();
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'C\'è già una copia in corso.' }), { status: 409 }));
    await s.avvia();
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*C'è già una copia in corso\./);
    expect(spento(html(), 'Avvia il ritorno')).toBe(false);
  });
});

const lavoro = (stato: StatoRitorno, inCorso = true) => {
  info = { ...infoDemo, lavoro: { tipo: 'ritorno', inCorso, stato } };
};

describe('4. ritorno', () => {
  it('controllo, poi file, velocità e tempo rimasto', async () => {
    lavoro({ fase: 'controllo' });
    let h = (await apri()).html();
    expect(h).toContain('Controllo: rileggo la copia e le cartelle di questo PC…');
    expect(h).toMatch(/role="progressbar"/);
    expect(pulsante(h, 'Interrompi')).toBeDefined();
    const corrente = 'C/Users/mario/Videos/festa.mp4';
    lavoro({ fase: 'scrittura', avanzamento: { fase: 'scrittura', file: 25, fileTotali: 100, byte: 3e9, byteTotali: 12e9, corrente, velocita: 100e6 } });
    h = (await apri()).html();
    const t = soloTesto(h);
    expect(t).toMatch(/Ritorno in corso… 25 di 100 file, 3,0 GB di 12,0 GB/);
    expect(t).toMatch(/100,0 MB\/s/);
    expect(t).toMatch(/tempo rimasto 1 min 30 s/);
    expect(t).toContain(corrente);
    expect(h).toMatch(/aria-valuemax="100"[^>]*aria-valuenow="25"/);
    expect(h).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Ritorno</);
    expect(h).not.toContain('Avanti');
  });

  it('confermato «Interrompi», il pulsante si spegne finché il ritorno si ferma', async () => {
    lavoro({ fase: 'controllo' });
    const { t, s, html } = await apri();
    expect(spento(html(), 'Interrompi')).toBe(false);
    const fermo = t.interrompi();
    expect(spento(html(), 'Interrompi')).toBe(true);
    expect(html()).toMatch(/role="status"[^>]*>Interrompo il ritorno…</);
    await fermo;
    expect(fatte('DELETE /lavoro')).toHaveLength(1);
    lavoro({ fase: 'finita', errore: 'Ritorno annullato: non è stato rimesso nessun file.' }, false);
    await t.dopoAzione();
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*Ritorno annullato: non è stato rimesso nessun file\./);
    s.scegliCopia(RECEPTION);
    expect(html()).not.toContain('Ritorno annullato');
  });
});

describe('5. rapporto', () => {
  const esito = (p: Partial<EsitoRitorno> = {}): EsitoRitorno => ({
    testo: 'COMPLETATO', conteggi: { creato: 1200, presente: 3 }, daParte: 0, rapporto: `${PORTATILE}\\Rapporto_ritorno.html`, dati: 'C:\\Users\\mario\\Dati dal PC vecchio', avvisi: [], gruppi: [], ...p,
  });
  const finito = async (p: Partial<EsitoRitorno> = {}, errore?: string) => {
    lavoro({ fase: 'finita', esito: esito(p), errore }, false);
    return apri();
  };

  it('riuscito: i conti e i due pulsanti', async () => {
    const h = (await finito()).html();
    const t = soloTesto(h);
    expect(t).toMatch(/Ritorno completato/);
    expect(t).toMatch(/rimessi 1\.200/);
    expect(t).toMatch(/già presenti, saltati 3/);
    expect(t).not.toMatch(/non riusciti|rovinati|non fatti/);
    for (const b of ['Apri Dati dal PC vecchio', 'Apri il rapporto', 'Nuovo ritorno']) expect(spento(h, b)).toBe(false);
    expect(pulsante(h, 'Rifai il ritorno')).toBeUndefined();
    expect(h).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Rapporto</);
    expect(t).toContain('Rimozione sicura dell\'hardware');
  });

  it('solo i pulsanti di quello che c\'è', async () => {
    const h = (await finito({ dati: '', rapporto: '' }, 'Non sono riuscito a scrivere il rapporto: disco pieno.')).html();
    expect(pulsante(h, 'Apri Dati dal PC vecchio')).toBeUndefined();
    expect(pulsante(h, 'Apri il rapporto')).toBeUndefined();
    expect(h).toMatch(/role="alert"(?:(?!<\/p>).)*Non sono riuscito a scrivere il rapporto/);
  });

  it('con errori: che cosa, perché e che cosa fare', async () => {
    const h = (
      await finito({
        testo: 'COMPLETATO CON ERRORI',
        conteggi: { creato: 10, errore: 2, rovinato: 1, rinominato: 4, escluso: 5 },
        gruppi: [{ causa: { id: 'accesso', numero: 5, titolo: 'Accesso negato da Windows', gravita: 'errore', perche: 'Windows non lascia scrivere.', passi: ['Guarda i permessi.', 'Rifai il ritorno.'] }, file: 2, byte: 2e6, esempi: ['C/Users/mario/Documents/a.txt', 'C/Users/mario/Documents/b.txt'] }],
      })
    ).html();
    const t = soloTesto(h);
    expect(t).toMatch(/Ritorno completato, con errori/);
    expect(t).toMatch(/non riusciti 2/);
    expect(t).toMatch(/rovinati sulla penna 1/);
    expect(t).toMatch(/rimessi accanto a un file diverso 4/);
    expect(t).toMatch(/lasciati nella copia 5/);
    expect(t).toMatch(/Accesso negato da Windows 2 file, 2,0 MB Perché Windows non lascia scrivere\. Cosa fare Guarda i permessi\. Rifai il ritorno\. File interessati C\/Users/);
    expect(spento(h, 'Rifai il ritorno')).toBe(false);
  });

  it('gli avvisi della copia e del piano restano anche a lavoro finito', async () => {
    const h = (await finito({ avvisi: ['La copia è stata interrotta: possono mancare dei file.', 'La cartella Musica non risponde.'] })).html();
    expect(h.match(/class="notice warn"/g)).toHaveLength(2);
    expect(h).toContain('La copia è stata interrotta: possono mancare dei file.');
    expect((await finito()).html()).not.toContain('class="notice warn"');
  });

  it('di un file che manca non si sa quanto era grande', async () => {
    const causa = { id: 'mancante', numero: 2, titolo: 'File che mancano nella copia', gravita: 'errore' as const, perche: 'Sull\'unità non ci sono più.', passi: ['Ricopiali.'] };
    const t = soloTesto((await finito({ testo: 'COMPLETATO CON ERRORI', gruppi: [{ causa, file: 1, byte: 0, esempi: ['C/a.txt'] }] })).html());
    expect(t).toMatch(/File che mancano nella copia 1 file Perché/);
  });

  it('interrotto, con il motivo', async () => {
    const h = (await finito({ testo: 'INTERROTTO', conteggi: { interrotto: 9 } }, 'L\'unità con la copia si è scollegata durante il ritorno.')).html();
    expect(soloTesto(h)).toMatch(/Ritorno interrotto/);
    expect(soloTesto(h)).toMatch(/rimessi 0/);
    expect(soloTesto(h)).toMatch(/non fatti 9/);
    expect(h).toMatch(/role="alert"(?:(?!<\/p>).)*L'unità con la copia si è scollegata/);
    expect(spento(h, 'Rifai il ritorno')).toBe(false);
  });

  it('«Rifai il ritorno» torna a «Controlla» con le scelte di prima, o all\'inizio se non ci sono più', async () => {
    const { t, s, html } = await controlla();
    s.imposta({ oneDrive: 'dati' });
    await attendi();
    const prima = fatte('POST /ritorno/anteprima').length;
    lavoro({ fase: 'finita', esito: esito({ testo: 'INTERROTTO' }) }, false);
    await s.avvia();
    expect(html()).toContain('Ritorno interrotto');
    await s.rifai();
    expect(fatte('POST /ritorno/anteprima')).toHaveLength(prima + 1); // quello che c'è già sul PC è cambiato
    expect(html()).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Controlla</);
    expect(radio(html())).toEqual([['onedrive', false], ['dati', true]]);
    expect(spento(html(), 'Avvia il ritorno')).toBe(false);
    await t.dopoAzione();
    expect(html()).not.toContain('Ritorno interrotto');

    const nuova = await finito({ testo: 'INTERROTTO' }); // la pagina è stata ricaricata
    await nuova.s.rifai();
    expect(nuova.html()).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Scegli la copia</);
  });

  it('«Nuovo ritorno» ricomincia dalla scelta', async () => {
    const { s, html } = await finito();
    s.nuovo();
    expect(html()).toMatch(/aria-current="step"(?:(?!<\/li>).)*>Scegli la copia</);
    expect(radio(html()).every((r) => !r[1])).toBe(true);
  });
});
