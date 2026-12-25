import { describe, expect, it } from 'vitest';
import { analyze, buildNetworkMap, METRICS, renderDocument, renderText, sampleIssues, stepLine, trafficScenarios } from '../src/engine';
import type { Analysis } from '../src/engine';
import { momento, type LetturaWifi, type MomentoVivo } from '../src/engine/diretta';
import { misuraBase, soloPC } from '../src/engine/kb/telefono';
import { fraseIntera } from '../src/ui/cielo/frasi';
import { cambia, CASI, dentro, ECCEZIONI, letti, sbagliate, senzaHtml, TELEFONO } from './telefonocasi';
import { film, MIA, rete, T0, volte } from './wififinto';

// Chi misura è un telefono Android: nessun testo deve chiamarlo PC, né chiedere cose che su un telefono non si possono fare.

const trova = (a: Analysis, id: string) => a.findings.find((f) => f.id === id)!;

describe('le parole di un telefono', () => {
  it('giudizi, misure spiegate e titolo', () => {
    const testi: string[] = [];
    for (const s of Object.values(CASI)) {
      const a = analyze(s);
      testi.push(a.headline, ...dentro(a.findings), ...dentro(a.findings.map((f) => METRICS[f.metric])), ...a.findings.map(fraseIntera));
    }
    expect(testi.length).toBeGreaterThan(5000);
    expect(sbagliate(testi)).toEqual([]);
  });

  it('piano e passi', () => {
    const passi: string[] = [];
    for (const s of Object.values(CASI)) for (const p of analyze(s).plan) passi.push(p.action.title, p.action.why, p.action.check ?? '', ...p.action.steps.map((x) => stepLine(x)));
    expect(sbagliate(passi)).toEqual([]);
  });

  it('rapporto di testo e documento stampabile', () => {
    const testi: string[] = [];
    for (const s of Object.values(CASI)) {
      const a = analyze(s);
      for (const verbose of [false, true]) {
        const t = renderText(s, a, { verbose });
        testi.push(...t.replace(/\s+/g, ' ').split(/(?<=[.;:]) /));
        // I titoli del piano non vanno a capo: due sono più lunghi anche nel rapporto di un PC.
        expect(t.split('\n').filter((r) => r.length > 90 && !/^ ?\d+\. \[/.test(r))).toEqual([]);
      }
      testi.push(...senzaHtml(renderDocument(s, a)));
    }
    expect(sbagliate(testi)).toEqual([]);
  });

  it('mappa della rete e traffico spiegato', () => {
    const testi: string[] = [];
    for (const s of Object.values(CASI)) {
      const m = buildNetworkMap(s, analyze(s));
      testi.push(...dentro([m.nodes, m.segments, m.links, m.flows, m.notes]), ...dentro(trafficScenarios(m, s)));
    }
    expect(sbagliate(testi)).toEqual([]);
    const io = buildNetworkMap(TELEFONO, analyze(TELEFONO)).nodes.find((n) => n.self)!;
    expect([io.kind, io.label, io.reasons[0]]).toEqual(['phone', 'Pixel 9', 'è il telefono su cui gira Polaris']);
  });

  it('misura di una stanza', () => {
    const testi: string[] = [];
    for (const medianDbm of [-50, -65, -70, -76, -90]) for (const altro of TELEFONO.wifi!.survey!.rooms) for (const lossPct of [0, 2, 20, 100])
      testi.push(...dentro(sampleIssues({ ...altro.samples[0], medianDbm, gateway: { target: '192.168.1.1', sent: 150, received: 150 - 1.5 * lossPct, lossPct, medianMs: 60, p95Ms: 90, jitterMs: 40 } }, () => 'AP A', ['192.168.1.1'], 'telefono')));
    expect(testi.length).toBeGreaterThan(200);
    expect(sbagliate(testi)).toEqual([]);
  });

  it('Wi-Fi in diretta', () => {
    const righe: (Partial<LetturaWifi> | null)[] = [null, {}, { rssiDbm: -85 }, { rssiDbm: -70, ping: [900, null, null] }, { rxMbps: 6, txMbps: 6 }, { trasmessi: undefined, ripetuti: undefined }, { ssid: '', bssid: '' }, { bssid: 'aa:bb:cc:00:00:99' }, { banda: '2.4', canale: 6 }, { canale: undefined }, { ping: [], senzaPing: 'la scheda Wi-Fi non ha un gateway IPv4' } as Partial<LetturaWifi>];
    const testi: string[] = [];
    for (const a of righe) for (const b of righe) for (const reti of [[MIA], [MIA, rete('Casa', 40, -40, { widthMhz: 80, centerChannel: 42 }), rete('Altra', 36, -45, { widthMhz: 80, centerChannel: 42 })], []]) for (const cercato of [T0, undefined]) {
      const l = film([...volte(20, a), ...volte(12, b)]);
      let v: MomentoVivo | undefined;
      for (let i = 1; i <= l.length; i++) { v = momento(l.slice(0, i), reti, cercato, v, 'telefono'); if (v) testi.push(...dentro([v.risposte, v.frase])); }
    }
    expect(testi.length).toBeGreaterThan(5000);
    expect(sbagliate(testi)).toEqual([]);
  });

  it('ogni eccezione serve davvero', () => {
    const tutto = letti.join('\n');
    for (const [re, perche] of ECCEZIONI) expect(tutto.search(re), perche).toBeGreaterThan(-1);
  });
});

describe('i casi che ha solo un telefono', () => {
  const di = (caso: string) => analyze(CASI[caso]);
  const casi = (caso: string, id: string) => { const f = trova(di(caso), id); return f && [f.severity, f.value]; };

  it('senza il permesso, o con la posizione spenta, non dice «nessuna rete»', () => {
    for (const caso of ['permesso negato', 'posizione spenta']) {
      const f = trova(di(caso), 'wifi.networks');
      expect([f.severity, f.value]).toEqual(['unknown', 'non lette']);
      expect(f.verdict).toContain(CASI[caso].wifi!.error);
      expect(f.verdict).toMatch(/permesso di posizione precisa.*posizione accesa/);
      expect(casi(caso, 'wifi.rssi')).toEqual(['ok', '-58 dBm (84%)'].map((x) => (x === 'ok' ? 'ok' : expect.stringContaining('-58'))));
    }
  });

  it('i soli dati mobili non sono un guasto della rete', () => {
    const a = di('solo dati mobili');
    expect(casi('solo dati mobili', 'lan.address')).toEqual(['unknown', 'dati mobili']);
    expect(a.headline).toMatch(/^Rete non misurata/);
    // Il router dell'operatore non risponde ai ping: non si giudica, e non finisce nel piano.
    expect(a.findings.filter((f) => /^(lan\.gw|net\.|dns\.|router\.|sec\.)/.test(f.id) && !f.id.startsWith('net.speed') && f.id !== 'net.bufferbloat').map((f) => f.id)).toEqual([]);
    expect(a.plan.map((p) => p.action.id).filter((x) => x !== 'speed-compare-contract' && x !== 'enable-sqm')).toEqual([]);
  });

  it('collegato al Wi-Fi ma misurato dai dati mobili: si spengono e si ripete', () => {
    const a = di('misura uscita dai dati mobili');
    expect(casi('misura uscita dai dati mobili', 'lan.gateway')).toEqual(['unknown', 'non misurato']);
    expect(a.headline).toContain('dati mobili');
    expect(a.findings.some((f) => f.id === 'net.latency' || f.id === 'dns.time')).toBe(false);
  });

  it('Wi-Fi senza Internet, e portale di accesso', () => {
    expect(casi('Wi-Fi senza Internet', 'net.latency')).toEqual(['crit', 'nessuna risposta']);
    expect(trova(di('Wi-Fi senza Internet'), 'net.latency').verdict).toContain('sta usando i dati mobili');
    const p = trova(di('portale di accesso'), 'net.http');
    expect(p.verdict).toMatch(/pagina di accesso.*completa l'accesso/);
    expect(p.actions).toEqual([]);
  });

  it('senza DHCP non inventa chi ha dato l’indirizzo', () => {
    expect(trova(di('senza DHCP'), 'lan.address').verdict).toContain('Android non dice quale server DHCP');
    expect(trova(di('completo'), 'lan.address').verdict).toContain('assegnato dal router');
  });

  it('un telefono vecchio non è un difetto della rete', () => {
    const f = trova(analyze(cambia(TELEFONO, (s) => { s.wifi!.connected!.phy = '802.11n'; })), 'wifi.phy');
    expect([f.severity, f.actions]).toEqual(['info', []]);
    expect(f.verdict).toContain('il limite è questo telefono, non la rete');
  });

  it('un certificato: quello che si legge, senza dirlo attendibile', () => {
    const f = analyze(cambia(TELEFONO, (x) => { x.infra!.certs!.results = [{ label: 'Gestionale', host: 'gestionale.lan', port: 443, ok: true, daysLeft: 300, lifetimeDays: 365, notAfter: '2027-10-20T00:00:00Z', issuer: 'CA Studio', nameMatch: true, tlsVersion: 'TLS 1.3', keyType: 'EC', keyBits: 256 }]; })).findings.find((x) => x.metric === 'infra.cert@telefono')!;
    expect(f.severity).toBe('ok');
    expect(f.verdict).toContain('l\'attendibilità su questo telefono non è stata verificata');
    expect(dentro(METRICS['infra.cert@telefono']).join(' ')).not.toMatch(/catena incompleta|CA non riconosciuta|come Windows/);
  });

  // Con la ricerca negata l'agente dà la sola rete del telefono: «nessun'altra rete sul tuo canale» sarebbe inventato.
  it('ricerca negata: delle reti vicine non si dice niente', () => {
    const mia = TELEFONO.wifi!.networks.filter((b) => b.connected), errore = 'Android concede quattro ricerche ogni due minuti: riprova tra poco';
    const negata = analyze(cambia(TELEFONO, (s) => Object.assign(s.wifi!, { networks: mia, error: errore })));
    expect(negata.findings.map((f) => f.id)).not.toContain('wifi.cochannel');
    expect(trova(negata, 'wifi.networks').verdict).toContain(errore);
    expect(trova(negata, 'wifi.security').value).toContain('WPA2');
    expect(negata.channels).toEqual([]);
    const vecchie = analyze(cambia(TELEFONO, (s) => { s.wifi!.error = `${errore}. Le reti qui sotto sono dell'ultima ricerca riuscita.`; }));
    expect(trova(vecchie, 'wifi.networks').verdict).toContain('ultima ricerca riuscita');
    expect(trova(analyze(cambia(TELEFONO, (s) => { s.wifi!.networks = mia; })), 'wifi.cochannel').severity).toBe('ok');
  });

  it('niente di quello che su un telefono non esiste: né voto, né «non misurato», né passi', () => {
    for (const s of Object.values(CASI)) {
      const a = analyze(s);
      expect(a.categories.some((c) => c.category === 'pc')).toBe(false);
      expect(a.findings.filter((f) => soloPC(misuraBase(f.metric)) || f.id === 'sec.firewall').map((f) => f.id)).toEqual([]);
      expect(a.plan.filter((p) => soloPC(p.action.id)).map((p) => p.action.id)).toEqual([]);
    }
  });

  // Un voto a una rete che non si è vista sarebbe falso tutte e due le volte: 0 «critica» senza il test di velocità, 95 «ottima» con.

  it('sui soli dati mobili non dà un voto alla rete', () => {
    const conTest = CASI['solo dati mobili'];
    for (const s of [conTest, cambia(conTest, (x) => { delete x.internet; })]) {
      const a = analyze(s), testo = renderText(s, a), doc = senzaHtml(renderDocument(s, a)).join(' ');
      expect(a.senzaVoto).toBe(true);
      expect(testo).toMatch(/Punteggio complessivo: non calcolato/);
      expect(testo).not.toMatch(/OTTIMA|CRITICA/);
      expect(doc).toMatch(/Rete non misurata/);
      expect(doc).not.toMatch(/Situazione (ottima|critica)|\/100/);
    }
    expect(analyze(CASI.completo).senzaVoto).toBeUndefined();
    // Senza nessuna rete prima ci si collega: il DHCP del router non c'entra ancora.
    expect(trova(analyze(CASI['niente rete']), 'lan.address').actions).toEqual(['restart-network']);
  });
});
