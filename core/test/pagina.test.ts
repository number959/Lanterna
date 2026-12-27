import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { analyze, type Scan } from '../src/engine';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { NOMI, type PaginaId } from '../src/ui/cielo/figure';
import { pagineDi } from '../src/ui/telefono';
import { via } from '../src/ui/cielo/fogli';
import { STELLE, type PaginaAnalisi } from '../src/ui/cielo/frasi';
import { Menu } from '../src/ui/cielo/menu';
import { Prima } from '../src/ui/cielo/pagina';
import { PAROLA } from '../src/ui/cielo/segno';
import { bello, quadro, quadroAttesa, quadroVuoto, type Quadro } from '../src/ui/cielo/stelle';

const errore = console.error;
beforeAll(() => void vi.spyOn(console, 'error').mockImplementation((...a) => void (/useLayoutEffect/.test(String(a[0])) || errore(...a))));
afterAll(() => void vi.restoreAllMocks());

const niente = () => {};
const PAGINE = ['overview', ...Object.keys(STELLE)] as (PaginaAnalisi | 'overview')[];
const quadri = (s: Scan) => {
  const a = analyze(s), vuoti = Object.keys(NOMI).map((p) => [p, quadroVuoto()]);
  return { ...Object.fromEntries(vuoti), ...Object.fromEntries(PAGINE.map((p) => [p, quadro(p, s, a)])) } as Record<PaginaId, Quadro>;
};
type P = Parameters<typeof Prima>[0];
const testo = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const vede = (s: Scan, o: Partial<P> = {}) =>
  testo(renderToStaticMarkup(createElement(Prima, {
    pagina: 'pc', quadri: quadri(s), aperta: -1, apri: niente, vai: niente, comandi: [{ id: 'analisi', nome: 'Rifai l’analisi', fai: niente }], dati: 'PC-PROVA, 22/12/26, 17:00', errore: null, tecnico: true, onTecnico: niente, giro: 'a', attesa: false, fermo: true, chiaro: false, spento: false,
    cielo: createRef(), apriGiudizio: niente, ...o,
  } as P)));
const CASI: [string, Scan][] = [['Casa', demoScan], ['Clinica', clinicScan]];

describe('la prima schermata', () => {
  it.each(CASI)('%s: quattro righe, ognuna con il segno, la parola del giudizio, il nome e la risposta', (_n, s) => {
    const q = quadri(s);
    for (const pagina of PAGINE) {
      const html = vede(s, { pagina }), righe = html.split('class="riga').slice(1);
      expect(righe.length, pagina).toBe(4);
      expect(html).not.toMatch(/undefined|NaN|\[object/);
      expect(html).toContain(`<h1>${NOMI[pagina]}</h1>`);
      expect(html).toContain(q[pagina].frase);
      q[pagina].stelle.forEach((x, i) => {
        expect(righe[i], `${pagina} ${x.nome}`).toContain(`data-tono="${x.tono}"`);
        expect(righe[i]).toContain(PAROLA[x.tono]);
        expect(righe[i]).toContain(x.nome);
        expect(righe[i]).toContain(x.titolo);
        expect(righe[i]).toContain(x.sotto);
      });
    }
  });

  it('la misura è per il tecnico, il perché per tutti', () => {
    const q = quadri(demoScan).pc, si = vede(demoScan), no = vede(demoScan, { tecnico: false });
    expect(q.misura).not.toBe('');
    expect(si).toContain(q.misura);
    expect(no).not.toContain(q.misura);
    expect(no).toContain(q.perche);
  });

  it('un comando che per ora non serve resta raggiungibile da tastiera: chi l’ha appena premuto non perde il posto', () => {
    const html = vede(demoScan, { comandi: [{ id: 'reti', nome: 'Cerco le reti…', spento: true, fai: niente }] }), b = html.match(/<button[^>]*>Cerco le reti…/)![0];
    expect(b).toContain('aria-disabled="true"');
    expect(b).not.toContain('disabled=""');
    expect(vede(demoScan).match(/<button[^>]*>Rifai l’analisi/)![0]).not.toContain('disabled');
  });

  it('dice di che PC sono i dati, che cosa è andato storto, i comandi, e dove sono le tabelle', () => {
    const html = vede(demoScan, { errore: 'Un’altra analisi è già in corso.' });
    expect(html).toContain('PC-PROVA, 22/12/26, 17:00');
    expect(html).toMatch(/role="alert"[^>]*>Un’altra analisi è già in corso\./);
    expect(html).toContain('Rifai l’analisi');
    expect(html).toContain('Tabelle');
  });

  it('aperta una stella: la scala, il perché, il passo del piano, che cosa si vede, gli altri giudizi', () => {
    for (const [nome, s] of CASI) {
      const q = quadri(s);
      for (const p of Object.keys(STELLE) as PaginaAnalisi[])
        q[p].stelle.forEach((x, i) => {
          const html = vede(s, { pagina: p, aperta: i }), dentro = html.slice(html.indexOf('class="dentro"'));
          const dove = `${nome}, ${p}, ${x.nome}`;
          expect(html.match(/aria-expanded="true"/g)?.length, dove).toBe(1);
          expect(html.split('class="riga')[i + 1].split(`>${x.perche}<`).length, `${dove}: una volta sola`).toBe(2);
          expect(dentro, dove).toContain(x.che);
          if (x.scala) expect(dentro, dove).toMatch(/role="img" aria-label="[^"]*(buono|fino a|da )/);
          else expect(dentro, dove).not.toContain('class="scala"');
          if (x.azione) expect(dentro, dove).toContain('Apri il passo del piano');
          for (const f of x.giudizi.slice(x.tono === 'niente' ? 0 : 1)) expect(dentro, `${dove}: ${f.title}`).toContain(bello(f.title));
        });
    }
  });

  it('le punte della Panoramica portano alla pagina, non si aprono', () => {
    const html = vede(demoScan, { pagina: 'overview' });
    expect(html).not.toContain('aria-expanded');
    expect(html).toContain('apri Computer');
  });
});

describe('durante l’analisi', () => {
  const passi = [{ id: 'pc', label: 'Computer: sistema, dischi ed eventi', state: 'done' }, { id: 'load', label: 'Computer: carico e processi', state: 'running' }, { id: 'wifi', label: 'Reti Wi-Fi e segnale', state: 'pending' }] as const;
  it('ogni stella aspetta le sue sonde, e quando hanno finito si accende senza dire ancora come sta', () => {
    const q = quadroAttesa('pc', [...passi]);
    expect(q.stelle.map((x) => [x.nome, x.tono, x.titolo, !!x.accesa])).toEqual([['Avvio', 'niente', 'Misurato', true], ['Memoria', 'attesa', 'Sto misurando', false], ['Disco', 'niente', 'Misurato', true], ['Stabilità', 'niente', 'Misurato', true]]);
    expect(q.frase).toBe('Sto analizzando PC e rete.');
    expect(q.perche).toBe('Computer: carico e processi. 1 misura su 3.');
    expect(quadroAttesa('wifi', [...passi]).stelle.every((x) => x.tono === 'attesa')).toBe(true);
    // Quello che si misura solo a richiesta non aspetta niente.
    expect(quadroAttesa('infra', [...passi]).stelle.map((x) => [x.tono, x.titolo])).toEqual(Array(4).fill(['niente', 'Solo su richiesta']));
    expect(quadroAttesa('overview', null).frase).toBe('Mi collego a Polaris.');
  });
});

describe('il menu', () => {
  const menu = (s: Scan, pagina: PaginaId = 'wifi', live = false) => testo(renderToStaticMarkup(createElement(Menu, { pagine: pagineDi(s), pagina, quadri: quadri(s), vai: niente, inCorso: live ? ['monitor', 'trasferimento'] : [], aperto: false, onAperto: niente, children: 'leve' })));
  it('dodici costellazioni con il loro tasto; quelle con un guasto si riconoscono dalla figura e dal nome letto', () => {
    const html = menu(demoScan), q = quadri(demoScan), voci = html.split('<button').slice(1).filter((x) => x.includes('data-pag='));
    expect(voci.length).toBe(12);
    expect(voci.filter((x) => x.includes('aria-current="page"')).length).toBe(1);
    voci.forEach((x, i) => {
      const id = pagineDi(demoScan)[i], toni = q[id].stelle.map((y) => y.tono), tasto = i < 9 ? i + 1 : i === 9 ? 0 : '';
      expect(x).toContain(NOMI[id]);
      if (tasto !== '') expect(x).toContain(`tasto ${tasto}`);
      // Panoramica e Piano ripetono i guasti delle altre pagine: le loro figure restano intere.
      const guasti = id === 'overview' || id === 'plan' ? [] : toni.filter((t) => t === 'problema' || t === 'attenzione');
      expect((x.match(/data-tono/g) ?? []).length, id).toBe(guasti.length);
      if (guasti.length) expect(x).toContain(guasti.includes('problema') ? ', problema' : ', attenzione');
    });
    expect(menu(demoScan, 'wifi', true)).toContain('Monitor, in corso');
  });
});

describe('i rimandi', () => {
  it('«pagina > stella > scheda» porta alla pagina, alla stella e alla scheda', () => {
    expect(via('Computer > Disco > Cosa occupa spazio: mappa delle cartelle')).toEqual(['pc', 's:disco/spazio']);
    expect(via('Router e sicurezza > Difese > Antivirus: stato')).toEqual(['router', 's:difese/antivirus']);
    expect(via('Computer > Scheda tecnica: processore')).toEqual(['pc', 's:/scheda']);
    expect(via('Polaris non lo fa')).toBeUndefined();
  });
});
