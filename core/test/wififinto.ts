import type { Bss, WifiSecurity } from '../src/engine';
import { momento, type LetturaWifi, type MomentoVivo } from '../src/engine/diretta';

// Letture del Wi-Fi inventate, come le manda l'agente.

export const sicura = (protocol: WifiSecurity['protocol'], pmf: WifiSecurity['pmf'] = 'capable', pairwise = ['CCMP']): WifiSecurity => ({ protocol, akm: ['PSK'], pairwise, pmf });
export const rete = (ssid: string, channel: number, rssiDbm: number, altro: Partial<Bss> = {}): Bss => ({ ssid, bssid: `${ssid}-${channel}`, rssiDbm, freqMhz: 0, channel, band: channel > 14 ? '5' : '2.4', widthMhz: 20, ...altro });
export const volte = <X,>(n: number, r: X): X[] => Array<X>(n).fill(r);

export const T0 = 1_766_450_000_000;
export const MIA = rete('Casa', 36, -53, { bssid: 'aa:bb:cc:00:00:10', widthMhz: 80, centerChannel: 42, security: sicura('wpa2'), bssLoad: { stations: 9, utilizationPct: 14 } });
type Riga = Partial<LetturaWifi> | null;
/** Letture una dietro l'altra: `null` è un secondo senza collegamento. I contatori salgono da soli di 80, due ripetuti. */
export const film = (righe: Riga[]): LetturaWifi[] =>
  righe.map((r, i) => ({
    n: i + 1, quando: T0 + 1000 * i,
    ...(r ? { collegato: true, ssid: 'Casa', bssid: MIA.bssid, banda: '5', canale: 36, rssiDbm: -53, rxMbps: 650, txMbps: 585, ping: i ? [3, 4, 3, 5, 3] : [], trasmessi: 1000 + 80 * i, ripetuti: 10 + 2 * i, ...r } : { collegato: false, ping: [] }),
  }));
/** Fa scorrere le letture come la pagina: una alla volta, ricordando il momento prima. */
export const scorri = (letture: LetturaWifi[], reti: readonly Bss[] = [MIA], cercato: number | 'mai' = T0) => {
  const v: MomentoVivo[] = [];
  letture.forEach((_, i) => v.push(momento(letture.slice(0, i + 1), reti, cercato === 'mai' ? undefined : cercato, v[i - 1])!));
  return v;
};
export const fine = (letture: LetturaWifi[], reti?: readonly Bss[], cercato?: number | 'mai') => scorri(letture, reti, cercato).pop()!;
