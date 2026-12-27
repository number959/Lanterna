import { fmt, num, thousands } from './fmt';
import { dateIt } from './pc';
import type { Finding, Scan, Severity } from './types';

// Come sta il telefono da cui parte l'analisi. Android a ogni app dice poco: quello che non dice (quanto è consumata la batteria,
// quanto occupano le altre app) qui si scrive, invece di lasciar credere che vada bene.

const GIORNO = 86400000;
const gb = (v: number) => `${fmt(v, v < 10 ? 1 : 0)} GB`;
const gradi = (t: number) => `${fmt(t, 1)} °C`;

const SALUTE: Record<string, [detta: string, sev: Severity, verdetto: string, azione?: string]> = {
  good: ['buona', 'ok', 'Android non segnala guasti. Quanto è consumata la batteria però non lo dice: se dura poco, può essere da cambiare lo stesso.'],
  cold: ['troppo fredda', 'info', 'La batteria è troppo fredda: rende meno e può non caricarsi. Torna normale quando si scalda.'],
  overheat: ['surriscaldata', 'warn', 'Android segnala che la batteria è surriscaldata.', 'phone-cool'],
  overvoltage: ['tensione troppo alta', 'warn', 'Android segnala una tensione troppo alta: può essere il caricatore. Staccalo e prova con quello originale.', 'phone-battery'],
  failure: ['guasta', 'warn', 'Android segnala un guasto della batteria, senza dire quale.', 'phone-battery'],
  dead: ['esaurita', 'crit', 'Android segnala che la batteria è esaurita: non tiene più la carica.', 'phone-battery'],
};
const NON_DETTA: (typeof SALUTE)[string] = ['non detta', 'unknown', 'Questo telefono non dice come sta la batteria.'];

/** I gradini di Android (PowerManager.THERMAL_STATUS_*). */
const CALORE = ['nessuno', 'leggero', 'moderato', 'forte', 'critico', 'emergenza', 'spegnimento'];

export function analyzePhone(scan: Scan, add: (f: Finding) => void) {
  const { storage: s, battery: b, memory: m, system: y } = scan.phone ?? {};
  const dai = (f: Omit<Finding, 'metric' | 'category'>) => add({ ...f, metric: f.id, category: 'phone' });

  if (s) {
    // Servono tutte e due: il 10 % di un telefono grande è tanto spazio, 10 GB di uno piccolo sono quasi tutto.
    const pct = (100 * s.freeGB) / s.totalGB, sev: Severity = pct < 5 && s.freeGB < 2 ? 'crit' : pct < 10 && s.freeGB < 10 ? 'warn' : 'ok';
    dai({
      id: 'phone.space', title: 'Spazio libero', value: `${gb(s.freeGB)} liberi su ${gb(s.totalGB)} (${fmt(pct)} %)`, numeric: pct, severity: sev,
      verdict:
        sev === 'ok' ? 'C\'è spazio per foto, app e aggiornamenti.'
        : sev === 'warn' ? 'Lo spazio sta finendo: foto, app e aggiornamenti nuovi potrebbero non entrare.'
        : 'Il telefono è quasi pieno: app, foto e aggiornamenti possono non riuscire.',
      actions: sev === 'ok' ? [] : ['phone-free-space'],
    });
  }

  if (b) {
    const [detta, sev, verdict, azione] = SALUTE[b.health ?? ''] ?? NON_DETTA, t = b.tempC;
    dai({ id: 'phone.battery', title: 'Salute della batteria', value: `${detta}, carica ${b.levelPct} %`, severity: sev, verdict, actions: azione ? [azione] : [] });
    if (t !== undefined) {
      const caldo: Severity = t >= 60 ? 'crit' : t > 45 ? 'warn' : t < 0 ? 'info' : 'ok';
      dai({
        id: 'phone.batterytemp', title: 'Temperatura della batteria', value: gradi(t), numeric: t, severity: caldo,
        verdict:
          caldo === 'ok' ? 'È una temperatura normale, anche mentre si carica.'
          : caldo === 'info' ? 'È sotto zero: la batteria rende meno e può non caricarsi. Torna normale quando si scalda.'
          : caldo === 'warn' ? 'La batteria scotta: la carica rallenta, e se succede spesso si rovina.'
          : 'La batteria è troppo calda: il telefono può spegnersi per proteggersi. Non caricarlo e lascialo raffreddare.',
        actions: caldo === 'warn' || caldo === 'crit' ? ['phone-cool'] : [],
      });
    }
  }

  if (m) {
    dai({
      id: 'phone.memory', title: 'Memoria', value: `${gb(m.availableMB / 1024)} disponibili su ${gb(m.totalMB / 1024)}`, severity: m.low ? 'warn' : 'ok',
      verdict: m.low
        ? 'La memoria sta finendo: Android chiude le app in sottofondo, e quando ci torni ricominciano da capo.'
        : 'Android non segnala memoria bassa. Molta è occupata apposta, per riaprire le app in fretta: non è un problema.',
      actions: m.low ? ['phone-restart'] : [],
    });
  }

  if (y) {
    const n = y.thermal, sev: Severity = n >= 4 ? 'crit' : n === 3 ? 'warn' : n > 0 ? 'info' : 'ok';
    dai({
      id: 'phone.thermal', title: 'Freno per il calore', value: CALORE[n] ?? CALORE[6], severity: sev,
      verdict:
        sev === 'ok' ? 'Android non segnala rallentamenti per il calore.'
        : sev === 'info' ? 'Il telefono è caldo e Android lo rallenta un po\': si nota poco o niente.'
        : sev === 'warn' ? 'Il telefono scotta e Android lo rallenta molto: app e giochi vanno a scatti.'
        : 'Il telefono è troppo caldo: Android ferma quasi tutto e può spegnerlo.',
      actions: sev === 'warn' || sev === 'crit' ? ['phone-cool'] : [],
    });
    if (y.powerSave)
      dai({ id: 'phone.saver', title: 'Risparmio energetico', value: 'acceso', severity: 'info', verdict: 'Android limita le app in sottofondo e alcune funzioni. Se il telefono ti sembra lento, prova senza il risparmio energetico.', actions: [] });

    const giorni = y.patch ? (Date.parse(scan.agent.startedAt) - Date.parse(y.patch + 'T00:00:00Z')) / GIORNO : NaN;
    if (!isNaN(giorni)) {
      const v: Severity = giorni > 183 ? 'warn' : giorni > 92 ? 'info' : 'ok', mesi = num(Math.floor(giorni / 30.4), 'mese', 'mesi');
      dai({
        id: 'phone.patch', title: 'Correzioni di sicurezza', value: dateIt(y.patch!), numeric: Math.max(0, Math.floor(giorni)), severity: v,
        verdict:
          v === 'ok' ? 'Le ultime correzioni di Android sono recenti.'
          : v === 'info' ? `Le ultime correzioni hanno ${mesi}: guarda se c'è un aggiornamento.`
          : `Le ultime correzioni hanno ${mesi}: molti difetti scoperti dopo non sono ancora corretti.`,
        actions: v === 'ok' ? [] : ['phone-update'],
      });
    }
    dai({
      id: 'phone.lock', title: 'Blocco dello schermo', value: y.screenLock ? 'attivo' : 'assente', severity: y.screenLock ? 'ok' : 'warn',
      verdict: y.screenLock ? 'Per aprire il telefono servono un PIN, un segno o una password.' : 'Il telefono si apre senza PIN né password: chi lo trova vede posta, foto e account.',
      actions: y.screenLock ? [] : ['phone-lock'],
    });
    const acceso = Math.floor((y.uptimeSec ?? 0) / 86400);
    if (acceso > 30)
      dai({ id: 'phone.uptime', title: 'Acceso da', value: `${acceso} giorni`, numeric: acceso, severity: 'info', verdict: 'Non si riavvia da più di un mese: un riavvio chiude quello che è rimasto appeso.', actions: ['phone-restart'] });
  }
}

const STATO: Record<string, string> = { charging: 'in carica', discharging: 'si sta scaricando', 'not-charging': 'collegata, ma non si carica', full: 'piena' };
const PRESA: Record<string, string> = { ac: 'dal caricatore', usb: 'da una porta USB', wireless: 'senza fili', dock: 'dalla base' };
const tempo = (min: number) => {
  const g = Math.floor(min / 1440), h = Math.floor(min / 60) % 24, m = Math.round(min) % 60;
  return g ? num(g, 'giorno', 'giorni') + (h ? ` e ${num(h, 'ora', 'ore')}` : '') : h ? num(h, 'ora', 'ore') + (m ? ` e ${num(m, 'minuto', 'minuti')}` : '') : num(m, 'minuto', 'minuti');
};

/** Le parti in cui si divide il telefono: le stelle della sua pagina, nello stesso ordine. */
export const PARTI_TELEFONO = { spazio: 'Spazio', batteria: 'Batteria', prestazioni: 'Prestazioni', sistema: 'Sistema' };
export type ParteTelefono = keyof typeof PARTI_TELEFONO;

/** Tutto quello che si è letto del telefono, in parole: lo mostrano la pagina, il rapporto di testo e il documento. */
export function cartaTelefono(scan: Pick<Scan, 'agent' | 'phone'>): Record<ParteTelefono, [string, string][]> {
  const { storage: s, battery: b, memory: m, system: y } = scan.phone ?? {};
  const righe = (...v: [string, string | number | undefined | false][]) => v.filter((x) => !!x[1]).map(([k, x]): [string, string] => [k, String(x)]);
  // La carica di adesso divisa per la percentuale. Sotto il 20 % l'errore è troppo grande, e un numero impossibile è un telefono che usa un'altra unità.
  const piena = b?.chargeMAh && b.levelPct >= 20 ? Math.round((10 * b.chargeMAh) / b.levelPct) * 10 : 0;
  return {
    spazio: righe(['Memoria interna', s && gb(s.totalGB)], ['Libera', s && gb(s.freeGB)], ['Occupata', s && gb(s.totalGB - s.freeGB)]),
    batteria: righe(
      ['Carica', b && `${b.levelPct} %`],
      ['Stato', b?.status && [STATO[b.status] + (b.status === 'charging' && b.plugged ? ` ${PRESA[b.plugged]}` : ''), b.fullInMin && `piena tra ${tempo(b.fullInMin)}`].filter(Boolean).join(', ')],
      ['Salute dichiarata', b && (SALUTE[b.health ?? ''] ?? NON_DETTA)[0]],
      ['Temperatura', b?.tempC !== undefined && gradi(b.tempC)],
      ['Tensione', b?.voltageV && `${fmt(b.voltageV, 2)} V`],
      ['Cicli di carica', b?.cycles],
      ['Carica piena stimata', piena >= 500 && piena <= 30000 && `circa ${thousands(piena)} mAh`],
    ),
    prestazioni: righe(
      ['Memoria', m && gb(m.totalMB / 1024)],
      ['Disponibile', m && gb(m.availableMB / 1024)],
      ['Freno per il calore', y && (CALORE[y.thermal] ?? CALORE[6])],
      ['Risparmio energetico', y && (y.powerSave ? 'acceso' : 'spento')],
      ['Processore', [y?.chip, y?.cores && `${y.cores} core`].filter(Boolean).join(', ')],
    ),
    sistema: righe(
      ['Modello', scan.agent.host],
      ['Sistema', scan.agent.os],
      ['Correzioni di sicurezza', y?.patch && dateIt(y.patch)],
      ['Blocco dello schermo', y && (y.screenLock ? 'attivo' : 'assente')],
      ['Acceso da', y?.uptimeSec && tempo(y.uptimeSec / 60)],
    ),
  };
}
