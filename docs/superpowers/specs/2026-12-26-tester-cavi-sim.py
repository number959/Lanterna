"""Il tester dei cavi provato al calcolatore: 100 kohm verso ogni filo, 100 kohm verso ogni ingresso di misura, terminale a stella da 33k a 120k.
Prende il posto di 2026-12-25-ricerche/materiale/mappa_sim.py (10 kohm, terminale da 3,3k a 12k, sedici diodi). Niente hardware: solo conti.
Uso: python3 -I 2026-12-26-tester-cavi-sim.py [tolleranza in %, 1 se manca] [bit del convertitore, 12 o 16]"""
import itertools
import sys

import numpy as np

REMOTE = np.array([33e3, 39e3, 47e3, 56e3, 68e3, 82e3, 100e3, 120e3])  # piedino in fondo 1..8, serie E12
RS = RA = 100e3                                                      # verso l'uscita e verso il convertitore
ZIN, VDD = 6e6, 3.3                                                  # ingresso del convertitore a +-4,096 V: valore tipico
TOLL = float(sys.argv[1]) / 100 if len(sys.argv) > 1 else 0.01
BIT = int(sys.argv[2]) if len(sys.argv) > 2 else 12
LSB = 8.192 / 2 ** BIT
COPPIE = ((0, 1), (2, 5), (3, 4), (6, 7))
rng = np.random.default_rng(1)


def misura(perm, aperti=(), corti=(), metri=50.0, posto=0.5, porta=None, estranea=None):
    """Le 8x8 tensioni lette, piu' le otto con tutte le uscite basse. perm[j] = piedino in fondo del filo j."""
    n = 8
    rs = RS * rng.uniform(1 - TOLL, 1 + TOLL, n) + rng.uniform(20, 80, n)
    ra = RA * rng.uniform(1 - TOLL, 1 + TOLL, n)
    zin = np.repeat(ZIN * rng.uniform(.8, 1.2, 2), 4)                # due convertitori, quattro fili ciascuno
    rr = REMOTE * rng.uniform(1 - TOLL, 1 + TOLL, n)
    filo = metri * 0.0938 * rng.uniform(0.9, 1.4, n)
    vdd = VDD * rng.uniform(0.97, 1.03)
    G = np.eye(17) * 1e-12

    def lega(a, b, r):
        g = 1.0 / max(r, 1e-3)
        G[a, a] += g; G[b, b] += g; G[a, b] -= g; G[b, a] -= g
    for j in range(n):
        lega(j, 8 + j, filo[j] * posto)
        G[j, j] += 1 / rs[j] + 1 / (ra[j] + zin[j])
        if porta is None and j not in aperti:
            lega(8 + j, 16, filo[j] * (1 - posto) + rr[perm[j]])
    if porta is not None:                                            # trasformatori: 1 ohm nella coppia; con la terminazione, 150 fra le coppie
        for a, b in COPPIE:
            lega(8 + a, 8 + b, filo[a] * (1 - posto) * 2 + rng.uniform(.3, 2))
            if porta: lega(8 + a, 16, 75)
    for a, b, r in corti:
        lega(8 + a, 8 + b, r)
    for a, b in itertools.combinations(range(n), 2):                 # isolante non perfetto
        lega(8 + a, 8 + b, 10 ** rng.uniform(7.7, 9))
    if estranea:                                                     # un alimentatore vero fra due coppie, 1 ohm di suo
        (p, q), volt = estranea
        lega(8 + p, 8 + q, 1.0)
    v = np.zeros((9, n))
    for i in range(9):
        b = np.zeros(17)
        for j in range(n): b[j] = (vdd if j == i else 0.0) / rs[j]
        if estranea: b[8 + p] += volt / 1.0; b[8 + q] -= volt / 1.0
        v[i] = np.linalg.solve(G, b)[:n] * zin / (zin + ra)
    v = np.clip(v, -.3, vdd + .3)                                    # le protezioni dentro i chip
    v = v * rng.uniform(.9975, 1.0025, n) + rng.uniform(-LSB / 2, LSB / 2, n) + rng.normal(0, 2e-3, v.shape)  # e resto del ronzio a 50 Hz
    return np.round(v / LSB) * LSB


def interpreta(v):
    """Che cosa scriverebbe lo schermo: (caso, dettagli). Non conosce niente della simulazione."""
    n = 8
    if np.max(np.abs(v[8])) > .1: return 'corrente', None
    v = v[:8] * (1 + RA / ZIN)
    carico = 1 / (RA + ZIN)
    vdd = np.median(v.sum(axis=1) + v.sum(axis=1) * RS * carico)     # quello che entra da un filo esce dagli altri
    cor = (np.eye(n) * vdd - v) / RS - v * carico
    aperti = [j for j in range(n) if abs(cor[j, j]) < 1e-6]          # pilotato, non passa corrente
    vivi = [j for j in range(n) if j not in aperti]
    corti = [(a, b) for a, b in itertools.combinations(vivi, 2) if np.max(np.abs(v[:, a] - v[:, b])) < .05]
    if all(c in corti for c in COPPIE): return 'porta', None
    if len(vivi) == 0: return 'senza', None
    vivi = [j for j in vivi if not any(j in c for c in corti)]       # degli altri si sa ancora dove arrivano
    if len(vivi) < 3: return ('corto', (corti, aperti, {})) if corti else ('incerto', None)
    m = len(vivi); A = np.zeros((n * m, n + m)); b = np.zeros(n * m); k = 0
    for i in range(n):
        for q, j in enumerate(vivi):
            A[k, i] = 1; A[k, n + q] = cor[i, j]; b[k] = v[i, j]; k += 1
    x = np.linalg.lstsq(A, b, rcond=None)[0]
    r, resto = x[n:], np.max(np.abs(A @ x - b))
    costo = np.abs(np.log(np.clip(r, 1e3, None)[:, None] / REMOTE[None, :]))
    scelta, errore = {}, 0.0
    for _ in range(m):
        q, p = np.unravel_index(np.argmin(costo), costo.shape)
        scelta[vivi[q]] = int(p); errore = max(errore, costo[q, p]); costo[q, :] = 9; costo[:, p] = 9
    if errore > np.log(1.085) or resto > .05: return 'incerto', None  # non torna: non si indovina
    return ('corto', (corti, aperti, scelta)) if corti else ('mappa', (scelta, aperti, errore))


def par(a, b): return a * b / (a + b)


def giri(nome, quanti, genera):
    giusti = incerti = 0; peggio = 0.0
    for _ in range(quanti):
        chiede, atteso = genera()
        caso, d = interpreta(misura(metri=rng.uniform(.5, 100), posto=rng.uniform(.02, .98), **chiede))
        incerti += caso == 'incerto'
        ok = caso == atteso[0]
        if ok and caso == 'mappa':
            peggio = max(peggio, d[2]); ok = sorted(d[1]) == sorted(chiede.get('aperti', ())) and all(chiede['perm'][j] == p for j, p in d[0].items())
        if ok and caso == 'corto': ok = sorted(d[0]) == sorted((a, b) for a, b, _ in chiede['corti']) and all(chiede['perm'][j] == p for j, p in d[2].items())
        giusti += ok
    print(f"{nome:46s} {giusti}/{quanti}  incerti {incerti}  scarto massimo {100 * (np.exp(peggio) - 1):.1f} %")
    return giusti, quanti


if __name__ == '__main__':
    print(f"resistenze al {TOLL * 100:g} %, convertitore a {BIT} bit ({LSB * 1000:.3f} mV per passo)")
    dritto = list(range(8))
    ordine = lambda: [int(x) for x in rng.permutation(8)]
    scelti = lambda k: tuple(sorted(int(x) for x in rng.choice(8, k, replace=False)))
    def corto():
        a, b = scelti(2); return dict(perm=ordine(), corti=((a, b, rng.uniform(.1, 5)),)), ('corto',)
    def due():
        x = [int(t) for t in rng.permutation(8)[:4]]
        return dict(perm=ordine(), corti=tuple((*sorted(q), rng.uniform(.1, 5)) for q in (x[:2], x[2:]))), ('corto',)
    e = [giri('cavo dritto', 2000, lambda: (dict(perm=dritto), ('mappa',))),
         giri('fili in ordine qualunque', 4000, lambda: (dict(perm=ordine()), ('mappa',)))]
    for k in range(1, 6): e.append(giri(f'ordine qualunque e {k} fili interrotti', 2000, lambda: (dict(perm=ordine(), aperti=scelti(k)), ('mappa',))))
    e += [giri('due fili qualunque che si toccano', 2000, corto), giri('due contatti separati', 2000, due),
          giri('porta di rete in fondo, coppie separate', 1000, lambda: (dict(perm=dritto, porta=False), ('porta',))),
          giri('porta di rete in fondo, con terminazione', 1000, lambda: (dict(perm=dritto, porta=True), ('porta',))),
          giri('niente in fondo', 1000, lambda: (dict(perm=dritto, aperti=tuple(range(8))), ('senza',))),
          giri('corrente fra due coppie, da 3 a 57 V', 1000, lambda: (dict(perm=dritto, estranea=((0, 2), rng.choice([-1, 1]) * rng.uniform(3, 57))), ('corrente',)))]
    print(f"in tutto {sum(a for a, _ in e)} giusti su {sum(b for _, b in e)}")
    print('contatto non netto fra due fili (umidita, guaina schiacciata):')
    for r in (100, 1e3, 3e3, 1e4, 3e4, 1e5, 3e5, 1e6):
        c = [interpreta(misura(dritto, corti=((*scelti(2), r),)))[0] for _ in range(400)]
        print(f"  {r / 1000:7g} kohm: " + ', '.join(f"{x} {c.count(x)}" for x in sorted(set(c))))
    # Sicurezza: che cosa vede una porta PoE, e che cosa succede a 57 V se la corrente c'e' sempre
    t = [par(*REMOTE[[a, b]]) + par(*REMOTE[[c, d]]) for a, b, c, d in itertools.permutations(range(8), 4)]
    print(f"terminale fra due coppie: da {min(t) / 1e3:.1f} a {max(t) / 1e3:.1f} kohm; a 57 V al massimo {57 ** 2 / min(t) * 1000:.0f} mW in tutto")
    print(f"tester fra due coppie: {par(RS, RA) / 1e3:.0f} kohm; per piedino al massimo {57 / RS * 1000:.2f} mA, verso i 3,3 V {57 / (par(RS, RA) / 4) * 1000:.1f} mA (massa in comune)")
    for a, b in ((22e3, 47e3), (47e3, 47e3), (10e3, 47e3)): print(f"  con {a / 1e3:g}k e {b / 1e3:g}k sarebbero {par(a, b) / 1e3:.1f} kohm e {57 / a * 1000:.1f} mA per piedino")
