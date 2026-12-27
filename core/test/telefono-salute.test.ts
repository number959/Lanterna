import { describe, expect, it } from 'vitest';
import { analyze, METRICS, renderDocument, renderText } from '../src/engine';
import type { PhoneData } from '../src/engine';
import { cartaTelefono } from '../src/engine/telefono';
import { demoScan } from '../src/demo/sample';
import { cambia, SANO, senzaHtml, STA_BENE } from './telefonocasi';

// Che cosa dice il motore di spazio, batteria, prestazioni e sistema del telefono da cui parte l'analisi.

const con = (f: (p: PhoneData) => void = () => {}) => cambia(SANO, (s) => { s.phone = structuredClone(STA_BENE); f(s.phone); });
const di = (f?: (p: PhoneData) => void) => Object.fromEntries(analyze(con(f)).findings.filter((x) => x.category === 'phone').map((x) => [x.id.slice(6), x]));
const sev = (id: string, f: (p: PhoneData) => void) => di(f)[id]?.severity;

describe('la salute del telefono', () => {
  it('un telefono sano: un giudizio per cosa, tutti buoni e tutti spiegati', () => {
    const v = di();
    expect(Object.fromEntries(Object.entries(v).map(([k, f]) => [k, [f.severity, f.value]]))).toEqual({
      space: ['ok', '41 GB liberi su 128 GB (32 %)'], battery: ['ok', 'buona, carica 87 %'], batterytemp: ['ok', '31,4 °C'], memory: ['ok', '3,0 GB disponibili su 7,4 GB'], thermal: ['ok', 'nessuno'],
      patch: ['ok', '05/11/2026'], lock: ['ok', 'attivo'],
    });
    for (const f of Object.values(v)) expect(METRICS[f.metric]?.category, f.metric).toBe('phone');
    expect(Object.values(v).flatMap((f) => f.actions)).toEqual([]);
  });

  it('spazio: contano insieme la percentuale e i GB, se no un telefono grande sarebbe sempre in allarme', () => {
    const s = (totalGB: number, freeGB: number) => sev('space', (p) => { p.storage = { totalGB, freeGB }; });
    expect([s(128, 12), s(128, 9.9), s(128, 1.9)]).toEqual(['ok', 'warn', 'crit']);
    expect([s(1000, 40), s(1000, 9.9), s(32, 3.3), s(32, 3.1), s(32, 1.7), s(32, 1.5)]).toEqual(['ok', 'warn', 'ok', 'warn', 'warn', 'crit']);
  });

  it('batteria: la salute è quella che dice Android, e il calore si giudica a parte', () => {
    const b = (health?: NonNullable<PhoneData['battery']>['health']) => sev('battery', (p) => { p.battery!.health = health; }), t = (tempC?: number) => sev('batterytemp', (p) => { p.battery!.tempC = tempC; });
    expect([b('good'), b('cold'), b('overheat'), b('overvoltage'), b('failure'), b('dead'), b()]).toEqual(['ok', 'info', 'warn', 'warn', 'warn', 'crit', 'unknown']);
    expect([t(-3), t(20), t(45), t(45.1), t(59.9), t(60), t()]).toEqual(['info', 'ok', 'ok', 'warn', 'warn', 'crit', undefined]);
    // Quanto è consumata non lo dice nessuno: la frase lo scrive, invece di lasciar credere che sia nuova.
    expect(di().battery.verdict).toMatch(/Quanto è consumata.*non lo dice/);
  });

  it('prestazioni: memoria, calore e risparmio energetico', () => {
    expect(sev('memory', (p) => { p.memory!.low = true; })).toBe('warn');
    expect([0, 1, 2, 3, 4, 5, 6].map((n) => sev('thermal', (p) => { p.system!.thermal = n; }))).toEqual(['ok', 'info', 'info', 'warn', 'crit', 'crit', 'crit']);
    expect(sev('saver', (p) => { p.system!.powerSave = true; })).toBe('info');
    expect(di().saver).toBeUndefined();
  });

  it('sistema: correzioni di sicurezza, blocco dello schermo e riavvio', () => {
    const c = (patch?: string) => sev('patch', (p) => { p.system!.patch = patch; }); // l'analisi è del 25/12/2026
    expect([c('2027-01-05'), c('2026-12-05'), c('2026-10-01'), c('2026-09-05'), c('2026-07-01'), c('2026-06-05'), c('2021-08-01'), c()]).toEqual(['ok', 'ok', 'ok', 'info', 'info', 'warn', 'warn', undefined]);
    expect(sev('lock', (p) => { p.system!.screenLock = false; })).toBe('warn');
    expect([29, 31].map((g) => sev('uptime', (p) => { p.system!.uptimeSec = g * 86400; }))).toEqual([undefined, 'info']);
  });

  it('una parte che Android non ha dato non si giudica e non si inventa', () => {
    expect(Object.keys(di((p) => { delete p.storage; delete p.memory; delete p.system; }))).toEqual(['battery', 'batterytemp']);
    expect(cartaTelefono(cambia(SANO, (s) => { s.phone = {}; }))).toMatchObject({ spazio: [], batteria: [], prestazioni: [] });
  });

  it('entra nel voto e nel titolo come il computer su un PC, e il PC non la conosce', () => {
    const a = analyze(con((p) => { p.system!.screenLock = false; }));
    expect(a.headline).toMatch(/^Telefono e rete in buona salute, ma migliorabili: 1 avviso\. Il più urgente \(Telefono\): blocco dello schermo, assente\.$/);
    expect(a.categories.map((x) => x.category)).toContain('phone');
    expect(a.categories.map((x) => x.category)).not.toContain('pc');
    expect(analyze(cambia(SANO, (s) => { delete s.phone; })).categories.find((x) => x.category === 'phone')?.score).toBeNull();
    expect(analyze(demoScan).categories.map((x) => x.category)).not.toContain('phone');
    // Un telefono senza rete sta bene lo stesso: la rete resta senza voto, lui no.
    const solo = analyze(cambia(con(), (s) => { s.adapters = []; s.errors = [{ probe: 'Schede di rete e indirizzi', message: 'il telefono non è collegato a una rete locale: collega il telefono al Wi-Fi e ripeti l\'analisi' }]; delete s.gateway; delete s.internet; delete s.dns; }));
    expect(solo.senzaVoto).toBe(true);
    expect(solo.categories.find((x) => x.category === 'phone')?.score).toBe(100);
  });

  it('la carta del telefono: gli stessi dati nella pagina, nel rapporto e nel documento', () => {
    const s = con(), c = cartaTelefono(s);
    expect(c).toEqual({
      spazio: [['Memoria interna', '128 GB'], ['Libera', '41 GB'], ['Occupata', '87 GB']],
      batteria: [['Carica', '87 %'], ['Stato', 'in carica da una porta USB, piena tra 30 minuti'], ['Salute dichiarata', 'buona'], ['Temperatura', '31,4 °C'], ['Tensione', '4,12 V'], ['Cicli di carica', '212'], ['Carica piena stimata', 'circa 4.480 mAh']],
      prestazioni: [['Memoria', '7,4 GB'], ['Disponibile', '3,0 GB'], ['Freno per il calore', 'nessuno'], ['Risparmio energetico', 'spento'], ['Processore', 'Google Tensor G4, 8 core']],
      sistema: [['Modello', 'Pixel 9'], ['Sistema', 'Android 16 (API 36)'], ['Correzioni di sicurezza', '05/11/2026'], ['Blocco dello schermo', 'attivo'], ['Acceso da', '1 giorno e 2 ore']],
    });
    const testo = renderText(s, analyze(s), { verbose: true }).replace(/\s+/g, ' '), doc = senzaHtml(renderDocument(s, analyze(s))).join(' ');
    expect(testo).toContain('rapporto di diagnostica di telefono e rete');
    for (const t of ['4.480 mAh', 'Google Tensor G4', '05/11/2026', 'in carica da una porta USB']) { expect(testo).toContain(t); expect(doc).toContain(t); }
    // Con poca carica il conto sbaglierebbe troppo; un numero impossibile è un telefono che usa un'altra unità.
    for (const f of [(p: PhoneData) => { p.battery!.levelPct = 19; }, (p: PhoneData) => { p.battery!.chargeMAh = 4; }, (p: PhoneData) => { delete p.battery!.chargeMAh; }]) expect(cartaTelefono(con(f)).batteria.map(([k]) => k)).not.toContain('Carica piena stimata');
  });
});
