import { describe, expect, it } from 'vitest';
import { cerca, paroleDi, prepara } from '../src/guides/cerca';
import type { Voce } from '../src/guides/cerca';
import { fold, search, vociGuida } from '../src/guides';

// La ricerca della Guida con parole tue: chi cerca non conosce i termini della guida, sbaglia tasti e scrive frasi intere.

/** Domande come le scrive la gente, con gli articoli che rispondono: uno di loro sta tra i primi tre risultati, glossario compreso. */
const DOMANDE: [string, ...string[]][] = [
  ['da dove inizio a leggere', 'percorsi-di-lettura'],
  ['polaris cambia qualcosa sul mio pc?', 'domande-frequenti'],
  ['come metto l’app sul samsung', 'telefono-installare'],
  ['perché l’app vuole la posizione', 'telefono-posizione'],
  ['vedere con il telefono chi è attaccato al wifi', 'telefono-apparecchi', 'mappa-della-rete'],
  ['quanti mega ci vogliono per un giga', 'bit-byte-unita'],
  ['nel foglio ci sono lettere strane al posto degli accenti', 'binario-esadecimale'],
  ['come faccio la foto dello schermo', 'muoversi-in-windows'],
  ['ho cancellato un file per sbaglio', 'file-cartelle-estensioni'],
  ['non trovo più un documento', 'cercare-e-ordinare'],
  ['come si toglie un programma', 'programmi-e-licenze'],
  ['perché le foto pesano tanto', 'immagini-audio-video'],
  ['meglio spegnere o sospendere', 'parole-che-confondono', 'energia-e-smaltimento'],
  ['le scritte sono troppo piccole', 'benessere-accessibilita'],
  ['dove butto il vecchio pc', 'energia-e-smaltimento'],
  ['che differenza c’è tra ssd e hdd', 'dischi-hdd-ssd'],
  ['come capisco se il disco sta morendo', 'salute-dischi-smart'],
  ['cosa posso cancellare per fare spazio', 'spazio-disco'],
  ['quanta ram mi serve', 'memoria-processore'],
  ['quanti gradi fa il processore', 'sensori', 'batteria-alimentazione'],
  ['cosa parte da solo quando accendo', 'avvio-automatico', 'avvio-processi'],
  ['posso mettere windows 11 su questo pc', 'requisiti-windows-11'],
  ['ho preso un virus', 'antivirus-defender'],
  ['il pc si spegne da solo', 'registro-eventi'],
  ['schermo blu', 'minidump-schermate-blu', 'registro-eventi'],
  ['il pc non vede la chiavetta', 'dispositivi-driver'],
  ['ci mette tanto ad accendersi', 'avvio-affidabilita', 'avvio-processi'],
  ['gli aggiornamenti danno errore', 'manutenzione-windows'],
  ['la stampante non stampa', 'stampanti', 'stampa-di-rete'],
  ['il portatile scotta', 'batteria-alimentazione', 'sensori'],
  ['il computer ci mette una vita', 'pc-lento-metodo'],
  ['copiare tutto su una chiavetta', 'trasferimento-copia'],
  ['ho il computer nuovo come ci rimetto i file', 'trasferimento-ritorno'],
  ['il pc ha preso 169.254', 'dhcp', 'indirizzi-ip-subnet'],
  ['i siti non si aprono', 'dns', 'problemi-tipici'],
  ['aprire le porte sul router', 'gateway-routing-nat'],
  ['le videochiamate vanno a scatti', 'latenza-perdite-jitter-banda', 'problemi-tipici'],
  ['meglio 2,4 o 5 ghz', 'wifi-bande-canali'],
  ['i vicini mi rubano il wifi', 'wifi-sicurezza'],
  ['il telefono non cambia antenna quando mi sposto', 'wifi-roaming'],
  ['mesh o ripetitore', 'wifi-multi-ap', 'telefono-wifi'],
  ['il microonde disturba il wifi', 'wifi-interferenze'],
  ['in camera il wifi non arriva', 'wifi-stanza-per-stanza', 'telefono-wifi', 'wifi-progettazione'],
  ['che cavo di rete compro', 'ethernet-cavi'],
  ['ho collegato un cavo e si è bloccata tutta la rete', 'stp-loop-lacp'],
  ['alimentare la telecamera con il cavo di rete', 'poe'],
  ['lavorare da casa sui file dell’ufficio', 'vpn-accesso-remoto'],
  ['al telefono si sente a scatti', 'voip-telefonia'],
  ['separare la rete degli ospiti da quella dell’ufficio', 'segmentazione', 'wifi-sicurezza'],
  ['il browser dice che il sito non è sicuro', 'certificati-servizi-interni'],
  ['mi è arrivata una mail strana', 'minacce-comuni'],
  ['ogni quanto faccio il backup', 'backup-continuita'],
  ['le lastre non arrivano al pacs', 'dicom-hl7-pacs', 'problemi-tipici'],
  ['tenere l’elenco dei pc dell’ufficio', 'inventario-documentazione'],
  ['perché cade il wifi', 'problemi-tipici', 'wifi-roaming', 'wifi-interferenze'],
  ['connesso ma senza internet', 'problemi-tipici'],
  ['pago per 1000 mega e ne arrivano 100', 'velocita-internet'],
  ['mi hanno bloccato i file e vogliono bitcoin', 'minacce-comuni'],
];

const articoli = (q: string, quanti = 3) => search(q).slice(0, quanti).map((h) => (h.kind === 'guide' ? h.guide.id : `«${h.term.term}»`));
const voce = (titolo: string, testo = '', parole = '', riassunto = ''): Voce<string> => ({ cosa: titolo, titolo, parole, riassunto, testo: [testo] });
const titoli = (q: string, voci: Voce<string>[]) => cerca(q, voci).map((x) => x.cosa);

describe('domande con parole tue', () => {
  it.each(DOMANDE)('%s', (domanda, ...giusti) => {
    const primi = articoli(domanda);
    expect(primi.some((id) => giusti.includes(id)), primi.join(', ')).toBe(true);
  });
});

describe('sigle, numeri e parole tecniche', () => {
  it('si trovano esatte, anche con punti e trattini', () => {
    const primo: [string, string][] = [
      ['DNS', 'dns'], ['802.1X', 'wifi-sicurezza'], ['PACS', 'dicom-hl7-pacs'], ['porta 11112', 'dicom-hl7-pacs'], ['IPv6', 'ipv6'], ['PoE', 'poe'], ['0x80070005', 'binario-esadecimale'], ['TCP/IP', 'come-funziona-una-rete'], ['NIS2', 'privacy-normativa-sanita'], ['802.11r', 'wifi-roaming'],
    ];
    for (const [q, id] of primo) expect(search(q).find((h) => h.kind === 'guide'), q).toMatchObject({ guide: { id } });
    expect(articoli('-67 dBm')).toContain('wifi-segnale-snr');
    expect(articoli('2.4 ghz')).toEqual(articoli('2,4 GHz'));
  });

  it('«wi-fi», «wifi» e «wi fi» sono la stessa parola, e così «email» e «mail»', () => {
    const uno = articoli('wifi lento', 10);
    expect(uno.length).toBeGreaterThan(3);
    for (const q of ['wi-fi lento', 'wi fi lento', 'Wi‑Fi lento', 'WIFI LENTO']) expect(articoli(q, 10), q).toEqual(uno);
    for (const q of ['email', 'e-mail', 'E‑mail']) expect(paroleDi(q), q).toEqual(paroleDi('mail'));
  });

  it('il numero attaccato all’unità di misura o al nome vale come staccato', () => {
    for (const [a, b] of [['5ghz', '5 GHz'], ['2.4ghz o 5ghz', '2,4 GHz o 5 GHz'], ['-67dbm', '-67 dBm'], ['8gb di ram', '8 GB di RAM'], ['posso mettere windows11', 'posso mettere Windows 11'], ['win10', 'windows 10'], ['win 11', 'windows 11'], ['wifi6', 'Wi-Fi 6'], ['wi-fi6', 'Wi-Fi 6'], ['usb3', 'USB 3'], ['cat6', 'Cat 6'], ['tpm2.0', 'TPM 2.0']]) {
      expect(articoli(a, 10), a).toEqual(articoli(b, 10));
      expect(articoli(a), a).toHaveLength(3);
    }
  });

  it('due parole unite da una barra, una virgola o un punto sono due parole', () => {
    for (const [a, b] of [['acceso/spento', 'acceso spento'], ['pc/telefono', 'pc telefono'], ['il pc è lento,la ventola gira', 'il pc è lento, la ventola gira'], ['windows.old', 'windows old']]) {
      expect(articoli(a, 10), a).toEqual(articoli(b, 10));
      expect(articoli(a), a).not.toEqual([]);
      expect(paroleDi(a), a).toEqual(paroleDi(b));
    }
  });

  it('un numero con i punti vale intero, e se la guida non ce l’ha valgono le sue parti', () => {
    const voci = [voce('Uno', 'apri 192.168.1.1'), voce('Due', 'apri 192.168.0.1'), voce('Tre', 'niente')];
    expect(titoli('192.168.1.1', voci)).toEqual(['Uno']);
    for (const q of ['168', '192.168.7.7']) expect(titoli(q, voci), q).toEqual(['Uno', 'Due']);
  });

  it('una sigla non è l’inizio di un’altra parola, né la radice di una parola corta', () => {
    const voci = [voce('Memoria', 'Quanta RAM serve'), voce('Cavi', 'Il rame porta il segnale'), voce('Programmi', 'Il programma e i rami')];
    expect(titoli('ram', voci)).toEqual(['Memoria']);
    expect(titoli('rame', voci)).toEqual(['Cavi', 'Programmi']);
    expect(titoli('file', [voce('File'), voce('Fili', 'Il filo e i fili')])).toEqual(['File']);
  });
});

describe('la stessa parola con un altro finale', () => {
  it.each([
    ['stampante', 'stampanti'], ['lento', 'lenta', 'lenti', 'lentissimo', 'lentezza', 'lentamente'], ['spegne', 'spegnersi', 'spegnere', 'spegnimento'], ['cavo', 'cavi'], ['rete', 'reti'], ['disco', 'dischi'],
    ['aggiornare', 'aggiornamenti', 'aggiornato', 'aggiorna'], ['cade', 'cadono', 'cadere'], ['telefono', 'telefoni'], ['lontano', 'lontana'], ['collegare', 'collegato', 'collegamento', 'collegarsi', 'collega'],
    ['schermo', 'schermi'], ['comando', 'comandi'], ['veloce', 'velocità', 'velocemente'], ['vecchio', 'vecchia', 'vecchi'], ['lettera', 'lettere'], ['batteria', 'batterie'], ['spazio', 'spazi'], ['trasferire', 'trasferimento', 'trasferisco'], ['tastiera', 'tastiere'],
  ])('%s, %s', (...forme) => {
    for (const f of forme) expect(paroleDi(f), f).toEqual(paroleDi(forme[0]));
  });

  it('parole diverse restano diverse', () => {
    for (const [a, b] of [['file', 'filo'], ['ram', 'rame'], ['salute', 'sala'], ['interno', 'internet'], ['posta', 'porta'], ['chiave', 'chiavetta'], ['log', 'logo']]) expect(paroleDi(a), `${a} ${b}`).not.toEqual(paroleDi(b));
  });
});

describe('come si ordinano i risultati', () => {
  it('le parole che non esistono si ignorano, se le altre trovano qualcosa', () => {
    expect(articoli('ransomware zzzzzz', 1)).toEqual(articoli('ransomware', 1));
    expect(search('zzzzzz')).toEqual([]);
  });

  it('niente domanda, niente risposta: vuoto, solo parole vuote, solo segni', () => {
    for (const q of ['', '   ', '\n\t', 'il', 'come mi', 'perché non?', 'che cosa è', '?!', '...', '-', '💥', '(((', '\\', '[', '*', '|', '||']) expect(search(q), JSON.stringify(q)).toEqual([]);
  });

  it('titolo, poi parole chiave, poi riassunto, poi testo', () => {
    const voci = [voce('A', 'il gatto dorme'), voce('B', '', '', 'il gatto dorme'), voce('C', '', 'gatto'), voce('Gatto'), voce('D', 'il cane'), voce('E', 'il cane'), voce('F', 'il cane')];
    expect(titoli('gatti', voci)).toEqual(['Gatto', 'C', 'B', 'A']);
  });

  it('chi ha più parole della domanda sta sopra, e le parole rare contano di più', () => {
    const voci = [voce('Uno', 'router e stampante'), voce('Due', 'router'), voce('Tre', 'stampante'), voce('Quattro', 'router'), voce('Cinque', 'router')];
    expect(titoli('router stampante', voci).slice(0, 2)).toEqual(['Uno', 'Tre']);
  });

  it('i risultati deboli si tolgono, e il numero chiesto non si supera', () => {
    const forte = voce('Stampante bloccata', 'La stampante bloccata nella coda', 'stampante, coda', 'Stampante e coda');
    const voci = [forte, voce('Altro', 'una coda'), ...Array.from({ length: 30 }, (_, i) => voce(`Vuoto ${i}`, 'niente'))];
    expect(titoli('stampante bloccata in coda', voci)).toEqual(['Stampante bloccata']);
    expect(search('rete', 5)).toHaveLength(5);
  });

  it('un errore di battitura si perdona: una lettera sbagliata, in meno, in più o due scambiate', () => {
    for (const q of ['stampamte', 'stampnte', 'stamppante', 'stapmante', 'dtampante']) expect(articoli(q), q).toEqual(articoli('stampante'));
    // Non sulle parole corte, non su quelle che ci sono, non con due errori.
    expect(titoli('reto', [voce('Rete')])).toEqual(['Rete']);
    expect(titoli('dnz', [voce('DNS')])).toEqual([]);
    expect(titoli('porta', [voce('Posta'), voce('Porta')])).toEqual(['Porta']);
    expect(titoli('strmpamte', [voce('Stampante')])).toEqual([]);
    // In una parola corta la prima lettera è giusta. Tra due che ci somigliano vince la più usata.
    expect(titoli('conto', [voce('Sconto')])).toEqual([]);
    expect(titoli('fastello', [voce('Pastello'), voce('Castello'), voce('Castelli')])).toEqual(['Castello', 'Castelli']);
  });

  it('mentre si scrive basta l’inizio di una parola', () => {
    for (const q of ['rout', 'firew', 'ethern', 'segmentaz', 'aggiornam', 'il wifi cad']) expect(search(q).length, q).toBeGreaterThan(0);
    expect(articoli('segmentaz')).toContain('segmentazione');
    expect(articoli('ethern', 1)).toEqual(['ethernet-cavi']);
    // «firew» è l'inizio di firewall, non firmware scritto male.
    expect(articoli('firew', 1)).toEqual(['firewall']);
    // Se la parola c'è vale lei, non quelle che cominciano così.
    expect(titoli('ram', [voce('RAM'), voce('Ramificazioni')])).toEqual(['RAM']);
  });

  it('maiuscole e accenti non contano', () => {
    expect(articoli('QUALITÀ DEL SERVIZIO', 5)).toEqual(articoli('qualita del servizio', 5));
    expect(articoli('PERCHÉ È LENTO?', 5)).toEqual(articoli('perche e lento', 5));
  });
});

describe('estratto e parole da evidenziare', () => {
  it('l’estratto è il pezzo di testo che ha più parole della domanda, con le parole scritte com’erano', () => {
    const v: Voce<string> = { cosa: 'x', titolo: 'X', testo: ['Qui si parla di stampanti.', 'La stampante è bloccata: svuota la coda di stampa.', 'Una coda.'] };
    expect(cerca('coda stampante bloccata', [v])[0].estratto).toBe('La stampante è bloccata: svuota la coda di stampa.');
    const lungo = cerca('kerberos', [{ ...v, testo: [`${'parola '.repeat(60)}il protocollo Kerberos ${'parola '.repeat(60)}`] }])[0].estratto!;
    expect(lungo).toMatch(/^…parola .*Kerberos.* parola…$/);
    expect(lungo.length).toBeLessThan(200);
    expect(cerca('cestino', [{ ...v, testo: [`Sta in C:\\${'cartella\\'.repeat(9)}Cestino, che non si vede.`] }])[0].estratto).toBe('…Cestino, che non si vede.');
  });

  it('una frase dice più di un titoletto o di una casella di tabella', () => {
    const testo = ['Il processore', 'Processore', 'Il processore esegue le istruzioni dei programmi, una dopo l’altra.'];
    expect(cerca('processore', [{ cosa: 'x', titolo: 'X', testo }])[0].estratto).toBe(testo[2]);
    expect(cerca('processore', [{ cosa: 'x', titolo: 'X', testo: ['Il processore', 'Altro'] }])[0].estratto).toBe('Il processore');
  });

  it('se la parola è solo nel titolo non c’è estratto', () => {
    expect(cerca('gatto', [voce('Gatto', 'il cane')])[0].estratto).toBeUndefined();
  });

  it('le parole della domanda: senza quelle vuote, semplificate e senza doppioni', () => {
    expect(paroleDi('Che cosa sono la stampante, le stampanti e il DNS?')).toEqual([...paroleDi('stampante'), 'dns']);
    expect(paroleDi('come mi')).toEqual([]);
    expect(paroleDi('ciao, scusate, xke il dns? grazie')).toEqual(['dns']);
  });

  it('i modi di dire diventano le parole della guida', () => {
    const detti = [
      ['il notebook', 'pc'], ['lo smartphone', 'telefono'], ['la scatoletta di internet', 'router'], ['un extender', 'mesh'], ['l’antenna', 'point'], ['la pennetta', 'usb'], ['l’hard disk', 'hdd'], ['il cervello', 'cpu'],
      ['senza fili', 'wifi'], ['il filo', 'cavo'], ['la tesina', 'documento'], ['la posta', 'mail'], ['in cucina', 'stanza'], ['al piano di sotto', 'stanza'], ['ci mette una vita', 'lento'], ['una lumaca', 'lento'],
      ['si è piantato', 'bloccato'], ['lo schermo blu', 'minidump'], ['prende male', 'segnale'], ['non trovo', 'sparito'], ['sapere dove mi trovo', 'posizione'], ['portare via', 'trasferimento'], ['si accende', 'avvio'],
      ['tolgo', 'disinstallare'], ['connesso', 'collegato'], ['non va', 'guasto'],
    ];
    for (const [detto, guida] of detti) expect(paroleDi(detto), detto).toEqual(expect.arrayContaining(paroleDi(guida)));
  });

  it('«ad» davanti a una vocale non è Active Directory, «AD» sì', () => {
    expect(paroleDi('ci mette una vita ad accendersi')).not.toContain('ad');
    expect(paroleDi('NON RIESCO AD ACCENDERLO')).toEqual(paroleDi('non riesco ad accenderlo'));
    for (const x of ['AD', 'dominio AD', 'active directory']) expect(articoli(x, 2), x).toContain('servizi-directory');
  });

  it('«cade» vuol dire «si disconnette»: la prima risposta parla di Wi-Fi, non di telefonate', () => {
    const [h] = search('Perché cade il Wi-Fi?');
    expect(h).toMatchObject({ kind: 'guide', guide: { id: 'problemi-tipici' }, snippet: expect.stringMatching(/Wi-Fi si disconnette/) });
  });

  it('chi chiede solo che cos’è trova l’articolo che lo spiega', () => {
    expect(articoli('cos’è il wifi')[0]).toBe('wifi-come-funziona');
    expect(articoli('Come si collega il computer a internet?')).toContain('connettivita-internet');
  });

  it('«non mi va» è un guasto come «non va»', () => {
    expect(articoli('Perché non mi va internet sul computer?')).toContain('problemi-tipici');
  });

  it('e non rubano le domande che parlano d’altro', () => {
    expect(articoli('il pc non prende l’indirizzo ip', 1)).toEqual(['dhcp']);
    expect(articoli('che vuol dire la stella azzurra', 1)).toEqual(['primi-passi']);
    expect(articoli('attacco informatico')).not.toContain('wifi-roaming');
    expect(articoli('dove metto l’antenna', 1)).toEqual(['wifi-progettazione']);
    expect(articoli('ripetitore')).not.toContain('protezione-dati-accessi');
    expect(articoli('come entro nel modem', 1)).toEqual(['gateway-routing-nat']);
    expect(articoli('gli accenti si vedono male', 1)).toEqual(['binario-esadecimale']);
    expect(articoli('come faccio a sapere dove sono salvati i documenti', 1)).toEqual(['cercare-e-ordinare']);
    expect(articoli('sapere dove sono gli access point')).not.toContain('telefono-posizione');
    expect(articoli('perché polaris vuole sapere dove sono?', 1)).toEqual(['telefono-posizione']);
  });
});

describe('robustezza e tempo', () => {
  it('non si rompe con testi strani o lunghissimi', () => {
    for (const q of ['<script>alert(1)</script>', 'c++', '100%', '$& $1', 'constructor', '__proto__ toString', '\u0000', '\ud800', 'ＷｉＦｉ', 'a'.repeat(100000), '(a+)+$ '.repeat(500)]) expect(() => search(q), q.slice(0, 20)).not.toThrow();
    const t = performance.now();
    search('la stampante del reparto non stampa e il wifi cade '.repeat(400));
    search(Array.from({ length: 4000 }, (_, i) => `parolaccia${i.toString(36)}x`).join(' '));
    expect(performance.now() - t).toBeLessThan(400);
  });

  it('l’indice si prepara una volta sola per elenco', () => {
    let letture = 0;
    const voci: Voce<string>[] = [{ cosa: 'a', titolo: 'Router', get testo() { letture++; return ['il router di casa']; } }];
    cerca('router', voci);
    const prima = letture;
    for (let i = 0; i < 5; i++) expect(cerca('router', voci)).toHaveLength(1);
    // L'estratto rilegge il testo, l'indice no: una lettura per ricerca al massimo.
    expect(letture - prima).toBeLessThanOrEqual(5);
  });

  it('l’indice si prepara a pezzetti senza fermare la pagina, e una ricerca a metà lo finisce', () => {
    const intero = [...vociGuida()], pezzi = [...vociGuida()], meta = [...vociGuida()], frasi = ['perché cade il wifi', 'il pc è lento', 'dhcp', '802.1x'];
    let volte = 1, lungo = 0;
    for (let fine = false; !fine; volte++) {
      const t = performance.now();
      fine = prepara(pezzi, 2);
      lungo = Math.max(lungo, performance.now() - t);
    }
    expect(volte).toBeGreaterThan(5);
    expect(lungo).toBeLessThan(40);
    expect(prepara(pezzi, 0)).toBe(true);
    expect(prepara(meta, 2)).toBe(false);
    for (const x of frasi) {
      const giusto = JSON.stringify(cerca(x, intero));
      expect(JSON.stringify(cerca(x, pezzi))).toBe(giusto);
      expect(JSON.stringify(cerca(x, meta))).toBe(giusto);
    }
  });

  it('una ricerca dura meno di 15 millesimi di secondo', () => {
    search('prepara l’indice');
    const t = performance.now();
    for (const [q] of DOMANDE) search(q);
    expect((performance.now() - t) / DOMANDE.length).toBeLessThan(15);
  });

  it('l’estratto dei risultati veri contiene una parola cercata', () => {
    const h = search('kerberos').find((x) => x.kind === 'guide');
    expect(h?.kind === 'guide' && fold(h.snippet ?? '')).toContain('kerberos');
  });
});
