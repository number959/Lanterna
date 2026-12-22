import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACTIONS } from '../src/engine';
import { ACTION_APPS, ACTION_TOOLS, TOOLS, WINDOWS_TOOLS } from '../src/tools';
import { FOGLI, type PaginaFogli } from '../src/ui/cielo/fogli';
import { STELLE, type PaginaAnalisi } from '../src/ui/cielo/frasi';

describe('cassetta degli attrezzi', () => {
  it('identificativi unici, siti https e licenza dichiarata', () => {
    const ids = [...TOOLS.map((t) => t.id), ...WINDOWS_TOOLS.map((w) => w.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TOOLS) {
      expect(t.site, t.id).toMatch(/^https:\/\/[a-z0-9.-]+\//);
      expect(t.license.length, t.id).toBeGreaterThan(5);
      expect(t.what.length, t.id).toBeGreaterThan(20);
    }
  });

  it('inclusi nel pacchetto solo i programmi ridistribuibili, gli altri si scaricano', () => {
    const included = TOOLS.filter((t) => t.included);
    expect(included.map((t) => t.id).sort()).toEqual(['bluescreenview', 'crystaldiskinfo', 'crystaldiskmark', 'usbtreeview']);
    for (const t of included) {
      expect(t.included, t.id).toMatch(/^\d+\.\d+(\.\d+)?$/);
      expect(t.license, t.id).toMatch(/licenza MIT|ridistribuibile|includerlo in altri programmi/);
      expect(t.portable, t.id).toBeUndefined();
    }
    // CPU-Z resta fuori dal pacchetto: il produttore non ne concede la
    // ridistribuzione. Polaris lo scarica dal sito ufficiale, con la firma.
    const cpuz = TOOLS.find((t) => t.id === 'cpu-z');
    expect(cpuz?.included).toBeUndefined();
    expect(cpuz?.portable?.signer).toBe('CPUID');
    for (const t of TOOLS.filter((x) => x.portable)) {
      const p = t.portable!;
      expect(p.from, t.id).toMatch(/^[a-z0-9.-]+\.[a-z]+$/);
      // Senza firmatario solo un file da non avviare, verificato con l'impronta del produttore (l'immagine di Memtest86+).
      if (p.reveal) expect(p.signer, t.id).toBe('');
      else expect(p.signer.length, t.id).toBeGreaterThan(2);
      expect(p.mb, t.id).toBeGreaterThan(0);
      expect(p.terms.length, t.id).toBeGreaterThan(5);
    }
  });

  it('le scorciatoie del piano d\'azione puntano ad azioni e strumenti esistenti', () => {
    const actions = new Set(Object.keys(ACTIONS));
    const tools = new Set(WINDOWS_TOOLS.map((w) => w.id));
    for (const [action, list] of Object.entries(ACTION_TOOLS)) {
      expect(actions.has(action), action).toBe(true);
      for (const id of list) expect(tools.has(id), `${action}: ${id}`).toBe(true);
    }
  });

  it('ogni rimando «pagina > stella > scheda» porta a una scheda che c\'è', () => {
    const PAGINE: Record<string, PaginaFogli> = { Computer: 'pc', 'Wi-Fi': 'wifi', 'Rete locale': 'lan', Internet: 'internet', 'Router e sicurezza': 'router', Infrastruttura: 'infra' };
    const vie = Object.entries(PAGINE).flatMap(([nome, id]) => FOGLI[id].flatMap((f) => (f.stelle ?? [undefined]).map((s) => [nome, ...(s ? [STELLE[id as PaginaAnalisi].find((x) => x.id === s)!.nome] : []), typeof f.titolo === 'string' ? f.titolo : '\0'].join(' > '))));
    const cartella = (d: string): string[] => readdirSync(new URL(d, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? cartella(`${d}${e.name}/`) : /\.tsx?$/.test(e.name) ? [`${d}${e.name}`] : []));
    let visti = 0;
    for (const file of [...cartella('../src/engine/'), ...cartella('../src/guides/'), '../src/tools.ts']) {
      const testo = readFileSync(new URL(file, import.meta.url), 'utf-8').replace(/\\'/g, "'");
      for (const m of testo.matchAll(/(Computer|Wi-Fi|Rete locale|Internet|Router e sicurezza|Infrastruttura) > .{3,60}/g)) {
        if (/Impostazioni > [^.;]*$/.test(testo.slice(Math.max(0, m.index! - 80), m.index!))) continue;
        visti++;
        expect(vie.some((v) => m[0].startsWith(v)) || vie.some((v) => v.split(' > ').length === 3 && new RegExp(`^${v.split(' > ').slice(0, 2).join(' > ')}(?! >)`).test(m[0])), `${file}: ${m[0]}`).toBe(true);
      }
    }
    expect(visti).toBeGreaterThan(30);
    const ref = (id: string) => TOOLS.find((t) => t.id === id)!.polaris!;
    expect(ref('process-explorer')).toMatch(/^Computer > Memoria > Processi:/);
    expect(ref('tcpview')).toMatch(/^Computer > Memoria > Processi:/);
    expect(ref('autoruns')).toMatch(/^Computer > Avvio > Avvio automatico:/);
    expect(ref('process-monitor')).toContain('Computer > Memoria > Processi');
    expect(ref('pc-health-check')).toMatch(/^Router e sicurezza > Difese > Requisiti di Windows 11:/);
    // La scheda Processi ha l'albero: non si dice più che serve Process Explorer per vederlo.
    expect(ref('process-explorer')).not.toMatch(/per l'albero/);
  });

  it('TCPView e Process Monitor compaiono nelle azioni su connessioni, avvio e servizi', () => {
    expect(ACTION_APPS['review-listening-app']).toContain('tcpview');
    expect(ACTION_APPS['review-startup-entry']).toContain('process-monitor');
    expect(ACTION_APPS['fix-unquoted-service-path']).toContain('process-monitor');
  });
});
