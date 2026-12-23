import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { analyze, type Scan } from '../src/engine';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import { STELLE, type PaginaAnalisi, type StellaId } from '../src/ui/cielo/frasi';
import { FOGLI, Fogli, fogliDi, titoloDi, type PaginaFogli } from '../src/ui/cielo/fogli';
import { bello } from '../src/ui/cielo/stelle';
import { NO_WIFI } from '../src/tools';
import type { ViewProps } from '../src/ui/views';
import { SERIE, summarize } from '../src/ui/monitor';

// Disegnate fuori dal browser, le schede con una misura avvisano che non possono prenderla: qui non serve.
const errore = console.error;
beforeAll(() => void vi.spyOn(console, 'error').mockImplementation((...a) => void (/useLayoutEffect/.test(String(a[0])) || errore(...a))));
afterAll(() => void vi.restoreAllMocks());

const niente = () => {};
const props = (scan: Scan, live = false): ViewProps => ({
  scan, analysis: analyze(scan), go: niente, live, source: live ? 'agent' : 'demo', setInfra: niente, mergeInfra: () => true, addBench: () => true, addSpace: () => true, addCerts: () => true, addCrashes: () => true, addProcs: () => true, addWin11List: () => true, addSurvey: () => true,
  setSurvey: niente, addSpeed: () => true, patchPc: niente, assessment: { answers: {}, readOnly: false, set: niente, reset: niente }, monitor: { live, running: false, samples: [], riepilogo: Object.fromEntries(SERIE.map((k) => [k, summarize([], k)])), tick: 0, start: niente, pause: niente, reset: niente } as unknown as ViewProps['monitor'],
});
const CASI: [string, ViewProps][] = [['Casa', props(demoScan)], ['Clinica', props(clinicScan)]];
const PAGINE = Object.keys(STELLE) as PaginaAnalisi[];
const vede = (p: ViewProps, pagina: PaginaFogli, stella?: StellaId | null) => renderToStaticMarkup(createElement(Fogli, { p, pagina, stella })).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&gt;/g, '>');

/** Che cosa mostrava Polaris prima del disegno nuovo: una scritta per ogni scheda e parte di scheda, e la stella in cui si trova adesso. */
const PRIMA: [scritta: string, pagina: PaginaAnalisi, stella: StellaId | null][] = [
  ['Solo letture, nessuna impostazione modificata', 'pc', null],
  ['Componenti segnalati come lenti', 'pc', 'avvio'],
  ["Programmi all'avvio", 'pc', 'avvio'],
  ['Avvio automatico', 'pc', 'avvio'],
  ['Processi più pesanti', 'pc', 'memoria'],
  ['Test della RAM', 'pc', 'memoria'],
  ['Diagnostica memoria Windows', 'pc', 'memoria'],
  ['Comprime dati in memoria con un thread', 'pc', 'memoria'],
  ['Dischi e spazio', 'pc', 'disco'],
  ['occupa spazio', 'pc', 'disco'],
  ['Scrive un file temporaneo fino a 1 GB', 'pc', 'disco'],
  ['Senza amministratore Windows può non rispondere', 'pc', 'disco'],
  ['Programmi che si chiudono da soli', 'pc', 'stabilita'],
  ['Indice di stabilità', 'pc', 'stabilita'],
  ['Eventi degli ultimi', 'pc', 'stabilita'],
  ['Schermate blu', 'pc', 'stabilita'],
  ['Stampanti', 'pc', 'stabilita'],
  ['Dispositivi e driver', 'pc', 'stabilita'],
  ['Dispositivi USB', 'pc', 'stabilita'],
  ['Azzera minimi e massimi', 'pc', 'stabilita'],
  // Anche accanto al test del processore: la guida li fa guardare insieme.
  ['Azzera minimi e massimi', 'pc', 'memoria'],
  ['Scheda tecnica', 'pc', null],
  ['Alimentazione e sicurezza', 'pc', null],
  ['Cassetta degli attrezzi', 'pc', null],
  ['Qualità (Windows)', 'wifi', 'velocita'],
  ['ogni curva è una rete', 'wifi', 'canale'],
  ['Reti visibili', 'wifi', 'canale'],
  ['Access point della rete', 'wifi', 'segnale'],
  ['stanza per stanza', 'wifi', 'segnale'],
  ['Mappa della rete', 'lan', null],
  ['Il traffico passo passo', 'lan', null],
  ['Scheda in uso', 'lan', 'cavi'],
  ['Tutte le schede di rete', 'lan', 'cavi'],
  ['Min / max', 'lan', 'risposta'],
  ['Dispositivi visti di recente', 'lan', 'apparecchi'],
  ['Inventario della sottorete', 'lan', 'apparecchi'],
  ['Reti e VLAN', 'lan', 'switch'],
  ['pacchetto perso', 'internet', 'sito'],
  ['ogni riga è un router attraversato', 'internet', 'percorso'],
  ['in evidenza il DNS in uso', 'internet', 'nomi'],
  ['M-Lab', 'internet', 'linea'],
  ['Il tuo router', 'router', 'porte'],
  ['Servizi del router', 'router', 'porte'],
  ['Dispositivi UPnP in rete', 'router', 'upnp'],
  ['Firewall di questo PC', 'router', 'difese'],
  ['Antivirus', 'router', 'difese'],
  ['Windows Update', 'router', 'difese'],
  ['Requisiti di Windows 11', 'router', 'difese'],
  ['Protezione dei dati e degli accessi', 'router', 'accessi'],
  ['Nessuna scansione di porte', 'infra', null],
  ['Reti e VLAN', 'infra', 'apparati'],
  ['Segmentazione e servizi critici', 'infra', 'separazione'],
  ['Segmentazione e servizi critici', 'infra', 'servizi'],
  ['Certificati dei servizi', 'infra', 'servizi'],
  ['Autovalutazione', 'infra', 'autovalutazione'],
];

describe('i fogli', () => {
  it('le schede di prima ci sono tutte, ognuna nella sua stella', () => {
    const fogli = CASI.map(([, p]) => Object.fromEntries(PAGINE.map((g) => [g, Object.fromEntries([null, ...STELLE[g].map((x) => x.id)].map((s) => [String(s), vede(p, g, s)]))])));
    for (const [scritta, pagina, stella] of PRIMA) expect(fogli.some((f) => f[pagina][String(stella)].includes(scritta)), `${scritta} in ${pagina}, ${stella}`).toBe(true);
    // Con l'agente ogni scheda porta al programma della cassetta che va più a fondo.
    expect(Object.values(FOGLI).flatMap((v) => v.flatMap((f) => (f.strumenti ?? []).map(([id]) => id))).sort()).toEqual(['autoruns', 'bluescreenview', 'crystaldiskinfo', 'crystaldiskmark', 'hwinfo', 'memtest86plus', 'pc-health-check', 'process-explorer', 'tcpview', 'usbtreeview', 'wiztree']);
    for (const f of fogli) expect(Object.values(f).flatMap((q) => Object.values(q)).join('')).not.toMatch(/undefined|NaN|\[object/);
  });

  it('ogni foglio ha un nome suo e sta in stelle della sua pagina', () => {
    for (const [pagina, v] of Object.entries(FOGLI)) {
      const sue = pagina in STELLE ? STELLE[pagina as PaginaAnalisi].map((x) => x.id as StellaId) : [];
      expect(new Set(v.map((f) => f.id)).size, pagina).toBe(v.length);
      v.forEach((f) => (f.stelle ?? []).forEach((s) => expect(sue, `${pagina}.${f.id}`).toContain(s)));
      for (const [nome, p] of CASI) {
        const t = v.filter((f) => !f.se || f.se(p)).map((f) => titoloDi(f, p));
        expect(new Set(t).size, `${nome}, ${pagina}: ${t.join(', ')}`).toBe(t.length);
      }
    }
  });

  it('una stella mostra i suoi, la pagina quelli di nessuno, e niente resta fuori', () => {
    for (const [, p] of CASI)
      for (const g of PAGINE) {
        const visti = new Set([null, ...STELLE[g].map((x) => x.id)].flatMap((s) => fogliDi(p, g, s).map((f) => f.id)));
        expect([...visti].sort()).toEqual(fogliDi(p, g).map((f) => f.id).sort());
        expect(fogliDi(p, g, null).every((f) => !f.stelle)).toBe(true);
      }
  });

  it('reggono un rapporto senza dati e dicono le misure non riuscite', () => {
    const vuoto = props({ schema: 1, agent: demoScan.agent, adapters: [], errors: [{ probe: 'Server DNS', message: 'nessuna risposta entro 3 secondi' }] } as Scan);
    for (const g of Object.keys(FOGLI) as PaginaFogli[]) expect(vede(vuoto, g), g).not.toMatch(/undefined|NaN|\[object/);
    expect(vede(vuoto, 'overview')).toContain('nessuna risposta entro 3 secondi');
    expect(vede(CASI[0][1], 'overview')).not.toContain('Misure non riuscite');
    // Con l'agente i processi si leggono anche se il rapporto non li ha.
    const { procs: _, ...pc } = demoScan.pc!;
    expect(fogliDi(props({ ...demoScan, pc }, true), 'pc', 'memoria').map((f) => f.id)).toContain('processi');
    expect(fogliDi(props({ ...demoScan, pc }), 'pc', 'memoria').map((f) => f.id)).not.toContain('processi');
  });

  it('senza scheda Wi-Fi non propone di misurare le stanze', () => {
    const wifi = (error?: string) => fogliDi(props({ ...demoScan, wifi: { source: 'wlanapi', networks: [], error } }, true), 'wifi').map((f) => f.id);
    expect(wifi(NO_WIFI)).toEqual(['fermo']);
    expect(wifi()).toEqual(['fermo', 'stanze']);
    // Un giro delle stanze già fatto si vede lo stesso.
    expect(fogliDi(props({ ...demoScan, wifi: { source: 'wlanapi', networks: [], error: NO_WIFI, survey: demoScan.wifi!.survey } }), 'wifi').map((f) => f.id)).toContain('stanze');
  });

  it('nella Panoramica ci sono tutti i giudizi, prima quelli da sistemare', () => {
    const [, p] = CASI[0], html = vede(p, 'overview'), dove = p.analysis.findings.map((f) => html.indexOf(bello(f.title)));
    expect(dove.every((i) => i >= 0)).toBe(true);
  });
});
