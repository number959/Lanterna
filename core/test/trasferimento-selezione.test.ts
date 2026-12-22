import { describe, expect, it } from 'vitest';
import { chiave, daContare, segna, segnaSciolti, somma, statoCasella, statoSciolti, vuota } from '../src/ui/trasferimento/selezione';
import type { Conteggio, Selezione } from '../src/ui/trasferimento/tipi';

// Che cosa copiare: gli stessi casi di TestSelezione dell'agente (windows/internal/trasferimento/copia/selezione_test.go),
// più le spunte della pagina e il totale sotto l'albero.

const mario = 'C:\\Users\\mario';
const appData = `${mario}\\AppData`;
const thunderbird = `${appData}\\Roaming\\Thunderbird`;
const vuoto: Selezione = { segni: {}, sciolti: {} };
const conta = (percorso: string, file: number, byte: number, p: Partial<Conteggio> = {}): Conteggio => ({ percorso, file, byte, soloOnline: 0, byteSoloOnline: 0, nonLette: 0, ...p });

describe('selezione', () => {
  it('chiave: minuscole e senza separatore in fondo, salvo la radice di un\'unità', () => {
    expect(chiave('C:\\Users\\Mario\\')).toBe('c:\\users\\mario');
    expect(chiave('C:/Users/Mario')).toBe('c:\\users\\mario');
    expect(chiave('C:\\')).toBe('c:\\');
    expect(chiave('\\\\Server\\Dati\\')).toBe('\\\\server\\dati');
  });

  const casi: Record<string, Selezione> = {
    normale: { segni: { [mario]: true, [appData]: false, [thunderbird]: true }, sciolti: { [appData]: true } },
    'altre maiuscole e separatore in fondo': {
      segni: { 'C:\\USERS\\MARIO\\': true, 'C:\\Users\\Mario\\APPDATA\\': false, 'c:\\users\\mario\\appdata\\roaming\\THUNDERBIRD': true },
      sciolti: { 'C:\\USERS\\MARIO\\appData\\': true },
    },
  };
  it.each(Object.entries(casi))('come l\'agente: %s', (_nome, s) => {
    const stati: [string, string][] = [
      [mario, 'mixed'],
      [`${mario}\\Documents`, 'true'],
      [`${appData}\\Local`, 'false'],
      [appData, 'mixed'],
      [`${thunderbird}\\Profiles`, 'true'],
      ['C:\\Users\\anna', 'false'],
      ['C:\\Users\\mar', 'false'], // non è «mario»
      ['C:\\Users', 'mixed'],
      ['C:\\', 'mixed'],
      ['D:\\', 'false'],
    ];
    expect(stati.map(([p]) => [p, statoCasella(s, p)])).toEqual(stati);
    expect(statoSciolti(s, appData)).toBe(true);
    expect(statoSciolti(s, `${mario}\\Documents`)).toBe(true);
    expect(statoSciolti(s, `${appData}\\Local`)).toBe(false);
    expect(vuota(s)).toBe(false);
  });

  it('vuota se non c\'è nessun segno vero', () => {
    expect(vuota(vuoto)).toBe(true);
    expect(vuota({ segni: { [mario]: false }, sciolti: {} })).toBe(true);
    expect(vuota({ segni: {}, sciolti: { 'D:\\Dati': true } })).toBe(false);
  });

  it('la radice di un\'unità vale per tutto quello che ha sotto', () => {
    const s = segna(vuoto, 'D:\\', true);
    expect(statoCasella(s, 'D:\\Dati\\Lavoro')).toBe('true');
    expect(statoCasella(s, 'C:\\')).toBe('false');
  });

  it('una spunta toglie i segni e i file sciolti che ha sotto, e lascia gli altri', () => {
    const prima: Selezione = { segni: { [mario]: true, [appData]: false, [thunderbird]: true, 'C:\\Users\\mario2': true }, sciolti: { [appData]: true, [mario]: false } };
    expect(segna(prima, 'c:\\users\\MARIO', false)).toEqual({ segni: { 'c:\\users\\MARIO': false, 'C:\\Users\\mario2': true }, sciolti: {} });
    expect(prima.segni[mario]).toBe(true); // la selezione di prima non cambia
    const dopo = segna(prima, appData, true);
    expect(dopo).toEqual({ segni: { [mario]: true, [appData]: true, 'C:\\Users\\mario2': true }, sciolti: { [mario]: false } });
    expect(statoCasella(dopo, appData)).toBe('true');
  });

  it('i file sciolti si scelgono a parte', () => {
    const s = segnaSciolti(segna(vuoto, mario, true), mario, false);
    expect(statoSciolti(s, mario)).toBe(false);
    expect(statoCasella(s, mario)).toBe('mixed');
    expect(statoCasella(s, `${mario}\\Desktop`)).toBe('true');
    const solo = segnaSciolti(vuoto, 'D:\\Dati', true);
    expect([statoCasella(solo, 'D:\\Dati'), statoCasella(solo, 'D:\\Dati\\Lavoro'), statoSciolti(solo, 'D:\\Dati')]).toEqual(['mixed', 'false', true]);
    // Il segno di prima, scritto con altre maiuscole, non resta.
    expect(Object.values(segnaSciolti(solo, 'd:\\DATI', false).sciolti)).toEqual([false]);
  });
});

describe('totale della selezione', () => {
  const misure = {
    [chiave(mario)]: conta(mario, 100, 1000, { soloOnline: 3, byteSoloOnline: 30 }),
    [chiave(appData)]: conta(appData, 60, 600, { soloOnline: 1, byteSoloOnline: 10 }),
    [chiave(thunderbird)]: conta(thunderbird, 5, 50),
    'd:\\': conta('D:\\', 7, 70, { nonLette: 2 }),
  };
  const sciolti = { [chiave(appData)]: conta(appData, 2, 20), [chiave(mario)]: conta(mario, 4, 40) };

  it('somma le cartelle scelte, toglie le escluse e rimette quelle riprese', () => {
    const s: Selezione = { segni: { [mario]: true, [appData]: false, [thunderbird]: true, 'D:\\': true }, sciolti: { [appData]: true, [mario]: false } };
    expect(somma(s, misure, sciolti)).toEqual({ file: 100 - 60 + 5 + 7 + 2 - 4, byte: 1000 - 600 + 50 + 70 + 20 - 40, soloOnline: 2, byteSoloOnline: 20, parziale: true });
  });

  it('i segni che non cambiano niente non si contano', () => {
    const s: Selezione = { segni: { [mario]: true, [`${mario}\\Desktop`]: true, 'C:\\Users\\anna': false }, sciolti: { [`${mario}\\Desktop`]: true } };
    expect(somma(s, misure, sciolti)).toEqual({ file: 100, byte: 1000, soloOnline: 3, byteSoloOnline: 30, parziale: false });
    expect(daContare(s)).toEqual([mario]);
  });

  it('finché manca un conto non c\'è il totale', () => {
    expect(somma(segna(vuoto, 'E:\\', true), misure, sciolti)).toBeNull();
    expect(somma(segnaSciolti(vuoto, 'E:\\', true), misure, sciolti)).toBeNull();
    expect(somma(vuoto, {}, {})).toEqual({ file: 0, byte: 0, soloOnline: 0, byteSoloOnline: 0, parziale: false });
  });

  it('una cartella che non si legge rende il totale parziale', () => {
    const anna = 'C:\\Users\\anna';
    expect(somma(segna(vuoto, anna, true), { [chiave(anna)]: conta(anna, 0, 0, { errore: 'Accesso negato.' }) }, {})).toMatchObject({ file: 0, parziale: true });
  });

  it('dice quali cartelle contare, anche quelle da togliere', () => {
    expect(daContare({ segni: { [mario]: true, [appData]: false }, sciolti: { [mario]: false } })).toEqual([mario, appData]);
  });
});
