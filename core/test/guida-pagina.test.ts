import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAPTERS, GUIDES, guidesOf, PERCORSI } from '../src/guides';
import { analyze } from '../src/engine';
import { demoScan } from '../src/demo/sample';
import { bello } from '../src/ui/cielo/stelle';
import { Domande, GuideView, parseFocus, Tappe } from '../src/ui/guides';
import type { ViewProps } from '../src/ui/views';

// La pagina della Guida: le strade, i capitoli, il lettore. Come si comporta col dito e con la tastiera lo guarda prove/cielo.cjs.

const [zero, casa] = PERCORSI, niente = () => {}, testo = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
/** Quello che il browser ha salvato. */
const salvato = (v: Record<string, unknown> = {}) => vi.stubGlobal('localStorage', { getItem: (k: string) => (k in v ? JSON.stringify(v[k]) : null), setItem: niente });
const pagina = (focus?: string) => renderToStaticMarkup(createElement(GuideView, { scan: demoScan, analysis: analyze(demoScan), go: niente, focus } as unknown as ViewProps));
beforeEach(() => salvato());

describe('dove porta un collegamento', () => {
  it('un articolo, un articolo dentro la sua strada, il resto', () => {
    expect(parseFocus('g:dns')).toMatchObject({ tab: 'guide', article: { id: 'dns' }, strada: undefined });
    expect(parseFocus(`g:${zero.guide[2]}@zero`)).toMatchObject({ article: { id: zero.guide[2] }, strada: zero });
    // Una strada che quell'articolo non ce l'ha non conta.
    expect(parseFocus(`g:${zero.guide[2]}@casa`).strada).toBeUndefined();
    expect(parseFocus('t:PACS')).toEqual({ tab: 'glossario', term: 'PACS' });
    expect(parseFocus('m:lan.gwloss')).toEqual({ tab: 'misure', metric: 'lan.gwloss' });
    expect(parseFocus('tab:glossario').tab).toBe('glossario');
    for (const f of [undefined, '', 'g:non-esiste', 'cerca']) expect([parseFocus(f).tab, parseFocus(f).article]).toEqual(['guide', undefined]);
  });
});

describe('le tappe di una strada', () => {
  const tappe = (letti: string[], strada = zero) => renderToStaticMarkup(createElement(Tappe, { strada, letti, apri: niente }));
  it('in ordine, con il prossimo segnato una volta sola', () => {
    const h = tappe([zero.guide[0], zero.guide[2]]);
    expect(h.match(/<li>/g)).toHaveLength(8);
    expect(h.match(/aria-current="step"/g)).toHaveLength(1);
    expect(testo(h)).toMatch(/^ Continua Che cos’è un computer letto, \d+ min Muoversi in Windows: desktop, finestre e scorciatoie il prossimo, \d+ min File, cartelle ed estensioni letto, \d+ min/);
  });
  it('si comincia, si continua, si rilegge', () => {
    expect(testo(tappe([]))).toMatch(/^ Comincia /);
    // Leggere un articolo di un'altra strada non comincia questa.
    expect(testo(tappe(casa.guide))).toMatch(/^ Comincia /);
    expect(testo(tappe(zero.guide))).toMatch(/^ Rileggi dall’inizio /);
    expect(tappe(zero.guide)).not.toContain('aria-current');
  });
});

describe('i capitoli', () => {
  it('ci sono tutti gli articoli, uno per puntino, e quelli letti si contano', () => {
    salvato({ 'polaris.guide.read': [guidesOf('basi')[0].id, guidesOf('basi')[1].id, 'un-articolo-tolto'] });
    const h = pagina();
    expect(h.match(/<details/g)).toHaveLength(CHAPTERS.length + 1); // le videoguide sono l'ultimo
    expect(h.match(/<i( class="letto")?><\/i>/g)).toHaveLength(GUIDES.length);
    expect(h.match(/class="letto"/g)).toHaveLength(2);
    expect(testo(h)).toContain('Le basi dell’informatica 11 articoli, 2 letti');
    for (const c of CHAPTERS) expect(testo(h)).toContain(`${bello(c.title)} ${guidesOf(c.id).length} articoli`);
  });
  it('per il cliente ci sono gli articoli semplici, e quelli che mancano si contano', () => {
    salvato({ 'polaris.tecnico': false });
    const h = testo(pagina());
    for (const c of CHAPTERS) {
      const tutte = guidesOf(c.id), base = tutte.filter((g) => g.level === 'base').length;
      expect(h).toContain(`${bello(c.title)} ${base === 1 ? '1 articolo' : base ? `${base} articoli` : 'solo articoli da tecnico'}`);
      if (tutte.length > base) expect(h).toMatch(new RegExp(`Passa a Tecnico: ${tutte.length - base} altr[io] articol[io]`));
    }
  });
});

describe('il lettore', () => {
  it('da solo segue il capitolo, su una strada segue la strada', () => {
    const [prima, qui, dopo] = zero.guide, solo = testo(pagina(`g:${qui}`)), strada = testo(pagina(`g:${qui}@zero`)), titolo = (id: string) => GUIDES.find((g) => g.id === id)!.title;
    expect(solo).not.toContain('Parto da zero, 2 di 8');
    expect(solo).toContain('Successiva');
    expect(strada).toContain('Parto da zero, 2 di 8');
    expect(strada).toContain(`Precedente ${titolo(prima)}`);
    expect(strada).toContain(`La prossima stella ${titolo(dopo)}`);
  });
  it('in fondo alla strada lo dice, e in cima non c’è una tappa prima', () => {
    // All'ultima tappa: se ne mancano altre si va alla prima che manca, e finita lo è solo quando sono lette tutte.
    expect(testo(pagina(`g:${zero.guide[7]}@zero`))).toContain("La prossima stella Che cos'è un computer");
    salvato({ 'polaris.guide.read': zero.guide.slice(0, 7) });
    expect(testo(pagina(`g:${zero.guide[7]}@zero`))).toContain('Strada finita Scegli un’altra strada');
    salvato({ 'polaris.guide.read': zero.guide });
    expect(testo(pagina(`g:${zero.guide[2]}@zero`))).toContain('La prossima stella Salvare, ritrovare');
    salvato();
    expect(testo(pagina(`g:${zero.guide[0]}@zero`))).not.toContain('Precedente');
  });
});

describe('quello che non deve rompersi', () => {
  it('un valore rovinato nel browser non lascia la pagina vuota', () => {
    for (const v of [null, {}, 5, 'dns']) {
      salvato({ 'polaris.guide.read': v, 'polaris.guide.last': v });
      expect(testo(pagina()), JSON.stringify(v)).toContain('Le basi dell’informatica');
    }
  });
  it('i comandi da copiare hanno il loro pulsante, con la parola scritta', () => {
    expect(testo(pagina('g:binario-esadecimale'))).toMatch(/ Copia /);
  });
});

describe('la ricerca in cima', () => {
  it('ha un nome per chi ascolta, le domande di esempio e nessun risultato finché non si scrive', () => {
    const h = renderToStaticMarkup(createElement(Domande, { go: niente }));
    expect(h).toContain('role="search"');
    expect(h).toContain('aria-label="Cerca nella Guida con parole tue"');
    expect(testo(h)).toContain('Perché cade il Wi-Fi? Il PC è lento Mi hanno truffato? Come salvo le foto?');
    expect(h).not.toContain('guide-results');
  });
});
