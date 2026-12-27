import { dateIt, failedUpdates, lastQualityUpdate, ospiteUpnp, routerUpnp, threatType, win11Requirements, type FirewallProfile, type PcData, type Severity, type Win11Req } from '../../engine';
import { cl, giro, hash, mix, sm } from '../cielo/lib';
import { bello, conta } from '../cielo/stelle';
import { interrotta, useDefender, type Controllo, type DefenderRun } from '../defender';
import type { ViewProps } from '../views';
import { limiti } from '../virus';
import { Disegno, type Quadro } from './disegno';
import { arco, curva, peggiore, retta, segnoDi, type P, type Segno, type Tinta } from './tela';

// I nove disegni di «Router e sicurezza». Ognuno mostra quello che la sua scheda dice a parole, con i giudizi del motore: quello che
// non è stato letto è un anello punteggiato, mai «bene».

type Con = Pick<ViewProps, 'scan' | 'analysis'>;
const tinta = (s: Segno): Tinta => (s === 'no' ? 't2' : s);
const elenco = (v: string[]) => v.join(', ').replace(/, ([^,]*)$/, ' e $1');
const maiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const giudizio = ({ analysis }: Con, id: string): Severity | undefined => analysis.findings.find((f) => f.id === id)?.severity;

// ---------------------------------------------------------------- 1. Il tuo router

export function quadroRouter(p: Con): Quadro | undefined {
  const g = p.scan.gateway;
  if (!g) return;
  const d = routerUpnp(g), nome = bello([d?.modelName, d?.modelNumber !== d?.modelName && d?.modelNumber].filter(Boolean).join(' ') || g.web?.title || 'Router');
  const aperta = (...q: number[]) => !!g.ports?.some((x) => x.open && q.includes(x.port));
  // Il pannello: come ha risposto; se no, quali delle sue porte sono aperte.
  const cifrato = g.web ? !!g.web.https : aperta(443, 8443) ? true : aperta(80) ? false : undefined;
  const s: Segno = cifrato === undefined ? 'no' : cifrato ? 'ok' : segnoDi(giudizio(p, 'router.web') ?? giudizio(p, 'router.port.80') ?? 'info');
  const pannello = cifrato ? 'cifrato (HTTPS)' : cifrato === false ? 'non cifrato: la password viaggia in chiaro' : g.ports ? 'da qui non risponde' : 'non misurato';
  const tre = g.ip.replace(/\d+$/, ''), rete = p.scan.adapters?.some((a) => a.ipv4.some((i) => i.startsWith(tre) && i.endsWith('/24'))) ? `${tre}x` : '';
  return {
    alto: 232,
    frase: 'Il router sta fra Internet e la tua rete. Il lucchetto dice se il suo pannello di gestione è cifrato.',
    detto: `${nome}, fra Internet e la tua rete. Pannello di gestione ${pannello}.`,
    dipingi(t) {
      const y = 74, vai = { col: 'acc', corre: 0.12, trema: 5 } as const, torna = { col: 'info', corre: 0.1, trema: 5 } as const;
      t.nube(48, y, 42, 27, 90, 'info', 0.85, 3);
      t.nome('Internet', g.upnp?.externalIp ?? '', 48, y + 44, { max: 104 });
      t.casa(312, y);
      t.disco(312, y + 7, 12, 16, 'ok', 0.5);
      t.nome('La tua rete', rete, 312, y + 44, { max: 104 });
      t.filo(curva([90, y - 8], [128, y - 26], [160, y - 6]), 26, vai);
      t.filo(curva([160, y + 8], [128, y + 26], [90, y + 9]), 20, { ...torna, seme: 4 });
      t.filo(curva([200, y - 6], [236, y - 26], [280, y - 6]), 26, { ...vai, seme: 6 });
      t.filo(curva([280, y + 9], [236, y + 26], [200, y + 8]), 20, { ...torna, seme: 9 });
      t.stella(180, y, 26);
      t.testo(nome, 180, y - 42, { p: 600, max: 300 });
      t.punti(retta([180, y + 32], [180, y + 66]), 9, 'info', 0.6);
      t.lucchetto(180, y + 88, 13, cifrato !== false, s);
      t.nome('Pannello di gestione', pannello, 180, y + 122, { col: tinta(s) });
    },
  };
}

// ---------------------------------------------------------------- 2. Servizi del router

const SIGLE: Record<string, string> = { telnet: 'Telnet', netbios: 'NetBIOS', upnp: 'UPnP' };
const sigla = (s: string) => SIGLE[s] ?? s.replace('-alt', '').toUpperCase();

export function quadroServizi(p: Con): Quadro | undefined {
  const porte = p.scan.gateway?.ports;
  if (!porte?.length) return;
  const luci = porte.map((x) => (x.open ? segnoDi(giudizio(p, `router.port.${x.port}`) ?? 'info') : undefined)), accese = porte.filter((x) => x.open);
  const chiudi = porte.filter((_, i) => luci[i] === 'crit' || luci[i] === 'warn').map((x) => sigla(x.service)), s = peggiore(luci.filter((x) => x !== undefined));
  const quante = accese.length ? conta(accese.length, 'aperta', 'aperte') : 'nessuna aperta', poi = chiudi.length ? `${elenco([...new Set(chiudi)])} da chiudere` : accese.length ? 'nessuna da chiudere' : 'il router non risponde a nessuna';
  const sopra = porte.length > 7 ? Math.min(7, Math.ceil(porte.length / 2)) : porte.length, giu = porte.length > 7 ? 10 : -80;
  return {
    alto: 252 + giu,
    frase: `Le ${porte.length} porte che Polaris prova sul router. Quelle accese rispondono: le rosse e le ambra vanno chiuse.`,
    detto: `${quante} su ${porte.length}, ${poi}.${accese.length ? ` ${accese.length > 1 ? 'Rispondono' : 'Risponde'}: ${elenco(accese.map((x) => `${sigla(x.service)} (${x.port})`))}.` : ''}`,
    dipingi(t) {
      porte.forEach((q, i) => {
        const sotto = i >= sopra, n = sotto ? porte.length - sopra : sopra, x = 180 + ((sotto ? i - sopra : i) - (n - 1) / 2) * 52, y = (sotto ? 188 : 98) - 56 * Math.sqrt(1 - ((x - 180) / 176) ** 2);
        const luce = luci[i], col = luce ?? 'no', a = luce ? 1 : 0.5;
        if (luce) {
          t.luce(x, y - 2, 30, luce, 0.8);
          t.disco(x, y + 1, 9, 26, luce, 1, 1.2, 0.3);
          t.filo(retta([x, y - 6], [x + (x - 180) * 0.16, y - 46]), 14, { col: luce, corre: 0.3, trema: 13, seme: i, r: 1.1 });
        }
        t.punti(retta([x - 11, y + 14], [x - 11, y - 3]), 5, col, a, 1.1);
        t.punti(arco(x, y - 4, 11, -180, 0), 9, col, a, 1.1);
        t.punti(retta([x + 11, y - 3], [x + 11, y + 14]), 5, col, a, 1.1);
        t.testo(String(q.port), x, y + 25, { d: 12.5, p: luce ? 600 : 500, col: luce ? 't1' : 't3' });
        if (luce) t.testo(sigla(q.service), x, y + 40, { d: 12.5, col: luce, p: 600, max: 52 });
      });
      t.numero(quante, 180, 202 + giu);
      t.testo(poi, 180, 232 + giu, { col: chiudi.length ? s : 'ok', p: 600, max: 340 });
    },
  };
}

// ---------------------------------------------------------------- 3. Dispositivi UPnP in rete

const MESTIERI: [RegExp, string][] = [[/MediaRenderer|:dial:/i, 'riceve video e audio'], [/MediaServer/i, 'archivio multimediale'], [/Printer/i, 'stampante']];

export function quadroUpnp(p: Con): Quadro | undefined {
  const g = p.scan.gateway, u = g?.upnp;
  if (!g || !u?.devices.length) return;
  const router = routerUpnp(g), visti = new Map<string, { nome?: string; fa?: string; da?: string }>();
  for (const d of u.devices) {
    if (d === router || ospiteUpnp(d) === g.ip) continue;
    const nome = d.friendlyName ?? d.modelName ?? d.manufacturer, da = ospiteUpnp(d), chi = da ?? nome ?? '', prima = visti.get(chi);
    // Lo stesso apparecchio può annunciarsi più volte, una per mestiere, e non sempre dice il nome.
    visti.set(chi, { nome: nome ?? prima?.nome, fa: MESTIERI.find(([r]) => r.test(d.deviceType ?? ''))?.[1] ?? prima?.fa ?? d.manufacturer, da });
  }
  // Di chi non dice il nome si legge almeno da dove risponde.
  const tutti = [...visti.values()].map(({ nome, fa, da }) => (nome ? { nome, fa: fa ?? '' } : { nome: 'Senza nome', fa: da ?? '' })), altri = tutti.slice(0, 4), resto = tutti.length - altri.length, s: Segno = u.igd ? segnoDi(giudizio(p, 'router.upnp') ?? 'warn') : 'ok', nome = router?.friendlyName ?? 'Router', apre = u.igd ? 'apre porte a chi le chiede' : 'non apre porte da solo';
  return {
    alto: 226,
    frase: 'Chi si annuncia da solo in rete. Se risponde anche il router, i programmi possono fargli aprire porte verso Internet.',
    detto: `${tutti.length ? `Si annunciano: ${elenco(tutti.map((x) => x.nome + (x.fa ? ` (${x.fa})` : '')))}. ` : ''}${nome}: ${apre}.`,
    dipingi(t) {
      const uno = altri.length === 1, r: P = [uno ? 228 : 252, 96];
      altri.forEach((x, i) => {
        if (uno) {
          t.onde(92, 128, 58);
          t.stella(92, 128, 17);
          return t.nome(x.nome, x.fa, 96, 194, { max: 180 });
        }
        const y = 108 + (i - (altri.length - 1) / 2) * 50;
        t.onde(28, y, 30, 'ok', 0.6);
        t.stella(28, y, 12);
        t.nome(x.nome, x.fa, 52, y - 8, { al: 'left', max: 128 });
      });
      if (resto) t.testo(resto > 1 ? `e altri ${resto}` : 'e un altro', 52, 220, { al: 'left', d: 12.5, col: 't3' });
      if (u.igd) t.onde(...r, 66, s);
      t.stella(...r, 22, s);
      t.nome(nome, apre, r[0] + (uno ? 22 : 18), r[1] + 82, { col: s, max: 160 });
      t.nube(330, 34, 26, 18, 44, 'info', 0.8, 5);
      t.testo('Internet', 322, 66, { d: 12.5, col: 't2' });
      const via = retta([r[0] + 18, 82], [308, 42]);
      if (u.igd) t.filo(via, 20, { col: s, corre: 0.35, trema: 6, r: 1.2 });
      t.punti(via, u.igd ? 12 : 9, u.igd ? s : 'no', 0.45);
    },
  };
}

// ---------------------------------------------------------------- 4. Firewall di questo PC

const RETI = { domain: ['Dominio', 'Rete di dominio'], private: ['Privata', 'Rete privata'], public: ['Pubblica', 'Rete pubblica'] } as const;

export function quadroFirewall({ scan }: Con): Quadro | undefined {
  const profili = scan.firewall?.profiles ?? [], usa = profili.filter((x) => x.active);
  const grande = usa.find((x) => x.enabled === false) ?? usa[0] ?? profili.find((x) => x.enabled === false) ?? profili[profili.length - 1];
  if (!grande) return;
  const segno = (x: FirewallProfile): Segno => (x.enabled === null ? 'no' : x.enabled ? 'ok' : x.active ? 'crit' : 'warn'), stato = (x: FirewallProfile) => (x.enabled === null ? 'non letto' : x.enabled ? 'acceso' : x.active ? 'spento, si passa' : 'spento');
  const s = segno(grande), su = grande.enabled !== false, piccoli = profili.filter((x) => x !== grande), nome = `${RETI[grande.name][1]}${grande.active ? ', in uso' : ''}`;
  return {
    alto: 260,
    // Dal registro si legge acceso o spento, non quale rete è in uso.
    frase: `${usa.length ? 'In grande c’è il firewall della rete che usi adesso' : `${scan.firewall?.source === 'registry' ? 'Quale rete è in uso non è stato letto' : 'Adesso nessuna rete è in uso'}: in grande c’è il firewall di una delle tre`}. Se è spento, quello che arriva dalla rete passa fino al PC.`,
    detto: `${nome}: ${stato(grande)}. ${piccoli.map((x) => `${RETI[x.name][1]}: ${stato(x)}.`).join(' ')}`,
    dipingi(t) {
      const cx = 270, cy = 86, R = 84, col = s === 'no' ? 't2' : s;
      for (let i = 0; i < 70; i++) {
        const k = giro(t.t * 0.13 + hash(i)), y0 = mix(24, 148, hash(i * 3 + 1)), g0 = Math.PI - Math.asin(cl((y0 - cy) / R, -0.95, 0.95)), muro = cx + R * Math.cos(g0) - 5;
        let x = mix(4, cx - 12, k), y = mix(y0, cy, sm((k - 0.35) * 1.5)), a = 0.85 * sm((1 - k) * 8);
        if (s === 'no') [x, y, a] = [mix(4, muro - 10, k), y0, 0.85 * (1 - sm(k * 2 - 0.9))]; // non si sa se passa: la polvere si perde prima
        else if (su) {
          const z = Math.max(0, k - 0.55) / 0.45, v = g0 + (y0 < cy ? 1 : -1) * z * 0.55;
          x = z ? cx + (R + 5 + 26 * z) * Math.cos(v) : mix(4, muro, k / 0.55);
          y = z ? cy + (R + 5 + 26 * z) * Math.sin(v) : y0;
          a = 0.75 * (1 - z);
        }
        t.grano(x, y, 1.1, !su && x > muro ? s : 'info', a * sm(k * 9));
      }
      if (s === 'ok') {
        t.luce(cx - R, cy, 40, 'ok', 0.4);
        for (let j = 0; j < 3; j++) t.punti(arco(cx, cy, R - j * 5, 124, 236), 44 - j * 6, 'ok', 1 - j * 0.28, 1.4 - j * 0.2);
      } else t.punti(arco(cx, cy, R, 124, 236), s === 'no' ? 26 : 15, 'no', 0.8, 1.2);
      if (!su) t.luce(cx, cy - 4, 50, s, 0.45);
      t.portatile(cx, cy, 1.1, s === 'no' ? 'info' : s);
      t.testo('dalla rete', 34, 12, { d: 12.5, col: 't2' });
      t.nome(nome, stato(grande), cx, 170, { col, max: 176 });
      piccoli.forEach((q, i) => {
        const x = 62 + i * 92, sq = segno(q);
        t.punti(arco(x, 220, 17, 180, 360), sq === 'warn' || sq === 'crit' ? 6 : 14, sq, 0.9, 1.1);
        t.stella(x, 216, 7, sq);
        t.nome(RETI[q.name][0], `${q.enabled === false ? 'spento' : stato(q)}${q.active ? ', in uso' : ''}`, x, 234, { col: tinta(sq) });
      });
    },
  };
}

// ---------------------------------------------------------------- 5. Antivirus

const giorniFa = (n: number) => (n <= 0 ? 'di oggi' : n === 1 ? 'di ieri' : `${n} giorni fa`);

export function quadroAntivirus(p: Con): Quadro | undefined {
  const { pc } = p.scan, d = pc?.defender, altri = (pc?.antivirus ?? []).filter((a) => !/defender/i.test(a.name)), primo = altri.find((a) => a.enabled);
  // Spento e nessun altro di guardia: quanto è grave lo dice il motore.
  const spento = peggiore(['warn', segnoDi(giudizio(p, 'pc.av'))]);
  const altro = (a: (typeof altri)[number]): [string, string, Segno] => [a.name, !a.enabled ? 'spento' : a.upToDate === false ? 'da aggiornare' : 'attivo', !a.enabled ? spento : a.upToDate === false ? 'warn' : 'ok'];
  if (!d && !altri.length) return;
  const luci: [nome: string, come: string, s: Segno][] = !d ? (primo ? altri.filter((a) => a.enabled) : altri).slice(0, 2).map(altro) : [
    d.realTime ? ['Tempo reale', 'attiva', 'ok'] : primo ? altro(primo) : d.mode === 'passive' ? ['Modalità passiva', 'c’è un altro antivirus', 'info'] : ['Tempo reale', 'spenta', spento],
    ['Manomissioni', d.tamperProtected === undefined ? 'non misurato' : d.tamperProtected ? 'bloccate' : 'non bloccate', d.tamperProtected === undefined ? 'no' : d.tamperProtected ? 'ok' : 'info'],
  ];
  // Le soglie sono quelle della scheda e del motore: delle due scansioni conta la più recente.
  const scansioni: Segno = Math.min(d?.quickScanAgeDays ?? Infinity, d?.fullScanAgeDays ?? Infinity) <= 14 ? 'ok' : 'info';
  const file = !d ? [] : ([['Firme', d.signatureAgeDays, (d.signatureAgeDays ?? 0) > 7 ? 'warn' : 'ok', 'non misurato'], ['Scansione rapida', d.quickScanAgeDays, scansioni, 'mai fatta'], ['Scansione completa', d.fullScanAgeDays, scansioni, 'mai fatta']] as const).map(([nome, giorni, s, manca]) => ({ nome, giorni, manca, s: (giorni === undefined ? 'no' : s) as Segno }));
  const minacce = p.analysis.findings.find((f) => f.id === 'pc.threats' && (f.severity === 'crit' || f.severity === 'warn')), allarme = minacce && `Minacce: ${minacce.value}`;
  return {
    alto: (file.length ? 246 : 84) + (allarme ? 26 : 0),
    frase: file.length ? 'Le due luci sono le protezioni che devono restare accese. Sotto, da quanto tempo aspetta ogni controllo: più il filo è corto, meglio è.' : 'L’antivirus di questo PC: una stella accesa vuol dire che è attivo e aggiornato.',
    detto: [...luci.map(([a, b]) => `${a}: ${b}`), ...file.map((x) => `${x.nome}: ${x.giorni === undefined ? x.manca : giorniFa(x.giorni)}`), ...(allarme ? [allarme] : [])].join('. ') + '.',
    dipingi(t) {
      luci.forEach(([nome, come, s], i) => {
        const x = luci.length > 1 ? 98 + i * 164 : 180;
        t.stella(x, 28, 17, s);
        t.nome(nome, come, x, 58, { col: tinta(s), max: 158 });
      });
      if (allarme) t.testo(allarme, 180, file.length ? 260 : 98, { p: 600, col: segnoDi(minacce.severity) });
      if (!file.length) return;
      const X = (g: number) => 338 - 298 * cl(g / 30);
      file.forEach(({ nome, giorni, manca, s }, i) => {
        const y = 118 + i * 44;
        t.testo(nome, 40, y - 17, { al: 'left', p: 600 });
        t.testo(giorni === undefined ? manca : giorniFa(giorni), 312, y - 17, { al: 'right', col: tinta(s), p: 600 });
        if (giorni === undefined) return t.punti(retta([40, y], [338, y]), 40, 'no', 0.55, 1);
        t.filo(retta([X(giorni), y], [338, y]), Math.max(3, Math.round(Math.min(giorni, 30) * 3.4)), { col: s, a: 1, r: 1.2, trema: 2, seme: i });
        t.stella(X(giorni), y, 11, s);
      });
      t.punti(retta([338, 104], [338, 214]), 20, 'info', 0.5);
      t.testo('30 giorni fa', 40, 234, { al: 'left', d: 12.5, col: 't3' });
      t.testo('oggi', 342, 234, { al: 'right', d: 12.5, col: 't3' });
    },
  };
}

// ---------------------------------------------------------------- 6. Controllo virus

/** Dove si accende una minaccia: posti a caso, sempre gli stessi, mai due vicini. Che file è lo dice solo la scheda. */
const POSTI: P[] = [[236, 152], [96, 120], [168, 186], [300, 112], [54, 180], [132, 150], [316, 184]];

export function quadroVirus({ scan }: Pick<ViewProps, 'scan'>, run: DefenderRun | null, c: Controllo | null): Quadro {
  const corre = run?.action === 'custom' ? run : undefined, r = corre ? undefined : c?.result, prep = corre ? corre.prep : r?.prep, giorni = prep ? prep.signatureAgeDays : corre ? undefined : scan.pc?.defender?.signatureAgeDays;
  const trovate = (r?.found ?? []).map((x) => segnoDi(threatType(x.name)?.sev ?? 'crit')), meno = !!prep && limiti(prep).some(([s]) => s === 'warn'), fermato = !corre && !!c && !r;
  const firme: [string, Segno] = corre && !prep ? ['si aggiornano', 'info'] : giorni === undefined ? ['non misurato', 'no'] : [giorniFa(giorni), giorni > 7 ? 'warn' : giorni && prep && !prep.updated ? 'warn' : 'ok'];
  const nuvola: [string, Segno] = !prep ? [corre ? 'si prova adesso' : 'si prova al controllo', 'no'] : prep.passive ? ['guarda anche l’altro', 'warn'] : prep.network === 'offline' ? ['manca Internet', 'warn'] : prep.network === 'blocked' ? ['non risponde', 'warn'] : prep.cloud === false ? ['spenta', 'warn'] : prep.cloud && prep.network ? ['accesa', 'ok'] : ['non misurato', 'no'];
  const quante = trovate.length;
  const [esito, col]: [string, Tinta] = corre ? [corre.prep ? 'Controllo in corso' : 'Defender si aggiorna', 't2'] : fermato ? [interrotta(c.errore ?? '') ? 'Controllo interrotto' : 'Controllo non riuscito', interrotta(c.errore ?? '') ? 't2' : 'warn'] : !r ? ['Nessun controllo, per ora', 't2']
    : quante ? [`${quante === 1 ? 'Trovata 1 minaccia: non è stata toccata' : `Trovate ${quante} minacce: non sono state toccate`}`, peggiore(trovate) === 'info' ? 'info' : 'crit'] : [meno ? 'Nessuna minaccia, ma ne riconosceva meno' : 'Nessuna minaccia trovata', meno ? 'warn' : 'ok'];
  return {
    alto: 246,
    frase: 'Mentre Defender guarda, il fascio passa sui file. Quello che trova resta acceso. Le due luci dicono se guarda con tutto quello che ha.',
    detto: `${esito}. Firme: ${firme[0]}. Protezione cloud: ${nuvola[0]}.`,
    dipingi(t) {
      ([['Firme', ...firme], ['Protezione cloud', ...nuvola]] as const).forEach(([nome, come, s], i) => {
        t.stella(98 + i * 164, 22, 13, s);
        t.nome(nome, come, 98 + i * 164, 46, { col: tinta(s), max: 158 });
      });
      const guarda = !!corre?.prep, fascio = guarda ? mix(8, 350, giro(t.t / 5)) : r ? 999 : -999;
      for (let i = 0; i < 27; i++)
        for (let j = 0; j < 10; j++) {
          const n = i * 10 + j, x = 24 + i * 12 + (hash(n) - 0.5) * 6, visto = x < fascio;
          t.grano(x, 90 + j * 12 + (hash(n + 900) - 0.5) * 6, 0.8 + 0.7 * hash(n * 3), visto ? 'ok' : 'no', (visto ? 0.62 : 0.32 + 0.08 * Math.sin(t.t + n)) + 0.5 * Math.exp(-(((x - fascio) / 14) ** 2)));
        }
      if (guarda) {
        t.luce(fascio, 144, 46, 'acc', 0.35);
        t.punti(retta([fascio, 82], [fascio, 208]), 38, 'acc', 1, 1.2);
      }
      trovate.slice(0, POSTI.length).forEach((s, i) => t.stella(...POSTI[i], quante > 1 ? 15 : 20, s));
      t.testo(esito, 180, 230, { p: 600, col, max: 350 });
    },
  };
}

// ---------------------------------------------------------------- 7. Windows Update

const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
// I giorni come li scrive il resto di Polaris: l'ora di Greenwich.
const data = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00Z` : d);
const mese = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth();
/** Un mese: con un aggiornamento, senza, appena cominciato, o di cui Windows non tiene memoria. */
export type Mese = 'si' | 'no' | 'corso' | 'ignoto';

/** Gli ultimi dodici mesi di Windows Update, dal più vecchio. */
export function mesiAggiornati(u: PcData['updates'], ora: number): { mesi: Mese[]; ultimo?: { date: string } } {
  const ultimo = lastQualityUpdate(u, ora), su = new Set<number>(), storia = (u?.history ?? []).map((e) => mese(data(e.date))).filter((m) => !isNaN(m)), qui = mese(new Date(ora));
  // Ogni voce della cronologia, chiesta da sola, dice con la regola del motore se è un aggiornamento di Windows riuscito.
  for (const e of u?.history ?? []) if (lastQualityUpdate({ pendingReboot: false, history: [e] }, ora)) su.add(mese(data(e.date)));
  if (ultimo) su.add(mese(data(ultimo.date)));
  const da = Math.min(...storia, ...su);
  return { ultimo, mesi: Array.from({ length: 12 }, (_, i) => qui - 11 + i).map((m) => (su.has(m) ? 'si' : m < da || !isFinite(da) ? 'ignoto' : m === qui ? 'corso' : 'no')) };
}

export function quadroAggiornamenti(p: Con): Quadro | undefined {
  const { pc, agent } = p.scan, u = pc?.updates, ora = Date.parse(agent.startedAt) || Date.now(), { mesi, ultimo } = mesiAggiornati(u, ora);
  if (!u || mesi.every((m) => m === 'ignoto')) return;
  const oggi = new Date(ora), nomi = mesi.map((_, i) => MESI[(oggi.getUTCMonth() + 1 + i) % 12]), noti = mesi.filter((m) => m !== 'ignoto' && m !== 'corso').length;
  const falliti = failedUpdates(u.history, ora, 365, u.lastKB).filter((f) => !f.resolved).map((f) => data(f.entry.date)).filter((d) => mese(oggi) - mese(d) < 12);
  // Il giudizio è del motore; i mesi interi senza niente di nuovo, dopo l'ultimo riuscito, dicono da quanto.
  const voce = (id: string) => p.analysis.findings.find((f) => f.id === id), v = voce('pc.updates'), servizio = voce('pc.updates.service'), spento = servizio?.severity === 'crit';
  const s: Segno = spento ? 'crit' : v ? segnoDi(v.severity) : falliti.length ? 'warn' : 'no', fermo = mesi.slice(mesi.lastIndexOf('si') + 1).filter((m) => m === 'no').length;
  const titolo = spento ? 'Windows Update è spento' : !ultimo ? 'Ultimo non trovato' : s !== 'ok' ? (fermo ? `${conta(fermo, 'mese', 'mesi')} fermo` : `Fermo da ${conta(v?.numeric ?? 0, 'giorno', 'giorni')}`)
    : noti > 2 ? `${mesi.filter((m) => m === 'si').length} mesi su ${noti + (mesi[11] === 'corso' ? 1 : 0)}` : 'Aggiornato';
  const dopo = falliti.filter((d) => ultimo && d > data(ultimo.date)).length, quanti = (n: number) => conta(n, 'fallito', 'falliti'), guai = dopo ? `poi ${quanti(dopo)}` : falliti.length ? quanti(falliti.length) + (ultimo ? ' prima' : '') : '';
  const sotto = [ultimo && `ultimo riuscito: ${dateIt(ultimo.date)}`, guai].filter(Boolean).join(', '), manuali = !!servizio && !spento;
  const coda = [u.pendingReboot ? 'riavvio in attesa' : 'nessun riavvio in attesa', manuali && 'aggiornamenti automatici spenti'].filter(Boolean).join(', '), sc = peggiore([u.pendingReboot ? segnoDi(giudizio(p, 'pc.reboot') ?? 'info') : 'ok', manuali ? segnoDi(servizio.severity) : 'ok']);
  const nato = pc?.os?.installDate, memoria = mesi[0] !== 'ignoto' ? '' : !u.history ? ' La cronologia non è stata letta: si sa solo dell’ultimo.' : ` Dei mesi sbiaditi Windows non tiene memoria${nato && mese(data(nato)) > mese(oggi) - 11 ? `: questo Windows c’è dal ${dateIt(nato)}` : ''}.`;
  return {
    alto: 238,
    frase: `Un anno di aggiornamenti: sulla linea quelli installati, sotto i tentativi falliti. Ogni anello vuoto è un mese senza protezioni nuove.${memoria}`,
    detto: `${titolo}. ${sotto ? `${maiuscola(sotto)}. ` : ''}${maiuscola(coda)}.`,
    dipingi(t) {
      const X = (m: number) => 26 + m * 27.4, y = falliti.length ? 96 : 118;
      nomi.forEach((m, i) => t.testo(m, X(i), falliti.length ? 196 : 152, { d: 12.5, col: 't3' }));
      mesi.forEach((m, i) => {
        if (i) t.punti(retta([X(i - 1) + 9, y], [X(i) - 9, y]), 4, m === 'si' && mesi[i - 1] === 'si' ? 'ok' : 'no', m === 'ignoto' || mesi[i - 1] === 'ignoto' ? 0.25 : 0.7, 1.1);
        if (m === 'si') t.stella(X(i), y, i === mesi.lastIndexOf('si') ? 16 : 10);
        else if (m === 'no') t.stella(X(i), y, 10, 'no');
        else t.punti(arco(X(i), y, 3), 5, 'no', m === 'corso' ? 0.7 : 0.35, 0.8);
      });
      falliti.slice(0, 8).forEach((d, n) => {
        const x = cl(X(11 - (mese(oggi) - mese(d))) + (d.getUTCDate() / 31 - 0.5) * 22, 12, 348), giu = y + (n % 2 ? 62 : 40);
        t.filo(retta([x, y + 10], [x, giu]), 9, { col: 'warn', a: 0.8, trema: 3, seme: n });
        t.stella(x, giu, 11, 'warn');
      });
      t.numero(titolo, 180, 30, tinta(s));
      t.testo(sotto, 180, 56, { col: 't2', max: 350 });
      t.testo(coda, 180, falliti.length ? 222 : 200, { col: sc === 'ok' ? 't2' : tinta(sc), p: 600, max: 350 });
    },
  };
}

// ---------------------------------------------------------------- 8. Requisiti di Windows 11

const GRUPPI: [nome: string, voci: [Win11Req['id'], string][]][] = [
  ['Processore', [['cpu', 'core e velocità'], ['cpu-gen', 'generazione'], ['instr', 'istruzioni']]],
  ['Sicurezza', [['uefi', 'UEFI'], ['secureboot', 'Secure Boot'], ['tpm', 'TPM 2.0']]],
  ['Memoria e disco', [['ram', 'memoria'], ['disk', 'disco']]],
  ['Video e schermo', [['gpu', 'scheda video'], ['display', 'schermo']]],
  ['Windows', [['os', 'versione'], ['appraiser', '']]],
];

export function quadroWindows11({ scan }: Con): Quadro | undefined {
  const req = win11Requirements(scan);
  const gruppi = GRUPPI.map(([nome, voci]) => {
    const stelle = voci.flatMap(([id, corto]) => req.filter((r) => r.id === id && r.status !== 'na').map((r) => ({ corto, suo: corto ? '' : r.value.replace(/\s*[(:].*$/, ''), s: (r.status === 'ok' ? 'ok' : r.status === 'fail' ? 'warn' : 'no') as Segno })));
    // Il verdetto di Windows Update ha parole sue: «bloccato alla 24H2», «con avvertenze».
    const manca = stelle.filter((x) => x.s === 'warn'), dubbi = stelle.filter((x) => x.s === 'no');
    const dice = (v: typeof stelle, uno: string, tanti = uno) => { const nomi = v.map((x) => x.corto).filter(Boolean); return [nomi.length ? `${nomi.length > 1 ? tanti : uno}: ${elenco(nomi)}` : '', ...v.map((x) => x.suo)].filter(Boolean).join(', '); };
    return { nome, stelle, s: (manca.length ? 'warn' : dubbi.length ? 'no' : 'ok') as Segno, detto: manca.length ? dice(manca, 'non passa', 'non passano') : dubbi.length ? dice(dubbi, 'da verificare') : `${stelle.length} su ${stelle.length}` };
  }).filter((g) => g.stelle.length);
  if (!gruppi.length) return;
  const righe = Math.ceil(gruppi.length / 2);
  return {
    alto: righe * 114 + (gruppi.slice(-2).some((g) => g.detto.length > 26) ? 8 : -4),
    frase: `${{ 4: 'Quattro', 5: 'Cinque' }[gruppi.length] ?? gruppi.length} costellazioni, una stella per requisito. Se uno non passa, la sua stella è ambra e sotto c’è scritto quale; l’anello vuoto è da verificare.`,
    detto: gruppi.map((g) => `${g.nome}: ${g.detto}`).join('. ') + '.',
    dipingi(t) {
      gruppi.forEach(({ nome, stelle, s, detto }, i) => {
        const x = i === gruppi.length - 1 && i % 2 === 0 ? 180 : 94 + (i % 2) * 172, y = 34 + (i >> 1) * 114, p = stelle.map((_, q): P => [x + (q - (stelle.length - 1) / 2) * 46, y + (q % 2 ? 10 : -8)]);
        t.nube(x, y, 80, 34, 70, 'ok', 0.55, i + 3);
        p.slice(1).forEach((q, j) => t.punti(retta(p[j], q), 10, 'info', 0.65, 0.9));
        p.forEach((q, j) => t.stella(...q, 15, stelle[j].s));
        t.testo(nome, x, y + 40, { p: 600 });
        t.righe(detto.replace('Secure Boot', 'Secure\u00a0Boot').replace('TPM 2.0', 'TPM\u00a02.0'), x, y + 57, { d: 12.5, col: tinta(s), p: s === 'warn' ? 600 : 500, max: 168 });
      });
    },
  };
}

// ---------------------------------------------------------------- 9. Protezione dei dati e degli accessi

export function quadroProtezione({ scan: { pc }, analysis }: Con): Quadro | undefined {
  if (!pc) return;
  const v = (id: string) => analysis.findings.find((f) => f.id === `pc.${id}`), voci: [nome: string, come: string, s: Segno][] = [];
  const metti = (nome: string, id: string, manca?: string | false, s: Segno = 'no') => {
    const f = v(id);
    // I dettagli fra parentesi restano nella scheda.
    if (f) voci.push([nome, bello(f.value.replace(/ \([^)]*\)/g, '')), segnoDi(f.severity)]);
    else if (manca) voci.push([nome, manca, s]);
  };
  metti('Cifratura del disco', 'encryption', pc.encryption && (pc.encryption.read === 'absent' ? 'BitLocker non presente' : 'non letta'));
  metti('Punti di ripristino', 'restore', pc.backup?.restorePoints?.read === 'denied' && 'si leggono da amministratore');
  metti('Backup', 'backup');
  metti('Account locali', 'accounts');
  metti('Accesso automatico', 'autologon', pc.access?.autologon && 'non attivo', 'ok');
  metti('Desktop remoto', 'rdp', pc.access?.rdp && 'non attivo', 'ok');
  metti('Controllo account (UAC)', 'uac');
  metti('Blocco dello schermo', 'lock');
  if (!voci.length) return;
  const ignote = voci.some((x) => x[2] === 'no'), col = voci.every((x) => x[2] === 'ok') ? 'ok' : 'info', fondo = 84 + voci.length * 36;
  return {
    alto: fondo - 6,
    frase: `La tua chiave: ogni dente è una protezione. I denti corti sono quelli da guardare${ignote ? ', i punteggiati quelli senza giudizio' : ''}.`,
    detto: voci.map(([a, b]) => `${a}: ${b}`).join('. ') + '.',
    dipingi(t) {
      const x = 52;
      t.luce(x, 34, 52, col, 0.4);
      for (let j = 0; j < 3; j++) t.punti(arco(x, 34, 24 - j * 5), 46 - j * 9, col, 1 - j * 0.25, 1.2);
      for (let j = 0; j < 3; j++) t.punti(retta([x - 4 + j * 4, 58], [x - 4 + j * 4, fondo - 14]), Math.round(voci.length * 12), col, 0.8, 1);
      voci.forEach(([nome, come, s], i) => {
        const y = 84 + i * 36, l = s === 'ok' ? 40 : 14;
        if (s === 'no') t.punti(retta([x + 8, y], [x + 46, y]), 9, 'no', 0.7, 1);
        else for (let j = 0; j < 3; j++) t.punti(retta([x + 6, y - 4 + j * 4], [x + 6 + l, y - 4 + j * 4]), Math.round(l / 3), s, 1, 1.15);
        if (s !== 'ok' && s !== 'no') t.punti(retta([x + 22, y], [x + 46, y]), 6, 'no', 0.5, 0.9);
        t.stella(x + 58, y, 8, s);
        t.testo(nome, x + 74, y - 7, { al: 'left', p: 600 });
        t.testo(come, x + 74, y + 8, { al: 'left', d: 12.5, col: s === 'ok' ? 't2' : tinta(s), max: 232 });
      });
    },
  };
}

// ---------------------------------------------------------------- Dentro la pagina

const con = (quadro: (p: Con) => Quadro | undefined) =>
  function DisegnoSezione(p: ViewProps) {
    const q = quadro(p);
    return q ? <Disegno {...q} /> : null;
  };
export const DisegnoRouter = con(quadroRouter), DisegnoServizi = con(quadroServizi), DisegnoUpnp = con(quadroUpnp), DisegnoFirewall = con(quadroFirewall), DisegnoAntivirus = con(quadroAntivirus),
  DisegnoAggiornamenti = con(quadroAggiornamenti), DisegnoWindows11 = con(quadroWindows11), DisegnoProtezione = con(quadroProtezione);
export function DisegnoVirus(p: ViewProps) {
  const { run, controllo } = useDefender();
  return <Disegno {...quadroVirus(p, run, controllo)} />;
}
