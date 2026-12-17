import { describe, expect, it } from 'vitest';
import { analyze, buildNetworkMap, classifyHost, nearBssid } from '../src/engine';
import { labelKind, vlanIn } from '../src/engine/devicetype';
import type { InventoryHost, Scan } from '../src/engine';
import { clinicScan } from '../src/demo/clinic';
import { simulatedL2 } from '../src/demo/discovery';
import { demoScan } from '../src/demo/sample';

// Mappa della rete: riconoscimento del tipo dei dispositivi, zone (sottoreti,
// VLAN, reti Wi-Fi), percorsi del traffico e disposizione senza sovrapposizioni.

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const h = (p: Partial<InventoryHost>): InventoryHost => ({ ip: '192.168.1.50', ...p });

// Scan finta come quella dell'inventario tecnico: niente schede di questo PC, la sottorete
// dell'ultima scansione come rete locale e le altre come reti remote.
const scanInventario = (): Scan => ({
  schema: 1,
  agent: { name: 'STARNET Polaris', version: '', platform: 'windows', startedAt: '2026-12-17T10:00:00Z', durationMs: 0 },
  adapters: [],
  errors: [],
  gateway: { ip: '192.168.1.1' },
  infra: {
    inventory: {
      subnet: '192.168.1.0/24',
      scanned: 7,
      startedAt: '2026-12-17T10:00:00Z',
      durationMs: 0,
      hosts: [
        { ip: '192.168.1.1', gateway: true },
        { ip: '192.168.1.10', mac: '00:1b:21:00:00:10', self: true, netbios: 'PC-01', ttl: 128 },
        { ip: '192.168.1.20', mac: 'AA-BB-CC-DD-EE-01', netbios: 'RECEPTION1', ttl: 128 },
        { ip: '192.168.1.30', services: ['_ipp._tcp'] },
        { ip: '192.168.1.31' },
        { ip: '192.168.1.40', mac: '00:11:32:00:00:40', vendor: 'Synology', services: ['_smb._tcp'] },
        { ip: '192.168.1.50', mac: '44:19:b6:00:00:50', vendor: 'Hikvision' },
      ],
    },
    remote: [{ subnet: '10.0.0.0/24', scanned: 20, startedAt: '2026-12-17T10:00:00Z', durationMs: 0, hosts: Array.from({ length: 20 }, (_, i) => ({ ip: `10.0.0.${i + 1}` })) }],
  },
});
const idValidi = (m: ReturnType<typeof buildNetworkMap>) => new Set([...m.nodes.map((n) => n.id), ...m.segments.map((z) => z.id)]);

describe('riconoscimento del tipo', () => {
  it('ruolo, servizi, produttore, nome, TTL e MAC casuale', () => {
    expect(classifyHost(h({ ip: '192.168.1.1', gateway: true }), { gatewayIp: '192.168.1.1' }).kind).toBe('router');
    expect(classifyHost(h({ ip: '192.168.1.1', gateway: true }), { gatewayIp: '192.168.1.1', gatewayFirewall: true }).kind).toBe('firewall');
    const pr = classifyHost(h({ services: ['_ipp._tcp', '_pdl-datastream._tcp'] }));
    expect(pr).toMatchObject({ kind: 'printer', confidence: 'alta' });
    expect(pr.reasons[0]).toBe('annuncia il servizio di stampa');
    expect(classifyHost(h({ vendor: 'Hikvision' })).kind).toBe('camera');
    expect(classifyHost(h({ vendor: 'Synology', services: ['_smb._tcp'] })).kind).toBe('nas');
    expect(classifyHost(h({ name: 'BRN008077A1B2C3.home' })).kind).toBe('printer');
    expect(classifyHost(h({ upnp: ['urn:dial-multiscreen-org:service:dial:1'] })).kind).toBe('tv');
    expect(classifyHost(h({ roles: ['domain-controller'] })).kind).toBe('server');
    expect(classifyHost(h({ vendor: 'Yealink' })).kind).toBe('voip');
    expect(classifyHost(h({ mac: '00:15:5d:01:02:03' })).kind).toBe('vm');
    // AirPlay con la condivisione di file è un Mac, non una TV.
    expect(classifyHost(h({ services: ['_airplay._tcp', '_smb._tcp'] })).kind).toBe('laptop');
    const ph = classifyHost(h({ mac: 'da:a1:19:6b:22:01', randomMac: true }));
    expect(ph).toMatchObject({ kind: 'phone', confidence: 'bassa' });
    expect(classifyHost(h({ ttl: 128 })).kind).toBe('pc');
    expect(classifyHost(h({}))).toEqual({ kind: 'unknown', confidence: 'bassa', reasons: ['nessun segnale riconoscibile: il dispositivo risponde ma non si presenta'] });
  });

  it('access point dal BSSID vicino, nomi delle verifiche, numeri di VLAN', () => {
    expect(nearBssid('44:48:c1:a0:20:b0', ['44:48:c1:a0:20:d0'])).toBe('44:48:c1:a0:20:d0');
    expect(nearBssid('44:48:c1:a0:20:b0', ['44:48:c1:a0:90:d0'])).toBeUndefined();
    expect(classifyHost(h({ mac: '44:48:c1:a0:20:b0' }), { bssids: ['44:48:c1:a0:20:d0'] }).kind).toBe('ap');
    expect(labelKind('Pompe infusionali (VLAN 60)')).toBe('medical');
    expect(labelKind('PACS (DICOM)')).toBe('server');
    expect(labelKind('Telecamere (RTSP)')).toBe('camera');
    expect(labelKind('qualcosa')).toBeUndefined();
    expect(vlanIn('gw-vlan30.clinica.local')).toBe(30);
    expect(vlanIn('Pompe infusionali (VLAN 60)')).toBe(60);
    expect(vlanIn('vlan5000')).toBeUndefined();
    expect(vlanIn(undefined)).toBeUndefined();
  });
});

describe('mappa della rete', () => {
  it('clinica: zone, VLAN, reti Wi-Fi degli stessi access point e percorsi', () => {
    const m = buildNetworkMap(clinicScan, analyze(clinicScan));
    expect(m.fromInventory).toBe(true);
    // Anche i dispositivi delle altre VLAN, visti via SNMP, hanno un tipo: produttore dal MAC e nome della VLAN.
    expect(m.counts).toMatchObject({ firewall: 1, ap: 2, printer: 3, pc: 13, camera: 2, voip: 2, medical: 7 });
    expect(m.counts.unknown ?? 0).toBeLessThanOrEqual(1);
    expect(m.nodes.find((n) => n.ip === '10.20.100.21')?.reasons).toContain('sta nella VLAN «VOCE»');
    const local = m.segments.find((s) => s.kind === 'local')!;
    expect(local).toMatchObject({ subnet: '10.20.30.0/24', vlan: 30 });
    // Nomi delle VLAN letti via SNMP, sito di Active Directory, niente zona per l'aggregato /16.
    expect(m.segments.find((s) => s.vlan === 60)?.label).toBe('VLAN 60 MEDICALI · 10.20.60.0/24');
    expect(local.label).toBe('Rete di questo PC · AMBULATORI');
    expect(m.segments.find((s) => s.subnet === '10.30.0.0/16')?.label).toBe('Sito Poliambulatorio-Nord · 10.30.0.0/16');
    expect(m.segments.some((s) => s.subnet === '10.20.0.0/16')).toBe(false);
    // Dispositivi dalla tabella ARP del firewall: gli switch di piano riconosciuti dai vicini LLDP.
    expect(m.nodes.find((n) => n.ip === '10.0.0.11')).toMatchObject({ kind: 'switch', label: 'SW-PIANO1' });
    expect(m.nodes.filter((n) => n.ip === '10.20.60.16').length).toBe(1);
    expect(m.segments.filter((s) => s.kind === 'wifi').map((s) => s.label).sort()).toEqual(['Rete Wi-Fi nascosta', 'Wi-Fi «Clinica-Ospiti»']);
    const inet = m.flows.find((f) => f.kind === 'internet')!;
    expect(inet.path).toEqual(['ip:10.20.30.57', 'ip:10.20.30.202', 'ip:10.20.30.1', 'internet']);
    const blocked = m.flows.filter((f) => f.kind === 'blocked');
    expect(blocked.find((f) => f.label === 'Gestione switch (SSH)')?.sev).toBe('crit');
    expect(blocked.find((f) => f.label.startsWith('Pompe'))?.sev).toBe('ok');
    expect(m.nodes.find((n) => n.ip === '10.20.60.15')?.kind).toBe('medical');
  });

  it('clinica con il cavo: lo switch annunciato sta tra il PC e il gateway', () => {
    const s: Scan = clone(clinicScan);
    s.adapters = s.adapters.map((a) =>
      a.kind === 'ethernet' ? { ...a, up: true, ipv4: ['10.20.30.57/24'], gateways: ['10.20.30.1'], dns: ['10.10.10.10', '10.10.10.11'], dhcpServer: '10.10.10.10' } : { ...a, up: false, ipv4: [], gateways: [] },
    );
    delete s.wifi!.connected;
    s.infra!.discovery = { ...s.infra!.discovery, l2: simulatedL2(s) };
    const m = buildNetworkMap(s, analyze(s));
    const sw = m.nodes.find((n) => n.id === 'sw:SW-PIANO1.clinica.local')!;
    expect(sw).toMatchObject({ kind: 'switch', label: 'SW-PIANO1', ip: '10.0.0.11', segment: 'seg:local' });
    expect(sw.roles).toContain('porta Gi1/0/12');
    expect(m.nodes.filter((n) => n.ip === '10.0.0.11').length).toBe(1);
    expect(m.flows.find((f) => f.kind === 'internet')?.path).toEqual(['ip:10.20.30.57', sw.id, 'ip:10.20.30.1', 'internet']);
    expect(m.links.find((l) => l.from === 'ip:10.20.30.57' && l.to === sw.id)).toMatchObject({ kind: 'cable', label: 'Gi1/0/12' });
  });

  it('casa: router con il Wi-Fi, operatore con indirizzi privati, nessun secondo router', () => {
    const m = buildNetworkMap(demoScan, analyze(demoScan));
    const gw = m.nodes.find((n) => n.gateway)!;
    expect(gw.kind).toBe('router');
    expect(gw.roles).toContain('Wi-Fi «Casa-Rossi»');
    expect(m.nodes.find((n) => n.self)?.kind).toBe('laptop');
    expect(m.nodes.some((n) => n.label === 'Secondo router')).toBe(false);
    expect(m.nodes.find((n) => n.kind === 'isp')?.reasons[0]).toContain('indirizzi privati');
    expect(m.flows.find((f) => f.kind === 'internet')?.path).toEqual(['ip:192.168.1.34', 'ip:192.168.1.1', 'isp', 'internet']);
    expect(m.counts).toMatchObject({ nas: 1, printer: 1, camera: 1, tv: 1, iot: 3, phone: 1, pc: 1 });
  });

  it('secondo router subito dopo il gateway (doppio NAT)', () => {
    const s: Scan = clone(demoScan);
    s.internet!.traceroute = [{ ttl: 1, ip: '192.168.1.1', rttMs: 2.1 }, { ttl: 2, ip: '192.168.0.1', rttMs: 3.0 }, { ttl: 3, ip: '93.40.0.17', rttMs: 14 }];
    const m = buildNetworkMap(s);
    const r2 = m.nodes.find((n) => n.label === 'Secondo router')!;
    expect(r2).toMatchObject({ kind: 'router', inferred: true, ip: '192.168.0.1' });
    expect(m.flows.find((f) => f.kind === 'internet')?.path).toEqual(['ip:192.168.1.34', 'ip:192.168.1.1', 'ip:192.168.0.1', 'isp', 'internet']);
  });

  it('senza inventario usa i dispositivi visti dal PC e lo dice', () => {
    const s: Scan = clone(demoScan);
    delete s.infra;
    const m = buildNetworkMap(s);
    expect(m.fromInventory).toBe(false);
    expect(m.nodes.filter((n) => n.segment === 'seg:local').length).toBe(6);
    expect(m.notes[0]).toContain('inventario');
  });

  it("mappa dell'inventario", () => {
    const m = buildNetworkMap(scanInventario(), undefined, {
      inventario: true,
      etichette: { 'aa:bb:cc:dd:ee:01': 'Reception 1', '192.168.1.30': 'Stampante sala' },
      pc: ['192.168.1.31'],
    });
    const nodo = (ip: string) => m.nodes.find((n) => n.ip === ip);
    // Niente «questo PC»: chi ha fatto la scansione è un dispositivo come gli altri.
    expect(m.nodes.some((n) => n.label === 'Questo PC' || n.self)).toBe(false);
    expect(nodo('192.168.1.10')?.label).toBe('PC-01');
    expect(m.segments.some((z) => z.label.indexOf('questo PC') >= 0)).toBe(false);
    expect(m.segments.find((z) => z.kind === 'local')).toMatchObject({ label: 'Rete 192.168.1.0/24', subnet: '192.168.1.0/24' });
    // Nessun limite nelle altre reti, e quindi nessuna nota «altri N dispositivi».
    expect(m.nodes.filter((n) => n.segment === 'seg:10.0.0.0/24').length).toBe(20);
    expect(m.notes).toEqual([]);
    // Il nome della postazione vince sul nome del dispositivo; un PC salvato sconosciuto diventa PC.
    expect(nodo('192.168.1.20')?.label).toBe('Reception 1');
    expect(nodo('192.168.1.30')).toMatchObject({ label: 'Stampante sala', kind: 'printer' });
    expect(nodo('192.168.1.31')?.kind).toBe('pc');
    const ids = idValidi(m);
    for (const l of m.links) expect(ids.has(l.from) && ids.has(l.to), l.id).toBe(true);
  });

  it("mappa dell'inventario: IP preso da un altro dispositivo, senza gateway, diagnosi invariata", () => {
    // Un MAC vero con l'IP di un PC salvato è un altro dispositivo, come nell'abbinamento.
    const m = buildNetworkMap(scanInventario(), undefined, { inventario: true, etichette: { '192.168.1.50': 'Reception 2' }, pc: ['192.168.1.50'] });
    expect(m.nodes.find((n) => n.ip === '192.168.1.50')).toMatchObject({ label: 'Hikvision', kind: 'camera' });
    // Senza gateway la rete remota non si collega a un «internet» che non c'è.
    const s = scanInventario();
    delete s.gateway;
    delete s.infra!.inventory!.hosts[0].gateway;
    const g = buildNetworkMap(s, undefined, { inventario: true });
    const ids = idValidi(g);
    expect(g.links.length).toBeGreaterThan(0);
    for (const l of g.links) expect(ids.has(l.from) && ids.has(l.to), l.id).toBe(true);
    // Nella diagnosi restano questo PC, il limite di 12 dispositivi per rete e le note.
    const d = buildNetworkMap(scanInventario());
    expect(d.nodes.find((n) => n.self)?.label).toBe('Questo PC');
    expect(d.segments.find((z) => z.kind === 'local')?.label).toBe('Rete di questo PC');
    expect(d.nodes.filter((n) => n.segment === 'seg:10.0.0.0/24').length).toBe(12);
    expect(d.notes.some((x) => x.indexOf('altri 8 dispositivi') >= 0)).toBe(true);
  });

  it('disposizione: zone che non si sovrappongono, dispositivi dentro la propria zona', () => {
    for (const s of [demoScan, clinicScan]) {
      const m = buildNetworkMap(s, analyze(s));
      for (let i = 0; i < m.segments.length; i++)
        for (let j = i + 1; j < m.segments.length; j++) {
          const a = m.segments[i];
          const b = m.segments[j];
          const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          expect(overlap, `${a.id} e ${b.id}`).toBe(false);
        }
      for (const n of m.nodes) {
        expect(Number.isFinite(n.x) && Number.isFinite(n.y), n.id).toBe(true);
        const z = m.segments.find((x) => x.id === n.segment);
        if (z) expect(n.x > z.x && n.x < z.x + z.w && n.y > z.y && n.y < z.y + z.h, n.id).toBe(true);
        expect(n.x >= 0 && n.x <= m.width && n.y >= 0 && n.y <= m.height, n.id).toBe(true);
      }
    }
  });
});
