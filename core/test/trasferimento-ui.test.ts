import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { infoDemo } from '../src/demo/trasferimento';
import { PaginaTrasferimento, TrasferimentoView } from '../src/ui/trasferimento/pagina';
import { trasferimento } from '../src/ui/trasferimento/stato';
import type { InfoTrasferimento } from '../src/ui/trasferimento/tipi';

// Pagina «Trasferimento dati»: intestazione, amministratore, errori.

afterEach(() => vi.unstubAllGlobals());
const testo = (html: string) => html.replace(/&#x27;/g, "'");

/** La pagina collegata a un agente che risponde così. */
async function rendi(corpo: Partial<InfoTrasferimento> | { error: string }, status = 200) {
  const pieno = 'error' in corpo ? corpo : { ...infoDemo, ...corpo };
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(pieno), { status }));
  const t = trasferimento(true);
  await t.dopoAzione();
  return testo(renderToStaticMarkup(createElement(PaginaTrasferimento, { t, agente: true })));
}

describe('pagina del trasferimento', () => {
  it('con i dati dimostrativi', () => {
    const html = testo(renderToStaticMarkup(createElement(TrasferimentoView, { agente: false })));
    expect(html).toContain('Trasferimento dati');
    expect(html).toContain('Copia dal PC vecchio');
    expect(html).toContain(infoDemo.pc);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Riavvia come amministratore/);
    expect(html).not.toContain('role="tablist"'); // una scheda sola non è una scelta
    expect(html).toContain('dati dimostrativi');
  });

  it('il pulsante per diventare amministratore', async () => {
    const html = await rendi({ amministratore: false, riavvio: true });
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>(?:(?!<\/button>).)*Riavvia come amministratore/);
    expect(html).not.toContain('dati dimostrativi');
    expect(html).not.toContain('Polaris è aperto come amministratore');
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
    expect(html).toMatch(/role="alert"[^>]*>\s*<svg.*La pagina non ha la chiave di Polaris: chiudi Polaris e riaprilo\./);
    expect(html).not.toContain('Leggo le cartelle');
  });

  it('mentre legge', () => {
    const html = testo(renderToStaticMarkup(createElement(PaginaTrasferimento, { t: trasferimento(true), agente: true })));
    expect(html).toContain('Leggo le cartelle del PC…');
  });
});
