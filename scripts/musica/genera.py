"""La colonna sonora di Polaris: «Stella polare». Scrive i file in core/src/ui/audio/ (servono numpy, curl e ffmpeg con libopus).

    python3 scripts/musica/genera.py [cartella dei WAV, per riascoltarli o misurarli]

La prima volta scarica gli strumenti e le voci (registrazioni.py, circa 2 GB) e li taglia nota per nota.

La musica è originale. Il tema è il segno di STARNET: La, Re, Mi, La, una nota per ogni punta della stella. Le quattro note non
cambiano mai; sotto si muovono gli accordi (Re, Si bemolle, Do, Fa, Sol, La), come il cielo che gira attorno alla Polare.
I tempi sono quelli del film (core/src/ui/apertura/regia.ts): se cambiano là, vanno cambiati qui e rifatti i file.
"""
import pathlib
import subprocess
import sys
import wave

import numpy as np

import studio as s
from studio import archi, arpa, bip, bram, eco, macchina, organo, ottoni, piatto, profondo, rovescia, scafo, spiccato, tamburi, tamburo, tamtam, vento, vetro, voci

BATTITO, APRE = 0.62, 0.9
PASSO, UNO = BATTITO / 3, APRE + 0.25
LARGO, CHIUSO = UNO + 11 * BATTITO, 4 * BATTITO
GIRO = 24 * BATTITO
MARGINE = 0.25
SEGNO = ['A', 'D', 'E', 'A']

#        sala, cosmo, quanto cede ai colpi
GRUPPI = {
    'colpi': (0.14, 0.0, 0.0),
    'pelli': (0.22, 0.0, 0.0),
    'bassi': (0.10, 0.0, 0.6),
    'macchine': (0.10, 0.06, 0.6),
    'archi': (0.32, 0.0, 0.6),
    'ostinato': (0.26, 0.0, 0.3),
    'ottoni': (0.28, 0.0, 0.0),
    'tema': (0.32, 0.05, 0.35),
    'coro': (0.42, 0.12, 0.6),
    'lontano': (0.5, 0.9, 0.0),
    'cristalli': (0.30, 0.35, 0.0),
    'vuoto': (0.15, 0.30, 0.2),
    'segnali': (0.12, 0.30, 0.0),
}


def accordo(banco, gruppo, strumento, note, t, dura, v=1.0, **k):
    for n in note:
        banco(gruppo, strumento(n, dura, **k), t, v / np.sqrt(len(note)))


def padrona(x, tetto=0.89):
    """L'ultimo passaggio: via il fango, un po' d'aria, il nastro e il limitatore."""
    return s.limita(s.nastro(s.equalizza(x, [(290, 0.6, -2.5), (3300, 0.8, 2), (10000, 0.9, 3)]), 0.7), tetto)


# ---- L'inizio: dal marchio al campo largo -----------------------------------------------------------------------------------------
#            basso, corpo dell'accordo, un battito per riga
MONTAGGIO = [
    ('D2', ['D3', 'A3', 'D4', 'A4']), ('D2', ['D3', 'A3', 'D4', 'A4']),
    ('Bb1', ['Bb2', 'F3', 'D4', 'A4']), ('Bb1', ['Bb2', 'F3', 'D4', 'A4']),
    ('C2', ['C3', 'G3', 'E4', 'G4']), ('C2', ['C3', 'G3', 'E4', 'G4']),
    ('F1', ['F3', 'C4', 'F4', 'A4']), ('F1', ['F3', 'C4', 'F4', 'A4']),
    ('G1', ['G3', 'D4', 'G4', 'Bb4']),
    ('A1', ['A3', 'D4', 'A4', 'D5']), ('A1', ['A3', 'E4', 'A4', 'E5']),
]
TAGLI = [0, 2, 3, 4, 5, 6, 7, 8, 9]


def inizio():
    b = s.Banco(LARGO + 5.8)
    q = lambda x: UNO + x * BATTITO
    # Il primo colpo apre la facciata; poi si riparte da sotto e si sale fino al campo largo.
    b.mano = [(0, 0), (q(0.6), 0), (q(1.9), -4.5), (q(4), -4), (q(8), -2), (q(10.9), -1.5), (q(11), 0)]
    # Il marchio nel vuoto: un pedale, voci lontane, una radio.
    b('vuoto', s.fondo(4.5, 0.55) * np.clip(np.arange(int(4.5 * s.SR)) / s.SR / 0.5, 0, 1) * np.clip((4.5 - np.arange(int(4.5 * s.SR)) / s.SR) / 2, 0, 1), 0)
    b('bassi', archi('D1', q(2), (0.2, 0.5), 0.5, 0.2, s.BASSI, 6, 0, 0.3), 0, 0.8)
    b('bassi', organo('D2', q(2), 0.5, 0.3), 0, 0.35)
    accordo(b, 'coro', voci, ['D3', 'A3'], 0, q(2), 0.8, forza=(0.05, 0.4, 0.25), chi=s.UOMINI, su=0.9)
    accordo(b, 'coro', voci, ['E5', 'A5'], 0, q(1), 0.35, forza=(0, 0.25, 0.1), su=1.0, giu=0.7)
    b('segnali', bip(2525, 0.24, 0.35, -0.5), 0.12)
    b('segnali', vento(0.5, 1700, 2500, 0.35, 0.3, 0.5, (-0.5, -0.5)), 0.1)
    prima = s.unisci(piatto(0.45, 0.9), *(vetro(n, 0.6, 0.8, l) for n, l in zip(('D5', 'A5', 'E6', 'A6'), (-0.6, 0.6, -0.3, 0.3))))
    b('cristalli', rovescia(prima[:, :int(1.12 * s.SR)]), UNO - 1.12, 0.55)
    # La facciata si apre: lo scafo che geme e l'aria che entra.
    b('vuoto', scafo(73.4, 1.4, 0.8), APRE)
    b('vuoto', vento(1.5, 220, 3200, 1.1, 0.35, 0.9, (-0.7, 0.7)), APRE - 0.1)
    # Il montaggio: a ogni stacco un colpo, e ogni volta di più.
    for i, k in enumerate(TAGLI):
        f, dura = max(i / 8, 0.85 * (i == 0)), (TAGLI + [11])[i + 1] - k
        b('colpi', tamburi(66, 0.6 + 0.4 * f, 4 + i // 2, 0.36 + 0.2 * f), q(k), 0.85)
        b('colpi', profondo(100, 36.7, 0.3 + 0.3 * f, 0.7 + 0.3 * f), q(k), 0.8)
        b.colpo(q(k), 0.55 + 0.4 * f)
        b('ottoni', bram(MONTAGGIO[k][0] if MONTAGGIO[k][0] != 'F1' else 'F2', dura * BATTITO * 0.72, 0.55 + 0.45 * f, 0.4 + 0.5 * f, giu=0.16), q(k), 0.9)
        # La lama di luce che passa, e i dati che legge.
        b('vuoto', vento(0.5, 800, 7000, 0.8, 0.25, 0.6, (-0.8, 0.8) if i % 2 else (0.8, -0.8)), q(k), 0.8)
        for j, n in enumerate(s.rng.choice(['A6', 'D7', 'E7', 'A7'], 3)):
            b('segnali', bip(s.hz(n), 0.035, 0.5, s.rng.uniform(-0.8, 0.8)), q(k) + PASSO * (0.5 + j / 2), 0.6)
    for j in range(5):
        b('pelli', tamburi(120 + 8 * j, 0.35 + 0.12 * j, 4, 0.2), q(9) + PASSO * (1 + j), 0.8)
    giro = ['A2', 'D3', 'E3', 'A3', 'E3', 'D3']
    for k in range(33):
        bt, f, forte = k // 3, k / 33, 0.18 if k % 3 == 0 else 0
        for ottava, da, gruppo, lato, n in ((0, 0, s.VIOLONCELLI, 0.35, 6), (1, 0, s.VIOLONCELLI, -0.1, 6), (2, 4, s.VIOLINI, -0.45, 6)):
            if bt >= da:
                b('ostinato', spiccato(s.hz(giro[k % 6]) * 2 ** ottava, 0.35 + 0.45 * f + forte, gruppo, n, lato), q(k / 3), 0.8 + 0.4 * f)
    for k in range(66):
        r, bt = s.hz(MONTAGGIO[k // 6][0]), k / 66
        r = r * 2 if r < 60 else r
        b('macchine', macchina(r * (1, 1, 2, 1, 1.5, 1)[k % 6], PASSO / 2, 0.16 + 0.5 * bt, 0.8 + 0.4 * (k % 3 == 0), 0.3 * (-1) ** k), q(k / 6), 0.55)
    for k, dura in ((0, 2), (2, 2), (4, 2), (6, 2), (8, 1), (9, 1), (10, 1)):
        basso, corpo = MONTAGGIO[k]
        f = k / 10
        d = dura * BATTITO
        b('bassi', archi(basso, d * 0.96, (0.35 + 0.4 * f, 0.45 + 0.45 * f), 0.05, 0.09, s.BASSI, 8, 0.1, 0.4), q(k), 0.9 + 0.3 * f)
        accordo(b, 'archi', archi, corpo, q(k), d, 0.45 + 0.6 * f, forza=(0.25 + 0.5 * f, 0.4 + 0.5 * f), su=0.08, giu=0.14, chi=s.VIOLONCELLI, n=8, lato=0, largo=0.8)
        if k >= 2:
            accordo(b, 'coro', voci, corpo[1:], q(k), d, 0.35 + 0.75 * f, forza=(0.2 + 0.55 * f, 0.3 + 0.65 * f), su=0.12, giu=0.18)
            accordo(b, 'coro', voci, corpo[:2], q(k), d, 0.3 + 0.6 * f, forza=(0.2 + 0.5 * f, 0.3 + 0.6 * f), chi=s.UOMINI, su=0.12, giu=0.18)
    b('archi', archi('A5', 5 * BATTITO, (0.15, 0.9), 1.2, 0.15, s.VIOLINI, 16, -0.3, 0.6, True), q(6), 0.8)
    b('archi', archi('E6', 2 * BATTITO, (0.3, 0.9), 0.4, 0.15, s.VIOLINI, 12, -0.3, 0.6, True), q(9), 0.6)
    # Il tema: le quattro note larghe dei corni, poi le ultime tre in fretta con le trombe, fino al campo largo.
    for k, dura, n, f in ((0, 2, 'A3', 0.55), (2, 2, 'D4', 0.62), (4, 2, 'E4', 0.7), (6, 2, 'A4', 0.8), (8, 1, 'Bb4', 0.85), (9, 1, 'D5', 0.9), (10, 1, 'E5', 0.95)):
        d = dura * BATTITO
        b('tema', ottoni(n, d * 0.97, (f, f + 0.08, f), s.CORNI, 8, 0.05, 0.09, -0.35, 0.35, strappo=0.3), q(k), 1.15)
        b('tema', ottoni(s.hz(n) / 2, d * 0.97, (f, f + 0.05, f), s.TROMBONI, 4, 0.05, 0.09, 0.35, 0.2, strappo=0.3), q(k), 0.7)
        if k >= 8:
            b('tema', ottoni(n, d * 0.95, (f, f, f), s.TROMBE, 4, 0.03, 0.07, 0.25, 0.25, strappo=0.4), q(k), 0.55)
    for a in (9, 11):
        b('vuoto', rovescia(piatto(0.4, 1.0)[:, :int(0.6 * s.SR)]), q(a) - 0.6, 0.5 if a == 9 else 0.9)
    b('vuoto', vento(2 * BATTITO, 300, 9000, 1.2, 0.97, 1.0), q(9), 0.8)
    # Il campo si allarga.
    colpone(b, q(11), 'D2')
    accordo(b, 'coro', voci, ['D4', 'A4', 'D5', 'E5', 'A5'], q(11), 0.9, 1.35, forza=(0.95, 0.7), su=0.03, giu=1.1)
    accordo(b, 'coro', voci, ['D3', 'A3'], q(11), 0.9, 0.9, forza=(0.9, 0.6), chi=s.UOMINI, su=0.03, giu=1.1)
    accordo(b, 'archi', archi, ['A4', 'E5', 'A5', 'E6'], q(11), 1.2, 1.0, forza=(0.9, 0.35), su=0.02, giu=1.3)
    b('tema', ottoni('A4', 1.0, (0.95, 0.6), s.CORNI, 8, 0.03, 0.7), q(11), 1.1)
    b('tema', ottoni('A5', 0.8, (0.9, 0.5), s.TROMBE, 4, 0.03, 0.5, 0.25), q(11), 0.45)
    return sfuma(padrona(b.somma(GRUPPI, dict(colpi=-11, pelli=-19, bassi=-20, macchine=-20, archi=-21.5, ostinato=-18, ottoni=-17, tema=-15, coro=-19, cristalli=-21, vuoto=-19, segnali=-27), b.canali)), 1.6), b


def colpone(b, t, nota, v=1.0):
    b('colpi', tamburi(60, 1.0, 10, 0.75), t, 1.0 * v)
    b('colpi', profondo(120, 36.7, 1.3, 1.0), t, 1.0 * v)
    b('ottoni', bram(nota, 1.1, 1.0, 0.95, 0.015, 0.7), t, 1.15 * v)
    b('vuoto', piatto(2.4, 1.0), t, 0.5 * v)
    b('vuoto', tamtam(3.2, 1.0), t, 1.1 * v)
    b('vuoto', scafo(73.4, 2.6, 0.9), t, 0.4 * v)
    b.colpo(t, 1.0)


def sfuma(x, sec):
    n = int(sec * s.SR)
    x[:, -n:] *= np.linspace(1, 0, n) ** 1.5
    return x


# ---- L'attesa: gira finché dura l'analisi, e si riempie a ogni elemento misurato ----------------------------------------------------------
#          basso, corpo, nota del tema: tre battiti per riga. Per i primi quattro il basso resta fermo sul Re.
ATTESA = [
    ('D2', ['A3', 'D4', 'E4', 'A4'], 'A3'), ('D2', ['Bb3', 'D4', 'F4', 'A4'], 'D4'), ('D2', ['G3', 'C4', 'E4', 'G4'], 'E4'), ('D2', ['G3', 'Bb3', 'D4', 'A4'], 'A4'),
    ('Bb1', ['Bb3', 'D4', 'F4', 'A4'], 'D5'), ('F2', ['A3', 'C4', 'F4', 'G4'], 'C5'), ('G1', ['Bb3', 'D4', 'G4', 'A4'], 'Bb4'), ('A1', ['A3', 'D4', 'E4', 'G4'], 'A4'),
]
ANELLO = ['D4', 'A4', 'D5', 'E5', 'A5', 'E5', 'D5', 'A4', 'E4']
CODA = 9.0


def piega(b, mira):
    """Il giro si morde la coda: quello che suona dopo la fine torna all'inizio."""
    x = b.somma(GRUPPI, mira, b.canali)
    n = int(round(GIRO * s.SR))
    y = x[:, :n].copy()
    for a in range(n, x.shape[1], n):
        p = x[:, a:a + n]
        y[:, :p.shape[1]] += p
    y = padrona(np.concatenate([y, y, y], 1), 0.6)[:, n:2 * n]
    m = int(MARGINE * s.SR)
    return np.concatenate([y[:, -m:], y, y[:, :m]], 1)


def attesa():
    sotto, sopra = s.Banco(GIRO + CODA), s.Banco(GIRO + CODA)
    q = lambda x: x * BATTITO
    b = sotto
    b('vuoto', s.fondo(GIRO + 1, 0.4) * np.minimum(np.clip(np.arange(int((GIRO + 1) * s.SR)) / s.SR, 0, 1), np.clip(GIRO + 1 - np.arange(int((GIRO + 1) * s.SR)) / s.SR, 0, 1)), 0)
    for i, (basso, corpo, n) in enumerate(ATTESA):
        t, d = q(3 * i), 3 * BATTITO
        cresce = i / 8
        b('bassi', archi(basso, d, (0.25, 0.32), 0.25, 0.3, s.BASSI, 6, 0, 0.4), t, 0.75)
        b('bassi', organo(basso, d, 0.3, 0.35), t, 0.22)
        accordo(b, 'archi', archi, corpo, t - 0.25, d + 0.1, 0.6, forza=(0.1, 0.26, 0.12), su=0.9, giu=0.7, chi=s.VIOLONCELLI, n=9, lato=0, largo=0.9)
        accordo(b, 'coro', voci, [corpo[1], corpo[3]], t - 0.1, d, 0.42, forza=(0.05, 0.3, 0.08), su=1.0, giu=0.8)
        # Il cuore del reattore: due colpi vicini, poi il vuoto.
        for j, v in ((0, 0.75), (1, 0.5)):
            b('colpi', profondo(72, 36.7, 0.24, v), t + j * PASSO * 1.5, 0.8)
            b('pelli', tamburi(66, v * 0.5, 3, 0.35, 0.55), t + j * PASSO * 1.5, 0.6)
            b.colpo(t + j * PASSO * 1.5, v * 0.6)
        r = s.hz(basso) * (2 if s.hz(basso) < 60 else 1)
        for k in range(18):
            apre = 0.17 + 0.2 * (0.5 - 0.5 * np.cos(2 * np.pi * (i * 18 + k) / 144)) + 0.1 * (k % 6 == 0)
            b('macchine', macchina(r * (1, 2, 1, 3, 1, 2)[k % 6], PASSO / 2, apre, (0.95, 0.5, 0.7, 0.5, 0.8, 0.55)[k % 6], 0.45 * (-1) ** k), t + k * PASSO / 2, 0.55)
        for k in range(9):
            f = 0.62 if k in (0, 4) else 0.42
            for x, v in ((arpa(ANELLO[k], f, 0.5 * np.sin(k * 0.7)), 0.75), (vetro(s.hz(ANELLO[k]) * 2, 0.7, f * 0.32, -0.6 * np.sin(k * 0.7)), 0.55)):
                b('cristalli', eco(x, PASSO * 1.5, 4, 0.42) if k % 2 == 0 else x, t + k * PASSO, v)
    # Una voce lontana canta il segno, prima che arrivino i corni.
    for bt, dura, n in ((1.5, 1.5, 'A4'), (3, 3, 'D5'), (6, 4, 'E5'), (12, 3, 'A5'), (15, 1.5, 'G5'), (16.5, 1.5, 'E5'), (18, 1.5, 'F5'), (19.5, 1.5, 'D5'), (21, 2.5, 'E5')):
        b('lontano', voci(n, dura * BATTITO, (0.12, 0.42, 0.15), s.DONNE, 3, 0.45, 0.45, 0.1, 0.35), q(bt))
    b('cristalli', s.morse('POLARIS', 1760, PASSO / 2, 0.24, 0.55), q(3), 0.55)
    for bt in np.arange(0, 24, 0.5):
        if s.rng.random() < 0.34:
            f, l = s.hz(s.rng.choice(['D6', 'E6', 'A6', 'D7', 'E7'])), s.rng.uniform(-0.9, 0.9)
            for j in range(s.rng.integers(1, 4)):
                b('segnali', bip(f * (1, 1.5, 1)[j], 0.04, 0.32, l, 0.6), q(bt) + j * PASSO / 2, 0.55)
    b('vuoto', s.fischio(2.8, 5200, 420, 0.34, -0.6), q(9), 0.6)
    b('vuoto', s.fischio(2.1, 7000, 700, 0.3, 0.7), q(19.5), 0.6)
    b('vuoto', scafo(41, 3.4, 0.6), q(12), 0.45)
    b('vuoto', vento(9, 260, 1100, 0.8, 0.6, 0.8, (-0.8, 0.8)), q(1), 0.5)
    b('vuoto', vento(8, 1500, 300, 0.7, 0.4, 0.8, (0.8, -0.8)), q(14), 0.5)
    b('segnali', bip(2475, 0.24, 0.22, 0.5), q(23.2), 0.6)

    b = sopra
    for i, (basso, corpo, n) in enumerate(ATTESA):
        t, d, f, g = q(3 * i), 3 * BATTITO, 0.45 + 0.4 * i / 7, 0.62 + 0.28 * i / 7
        b('ottoni', bram(basso, d * 0.8, 0.7, 0.3 + 0.35 * f, 0.08, 0.3), t, 0.6)
        b('tema', ottoni(n, d * 0.98, (g, g + 0.1, g), s.CORNI, 8, 0.1, 0.16, -0.3, 0.35, strappo=0.15), t, 1.0)
        b('tema', ottoni(s.hz(n) / 2, d * 0.98, (g, g + 0.1, g), s.TROMBONI, 4, 0.1, 0.16, 0.35, 0.2), t, 0.6)
        accordo(b, 'coro', voci, corpo, t, d, 0.95, forza=(f - 0.15, f + 0.2, f), su=0.35, giu=0.35)
        accordo(b, 'coro', voci, [s.hz(corpo[0]) / 2, s.hz(corpo[2]) / 2], t, d, 0.7, forza=(f - 0.15, f + 0.15, f), chi=s.UOMINI, su=0.3, giu=0.35)
        accordo(b, 'archi', archi, [s.hz(x) * 2 for x in corpo[1:]], t, d, 0.6, forza=(f - 0.1, f + 0.15, f), su=0.3, giu=0.3, n=9)
        for k in range(9):
            forte = 0.2 if k % 3 == 0 else 0
            b('ostinato', spiccato(ANELLO[k], f + forte, s.VIOLINI, 6, -0.45), t + k * PASSO, 1.0)
            b('ostinato', spiccato(s.hz(corpo[(0, 1, 2)[k % 3]]) / 2, f + forte, s.VIOLONCELLI, 6, 0.35), t + k * PASSO, 1.0)
            v = (1.0, 0, 0.3, 0.55, 0.3, 0.3, 0.85, 0, 0.45)[k] if i % 4 < 3 else (1.0, 0, 0.3, 0.6, 0.45, 0.5, 0.8, 0.7, 0.9)[k]
            if v > 0.5:
                b('colpi', tamburi(64, v * (0.7 + 0.3 * f), 5, 0.42), t + k * PASSO, 0.75)
                b('colpi', profondo(95, 36.7, 0.28, v), t + k * PASSO, 0.5)
                b.colpo(t + k * PASSO, 0.5 * v)
            elif v:
                b('pelli', tamburi(135 + 12 * (k % 3), v, 4, 0.16), t + k * PASSO, 0.8)
    b('vuoto', rovescia(piatto(0.7, 1.0)[:, :int(1.6 * s.SR)]), q(24) - 1.6, 0.6)
    b('vuoto', piatto(2.0, 0.8), 0, 0.45)
    base = piega(sotto, dict(colpi=-24, pelli=-28, bassi=-29, macchine=-28.5, archi=-31, coro=-33, lontano=-31, cristalli=-28, vuoto=-33, segnali=-36))
    piena = piega(sopra, dict(colpi=-18.5, pelli=-24, ottoni=-25.5, tema=-20.5, archi=-27, ostinato=-23.5, coro=-24.5, vuoto=-27))
    return base, piena, sotto, sopra


# ---- Il finale: gli elementi volano insieme, la stella si accende ----------------------------------------------------------------------
def finale():
    b = s.Banco(CHIUSO + 11.0)
    q = lambda x: x * BATTITO
    D = CHIUSO - 0.13
    # La corsa sale ma resta sotto: il colpo deve arrivare da un gradino più in basso, dopo un respiro.
    b.mano = [(0, -5), (CHIUSO - 0.14, -7), (CHIUSO - 0.12, -30), (CHIUSO - 0.02, -30), (CHIUSO - 0.005, 0)]
    # La corsa: tutto sul La, sempre più forte e sempre più in fretta.
    for n, v in (('A1', 1.0), ('A2', 0.7)):
        b('bassi', archi(n, D, (0.25, 0.5, 1.0), 0.3, 0.03, s.BASSI, 8, 0, 0.5, True), 0, 1.1 * v)
    for n, v in (('A1', 0.9), ('E2', 0.6), ('A2', 0.8)):
        b('ottoni', ottoni(n, D, (0.1, 0.35, 1.0), s.TROMBONI, 6, 0.5, 0.03, 0.3, 0.4), 0, 0.8 * v)
    for n in ('A3', 'D4', 'E4'):
        b('tema', ottoni(n, q(2.5), (0.12, 0.35, 0.7), s.CORNI, 6, 0.4, 0.05), 0, 0.6)
    for n in ('A3', 'D4', 'E4', 'A4'):
        b('tema', ottoni(n, D - q(2.5), (0.7, 1.0), s.CORNI, 6, 0.03, 0.03), q(2.5), 0.6)
    accordo(b, 'coro', voci, ['A3', 'D4', 'E4', 'A4'], 0, q(2.5), 1.1, forza=(0.1, 0.35, 0.65), su=0.6, giu=0.05)
    accordo(b, 'coro', voci, ['A3', 'D4', 'E4', 'A4', 'E5', 'A5'], q(2.5), D - q(2.5), 1.5, forza=(0.65, 1.0), su=0.04, giu=0.03)
    accordo(b, 'coro', voci, ['A2', 'E3'], 0, D, 0.9, forza=(0.1, 0.4, 1.0), chi=s.UOMINI, su=0.6, giu=0.03)
    accordo(b, 'archi', archi, ['A4', 'E5', 'A5'], 0, D, 1.2, forza=(0.15, 0.4, 1.0), su=0.5, giu=0.03, tremolo=True)
    scala = ['A3', 'D4', 'E4', 'A4', 'D5', 'E5', 'A5', 'D6', 'E6']
    quando = lambda i: D * (1 - (1 - i / 27) ** 1.45)
    for i in range(27):
        f, g = s.hz(scala[i % 9]) * (0.5, 0.75, 1)[i // 9] * (1 if i // 9 != 1 else 4 / 3), i / 27
        b('ostinato', spiccato(f, 0.45 + 0.5 * g, s.VIOLINI, 7, -0.4 + 0.5 * (i % 2), lungo=0.09), quando(i), 0.9 + 0.5 * g)
        b('cristalli', vetro(f * 2, 0.35, 0.22 + 0.3 * g, 0.7 * np.sin(i)), quando(i), 0.7)
    t, passo = 0.0, PASSO
    while t < D - 0.02:
        g = t / D
        b('pelli', tamburi(75 + 45 * g, 0.25 + 0.75 * g ** 1.5, 4, 0.2), t, 1.0)
        passo = PASSO if g < 0.35 else PASSO / 2 if g < 0.72 else PASSO / 4
        t += passo
    for k in range(4):
        b('colpi', tamburi(64, 0.55 + 0.15 * k, 6, 0.4), q(k), 0.7)
        b('colpi', profondo(95, 27.5, 0.3, 0.5 + 0.15 * k), q(k), 0.7)
        b.colpo(q(k), 0.35)
    b('macchine', s.raggio(D, 55, 880, 1.0, (-0.6, 0.6), 0.985), 0, 0.9)
    b('vuoto', vento(CHIUSO - 0.05, 180, 9500, 1.6, 0.97, 1.1, (-0.4, 0.4), 2), 0, 0.9)
    b('vuoto', rovescia(piatto(0.5, 1.1)[:, :int(1.3 * s.SR)]), CHIUSO - 1.32, 0.8)
    # La stella si accende: il tema, una nota per punta, e sotto Re, Si bemolle, Do, Re.
    c = CHIUSO
    colpone(b, c, 'D2', 1.1)
    CADENZA = [(0, 1, 'D2', ['D3', 'A3', 'D4', 'F#4', 'A4'], 'A4', 0.92), (1, 1, 'Bb1', ['Bb2', 'F3', 'D4', 'F4', 'Bb4'], 'D5', 0.9), (2, 1, 'C2', ['C3', 'G3', 'C4', 'E4', 'G4'], 'E5', 0.95), (3, 4.6, 'D2', ['D3', 'A3', 'D4', 'F#4', 'A4'], 'A5', 1.0)]
    for k, dura, basso, corpo, n, f in CADENZA:
        t, d, lungo = c + q(k), dura * BATTITO, k == 3
        giu = 1.2 if lungo else 0.08
        fz = (f, f * 0.85, f * 0.45) if lungo else (f, f, f)
        if k in (1, 2):
            b('ottoni', bram(basso, d * 0.8, 1.0, 0.8, 0.02, 0.12), t, 1.0)
            b('colpi', tamburi(64, 0.9, 7, 0.45), t, 0.85)
            b('colpi', profondo(105, 36.7, 0.45, 0.9), t, 0.8)
            b.colpo(t, 0.6)
        if lungo:
            colpone(b, t, basso, 1.15)
            b('bassi', archi('D1', d, fz, 0.03, giu, s.BASSI, 6, 0, 0.4), t, 0.9)
        b('bassi', archi(basso, d * 0.98, fz, 0.03, giu, s.BASSI, 8, 0, 0.5), t, 1.2)
        accordo(b, 'archi', organo, [basso] + corpo, t, d * 0.97, 1.1, su=0.02, giu=giu * 0.8)
        accordo(b, 'archi', archi, corpo[2:] + [s.hz(corpo[2]) * 2, s.hz(corpo[4]) * 2], t, d * 0.98, 1.5, forza=fz, su=0.04, giu=giu)
        accordo(b, 'coro', voci, corpo[2:] + [s.hz(corpo[2]) * 2] + ([n] if lungo else []), t, d * 0.98, 1.9, forza=fz, su=0.04, giu=giu)
        accordo(b, 'coro', voci, corpo[:3], t, d * 0.98, 1.2, forza=fz, chi=s.UOMINI, su=0.04, giu=giu)
        b('tema', ottoni(s.hz(n) / 2, d * 0.97, fz, s.CORNI, 10, 0.03, giu * 0.7, -0.35, 0.35, strappo=0.35), t, 1.7)
        b('tema', ottoni(n, d * 0.97, fz, s.TROMBE, 5, 0.025, giu * 0.6, 0.2, 0.3, strappo=0.4), t, 0.85)
        b('tema', ottoni(s.hz(n) / 4, d * 0.97, fz, s.TROMBONI, 5, 0.03, giu * 0.7, 0.35, 0.2, strappo=0.3), t, 0.9)
        b('cristalli', vetro(s.hz(n) * 2, 1.6, 0.8, (0, 0.6, 0, -0.6)[k]), t, 0.8)
    for k in (2 + 1 / 3, 2 + 2 / 3):
        b('pelli', tamburi(95, 0.9, 6, 0.25), c + q(k), 0.9)
    # Quello che resta: l'anello che gira piano, un'eco di sonar, la radio che chiude.
    for k in range(27):
        g = max(0, 1 - k / 27) ** 1.3
        n, t = ANELLO[k % 9], c + q(3) + k * PASSO * (1 + 0.012 * k)
        b('ostinato', spiccato(s.hz(n), 0.6 * g + 0.1, s.VIOLINI, 6, -0.4), t, 0.9 * g)
        b('cristalli', arpa(n, 0.7 * g + 0.1, 0.5 * np.sin(k * 0.7)), t, 0.7)
        b('cristalli', vetro(s.hz(n) * 2, 0.9, 0.3 * g + 0.05, -0.6 * np.sin(k * 0.7)), t, 0.6)
    accordo(b, 'archi', archi, ['D5', 'A5', 'E6'], c + q(5), 3.2, 0.7, forza=(0.1, 0.25, 0.05), su=1.5, giu=1.2)
    accordo(b, 'coro', voci, ['D4', 'A4', 'E5'], c + q(6), 2.6, 0.6, forza=(0.05, 0.25, 0.05), su=1.4, giu=1.2)
    b('bassi', organo('D2', 5.5, 0.5, 0.9), c + q(3), 0.45)
    for j in range(3):
        b('segnali', eco(vetro('A5', 1.2, 0.5 / (1 + j), 0), 0.31, 4, 0.45), c + q(8.5 + 2.5 * j), 0.5)
    b('segnali', bip(2475, 0.24, 0.16, 0.5), c + 7.6, 0.6)
    return sfuma(padrona(b.somma(GRUPPI, dict(colpi=-10.5, pelli=-15, bassi=-20, macchine=-19, archi=-20, ostinato=-18.5, ottoni=-17, tema=-13.5, coro=-17.5, cristalli=-20, vuoto=-17, segnali=-29), b.canali)), 2.5), b


def scrivi(x, file):
    with wave.open(str(file), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(s.SR)
        w.writeframes((np.clip(x.T, -1, 1) * 32767 + s.rng.uniform(-0.5, 0.5, x.T.shape)).round().astype('<i2').tobytes())


# ---- I suoni dell'interfaccia: la stessa orchestra, in piccolo --------------------------------------------------------------------------
STELLE = ['A4', 'D5', 'E5', 'A5']
LATI = [0, 0.45, 0, -0.45]
SUONI = {}


def suono(nome, dura, forte, **mira):
    """Un suono lungo `dura` secondi e forte `forte` LUFS; mira = quanto è forte ogni gruppo rispetto agli altri."""
    def registra(scrive):
        b = s.Banco(dura)
        scrive(b)
        x = padrona(b.somma(GRUPPI, {k: v - 20 for k, v in mira.items()}))
        # Si taglia dove non si sente più niente: ogni suono resta in memoria finché Polaris è aperto.
        p = np.abs(x).max(0)
        x = x[:, :np.flatnonzero(p > p.max() * 0.004)[-1] + 1]
        x = sfuma(x * 10 ** ((forte - s.lufs(x)[2]) / 20), min(0.35, x.shape[1] / s.SR / 3))
        SUONI[nome] = s.limita(x, 0.89)
    return registra


def corto(f, giu, v=1.0, schiocco=1.0, lato=0.0):
    """Un relè: metallo piccolo che scatta."""
    return tamburo(f, v, giu, lato, schiocco)[:, :int((giu * 4 + 0.03) * s.SR)]


@suono('tap', 0.16, -29, colpi=0, cristalli=-3)
def _(b):
    b('colpi', corto(210, 0.022, 0.8, 1.2), 0)
    b('cristalli', vetro('D7', 0.03, 0.6), 0.002)


@suono('tacca', 0.07, -35, cristalli=0)
def _(b):
    b('cristalli', vetro('A7', 0.012, 0.6), 0)
    b('cristalli', bip(2637, 0.012, 0.4), 0)


@suono('scatto', 0.2, -28, colpi=0, segnali=-8)
def _(b):
    b('colpi', corto(150, 0.03, 0.9, 1.5), 0)
    b('colpi', corto(230, 0.02, 0.6, 1.5), 0.058)
    b('segnali', bip(2350, 0.03, 0.5), 0.058)


@suono('open', 1.3, -26, vuoto=-4, cristalli=0, coro=-6, colpi=-4)
def _(b):
    b('vuoto', vento(0.4, 400, 5200, 1, 0.7, 0.8, (-0.4, 0.4)), 0)
    b('colpi', profondo(60, 73.4, 0.12, 0.6), 0)
    b('cristalli', eco(vetro('A5', 0.4, 0.7, -0.3) + vetro('E6', 0.4, 0.4, 0.3), 0.14, 3, 0.4), 0.1)
    b('coro', voci('A4', 0.25, (0.1, 0.4), n=6, su=0.15, giu=0.25), 0.05)


@suono('success', 1.7, -23, cristalli=0, archi=-7, coro=-5, segnali=-14)
def _(b):
    for k, n in enumerate(('E5', 'A5')):
        b('cristalli', arpa(n, 0.8, 0.4 * k - 0.2), k * 0.16)
        b('cristalli', vetro(s.hz(n) * 2, 0.7, 0.4, 0.2 - 0.4 * k), k * 0.16)
    accordo(b, 'archi', archi, ['D4', 'A4'], 0.1, 0.4, 1, forza=(0.2, 0.5), su=0.2, giu=0.35)
    accordo(b, 'coro', voci, ['D4', 'A4', 'E5'], 0.12, 0.4, 1, forza=(0.2, 0.55), n=8, su=0.2, giu=0.3)
    b('segnali', bip(3520, 0.03, 0.5, 0.4), 0.32)


@suono('complete', 3.8, -16.5, colpi=1, ottoni=-5, tema=0, coro=-2, archi=-6, cristalli=-5, vuoto=-6)
def _(b):
    p = 0.2
    b('vuoto', rovescia(piatto(0.25, 1)[:, :int(0.3 * s.SR)]), 0)
    for k, n in enumerate(SEGNO):
        n = STELLE[k]
        d = p * 0.95 if k < 3 else 1.1
        b('tema', ottoni(s.hz(n) / 2, d, (0.8, 0.75, 0.4), s.CORNI, 7, 0.03, 0.08 if k < 3 else 0.5, strappo=0.4), 0.3 + k * p)
        b('tema', ottoni(n, d, (0.7, 0.6, 0.3), s.TROMBE, 3, 0.025, 0.07 if k < 3 else 0.4, 0.25), 0.3 + k * p, 0.45)
        b('cristalli', vetro(s.hz(n) * 2, 0.9, 0.6, LATI[k]), 0.3 + k * p)
    b('colpi', tamburi(66, 0.7, 5, 0.35), 0.3)
    t = 0.3 + 3 * p
    b('colpi', tamburi(60, 1, 8, 0.6), t)
    b('colpi', profondo(110, 36.7, 0.8, 0.9), t)
    b.colpo(t, 0.7)
    b('ottoni', bram('D2', 0.7, 1, 0.8, 0.02, 0.5), t)
    b('vuoto', piatto(1.4, 1), t, 0.6)
    accordo(b, 'coro', voci, ['D4', 'F#4', 'A4', 'D5'], t, 0.9, 1, forza=(0.85, 0.3), su=0.04, giu=0.6)
    accordo(b, 'archi', archi, ['D4', 'A4', 'E5', 'A5'], t, 0.9, 1, forza=(0.8, 0.3), su=0.04, giu=0.6)


@suono('warn', 1.4, -22, tema=0, cristalli=-6, macchine=-6)
def _(b):
    for k, n in enumerate(('D4', 'Bb3')):
        b('tema', ottoni(n, 0.15, (0.6, 0.45), s.CORNI, 5, 0.02, 0.12 + 0.12 * k), k * 0.19)
        b('cristalli', vetro(s.hz(n) * 4, 0.35, 0.5), k * 0.19)
    b('macchine', macchina('D2', 0.45, 0.45, 1), 0.19)


@suono('error', 1.7, -20, tema=0, ottoni=-2, macchine=-5, vuoto=-9, colpi=-2)
def _(b):
    b('tema', ottoni('A3', 0.13, (0.7, 0.5), s.TROMBONI, 5, 0.02, 0.08), 0)
    for n in ('Eb3', 'D3'):
        b('tema', ottoni(n, 0.35, (0.75, 0.35), s.TROMBONI, 5, 0.02, 0.2), 0.17)
    b('ottoni', bram('D2', 0.35, 1, 0.55, 0.02, 0.25), 0.17)
    b('macchine', macchina('Eb2', 0.6, 0.6, 1), 0.17)
    b('colpi', tamburi(58, 0.9, 5, 0.3), 0.17)
    b('vuoto', vento(0.9, 1800, 120, 1, 0.12), 0.17)


# La connessione è caduta: si deve sentire dall'altra stanza.
@suono('alert', 0.95, -13, macchine=0, tema=-3, colpi=-6)
def _(b):
    for k in range(4):
        n = 'E5' if k % 2 else 'A5'
        b('macchine', macchina(n, 0.13, 0.95, 1), k * 0.18)
        b('tema', ottoni(n, 0.11, (0.95, 0.9), s.TROMBE, 4, 0.01, 0.03), k * 0.18)
        b('colpi', corto(120, 0.05, 1, 1.4), k * 0.18)


for _i, (_n, _l) in enumerate(zip(STELLE, LATI)):
    # Si vola dentro una stella: l'aria che sale, la spinta, e la sua nota che si apre.
    @suono(f'stella{_i}', 2.5, -18.5, vuoto=-3, colpi=1, cristalli=0, coro=-3, tema=-6, macchine=-9)
    def _(b, n=_n, l=_l):
        b('vuoto', vento(0.75, 160, 5200, 1, 0.62, 0.9, (l, 0)), 0)
        b('vuoto', rovescia(vetro(s.hz(n) * 2, 0.3, 1, l)[:, :int(0.4 * s.SR)]), 0.02, 1.2)
        b('macchine', s.raggio(0.44, 73.4, 293.7, 1, (l, 0), 0.95), 0)
        t = 0.42
        b('colpi', profondo(95, 36.7, 0.45, 0.9), t)
        b('colpi', tamburi(70, 0.6, 4, 0.3), t)
        b('cristalli', vetro(n, 1.1, 0.9), t)
        b('cristalli', eco(s.unisci(vetro(s.hz(n) * 2, 0.7, 0.35, -0.4), arpa(n, 0.7, 0.3)), 0.155, 4, 0.42), t)
        b('coro', voci(n, 0.5, (0.65, 0.2), n=10, su=0.05, giu=0.45), t)
        b('coro', voci(s.hz(n) / 2, 0.5, (0.6, 0.2), n=8, su=0.05, giu=0.45), t, 0.7)
        b('tema', ottoni(s.hz(n) / 2, 0.4, (0.6, 0.3), s.CORNI, 5, 0.04, 0.35), t)

    @suono(f'tocco{_i}', 1.6, -22, cristalli=0, segnali=-13, colpi=-6)
    def _(b, n=_n, l=_l):
        b('cristalli', vetro(n, 0.8, 0.8, l), 0)
        b('cristalli', eco(s.unisci(arpa(n, 0.7, -l), vetro(s.hz(n) * 2, 0.5, 0.3, -l)), 0.155, 3, 0.36), 0)
        b('segnali', bip(s.hz(n) * 4, 0.025, 0.6, l), 0)
        b('colpi', profondo(80, 55, 0.12, 0.6), 0)

    # Una stella guarisce: la corda torna intonata, e sopra si accendono le scintille.
    @suono(f'guarita{_i}', 2.7, -18, archi=-3, cristalli=0, coro=-2, colpi=-2, tema=-6)
    def _(b, n=_n, l=_l):
        f = s.hz(n)
        t = np.arange(int(0.75 * s.SR)) / s.SR
        q = np.clip(t / 0.42, 0, 1)
        corda = s.sezione(s.VIOLINI, f * 2 ** (-(1 - q ** 0.6) * 90 / 1200), np.clip(t / 0.08, 0, 1) * np.clip((0.75 - t) / 0.3, 0, 1) * 0.2, 0.35 + 0.4 * q, 10, l, dentro=True)
        b('archi', corda, 0)
        t = 0.42
        b('colpi', profondo(90, 36.7, 0.35, 0.7), t)
        b('cristalli', vetro(f, 1.0, 0.8, l), t)
        for k, r in enumerate((1.5, 2, 3, 4)):
            b('cristalli', vetro(f * r, 0.6, 0.5 / (1 + 0.4 * k), l + (0.4 if k % 2 else -0.4) if abs(l) < 0.6 else l), t + 0.05 + k * 0.078)
        accordo(b, 'coro', voci, [f / 2, f], t, 0.6, 1, forza=(0.7, 0.25), n=9, su=0.06, giu=0.5)
        accordo(b, 'coro', voci, ['D3', 'A3'], t, 0.6, 0.6, forza=(0.6, 0.25), chi=s.UOMINI, n=6, su=0.06, giu=0.5)
        b('tema', ottoni(f / 2, 0.5, (0.65, 0.3), s.CORNI, 5, 0.04, 0.4), t)


@suono('chiudi', 1.3, -23, vuoto=-1, colpi=-1, cristalli=-3, coro=-8)
def _(b):
    b('vuoto', vento(0.7, 3600, 150, 1, 0.22, 0.9), 0)
    b('colpi', profondo(80, 36.7, 0.22, 0.7), 0.05)
    b('cristalli', arpa('D4', 0.8), 0)
    b('cristalli', vetro('D5', 0.5, 0.4), 0)
    b('coro', voci('D4', 0.2, (0.3, 0.1), n=6, su=0.05, giu=0.25), 0)


# Il cielo gira attorno alla Polare: passa da sinistra a destra (al contrario si scambiano i canali) e si aggancia.
@suono('gira', 2.6, -18.5, vuoto=0, archi=-4, coro=-4, ottoni=-5, colpi=1, cristalli=-8, segnali=-14)
def _(b):
    b('vuoto', vento(1.2, 160, 1900, 1, 0.55, 1.1, (-0.9, 0.9)), 0)
    b('vuoto', vento(1.25, 900, 6500, 0.7, 0.6, 0.7, (-0.9, 0.9)), 0)
    b('vuoto', scafo(55, 1.2, 0.8), 0, 0.5)
    b('ottoni', ottoni('D2', 1.0, (0.1, 0.75, 0.25), s.TROMBONI, 7, 0.4, 0.3, 0, 0.6), 0)
    accordo(b, 'archi', archi, ['D3', 'A3', 'E4', 'A4'], 0, 1.0, 1, forza=(0.1, 0.8, 0.3), su=0.55, giu=0.4, chi=s.VIOLONCELLI, largo=0.9, lato=0)
    accordo(b, 'coro', voci, ['A3', 'E4', 'A4'], 0, 1.0, 1, forza=(0.05, 0.7, 0.2), n=9, su=0.55, giu=0.4)
    for k in range(9):
        b('segnali', bip(s.hz(ANELLO[k]) * 4, 0.02, 0.6, -0.8 + 0.2 * k), 0.1 + k * 0.1)
    b('colpi', corto(70, 0.12, 1, 0.9), 1.06)
    b('colpi', profondo(85, 36.7, 0.3, 0.8), 1.06)
    b('cristalli', vetro('A5', 0.7, 0.6), 1.06)


SUONI['rigira'] = SUONI['gira'][::-1]


@suono('casa', 2.9, -18.5, vuoto=-3, coro=0, archi=-3, colpi=0, cristalli=-3, bassi=-6)
def _(b):
    b('vuoto', vento(1.0, 2600, 170, 1, 0.3, 1.0), 0)
    b('colpi', profondo(100, 36.7, 0.5, 0.8), 0.3)
    accordo(b, 'coro', voci, ['D3', 'A3', 'D4', 'A4'], 0, 0.9, 1, forza=(0.2, 0.65, 0.15), n=9, su=0.35, giu=0.6)
    accordo(b, 'archi', archi, ['D4', 'A4', 'E5'], 0, 0.9, 1, forza=(0.2, 0.6, 0.15), su=0.35, giu=0.6)
    b('bassi', organo('D2', 1.0, 0.3, 0.6), 0)
    for k, n in enumerate(('A5', 'E5', 'D5')):
        b('cristalli', vetro(n, 1.1, 0.7, 0.4 - 0.4 * k), 0.02 + k * 0.15)
        b('cristalli', arpa(s.hz(n) / 2, 0.6, 0.4 - 0.4 * k), 0.02 + k * 0.15)


# Il raggio della Polare che riscrive la pagina: ogni stella suona quando la tocca (vedi tocco).
@suono('raggio', 2.6, -18, macchine=0, vuoto=0, colpi=0, coro=-5, segnali=-10)
def _(b):
    b('macchine', s.raggio(1.25, 73.4, 587.3, 1, (-0.9, 0.9), 0.93), 0)
    b('macchine', s.raggio(1.25, 110, 880, 0.7, (0.9, -0.9), 0.93), 0)
    b('vuoto', vento(1.3, 420, 8200, 1, 0.88, 0.8, (-0.9, 0.9)), 0)
    b('colpi', profondo(110, 36.7, 0.5, 0.9), 0)
    b('colpi', tamburi(68, 0.7, 5, 0.35), 0)
    accordo(b, 'coro', voci, ['D4', 'A4', 'E5'], 0, 1.2, 1, forza=(0.1, 0.4, 0.8), n=9, su=0.8, giu=0.35)
    for k in range(16):
        b('segnali', bip(s.hz(s.rng.choice(['A6', 'D7', 'E7', 'A7'])), 0.025, 0.6, -0.9 + k * 0.12), k * 0.0775)
    b('colpi', profondo(85, 36.7, 0.3, 0.6), 1.24)


# La nota di una risposta: si suona più alta o più bassa cambiando velocità. È un Re.
@suono('risposta', 0.75, -23, cristalli=0, archi=-6)
def _(b):
    b('cristalli', vetro('D5', 0.22, 0.9), 0)
    b('cristalli', arpa('D5', 0.6, 0, 0.3), 0)
    b('archi', organo('D5', 0.08, 0.02, 0.12), 0)


@suono('manca', 1.2, -23, macchine=0, vuoto=-4, tema=-4)
def _(b):
    b('macchine', macchina('Eb2', 0.4, 0.4, 1) + macchina('D2', 0.4, 0.4, 1), 0)
    b('tema', ottoni('Eb3', 0.25, (0.5, 0.2), s.TROMBONI, 4, 0.03, 0.2), 0)
    b('vuoto', vento(0.8, 900, 140, 1, 0.1), 0)


# Un elemento della rete misurato, mentre si aspetta: la telemetria, poi la sua campana. È un Re anche questo.
@suono('misura', 2.0, -21, segnali=-6, cristalli=0, colpi=-4)
def _(b):
    for k, f in enumerate((1760, 2349.3)):
        b('segnali', bip(f, 0.04, 0.8, 0.3 * (-1) ** k, 0.5), k * 0.075)
    b('cristalli', vetro('D5', 1.0, 0.8), 0.15)
    b('cristalli', eco(vetro('D6', 0.7, 0.45), PASSO, 4, 0.45), 0.15)
    b('colpi', profondo(80, 55, 0.15, 0.6), 0.15)


# Sotto la nota di una stella malata: qualcosa che non gira.
@suono('guasto', 1.3, -24, macchine=0, ottoni=-1)
def _(b):
    b('macchine', macchina('D2', 0.75, 0.35, 1) + macchina('Eb2', 0.75, 0.35, 0.8), 0)
    b('ottoni', bram('D2', 0.35, 0.8, 0.35, 0.08, 0.3), 0)


# ---- I file --------------------------------------------------------------------------------------------------------------------------
QUI = pathlib.Path(__file__).resolve().parents[2] / 'core/src/ui/audio'


def codifica(x, nome, kbit, wav):
    scrivi(x, wav / f'{nome}.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav / f'{nome}.wav', '-c:a', 'libopus', '-b:a', f'{kbit}k', '-vbr', 'on', '-map_metadata', '-1', '-bitexact', QUI / f'{nome}.ogg'], check=True)


def main(wav):
    QUI.mkdir(exist_ok=True)
    wav.mkdir(parents=True, exist_ok=True)
    sotto, sopra, *_ = attesa()
    for nome, x in (('inizio', inizio()[0]), ('attesa', sotto), ('piena', sopra), ('finale', finale()[0])):
        codifica(x, nome, 112, wav)
    pezzi, indice, t, vuoto = [], {}, 0.0, np.zeros((2, int(0.08 * s.SR)))
    for nome, x in SUONI.items():
        indice[nome] = [round(t, 4), round(x.shape[1] / s.SR, 4)]
        pezzi += [x, vuoto]
        t += (x.shape[1] + vuoto.shape[1]) / s.SR
    codifica(np.concatenate(pezzi, 1), 'suoni', 88, wav)
    righe = ''.join(f'  {k}: [{da}, {dura}],\n' for k, (da, dura) in indice.items())
    (QUI / 'indice.ts').write_text(f"""// Scritto da scripts/musica/genera.py: non si cambia a mano.

/** Dove sta ogni suono in suoni.ogg: da quale secondo e per quanto. */
export const INDICE = {{
{righe}}} as const;

/** L'attesa gira su sé stessa: quanto dura un giro e quanto margine c'è prima e dopo, in secondi. */
export const GIRO_ATTESA = {{ dura: {round(GIRO, 4)}, margine: {MARGINE} }};
""")


if __name__ == '__main__':
    main(pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/polaris-musica'))
