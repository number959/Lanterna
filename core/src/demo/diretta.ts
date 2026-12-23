import type { Scan } from '../engine';
import type { StatoDiretta } from '../ui/api';
import type { Agente } from '../ui/diretta';

// Il Wi-Fi in diretta delle reti dimostrative: i numeri della scansione, che si muovono un po' a ogni lettura. Sempre uguali.

/** Quante letture dura una ricerca delle reti, e ogni quante se ne fa una. */
const DURA = 4, OGNI = 60;
/** Dove c'è un access point più vicino, il PC ci passa dopo `VAI` letture e torna indietro dopo `TORNA`. */
const VAI = 40, TORNA = 90;

/** Fa una lettura a ogni richiesta. */
export function direttaDemo(scan: Scan, adesso: () => number = Date.now): Agente {
  const { connected: c, networks: reti = [] } = scan.wifi!, campioni = scan.gateway?.ping?.samples ?? [];
  const mia = reti.find((b) => b.bssid === c!.bssid)!, altra = reti.find((b) => b.ssid === c!.ssid && b.band === c!.band && b.rssiDbm - c!.rssiDbm! >= 8);
  let n = 0, attiva = false, inizio = 0, cercaDa = 0, cercato: number | undefined;
  return {
    avvia: async () => {
      if (!attiva) [n, attiva, inizio, cercaDa] = [0, true, adesso(), 1];
    },
    stato: async (): Promise<StatoDiretta> => {
      if (!attiva) return { attiva, inizio, letture: [], reti };
      n++;
      if (n - cercaDa >= OGNI) cercaDa = n;
      if (n - cercaDa === DURA) cercato = adesso();
      const io = altra && n % TORNA >= VAI ? altra : mia, trema = Math.round(0.8 * Math.sin(n * 0.9) + 0.6 * Math.sin(n * 0.37 + 1)), svelto = (io === mia ? 1 : 2) * (trema < 0 ? 0.8 : 1);
      return {
        attiva, inizio, reti, cercato,
        letture: [{
          n, quando: adesso(), collegato: true, ssid: io.ssid, bssid: io.bssid, phy: c!.phy, banda: io.band, canale: io.channel, rssiDbm: io.rssiDbm + trema,
          rxMbps: Math.round((c!.rxMbps ?? 0) * svelto), txMbps: Math.round((c!.txMbps ?? 0) * svelto),
          ping: campioni.length ? [0, 1, 2, 3, 4].map((k) => campioni[(5 * n + k) % campioni.length]) : [],
          trasmessi: 5000 + 90 * n, ripetuti: 400 + 6 * n, cerca: n - cercaDa < DURA,
        }],
      };
    },
    cerca: async () => {
      if (n - cercaDa >= DURA) cercaDa = n + 1;
    },
    ferma: async () => {
      attiva = false;
    },
  };
}
