import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leggi, momento, racconta, SENZA_GATEWAY, type Campione, type GiudizioVivo, type LetturaWifi, type MomentoVivo, type Passo, type ValoreVivo } from '../src/engine/diretta';
import { film, fine, MIA, rete, scorri, sicura, T0, volte } from './wififinto';

const PESO: Record<GiudizioVivo, number> = { niente: 0, ok: 1, info: 2, attenzione: 3, problema: 4 };
const male = (t: GiudizioVivo) => PESO[t] > 2;

// ---- Dal campione alla frase: i casi dell'anteprima approvata ----------------------------------------------------------------------
const BUONA: Campione = { collegato: true, rssi: -53, rx: 650, tx: 585, risposta: 3, varia: 1, persi: 0, ripetuti: 4, banda: '5', canale: 36, largo: 80, vicini: [], occupato: 14, dispositivi: 9, sicurezza: sicura('wpa2'), ap: 'AP A', no: {} };
const CINQUE = [rete('a', 6, -58), rete('b', 6, -63), rete('c', 7, -69), rete('d', 4, -72)];
const DUE4 = { banda: '2.4', canale: 6, largo: 20 } as const;
const si = (rssi = -53): Passo => ({ collegato: true, rssi }), giu: Passo = { collegato: false, rssi: -53 };
const di = (x: Partial<Campione> = {}, storia: Passo[] = [si(x.rssi)]) => racconta({ ...BUONA, ...x }, storia);

describe('la frase', () => {
  it.each<[string, ReturnType<typeof di>, string]>([
    ['tutto bene', di(), 'bene'],
    ['due reti forti, canale tranquillo', di({ ...DUE4, vicini: CINQUE.slice(0, 2), rx: 172 }), 'bene'],
    ['cinque reti ma parlano poco', di({ ...DUE4, vicini: CINQUE, rx: 172 }), 'bene'],
    ['cinque reti, occupazione non dichiarata', di({ ...DUE4, vicini: CINQUE, occupato: undefined, rx: 172 }), 'affollato'],
    ['canale pieno senza vicini forti', di({ occupato: 78 }), 'affollato'],
    ['Casa: -71 dBm e canale al 62 %', di({ ...DUE4, rssi: -71, occupato: 62, vicini: CINQUE, rx: 144 }), 'affollato'],
    ['Clinica: -76 dBm e un altro a -58', di({ rssi: -76, migliore: -58, piu: 18, occupato: 38 }), 'lontano'],
    ['un altro a -58, ma all’ultima ricerca questo arrivava uguale', di({ rssi: -76, migliore: -58, piu: 2 }), 'debole'],
    ['un altro più forte all’ultima ricerca, ma adesso no', di({ rssi: -70, migliore: -64, piu: 18 }), 'debole'],
    ['sopra -67 un access point più forte non conta', di({ rssi: -62, migliore: -48, piu: 14 }), 'bene'],
    ['segnale debole', di({ rssi: -78 }), 'debole'],
    ['sufficiente, ma si perde molto', di({ rssi: -70, persi: 8 }), 'debole'],
    ['si perde senza motivo', di({ persi: 8 }), 'persi'],
    ['il router ha smesso di rispondere', di({ persi: 100 }), 'muto'],
    ['il router ha smesso di rispondere e il segnale è debole', di({ persi: 100, rssi: -84 }), 'muto'],
    ['invii ripetuti al 15 %', di({ ripetuti: 15 }), 'ripetuti'],
    ['a singhiozzo', di({ varia: 18 }), 'varia'],
    ['router lento ma non perde niente', di({ risposta: 45 }), 'bene'],
    ['40 Mbit/s con segnale buono, 5 GHz', di({ rx: 40 }), 'velocita'],
    ['40 Mbit/s con segnale buono, 2,4 GHz', di({ rx: 40, ...DUE4, canale: 1 }), 'velocita'],
    ['rumore un po’ alto (sensore)', di({ rumore: -88, rssi: -50 }), 'rumore'],
    ['disturbo (sensore)', di({ rumore: -77, rssi: -62 }), 'rumore'],
    ['si perde e il rumore è un po’ alto (sensore)', di({ rumore: -88, persi: 3 }), 'persi'],
    ['rete aperta', di({ sicurezza: sicura('open') }), 'protezione'],
    ['WEP', di({ sicurezza: sicura('wep') }), 'protezione'],
    ['TKIP', di({ sicurezza: sicura('wpa2', 'capable', ['TKIP', 'CCMP']) }), 'protezione'],
    ['PMF assente', di({ sicurezza: sicura('wpa2', 'disabled') }), 'protezione'],
    ['rete aperta e segnale debole: prima il segnale', di({ sicurezza: sicura('open'), rssi: -78 }), 'debole'],
    ['mai collegato', di({ collegato: false }, [giu]), 'spento'],
    ['tre letture senza collegamento', di({ collegato: false }, [si(), giu, giu, giu]), 'giu'],
    ['caduta per distanza', di({ collegato: false, rssi: -84 }, [si(-84), giu, giu, giu]), 'giu'],
    ['staccato da un minuto e più', di({ collegato: false }, [si(), ...Array<Passo>(61).fill(giu)]), 'spento'],
    ['tornato', di({}, [si(), giu, giu, giu, si(), si()]), 'tornato'],
    ['tornato dopo un attimo, lo dice Windows', di({}, [si(), { ...si(), attimo: true }, si()]), 'tornato'],
    ['due cadute', di({ collegato: false }, [si(), giu, giu, giu, si(), si(), giu, giu, giu]), 'cade'],
    ['due cadute corte, le dice Windows', di({}, [si(), { ...si(), attimo: true }, si(), { ...si(), attimo: true }]), 'cade'],
    ['due cadute per distanza', di({ collegato: false, rssi: -83 }, [si(-84), giu, giu, giu, si(-83), giu, giu, giu]), 'cade'],
    ['cambio di banda', di({}, [si(), { ...si(), passaggio: { banda: ['5', '2.4'] } }]), 'passaggio'],
    ['cambio di banda al contrario', di({}, [si(), { ...si(), passaggio: { banda: ['2.4', '5'] } }]), 'passaggio'],
    ['cambio di access point', di({}, [si(-74), { ...si(-56), passaggio: { da: 'AP A', a: 'AP B', db: 18 } }]), 'passaggio'],
    ['attacco (sensore)', di({ ordini: 180, rumore: -95 }), 'attacco'],
    ['appena partita', di({ persi: undefined, risposta: undefined, varia: undefined, no: { persi: 'la misura è appena partita' } }), 'ascolto'],
    ['appena partita, ma il segnale è già debole', di({ rssi: -78, persi: undefined, risposta: undefined, varia: undefined, no: { persi: 'la misura è appena partita' } }), 'debole'],
    ['il router non si fa misurare', di({ persi: undefined, risposta: undefined, varia: undefined, no: { persi: 'il router non risponde ai ping' } }), 'parziale'],
    ['le reti si stanno ancora cercando', di({ vicini: undefined, occupato: undefined, no: { reti: 'sto cercando le reti' } }), 'ascolto'],
    ['la protezione non si legge', di({ sicurezza: undefined }), 'parziale'],
    ['la protezione non si riconosce', di({ sicurezza: sicura('unknown') }), 'parziale'],
    ['collegato senza un router', di({ persi: undefined, risposta: undefined, varia: undefined, senza: true, no: { persi: SENZA_GATEWAY } }), 'senza'],
    ['senza un router, ma il segnale quasi non arriva', di({ rssi: -84, persi: undefined, risposta: undefined, varia: undefined, senza: true, no: { persi: SENZA_GATEWAY } }), 'debole'],
  ])('%s', (_nome, r, id) => {
    expect(r.id).toBe(id);
    expect([r.frase, r.perche, r.fare].every((t) => /[.!]$/.test(t))).toBe(true);
  });

  it('un router che tace è la notizia, e la causa che si vede sta nel perché', () => {
    expect(di({ persi: 100, rssi: -84 })).toMatchObject({ tono: 'problema', frase: 'Il router ha smesso di rispondere.', perche: 'Il segnale è molto debole: −84 dBm.' });
    expect(di({ persi: 100, rssi: -84 }).fare).toBe(di({ rssi: -84 }).fare);
    expect(di({ persi: 100 }).perche).toMatch(/^Il segnale è buono e il canale scorre/);
  });

  it('dà la colpa alla distanza solo quando il segnale era basso', () => {
    expect(di({ collegato: false, rssi: -84 }, [si(-84), giu, giu, giu]).perche).toContain('−84 dBm');
    expect(di({ collegato: false }, [si(), giu, giu, giu]).perche).toContain('non è la distanza');
  });

  it('di ogni caduta conta il segnale che c’era prima, non quello di adesso', () => {
    const male3 = (rssi: number): Passo[] => volte(3, { collegato: false, rssi }), attimo = (rssi: number): Passo => ({ collegato: true, rssi, attimo: true });
    const lontano = di({}, [si(-84), si(-84), ...male3(-84), si(-83), ...male3(-83), ...volte(6, si(-55))]);
    expect(lontano).toMatchObject({ id: 'cade', perche: 'Il segnale era sceso a −83 dBm: qui il Wi-Fi arriva troppo debole.', fare: 'Avvicina l’access point, o aggiungine uno.' });
    const vicino = di({ rssi: -84 }, [si(-55), ...male3(-55), si(-55), ...male3(-55), ...volte(6, si(-84))]);
    expect(vicino.perche).toBe('Il segnale era ottimo: non è la distanza. Chi ha chiuso, da qui non si vede.');
    // Una volta lontano e una vicino: la distanza da sola non basta.
    const misto = di({}, [si(-84), ...male3(-84), si(-55), attimo(-60), si(-60)]);
    expect(misto.perche).toBe('Prima delle cadute il segnale era tra −84 e −55 dBm: la distanza da sola non le spiega.');
    // Un attimo solo: vale il segnale di prima, non quello con cui è tornato.
    expect(di({}, [si(-80), si(-80), attimo(-60), si(-60)])).toMatchObject({ id: 'tornato', perche: 'Il segnale era sceso a −80 dBm.' });
  });

  it('nel cambio parla solo di quello che ha misurato', () => {
    const cambio = (db: number, ritardo?: 'persa' | 'tardi') => di({}, [si(), { ...si(), passaggio: { da: 'AP A', a: 'AP B', db, ritardo } }]).perche;
    expect(cambio(18, 'tardi')).toBe('Qui arriva più forte di 18 dB. Nel cambio il router ha risposto in ritardo per un attimo.');
    expect(cambio(18, 'persa')).toContain('si è persa qualche risposta');
    expect(cambio(18)).toBe('Qui arriva più forte di 18 dB.');
    expect(cambio(-6)).toContain('più debole di 6 dB');
    expect(cambio(1)).toContain('forte uguale');
  });

  it('non dice «libero» se non ha visto le reti', () => {
    const r = di({ vicini: undefined, occupato: undefined, no: { reti: 'l’ultima ricerca delle reti è di 3 minuti fa' } });
    expect(r).toMatchObject({ id: 'parziale', tono: 'info', frase: 'Quello che si misura va bene.', perche: 'Il segnale arriva forte. Il canale non si giudica: l’ultima ricerca delle reti è di 3 minuti fa.', fare: 'Tocca «Cerca le reti» per riprovare.' });
  });

  it('dice «va tutto bene» solo se ha misurato tutto, e di quello che manca dice perché', () => {
    const senzaRouter = { persi: undefined, risposta: undefined, varia: undefined };
    const zitto = di({ ...senzaRouter, no: { persi: 'il router non risponde ai ping' } });
    expect(zitto).toMatchObject({
      frase: 'Quello che si misura va bene.', perche: 'Il segnale arriva forte e il canale 36 è libero. Il router non risponde ai ping: alcuni li ignorano, ma da qui è uguale a uno fermo.',
      fare: 'Se Internet va, non c’è niente da fare. Se non va, guarda il router.',
    });
    expect(di({ ...senzaRouter, no: { persi: 'il router ha un indirizzo pubblico: per prudenza non si misura' } }).perche).toContain('Il router ha un indirizzo pubblico: per prudenza non si misura.');
    expect(di({ ...senzaRouter, no: { persi: 'ping non disponibile' } }).perche).toContain('Il router non si misura: ping non disponibile.');
    // Lo stesso motivo per due cose si dice una volta.
    const fuori = 'il tuo access point non è nell’elenco delle reti';
    expect(di({ vicini: undefined, occupato: undefined, sicurezza: undefined, no: { reti: fuori, mia: fuori } }).perche).toBe('Il segnale arriva forte. Canale e protezione non si leggono: il tuo access point non è nell’elenco delle reti.');
    expect(di({ sicurezza: undefined })).toMatchObject({ perche: 'Il segnale arriva forte e il canale 36 è libero. La protezione non si legge: l’access point non la dice.', fare: 'Guarda la protezione nelle impostazioni dell’access point.' });
    // Nemmeno quando a fermare l'occhio è la protezione: del router si dice lo stesso.
    const aMeta = di({ ...senzaRouter, sicurezza: sicura('wpa2', 'disabled'), no: { persi: 'il router non risponde ai ping' } });
    expect(aMeta).toMatchObject({ id: 'protezione', frase: 'La protezione è a metà.' });
    expect(aMeta.perche).toContain('da qui è uguale a uno fermo');
    expect(di({ ...senzaRouter, sicurezza: sicura('open'), no: { persi: 'il router non risponde ai ping' } }).perche).toContain('da qui è uguale a uno fermo');
    expect(di({ sicurezza: sicura('wpa2', 'disabled') })).toMatchObject({ frase: 'Il collegamento va bene, la protezione è a metà.', perche: 'Il segnale arriva forte, ma chiunque qui vicino può mandare falsi ordini di disconnessione.' });
    // E la stella della velocità non dice «Corre» se il router non risponde.
    const stella = leggi({ ...BUONA, ...senzaRouter, no: { persi: 'il router non risponde ai ping' } }, true)[2];
    expect(stella).toMatchObject({ tono: 'ok', titolo: 'Il collegamento corre', sotto: '650 Mbit/s, il router non risponde ai ping' });
    expect(leggi(BUONA, true)[2].titolo).toBe('Corre');
  });

  it('collegato senza un router lo dice, e la stella non è a posto', () => {
    const c: Campione = { ...BUONA, persi: undefined, risposta: undefined, varia: undefined, senza: true, no: { persi: SENZA_GATEWAY } }, [, , velocita] = leggi(c, true);
    expect(racconta(c, [si()])).toMatchObject({ tono: 'attenzione', frase: 'Il PC è collegato, ma la rete non gli ha dato un router.', fare: 'Scollegati e ricollegati al Wi-Fi. Se resta così, riavvia il router.' });
    expect(velocita).toMatchObject({ tono: 'attenzione', titolo: 'Senza router', sotto: '650 Mbit/s, nessun router' });
    expect(velocita.valori.find((x) => x.id === 'risposta')).toMatchObject({ numero: 'nessun router', unita: '', tono: 'attenzione' });
  });

  it('gli altri access point della tua rete sullo stesso canale si contano, e il consiglio è un altro', () => {
    const miei = (n: number) => Array.from({ length: n }, (_, i) => rete('Casa', 36, -58 - 2 * i, { bssid: `aa:bb:cc:00:01:${i}0` }));
    const pieno = di({ nostri: miei(4), occupato: 65 });
    expect(pieno).toMatchObject({ id: 'affollato', frase: 'Il canale 36 è occupato 65 secondi su 100.' });
    expect(pieno.perche).toContain('qui ci sono anche altri 4 access point della tua rete');
    expect(pieno.fare).toMatch(/^Dai canali diversi ai tuoi access point\./);
    expect(di({ nostri: miei(4), occupato: undefined })).toMatchObject({ id: 'affollato', frase: 'Sul canale 36 ci sono 5 access point, contando il tuo.' });
    expect(di({ nostri: miei(1), occupato: undefined }).perche).toBe('Il segnale arriva forte e il canale 36 è condiviso con un altro access point della tua rete.');
    const canale = (x: Partial<Campione>) => leggi({ ...BUONA, ...x }, true)[1], reti = (x: Partial<Campione>) => canale(x).valori.find((v) => v.id === 'reti')!;
    expect(canale({ nostri: miei(1) }).titolo).toBe('Siete in 2 sul canale');
    expect(reti({ nostri: miei(1) })).toMatchObject({ numero: '1', unita: 'altro access point della tua rete', parola: 'condiviso', tono: 'info' });
    expect(reti({ nostri: miei(2), vicini: CINQUE.slice(0, 1) })).toMatchObject({ numero: '1', unita: 'altra rete, e altri 2 access point della tua' });
    expect(reti({ nostri: miei(4), occupato: undefined })).toMatchObject({ tono: 'attenzione', parola: 'affollato' });
    expect(reti({ nostri: miei(4), occupato: undefined }).fare).toMatch(/^Dai canali diversi/);
  });

  it('di un canale occupato non dà la colpa agli altri: nel conto c’è anche il traffico proprio', () => {
    expect(di({ ...DUE4, occupato: 62, vicini: CINQUE, rx: 144 }).perche).toContain('Nel conto c’è anche il traffico della tua rete.');
    expect(leggi(BUONA, true)[1].valori.find((x) => x.id === 'occupato')!.che).toContain('compreso il traffico della tua rete');
  });

  it('non consiglia i 5 GHz a chi c’è già, né a chi è sui 6', () => {
    const sei = { banda: '6', canale: 37, vicini: CINQUE, consiglio: undefined } as const;
    expect(di({ ...sei, occupato: 80 }).fare).not.toContain('5 GHz');
    expect(di({ ripetuti: 15 }).fare).toBe('Con il sensore si vede. Intanto prova un altro canale.');
    expect(di({ ripetuti: 15, ...DUE4 }).fare).toBe('Con il sensore si vede. Intanto prova i 5 GHz.');
    expect(di({ ripetuti: 15, rumore: -96 }).fare).not.toContain('5 GHz');
  });

  it('un collegamento lento può essere solo a riposo: dice come accorgersene', () => {
    expect(di({ rx: 40 }).fare).toContain('Se il PC è a riposo, scarica qualcosa e guarda se sale');
    expect(di({ rx: 40, ...DUE4, canale: 1 }).fare).toContain('Se il PC è a riposo');
  });

  it('dopo un cambio di access point il segnale non «sta calando»: è un altro', () => {
    const cambio: Passo = { collegato: true, rssi: -70, passaggio: { da: 'AP A', a: 'AP B', db: -20 } };
    expect(di({ rssi: -70 }, [...volte(20, si(-50)), cambio, ...volte(14, si(-70))]).frase).toBe('Il segnale è sufficiente: −70 dBm.');
    expect(di({ rssi: -70 }, [...volte(20, si(-50)), ...volte(12, si(-70))]).frase).toBe('Il segnale sta calando: era −50, adesso è −70 dBm.');
    // Né si confrontano i dBm veri con quelli stimati dalla qualità.
    expect(di({ rssi: -70, stimato: true }, [...volte(20, si(-50)), ...volte(12, { ...si(-70), stimato: true })]).frase).toBe('Il segnale è sufficiente: −70 dBm.');
  });

  it('con letture a caso non si contraddice mai', () => {
    let seme = 7;
    const caso = () => ((seme = (seme * 16807) % 2147483647) - 1) / 2147483646, tra = (a: number, b: number) => a + caso() * (b - a), forse = <T>(v: T) => (caso() < 0.3 ? undefined : v);
    const reti = [sicura('wpa3', 'required'), sicura('wpa2'), sicura('wpa2', 'disabled'), sicura('wpa2', 'capable', ['TKIP']), sicura('wep'), sicura('open'), sicura('owe', 'required'), sicura('unknown')];
    for (let i = 0; i < 40000; i++) {
      const sensore = caso() < 0.5, vede = caso() < 0.8, router = caso() < 0.8, senza = !router && caso() < 0.5, intero = Math.round;
      const c: Campione = {
        ...BUONA, ...DUE4, rssi: intero(tra(-90, -40)), migliore: intero(tra(-80, -40)), piu: forse(intero(tra(-20, 30))), nostri: forse(CINQUE.slice(0, intero(tra(0, 4)))), senza, rx: intero(tra(6, 900)),
        persi: router ? (caso() < 0.6 ? 0 : tra(0, 12)) : undefined, varia: router ? tra(0, 40) : undefined, risposta: router ? tra(1, 90) : undefined, ripetuti: forse(tra(0, 40)),
        vicini: vede ? CINQUE.slice(0, intero(tra(0, 4))) : undefined, occupato: vede ? forse(tra(0, 99)) : undefined, dispositivi: vede ? forse(9) : undefined,
        rumore: sensore ? intero(tra(-98, -70)) : undefined, ordini: sensore ? intero(tra(0, 25)) : undefined, sicurezza: forse(reti[intero(tra(0, 7))]),
        no: { ...(router ? {} : { persi: senza ? SENZA_GATEWAY : 'il router non risponde ai ping' }), ...(vede ? {} : { reti: caso() < 0.5 ? 'sto cercando le reti' : 'Windows non è riuscito a cercare le reti' }) },
      };
      const r = racconta(c, [si(c.rssi)]), risposte = leggi(c, true), valori = risposte.flatMap((x) => x.valori);
      const tutto = [r.frase, r.perche, r.fare, ...risposte.flatMap((x) => [x.titolo, x.sotto, x.breve]), ...valori.flatMap((x) => [x.che, x.fare, x.perche ?? x.numero])];
      if (r.id === 'bene') {
        expect(valori.filter((x) => male(x.tono)), JSON.stringify(c)).toEqual([]);
        if (!router || !vede || !c.sicurezza || c.sicurezza.protocol === 'unknown') throw new Error(`«va tutto bene» senza aver misurato tutto: ${JSON.stringify(c)}`);
      }
      const pesi = valori.filter((x) => male(x.tono) && ['sicurezza', 'pmf', 'ordini'].indexOf(x.id) < 0).map((x) => PESO[x.tono]);
      if (PESO[r.tono] < Math.max(0, ...pesi)) throw new Error(`${r.id} ${r.tono}: ${JSON.stringify(c)}`);
      if (tutto.some((t) => t === undefined || /undefined|NaN|null/.test(t)) || !r.frase || !r.perche || !r.fare) throw new Error(tutto.join(' | '));
    }
  });
});

// ---- Dalle letture al campione -----------------------------------------------------------------------------------------------------
const valore = (m: MomentoVivo, id: string): ValoreVivo => m.risposte.flatMap((r) => r.valori).find((x) => x.id === id)!;

describe('dalle letture ai valori', () => {
  it('usa gli ultimi 15 secondi', () => {
    const m = fine(film([...volte(10, { ping: [90, 90, 90, 90, 90], rxMbps: 866 }), ...volte(15, {})]));
    expect(m.c).toMatchObject({ collegato: true, rssi: -53, rx: 650, tx: 585, risposta: 3, persi: 0, canale: 36, largo: 80, occupato: 14, dispositivi: 9, ap: 'AP A' });
    expect(m.c.varia).toBeCloseTo(1.2, 0);
    expect(m.c.ripetuti).toBeCloseTo(2.5, 1);
    expect(m.risposte.map((r) => r.tono)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(m.frase.id).toBe('bene');
  });

  it('non conta le letture fatte mentre Windows cerca le reti', () => {
    const m = fine(film([...volte(16, {}), ...volte(5, { cerca: true, ping: [80, null, 95, null, 70], ripetuti: 5000 }), { ripetuti: 5002 }, { ripetuti: 5004 }]));
    expect(m.c.persi).toBe(0);
    expect(m.c.risposta).toBe(3);
    expect(m.c.ripetuti!).toBeLessThan(5);
  });

  it('una sola risposta persa non è un avviso, due sì', () => {
    const con = (persi: number) => fine(film([...volte(13, {}), ...volte(persi, { ping: [3, null, 3, 4, 3] }), {}, {}]));
    expect(valore(con(1), 'persi')).toMatchObject({ tono: 'info', numero: '1,3' });
    expect(con(1).frase.id).toBe('bene');
    expect(valore(con(2), 'persi').tono).toBe('attenzione');
  });

  it('appena partita non giudica il router', () => {
    const m = fine(film([{}, {}, { ping: [3, null, 3, 4, 3] }]));
    expect(valore(m, 'persi')).toMatchObject({ numero: '', tono: 'niente', perche: 'la misura è appena partita' });
    expect(m.frase.id).toBe('ascolto');
  });

  it('un router che ignora i ping non è un guasto, uno che smette sì', () => {
    const zitto = volte(5, null) as (number | null)[], mai = fine(film(volte(20, { ping: zitto })));
    expect(valore(mai, 'persi')).toMatchObject({ numero: '', tono: 'niente', perche: 'il router non risponde ai ping' });
    expect(mai.risposte[2]).toMatchObject({ tono: 'ok', titolo: 'Il collegamento corre' });
    expect(mai.frase).toMatchObject({ id: 'parziale', frase: 'Quello che si misura va bene.' });
    const smesso = fine(film([...volte(10, {}), ...volte(6, { ping: zitto })]));
    expect(fine(film([...volte(10, {}), { ping: zitto }])).c.persi).toBeCloseTo(10, 0);
    expect(smesso.c.persi).toBe(100);
    expect(smesso.frase).toMatchObject({ id: 'muto', tono: 'problema', frase: 'Il router ha smesso di rispondere.' });
    // Anche dopo più tempo di quello che la pagina ricorda.
    let m = scorri(film(volte(10, {}))).pop()!;
    const lungo = film([...volte(10, {}), ...volte(340, { ping: zitto })]);
    for (let i = 10; i < lungo.length; i++) m = momento(lungo.slice(Math.max(0, i - 299), i + 1), [MIA], lungo[i].quando, m)!;
    expect(m.frase.frase).toBe('Il router ha smesso di rispondere.');
  });

  it('quello che si perde prima della prima risposta non conta: la rete si sta aprendo', () => {
    const m = fine(film([...volte(4, { ping: volte(5, null) as null[] }), ...volte(8, {})]));
    expect(m.c.persi).toBe(0);
    expect(m.frase.id).toBe('bene');
  });

  it('senza un router lo dice, ma non mentre la rete si sta ancora aprendo', () => {
    const senza = { ping: [], pingNo: SENZA_GATEWAY }, v = scorri(film(volte(40, senza)));
    expect(v.map((m) => m.frase.id)).toEqual([...volte(9, 'ascolto'), 'ascolto', ...volte(30, 'senza')]);
    expect(v[39].risposte[2]).toMatchObject({ tono: 'attenzione', titolo: 'Senza router' });
    expect(valore(v[39], 'persi').perche).toBe(SENZA_GATEWAY);
    // L'indirizzo arriva qualche secondo dopo il collegamento: intanto la pagina ascolta, e non cambia idea tre volte.
    const w = scorri(film([...volte(4, null), ...volte(4, senza), ...volte(8, {})])).slice(4);
    expect(w.map((m) => m.frase.id)).toEqual([...volte(9, 'ascolto'), ...volte(3, 'bene')]);
    // Un gateway che sparisce a metà si dice subito.
    expect(fine(film([...volte(20, {}), ...volte(3, senza)])).frase.id).toBe('senza');
    // Le altre ragioni non sono un guasto della rete.
    expect(fine(film(volte(20, { ping: [], pingNo: 'il router ha un indirizzo pubblico: per prudenza non si misura' }))).frase.id).toBe('parziale');
    // La frase è la stessa dell'agente.
    expect(readFileSync(new URL('../../windows/internal/survey/survey.go', import.meta.url), 'utf8')).toContain(`SenzaGateway = "${SENZA_GATEWAY}"`);
  });

  it('gli invii ripetuti servono contatori che si muovono', () => {
    const rip = (r: (i: number) => Partial<LetturaWifi>) => valore(fine(film(Array.from({ length: 20 }, (_, i) => r(i)))), 'ripetuti');
    expect(rip(() => ({ trasmessi: undefined, ripetuti: undefined })).perche).toBe('il driver di questa scheda non li conta');
    expect(rip(() => ({ trasmessi: 7, ripetuti: 1 })).perche).toBe('il driver di questa scheda non li conta');
    expect(rip((i) => ({ trasmessi: 7 + i, ripetuti: 1 })).perche).toBe('troppo poco traffico per dirlo');
    // Il driver che riparte da zero non fa numeri negativi.
    expect(rip((i) => ({ trasmessi: i < 10 ? 9000 + 80 * i : 80 * i, ripetuti: i < 10 ? 900 + i : i })).numero).toBe('1');
    expect(rip((i) => ({ trasmessi: 80 * i, ripetuti: 20 * i }))).toMatchObject({ numero: '25', tono: 'problema' });
    // Più ripetuti che inviati: il driver conta un'altra cosa.
    expect(rip((i) => ({ trasmessi: 80 * i, ripetuti: 90 * i }))).toMatchObject({ numero: '', perche: 'il driver di questa scheda li conta in un altro modo' });
  });

  it('senza dBm stima dalla qualità, e lo dice', () => {
    const m = fine(film(volte(20, { rssiDbm: undefined, qualita: 80 })));
    expect(m.c).toMatchObject({ rssi: -60, stimato: true });
    expect(m.risposte[0].sotto).toContain('stimato');
  });

  it('i vicini non sono le altre reti dello stesso access point', () => {
    const ospiti = { ...MIA, ssid: 'Casa-ospiti', bssid: 'aa:bb:cc:00:00:11' }, altra = rete('Bar', 40, -60, { bssid: '11:22:33:44:55:66' }), lontana = rete('Lontana', 44, -88, { bssid: '11:22:33:44:55:77' });
    const m = fine(film(volte(20, {})), [MIA, ospiti, altra, lontana]);
    expect(m.c.vicini!.map((b) => b.ssid)).toEqual(['Bar']);
    expect(m.risposte[1]).toMatchObject({ tono: 'ok', titolo: 'Siete in 2 sul canale' });
  });

  it('un elenco vecchio o mai letto non si giudica', () => {
    const letture = film(volte(20, {})), cerca = film(volte(20, { cerca: true })), mai = fine(cerca, [], 'mai');
    expect(valore(mai, 'reti')).toMatchObject({ numero: '', perche: 'sto cercando le reti' });
    expect(mai.risposte[1]).toMatchObject({ tono: 'niente', titolo: 'Cerco le reti', sotto: 'canale 36 a 5 GHz' });
    expect(mai.frase).toMatchObject({ id: 'ascolto', perche: 'Il segnale arriva forte. Per dire il resto servono ancora pochi secondi.' });
    // Windows rifiuta le ricerche: dopo i primi secondi non si finge più di cercare.
    const rifiuta = scorri(letture, [], 'mai');
    expect(rifiuta.slice(0, 3).map((m) => m.c.no.reti)).toEqual(volte(3, 'sto cercando le reti'));
    expect(rifiuta[19].risposte[1]).toMatchObject({ tono: 'niente', titolo: 'Non misurato', sotto: 'Windows non è riuscito a cercare le reti' });
    expect(rifiuta[19].frase).toMatchObject({ id: 'parziale', fare: 'Tocca «Cerca le reti» per riprovare.' });
    const vecchio = fine(letture, [MIA], T0 - 150_000);
    expect(valore(vecchio, 'reti').perche).toBe('l’ultima ricerca delle reti è di 3 minuti fa');
    expect(vecchio.risposte[1].titolo).toBe('Da rileggere');
    // Se intanto ne sta facendo un'altra, si aspetta quella.
    expect(fine(cerca, [MIA], T0 - 150_000).risposte[1].titolo).toBe('Cerco le reti');
    // La protezione non cambia da una ricerca all'altra: quella resta.
    expect(vecchio.risposte[3].tono).toBe('ok');
  });

  it('se l’access point del PC non è nell’elenco, il canale non si giudica', () => {
    const m = fine(film(volte(20, {})), [rete('Lontana', 100, -80)]);
    expect(m.risposte[1]).toMatchObject({ tono: 'niente', titolo: 'Non misurato', sotto: 'il tuo access point non è nell’elenco delle reti' });
    expect(m.frase).toMatchObject({ id: 'parziale', perche: 'Il segnale arriva forte. Canale e protezione non si leggono: il tuo access point non è nell’elenco delle reti.' });
  });

  it('gli altri access point della propria rete sullo stesso canale non sono «canale libero»', () => {
    const altri = [-58, -60, -63, -66].map((dbm, i) => rete('Casa', 36, dbm, { bssid: `aa:bb:cc:00:00:${i + 2}0`, widthMhz: 80, centerChannel: 42 })), lontano = rete('Casa', 40, -84, { bssid: 'aa:bb:cc:00:00:70' }), altrove = rete('Casa', 100, -50, { bssid: 'aa:bb:cc:00:00:80' });
    const m = fine(film(volte(20, {})), [MIA, ...altri, lontano, altrove]);
    expect(m.c.nostri!.map((b) => b.rssiDbm)).toEqual([-58, -60, -63, -66]);
    expect(m.risposte[1].titolo).toBe('Siete in 5 sul canale');
    const pieno = fine(film(volte(20, {})), [{ ...MIA, bssLoad: { stations: 9, utilizationPct: 65 } }, ...altri]);
    expect(pieno.frase).toMatchObject({ id: 'affollato' });
    expect(pieno.frase.fare).toMatch(/^Dai canali diversi/);
  });

  it('un access point più forte si confronta col segnale che c’era all’ultima ricerca', () => {
    const altro = rete('Casa', 44, -58, { bssid: 'aa:bb:cc:00:00:20' }), cerca = T0 + 10_000;
    // Alla ricerca questo arrivava a −50: poi il PC si è spostato, e l'altro da qui non si sa.
    const mosso = fine(film([...volte(12, { rssiDbm: -50 }), ...volte(20, { rssiDbm: -76 })]), [MIA, altro], cerca);
    expect(mosso.frase.id).toBe('debole');
    expect(valore(mosso, 'ap').che).toContain('All’ultima ricerca era il più forte della sua rete');
    // Era debole anche allora: è rimasto attaccato a quello lontano.
    const fermo = fine(film(volte(32, { rssiDbm: -76 })), [MIA, altro], cerca);
    expect(fermo.frase.id).toBe('lontano');
    expect(valore(fermo, 'ap').che).toContain('All’ultima ricerca un altro della stessa rete arrivava più forte di 18 dB.');
    // Alla ricerca il PC era su un altro access point: la lettura di allora non è di quello di adesso.
    const passato = fine(film([...volte(12, { rssiDbm: -58, bssid: altro.bssid }), ...volte(25, { rssiDbm: -76 })]), [{ ...MIA, rssiDbm: -74 }, altro], T0 + 2000);
    expect(passato.frase.id).toBe('lontano');
    expect(valore(passato, 'ap').che).toContain('arrivava più forte di 16 dB.');
    // Se di allora non c'è una lettura vale quella dell'elenco.
    expect(fine(film(volte(5, { rssiDbm: -76 })), [{ ...MIA, rssiDbm: -75 }, altro], T0 - 60_000).frase.id).toBe('lontano');
    expect(fine(film(volte(5, { rssiDbm: -76 })), [MIA, altro], T0 - 60_000).frase.id).not.toBe('lontano');
  });

  it('un access point più forte conta solo nella stessa banda', () => {
    const altro = (bssid: string, rssiDbm: number, channel: number) => rete('Casa', channel, rssiDbm, { bssid });
    const m = fine(film(volte(20, { rssiDbm: -76 })), [MIA, altro('aa:bb:cc:00:00:20', -58, 44), altro('aa:bb:cc:00:00:11', -45, 6)]);
    expect(m.frase).toMatchObject({ id: 'lontano', tono: 'attenzione' });
    expect(m.frase.perche).toContain('arrivava a −58');
    expect(valore(m, 'ap').che).toContain('più forte di 18 dB.');
  });

  it('canale radar: lo dice senza farne un difetto', () => {
    const m = fine(film(volte(20, { canale: 100 })), [{ ...MIA, channel: 100, centerChannel: 106 }]);
    expect(valore(m, 'canale').che).toContain('radar');
    expect(m.risposte[1].tono).toBe('ok');
    expect(valore(fine(film(volte(20, {}))), 'canale').che).not.toContain('radar');
  });

  it('consiglia un canale solo se è migliore di quello di adesso', () => {
    const mia = rete('Casa', 6, -55, { bssid: MIA.bssid, security: sicura('wpa2') }), folla = [1, 2, 3, 4].map((k) => rete(`v${k}`, 6, -55, { bssid: `11:22:33:44:5${k}:00` }));
    const due4 = { banda: '2.4', canale: 6 } as const;
    expect(fine(film(volte(20, due4)), [mia, ...folla]).frase).toMatchObject({ id: 'affollato', fare: 'Sposta l’access point sul canale 1: lì gli altri si sentono meno. Meglio ancora i 5 GHz.' });
    const ovunque = [1, 6, 11].flatMap((ch) => [1, 2, 3, 4].map((k) => rete(`v${ch}${k}`, ch, -55, { bssid: `11:22:33:44:${ch}:0${k}` })));
    expect(fine(film(volte(20, due4)), [mia, ...ovunque]).frase.fare).toBe('Un canale nettamente più libero qui non c’è: usa i 5 GHz.');
    // A 5 GHz: stringerlo serve solo se è largo, e del canale radar si avvisa.
    const cinque = (widthMhz: number, altre: ReturnType<typeof rete>[]) => fine(film(volte(20, {})), [{ ...MIA, widthMhz, centerChannel: widthMhz > 40 ? 42 : undefined, bssLoad: { stations: 9, utilizationPct: 60 } }, ...altre]).frase.fare;
    const pochi = [rete('v', 36, -70, { bssid: '11:22:33:44:55:00' })];
    expect(cinque(80, pochi)).toBe('Un canale nettamente più libero qui non c’è: prova a stringerlo a 40 o 20 MHz, così lo dividi con meno reti.');
    expect(cinque(20, pochi)).toBe('Un canale nettamente più libero qui non c’è: se succede sempre, serve un altro access point.');
    const tanti = [1, 2, 3, 4].map((k) => rete(`v${k}`, 36, -50, { bssid: `11:22:33:44:5${k}:00` }));
    expect(cinque(80, tanti)).toBe('Sposta l’access point sul canale 52: lì gli altri si sentono meno. È un canale radar: se l’access point ne sente uno deve spostarsi, e la rete resta muta per un minuto o più.');
  });
});

describe('collegarsi, cadere, passare', () => {
  it('uno o due secondi senza collegamento non cambiano niente', () => {
    const v = scorri(film([...volte(20, {}), null, null]));
    expect(v[21].frase).toEqual(v[19].frase);
    expect(v[21].risposte).toEqual(v[19].risposte);
    const giu3 = scorri(film([...volte(20, {}), null, null, null])).pop()!;
    expect(giu3.frase).toMatchObject({ id: 'giu', fatto: true });
    expect(giu3.risposte.map((r) => r.tono)).toEqual(['problema', 'niente', 'problema', 'niente']);
    expect(giu3.risposte[0].titolo).toBe('Non arriva');
  });

  it('un PC mai collegato ha le stelle spente, non rosse', () => {
    const m = fine(film([null, null, null, null]));
    expect(m.frase).toMatchObject({ id: 'spento', tono: 'info' });
    expect(m.risposte.map((r) => [r.tono, r.titolo])).toEqual(volte(4, ['niente', 'Non in uso']));
  });

  it('tornato: lo dice, e le stelle si riaccendono', () => {
    const v = scorri(film([...volte(20, {}), null, null, null, null, ...volte(20, {})]));
    expect(v[25].frase).toMatchObject({ id: 'tornato', frase: 'Il PC si è scollegato per 4 secondi, poi è tornato.' });
    expect(v[25].risposte[0].tono).toBe('ok');
    expect(v[43].frase.id).toBe('bene');
  });

  it('conta le cadute corte segnalate da Windows, non i cambi di access point', () => {
    const corta = fine(film([...volte(10, {}), { cadute: 1 }, ...volte(3, {}), { cadute: 1 }, {}]));
    expect(corta.frase).toMatchObject({ id: 'cade', frase: 'La rete è caduta 2 volte in un minuto.' });
    // Il cambio passa per un «scollegato», ma torna su un altro access point.
    const altro = { bssid: 'aa:bb:cc:00:00:20' };
    expect(fine(film([...volte(10, {}), { cadute: 1, ...altro }, altro, { cadute: 1 }, {}])).frase.id).toBe('passaggio');
    // Il segnale di prima, non quello con cui è tornato.
    expect(fine(film([...volte(10, { rssiDbm: -80 }), { rssiDbm: -60, cadute: 1 }, { rssiDbm: -60 }])).frase).toMatchObject({ id: 'tornato', perche: 'Il segnale era sceso a −80 dBm.' });
    // La stessa caduta, segnalata e vista: una sola.
    expect(fine(film([...volte(10, {}), { collegato: false, cadute: 1, ping: [], ssid: undefined, bssid: undefined }, null, null, null, {}, {}])).frase.id).toBe('tornato');
  });

  it('dà un nome a ogni access point, e della banda parla a parte', () => {
    const b = { bssid: 'aa:bb:cc:00:00:20', rssiDbm: -50 }, due4 = { bssid: 'aa:bb:cc:00:00:11', banda: '2.4', canale: 6 } as const;
    const v = scorri(film([...volte(10, { rssiDbm: -71 }), b, b, b, {}, {}, due4, due4]));
    expect(v[9].c.ap).toBe('AP A');
    expect(v[10].frase).toMatchObject({ id: 'passaggio', frase: 'Il PC è passato da AP A ad AP B.' });
    expect(v[10].frase.perche).toContain('più forte di 21 dB');
    expect(v[14].c.ap).toBe('AP A');
    expect(v[16].frase.frase).toBe('Il PC è passato dai 5 ai 2,4 GHz.');
    expect(v[16].c.ap).toBe('AP A');
  });

  it('se la banda non si sa, non racconta un cambio di banda', () => {
    const muta = { banda: undefined, canale: undefined }, due4 = { bssid: 'aa:bb:cc:00:00:11', banda: '2.4', canale: 6 } as const;
    expect(fine(film([...volte(20, {}), muta, muta, {}])).frase.id).toBe('bene');
    const v = scorri(film([...volte(20, {}), { ...due4, ...muta }, due4]));
    expect(v[20].frase.frase).toBe('Il PC è passato da AP A ad AP B.');
    // Un access point già visto ha la banda di allora.
    expect(fine(film([...volte(5, {}), due4, due4, {}, {}, { ...due4, ...muta }])).frase.frase).toBe('Il PC è passato dai 5 ai 2,4 GHz.');
  });

  it('due access point sulla stessa banda non hanno mai lo stesso nome', () => {
    const due4 = { bssid: 'aa:bb:cc:00:00:11', banda: '2.4', canale: 6 } as const;
    const m = fine(film([...volte(5, {}), due4, due4, { bssid: 'aa:bb:cc:00:00:30' }]));
    expect(m.c.ap).toBe('AP B');
    expect(m.frase.frase).toBe('Il PC è passato da AP A ad AP B.');
  });

  it('dopo il cambio la velocità è quella del nuovo access point, e il ritardo si dice solo se c’è stato', () => {
    const b = { bssid: 'aa:bb:cc:00:00:20', rxMbps: 130 }, dopo = (ping: (number | null)[], altro: Partial<LetturaWifi> = {}) => fine(film([...volte(20, {}), b, { ...b, ping, ...altro }, b]));
    expect(dopo([3, 3]).c.rx).toBe(130);
    expect(dopo([3, 3]).frase.perche).toBe('Qui i due arrivano forte uguale.');
    expect(dopo([3, 120]).frase.perche).toContain('in ritardo');
    expect(dopo([3, null, 120]).frase.perche).toContain('si è persa');
    // Durante una ricerca i tempi si allungano comunque: non è colpa del cambio.
    expect(dopo([3, null, 120], { cerca: true }).frase.perche).toBe('Qui i due arrivano forte uguale.');
  });

  it('un’altra rete riparte da zero', () => {
    const uff = { ssid: 'Ufficio', bssid: '22:22:22:00:00:01' };
    const v = scorri(film([...volte(20, { ping: [3, null, null, 4, 3] }), null, { ...uff, ping: [], cadute: 1 }, { ...uff }]));
    expect(v[19].frase.id).toBe('persi');
    // Le prove dell'altra rete non dicono niente del router di questa.
    expect(valore(v[21], 'persi').perche).toBe('la misura è appena partita');
    expect(v[22].c.persi).toBeUndefined();
    expect(v[22].c.ap).toBe('AP A');
    expect(['cade', 'giu', 'tornato', 'passaggio']).not.toContain(v[22].frase.id);
  });
});

describe('le parole non ballano', () => {
  it('una causa di un secondo non cambia la frase, una che regge sì', () => {
    const v = scorri(film([...volte(20, {}), { rssiDbm: -78 }, {}, {}, ...volte(4, { rssiDbm: -78 })]));
    expect(v[20].frase.id).toBe('bene');
    expect(v[20].risposte[0].tono).toBe('ok');
    // I numeri invece sono quelli del secondo.
    expect(valore(v[20], 'segnale').numero).toBe('−78');
    expect(v[23].frase.id).toBe('bene');
    expect(v[24].frase.id).toBe('debole');
    expect(v[24].risposte[0].tono).toBe('attenzione');
  });

  it('una frase resta almeno tre secondi, i fatti no', () => {
    const v = scorri(film([...volte(20, {}), ...volte(2, { rssiDbm: -78 }), ...volte(6, {})]));
    expect(v.slice(20, 28).map((m) => m.frase.id)).toEqual(['bene', 'debole', 'debole', 'debole', 'bene', 'bene', 'bene', 'bene']);
    expect(scorri(film([...volte(20, {}), { bssid: 'aa:bb:cc:00:00:20' }]))[20].frase.id).toBe('passaggio');
  });

  it('se il male cambia faccia ogni secondo non resta «Va tutto bene»', () => {
    const v = scorri(film([...volte(20, {}), { rssiDbm: -78 }, { rssiDbm: -82 }, { rssiDbm: -78 }, { rssiDbm: -82 }]));
    expect(v[23].frase.id).toBe('debole');
  });

  it('sul confine tra due gradini la stella e la frase stanno ferme: per migliorare servono tre dB, o dieci secondi', () => {
    const cambi = (dbm: number[], di: (m: MomentoVivo) => string) => {
      const v = scorri(film([...volte(20, -70), ...dbm].map((rssiDbm) => ({ rssiDbm }))));
      return v.filter((m, i) => i && di(m) !== di(v[i - 1])).map((m) => `${(m.quando - T0) / 1000} ${di(m)}`);
    };
    const onda = Array.from({ length: 10 }, () => [-73, -73, -71, -72]).flat(), stella = (m: MomentoVivo) => m.risposte[0].tono, frase = (m: MomentoVivo) => m.frase.detta!;
    expect(cambi([...onda, ...volte(6, -70)], stella)).toEqual(['21 attenzione', '60 ok']);
    expect(cambi([...onda, ...volte(6, -70)], frase)).toEqual(['21 Il segnale è debole: −73 dBm.', '60 Il segnale è sufficiente: −70 dBm.']);
    expect(cambi([-73, -73, ...volte(20, -72)], stella)).toEqual(['21 attenzione', '31 ok']);
    expect(cambi([-73, -73, ...volte(20, -72)], frase)).toEqual(['21 Il segnale è debole: −73 dBm.', '31 Il segnale è sufficiente: −72 dBm.']);
    // Due dB sopra il gradino sono ancora confine, tre no.
    expect(cambi([-73, -73, ...volte(6, -71)], stella)).toEqual(['21 attenzione']);
    expect(cambi([-73, -73, ...volte(6, -70)], stella)).toEqual(['21 attenzione', '24 ok']);
    // Una lettura sola più bassa non dice niente, e il peggio non aspetta.
    expect(cambi([-73, ...volte(20, -71)], frase)).toEqual([]);
    expect(cambi([-73, -73, -72, -71, -84, -84], stella)).toEqual(['21 attenzione', '24 problema']);
    const perde = scorri(film([...volte(20, { rssiDbm: -70 }), ...volte(3, { rssiDbm: -73 }), ...volte(5, { rssiDbm: -72, ping: Array<null>(5).fill(null) })]));
    expect(perde.slice(22).map((m) => m.frase.tono)).toEqual(['attenzione', 'attenzione', 'problema', 'problema', 'problema', 'problema']);
    // Il valore dentro la stella invece è sempre quello del secondo.
    const [, v] = scorri(film([-73, -72].map((rssiDbm) => ({ rssiDbm }))));
    expect(v.risposte[0].valori[0]).toMatchObject({ numero: '−72', parola: 'sufficiente' });
  });

  it('un errore di Windows tiene l’ultima cosa detta', () => {
    const v = scorri(film([...volte(20, {}), { collegato: false, errore: 'attimo', ping: [] }]));
    expect(v[20].frase).toEqual(v[19].frase);
    expect(fine(film([{ collegato: false, errore: 'posizione negata', ping: [] }]))).toBeUndefined();
  });
});

describe('un vuoto tra le letture', () => {
  /** Le letture dopo la `i` arrivano `ms` più tardi. */
  const buco = (v: LetturaWifi[], i: number, ms: number) => v.map((l, j) => (j < i ? l : { ...l, quando: l.quando + ms }));

  it('ogni momento ha la sua ora, anche quando non cambia niente', () => {
    const v = scorri(film([...volte(3, {}), null, {}]));
    expect(v.map((m) => m.quando)).toEqual([0, 1, 2, 3, 4].map((i) => T0 + 1000 * i));
  });

  it('oltre cinque secondi si riparte: quello di prima non entra nei conti', () => {
    const v = buco(film([...volte(20, { rssiDbm: -53 }), ...volte(3, { rssiDbm: -84, ping: [300, 300, 300, 300, 300] })]), 20, 60_000);
    const m = fine(v);
    expect(m.c).toMatchObject({ rssi: -84, no: { persi: 'la misura è appena partita' } });
    expect(m.frase.frase).toBe('Il segnale è molto debole: −84 dBm.'); // non «sta calando: era −53»
    expect(m.memoria.passi).toHaveLength(3);
    // Fino a cinque secondi si va avanti: qualche lettura può saltare.
    expect(fine(buco(film(volte(23, {})), 20, 3000)).memoria.passi).toHaveLength(23);
    // Vale anche se l'orologio del PC torna indietro.
    expect(fine(buco(film(volte(23, {})), 20, -60_000)).memoria.passi).toHaveLength(3);
  });

  it('gli access point tengono il nome, e il cambio a cavallo del vuoto non si racconta', () => {
    const B = { bssid: 'aa:bb:cc:00:00:20' }, righe = [...volte(3, {}), ...volte(3, B)];
    expect(fine(film(righe)).frase.id).toBe('passaggio');
    const dopo = fine(buco(film(righe), 3, 60_000));
    expect([dopo.c.ap, dopo.frase.id]).toEqual(['AP B', 'ascolto']);
    // Anche se intanto il PC si era staccato.
    expect(fine(buco(film([...volte(3, B), ...volte(3, {}), null, ...volte(2, {})]), 6, 60_000)).c.ap).toBe('AP B');
    // Un'altra rete no: i suoi sono altri.
    expect(fine(buco(film([...volte(3, B), ...volte(3, { ssid: 'Altra' })]), 3, 60_000)).c.ap).toBe('AP A');
  });

  it('rimasto senza rete durante il vuoto, il PC non è «appena» scollegato', () => {
    expect(fine(buco(film([...volte(5, {}), ...volte(4, null)]), 5, 60_000)).frase.id).toBe('spento');
  });

  it('una caduta che era già cominciata prima del vuoto non si conta', () => {
    // Dopo il vuoto: staccato, tornato, caduto una volta sola.
    const m = fine(buco(film([...volte(5, {}), ...volte(4, null), ...volte(6, {}), ...volte(4, null)]), 5, 60_000));
    expect(m.frase.id).toBe('giu');
  });

  it('un router che prima del vuoto rispondeva e adesso tace è fermo: non è uno che ignora i ping', () => {
    const zitto = { ping: volte(5, null) as null[] }, v = scorri(buco(film([...volte(20, {}), ...volte(30, zitto)]), 20, 60_000));
    expect(v.slice(20, 24).map((m) => m.frase.id)).toEqual(volte(4, 'ascolto'));
    expect(v[26].frase).toMatchObject({ id: 'muto', tono: 'problema', frase: 'Il router ha smesso di rispondere.' });
    expect(v[49].risposte[2]).toMatchObject({ tono: 'problema', titolo: 'Non passa niente' });
    // Anche dopo due vuoti di fila.
    expect(fine(buco(buco(film([...volte(20, {}), ...volte(3, zitto), ...volte(8, zitto)]), 23, 60_000), 20, 60_000)).frase.id).toBe('muto');
    // Se poi risponde, quello che si è perso prima non conta.
    const torna = fine(buco(film([...volte(20, {}), ...volte(3, zitto), ...volte(8, {})]), 20, 60_000));
    expect([torna.c.persi, torna.frase.id]).toEqual([0, 'bene']);
    // Il router di un'altra rete è un altro router.
    expect(fine(buco(film([...volte(20, {}), ...volte(30, { ...zitto, ssid: 'Altra' })]), 20, 60_000)).c.no.persi).toBe('il router non risponde ai ping');
  });
});

describe('la frase per chi ascolta', () => {
  it('si ripete solo se cambia argomento o gravità, non a ogni numero', () => {
    const v = scorri(film([...volte(20, {}), ...[-76, -76, -76, -76, -76, -77, -78].map((rssiDbm) => ({ rssiDbm })), ...volte(6, { rssiDbm: -84 })]));
    expect(v[19].frase.detta).toBe('Va tutto bene.');
    const deboli = v.slice(20).filter((m) => m.frase.id === 'debole');
    expect(new Set(deboli.map((m) => m.frase.frase)).size).toBeGreaterThan(3);
    expect(new Set(deboli.map((m) => m.frase.detta)).size).toBe(2);
    expect(deboli[0].frase.detta).toBe(deboli[0].frase.frase);
  });

  it('un fatto nuovo si dice, anche se è dello stesso genere', () => {
    const B = { bssid: 'aa:bb:cc:00:00:20' }, dette = (righe: Parameters<typeof film>[0]) => scorri(film(righe)).map((m) => m.frase.detta).filter((x, i, v) => x !== v[i - 1]);
    expect(dette([...volte(8, {}), ...volte(3, B), ...volte(3, {})])).toEqual(['Sto ascoltando il Wi-Fi.', 'Va tutto bene.', 'Il PC è passato da AP A ad AP B.', 'Il PC è passato da AP B ad AP A.']);
    expect(dette([...volte(8, {}), { cadute: 1 }, {}, { cadute: 1 }, {}, { cadute: 1 }]).slice(2)).toEqual(['Il PC si è scollegato per un attimo, poi è tornato.', 'La rete è caduta 2 volte in un minuto.', 'La rete è caduta 3 volte in un minuto.']);
    // Da «ne perde tante» a «ha smesso» la gravità è la stessa, la notizia no.
    const perde = dette([...volte(20, { ping: [3, null, 3, null, 3] }), ...volte(5, { ping: volte(5, null) })]);
    expect(perde[perde.length - 1]).toBe('Il router ha smesso di rispondere.');
  });
});
