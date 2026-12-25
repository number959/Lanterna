import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { infoDemo } from '../src/demo/trasferimento';
import { NomiNonSalvati } from '../src/ui/trasferimento/comuni';
import { PaginaTrasferimento } from '../src/ui/trasferimento/pagina';
import { trasferimento } from '../src/ui/trasferimento/stato';
import type { InfoTrasferimento } from '../src/ui/trasferimento/tipi';

// Pagina «Trasferimento dati»: intestazione, amministratore, errori.

afterEach(() => vi.unstubAllGlobals());
const testo = (html: string) => html.replace(/&#x27;/g, "'");

/** La pagina collegata a un agente che risponde così. */
async function apri(corpo: Partial<InfoTrasferimento> | { error: string }, status = 200) {
  const pieno = 'error' in corpo ? corpo : { ...infoDemo, ...corpo };
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(pieno), { status }));
  const t = trasferimento(true);
  await t.dopoAzione();
  return { t, html: () => testo(renderToStaticMarkup(createElement(PaginaTrasferimento, { t, agente: true }))) };
}
const rendi = async (corpo: Partial<InfoTrasferimento> | { error: string }, status = 200) => (await apri(corpo, status)).html();

describe('pagina del trasferimento', () => {
  it('con i dati dimostrativi', () => {
    const html = testo(renderToStaticMarkup(createElement(PaginaTrasferimento, { t: trasferimento(false), agente: false })));
    expect(html).toContain('Copia dal PC vecchio');
    expect(html).toContain(infoDemo.pc);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Riavvia come amministratore/);
    expect(html).toContain('dati dimostrativi');
  });

  it('due schede: si apre quella dell\'ultimo lavoro, poi quella scelta', async () => {
    const accesa = (html: string) => html.match(/role="tab" aria-selected="true"[^>]*>(?:<span[^>]*><\/span>)?([^<]*)</)?.[1];
    const { t, html } = await apri({});
    expect(html().match(/role="tab"/g)).toHaveLength(3);
    expect(accesa(html())).toBe('Copia dal PC vecchio');
    expect(html()).toContain('Il disco del PC viene solo letto');
    t.mostra('ritorno');
    expect(accesa(html())).toBe('Ritorno sul PC nuovo');
    expect(html()).toContain('Non sostituisce e non cancella mai un file che c\'è già.');
    expect(html()).toContain('Scegli la copia');

    const finito: InfoTrasferimento['lavoro'] = { tipo: 'ritorno', inCorso: false, stato: { fase: 'finita', errore: 'Ritorno annullato.' } };
    const dopo = await apri({ lavoro: finito });
    expect(accesa(dopo.html())).toBe('Ritorno sul PC nuovo');
    dopo.t.mostra('copia'); // il ritorno finito non è una copia finita
    expect(dopo.html()).toContain('Cosa copiare');
    expect(dopo.html()).not.toContain('Ritorno annullato.');
  });

  it('con un lavoro in corso l\'altra scheda dice quale, e non se ne avvia un altro', async () => {
    const copia = await apri({ lavoro: { tipo: 'copia', inCorso: true, stato: { fase: 'analisi', verifica: 'completa', cartella: '', trovati: 0 } } });
    expect(copia.html()).toContain('Analisi: conto i file da copiare…');
    copia.t.mostra('ritorno');
    expect(copia.html()).toContain('C\'è una copia in corso: un altro lavoro si può avviare quando finisce.');
    expect(copia.html()).not.toContain('Avanti');

    const ritorno = await apri({ lavoro: { tipo: 'ritorno', inCorso: true, stato: { fase: 'controllo' } } });
    expect(ritorno.html()).toContain('Controllo: rileggo la copia');
    ritorno.t.mostra('copia');
    expect(ritorno.html()).toContain('C\'è un ritorno in corso: un altro lavoro si può avviare quando finisce.');
    expect(ritorno.html()).not.toContain('Avvia la copia');
  });

  it('il pulsante per diventare amministratore', async () => {
    const html = await rendi({ amministratore: false, riavvio: true });
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>(?:(?!<\/button>).)*Riavvia come amministratore/);
    expect(html).not.toContain('dati dimostrativi');
    expect(html).not.toContain('Polaris è aperto come amministratore');
  });

  it('con nomi non salvati nell\'inventario Polaris non si chiude da qui, e c\'è scritto perché', async () => {
    const { t } = await apri({ amministratore: false, riavvio: true });
    const html = (nomi: boolean) => testo(renderToStaticMarkup(createElement(NomiNonSalvati.Provider, { value: nomi }, createElement(PaginaTrasferimento, { t, agente: true }))));
    expect(html(true)).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Riavvia come amministratore<\/button><span class="muted">Prima salva o annulla i nomi cambiati nell'Inventario\.<\/span>/);
    expect(html(false)).toMatch(/<button(?![^>]*disabled)[^>]*>(?:(?!<\/button>).)*Riavvia come amministratore/);
    expect(html(false)).not.toContain('Prima salva o annulla');
  });

  it('già amministratore', async () => {
    const html = await rendi({ amministratore: true });
    expect(html).toContain('Polaris è aperto come amministratore');
    expect(html).not.toContain('Riavvia come amministratore');
  });

  it('nel browser non c\'è una finestra da riaprire', async () => {
    const html = await rendi({ amministratore: false, riavvio: false });
    expect(html).not.toContain('Riavvia come amministratore');
    expect(html).not.toContain('Polaris è aperto come amministratore');
  });

  it('un errore del server, con icona e testo', async () => {
    const html = await rendi({ error: 'La pagina non ha la chiave di Polaris: chiudi Polaris e riaprilo.' }, 403);
    expect(html).toMatch(/class="notice alert[^"]*" role="alert"[^>]*>.*La pagina non ha la chiave di Polaris: chiudi Polaris e riaprilo\./);
    expect(html).not.toContain('Leggo le cartelle');
  });

  it('mentre legge', () => {
    const html = testo(renderToStaticMarkup(createElement(PaginaTrasferimento, { t: trasferimento(true), agente: true })));
    expect(html).toContain('Leggo le cartelle del PC…');
  });
});
