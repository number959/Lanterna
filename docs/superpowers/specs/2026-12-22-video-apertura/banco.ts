import { FILM, FINE, forza, fotogramma, GRUPPI, U } from './film';
import { haLuce, Scena } from '../../../../core/src/ui/cielo/luce';
const cv = document.querySelector('canvas')!, F = new Scena(cv);
Object.assign(window, { FILM: FILM.map((f) => [f.nome, f.posa]), GRUPPI: GRUPPI.map((g) => ({ ...g, film: g.film.map((f) => ({ nome: f.nome, dice: f.dice, posa: f.posa })) })), haLuce, U, FINE, foto: (i: number, t: number, scritte = true) => { fotogramma(F, FILM[i], t, forza(t), scritte); return F.n.n; }, costo: (i: number, t: number) => { F.muto = true; const a = performance.now(); for (let j = 0; j < 20; j++) fotogramma(F, FILM[i], t + j / 60, 0.5); F.muto = false; return (performance.now() - a) / 20; } });
