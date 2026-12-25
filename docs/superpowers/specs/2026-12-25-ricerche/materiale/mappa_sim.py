"""Simulazione della mappa dei fili: 8 fili pilotati uno alla volta attraverso Rs, terminale remoto a
stella con 8 resistenze diverse. Dice se con tolleranze vere si riconoscono permutazioni, aperti e corti.
Uso: python3 -I mappa_sim.py [tolleranza in %]"""
import itertools
import sys

import numpy as np

REMOTE = np.array([3300, 3900, 4700, 5600, 6800, 8200, 10000, 12000.0])  # piedino remoto 1..8, serie E12
RS, VDD = 10000.0, 3.3
rng = np.random.default_rng(1)
TOLL = float(sys.argv[1]) / 100 if len(sys.argv) > 1 else 0.01      # tolleranza delle resistenze


def misura(perm, aperti=(), corti=(), metri=50.0, posto=0.5):
    """Tensioni v[prova, filo] lette vicino al tester. perm[j] = piedino remoto del filo locale j."""
    n = 8
    rs = RS * rng.uniform(1 - TOLL, 1 + TOLL, n) + rng.uniform(20, 80, n)  # e uscita del chip
    rr = REMOTE * rng.uniform(1 - TOLL, 1 + TOLL, n)
    filo = metri * 0.0938 * rng.uniform(0.9, 1.4, n)                   # 9,38 ohm/100 m, con margine
    vdd = VDD * rng.uniform(0.97, 1.03)
    # nodi: 0..7 capo locale, 8..15 punto del corto, 16 centro della stella
    G = np.zeros((17, 17));
    def lega(a, b, r):
        g = 1.0 / max(r, 1e-3)
        G[a, a] += g; G[b, b] += g; G[a, b] -= g; G[b, a] -= g
    for j in range(n):
        lega(j, 8 + j, filo[j] * posto)
        if j not in aperti:
            lega(8 + j, 16, filo[j] * (1 - posto) + rr[perm[j]])
    for a, b in corti:
        lega(8 + a, 8 + b, rng.uniform(0.1, 5))
    v = np.zeros((n, n))
    for i in range(n):
        A = G + np.eye(17) * 1e-9; b = np.zeros(17)
        for j in range(n):
            A[j, j] += 1 / rs[j]; b[j] += (vdd if j == i else 0.0) / rs[j]
        v[i] = np.linalg.solve(A, b)[:n]
    # ADS1115: scarto fisso, rumore e guadagno; 47 kohm in serie su circa 6 Mohm d'ingresso
    v = v * (1 - 47e3 / 6e6) * rng.uniform(0.9985, 1.0015, n) + rng.uniform(-4e-4, 4e-4, n) + rng.normal(0, 1.5e-4, (n, n))
    return v


def interpreta(v):
    """Restituisce (stato per filo, corti, nota). Non conosce niente della simulazione."""
    n = 8
    vdd = np.median(v.sum(axis=1))                                     # la somma delle otto letture fa VDD
    pil = np.eye(n) * vdd
    cor = (pil - v) / RS                                               # corrente di ogni filo
    # vdd si affina solo coi fili che portano corrente: quelli aperti copiano il pilota
    aperti = [j for j in range(n) if np.max(np.abs(v[np.arange(n) != j, j])) < 0.02 and v[j, j] > 0.9 * vdd]
    vivi = [j for j in range(n) if j not in aperti]
    corti = [(a, b) for a, b in itertools.combinations(vivi, 2) if np.max(np.abs(v[:, a] - v[:, b])) < 0.03]
    if corti:
        return aperti, corti, None
    if len(vivi) < 3:
        return aperti, [], None
    # v = VN(prova) + I*R(filo): minimi quadrati su 8 tensioni della stella e R dei fili vivi
    m = len(vivi); A = np.zeros((n * m, n + m)); b = np.zeros(n * m); k = 0
    for i in range(n):
        for q, j in enumerate(vivi):
            A[k, i] = 1; A[k, n + q] = cor[i, j]; b[k] = v[i, j]; k += 1
    x = np.linalg.lstsq(A, b, rcond=None)[0]
    r = x[n:]
    # assegnazione migliore per differenza relativa, una resistenza per filo
    costo = np.abs(np.log(np.clip(r, 100, None)[:, None] / REMOTE[None, :]))
    scelta, errore = {}, 0.0
    for _ in range(m):
        q, p = np.unravel_index(np.argmin(costo), costo.shape)
        scelta[vivi[q]] = int(p); errore = max(errore, costo[q, p]); costo[q, :] = 9; costo[:, p] = 9
    return aperti, [], (scelta, errore)


def par(a, b):
    return a * b / (a + b)


def prova(nome, giri, genera):
    ok = 0; peggio = 0.0
    for _ in range(giri):
        perm, ap, co = genera()
        a, c, m = interpreta(misura(perm, ap, co, rng.uniform(0.5, 100), rng.uniform(0.02, 0.98)))
        if co:
            giusto = sorted(c) == sorted(tuple(sorted(x)) for x in co) and sorted(a) == sorted(ap)
        else:
            giusto = sorted(a) == sorted(ap) and m is not None and all(m[0][j] == perm[j] for j in m[0])
            if m: peggio = max(peggio, m[1])
        ok += giusto
    print(f"{nome:52s} {ok}/{giri}   scarto massimo sulla resistenza {100 * (np.exp(peggio) - 1):.1f} %")


if __name__ == "__main__":
    base = list(range(8))
    def permuta(): return list(rng.permutation(8)), (), ()
    def unaperto(k):
        return lambda: (list(rng.permutation(8)), tuple(int(x) for x in rng.choice(8, k, replace=False)), ())
    def uncorto():
        a, b = sorted(int(x) for x in rng.choice(8, 2, replace=False)); return base, (), ((a, b),)
    def duecorti():
        x = [int(t) for t in rng.permutation(8)[:4]]
        return base, (), (tuple(sorted(x[:2])), tuple(sorted(x[2:])))
    prova("cavo diritto", 2000, lambda: (base, (), ()))
    prova("fili in ordine qualunque", 4000, permuta)
    for k in range(1, 6):
        prova(f"ordine qualunque e {k} fili aperti", 2000, unaperto(k))
    prova("un corto fra due fili qualunque", 2000, uncorto)
    prova("due corti separati", 2000, duecorti)
    # terminale visto da una porta PoE: coppie in parallelo, due a due, per ogni ordine dei fili
    q = []
    for c in itertools.permutations(range(8), 4):
        a, b, d, e = REMOTE[list(c)]
        q.append(par(a, b) + par(d, e))
    print(f"terminale su una porta PoE: da {min(q)/1000:.2f} a {max(q)/1000:.2f} kohm fra le coppie; "
          f"a 57 V al massimo {57**2/min(q):.2f} W in tutto")
    pmax = 0.0
    for c in itertools.permutations(range(8), 4):
        a, b, d, e = REMOTE[list(c)]; tot = par(a, b) + par(d, e); i = 57 / tot
        for r, altra in ((a, b), (b, a), (d, e), (e, d)):
            pmax = max(pmax, (i * par(r, altra)) ** 2 / r)
    for c in itertools.combinations(range(8), 4):                      # PoE passivo su tutte e quattro le coppie
        su, giu = REMOTE[list(c)], REMOTE[[x for x in range(8) if x not in c]]
        gs, gg = (1 / su).sum(), (1 / giu).sum()
        i = 57 / (1 / gs + 1 / gg)
        pmax = max(pmax, (i / gs) ** 2 / su.min(), (i / gg) ** 2 / giu.min())
    print(f"resistenza remota piu' caricata: {pmax:.2f} W")
    print(f"tester: a 57 V nella resistenza da 10 kohm al massimo {57**2/RS:.2f} W e {57/RS*1000:.1f} mA")
