import { Cielo, GRANDE } from '../cielo/cielo';
import { cl, dadi, mix, morbido, TAU, type P3 } from '../cielo/lib';
import { nomi, Nuvola, Scena } from '../cielo/luce';
import { COMPONENTI, discesa, INIZI, lampo, luce, posto, type Copione, type Posto } from './regia';

// Il film dell'apertura è il cielo della Panoramica prima che ci sia la stella: la sua polvere sta ancora nelle scie dei componenti, e
// all'unione ogni granello va al suo posto. Per questo l'ultimo fotogramma è la pagina, puntino per puntino.

/** Quanto è lunga una scia, in secondi, e in quanti passi si calcola. */
const SCIA = 2.6, PASSI = 40;
/** Quanto ci mette un granello ad arrivare al suo posto. */
const VOLO = 1.5;

type Puntino = (x: number, y: number, z: number, l: number, t: number, s: number) => void;
/** I puntini della stella finita passano da qui uno per uno, sempre nello stesso ordine. */
class Polvere extends Nuvola {
  sposta: Puntino | null = null;
  override p(x: number, y: number, z: number, l = 1, t = 0.3, s = 1) {
    if (this.sposta) this.sposta(x, y, z, l, t, s);
    else super.p(x, y, z, l, t, s);
  }
}

/** Per ogni granello, sempre gli stessi: quanto è indietro nella scia, di quanto ne esce, quando parte per la stella. */
const QUANTI = 8192, d = dadi(41), CASI = Float32Array.from({ length: 6 * QUANTI }, d), FUORI = Float32Array.from({ length: 3 * QUANTI }, () => (d() + d() + d() - 1.5) / 0.75);

export class Danza extends Cielo {
  /** Dov'era e quant'era acceso ogni componente negli ultimi istanti. */
  private scie = new Float32Array(COMPONENTI.length * PASSI * 4);
  /** Nella stella finita la polvere è passata: da qui in poi sono il cuore, i vertici e le punte, che non vengono da nessuna scia. */
  private astri = false;
  constructor(cv: HTMLCanvasElement, private q = new Polvere(true)) {
    super(new Scena(cv, q));
    this.vai('overview');
    this.svela();
  }
  protected override stella(...o: Parameters<Cielo['stella']>) {
    this.astri = true;
    super.stella(...o);
  }

  /** Il film al secondo t; `dt` = quanto è passato, `sede` = dove sta la stella nella pagina, quando ci deve scendere. */
  fotogramma(c: Copione, t: number, dt: number, sede?: Posto) {
    const { F, q, scie } = this, u = t - c.unione, giu = discesa(c, t), sale = morbido((u + 0.9) / 2.6);
    F.misura();
    F.t += dt;
    this.gira += dt * 0.006;
    q.n = 0;
    // Prima si guarda il giro di sbieco, come un disco; poi il disco si alza ed è la stella vista di fronte.
    const { w: W, h: H } = F, alto = Math.max(2.75, (2.7 * H) / W);
    F.cam({
      guarda: [0, 0, 0], fuoco: 1.8, apertura: 2.4,
      alto: sede ? mix(alto, (GRANDE * H) / sede.r, giu) : alto,
      giro: mix(16 * Math.sin(t * 0.12), 6 * Math.sin(F.t * 0.17), sale),
      alza: mix(-54, 3 * Math.sin(F.t * 0.13), sale),
      dx: sede ? ((2 * sede.x) / W - 1) * giu : 0,
      dy: sede ? (1 - (2 * sede.y) / H) * giu : 0,
    });
    this.sfondo();
    const notte = morbido(t / 1.8);
    for (const f of F.fisse) for (const p of f.pose!) p[1] *= notte;

    for (let n = 0; n < COMPONENTI.length; n++)
      for (let j = 0; j < PASSI; j++) {
        const t0 = t - (SCIA * j) / (PASSI - 1), [x, y, z] = posto(c, n, t0), o = (n * PASSI + j) * 4;
        scie[o] = x * GRANDE;
        scie[o + 1] = y * GRANDE;
        scie[o + 2] = z * GRANDE;
        scie[o + 3] = luce(c, n, t0);
      }
    /** Un punto della scia del componente n, da 0 (la stella) a 1 (la coda): x, y, z, luce. */
    const X = [0, 0, 0, 0], dove = (n: number, w: number) => {
      const f = w * (PASSI - 1), j = Math.min(PASSI - 2, Math.floor(f)), o = (n * PASSI + j) * 4;
      for (let i = 0; i < 4; i++) X[i] = mix(scie[o + i], scie[o + 4 + i], f - j);
    };

    // La stella di Polaris com'è nella pagina: finché non è il momento, la sua polvere sta nelle scie.
    const intera = morbido((u - 1.3) / 1.1), vero: Puntino = (x, y, z, l, tt, s) => Nuvola.prototype.p.call(q, x, y, z, l, tt, s);
    let i = 0;
    this.astri = false;
    q.sposta = (x, y, z, l, tt, s) => {
      if (this.astri) return void (intera > 0 && vero(x, y, z, l * intera, tt, s));
      const n = i % COMPONENTI.length, a = 6 * (i % QUANTI), b = 3 * (i % QUANTI), k = morbido((u - 0.1 - 1.1 * CASI[a]) / VOLO);
      i++;
      if (k >= 1) return vero(x, y, z, l, tt, s);
      const w = CASI[a + 1] ** 1.25, e = 0.006 + 0.05 * w, forte = CASI[a + 2];
      dove(n, w);
      for (let j = 0; j < 3; j++) X[j] += FUORI[b + j] * e;
      // Il cuore quasi non si muove: la sua polvere gli gira attorno.
      if (!n) {
        const r = 0.04 + 0.3 * CASI[a + 3] ** 1.6, g = TAU * CASI[a + 4] + t * 0.25 * (r + 0.12) ** -0.9;
        X[0] += r * Math.cos(g);
        X[1] += r * Math.sin(g);
      }
      vero(mix(X[0], x, k), mix(X[1], y, k), mix(X[2], z, k), mix(X[3] * (1 - w) ** 1.6 * (0.35 + 0.9 * forte ** 3), l, k), mix(0.05 + 0.3 * CASI[a + 5], tt, k), mix(0.9 + 0.6 * forte ** 4, s, k));
    };
    this.disegna(this.casa, this.centro, GRANDE, 0, 1);
    q.sposta = null;

    // Dentro ogni scia un filo di luce, sottile come seta.
    const filo = 0.55 * (1 - morbido(u / 1.2));
    if (filo > 0)
      for (let n = 1; n < COMPONENTI.length; n++)
        for (let j = 1; j < 150; j++) {
          dove(n, j / 150);
          q.p(X[0], X[1], X[2], filo * X[3] * (1 - j / 150) ** 2, 0, 0.9);
        }
    // I componenti: arrivati al loro posto diventano le stelle di quella di Polaris.
    const resta = 1 - morbido((u - 1.5) / 0.9), M = nomi(F, 12), detti: [P3, string, number][] = [];
    COMPONENTI.forEach(({ nome }, n) => {
      const o = n * PASSI * 4, p: P3 = [scie[o], scie[o + 1], scie[o + 2]], b = lampo(c, n, t), q = t - INIZI[n];
      this.stella(p, GRANDE * (0.36 + 0.1 * b + 0.5 * morbido((u - 1.2) / 1.1) * (n ? 1 : 1.4)), 0, -0.1 + 0.05 * (n % 3), scie[o + 3] * (0.8 + 0.8 * b) * resta, n);
      detti.push([p, nome, morbido((q - 0.2) / 0.6) * (1 - morbido((q - 2.4) / 0.9)) * resta]);
    });
    F.mostra();
    detti.forEach(([p, nome, a], n) => {
      const v = F.dove(...p), dentro = v ? cl(Math.min(v[0], W - v[0], v[1], H - v[1]) / 30) : 0; // chi arriva da fuori non ha ancora un nome
      this.nomiQui[n] = v ? M.scrivi([v[0], v[1] + 34], [nome], 0.3, a * dentro, 'center', 2 * M.riga) : undefined;
    });
  }
}
