import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { agenteDemo, infoDemo } from '../src/demo/trasferimento';
import { guideById } from '../src/guides';
import { SchedaMega } from '../src/ui/trasferimento/mega';
import { PaginaTrasferimento } from '../src/ui/trasferimento/pagina';
import { megaDi, mandaSuMega } from '../src/ui/trasferimento/scelte-mega';
import { trasferimento } from '../src/ui/trasferimento/stato';
import type { EsitoMega, InfoMega, InfoTrasferimento, StatoMega } from '../src/ui/trasferimento/tipi';

// Il Modale vero va in un portale, che qui non c'è.
vi.mock('../src/ui/modale', async () => {
  const { createElement: crea } = await import('react');
  return { Modale: (p: { titolo: ReactNode; children: ReactNode }) => crea('section', { role: 'dialog' }, crea('h2', null, p.titolo), p.children) };
});

// Scheda «MEGA»: accesso, copie da caricare, caricamento ed esito. I dati sono quelli dimostrativi, dati anche come
// risposte dell'agente.

const PORTATILE = 'E:\\SalvaDati_PORTATILE-DEMO_2026-12-14_0915';
const RECEPTION = 'F:\\SalvaDati_RECEPTION_2026-11-30_1740';
const PAROLA = 'Segreta-Parola-1';
const io = { email: 'copie@esempio.it', password: PAROLA, codice: '' };

let info: InfoTrasferimento;
let mega: InfoMega;
/** Risposta all'accesso: stato HTTP e corpo. */
let accesso: (signal?: AbortSignal) => Promise<[number, object | string]>;
/** Rifiuti alle altre richieste, per via. */
let rifiuti: Record<string, string>;
/** Le richieste fatte all'agente, con il loro corpo. */
let richieste: [string, unknown][];
const fatte = (via: string) => richieste.filter((r) => r[0] === via).map((r) => r[1]);

beforeEach(async () => {
  info = infoDemo;
  mega = { ...(await agenteDemo.mega()), accesso: false, email: '', spazio: { usato: 0, totale: 0 } };
  accesso = async () => {
    mega = await agenteDemo.mega();
    return [200, { email: mega.email }];
  };
  rifiuti = {};
  richieste = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const via = `${init.method ?? 'GET'} ${url.replace('api/trasferimento', '')}`;
    richieste.push([via, init.body ? JSON.parse(init.body as string) : undefined]);
    if (rifiuti[via]) return new Response(JSON.stringify({ error: rifiuti[via] }), { status: 409 });
    const [status, r] = via === 'POST /mega/accesso' ? await accesso(init.signal ?? undefined) : [200, via === 'GET ' ? info : via === 'GET /mega' ? mega : {}];
    return new Response(typeof r === 'string' ? r : JSON.stringify(r), { status });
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
const campo = (html: string, etichetta: string) => {
  const id = html.match(new RegExp(`<label for="([^"]*)">${etichetta}</label>`))?.[1];
  return [...html.matchAll(/<input[^>]*>/g)].map((x) => x[0]).find((x) => id && x.includes(`id="${id}"`));
};

/** La scheda aperta su un agente (o sui dati dimostrativi), quando ha letto l'account. */
async function apri(agente = true) {
  const t = trasferimento(agente);
  await t.dopoAzione();
  const s = megaDi(t, agente);
  const smetti = s.segui();
  await attendi();
  smetti();
  return { t, s, html: () => pulito(renderToStaticMarkup(createElement(SchedaMega, { t, agente }))) };
}

/** La scheda con l'accesso fatto. */
async function dentro() {
  mega = await agenteDemo.mega();
  return apri();
}

describe('accesso', () => {
  it('prima di sapere se si è collegati, e se non si riesce a saperlo', async () => {
    const t = trasferimento(true);
    await t.dopoAzione();
    const html = () => pulito(renderToStaticMarkup(createElement(SchedaMega, { t, agente: true })));
    expect(html()).toContain('Controllo il collegamento con MEGA…');
    rifiuti['GET /mega'] = 'La pagina non ha la chiave di Polaris.';
    const smetti = megaDi(t, true).segui();
    await attendi();
    smetti();
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*La pagina non ha la chiave di Polaris\./);
    expect(html()).not.toContain('Controllo il collegamento');
    rifiuti = {};
    megaDi(t, true).segui()();
    await attendi();
    expect(html()).not.toContain('role="alert"');
    expect(html()).toContain('Accedi a MEGA');
  });

  it('il modulo non lascia tracce della password e il codice non c\'è finché MEGA non lo chiede', async () => {
    const h = (await apri()).html();
    expect(h).toContain('Accedi a MEGA');
    expect(h).toContain('L\'account su cui mandare una copia già fatta sulla penna.');
    expect(h).toMatch(/<form[^>]*autocomplete="off"/i);
    const password = campo(h, 'Password')!;
    expect(password).toMatch(/type="password"/);
    expect(password).toMatch(/autocomplete="off"/i);
    expect(password).toMatch(/spellcheck="false"/i); // mostrata, il correttore del browser potrebbe mandarla a Microsoft
    expect(password).toMatch(/value=""/);
    expect(pulsante(h, 'Mostra')).toMatch(/^<button type="button" class="btn" aria-label="Mostra la password">$/); // la scritta cambia: niente aria-pressed
    expect(campo(h, 'Email dell\'account')).toMatch(/type="email"/);
    for (const c of ['Email dell\'account', 'Password']) expect(campo(h, c)).toMatch(/required=""/); // dopo un rifiuto si torna al primo che non va
    expect(h).not.toContain('Codice a 6 cifre');
    expect(pulsante(h, 'Accedi')).toMatch(/type="submit"/);
    expect(spento(h, 'Accedi')).toBe(false);
    expect(pulsante(h, 'Annulla')).toBeUndefined();
    expect(h).not.toContain('Mi collego a MEGA…');
    expect(h).toContain('La password serve solo a entrare: Polaris non la scrive né sulla penna né sul PC, e quando lo chiudi esce da MEGA.');
  });

  it('che cosa sapere prima di accedere', async () => {
    const t = soloTesto((await apri()).html());
    expect(t).toContain('Prima di accedere');
    for (const punto of [
      'I file partono dal PC già cifrati con la chiave dell\'account, come quelli caricati dai programmi di MEGA.',
      'Finiscono in Cloud Drive › STARNET Vega › nome della copia . Il resto dell\'account non viene toccato e Polaris su MEGA non cancella nulla.',
      'Conviene un account MEGA dedicato alle copie , con la verifica in due passaggi: la password viene scritta su PC che non sono tuoi.',
      'Copie con dati di pazienti o di altre persone vanno solo su un account che l\'organizzazione è autorizzata a usare per quei dati.',
    ])
      expect(t).toContain(punto);
  });

  it('la guida si apre da prima dell\'accesso e dalle copie', async () => {
    expect(guideById('trasferimento-mega')).toBeDefined();
    const h = (await apri()).html();
    expect(pulsante(h.split('Prima di accedere')[1], 'Come funziona il caricamento')).toBeDefined();
    expect(pulsante((await dentro()).html(), 'Come funziona')).toBeDefined();
  });

  it('manda email, password e codice; la password non resta nello stato della scheda', async () => {
    const { s, html } = await apri();
    let visto = '';
    accesso = async () => {
      visto = JSON.stringify(s.leggi());
      mega = await agenteDemo.mega();
      return [200, { email: mega.email }];
    };
    const viste: string[] = [];
    const smetti = s.ascolta(() => viste.push(`${s.leggi().entra} ${s.leggi().info?.accesso}`));
    await s.accedi({ ...io, codice: '123 456' });
    smetti();
    expect(viste).not.toContain('false false'); // riuscito l'accesso, il modulo non ricompare nemmeno un attimo
    const quante = viste.length;
    s.scegli('');
    expect(viste).toHaveLength(quante);
    expect(fatte('POST /mega/accesso')).toEqual([{ ...io, codice: '123 456' }]);
    expect(visto).toContain('"entra":true');
    expect(visto + JSON.stringify(s.leggi())).not.toContain(PAROLA);
    expect(html()).toContain('Collegato a MEGA come');
  });

  it('durante l\'accesso dice a che punto è, e si può annullare', async () => {
    const { s, html } = await apri();
    accesso = async () => [401, { error: 'Email o password non corrette.' }];
    await s.accedi(io);
    let segnale: AbortSignal | undefined;
    accesso = (signal) =>
      new Promise((_, no) => {
        segnale = signal;
        signal!.addEventListener('abort', () => no(new DOMException('fermata', 'AbortError')));
      });
    const fine = s.accedi(io);
    await attendi();
    expect(pulsante(html(), 'Accesso in corso…')).toBeDefined();
    expect(spento(html(), 'Accesso in corso…')).toBe(true);
    expect(html()).toMatch(/role="status"[^>]*>(?:(?!<\/p>).)*Mi collego a MEGA…/);
    expect(campo(html(), 'Password')).toMatch(/disabled=""/);
    expect(html()).not.toContain('role="alert"'); // il rifiuto di prima non c'è più
    void s.accedi(io); // un doppio clic entra una volta sola
    mega = { ...mega, messaggio: 'MEGA chiede al PC una prova di calcolo prima di far entrare.' };
    const smetti = s.segui();
    await attendi();
    smetti();
    expect(html()).toContain('MEGA chiede al PC una prova di calcolo prima di far entrare.');
    expect(html()).not.toContain('Mi collego a MEGA…');
    mega = { ...mega, messaggio: '' };
    const viste: boolean[] = [];
    s.ascolta(() => viste.push(s.leggi().entra));
    s.annulla();
    expect(segnale!.aborted).toBe(true);
    await fine;
    expect(viste[0]).toBe(false); // senza aspettare la lettura dopo
    expect(fatte('POST /mega/accesso')).toHaveLength(2);
    expect(spento(html(), 'Accedi')).toBe(false);
    expect(html()).not.toContain('role="alert"');
  });

  it('dopo un rifiuto dice perché e conta i secondi prima di riprovare', async () => {
    const { s, html } = await apri();
    accesso = async () => [401, { error: 'Email o password non corrette.', codice: false, attesa: 4.6 }];
    vi.useFakeTimers();
    expect(await s.accedi(io)).toBe(false);
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*Email o password non corrette\./);
    expect(spento(html(), 'Riprova tra 5 s')).toBe(true);
    await s.accedi(io); // il pulsante spento non basta: anche Invio nei campi aspetta
    expect(fatte('POST /mega/accesso')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4000);
    expect(spento(html(), 'Riprova tra 1 s')).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(spento(html(), 'Accedi')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    await s.accedi(io);
    expect(fatte('POST /mega/accesso')).toHaveLength(2);
  });

  it('riaperta la pagina durante l\'attesa, i secondi li dice l\'agente', async () => {
    mega = { ...mega, attesa: 58.2 };
    const { s, html } = await apri();
    expect(spento(html(), 'Riprova tra 59 s')).toBe(true);
    vi.useFakeTimers();
    mega = { ...mega, attesa: 1.2 };
    const smetti = s.segui(); // una lettura dopo l'altra, e resta un conto solo
    await vi.advanceTimersByTimeAsync(0);
    smetti();
    expect(spento(html(), 'Riprova tra 2 s')).toBe(true);
    s.segui()();
    await vi.advanceTimersByTimeAsync(1500);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('quando MEGA chiede il codice compare il campo; un codice sbagliato è un errore', async () => {
    const { s, html } = await apri();
    accesso = async () => [401, { error: 'Questo account ha la verifica in due passaggi: scrivi il codice.', codice: true, attesa: 0 }];
    expect(await s.accedi(io)).toBe(true); // la password va tenuta
    const codice = campo(html(), 'Codice a 6 cifre dell\'app di autenticazione')!;
    expect(codice).toMatch(/inputmode="numeric"/i);
    expect(codice).toMatch(/maxlength="7"/i); // «123 456»
    expect(html()).toMatch(/role="status"[^>]*>(?:(?!<\/p>).)*Questo account ha la verifica in due passaggi: scrivi il codice\./);
    expect(html()).not.toContain('role="alert"');

    accesso = async () => [401, { error: 'Il codice non va bene.', codice: true, attesa: 0 }];
    expect(await s.accedi({ ...io, codice: '111111' })).toBe(true);
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*Il codice non va bene\./);
    expect(html()).toContain('Codice a 6 cifre');

    accesso = async () => [401, { error: 'Email o password non corrette.', codice: false, attesa: 0 }];
    expect(await s.accedi({ ...io, codice: '222222' })).toBe(false);
    expect(html()).not.toContain('Codice a 6 cifre');
  });

  it('se Polaris non risponde lo dice', async () => {
    const { s, html } = await apri();
    accesso = async () => {
      throw new TypeError('Failed to fetch');
    };
    await s.accedi(io);
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*Polaris non risponde/);
    accesso = async () => [502, '<html>Bad gateway</html>'];
    await s.accedi(io);
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*HTTP 502/);
  });

  it('con una copia già scelta la carica dopo l\'accesso, con la conferma', async () => {
    const { t, s, html } = await apri();
    mandaSuMega(t, true, RECEPTION);
    expect(t.leggi().scheda).toBe('mega');
    expect(soloTesto(html())).toContain('Dopo l\'accesso ti chiedo conferma e carico la copia SalvaDati_RECEPTION_2026-11-30_1740 .');
    expect(html()).not.toContain('role="dialog"');
    await s.accedi(io);
    expect(soloTesto(html())).toMatch(/Caricare questa copia su MEGA\? RECEPTION , copia del 30\/11\/2026 alle 17:40/);
    expect(fatte('POST /mega')).toEqual([]);
  });

  it('nei dati dimostrativi si vede un account collegato, senza poter fare niente', async () => {
    const { s, html } = await apri(false);
    expect(soloTesto(html())).toContain('Collegato a MEGA come copie@esempio.it');
    expect(spento(html(), 'Esci da MEGA')).toBe(true);
    s.scegli(PORTATILE);
    expect(spento(html().split('role="dialog"')[1], 'Carica su MEGA')).toBe(true);
    expect(richieste).toEqual([]);
  });
});

describe('collegato', () => {
  it('account, spazio e copie con il loro stato su MEGA', async () => {
    const { html } = await dentro();
    const t = soloTesto(html());
    expect(t).toContain('Collegato a MEGA come copie@esempio.it');
    expect(t).toContain('15,4 GB liberi su 21,5 GB');
    expect(html()).toMatch(/class="meter"(?:(?!<\/span>).)*scaleX\(0\.28/);
    expect(t).toContain('Le copie presenti sulle unità collegate. Su MEGA ognuna va in una cartella sua, dentro STARNET Vega.');
    expect(t).toMatch(/PORTATILE-DEMO E:\\SalvaDati_PORTATILE-DEMO_2026-12-14_0915 14\/12\/2026 alle 09:15, copiati 12\.904 file, 28,7 GB completata su MEGA il 14\/12\/2026 11:02, su copie@esempio\.it Rapporto Aggiorna su MEGA/);
    expect(t).toMatch(/RECEPTION F:\\SalvaDati_RECEPTION_2026-11-30_1740 30\/11\/2026 alle 17:40, copiati 8\.211 file, 15,2 GB con errori Non ancora caricata Carica su MEGA/);
    expect(html()).toMatch(/<span class="sev ok"><svg(?:(?!<\/span>).)*<\/svg> su MEGA<\/span>/); // mai solo con il colore
    expect(spento(html(), 'Esci da MEGA')).toBe(false);
  });

  it('ogni stato su MEGA ha la sua parola e il suo pulsante', async () => {
    mega = await agenteDemo.mega();
    const [c] = mega.copie;
    const stati = {
      ok: ['su MEGA', 'Aggiorna su MEGA'], note: ['su MEGA, con note', 'Aggiorna su MEGA'], errori: ['su MEGA in parte', 'Riprendi'],
      interrotta: ['caricamento interrotto', 'Riprendi'], bloccato: ['caricamento non avviato', 'Riprendi'], sconosciuto: ['caricamento: esito non noto', 'Riprendi'],
    } as const;
    const copie = Object.keys(stati).map((stato, i) => ({ ...c, percorso: `F:\\SalvaDati_${i}`, chiave: { ...c.chiave, pc: `PC${i}` }, mega: { ...c.mega!, stato: stato as keyof typeof stati } }));
    mega = { ...mega, copie: [...copie, { ...copie[0], percorso: 'F:\\SalvaDati_9', chiave: { ...c.chiave, pc: 'PC9' }, mega: { stato: 'sconosciuto', account: '', dove: '', quando: '' } }] };
    const t = soloTesto((await apri()).html());
    Object.values(stati).forEach(([parola, tasto], i) => expect(t).toMatch(new RegExp(`PC${i} F:\\\\SalvaDati_${i} (?:(?!PC\\d).)* ${parola} il 14/12/2026 11:02, su copie@esempio\\.it Rapporto ${tasto} `)));
    expect(t).toMatch(/PC9 (?:(?!PC\d).)* caricamento: esito non noto Rapporto Riprendi/); // un rapporto rovinato non dice quando
  });

  it('senza copie dice che cosa fare, e lo spazio che non si sa non si inventa', async () => {
    mega = { ...(await agenteDemo.mega()), copie: [], spazio: { usato: 0, totale: 0 } };
    const { html } = await apri();
    expect(html()).toContain('Sulle unità collegate non ci sono copie. Fanne una dalla scheda «Copia dal PC vecchio», poi torna qui.');
    expect(html()).not.toContain('liberi su');
    expect(html()).not.toContain('class="meter"');
  });

  it('uno spazio già sforato non diventa negativo', async () => {
    mega = { ...(await agenteDemo.mega()), spazio: { usato: 30e9, totale: 20e9 } };
    expect(soloTesto((await apri()).html())).toContain('0 B liberi su 20,0 GB');
  });

  it('«Esci da MEGA» torna all\'accesso; se non si può dice perché', async () => {
    const { s, html } = await dentro();
    rifiuti['POST /mega/esci'] = 'Prima ferma il caricamento in corso.';
    void s.esci();
    await s.esci();
    await attendi();
    expect(fatte('POST /mega/esci')).toHaveLength(1);
    expect(soloTesto(html())).toMatch(/Non posso uscire adesso Prima ferma il caricamento in corso\./);
    s.chiudiProblema();
    expect(html()).not.toContain('role="dialog"');
    expect(spento(html(), 'Esci da MEGA')).toBe(false);
    rifiuti = {};
    mega = { ...mega, accesso: false, email: '' };
    await s.esci();
    expect(html()).toContain('Accedi a MEGA');
  });

  it('le copie e l\'account si rileggono finché la scheda è aperta', async () => {
    const { t, s } = await dentro();
    vi.useFakeTimers();
    const prima = fatte('GET /mega').length;
    const smetti = s.segui();
    await vi.advanceTimersByTimeAsync(6500);
    expect(fatte('GET /mega').length - prima).toBe(3); // subito, a 3 secondi, a 6
    smetti();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fatte('GET /mega').length - prima).toBe(3);
    expect(megaDi(t, true)).toBe(s);

    let chieste = 0; // un agente che non risponde non si riempie di richieste
    vi.stubGlobal('fetch', () => (chieste++, new Promise(() => {})));
    s.segui();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(chieste).toBe(1);
  });

  it('durante l\'accesso si rilegge ogni secondo', async () => {
    const { s } = await apri();
    accesso = () => new Promise(() => {});
    vi.useFakeTimers();
    const smetti = s.segui();
    void s.accedi(io);
    await vi.advanceTimersByTimeAsync(0);
    const prima = fatte('GET /mega').length;
    await vi.advanceTimersByTimeAsync(3000);
    expect(fatte('GET /mega').length - prima).toBe(3);
    smetti();
  });

  it('una risposta partita prima di un\'azione non ne nasconde il risultato', async () => {
    const { s, html } = await apri();
    const lente: (() => void)[] = [];
    const veloce = globalThis.fetch;
    const fuori = mega;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (url !== 'api/trasferimento/mega' || init.method !== 'GET' || lente.length) return veloce(url, init);
      await new Promise<void>((si) => lente.push(si));
      return new Response(JSON.stringify(fuori));
    });
    const smetti = s.segui();
    await s.accedi(io);
    lente[0]();
    await attendi();
    smetti();
    expect(html()).toContain('Collegato a MEGA come');
  });
});

describe('conferma', () => {
  it('dice dove va e che cosa aspettarsi', async () => {
    const { s, html } = await dentro();
    s.scegli(PORTATILE);
    const t = soloTesto(html());
    expect(t).toContain('Caricare questa copia su MEGA? PORTATILE-DEMO , copia del 14/12/2026 alle 09:15 (copiati 12.904 file, 28,7 GB)');
    expect(t).toContain('Account: copie@esempio.it (15,4 GB liberi)');
    expect(t).toContain('Su MEGA va in Cloud Drive › STARNET Vega › SalvaDati_PORTATILE-DEMO_2026-12-14_0915 .');
    expect(t).toContain('Prima di caricare controllo lo spazio e faccio una prova di andata e ritorno con un file piccolo. I file già presenti su MEGA non vengono rispediti.');
    expect(t).toContain('Tieni la penna collegata e il PC acceso: i file piccoli sono lenti da caricare, perché MEGA li conferma uno per uno.');
    expect(t).not.toContain('Questa copia non è completa');
    s.scegli('');
    expect(html()).not.toContain('role="dialog"');
  });

  it('una copia non completa lo dice', async () => {
    const { s, html } = await dentro();
    s.scegli(RECEPTION);
    expect(soloTesto(html())).toContain('Questa copia non è completa. Il suo rapporto dice «con errori»: su MEGA arriverà quello che c\'è sulla penna, non di più.');
    const [c] = mega.copie;
    for (const [stato, parola] of [['interrotta', 'interrotta'], ['incompleta', 'non terminata'], ['sconosciuto', ''], ['note', '']] as const) {
      mega = { ...mega, spazio: { usato: 0, totale: 0 }, copie: [{ ...c, chiave: { ...c.chiave, stato } }] };
      const y = await apri();
      y.s.scegli(PORTATILE);
      const t = soloTesto(y.html());
      if (parola) expect(t).toContain(`Il suo rapporto dice «${parola}»`);
      else expect(t).not.toContain('Questa copia non è completa');
      expect(t).toContain('Account: copie@esempio.it Su MEGA va in'); // lo spazio che non si sa non si inventa
    }
  });

  it('una copia mandata dal vecchio programma nella cartella SalvaDati continua lì', async () => {
    mega = await agenteDemo.mega();
    const [c] = mega.copie;
    const vecchia = (account: string) => ({ ...c, mega: { ...c.mega!, account, dove: `SalvaDati/${c.nome}` } });
    mega = { ...mega, copie: [vecchia('copie@esempio.it')] };
    const { s, html } = await apri();
    s.scegli(PORTATILE);
    expect(soloTesto(html())).toContain('Su MEGA l\'ultima volta è andata in Cloud Drive › SalvaDati › SalvaDati_PORTATILE-DEMO_2026-12-14_0915 : se quella cartella c\'è ancora, continuo lì.');
    mega = { ...mega, copie: [vecchia('altro@esempio.it')] }; // su un altro account si comincia da capo
    const y = await apri();
    y.s.scegli(PORTATILE);
    expect(soloTesto(y.html())).toContain('Su MEGA va in Cloud Drive › STARNET Vega › SalvaDati_PORTATILE-DEMO_2026-12-14_0915 .');
  });

  it('«Carica su MEGA» parte una volta sola, e alla fine si vede com\'è andato', async () => {
    const { t, s, html } = await dentro();
    s.scegli(RECEPTION);
    info = { ...infoDemo, lavoro: { tipo: 'mega', inCorso: true, stato: inCorso() } };
    void s.carica();
    await s.carica();
    await attendi();
    expect(fatte('POST /mega')).toEqual([{ copia: RECEPTION }]);
    expect(html()).toContain('Analisi: confronto la copia con quello che c\'è su MEGA…');
    expect(s.leggi().copia).toBe('');
    info = { ...infoDemo, lavoro: { tipo: 'mega', inCorso: false, stato: inCorso({ fase: 'finita', esito: esito() }) } };
    await t.dopoAzione();
    expect(html()).toContain('Caricamento completato');
  });

  it('se non parte dice perché, e senza sessione si torna all\'accesso con la copia scelta', async () => {
    const { s, html } = await dentro();
    s.scegli(RECEPTION);
    rifiuti['POST /mega'] = 'copia non valida';
    await s.carica();
    expect(html().match(/role="dialog"/g)).toHaveLength(1);
    expect(soloTesto(html())).toMatch(/Il caricamento non parte copia non valida/);
    s.chiudiProblema();
    expect(html()).not.toContain('role="dialog"');
    s.scegli(RECEPTION);
    expect(spento(html().split('role="dialog"')[1], 'Carica su MEGA')).toBe(false);
    rifiuti['POST /mega'] = 'Prima accedi a MEGA.';
    mega = { ...mega, accesso: false, email: '' };
    await s.carica();
    expect(soloTesto(html())).toMatch(/Il caricamento non parte Prima accedi a MEGA\./);
    s.chiudiProblema();
    expect(html()).toContain('Accedi a MEGA');
    expect(soloTesto(html())).toContain('Dopo l\'accesso ti chiedo conferma e carico la copia SalvaDati_RECEPTION_2026-11-30_1740');
  });

  it('una copia staccata nel frattempo non si chiede più', async () => {
    const { s, html } = await dentro();
    s.scegli(RECEPTION);
    mega = { ...mega, copie: mega.copie.slice(0, 1) };
    s.segui()();
    await attendi();
    expect(html()).not.toContain('role="dialog"');
    mega = await agenteDemo.mega(); // ricollegata la penna, la domanda non ricompare da sola
    s.segui()();
    await attendi();
    expect(html()).toContain('RECEPTION');
    expect(html()).not.toContain('role="dialog"');
  });
});

const inCorso = (p: Partial<StatoMega> = {}): StatoMega => ({ fase: 'analisi', cartella: RECEPTION, dove: 'STARNET Vega/SalvaDati_RECEPTION_2026-11-30_1740', account: 'copie@esempio.it', ...p });

/** La scheda con quel caricamento, in corso o finito. */
async function lavoro(stato: StatoMega, collegato = true) {
  info = { ...infoDemo, lavoro: { tipo: 'mega', inCorso: stato.fase !== 'finita', stato } };
  if (collegato) mega = await agenteDemo.mega();
  return apri();
}

describe('caricamento in corso', () => {
  it('le fasi, con che cosa si sta facendo', async () => {
    const passo = (h: string) => h.match(/aria-current="step"(?:(?!<\/li>).)*<span>([^<]*)<\/span>/)?.[1];
    const a = { fase: 'cartelle', file: 3, fileTotali: 20, byte: 0, byteTotali: 0, corrente: '', velocita: 0 } as const;
    const fasi: [Partial<StatoMega>, string, string, string][] = [
      [{}, 'Analisi', 'Analisi: confronto la copia con quello che c\'è su MEGA…', 'In questa fase non viene modificato nulla.'],
      [{ fase: 'prova' }, 'Prova', 'Prova di andata e ritorno…', 'Mando su MEGA un file piccolo, lo riprendo e lo confronto. Se non torna identico non carico nulla.'],
      [{ fase: 'cartelle', avanzamento: a }, 'Caricamento', 'Creo le cartelle su MEGA…', '3 di 20 cartelle'],
      [{ fase: 'controllo', avanzamento: a }, 'Controllo', 'Controllo finale…', 'Verifico che ogni file risulti su MEGA con la sua dimensione, poi ne riscarico alcuni e li confronto con l\'originale.'],
    ];
    for (const [stato, passi, titolo, testo] of fasi) {
      const h = (await lavoro(inCorso(stato))).html();
      expect(passo(h)).toBe(passi);
      expect(h).toMatch(new RegExp(`<h3[^>]*role="status"[^>]*>${titolo}</h3>`));
      expect(soloTesto(h)).toContain(testo);
      expect(soloTesto(h)).toContain('Su MEGA: Cloud Drive › STARNET Vega › SalvaDati_RECEPTION_2026-11-30_1740');
      expect(h).toMatch(/progress indeterminate/);
      expect(pulsante(h, 'Interrompi')).toBeDefined();
    }
  });

  it('i file, la velocità e quello in corso', async () => {
    const h = (await lavoro(inCorso({ fase: 'caricamento', avanzamento: { fase: 'caricamento', file: 1200, fileTotali: 8213, byte: 3.8e9, byteTotali: 15.2e9, corrente: 'Mario/Documenti/lettera.docx', velocita: 2.4e6 } }))).html();
    const t = soloTesto(h);
    expect(t).toContain('Caricamento in corso…');
    expect(t).toContain('1.200 di 8.213 file, 3,8 GB di 15,2 GB');
    expect(t).toContain('25 %');
    expect(t).toMatch(/2,4 MB\/s/);
    expect(t).toContain('Mario/Documenti/lettera.docx');
  });

  it('se la rete manca lo dice', async () => {
    const { html } = await lavoro(inCorso({ fase: 'caricamento', messaggio: 'La rete non risponde: aspetto e riprovo.' }));
    expect(html()).toMatch(/role="status"[^>]*>(?:(?!<\/p>).)*La rete non risponde: aspetto e riprovo\./);
  });

  it('mentre si ferma', async () => {
    const { t, html } = await lavoro(inCorso());
    await t.interrompi();
    expect(html()).toContain('Interrompo il caricamento…');
    expect(fatte('DELETE /lavoro')).toHaveLength(1);
  });
});

const esito = (p: Partial<EsitoMega> = {}): EsitoMega => ({
  testo: 'COMPLETATO', titolo: 'Caricamento completato', sotto: 'Tutti i 8.213 file della copia (15,2 GB) sono su MEGA, nella cartella STARNET Vega › SalvaDati_RECEPTION_2026-11-30_1740.',
  copia: { file: 8213, byte: 15.2e9 }, caricati: { file: 8200, byte: 15.1e9 }, giaPresenti: { file: 13, byte: 0.1e9 }, nonCaricati: { file: 0, byte: 0 },
  rinominati: 0, cartelle: 412, prova: 'riuscita: un file di prova è andato su MEGA, è tornato indietro identico ed è stato tolto', controllo: '8.213 file presenti su MEGA con la dimensione giusta',
  campione: 'riuscita: 3 file riscaricati da MEGA e identici all\'originale', problemi: [], altriProblemi: 0, note: [], secondi: 5400, velocita: 2.8e6,
  spazio: { usato: 21.3e9, totale: 50e9 }, rapporto: `${RECEPTION}\\Caricamento_MEGA.txt`, ...p,
});
const finito = (e: Partial<EsitoMega> = {}, p: Partial<StatoMega> = {}, collegato = true) => lavoro(inCorso({ fase: 'finita', esito: esito(e), ...p }), collegato);

describe('com\'è finita', () => {
  it('riuscito: conti, controlli e che cosa sapere', async () => {
    const h = (await finito()).html();
    const t = soloTesto(h);
    expect(h).toMatch(/<h3[^>]*><svg[^>]*c-ok/);
    expect(t).toContain('Caricamento completato Tutti i 8.213 file della copia (15,2 GB) sono su MEGA');
    expect(t).toMatch(/file nella copia 8\.213/);
    expect(t).toMatch(/caricati adesso 8\.200/);
    expect(t).toMatch(/già presenti su MEGA 13/);
    expect(t).toMatch(/non caricati 0/);
    expect(t).toMatch(/cartelle create su MEGA 412/);
    expect(t).not.toContain('versioni precedenti rinominate');
    expect(t).toContain('Prova di andata e ritorno riuscita: un file di prova è andato su MEGA');
    expect(t).toContain('Controllo finale 8.213 file presenti su MEGA con la dimensione giusta');
    expect(t).toContain('Verifica a campione riuscita: 3 file riscaricati da MEGA');
    expect(t).toContain('Nessun problema: tutti i file della copia risultano su MEGA.');
    expect(t).toContain('Su MEGA i file portano la data del caricamento: la data originale resta nella copia sulla penna.');
    expect(t).toContain('Per riavere i file basta entrare su mega.nz, o usare un programma di MEGA, con lo stesso account.');
    expect(t).toContain('copie@esempio.it');
    expect(t).toContain('Cloud Drive › STARNET Vega › SalvaDati_RECEPTION_2026-11-30_1740');
    expect(t).toContain(RECEPTION);
    expect(t).toMatch(/1 h 30 min, velocità media 2,8 MB\/s/);
    expect(t).toContain('21,3 GB occupati su 50,0 GB');
    for (const no of ['Riprova', 'Riprendi il caricamento', 'Accedi di nuovo e riprendi']) expect(pulsante(h, no)).toBeUndefined();
    for (const si of ['Apri il rapporto del caricamento', 'Apri la cartella della copia', 'Torna alle copie']) expect(pulsante(h, si)).toBeDefined();
  });

  it('ogni esito ha la sua gravità, con l\'icona', async () => {
    const gravita = { COMPLETATO: 'ok', 'COMPLETATO (con note)': 'info', 'COMPLETATO CON ERRORI': 'warn', INTERROTTO: 'crit', 'NON AVVIATO': 'warn' } as const;
    for (const [testo, sev] of Object.entries(gravita)) expect((await finito({ testo: testo as EsitoMega['testo'] })).html()).toMatch(new RegExp(`<h3[^>]*><svg[^>]*c-${sev}`));
  });

  it('non avviato: la spiegazione si vede anche per una copia che non è quella scelta', async () => {
    const perche = 'Questa copia non è completa di niente: su MEGA c\'è già una cartella con questo nome fatta da un altro PC. Non ho caricato nulla.';
    const { s, html } = await finito({
      testo: 'NON AVVIATO', titolo: 'Caricamento non avviato', sotto: perche, prova: '', controllo: '', campione: '', rapporto: '', velocita: 0,
      caricati: { file: 0, byte: 0 }, giaPresenti: { file: 0, byte: 0 }, nonCaricati: { file: 8213, byte: 15.2e9 }, spazio: { usato: 0, totale: 0 },
    });
    const t = soloTesto(html());
    expect(t).toContain(`Caricamento non avviato ${perche}`);
    expect(t).toMatch(/Prova di andata e ritorno non fatto Controllo finale non fatto Verifica a campione non fatto/);
    expect(t).not.toContain('Nessun problema');
    expect(t).not.toContain('occupati su');
    expect(t).not.toContain('velocità media');
    expect(pulsante(html(), 'Apri il rapporto del caricamento')).toBeUndefined();
    await s.riprova(RECEPTION);
    expect(fatte('POST /mega')).toEqual([{ copia: RECEPTION }]);
  });

  it('con errori: l\'elenco di quello che è rimasto fuori', async () => {
    const h = (await finito({
      testo: 'COMPLETATO CON ERRORI', titolo: 'Caricamento finito, ma 201 file non sono su MEGA', nonCaricati: { file: 201, byte: 4e6 }, rinominati: 2,
      campione: 'NON riuscita: a.txt riletto da MEGA è diverso dall\'originale', controllo: 'non completata: la rete non va',
      problemi: [{ percorso: 'Mario/posta.pst', motivo: 'non riesco a leggerlo dalla penna: è in uso' }], altriProblemi: 200, note: ['Su MEGA c\'è un file doppio.'],
    })).html();
    const t = soloTesto(h);
    expect(t).toContain('Che cosa è rimasto fuori 201 voci');
    expect(t).toContain('«Riprova» ritenta solo questi file: quelli già arrivati non vengono rispediti.');
    expect(t).toContain('Mario/posta.pst non riesco a leggerlo dalla penna: è in uso');
    expect(t).toContain('Gli altri 200 sono nel rapporto del caricamento.');
    expect(t).toMatch(/versioni precedenti rinominate 2/);
    expect(t).toContain('Su MEGA c\'è un file doppio.');
    expect(t).not.toContain('Nessun problema');
    expect(h).toMatch(/<dd><svg[^>]*c-crit(?:(?!<\/dd>).)*NON riuscita: a\.txt/);
    expect(h).toMatch(/<dd><svg[^>]*c-crit(?:(?!<\/dd>).)*non completata: la rete non va/);
    expect(h).toContain('<dd>riuscita: un file di prova');
    expect(h).toMatch(/non caricati<\/div><div class="v c-crit">201</);
    const un = soloTesto((await finito({ testo: 'COMPLETATO CON ERRORI', problemi: [{ percorso: 'a', motivo: 'b' }], prova: 'non riuscita', controllo: '3 file non risultano su MEGA' })).html());
    expect(un).toContain('Che cosa è rimasto fuori 1 voce');
    expect(un).not.toContain('Gli altri');
    expect(spento(h, 'Riprova')).toBe(false);
  });

  it('i controlli non riusciti si distinguono, comunque lo dicano', async () => {
    for (const controllo of ['non riuscita', 'non completata: la rete non va', '3 file non risultano su MEGA', 'NON riuscita: a.txt'])
      expect((await finito({ controllo })).html()).toMatch(/Controllo finale<\/dt><dd><svg[^>]*c-crit/);
  });

  it('il lavoro finito di un\'altra scheda qui non si vede', async () => {
    info = { ...infoDemo, lavoro: { tipo: 'ritorno', inCorso: false, stato: { fase: 'finita', esito: esito() as never } } };
    const { html } = await dentro();
    expect(html()).toContain('Scegli la copia da caricare');
    expect(html()).not.toContain('Caricamento completato');
  });

  it('interrotto: si riprende senza rifare domande, o dopo un nuovo accesso', async () => {
    const e = { testo: 'INTERROTTO', titolo: 'Caricamento interrotto' } as const;
    const x = await finito({ ...e, problemi: [{ percorso: 'a.txt', motivo: 'boh' }] });
    expect(soloTesto(x.html())).toContain('Problemi incontrati prima dell\'interruzione 1 voce');
    expect(soloTesto(x.html())).not.toContain('«Riprova» ritenta solo');
    expect(spento(x.html(), 'Riprendi il caricamento')).toBe(false);
    const appena = trasferimento(true); // prima di sapere se si è collegati
    await appena.dopoAzione();
    expect(pulsante(pulito(renderToStaticMarkup(createElement(SchedaMega, { t: appena, agente: true }))), 'Riprendi il caricamento')).toBeDefined();
    await x.s.riprova(RECEPTION);
    expect(fatte('POST /mega')).toEqual([{ copia: RECEPTION }]);

    const y = await finito(e, {}, false);
    expect(soloTesto(y.html())).not.toContain('Nessun problema');
    mega = { ...mega, accesso: false, email: '' };
    const smetti = y.s.segui();
    await attendi();
    smetti();
    expect(pulsante(y.html(), 'Riprendi il caricamento')).toBeUndefined();
    expect(pulsante(y.html(), 'Accedi di nuovo e riprendi')).toBeDefined();
    richieste = [];
    await y.s.riprova(RECEPTION);
    expect(fatte('POST /mega')).toEqual([]);
    expect(soloTesto(y.html())).toContain('Dopo l\'accesso ti chiedo conferma e carico la copia SalvaDati_RECEPTION_2026-11-30_1740');
  });

  it('se «Riprova» non parte, l\'esito resta e la finestra dice perché', async () => {
    const { s, html } = await finito({ testo: 'INTERROTTO', titolo: 'Caricamento interrotto' });
    rifiuti['POST /mega'] = 'copia non valida';
    await s.riprova(RECEPTION);
    expect(soloTesto(html())).toMatch(/Il caricamento non parte copia non valida/);
    s.chiudiProblema();
    expect(html()).toContain('Caricamento interrotto');
    expect(html()).not.toContain('role="dialog"');
  });

  it('il rapporto non scritto è un errore', async () => {
    const { html } = await finito({ rapporto: '' }, { errore: 'Non sono riuscito a scrivere il rapporto del caricamento sulla penna: disco pieno' });
    expect(html()).toMatch(/role="alert"(?:(?!<\/p>).)*Non sono riuscito a scrivere il rapporto/);
    expect(pulsante(html(), 'Apri il rapporto del caricamento')).toBeUndefined();
  });

  it('«Torna alle copie»', async () => {
    const { s, html } = await finito();
    s.scegli('');
    expect(html()).toContain('Scegli la copia da caricare');
    expect(html()).not.toContain('role="dialog"');
  });
});

describe('dalle altre schede', () => {
  it('la pagina ha la scheda MEGA e la apre con la copia scelta', async () => {
    mega = await agenteDemo.mega();
    const { t } = await apri();
    const pagina = () => pulito(renderToStaticMarkup(createElement(PaginaTrasferimento, { t, agente: true })));
    expect(pagina().match(/role="tab"/g)).toHaveLength(3);
    mandaSuMega(t, true, PORTATILE);
    const h = pagina();
    expect(h).toMatch(/role="tab" aria-selected="true"[^>]*>(?:<span[^>]*><\/span>)?MEGA</);
    expect(h).toContain('Manda una copia già fatta su un account MEGA: i file partono cifrati, quelli già presenti non vengono rispediti e a fine caricamento c\'è un controllo.');
    expect(soloTesto(h)).toContain('Caricare questa copia su MEGA? PORTATILE-DEMO');
  });

  it('con un caricamento in corso le altre schede lo dicono', async () => {
    const { t } = await lavoro(inCorso());
    const pagina = () => pulito(renderToStaticMarkup(createElement(PaginaTrasferimento, { t, agente: true })));
    expect(pagina()).toContain('Analisi: confronto la copia con quello che c\'è su MEGA…');
    t.mostra('copia');
    expect(pagina()).toContain('C\'è un caricamento su MEGA in corso: un altro lavoro si può avviare quando finisce.');
  });
});
