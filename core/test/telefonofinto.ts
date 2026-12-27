import type { Inventory, PhoneData, Scan } from '../src/engine';

// Le scansioni dimostrative come le farebbe un telefono: Android non dà i MAC, e del PC non c'è niente. Le usa anche prove/cielo.cjs.

const senzaMac = ({ mac: _m, randomMac: _r, vendor: _v, ...h }: Inventory['hosts'][number]) => h;
export const inventarioTelefono = (v: Inventory): Inventory => ({ ...v, adapter: 'wlan0', hosts: v.hosts.map((h) => ({ ...senzaMac(h), ...(h.self ? { name: undefined } : {}) })) });

/** Un telefono in uso: sta bene, ma lo spazio sta finendo. */
const PHONE: PhoneData = {
  storage: { totalGB: 128, freeGB: 8.6 },
  battery: { levelPct: 87, status: 'charging', plugged: 'usb', health: 'good', tempC: 31.4, voltageV: 4.12, cycles: 212, chargeMAh: 3900, fullInMin: 30 },
  memory: { totalMB: 7600, availableMB: 3072 },
  system: { thermal: 0, powerSave: false, patch: '2026-11-05', uptimeSec: 93600, screenLock: true, cores: 8, chip: 'Google Tensor G4' },
};

export function scanTelefono({ pc: _pc, firewall: _f, lan: _lan, ...s }: Scan, quando = s.agent.startedAt): Scan {
  const ad = s.adapters.find((a) => a.up && a.gateways.length)!;
  return {
    ...s,
    agent: { ...s.agent, platform: 'android', host: 'Prova P1', os: 'Android 16 (API 36)', domain: undefined, startedAt: quando },
    adapters: [{ name: 'wlan0', description: 'Wi-Fi', kind: 'wifi', up: true, ipv4: ad.ipv4, ipv6: [], gateways: ad.gateways, dns: ad.dns, linkMbps: 866 }],
    ...(s.gateway ? { gateway: { ...s.gateway, mac: undefined } } : {}),
    ...(s.wifi ? { wifi: { ...s.wifi, source: 'android' } } : {}),
    phone: PHONE,
    infra: s.infra?.inventory ? { inventory: inventarioTelefono(s.infra.inventory) } : undefined,
    errors: [{ probe: 'Dispositivi in rete', message: 'Android non lascia leggere i dispositivi già visti: usa «Cerca gli apparecchi»' }],
  } as Scan;
}
