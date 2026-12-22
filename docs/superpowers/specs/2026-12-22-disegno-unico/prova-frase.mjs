// `node prova.mjs`: controlla le regole della frase (progetto, §6.3) e stampa ogni frase, da rileggere a voce.
import assert from 'node:assert/strict';
import { campione, SITUAZIONI } from './simula.mjs';
import { leggi, racconta } from './valori.mjs';

const buona = { collegato: true, persi: 0, varia: 1, risposta: 3, ripetuti: 4, rssi: -53, rx: 650, tx: 585, occupato: 14, banda: '5', canale: 36, largo: 80, vicini: [], ap: 'AP A', dispositivi: 9, sicurezza: 'WPA2', pmf: 'supportata' };
const rete = (nome, canale, dbm) => ({ nome, canale, largo: 20, dbm }), cinque = [rete('a', 6, -58), rete('b', 6, -63), rete('c', 7, -69), rete('d', 4, -72)];
const giu = { ...buona, collegato: false }, di = (x, sensore = false, prima = []) => (Array.isArray(x) ? racconta({ ...buona, ...x[x.length - 1] }, x.map((q) => ({ ...buona, ...q })), sensore) : racconta({ ...buona, ...x }, [...prima, { ...buona, ...x }], sensore));
const casi = [
  ['tutto bene', di({}), 'bene'],
  ['due reti forti, canale tranquillo', di({ canale: 6, banda: '2,4', vicini: cinque.slice(0, 2), rx: 172 }), 'bene'],
  ['cinque reti ma parlano poco', di({ canale: 6, banda: '2,4', vicini: cinque, rx: 172 }), 'bene'],
  ['cinque reti, occupazione non dichiarata', di({ canale: 6, banda: '2,4', vicini: cinque, occupato: undefined, rx: 172 }), 'affollato'],
  ['canale pieno senza vicini forti', di({ occupato: 78 }), 'affollato'],
  ['Casa: -71 dBm e canale al 62 %', di({ rssi: -71, occupato: 62, canale: 6, banda: '2,4', vicini: cinque, rx: 144 }), 'affollato'],
  ['Clinica: -76 dBm e un altro a -58', di({ rssi: -76, migliore: -58, occupato: 38 }), 'lontano'],
  ['sopra -67 un access point più forte non conta', di({ rssi: -62, migliore: -48 }), 'bene'],
  ['segnale debole', di({ rssi: -78 }), 'debole'],
  ['sufficiente, ma si perde molto', di({ rssi: -70, persi: 8 }), 'debole'],
  ['si perde senza motivo', di({ persi: 8 }), 'persi'],
  ['il router ha smesso di rispondere', di({ persi: 100 }), 'persi'],
  ['invii ripetuti al 15 %', di({ ripetuti: 15 }), 'ripetuti'],
  ['a singhiozzo', di({ varia: 18 }), 'varia'],
  ['router lento ma non perde niente', di({ risposta: 45 }), 'bene'],
  ['40 Mbit/s con segnale buono, 5 GHz', di({ rx: 40 }), 'velocita'],
  ['40 Mbit/s con segnale buono, 2,4 GHz', di({ rx: 40, banda: '2,4', canale: 1 }), 'velocita'],
  ['rumore un po’ alto (sensore)', di({ rumore: -88, rssi: -50 }, true), 'rumore'],
  ['disturbo (sensore)', di({ rumore: -77, rssi: -62 }, true), 'rumore'],
  ['si perde e il rumore è un po’ alto (sensore)', di({ rumore: -88, persi: 3 }, true), 'persi'],
  ['rete aperta', di({ sicurezza: 'aperta' }), 'protezione'],
  ['WEP', di({ sicurezza: 'WEP' }), 'protezione'],
  ['TKIP', di({ sicurezza: 'WPA2 con TKIP' }), 'protezione'],
  ['PMF assente', di({ pmf: 'assente' }), 'protezione'],
  ['rete aperta e segnale debole: prima il segnale', di({ sicurezza: 'aperta', rssi: -78 }), 'debole'],
  ['mai collegato', di([giu]), 'spento'],
  ['due letture senza collegamento non sono una caduta', di([{}, {}, giu, giu]), 'bene'],
  ['e non coprono la caduta di prima', di([{}, giu, giu, giu, {}, {}, giu, giu]), 'tornato'],
  ['tre sì', di([{}, giu, giu, giu]), 'giu'],
  ['caduta per distanza', di([{ rssi: -84 }, giu, giu, giu]), 'giu'],
  ['tornato', di([{}, giu, giu, giu, {}, {}]), 'tornato'],
  ['due cadute', di([{}, giu, giu, giu, {}, {}, giu, giu, giu]), 'cade'],
  ['due cadute per distanza', di([{ rssi: -84 }, giu, giu, giu, { rssi: -83 }, giu, giu, giu]), 'cade'],
  ['cambio di banda', di([{}, { passaggio: { banda: ['5', '2,4'] } }]), 'passaggio'],
  ['cambio di banda al contrario', di([{}, { passaggio: { banda: ['2,4', '5'] } }]), 'passaggio'],
  ['attacco (sensore)', di({ ordini: 180, rumore: -95 }, true), 'attacco'],
];
for (const [nome, r, id] of casi) {
  console.log(`${nome}\n  ${r.tono} | ${r.frase} | ${r.perche} | ${r.fare}`);
  assert.equal(r.id, id, nome);
}
// Con letture a caso: mai «Va tutto bene» accanto a un valore ambra o rosso, mai una frase più tranquilla dei valori, mai un pezzo vuoto.
const PESO = { niente: 0, ok: 1, info: 2, attenzione: 3, problema: 4 }, male = (t) => PESO[t] > 2, tra = (a, b) => a + Math.random() * (b - a), forse = (v) => (Math.random() < 0.3 ? undefined : v);
for (let i = 0; i < 40000; i++) {
  const sensore = Math.random() < 0.5, c = { ...buona, rssi: Math.round(tra(-90, -40)), migliore: forse(Math.round(tra(-80, -40))), rx: Math.round(tra(6, 900)), persi: Math.random() < 0.6 ? 0 : tra(0, 12), varia: tra(0, 40), risposta: tra(1, 90), ripetuti: tra(0, 40), occupato: forse(tra(0, 99)), dispositivi: forse(9), vicini: cinque.slice(0, Math.floor(tra(0, 5))), canale: 6, banda: '2,4', rumore: sensore ? Math.round(tra(-98, -70)) : undefined, ordini: sensore ? Math.round(tra(0, 25)) : undefined, sicurezza: ['WPA3', 'WPA2', 'WPA2 con TKIP', 'WEP', 'aperta', 'aperta, cifrata'][Math.floor(tra(0, 6))], pmf: Math.random() < 0.5 ? 'assente' : 'supportata' };
  const r = racconta(c, [c], sensore), valori = leggi(c, sensore).domande.flatMap((d) => d.valori), tutto = [r.frase, r.perche, r.fare, ...valori.flatMap((x) => [x.che, x.fare, x.v === undefined ? x.perche : x.numero])].join(' ');
  assert(r.id !== 'bene' || !valori.some((x) => male(x.tono)), JSON.stringify(c));
  assert(PESO[r.tono] >= Math.max(...valori.filter((x) => male(x.tono) && !['sicurezza', 'pmf', 'ordini'].includes(x.id)).map((x) => PESO[x.tono])), `${r.id} ${r.tono} ${JSON.stringify(c)}`);
  assert(!/undefined|NaN|null/.test(tutto) && r.frase && r.perche && r.fare, tutto);
}
console.log('\n40000 letture a caso: nessuna frase in contrasto con i valori');
if (process.argv[2] === 'tutto')
  for (const [i, [nome]] of SITUAZIONI.entries())
    for (const sens of [false, true]) {
      console.log(`\n=== ${nome}, ${sens ? 'CON' : 'senza'} sensore`);
      const st = [];
      let id = '';
      for (let s = 0; s < 45; s++) {
        const c = campione(i, s, sens);
        st.push(c);
        const r = racconta(c, st, sens);
        if (r.id !== id) { id = r.id; console.log(String(s).padStart(3), r.tono, '|', r.frase, '|', r.perche, '|', r.fare, '|', leggi(c, sens).domande.map((q) => `${q.titolo} [${q.tono}]`).join(' / ')); }
      }
    }
