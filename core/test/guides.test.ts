import { describe, expect, it } from 'vitest';
import { ACTIONS, METRICS } from '../src/engine';
import { blockTexts, CHAPTERS, fold, GLOSSARY, GUIDES, guideById, guidesForAction, guidesOf, linksIn, parlaDelPC, parseInline, PERCORSI, plainText, search } from '../src/guides';
import type { Block } from '../src/guides';
import { STELLE } from '../src/ui/cielo/frasi';
import { quadroVuoto } from '../src/ui/cielo/stelle';
import { quadroMonitor } from '../src/ui/cielo/stelle-altre';
import { SCALE } from '../src/engine/diretta';
import { riepiloga } from '../src/ui/monitor';
import { film, fine, volte } from './wififinto';

// La biblioteca è un insieme di dati scritti a mano: questi test impediscono
// collegamenti rotti, riferimenti a misure o azioni inesistenti e markup
// lasciato a metà.

const metricIds = new Set(Object.keys(METRICS));
const actionIds = new Set(Object.keys(ACTIONS));
const allTexts = (id: string) => {
  const g = guideById(id)!;
  return [g.title, g.summary, ...g.blocks.flatMap(blockTexts)];
};

describe('biblioteca delle guide', () => {
  it('ha identificativi unici e capitoli validi, ognuno con almeno una guida', () => {
    const ids = GUIDES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CHAPTERS) expect(GUIDES.some((g) => g.chapter === c.id), c.id).toBe(true);
    for (const g of GUIDES) expect(CHAPTERS.some((c) => c.id === g.chapter), g.id).toBe(true);
  });

  it('ha tutti i collegamenti interni verso guide esistenti', () => {
    const broken: string[] = [];
    for (const g of GUIDES) {
      for (const t of allTexts(g.id)) for (const id of linksIn(t)) if (!guideById(id)) broken.push(`${g.id} → ${id}`);
    }
    expect(broken).toEqual([]);
  });

  it('non collega una guida a sé stessa', () => {
    for (const g of GUIDES) for (const t of allTexts(g.id)) expect(linksIn(t), g.id).not.toContain(g.id);
  });

  it('collega solo misure e azioni presenti nella knowledge base', () => {
    for (const g of GUIDES) {
      for (const m of g.metrics ?? []) expect(metricIds.has(m), `${g.id}: metrica ${m}`).toBe(true);
      for (const a of g.actions ?? []) expect(actionIds.has(a), `${g.id}: azione ${a}`).toBe(true);
    }
  });

  it('spiega ogni misura in almeno una guida', () => {
    const covered = new Set(GUIDES.flatMap((g) => g.metrics ?? []));
    expect([...metricIds].filter((m) => !covered.has(m))).toEqual([]);
  });

  it('spiega ogni valore del Wi-Fi in diretta, coi gradini che usa la pagina', () => {
    const testo = allTexts('wifi-in-diretta').join(' ');
    for (const v of fine(film(volte(20, {}))).risposte.flatMap((r) => r.valori)) expect(testo, v.nome).toContain(`**${v.nome}**`);
    // Gli invii ripetuti si vedono solo lì: la loro metrica ha gli stessi gradini.
    const g = SCALE.ripetuti.g.map(([q]) => q), m = METRICS['wifi.retry'];
    expect(m.scale!.map((s) => [s.range, s.severity])).toEqual([[`0-${g[0]} %`, 'ok'], [`${g[0] + 1}-${g[1]} %`, 'warn'], [`oltre ${g[1]} %`, 'crit']]);
    expect(guideById('wifi-in-diretta')!.metrics).toContain('wifi.retry');
  });

  it('non lascia markup aperto', () => {
    for (const g of GUIDES) {
      for (const t of allTexts(g.id)) {
        const left = plainText(t);
        expect(left.includes('**'), `${g.id}: ${t.slice(0, 60)}`).toBe(false);
        expect(left.includes('[['), `${g.id}: ${t.slice(0, 60)}`).toBe(false);
        expect(left.includes(']]'), `${g.id}: ${t.slice(0, 60)}`).toBe(false);
      }
    }
  });

  it('ha tabelle con righe della stessa lunghezza dell\'intestazione', () => {
    for (const g of GUIDES) {
      for (const b of g.blocks) {
        if (b.t !== 'table') continue;
        for (const r of b.rows) expect(r.length, `${g.id}: ${r[0]}`).toBe(b.head.length);
      }
    }
  });

  it('non ha segni di grassetto dove il testo esce com’è, né due colonne con lo stesso nome', () => {
    const crudi = (b: Block) => (b.t === 'h' ? [b.text] : b.t === 'table' ? [b.caption ?? '', ...b.head] : b.t === 'diagram' ? [b.caption] : b.t === 'code' ? [b.caption ?? ''] : b.t === 'note' ? [b.title ?? ''] : []);
    for (const g of GUIDES) {
      for (const t of [g.title, g.summary, ...g.blocks.flatMap(crudi)]) expect(t, g.id).not.toMatch(/\*\*|\[\[|`/);
      for (const b of g.blocks) if (b.t === 'table') expect(new Set(b.head).size, `${g.id}: ${b.head}`).toBe(b.head.length);
    }
    for (const v of GLOSSARY) expect(v.def, v.term).not.toMatch(/\*\*|\[\[|`/);
  });

  it('ha un glossario senza doppioni e con rimandi validi', () => {
    const terms = GLOSSARY.map((t) => fold(t.term));
    expect(new Set(terms).size).toBe(terms.length);
    for (const t of GLOSSARY) if (t.guide) expect(guideById(t.guide), t.term).toBeDefined();
    expect(GLOSSARY.length).toBeGreaterThanOrEqual(100);
  });

  it('copre gli argomenti chiesti per le reti sanitarie', () => {
    for (const id of ['rete-clinica-architettura', 'dispositivi-medicali-in-rete', 'dicom-hl7-pacs', 'wifi-sanitario', 'privacy-normativa-sanita', 'segmentazione']) {
      expect(guideById(id), id).toBeDefined();
    }
  });
});

describe('markup in linea', () => {
  it('riconosce grassetto, codice e collegamenti', () => {
    expect(parseInline('a **b** `c` [[dns]] [[dhcp|il DHCP]] d')).toEqual([
      { t: 'text', s: 'a ' },
      { t: 'b', s: 'b' },
      { t: 'text', s: ' ' },
      { t: 'code', s: 'c' },
      { t: 'text', s: ' ' },
      { t: 'link', id: 'dns', s: guideById('dns')!.title },
      { t: 'text', s: ' ' },
      { t: 'link', id: 'dhcp', s: 'il DHCP' },
      { t: 'text', s: ' d' },
    ]);
  });

  it('lascia intatto il testo senza markup', () => {
    expect(parseInline('solo testo')).toEqual([{ t: 'text', s: 'solo testo' }]);
    expect(plainText('`ipconfig /all` e **169.254**')).toBe('ipconfig /all e 169.254');
  });
});

describe('ricerca', () => {
  it('trova per titolo, ignorando maiuscole e accenti', () => {
    const r = search('qualita servizio');
    expect(r[0]).toMatchObject({ kind: 'guide' });
    expect(r[0].kind === 'guide' && r[0].guide.id).toBe('qos');
  });

  it('trova i protocolli sanitari e le porte', () => {
    const top = (q: string) => search(q).find((h) => h.kind === 'guide');
    expect(top('DICOM')?.kind === 'guide' && top('DICOM')?.guide.id).toBe('dicom-hl7-pacs');
    const port = search('11112');
    expect(port.some((h) => h.kind === 'guide' && h.guide.id === 'dicom-hl7-pacs')).toBe(true);
  });

  it('ignora le parole che non esistono, se le altre trovano qualcosa', () => {
    expect(search('ransomware zzzzzz')[0]).toMatchObject({ kind: 'guide', guide: { id: 'minacce-comuni' } });
    expect(search('zzzzzz')).toEqual([]);
  });

  it('include il glossario', () => {
    const r = search('SNMP');
    expect(r.some((h) => h.kind === 'term' && h.term.term === 'SNMP')).toBe(true);
  });

  it('chi scrive il nome di una voce del glossario la trova tra le prime tre', () => {
    const trova = (q: string, nome: string) => search(q).slice(0, 3).some((h) => h.kind === 'term' && h.term.term === nome);
    const persi = GLOSSARY.filter((t) => !trova(t.term, t.term)).map((t) => t.term);
    // Una su cento può restare quarta, dietro a tre articoli a pari merito.
    expect(persi.length, persi.join(', ')).toBeLessThan(GLOSSARY.length / 100);
    expect(trova('che cos’è un router?', 'Router')).toBe(true);
    // Se la domanda dice altro, il nome da solo non basta.
    expect(trova('il router si riavvia da solo', 'Router')).toBe(false);
  });

  it('restituisce un estratto del testo', () => {
    const r = search('kerberos');
    const g = r.find((h) => h.kind === 'guide');
    expect(g && g.kind === 'guide' && g.snippet && fold(g.snippet).includes('kerberos')).toBe(true);
  });

  it('ignora le ricerche vuote', () => {
    expect(search('  ')).toEqual([]);
  });
});

describe('due test di velocità: del PC e di Internet', () => {
  const texts = (id: string) => allTexts(id).map(plainText);
  const blocksOf = (id: string) => guideById(id)!.blocks;

  it('nessuna frase dice che "i test di velocità non partono": il test di Internet non si ferma', () => {
    // L'agente blocca durante una scansione di Defender o un'analisi dello spazio solo i test della CPU e del disco.
    for (const g of GUIDES) for (const t of allTexts(g.id)) expect(plainText(t), g.id).not.toMatch(/test di velocità non partono/i);
    expect(texts('strumenti-avanzati').join(' ')).toContain('durante una scansione i test del processore e del disco non partono');
    expect(texts('spazio-disco').join(' ')).toContain('i test del processore e del disco non partono');
  });

  it('titoli e intestazioni distinguono i test del PC da quello di Internet', () => {
    const heads = blocksOf('strumenti-avanzati').filter((b) => b.t === 'h').map((b) => (b.t === 'h' ? b.text : ''));
    expect(heads).not.toContain('Test di velocità');
    expect(heads).toContain('Test del processore e del disco');
    expect(guideById('test-velocita')!.title).toMatch(/processore e del disco/);
    expect(guideById('velocita-internet')!.title).toMatch(/di Internet/);
  });

  it('la tabella delle sezioni elenca schermate blu, mappa del Wi-Fi e test di velocità di Internet', () => {
    const table = blocksOf('sezioni-del-programma').find((b) => b.t === 'table');
    const rows = table && table.t === 'table' ? table.rows : [];
    const row = (section: string) => rows.find((r) => r[1] === section)!;
    expect(row('Computer')[3]).toContain('schermate blu');
    expect(row('Computer')[3]).toContain('test del processore e del disco');
    expect(row('Wi-Fi')[3]).toContain('segnale stanza per stanza');
    expect(row('Internet e DNS')[3]).toContain('test di velocità di Internet');
    // Le quattro stelle scritte qui sono quelle che si vedono nella pagina.
    const NOMI = { Computer: 'pc', 'Wi-Fi': 'wifi', 'Rete locale': 'lan', 'Internet e DNS': 'internet', 'Router e sicurezza': 'router', Infrastruttura: 'infra' } as const;
    for (const [sezione, id] of Object.entries(NOMI)) expect(row(sezione)[2], sezione).toBe(STELLE[id].map((x) => x.nome).join(', '));
    const nomi = (q: { stelle: { nome: string }[] }) => q.stelle.map((x) => x.nome).join(', ');
    expect(row('Panoramica')[2]).toBe(nomi(quadroVuoto('overview')));
    expect(row('Monitor')[2]).toBe(nomi(quadroMonitor({ live: false, running: false, samples: [], riepilogo: riepiloga([]) })));
  });

  it('le domande frequenti e la privacy non negano il test di velocità di Internet', () => {
    const faq = blocksOf('domande-frequenti');
    const i = faq.findIndex((b) => b.t === 'h' && b.text === 'Misura la velocità della mia linea Internet?');
    const answer = faq[i + 1];
    expect(answer.t === 'p' && answer.text).toMatch(/^Sì/);
    expect(answer.t === 'p' && linksIn(answer.text)).toContain('velocita-internet');
    const privacy = blocksOf('primi-passi').find((b) => b.t === 'note' && b.title === 'I tuoi dati');
    expect(privacy && privacy.t === 'note' && privacy.text).toContain('M-Lab');
    expect(privacy && privacy.t === 'note' && privacy.text).toContain('indirizzo IP pubblico');
  });
});

describe('inventario tecnico nelle domande frequenti', () => {
  it('le scritture dell\'inventario partono solo da un comando del tecnico, anche dal dialogo d\'avvio e dalla barra', () => {
    const faq = guideById('domande-frequenti')!.blocks;
    const i = faq.findIndex((b) => b.t === 'h' && b.text === 'Polaris modifica qualcosa sul PC o sulla rete?');
    const risposta = faq[i + 1];
    const testoFaqInv = risposta.t === 'p' ? risposta.text : '';
    for (const w of ['solo con un tuo comando', '«OK, salva»', '«Nuova struttura»', '«Aggiorna Excel»']) expect(testoFaqInv, w).toContain(w);
    expect(testoFaqInv).not.toContain('pulsante della pagina Inventario tecnico');
  });
});

describe('disegni nelle guide', () => {
  const diagramBlocks = GUIDES.flatMap((g) => g.blocks.flatMap((b) => (b.t === 'diagram' ? [{ g: g.id, id: b.id, caption: b.caption }] : [])));

  it('ogni disegno ha una didascalia breve', () => {
    for (const d of diagramBlocks) {
      expect(d.caption.trim().length, `${d.g}: ${d.id}`).toBeGreaterThan(30);
      expect(d.caption.length, `${d.g}: ${d.id}`).toBeLessThanOrEqual(320);
    }
  });

  it('non ripete lo stesso disegno in molte guide né due volte nella stessa', () => {
    const byId = new Map<string, string[]>();
    for (const d of diagramBlocks) byId.set(d.id, [...(byId.get(d.id) ?? []), d.g]);
    for (const [id, gs] of byId) {
      expect(gs.length, `${id}: ${gs.join(', ')}`).toBeLessThanOrEqual(2);
      expect(new Set(gs).size, id).toBe(gs.length);
    }
  });
});

describe('mappa della rete e scoperta delle VLAN', () => {
  const text = (id: string) => allTexts(id).map(plainText).join(' ');

  it('le due guide nuove stanno nei capitoli giusti', () => {
    expect(guideById('mappa-della-rete')?.chapter).toBe('uso');
    expect(guideById('scoprire-vlan')?.chapter).toBe('complesse');
  });

  it('la mappa spiega zone, confidenza, indizi, comandi e limiti', () => {
    const t = text('mappa-della-rete');
    for (const w of ['alta', 'media', 'bassa', 'punto interrogativo', 'tratteggiato', 'segnale di stop', 'in rosso', 'IEEE', 'mDNS', 'UPnP', 'NetBIOS', 'TTL', 'MAC casuale', 'BSSID', 'Ctrl', 'due dita', 'Elenco', 'senza scansioni delle porte', 'non quello degli altri dispositivi']) {
      expect(t, w).toContain(w);
    }
  });

  it('la scoperta delle VLAN copre ascolto, ciò che il PC sa, Active Directory, SNMP e i divieti', () => {
    const t = text('scoprire-vlan');
    for (const w of ['LLDP', 'LLDP-MED', 'CDP', 'DTP', 'Spanning Tree', 'non trasmette nulla', 'come amministratore', '121 e 249', 'relay DHCP', 'Siti e servizi', 'SNMPv2c', 'SNMPv3', 'sola lettura', '10.0.0.0/8', 'switch spoofing', 'double tagging', 'VLAN della scheda di rete', 'test di segmentazione', 'Reti e VLAN', 'Ascolta lo switch', 'Leggi Active Directory', 'Leggi via SNMP', 'Usa nel test di segmentazione', 'Inventario accanto a ogni rete', 'numeri di serie', 'sysContact', 'Come Polaris giudica ciò che trova']) {
      expect(t, w).toContain(w);
    }
  });

  it('la scoperta delle VLAN è la guida delle misure e delle azioni sulle reti scoperte', () => {
    const g = guideById('scoprire-vlan')!;
    for (const m of ['infra.seg', 'lan.vlans', 'lan.switchport', 'lan.dtp', 'lan.vlan1', 'lan.stp', 'lan.snmp']) expect(g.metrics, m).toContain(m);
    for (const a of ['plan-segmentation', 'segment-network', 'test-segmentation', 'check-duplex', 'disable-dtp', 'move-off-vlan1', 'stp-root', 'snmp-harden']) expect(g.actions, a).toContain(a);
  });

  it('le guide che descrivono l\'inventario citano gli annunci mDNS e UPnP', () => {
    for (const id of ['inventario-documentazione', 'dispositivi-medicali-in-rete', 'strumenti-avanzati', 'mappa-della-rete']) {
      expect(text(id), id).toMatch(/mDNS e UPnP/);
    }
  });
});

describe('i percorsi di lettura', () => {
  it('sono quattro, da un articolo base in poi, con articoli che esistono e senza doppioni', () => {
    expect(PERCORSI.map((p) => p.id)).toEqual(['zero', 'casa', 'tecnico', 'struttura']);
    for (const p of PERCORSI) {
      expect(new Set(p.guide).size, p.nome).toBe(p.guide.length);
      expect(p.guide.length, p.nome).toBeGreaterThanOrEqual(8);
      for (const id of p.guide) expect(guideById(id), `${p.nome}: ${id}`).toBeDefined();
      expect(guideById(p.guide[0])!.level, p.nome).toBe('base');
    }
  });

  it('l’articolo che li spiega li elenca tutti, nello stesso ordine', () => {
    const g = guideById('percorsi-di-lettura')!;
    expect(guidesOf('uso')[0]).toBe(g);
    const elenchi = g.blocks.filter((b) => b.t === 'list' && b.ordered).map((b) => blockTexts(b).flatMap(linksIn));
    expect(elenchi).toEqual(PERCORSI.map((p) => p.guide));
  });
});

describe('la guida del telefono', () => {
  it('nel piano del PC le guide del telefono vengono dopo le sue, sul telefono prima', () => {
    const sue = guidesOf('uso').filter((g) => g.id.startsWith('telefono-')).map((g) => g.id), azioni = [...new Set(sue.flatMap((id) => guideById(id)!.actions ?? []))];
    expect(azioni.length).toBeGreaterThan(8);
    for (const a of azioni) {
      const pc = guidesForAction(a).map((g) => sue.includes(g.id)), tel = guidesForAction(a, true).map((g) => sue.includes(g.id));
      expect(pc, a).toEqual([...pc].sort((x, y) => Number(x) - Number(y)));
      expect(tel[0], a).toBe(true);
      expect(tel.length, a).toBe(pc.length);
    }
  });

  it('sul telefono avvisa in cima alle guide che spiegano Polaris sul PC, e solo a quelle', () => {
    expect(GUIDES.filter(parlaDelPC).map((g) => g.id)).toEqual(['primi-passi', 'sezioni-del-programma', 'mappa-della-rete', 'piano-esportazioni', 'strumenti-avanzati', 'riga-di-comando', 'domande-frequenti', 'trasferimento-copia', 'trasferimento-ritorno', 'trasferimento-mega', 'wifi-stanza-per-stanza']);
  });

  const text = (id: string) => guideById(id)!.blocks.flatMap(blockTexts).join('\n');

  it('ogni protezione che fa abbassare la fa anche rimettere com’era', () => {
    const t = text('telefono-installare');
    for (const re of [/rispegnere \*\*Installa app sconosciute/, /Blocco automatico: spegnilo, installa e riaccendilo/, /spegnila, installa e riaccendila/, /spegni \*\*Debug USB\*\* e le \*\*Opzioni sviluppatore/, /per \*\*tutte\*\* le app.*meglio \*\*sette giorni.*torna indietro spegnendo/]) expect(t).toMatch(re);
  });

  it('dice che cosa resta chiudendo l’app, e i ping giusti', () => {
    const t = text('telefono-wifi');
    expect(t).toMatch(/stanze misurate restano sul telefono/);
    expect(t).toMatch(/ultima analisi invece si perde/);
    expect(t).toMatch(/ogni quattro metri circa/);
    // L'analisi del telefono manda un ping ogni 100 ms, il test di velocità ogni 250: non sono le stesse sonde.
    expect(METRICS['net.bufferbloat@telefono'].what).toMatch(/Le sonde sono ping verso 1\.1\.1\.1 ogni 250 ms/);
    expect(METRICS['net.bufferbloat'].what).toMatch(/le stesse dell'analisi/);
  });
});
