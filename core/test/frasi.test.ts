import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { analyze, certExpiryText } from '../src/engine';
import type { Finding } from '../src/engine';
import { CASI, FRASI, frase, fraseIntera, risposta, STELLE, valoreBreve } from '../src/ui/cielo/frasi';

const MOTORE = readdirSync('src/engine')
  .filter((f) => f.endsWith('.ts'))
  .map((f) => readFileSync(`src/engine/${f}`, 'utf8'))
  .join('\n');
/** Gli identificativi dei giudizi scritti nel motore; quelli con una parte variabile finiscono col punto. Due passano da una variabile. */
const DA_VARIABILE = ['wifi.room.', 'infra.cert.'];
const ids = [...new Set([...MOTORE.matchAll(/\bid: ['`]((?:pc|wifi|lan|net|dns|router|sec|infra|assess)\.[^'`$]*)/g)].map((m) => m[1]).concat(DA_VARIABILE))].sort();
const f = (id: string, severity: Finding['severity'], value = '1', numeric?: number): Finding => ({ id, metric: id, category: 'pc', title: 'Titolo del motore', value, severity, verdict: '', actions: [], numeric });

describe('frasi', () => {
  it('ogni giudizio del motore ha una stella', () => {
    expect(ids.length).toBeGreaterThan(100);
    for (const p of DA_VARIABILE) expect(MOTORE).toContain(`\`${p}\${`);
    expect(ids.filter((id) => !frase(id))).toEqual([]);
  });

  it('non ci sono frasi per giudizi che il motore non dà', () => {
    expect(Object.keys(FRASI).filter((k) => !ids.some((id) => id === k || (k.endsWith('*') && id.startsWith(k.slice(0, -1)))))).toEqual([]);
  });

  it('ogni pagina ha quattro stelle, ognuna con almeno un giudizio', () => {
    const tutte = Object.values(STELLE).flat();
    expect(Object.values(STELLE).map((q) => q.length)).toEqual([4, 4, 4, 4, 4, 4]);
    expect(new Set(tutte.map((s) => s.id)).size).toBe(24);
    const usate = new Set(Object.values(FRASI).map((x) => x[0]));
    expect(tutte.filter((s) => !usate.has(s.id))).toEqual([]);
    expect([...usate].filter((id) => !tutte.some((s) => s.id === id))).toEqual([]);
  });

  it('sono corte, con l’apostrofo giusto e senza punto finale', () => {
    const testi = [...Object.values(FRASI).flatMap((x) => x.slice(1)), ...CASI.map((x) => x[2])].filter(Boolean) as string[];
    expect(testi.length).toBeGreaterThan(120);
    expect(testi.filter((t) => t.length > 48 || /[.!']$/.test(t) || t.includes("'"))).toEqual([]);
    for (const [id, q] of Object.entries(FRASI))
      for (const severity of ['warn', 'crit'] as const) {
        const t = fraseIntera(f(id.replace('*', 'x'), severity));
        expect(t.length, t).toBeLessThanOrEqual(64);
        if (q[1] ?? q[2]) expect(t).toMatch(/^[A-ZÈ]/);
      }
  });

  it('dice meglio i casi particolari, con i valori che scrive il motore', () => {
    const caso = (id: string, valore: string, frase: string) => {
      expect(MOTORE).toContain(valore.replace('C: cifrato, ', ''));
      expect(fraseIntera(f(id, 'crit', valore))).toBe(frase);
    };
    caso('lan.gwloss', 'nessuna risposta', 'Il router non risponde');
    caso('lan.address', 'nessuna', 'Il PC non è collegato a nessuna rete');
    caso('net.latency', 'nessuna risposta', 'Internet non risponde');
    caso('dns.time', 'nessuna risposta', 'I nomi dei siti non arrivano');
    caso('wifi.security', 'Aperta (nessuna cifratura)', 'Il Wi-Fi non ha protezione');
    caso('pc.printers', 'servizio di stampa fermo', 'Il servizio di stampa è fermo');
    expect(fraseIntera(f('pc.encryption', 'warn', 'C: cifrato (XTS-AES 128), protezione attiva'))).toBe('Manca la chiave di ripristino');
    expect(fraseIntera(f('pc.encryption', 'warn', 'C: cifrato, protezione mai attivata'))).toBe('Il disco si può leggere');
    expect(fraseIntera(f('infra.cert.nas:5001', 'crit', `${certExpiryText(-3)} · TLS 1.2`))).toBe('Un certificato è scaduto');
    // I tre casi riconosciuti dal verdetto (disco caldo, disco consumato, SNMPv3 debole) li prova stelle.test.ts con il motore vero.
    expect(CASI.length).toBe(11);
  });

  it('ogni avviso e ogni problema delle due dimostrazioni ha la sua risposta', () => {
    for (const scan of [demoScan, clinicScan]) {
      const male = analyze(scan).findings.filter((x) => x.severity === 'warn' || x.severity === 'crit');
      expect(male.length).toBeGreaterThan(5);
      expect(male.filter((x) => !risposta(x) || risposta(x) === x.title).map((x) => `${x.id} ${x.severity}`)).toEqual([]);
    }
  });

  it('dice la gravità giusta, e se la frase manca usa il titolo del motore', () => {
    expect(risposta(f('pc.space.C', 'warn'))).toBe('Si sta riempiendo');
    expect(risposta(f('pc.space.C', 'crit'))).toBe('È quasi pieno');
    expect(risposta(f('lan.gwloss', 'crit', 'nessuna risposta'))).toBe('Non risponde');
    expect(fraseIntera(f('pc.space.C', 'crit'))).toBe('Il disco è quasi pieno');
    expect(fraseIntera(f('pc.crash.driver', 'warn'))).toBe('Un driver torna nelle schermate blu');
    expect(risposta(f('lan.gwloss', 'crit', '8 % (4/50)'))).toBe('Si perdono molte risposte');
    expect(risposta(f('nuovo.giudizio', 'warn'))).toBe('Titolo del motore');
    // Un consiglio non è un guasto: le risposte degli avvisi di lui direbbero il falso.
    for (const g of ['info', 'ok', 'unknown'] as const) for (const id of ['pc.backup', 'pc.gpu', 'infra.inventory', 'pc.battery', 'pc.win11', 'pc.space.C']) expect(fraseIntera(f(id, g))).toBe('Titolo del motore');
    expect(frase('nuovo.giudizio')).toBeUndefined();
  });

  it('il valore breve sta in poche lettere', () => {
    expect(valoreBreve(f('pc.space.C', 'crit', '9,8 GB su 237 GB (4 %)', 4.1))).toBe('4 %');
    expect(valoreBreve(f('pc.boot', 'warn', '1 min 42 s'))).toBe('1 min 42 s');
    expect(valoreBreve(f('wifi.cochannel', 'warn', '3 forti · 7 totali', 3))).toBe('3 reti');
    // Acceso sulla rete in uso e spento solo altrove: «spento» sarebbe falso.
    expect(['ok', 'warn', 'crit', 'unknown'].map((g) => valoreBreve(f('sec.firewall', g as Finding['severity'], 'Dominio: off · Privata: on · Pubblica: on')))).toEqual(['acceso', '', 'spento', '']);
    // Con uno solo il nome è al singolare.
    for (const [id, uno, tanti] of [['pc.apps', '1 volta', '2 volte'], ['pc.events.disk', '1 evento', '2 eventi'], ['pc.updates', '1 giorno fa', '2 giorni fa'], ['infra.cert.nas:5001', '1 giorno', '2 giorni']])
      for (const [n, atteso] of [[1, uno], [2, tanti]] as const) expect(valoreBreve(f(id, 'warn', 'valore del motore', n))).toBe(atteso);
    for (const scan of [demoScan, clinicScan])
      for (const x of analyze(scan).findings) {
        const v = valoreBreve(x);
        expect(v.length, `${x.id}: ${v}`).toBeLessThanOrEqual(16);
        expect(v).not.toMatch(/undefined|NaN|[(,·]$/);
      }
  });
});
