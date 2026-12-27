import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { analyze, failedUpdates, lastQualityUpdate, routerUpnp, type Scan, type UpdateEntry } from '../src/engine';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import type { DefenderResult, Preparazione } from '../src/ui/api';
import { FOGLI, fogliDi } from '../src/ui/cielo/fogli';
import type { Quadro } from '../src/ui/disegni/disegno';
import * as D from '../src/ui/disegni/router';
import { LARGA, Tela, type Colori } from '../src/ui/disegni/tela';
import type { ViewProps } from '../src/ui/views';
import { scanTelefono } from './telefonofinto';

const errore = console.error;
beforeAll(() => {
  vi.spyOn(console, 'error').mockImplementation((...a) => void (/useLayoutEffect/.test(String(a[0])) || errore(...a)));
  vi.stubGlobal('Path2D', class {});
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => finta() }) });
});
afterAll(() => void (vi.restoreAllMocks(), vi.unstubAllGlobals()));

const con = (da: Scan, f: (s: Scan) => void): Scan => {
  const s = structuredClone(da);
  f(s);
  return s;
};
const voce = (kb: string, result: UpdateEntry['result'], date: string, title = `Aggiornamento cumulativo (${kb})`, kind: UpdateEntry['kind'] = 'quality'): UpdateEntry => ({ title, kb, kind, operation: 'install', result, date });
const disp = (friendlyName: string, host: string, deviceType: string) => ({ friendlyName, manufacturer: 'EPSON', location: `http://${host}/desc.xml`, deviceType });

/** Come il PC di un tecnico: il router non annuncia niente, una stampante si annuncia due volte, Windows è nuovo, Polaris non è amministratore. */
const TECNICO = con(demoScan, (s) => {
  s.agent.startedAt = '2026-12-27T14:44:00Z';
  s.gateway!.web = { server: 'nginx', title: 'UniFi OS', https: true };
  s.gateway!.upnp = { found: true, igd: false, devices: [disp('Chromecast', '192.168.1.129:8008', 'urn:dial-multiscreen-org:device:dial:1'), disp('ET-8550', '192.168.1.207', 'urn:schemas-cipa-jp:device:DPSPrinter:1'), disp('ET-8550', '192.168.1.207', 'urn:schemas-upnp-org:device:Printer:1')] };
  s.firewall!.profiles.forEach((p) => (p.enabled = true));
  s.pc!.os!.installDate = '2026-12-04';
  s.pc!.updates = { lastInstalled: '2026-12-15', lastKB: 'KB5143899', pendingReboot: true, history: [voce('KB5143899', 'failed', '2026-12-15T00:31:51Z'), voce('KB5143579', 'succeeded', '2026-12-10T19:53:59Z')] };
  s.pc!.encryption = { read: 'denied' };
  s.pc!.backup = { restorePoints: { read: 'denied', count: 0 } };
});
/** Quello che può andare storto tutto insieme. */
const STRANO = con(clinicScan, (s) => {
  s.gateway!.web = { title: 'Pannello di amministrazione del router della sede, piano terra', https: false };
  s.gateway!.upnp = { found: true, igd: true, externalIp: '203.0.113.200', devices: [{ friendlyName: 'Router della sede con un nome molto lungo', deviceType: 'urn:schemas-upnp-org:device:InternetGatewayDevice:1' }, ...['Televisore della sala d’attesa', 'NAS', 'Diffusore', 'Stampante a colori del corridoio', 'Telecamera', 'Proiettore'].map((n, i) => disp(n, `10.20.30.${50 + i}`, 'x'))] };
  s.firewall!.profiles = [{ name: 'domain', enabled: true, active: true }, { name: 'private', enabled: null }, { name: 'public', enabled: false, active: true }];
  s.pc!.updates = { pendingReboot: false, history: Array.from({ length: 9 }, (_, i) => voce(`KB50${70 - i}000`, 'failed', new Date(Date.UTC(2026, 9, 12 - 25 * i)).toISOString(), `Cosa ${'abcdefghi'[i]}`)) };
});
/** Quasi niente si è lasciato leggere. */
const MUTO = con(demoScan, (s) => {
  s.gateway = { ip: '192.168.1.1' };
  s.firewall!.profiles.forEach((p) => ((p.enabled = null), delete p.active));
  s.pc!.defender = { enabled: true, realTime: false };
  s.pc!.updates = { pendingReboot: false, history: null };
});
const CASI: Record<string, Scan> = { casa: demoScan, clinica: clinicScan, tecnico: TECNICO, strano: STRANO, muto: MUTO, telefono: scanTelefono(demoScan) };
const QUADRI = { router: D.quadroRouter, servizi: D.quadroServizi, upnp: D.quadroUpnp, firewall: D.quadroFirewall, antivirus: D.quadroAntivirus, aggiornamenti: D.quadroAggiornamenti, windows11: D.quadroWindows11, protezione: D.quadroProtezione };
const quadro = (q: keyof typeof QUADRI, scan: Scan) => QUADRI[q]({ scan, analysis: analyze(scan) });

/** Una tela che ricorda le parole scritte, con la loro larghezza a occhio (Inter è un po' più stretto). */
interface Parola { s: string; x: number; x1: number; y: number; d: number; col: string }
const TINTE = ['ok', 'info', 'warn', 'crit', 'no', 't1', 't2', 't3', 'acc', 'fondo'];
function finta(parole: Parola[] = []) {
  const v: Record<string, unknown> = {}, corpo = () => Number(/([\d.]+)px/.exec(String(v.font))?.[1] ?? 0), larga = (s: string) => s.length * corpo() * 0.55;
  return new Proxy(v, {
    get: (_, k: string) => k === 'measureText' ? (s: string) => ({ width: larga(s) }) : k === 'createRadialGradient' ? () => ({ addColorStop() {} })
      : k === 'fillText' ? (s: string, x: number, y: number) => { const w = larga(s), da = v.textAlign === 'left' ? x : v.textAlign === 'right' ? x - w : x - w / 2; parole.push({ s, x: da, x1: da + w, y, d: corpo(), col: TINTE[+String(v.fillStyle).slice(1)] }); } : v[k] ?? (() => undefined),
    set: (_, k: string, x) => ((v[k] = x), true),
  }) as unknown as CanvasRenderingContext2D;
}
function scritte(q: Quadro, t = 5.6) {
  const parole: Parola[] = [], g = new Tela(finta(parole));
  g.K = Object.fromEntries(TINTE.map((k, i) => [k, `#${String(i).padStart(6, '0')}`])) as unknown as Colori;
  g.t = t;
  q.dipingi(g);
  return parole;
}

describe('che cosa dicono i disegni di «Router e sicurezza»', () => {
  it('il router: il pannello cifrato o no, e il nome non è quello di un altro apparecchio', () => {
    expect(quadro('router', demoScan)!.detto).toBe('DN-2400 v2, fra Internet e la tua rete. Pannello di gestione non cifrato: la password viaggia in chiaro.');
    expect(quadro('router', TECNICO)!.detto).toBe('UniFi OS, fra Internet e la tua rete. Pannello di gestione cifrato (HTTPS).');
    expect(quadro('router', MUTO)!.detto).toContain('Pannello di gestione non misurato.');
    expect(quadro('router', con(demoScan, (s) => ((s.gateway!.web = undefined), s.gateway!.ports!.forEach((p) => (p.open = false)))))!.detto).toContain('Pannello di gestione da qui non risponde.');
    expect(quadro('router', con(demoScan, (s) => (s.gateway = undefined)))).toBeUndefined();
    expect(routerUpnp(TECNICO.gateway!)).toBeUndefined();
    expect(routerUpnp({ ip: '192.168.1.1', upnp: { found: true, igd: false, devices: [disp('TV', '192.168.1.9', 'x'), disp('Ripetitore', '192.168.1.1:80', 'WFADevice')] } })!.friendlyName).toBe('Ripetitore');
  });
  it('i servizi: quanti rispondono e quali vanno chiusi', () => {
    expect(quadro('servizi', demoScan)!.detto).toBe('3 aperte su 9, Telnet da chiudere. Rispondono: Telnet (23), DNS (53) e HTTP (80).');
    expect(quadro('servizi', clinicScan)!.detto).toBe('1 aperta su 7, nessuna da chiudere. Risponde: HTTPS (443).');
    expect(quadro('servizi', con(demoScan, (s) => s.gateway!.ports!.forEach((p) => (p.open = false))))!.detto).toBe('nessuna aperta su 9, il router non risponde a nessuna.');
    expect(quadro('servizi', MUTO)).toBeUndefined();
  });
  it('gli apparecchi UPnP: chi si annuncia due volte conta una, e il router dice se apre le porte', () => {
    expect(quadro('upnp', demoScan)!.detto).toBe('Si annunciano: TV Soggiorno (riceve video e audio). Router Casa: apre porte a chi le chiede.');
    expect(quadro('upnp', TECNICO)!.detto).toBe('Si annunciano: Chromecast (riceve video e audio) e ET-8550 (stampante). Router: non apre porte da solo.');
    // Chi non dice il nome: se lo dice un altro suo annuncio vale quello, se no resta l'indirizzo.
    const muti = con(TECNICO, (s) => s.gateway!.upnp!.devices.push({ location: 'http://192.168.1.129:9080' }, { location: 'http://192.168.5.61:9080' }));
    expect(quadro('upnp', muti)!.detto).toBe('Si annunciano: Chromecast (riceve video e audio), ET-8550 (stampante) e Senza nome (192.168.5.61). Router: non apre porte da solo.');
    expect(scritte(quadro('upnp', STRANO)!).map((x) => x.s)).toContain('e altri 2');
  });
  it('il firewall: in grande la rete in uso, e tra due quella spenta', () => {
    expect(quadro('firewall', demoScan)!.detto).toBe('Rete privata, in uso: spento, si passa. Rete di dominio: acceso. Rete pubblica: acceso.');
    expect(quadro('firewall', STRANO)!.detto).toMatch(/^Rete pubblica, in uso: spento, si passa\./);
    expect(quadro('firewall', con(MUTO, (s) => (s.firewall!.source = 'powershell')))!).toMatchObject({ detto: expect.stringMatching(/^Rete pubblica: non letto\./), frase: expect.stringContaining('nessuna rete è in uso') });
  });
  it('l’antivirus: chi fa la guardia e da quanto aspettano i controlli', () => {
    expect(quadro('antivirus', demoScan)!.detto).toBe('Tempo reale: attiva. Manomissioni: bloccate. Firme: di oggi. Scansione rapida: 9 giorni fa. Scansione completa: mai fatta.');
    expect(quadro('antivirus', clinicScan)!.detto).toMatch(/^Endpoint Security \(aziendale\): attivo\./);
    expect(quadro('antivirus', MUTO)!.detto).toMatch(/^Tempo reale: spenta\. Manomissioni: non misurato\. Firme: non misurato\./);
    const solo = con(clinicScan, (s) => (s.pc!.defender = undefined));
    expect(quadro('antivirus', solo)!).toMatchObject({ alto: 84, detto: 'Endpoint Security (aziendale): attivo.' });
    expect(quadro('antivirus', con(solo, (s) => (s.pc!.antivirus = undefined)))).toBeUndefined();
  });
  it('il controllo virus: fermo, che si prepara, che guarda, finito e interrotto', () => {
    const bene: Preparazione = { updated: true, signatureAgeDays: 0, cloud: true, network: 'ok', passive: false }, v = (run: Parameters<typeof D.quadroVirus>[1], c: Parameters<typeof D.quadroVirus>[2]) => D.quadroVirus({ scan: demoScan }, run, c), corre = { action: 'custom' as const, startedAt: 0, path: 'E:\\segreto' };
    const fine = (found: string[], prep = bene) => v(null, { path: 'E:\\segreto', result: { action: 'custom', startedAt: '', durationMs: 1, newThreats: 0, message: '', prep, found: found.map((name) => ({ name, files: ['E:\\segreto\\fattura.exe'] })) } as unknown as DefenderResult });
    expect(v(null, null).detto).toBe('Nessun controllo, per ora. Firme: di oggi. Protezione cloud: si prova al controllo.');
    expect(v(corre, null).detto).toBe('Defender si aggiorna. Firme: si aggiornano. Protezione cloud: si prova adesso.');
    expect(v({ ...corre, prep: bene }, null).detto).toBe('Controllo in corso. Firme: di oggi. Protezione cloud: accesa.');
    expect(fine([]).detto).toMatch(/^Nessuna minaccia trovata\./);
    expect(fine([], { ...bene, cloud: false }).detto).toBe('Nessuna minaccia, ma ne riconosceva meno. Firme: di oggi. Protezione cloud: spenta.');
    expect(fine(['Trojan:Win32/A']).detto).toMatch(/^Trovata 1 minaccia: non è stata toccata\./);
    expect(v(null, { path: 'E:', errore: 'operazione interrotta' }).detto).toMatch(/^Controllo interrotto\./);
    expect(v({ ...corre, action: 'quick' }, null).detto).toMatch(/^Nessun controllo, per ora\./);
    // I nomi e i percorsi dei file stanno solo nella scheda.
    const molte = fine(Array.from({ length: 30 }, () => 'Virus:X'));
    expect(JSON.stringify([molte.detto, molte.frase, scritte(molte)])).not.toMatch(/segreto|fattura|Virus:X/);
  });
  it('gli aggiornamenti: quanti mesi fermo, e i mesi di cui Windows non tiene memoria', () => {
    expect(quadro('aggiornamenti', demoScan)!.detto).toBe('10 mesi fermo. Ultimo riuscito: 11/11/2025, poi 2 falliti. Riavvio in attesa.');
    expect(quadro('aggiornamenti', TECNICO)!).toMatchObject({ detto: 'Aggiornato. Ultimo riuscito: 15/12/2026. Riavvio in attesa.', frase: expect.stringMatching(/non tiene memoria: questo Windows c’è dal 04\/12\/2026\.$/) });
    expect(quadro('aggiornamenti', MUTO)).toBeUndefined();
    const ora = Date.parse('2026-10-20T10:00:00Z'), mesi = (history: UpdateEntry[], lastInstalled?: string) => D.mesiAggiornati({ pendingReboot: false, history, lastInstalled }, ora).mesi.join(' ');
    expect(mesi([voce('KB3', 'succeeded', '2026-09-09T10:00:00Z'), voce('KB2', 'failed', '2026-07-09T10:00:00Z'), voce('KB1', 'succeeded', '2026-05-09T10:00:00Z')])).toBe('ignoto ignoto ignoto ignoto ignoto ignoto si no no no si corso');
    expect(mesi([], '2025-06-11')).toBe('no no no no no no no no no no no corso');
    expect(mesi([])).toBe(Array(12).fill('ignoto').join(' '));
  });
  it('un tentativo fallito che Windows dà per installato non è un guaio, e l’app Sicurezza di Windows non è un aggiornamento di Windows', () => {
    const { history, lastKB } = TECNICO.pc!.updates!, ora = Date.parse(TECNICO.agent.startedAt);
    expect(failedUpdates(history, ora).map((f) => f.resolved)).toEqual([false]);
    expect(failedUpdates(history, ora, 30, lastKB).map((f) => f.resolved)).toEqual([true]);
    expect(analyze(TECNICO).findings.find((f) => f.id === 'pc.updates.failed')).toMatchObject({ severity: 'info', value: '1 risolto in seguito' });
    expect(lastQualityUpdate({ pendingReboot: false, history: [voce('KB5007651', 'succeeded', '2026-12-10T10:00:00Z', 'Aggiornamento per Windows Security platform - KB5007651'), voce('KB1', 'succeeded', '2026-03-10T10:00:00Z')] }, ora)?.kb).toBe('KB1');
  });
  it('Windows 11 e protezione: quello che manca e quello che non si sa', () => {
    expect(quadro('windows11', clinicScan)!.detto).toContain('Sicurezza: da verificare: Secure Boot.');
    expect(quadro('windows11', con(demoScan, (s) => ((s.pc!.win11 = { tpmVersion: '1.2' }), (s.pc!.hardware!.secureBoot = undefined), (s.pc!.hardware!.firmware = 'bios'))))!.detto).toContain('Sicurezza: non passano: UEFI, Secure Boot e TPM 2.0.');
    expect(quadro('protezione', TECNICO)!).toMatchObject({ detto: expect.stringMatching(/^Cifratura del disco: non letta senza amministratore\. Punti di ripristino: si leggono da amministratore\./), frase: expect.stringContaining('i punteggiati quelli senza giudizio') });
    expect(quadro('protezione', clinicScan)!).toMatchObject({ detto: expect.stringMatching(/^Cifratura del disco: C: cifrato, protezione attiva\. Punti di ripristino: 4, l’ultimo il /), frase: expect.not.stringContaining('punteggiati') });
  });
});

/** Il colore di una parola scritta nel disegno. */
const colore = (q: Quadro | undefined, parola: RegExp) => scritte(q!).find((x) => parola.test(x.s))?.col;

describe('i disegni non dicono mai più del motore', () => {
  const agg = (f: (u: NonNullable<NonNullable<Scan['pc']>['updates']>) => void) => con(demoScan, (s) => ((s.agent.startedAt = '2026-12-27T14:00:00Z'), (s.pc!.updates = { pendingReboot: false, history: [] }), f(s.pc!.updates!)));
  it('Windows Update: senza un aggiornamento riuscito, spento, letto a metà, vecchio di poco', () => {
    const falliti = quadro('aggiornamenti', agg((u) => (u.history = Array.from({ length: 12 }, (_, i) => voce(`KB50${10 + i}`, 'failed', `2026-12-${26 - i}T10:00:00Z`, `Cosa ${'abcdefghilmn'[i]}`)))));
    expect(falliti!.detto).toBe('Ultimo non trovato. 12 falliti. Nessun riavvio in attesa.');
    expect(colore(falliti, /Ultimo/)).toBe('warn');
    const driver = quadro('aggiornamenti', agg((u) => (u.history = [voce('', 'succeeded', '2026-12-20T10:00:00Z', 'Intel - net - 1.2', 'driver')])));
    expect(driver!.detto).toMatch(/^Ultimo non trovato\./);
    expect(colore(driver, /Ultimo/)).toBe('t2');
    const spento = quadro('aggiornamenti', agg((u) => Object.assign(u, { lastInstalled: '2026-12-15', lastKB: 'KB1', history: null, service: { wu: { start: 'disabled', running: false } } })));
    expect(spento).toMatchObject({ detto: 'Windows Update è spento. Ultimo riuscito: 15/12/2026. Nessun riavvio in attesa.', frase: expect.stringMatching(/La cronologia non è stata letta: si sa solo dell’ultimo\.$/) });
    expect(colore(spento, /spento/)).toBe('crit');
    const vecchio = (d: string) => quadro('aggiornamenti', agg((u) => (u.history = [voce('KB2', 'succeeded', d), voce('KB1', 'succeeded', '2026-07-10T10:00:00Z')])));
    expect([colore(vecchio('2026-11-25T10:00:00Z'), /Aggiornato|su/), vecchio('2026-11-20T10:00:00Z')!.detto]).toEqual(['ok', expect.stringMatching(/^Fermo da 37 giorni\./)]);
    expect([vecchio('2026-10-30T10:00:00Z')!.detto, colore(vecchio('2026-10-30T10:00:00Z'), /fermo/)]).toEqual([expect.stringMatching(/^1 mese fermo\./), 'info']);
    const prima = quadro('aggiornamenti', agg((u) => (u.history = [voce('KB9', 'succeeded', '2026-12-09T10:00:00Z'), voce('KB7', 'failed', '2026-03-09T10:00:00Z', 'Intel - Display - 31.0', 'driver')])));
    expect(prima!.detto).toContain('Ultimo riuscito: 09/12/2026, 1 fallito prima.');
    expect(D.mesiAggiornati({ pendingReboot: false, history: [voce('KB1', 'succeeded', '2026-11-30T23:30:00Z')] }, Date.parse('2026-12-27T14:00:00Z')).mesi.slice(10)).toEqual(['si', 'corso']);
    const auto = quadro('aggiornamenti', con(TECNICO, (s) => ((s.pc!.updates!.policy = { noAutoUpdate: true }), (s.pc!.updates!.rebootReasons = ['Windows Update']))));
    expect([auto!.detto, colore(auto, /riavvio/)]).toEqual([expect.stringMatching(/Riavvio in attesa, aggiornamenti automatici spenti\.$/), 'warn']);
  });
  it('l’antivirus spento è grave quanto dice il motore, e una minaccia aperta si vede', () => {
    const av = (f: (p: NonNullable<Scan['pc']>) => void) => quadro('antivirus', con(demoScan, (s) => ((s.pc!.threats = undefined), f(s.pc!))));
    const spento = av((p) => ((p.defender = { ...p.defender!, realTime: false, mode: 'normal' }), (p.antivirus = [{ name: 'Windows Defender', enabled: false, upToDate: true }])));
    expect([spento!.detto, colore(spento, /spenta/)]).toEqual([expect.stringMatching(/^Tempo reale: spenta\./), 'crit']);
    const avast = av((p) => ((p.defender = undefined), (p.antivirus = [{ name: 'Avast', enabled: false, upToDate: true }])));
    expect([avast!.detto, colore(avast, /spento/)]).toEqual(['Avast: spento.', 'crit']);
    const passivo = av((p) => ((p.defender = { ...p.defender!, realTime: false, mode: 'passive' }), (p.antivirus = undefined)));
    expect([passivo!.detto, colore(passivo, /c’è un altro/)]).toEqual([expect.stringMatching(/^Modalità passiva: c’è un altro antivirus\./), 'info']);
    const scansioni = av((p) => (p.defender = { ...p.defender!, quickScanAgeDays: 2, fullScanAgeDays: 40 }));
    expect([colore(scansioni, /^2 giorni/), colore(scansioni, /^40 giorni/)]).toEqual(['ok', 'ok']);
    const minaccia = av((p) => (p.threats = [{ name: 'Trojan:Win32/Segreto', severity: 'severe', status: 'active', active: true, detected: '2026-10-10T10:00:00Z' }] as unknown as typeof p.threats));
    expect([minaccia!.detto, colore(minaccia, /^Minacce/)]).toEqual([expect.stringMatching(/Minacce: 1 da risolvere\.$/), 'crit']);
    expect(JSON.stringify([minaccia!.detto, scritte(minaccia!)])).not.toContain('Segreto');
  });
  it('Windows 11: che cosa non passa, con le parole della scheda', () => {
    const w = (f: (p: NonNullable<Scan['pc']>) => void) => quadro('windows11', con(demoScan, (s) => f(s.pc!)))!;
    const bios = w((p) => ((p.win11 = { tpmVersion: '1.2' }), (p.hardware!.secureBoot = undefined), (p.hardware!.firmware = 'bios')));
    expect(scritte(bios).map((x) => x.s)).toEqual(expect.arrayContaining(['non passano: UEFI,', 'Secure\u00a0Boot e TPM\u00a02.0']));
    expect(w((p) => (p.win11 = { ...p.win11, appraiser: { verdict: 'red', target: '24H2', reasons: ['driver'] } as never })).detto).toContain('Windows: bloccato alla 24H2.');
  });
  it('quello che non è stato letto non diventa un’altra cosa', () => {
    expect(quadro('firewall', con(MUTO, (s) => (s.firewall!.source = 'registry')))!.frase).toMatch(/^Quale rete è in uso non è stato letto:/);
    expect(quadro('protezione', con(TECNICO, (s) => (s.pc!.encryption = { read: 'absent' })))!.detto).toMatch(/^Cifratura del disco: BitLocker non presente\./);
    expect(quadro('router', con(MUTO, (s) => (s.gateway!.ports = [{ port: 80, service: 'http', open: false }, { port: 8080, service: 'http-alt', open: true }])))!.detto).toContain('Pannello di gestione da qui non risponde.');
    const due = con(demoScan, (s) => (s.adapters!.find((a) => a.gateways.includes(s.gateway!.ip))!.ipv4 = ['10.9.9.2/24', '192.168.1.23/24']));
    expect(scritte(quadro('router', due)!).map((x) => x.s)).toContain('192.168.1.x');
  });
  it('il motore non chiama «router» la TV che si annuncia per prima', () => {
    const tv = con(demoScan, (s) => s.gateway!.upnp!.devices.unshift({ ...disp('TV', '192.168.1.9', 'urn:schemas-upnp-org:device:MediaRenderer:1'), modelName: 'BRAVIA 4K' }));
    const { verdict } = analyze(tv).findings.find((f) => f.id === 'router.upnp')!;
    expect(verdict).toMatch(/^Il router DN-2400 accetta richieste/);
  });
});

describe('i disegni dentro la pagina', () => {
  it('le parole stanno nella tela e non si coprono', () => {
    const guai: string[] = [];
    for (const [caso, scan] of Object.entries(CASI)) {
      const tutti = { ...Object.fromEntries((Object.keys(QUADRI) as (keyof typeof QUADRI)[]).map((k) => [k, quadro(k, scan)])), virus: scan.pc && D.quadroVirus({ scan }, null, null) };
      for (const [k, q] of Object.entries(tutti)) {
        if (!q) continue;
        const v = scritte(q);
        for (const a of v) if (a.x < -10 || a.x1 > LARGA + 10 || a.y - a.d / 2 < -10 || a.y + a.d / 2 > q.alto + 10) guai.push(`${caso}, ${k}: «${a.s}» esce`);
        v.forEach((a, i) => v.slice(i + 1).forEach((b) => a.x < b.x1 - 3 && b.x < a.x1 - 3 && Math.abs(a.y - b.y) < (a.d + b.d) / 2 - 3 && guai.push(`${caso}, ${k}: «${a.s}» e «${b.s}» si coprono`)));
      }
    }
    expect(guai).toEqual([]);
  });
  it('ogni sezione della pagina ha il suo, con come si legge; sul telefono quelle che ci sono', () => {
    const props = (scan: Scan) => ({ scan, analysis: analyze(scan), go() {}, live: false, source: 'demo' }) as unknown as ViewProps;
    const html = (scan: Scan, solo?: string[]) => FOGLI.router.filter((f) => fogliDi(props(scan), 'router').includes(f) && f.D && (!solo || solo.includes(f.id))).map((f) => renderToStaticMarkup(createElement(f.D!, props(scan))));
    const casa = html(demoScan);
    // «Il router è lo stesso di prima?» è un avviso che si apre di rado, non una delle nove.
    expect(FOGLI.router.filter((f) => !f.D).map((f) => f.id)).toEqual(['router-cambiato']);
    expect(casa).toHaveLength(9);
    for (const h of casa) expect(h).toMatch(/^<figure class="disegno"><canvas role="img" aria-label="[^"]{20,}"[^>]*><\/canvas><figcaption>[^<]{40,}<\/figcaption><\/figure>$/);
    expect(html(CASI.telefono)).toHaveLength(3);
    expect(html(CASI.telefono).join()).not.toMatch(/\bPC\b|Windows/);
  });
});
