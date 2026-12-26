import { BATTITO, type Posto } from '../apertura/regia';
import { accendi, polvere, semina, type Aria } from './corpi';
import { disegna, type Disegno, type Stato } from './disegni';
import { FIGURE, type Figura, type PaginaId, type Tono } from './figure';
import { cl, dadi, hash, mix, mix3, morbido, onda, sm, TAU, type P3 } from './lib';
import { nomi, Nuvola, scritta, tinta, type Nome, type Scena, type Scritta, type Verso } from './luce';

// Il cielo: la stella STARNET resta ferma, come la Polare, e ogni pagina è una costellazione che le gira attorno. Le quattro
// stelle grandi sono le quattro risposte della pagina. Se ne tocchi una, ci voli dentro.

export interface StellaScena {
  nome: string;
  /** Il valore in poche lettere: sta sotto il nome, e si scrive grande con la luce della stella quando è aperta. */
  breve: string;
  tono: Tono;
  /** Posto vuoto: la stella è spenta e non si apre. */
  vuota?: boolean;
  /** Misurata ma non ancora giudicata: luce piena, senza colore. */
  accesa?: boolean;
  disegno: Disegno | null;
}
export type Chiedi = (p: PaginaId) => readonly StellaScena[];
export interface Vivo {
  /** Movimento ridotto o grafica leggera: il cielo non si muove da solo. */
  fermo: boolean;
  cliente: boolean;
}

// Un giudizio si vede da tre cose, non solo dal colore: quanto è gonfia la stella, se ha le punte, se i fili arrivano.
const MALE: Record<Tono, number> = { ok: 0, niente: 0, attesa: 0, attenzione: 0.6, problema: 1 };
const CALDO: Record<Tono, number> = { ok: -0.45, niente: 0.2, attesa: 0.2, attenzione: 0.68, problema: 1 };
const PESO: Record<Tono, number> = { ok: 300, niente: 300, attesa: 300, attenzione: 600, problema: 800 };
/** Una stella che non sa niente resta accesa appena. */
const LUCE: Record<Tono, number> = { ok: 1, attenzione: 1, problema: 1, attesa: 0.3, niente: 0.4 };
const RAD = Math.PI / 180;
const d = dadi(33);
/** Quando si svela la prima punta dopo l'apertura, in secondi: subito, con la prima nota del finale. Le altre seguono, una a battito. */
const SVELA = 0.04;
/** Quello che risponde `tocca` per la stella polare: riporta alla Panoramica. */
export const CASA = 9;
/** Quanto è grande la stella della Panoramica: dal centro alla punta. */
export const GRANDE = 0.96;

const luceDi = (c: StellaScena) => (c.vuota ? 0.3 : c.accesa ? 1 : LUCE[c.tono]);

const astroide = (x: number, y: number) => (Math.sqrt(Math.abs(x)) + Math.sqrt(Math.abs(y))) ** 2;
/** Una costellazione con la salute delle sue quattro stelle, che cambia piano. */
class Viva {
  m = [0, 0, 0, 0];
  t = [0.2, 0.2, 0.2, 0.2];
  l = [1, 1, 1, 1];
  lampo = [1, 1, 1, 1];
  private prima: Tono[] | null = null;
  readonly fig: Figura;
  constructor(readonly id: PaginaId) {
    this.fig = FIGURE[id];
  }
  /** Tutto subito com'è, senza passaggi. */
  fissa(info: readonly StellaScena[]) {
    this.prima = info.map((c) => c.tono);
    this.m = info.map((c) => MALE[c.tono]);
    this.t = info.map((c) => CALDO[c.tono]);
    this.l = info.map(luceDi);
    this.lampo = [0, 0, 0, 0];
  }
  cura(info: readonly StellaScena[], dt: number, guarita: (i: number) => void) {
    if (!this.prima) {
      const { lampo } = this;
      this.fissa(info);
      this.lampo = lampo;
    }
    const va = Math.min(1, dt * 2.8);
    for (let i = 0; i < 4; i++) {
      const c = info[i];
      if (MALE[this.prima![i]] && c.tono === 'ok') guarita(i);
      this.prima![i] = c.tono;
      this.m[i] += (MALE[c.tono] - this.m[i]) * va;
      this.t[i] += (CALDO[c.tono] - this.t[i]) * va;
      this.l[i] += (luceDi(c) - this.l[i]) * va;
      this.lampo[i] = Math.max(0, this.lampo[i] - dt * 2);
    }
  }
}

/** Dove si disegna quello che sta dentro una stella: gira le misure del disegno verso chi guarda. */
class Mondo extends Nuvola {
  c: P3 = [0, 0, 0];
  /** Quanto è aperta, e quanto è in fila con le altre mentre è aperta un'altra. */
  k = 0;
  fila = 0;
  j = 0;
  luce = 1;
  grosso = 1;
  scossa = 0;
  pag: PaginaId | null = null;
  male: number | null = null;
  S: Stato;
  private g = new Float32Array(9);
  constructor(private vera: Nuvola, readonly i: number, scrivi: Stato['scrivi']) {
    super(true);
    this.S = { t: 0, dt: 0, k: 0, m: 0, d: dadi(i * 7 + 3), mem: {}, scrivi };
  }
  inclina(a: number, b: number, s: number) {
    const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
    this.g.set([ca * s, sb * sa * s, cb * sa * s, 0, cb * s, -sb * s, -sa * s, sb * ca * s, cb * ca * s]);
  }
  mondo(x: number, y: number, z: number): P3 {
    const { g, c } = this;
    return [c[0] + g[0] * x + g[1] * y + g[2] * z, c[1] + g[3] * x + g[4] * y + g[5] * z, c[2] + g[6] * x + g[7] * y + g[8] * z];
  }
  override p(x: number, y: number, z: number, l = 1, t = 0.3, s = 1) {
    const { g, c, scossa: q } = this;
    if (q > 0.01) {
      x += (d() - 0.5) * q * 1.6;
      y += (d() - 0.3) * q * 1.6;
      z += (d() - 0.5) * q * 1.6;
    }
    this.vera.p(c[0] + g[0] * x + g[1] * y + g[2] * z, c[1] + g[3] * x + g[4] * y + g[5] * z, c[2] + g[6] * x + g[7] * y + g[8] * z, l * this.luce, t, s * this.grosso);
  }
}

// Le quattro punte di una stella sana, come nel marchio, e la palla di una stella malata.
const PUNTE: [number, number, number, number][] = [];
for (const [x, y] of [[0, 1], [0.86, 0], [0, -1], [-0.86, 0]])
  for (let i = 1; i < 30; i++) {
    const k = i / 30;
    PUNTE.push([x * k, y * k, 1.5 * (1 - k) ** 1.8, 1 + 1.7 * (1 - k) ** 2]);
  }
for (const [x, y, , q] of semina(120, 8, (a, b) => astroide(a, b) < 0.62)) PUNTE.push([x, y, 0.75 * (1 - Math.hypot(x, y)) ** 2 * (0.4 + 0.6 * q), 1.2]);
const VELO = semina(900, 12, (x, y) => astroide(x, y) < 1);
const PALLA = Array.from({ length: 300 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 300, q = Math.sqrt(1 - y * y), g = i * 2.39996;
  return [q * Math.cos(g), y, q * Math.sin(g)];
});

const SAIRA = '"Saira Variable", "Segoe UI", sans-serif';
const cifre = new Map<string, Scritta>();
/** Il numero scritto con la luce della sua stella: più è grave, più è pesante. */
const numero = (n: Nuvola, c: P3, testo: string, peso: number, l: number, t: number, largo: number) => {
  const pronto = document.fonts?.check?.(`600 40px ${SAIRA}`) ?? true, chiave = testo + peso + pronto;
  let f = cifre.get(chiave);
  if (!f) {
    if (cifre.size > 60) cifre.clear(); // il Monitor cambia numero ogni secondo
    f = scritta(testo, 90, peso, 2.1, SAIRA);
    cifre.set(chiave, f);
  }
  const a = Math.min(largo / f.w, 0.0052);
  for (const [x, y, w] of f.p) n.p(c[0] + (x - f.w / 2) * a, c[1] + (f.h / 2 - y) * a, c[2], l * (0.5 + 0.5 * w), t, 1.15);
  return [(f.w * a) / 2, 36 * a]; // le cifre sono alte circa 65 dei 90 punti del carattere
};

// Il cielo dietro: in altezze di schermo, attorno alla stella polare.
const STELLE = new Nuvola(), VIA = new Nuvola();
{
  const g = dadi(7), R = 1.9, normale = () => g() + g() + g() - 1.5;
  for (let i = 0; i < 3000; i++) {
    const r = R * Math.sqrt(g()), a = TAU * g(), k = g();
    STELLE.p(r * Math.cos(a), r * Math.sin(a), 0, 0.12 + 0.3 * k * k + 2.2 * k ** 22, 0.5 * g() ** 1.4, 0.85 + 2.1 * k ** 16);
  }
  for (let i = 0; i < 5200; i++) {
    const u = (g() * 2 - 1) * R, v = 0.52 + 0.16 * normale() + 0.07 * Math.sin(u * 3.1), buco = Math.exp(-(((v - 0.53 - 0.05 * Math.sin(u * 5)) / 0.035) ** 2));
    if (g() > buco * 0.85) VIA.p(u, v, 0, 0.09 + 0.1 * g(), 0.1 + 0.35 * g(), 1 + g());
  }
}

export class Cielo {
  readonly mondi: Mondo[];
  /** La stella aperta, o -1. */
  aperta = -1;
  /** La stella sotto il puntatore, o -1: la accende `illumina`. */
  sopra = -1;
  pag: PaginaId | null = null;
  /** Dove finiscono le parole, in pixel: la scena e i suoi nomi stanno a destra. */
  testo = 0;
  /** Pixel in basso per la striscia del tempo: il cielo ci arriva piano. */
  sotto = 0;
  /** Il raggio gira finché l'analisi non è finita. */
  cerca = false;
  /** Il Wi-Fi in diretta: lo mostra la costellazione dell'antenna. */
  aria: Aria | null = null;
  onRiscritta: (i: number) => void = () => {};
  /** A cielo fermo qualcuno deve ridisegnare. */
  onIllumina: () => void = () => {};
  /** Centro e punta della stella della Panoramica nella finestra: ci finisce quella dell'apertura. Lo sa il palco. */
  posto: (() => Posto) | null = null;
  // Le usano la pagina, l'apertura e le prove.
  punti: P3[] | null = null;
  polo: P3 = [0, -1.13, 0];
  centro: P3 = [0, 0, 0];
  readonly nomiQui: (Nome | undefined)[] = [];
  /** Le scritte dentro la stella aperta, dove sono finite. */
  readonly detti: Nome[] = [];
  /** Mezza larghezza e mezza altezza del numero scritto con la luce, sulla scena. */
  cifra: readonly number[] | null = null;
  readonly scintille: { p: P3; v: P3; e: number }[] = [];

  protected casa = new Viva('overview');
  private ora: Viva | null = null;
  private via: Viva | null = null;
  private passaggio: { k: number; e: number; punta?: number; verso: number; da: number } | null = null;
  private h = 1;
  protected gira = 0;
  private corre = 0;
  /** Come la diretta si vede adesso, che cambia piano: quanto conta, il segnale, se sta parlando un altro, la strada fatta dalle perle. */
  private vento = { viva: 0, forza: 0, ambra: 0, strada: 0 };
  private scan: number | null = null;
  private velo: number | null = null;
  private quale: P3 = [0, 0.17, 0];
  private alto = 1;
  private basso = -1;
  /** Quanto sono lontane tra loro le stelle in fila. */
  private largo = 0.93;
  private scritte: [P3, string[], number, number, Verso][] = [];

  constructor(readonly F: Scena) {
    F.fisse = [VIA, STELLE];
    this.mondi = [0, 1, 2, 3].map((i) => {
      const q: Mondo = new Mondo(F.n, i, (p, testo, t, a, al = 'center') => void (a > 0.05 && this.scritte.push([q.mondo(...p), [testo].flat(), t, a, al])));
      return q;
    });
  }
  private get figura(): Viva | null {
    return this.pag === 'overview' ? this.casa : this.ora;
  }
  /** Sta girando pagina: finché dura non si tocca niente. */
  get inViaggio() {
    return !!this.passaggio;
  }

  /** Una pagina nuova. `punta` = la punta della stella da cui si entra o a cui si torna; senza, gira il cielo. */
  vai(pag: PaginaId, punta?: number) {
    if (pag === this.pag) return;
    const prima = this.pag, ordine = Object.keys(FIGURE);
    this.via = this.ora;
    this.pag = pag;
    this.aperta = -1;
    this.ora = pag === 'overview' ? null : new Viva(pag);
    this.passaggio = prima ? { k: 0, e: 0, punta, verso: ordine.indexOf(pag) > ordine.indexOf(prima) ? 1 : -1, da: this.h } : null;
    this.scan = null;
    if (!prima) this.h = pag === 'overview' ? 1 : 0;
    this.mondi.forEach((q) => this.riscrivi(q.i));
  }
  /** La stella appena arrivata dall'apertura è intera: le punte dicono come stanno una alla volta, sulle quattro note di STARNET. Il cielo continua da dov'era nel film. */
  svela(film?: Cielo) {
    if (film) [this.F.t, this.gira] = [film.F.t, film.gira];
    // Rivisto da un'altra pagina: il viaggio fino alla Panoramica l'ha già fatto il film.
    this.passaggio = this.via = null;
    this.h = 1;
    this.velo = 0;
    Object.assign(this.casa, { m: [0, 0, 0, 0], t: [0.2, 0.2, 0.2, 0.2], l: [1, 1, 1, 1], lampo: [0, 0, 0, 0] });
  }
  illumina(i: number) {
    if (i === this.sopra) return;
    this.sopra = i;
    this.onIllumina();
  }
  riscrivi(i: number) {
    const q = this.mondi[i];
    q.pag = this.pag;
    q.scossa = 1;
    q.male = null;
    q.S.mem = {};
    if (this.figura) this.figura.lampo[i] = 1;
    this.onRiscritta(i);
  }
  /** La stessa pagina, riscritta dal raggio della stella polare. */
  rifai() {
    this.cerca = false;
    for (const q of this.mondi) q.pag = null;
    this.scan = 0;
  }
  /** Cielo fermo: tutto subito al suo posto, senza il viaggio. */
  assesta(chiedi: Chiedi) {
    this.passaggio = this.via = this.scan = this.velo = null;
    this.corre = 0;
    this.h = this.pag === 'overview' ? 1 : 0;
    this.scintille.length = 0;
    for (const q of this.mondi) {
      if (q.pag !== this.pag) this.riscrivi(q.i);
      q.k = q.i === this.aperta ? 1 : 0;
      q.fila = this.aperta >= 0 && !q.k ? 1 : 0;
      q.j = this.inFila(q.i);
      q.scossa = 0;
      q.male = null;
    }
    this.casa.fissa(chiedi('overview'));
    this.ora?.fissa(chiedi(this.ora.id));
  }
  /** Il posto nella fila in basso, da -1 a 1; se nessuna è aperta, quello che avrebbe. */
  private inFila(i: number) {
    const o = this.aperta;
    return o < 0 ? i - 1.5 : (i < o ? i : i - 1) - 1;
  }
  private inquadra(o: number) {
    // Di fianco alle parole la figura (larga al più 2,4, e respira) sta tutta tra loro e il bordo; 16 è il posto della barra di scorrimento,
    // che ci sia o no, così il cielo non si sposta quando compare.
    const F = this.F, lato = F.lato, posto = lato ? F.w - 16 - this.testo : F.w, largo = lato ? 2.62 : 2.9, alto = Math.max(lato ? 3.3 : 2.72, (largo * (lato ? F.h : F.h - F.sotto)) / posto), mezza = (largo * F.h) / alto / 2;
    const centro = lato ? Math.max(this.testo + mezza, Math.min(F.w - 16 - Math.max(mezza, 0.4 * F.h), Math.max(0.7 * F.w, this.testo + 24 + 0.36 * F.h))) : F.w / 2;
    this.quale = lato ? [0, 0.14, 0] : [0, 0.17, 0];
    this.centro = lato ? [0, 0, 0] : [0, -0.02, 0];
    this.polo = lato ? [0, -1.14, 0] : [0, -1.13, 0];
    // Aperta una stella: il numero in alto, il disegno in mezzo, le altre tre in fila sotto.
    this.alto = lato ? 1.08 : 0.9;
    // Sotto la fila ci vogliono 124 pixel, per i nomi e la striscia del tempo: in una finestra bassa la fila sale.
    this.basso = lato ? -Math.min(1.02, (0.5 - 124 / F.h) * alto) : -1;
    // In un cielo basso la figura è piccola: tra una e l'altra restano lo stesso i pixel per i nomi, se la finestra è larga.
    this.largo = Math.max(0.93, (Math.min(130, F.w / 3.4) * alto) / (F.h - (lato ? 0 : F.sotto)));
    F.cam({ guarda: [0, 0, 0], alto, giro: o * 6 * Math.sin(F.t * 0.17), alza: o * 3 * Math.sin(F.t * 0.13), fuoco: 1.8, apertura: 2.4, dx: lato ? 2 * (centro / F.w - 0.68) : 0 });
  }
  /** Le stelle lontane: girano piano attorno alla polare; quando cambia pagina girano in fretta e lasciano la scia. */
  protected sfondo() {
    const F = this.F, asp = F.w / F.h, w = F.distanza, p = F.dove(...mix3(this.polo, this.centro, this.h)) ?? [F.w / 2, F.h], px = (p[0] / F.w) * 2 - 1, py = 1 - (p[1] / F.h) * 2;
    const posa = (a: number) => {
      const c = 2 * Math.cos(a) * w, s = 2 * Math.sin(a) * w;
      return new Float32Array([c / asp, s, 0, 0, -s / asp, c, 0, 0, 0, 0, 0, 0, px * w, py * w, 0, w]);
    };
    const arco = Math.min(0.5, Math.abs(this.corre) * 0.24), n = Math.min(64, Math.ceil(arco / 0.006)), verso = Math.sign(this.corre);
    STELLE.pose = [[posa(this.gira), 1]];
    for (let j = 1; j < n; j++) STELLE.pose.push([posa(this.gira - verso * j * 0.006), 0.5 * (1 - j / n) ** 1.4]);
    VIA.pose = [[posa(this.gira), 1 - 0.5 * cl(Math.abs(this.corre))]];
  }

  /** Un fotogramma. chiedi(pag) = le quattro risposte di quella pagina, con giudizio e disegno. */
  passo(dt: number, chiedi: Chiedi, vivo: Vivo) {
    if (!this.pag) return;
    const { F, mondi, passaggio: P } = this, o = this.aperta, va = (s: number) => Math.min(1, dt * s);
    F.n.n = 0;
    F.t += dt;
    F.sotto = vivo.fermo ? this.sotto : mix(F.sotto, this.sotto, va(5));
    this.scritte.length = 0;
    this.cifra = null;
    this.inquadra(vivo.fermo ? 0 : 1);
    let e = 1;
    const eraGira = this.gira;
    if (P) {
      P.k = Math.min(1, P.k + dt / (P.punta === undefined ? 1.15 : 0.95));
      const prima = P.e;
      e = P.e = morbido(P.k);
      this.h = mix(P.da, this.pag === 'overview' ? 1 : 0, e);
      this.gira -= P.verso * (e - prima) * (P.punta === undefined ? 1.25 : 0.2);
      if (P.k >= 1) this.passaggio = this.via = null;
    }
    this.soffia(dt);
    if (!vivo.fermo) this.gira += dt * 0.006;
    this.corre = dt > 0 && !vivo.fermo ? mix(this.corre, (this.gira - eraGira) / dt, 0.5) : 0;
    this.sfondo();
    let info = chiedi('overview');
    if (this.velo !== null) {
      const prima = this.velo, adesso = (this.velo += dt);
      info = info.map((q, i) => {
        const t = SVELA + BATTITO * i;
        if (prima < t && adesso >= t) this.casa.lampo[i] = 1;
        return adesso < t ? { ...q, tono: 'ok' } : q;
      });
      if (adesso > 3) this.velo = null;
    }
    this.casa.cura(info, dt, (i) => this.pag === 'overview' && this.velo === null && this.scoppia(i));
    this.ora?.cura(chiedi(this.ora.id), dt, (i) => this.scoppia(i));
    if (this.scan !== null || this.cerca) this.raggio(dt);
    for (const q of mondi) {
      q.k += ((q.i === o ? 1 : 0) - q.k) * va(5.5);
      q.fila += ((o >= 0 && q.i !== o ? 1 : 0) - q.fila) * va(5.5);
      q.j += (this.inFila(q.i) - q.j) * (q.fila < 0.03 ? 1 : va(8));
      q.scossa = Math.max(0, q.scossa - dt * 2.2);
    }
    const K = Math.max(...mondi.map((q) => q.k));
    this.disegna(this.casa, mix3(this.polo, this.centro, this.h), mix(0.15, GRANDE, this.h), 0, 1 - (1 - this.h) * K, this.pag === 'overview' && !P);
    const punta = (i: number): P3 => {
      const q = FIGURE.overview.n[i];
      return [this.centro[0] + q[0] * GRANDE, this.centro[1] + q[1] * GRANDE, this.centro[2]];
    };
    if (this.via && P) {
      if (P.punta !== undefined && this.pag === 'overview') this.disegna(this.via, mix3(this.quale, punta(P.punta), e), mix(1, 0.05, e), 0, 1 - e);
      else this.disegna(this.via, this.quale, 1, -P.verso * e * 1.3, (1 - e) ** 1.5);
    }
    if (this.ora) {
      if (P?.punta !== undefined) this.disegna(this.ora, mix3(punta(P.punta), this.quale, e), mix(0.05, 1, e), 0, e);
      else this.disegna(this.ora, this.quale, 1, (P?.verso ?? 1) * (1 - e) * 1.3, e ** 1.5, !P);
    }
    for (const q of mondi) if (q.k > 0.02 && q.pag) this.dentro(q, chiedi(q.pag)[q.i], dt, vivo);
    this.volano(Math.min(dt, 0.034));
    F.mostra();
    this.nomina(chiedi(this.pag), vivo, e, K);
  }

  /** Il Wi-Fi in diretta: per la parte di tempo in cui il canale è occupato parla qualcun altro, e le perle aspettano. A cielo fermo i valori ci sono subito e non parla nessuno. */
  private soffia(dt: number) {
    const { aria, vento: v } = this, va = (s: number) => (dt ? Math.min(1, dt * s) : 1), parla = !!aria && dt > 0 && hash(Math.floor(this.F.t / 0.7)) * 100 < aria.occupato;
    if (aria && v.viva < 0.02) v.forza = aria.forza;
    v.viva += (+!!aria - v.viva) * va(3);
    v.ambra += (+parla - v.ambra) * va(7);
    if (!aria) return;
    v.forza += (aria.forza - v.forza) * va(2.4);
    if (!parla) v.strada += dt * aria.passo;
  }
  /** Le perle di luce che salgono dall'antenna alla stella Velocità. Quella che va rispedita si spegne a metà e riparte. */
  private perle(l: number, gira: (x: number, y: number, z: number) => P3) {
    const { aria, vento: v, F: { n } } = this, quante = aria?.perle ?? 0;
    for (let i = 0; i < quante; i++) {
      const s = v.strada + ((i + 0.5) * 0.618) % 1, viaggio = Math.floor(s), k = s - viaggio, persa = hash(viaggio * 3.1 + i * 17.3) * 100 < aria!.ripetuti, u = persa && k > 0.5 ? 2 * k - 1 : k;
      const largo = quante > 1 ? 0.36 * ((2 * i) / (quante - 1) - 1) : 0, luce = persa && k <= 0.5 ? 1 - 4 * k * k : sm(8 * (1 - u));
      n.cometa((q) => gira(largo * Math.sin(Math.PI * q), mix(-0.62, 0.56, q), mix(0.2, -0.1, q)), u, 16, 0.013, 3 * l * v.viva * sm(12 * u) * luce, -0.55);
    }
  }

  /** Una costellazione: centro, grandezza, di quanto è girata attorno alla polare, quanto è accesa. `viva` = si può aprire. */
  protected disegna(f: Viva, O: P3, s: number, a: number, l: number, viva = false) {
    if (l < 0.01) return;
    const { F: { n, t }, mondi, polo } = this, fig = f.fig, K = viva ? Math.max(...mondi.map((q) => q.k)) : 0, u = Math.max(0, mondi.findIndex((q) => q.k === K)), resta = l * (1 - K) ** 1.6;
    const ca = Math.cos(a), sa = Math.sin(a), gira = (x: number, y: number, z: number): P3 => {
      const X = O[0] + x * s - polo[0], Y = O[1] + y * s - polo[1];
      return [polo[0] + ca * X + sa * Y, polo[1] - sa * X + ca * Y, O[2] + z * s];
    };
    let P = fig.n.map((q) => gira(...q));
    if (viva && K > 0.004) {
      // Si vola verso la stella toccata: le altre si aprono attorno e poi si mettono in fila.
      const c = P[u], z = 1 + 1.5 * K;
      P = P.map((p) => [mix(c[0], 0, K * 0.8) + (p[0] - c[0]) * z, mix(c[1], 0, K * 0.8) + (p[1] - c[1]) * z, c[2] + (p[2] - c[2]) * z]);
      mondi.forEach((q, i) => {
        const w = 1 - q.k - q.fila;
        P[i] = [P[i][0] * w + q.j * this.largo * q.fila, P[i][1] * w + this.alto * q.k + this.basso * q.fila, P[i][2] * w];
      });
      const fila = mondi.filter((q) => q.fila > 0.4).sort((x, y) => x.j - y.j);
      for (let i = 1; i < fila.length; i++) n.seg(P[fila[i - 1].i], P[fila[i].i], 60, 0.4 * K * K, 0.1, 1, (k) => (k > 0.1 && k < 0.9 ? 1 : 0));
    }
    if (f === this.figura) this.punti = P.slice(0, 4);
    const casa = f.id === 'overview', gr = Math.max(0.6, Math.sqrt(s));
    if (resta > 0.02) {
      if (!casa) {
        const { viva: q, forza, ambra } = this.vento, antenna = f.id === 'wifi' && q > 0;
        // Come nel simbolo del Wi-Fi: con meno segnale si spengono per prime le bande più lontane.
        accendi(n, f.id, f, t, resta, s, gr, gira, antenna ? { luce: [0, 1, 2].map((i) => mix(1, 0.05 + 0.95 * sm((forza - 0.22 * i) / 0.4), q)), ambra: ambra * q } : undefined);
        if (antenna) this.perle(resta, gira);
      }
      // Il pulviscolo della figura. Vicino a una stella malata si sgretola e cade.
      else for (const [x, y, z, r] of polvere()) {
        if (s < 0.3 && r > 0.22) continue;
        let ma = 0, tt = 0.06 + 0.2 * r, X = x, Y = y;
        for (let i = 0; i < 4; i++)
          if (f.m[i] > 0.02) {
            const w = f.m[i] * cl(1.25 - Math.hypot(x - fig.n[i][0], y - fig.n[i][1]) / 0.62);
            if (w > ma) {
              ma = w;
              tt = mix(tt, f.t[i], cl(w * 1.6));
            }
          }
        if (ma > 0.05) {
          X += ma * 0.1 * (hash(r * 91) - 0.5);
          Y -= ma * 0.2 * ((t * 0.12 + r * 7) % 1) * r;
        }
        const q = gira(X, Y, z), cuore = 0.5 + 1.1 * Math.exp(-(x * x + y * y) * 7);
        n.p(q[0], q[1], q[2], resta * cuore * (0.45 + 0.55 * Math.sin(t * (0.6 + r) + r * 40)) * (1 - 0.35 * ma), tt, (1 + 0.5 * r) * gr);
      }
      // I fili si fermano poco prima delle stelle, come negli atlanti. Verso una stella malata sono strappati.
      fig.f.forEach(([i, j], e) => {
        const A = P[i], B = P[j], lungo = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), m = Math.max(2, Math.round(lungo / (0.017 * gr))), mi = f.m[i] ?? 0, mj = f.m[j] ?? 0;
        const largo = (k: number) => ((k < 4 ? 0.075 : 0.03) * s) / lungo, strappo = (q: number) => q && ((0.13 + 0.2 * q) * s) / lungo, va = largo(i), vb = largo(j), ta = strappo(mi), tb = strappo(mj), corre = (t * 0.2 + hash(e * 3.3)) % 1.25;
        for (let q = 0; q < m; q++) {
          const k = (q + 0.5) / m;
          if (k < va || k > 1 - vb || ((k < ta || k > 1 - tb) && hash(q + e * 17) > 0.1)) continue;
          const vicino = Math.max(mi * cl(1 - (k - ta) / 0.4), mj * cl(1 - (1 - tb - k) / 0.4)), tn = vicino > 0.02 ? mix(0.1, mi > mj ? f.t[i] : f.t[j], cl(vicino)) : 0.1;
          n.p(mix(A[0], B[0], k), mix(A[1], B[1], k), mix(A[2], B[2], k), resta * (0.85 + 2.3 * Math.exp(-(((k - corre) / 0.045) ** 2))), tn, 1.05 * gr);
        }
      });
      // Al centro della stella di casa c'è la luce, e quattro raggi che arrivano alle punte sane.
      if (casa) {
        for (let i = 0; i < 4; i++) n.seg(P[8], mix3(P[8], P[i], 1 - 0.5 * f.m[i]), Math.round(130 * Math.max(0.3, s)), 1.9 * resta, mix(0.08, f.t[i], 0.5 * f.m[i]), 1.3 * gr, (k) => (1 - k) ** 1.7 + 0.12);
        this.stella(P[8], s * mix(1.5, 1.05, this.h), 0, 0.12, resta * mix(0.7, 1.1, this.h), 3);
      }
      if (s > 0.3) for (let i = 4; i < P.length - (casa ? 1 : 0); i++) n.astro(P[i][0], P[i][1], P[i][2], resta * 0.42 * (0.8 + 0.3 * Math.sin(t * 2 + i * 2.2)), 0.12, 0.05 * s);
    }
    for (let i = 0; i < 4; i++) this.stella(P[i], s * (viva ? mix(1, 0.62, mondi[i].fila) : 1), f.m[i], f.t[i], l * f.l[i] * (viva ? (1 - mondi[i].k) ** 2 : 1) * (1 + 1.6 * f.lampo[i]) * (viva && this.sopra === i ? 1.7 : 1), i + f.id.length);
  }
  /** Una stella: sana ha quattro punte sottili, come nel marchio; malata si gonfia, ribolle e le perde. */
  protected stella([x, y, z]: P3, s: number, m: number, tt: number, l: number, seme: number) {
    if (l < 0.02) return;
    const { n, t } = this.F, v = 1 + 0.1 * Math.sin(t * 2.7 + seme * 9) + 0.06 * Math.sin(t * 7.1 + seme), sana = cl(1 - m * 1.4), gr = Math.max(0.55, Math.sqrt(s));
    n.p(x, y, z, 3.4 * l * v, tt, 7.5 * gr);
    if (sana > 0.02) {
      const r = 0.27 * s * (0.9 + 0.1 * v);
      for (const [a, b, c, g] of PUNTE) n.p(x + a * r, y + b * r, z, c * l * sana * v, tt, g * gr);
    }
    if (m <= 0.02) return;
    const R = 0.135 * s * m * (1 + 0.05 * Math.sin(t * 3.4 + seme));
    PALLA.forEach(([a, b, c], i) => {
      const r = R * (0.94 + 0.2 * onda(i * 0.37 + t * 1.7));
      n.p(x + a * r, y + b * r, z + c * r, 0.95 * l * m, tt, 1.3 * gr);
    });
    n.p(x, y, z, 1.6 * l * m, tt, 14 * m * gr);
    for (let i = 0; i < 22; i++) {
      const k = (t * 0.22 + hash(i + seme)) % 1, g = hash(i * 3 + seme) * TAU + k * 0.8, r = R * (1 + 1.5 * k);
      n.p(x + r * Math.cos(g), y + r * Math.sin(g) - 0.12 * k * k * s, z, 1.1 * l * m * (1 - k), tt, 1.3 * gr);
    }
  }
  /** Dentro una stella: il suo valore scritto con la sua luce, e il disegno vivo di quello che misura. */
  private dentro(q: Mondo, c: StellaScena, dt: number, vivo: Vivo) {
    const { F } = this, { S } = q, male = MALE[c.tono] ? 1 : 0, t = this.figura!.t[q.i], k = sm(q.k), lato = F.lato;
    q.male = q.male === null ? male : q.male + (male - q.male) * Math.min(1, dt * 2.6);
    q.c = [0, lato ? 0 : -0.17, 0];
    q.inclina(-0.16 + (vivo.fermo ? 0 : 0.1 * Math.sin(F.t * 0.2)), 47 * RAD, (lato ? 0.92 : 0.8) * k);
    q.luce = 1.55 * k ** 2;
    // Sotto il disegno c'è ancora lei, distesa: un velo di luce a quattro punte.
    for (const [a, b, , r] of VELO) {
      const v = Math.hypot(a, b);
      if (v > 0.42) q.p(a * 1.75, -0.02, b * 1.75, (0.25 + 0.3 * r) * cl((v - 0.42) * 4), mix(t, 0.1, 0.6), 1.25);
    }
    if (c.disegno) {
      Object.assign(S, { t: F.t, dt, k: q.k, m: q.male });
      q.grosso = 1.25;
      disegna(q, S, c.disegno);
      q.grosso = 1;
      if (c.disegno.tipo === 'catena' && q.male > 0.02) this.stella(q.mondo(0, 0.16, 0), 0.9 * k, q.male * (MALE[c.tono] || 0.6), t, k, q.i);
    }
    // Di un'analisi passata resta solo com'era: si vede lei, da vicino.
    else if (LUCE[c.tono] === 1) this.stella(q.mondo(0, 0.12, 0), 2.9 * k, MALE[c.tono], t, k, q.i);
    if (c.breve) this.cifra = numero(F.n, [0, this.alto, 0], c.breve, PESO[c.tono], q.k ** 3 * 0.95, t, lato ? 1.9 : 1.7);
  }
  /** Il raggio parte dalla stella polare e fa il giro. Mentre si cerca gira e basta; alla fine riscrive ogni stella che incontra. */
  private raggio(dt: number) {
    const { F: { n }, mondi } = this, casa = this.pag === 'overview', c = casa ? this.quale : this.polo;
    const k = (this.scan ??= 0) + dt / (casa ? 1.25 : 1), g = casa ? 135 * RAD - k * TAU : (190 - 200 * k) * RAD;
    const quando = (q: P3) => {
      const a = Math.atan2(q[1] - c[1], q[0] - c[0]);
      return casa ? ((135 * RAD - a + 2 * TAU) % TAU) / TAU : (190 * RAD - ((a + TAU + 1) % TAU) + 1) / (200 * RAD);
    };
    this.scan = k;
    if (!this.cerca)
      for (const q of mondi) {
        const p = this.figura!.fig.n[q.i];
        if (q.pag !== this.pag && k > quando([this.quale[0] + p[0], this.quale[1] + p[1], 0])) this.riscrivi(q.i);
      }
    for (let j = 0; j < 16; j++) {
      const a = g + j * 0.035;
      n.seg(c, [c[0] + 2.6 * Math.cos(a), c[1] + 2.6 * Math.sin(a), 0], 170, 1.7 * (1 - j / 16) ** 2.2 * (j ? 0.35 : 1), -0.5, 1.3, (u) => (1 - u) ** 0.7);
    }
    if (k < 1) return;
    this.scan = this.cerca ? 0 : null;
    if (!this.cerca) for (const q of mondi) if (q.pag !== this.pag) this.riscrivi(q.i);
  }
  scoppia(i: number) {
    const p = this.punti?.[i];
    if (!p) return;
    for (let j = 0; j < 190; j++) {
      const a = d() * TAU, v = 0.15 + 0.9 * d();
      this.scintille.push({ p: [...p], v: [v * Math.cos(a), v * Math.sin(a), 0.4 * (d() - 0.5)], e: 0 });
    }
  }
  private volano(dt: number) {
    const v = this.scintille;
    for (let i = v.length - 1; i >= 0; i--) {
      const q = v[i];
      if ((q.e += dt) > 1.2) {
        v.splice(i, 1);
        continue;
      }
      for (let j = 0; j < 3; j++) q.p[j] += q.v[j] * dt * (1 - 0.6 * q.e);
      this.F.n.p(q.p[0], q.p[1], q.p[2], 2 * (1 - q.e / 1.2) ** 1.5, mix(0.8, -0.3, cl(q.e * 1.6)), 1.6);
    }
  }
  /** I nomi delle stelle, attaccati alle stelle. */
  private nomina(info: readonly StellaScena[], vivo: Vivo, e: number, K: number) {
    const { F, mondi, punti } = this, da = F.lato ? this.testo + 22 : 12, M = nomi(F, da), f = this.figura, pronti = cl((e - 0.75) * 4), grande = F.lato || F.w > 640;
    this.nomiQui.length = this.detti.length = 0;
    // In fila un nome lungo scende di una riga: se salisse coprirebbe la sua stella.
    if (punti) mondi.forEach((q, i) => {
      const p = q.fila > 0.5 && F.dove(...punti[i]);
      if (p) M.occupa(p[0] - 10, p[0] + 10, p[1] - 10, p[1] + 10);
    });
    // Prima le stelle, che si toccano; poi le scritte dentro la stella aperta, da quella che sta peggio.
    if (punti && f) mondi.forEach((q, i) => {
      const p = F.dove(...punti[i]), { nome, breve } = info[i];
      if (!p || !nome) return;
      const r = (grande ? 24 : 16) + (grande ? 22 : 9) * f.m[i] * (q.fila > 0.5 ? 0.5 : 1);
      if (q.fila > 0.5) {
        this.nomiQui[i] = M.scrivi([p[0], p[1] + r + 9], [nome], f.t[i], q.fila * pronti, 'center');
        return;
      }
      // Se di fianco non ci sta, il nome va sopra o sotto.
      const righe = vivo.cliente || !breve ? [nome] : [nome, breve], due = righe.length > 1, voluto = f.fig.s[i], largo = M.larga(righe) + r + 4;
      const stretto = voluto === 'l' ? p[0] - largo < da : voluto === 'r' && p[0] + largo > F.bordo - 12, lato = stretto ? (f.fig.n[i][1] > 0 ? 't' : 'b') : voluto;
      const [dx, dy, al]: [number, number, Verso] = lato === 'r' ? [r, due ? -4 : 5, 'left'] : lato === 'l' ? [-r, due ? -4 : 5, 'right'] : [0, lato === 'b' ? r + 13 : -r - (due ? 20 : 2), 'center'];
      this.nomiQui[i] = M.scrivi([p[0] + dx, p[1] + dy], righe, f.t[i], (1 - Math.max(q.k, q.fila)) * (this.velo === null ? 1 : cl((this.velo - SVELA - 0.1 - BATTITO * i) * 2.5)) * pronti, al);
    });
    // La stella polare riporta sempre a casa.
    const h = (1 - this.h) * (1 - K), p = F.dove(...this.polo);
    if (punti && f && h > 0.5 && p) this.nomiQui[CASA] = M.scrivi([p[0] + (grande ? 56 : 40), p[1] + 5], ['Panoramica'], 0.3, h * 0.8);
    const n = this.cifra, cima = n && F.dove(-n[0], this.alto + n[1], 0), piede = n && F.dove(n[0], this.alto - n[1], 0);
    if (cima && piede) M.occupa(cima[0], piede[0], cima[1], piede[1]);
    for (const [p, testo, t, a, al] of this.scritte.sort((a, b) => b[2] - a[2])) {
      const s = F.dove(...p);
      const qui = M.scrivi(s && [s[0], s[1] - 4 - M.riga * (testo.length - 1)], testo, t, a, al, 3.2 * M.riga); // sta tutta sopra il suo punto, senza coprire la stella
      if (qui) this.detti.push(qui);
    }
  }
  /** Quale stella c'è sotto il dito: da 0 a 3, CASA per la stella polare, -1 se non ce n'è. */
  tocca(x: number, y: number): number {
    const { F, punti, nomiQui } = this;
    if (!punti || this.passaggio) return -1;
    let chi = -1, meno = 46;
    const guarda = (i: number, p: [number, number] | null) => {
      const n = nomiQui[i], v = p ? Math.hypot(x - p[0], y - p[1]) : Infinity;
      if (n && meno > 12 && x > n.x - 8 && x < n.x1 + 8 && y > n.y - 20 && y < n.y + n.alto - 4) [chi, meno] = [i, 12];
      if (v < meno) [chi, meno] = [i, v];
    };
    punti.forEach((q, i) => i !== this.aperta && guarda(i, F.dove(...q)));
    if (this.pag !== 'overview' && this.aperta < 0) guarda(CASA, F.dove(...this.polo));
    return chi;
  }
}
/** Il colore delle scritte di un giudizio, per le tele fuori dalla scena. */
export const colore = (t: Tono, a?: number) => tinta(CALDO[t], a);
