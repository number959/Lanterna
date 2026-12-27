import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { analyze, failedUpdates, lastQualityUpdate, type Scan, type UpdateEntry } from '../src/engine';
import { clinicScan } from '../src/demo/clinic';
import { demoScan } from '../src/demo/sample';
import type { DefenderResult, Preparazione } from '../src/ui/api';
import { FOGLI, fogliDi } from '../src/ui/cielo/fogli';
import type { Quadro } from '../src/ui/disegni/disegno';
import * as D from '../src/ui/disegni/router';
import { LARGA, Tela, type Colori } from '../src/ui/disegni/tela';
import { routerUpnp, type ViewProps } from '../src/ui/views';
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
interface Parola { s: string; x: number; x1: number; y: number; d: number }
function finta(parole: Parola[] = []) {
  const v: Record<string, unknown> = {}, corpo = () => Number(/([\d.]+)px/.exec(String(v.font))?.[1] ?? 0), larga = (s: string) => s.length * corpo() * 0.55;
  return new Proxy(v, {
    get: (_, k: string) => k === 'measureText' ? (s: string) => ({ width: larga(s) }) : k === 'createRadialGradient' ? () => ({ addColorStop() {} })
      : k === 'fillText' ? (s: string, x: number, y: number) => { const w = larga(s), da = v.textAlign === 'left' ? x : v.textAlign === 'right' ? x - w : x - w / 2; parole.push({ s, x: da, x1: da + w, y, d: corpo() }); } : v[k] ?? (() => undefined),
    set: (_, k: string, x) => ((v[k] = x), true),
  }) as unknown as CanvasRenderingContext2D;
}
function scritte(q: Quadro, t = 5.6) {
  const parole: Parola[] = [], g = new Tela(finta(parole));
  g.K = new Proxy({}, { get: () => '#123456' }) as Colori;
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
    expect(scritte(quadro('upnp', STRANO)!).map((x) => x.s)).toContain('e altri 2');
  });
  it('il firewall: in grande la rete in uso, e tra due quella spenta', () => {
    expect(quadro('firewall', demoScan)!.detto).toBe('Rete privata, in uso: spento, si passa. Rete di dominio: acceso. Rete pubblica: acceso.');
    expect(quadro('firewall', STRANO)!.detto).toMatch(/^Rete pubblica, in uso: spento, si passa\./);
    expect(quadro('firewall', MUTO)!).toMatchObject({ detto: expect.stringMatching(/^Rete pubblica: non letto\./), frase: expect.stringContaining('nessuna rete è in uso') });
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
    expect(quadro('windows11', con(demoScan, (s) => ((s.pc!.win11 = { tpmVersion: '1.2' }), (s.pc!.hardware!.secureBoot = undefined), (s.pc!.hardware!.firmware = 'bios'))))!.detto).toContain('Sicurezza: manca: UEFI, Secure Boot e TPM 2.0.');
    expect(quadro('protezione', TECNICO)!).toMatchObject({ detto: expect.stringMatching(/^Cifratura del disco: non letta senza amministratore\. Punti di ripristino: si leggono da amministratore\./), frase: expect.stringContaining('punteggiati non sono stati letti') });
    expect(quadro('protezione', clinicScan)!).toMatchObject({ detto: expect.stringMatching(/^Cifratura del disco: C: cifrato, protezione attiva\. Punti di ripristino: 4, l’ultimo il /), frase: expect.not.stringContaining('punteggiati') });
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
