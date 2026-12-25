import type { Adapter, Scan } from './types';

/** Scheda principale: quella attiva con il gateway, preferendo quella del gateway misurato. La linea mobile di un telefono non è la rete da controllare. */
export function primaryAdapter(scan: Scan): Adapter | undefined {
  const up = scan.adapters.filter((a) => a.up && a.kind !== 'loopback' && a.kind !== 'mobile');
  const gw = scan.gateway?.ip;
  return (
    (gw && up.find((a) => a.gateways.includes(gw))) ||
    up.find((a) => a.gateways.length > 0 && a.ipv4.length > 0) ||
    up.find((a) => a.ipv4.length > 0)
  );
}
