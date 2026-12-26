import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adviseChannels, bandOf, channelToFreq, cochannel, siblingOf } from '../src/engine/wifi';
import type { Bss } from '../src/engine';

// L'app per lo schermo Waveshare ha una copia in C delle regole sui canali (waveshare/nucleo/aria.c). I casi di gemelli.txt
// si provano qui con le funzioni vere e là con prova_aria.c: se le regole cambiano da una parte sola, una delle due prove fallisce.

interface Caso {
  nome: string;
  reti: Bss[];
  vicini: number;
  consiglio: number;
}

const casi: Caso[] = [];
for (const riga of readFileSync(new URL('../../waveshare/prove/gemelli.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  const ultimo = casi[casi.length - 1];
  const rete = /^rete (\S+) (\d+) (\d+) (\d+) (-\d+) (-?\d+)(?: (.*))?$/.exec(riga);
  const atteso = /^atteso (\d+) (\d+)$/.exec(riga);
  if (riga.startsWith('caso ')) casi.push({ nome: riga.slice(5), reti: [], vicini: -1, consiglio: -1 });
  else if (rete) {
    const [canale, largo, centro, dbm, occupato] = rete.slice(2, 7).map(Number);
    const freqMhz = channelToFreq(canale, canale <= 14 ? '2.4' : '5');
    ultimo.reti.push({
      ssid: rete[7] ?? '',
      bssid: rete[1],
      rssiDbm: dbm,
      freqMhz,
      channel: canale,
      band: bandOf(freqMhz),
      widthMhz: largo,
      centerChannel: centro || undefined,
      bssLoad: occupato < 0 ? undefined : { stations: 0, utilizationPct: occupato },
      connected: ultimo.reti.length === 0,
    });
  } else if (atteso) Object.assign(ultimo, { vicini: Number(atteso[1]), consiglio: Number(atteso[2]) });
  else if (riga && !riga.startsWith('#')) throw new Error(`gemelli.txt, riga che non si capisce: ${riga}`);
}

describe('le regole sui canali sono le stesse nella app per il Waveshare', () => {
  it('ci sono tutti i casi', () => expect(casi.length).toBeGreaterThanOrEqual(15));
  it.each(casi)('$nome', ({ reti, vicini, consiglio }) => {
    const [mia] = reti;
    const sorella = siblingOf(reti, mia.ssid);
    expect(cochannel(mia, reti).strong.filter((b) => !sorella(b)).length).toBe(vicini);
    expect(adviseChannels(reti, mia.ssid).find((a) => a.band === mia.band)?.recommended).toBe(consiglio);
  });
});
