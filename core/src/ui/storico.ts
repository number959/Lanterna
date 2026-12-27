import { useEffect, useMemo, useRef, useState } from 'react';
import type { Analysis, Scan } from '../engine';
import { qui } from '../engine/dispositivo';
import { ricordaAnalisi, type VoceStorico } from './api';
import type { Tono } from './cielo/figure';
import { STELLE, type PaginaAnalisi } from './cielo/frasi';
import { elenco, quadro, type Quadro, type Stella } from './cielo/stelle';
import { fa, type Momento } from './cielo/tempo';
import { MAX_SAMPLES, type MonitorSample } from './monitor';
import { TELEFONO } from './telefono';

// Le analisi già fatte su questo PC e su questa rete. Le ricorda l'agente (storico.json): di ogni stella solo il giudizio e il
// valore breve, quindi quando si torna indietro il resto non si inventa.

type Pagina = PaginaAnalisi | 'overview';
const PAGINE = ['overview', ...Object.keys(STELLE)] as Pagina[];

/** Quello che si ricorda di un'analisi. */
export const stelleDa = (s: Scan, a: Analysis): VoceStorico['stelle'] => Object.fromEntries(PAGINE.filter((p) => p !== (qui(s) === 'telefono' ? 'pc' : 'telefono')).map((p) => [p, quadro(p, s, a).stelle.map((x) => [x.tono, x.breve])]));

/** Le analisi già fatte, dalla più vecchia. Con `s` nullo (dimostrazione, rapporto aperto da file) non si ricorda e non si mostra niente. */
export function useStorico(s: Scan | null, a: Analysis | null): VoceStorico[] {
  const [voci, setVoci] = useState<VoceStorico[]>([]), quale = s?.agent.startedAt;
  // Un test di velocità o una prova di memoria cambiano le stelle dell'analisi: si riscrive la sua voce.
  const stelle = useMemo(() => (s && a ? JSON.stringify(stelleDa(s, a)) : ''), [s, a]);
  useEffect(() => {
    if (!quale || !stelle) return;
    let vivo = true;
    // Se l'agente non può scrivere, la striscia non c'è: il resto della pagina non cambia.
    ricordaAnalisi(quale, JSON.parse(stelle)).then((v) => vivo && setVoci(v), () => undefined);
    return () => void (vivo = false);
  }, [quale, stelle]);
  return useMemo(() => (quale && stelle ? finoA(voci, { quando: quale, stelle: JSON.parse(stelle) }) : NESSUNA), [voci, quale, stelle]);
}
const NESSUNA: VoceStorico[] = [];

/** Le analisi fino a questa, che si sta guardando: è sempre l'ultima, anche mentre l'agente la scrive. Quelle con una data più avanti le
    ha scritte un orologio sbagliato. */
export const finoA = (voci: VoceStorico[], questa: VoceStorico): VoceStorico[] => [...voci.filter((x) => Date.parse(x.quando) < Date.parse(questa.quando)), questa];

// Sul telefono, prima che ci fosse la pagina «Telefono», le quattro punte della Panoramica erano altre.
export const momentiDi = (voci: readonly VoceStorico[], p: string): Momento[] =>
  voci.filter((v) => v.stelle[p] && (p !== 'overview' || !TELEFONO || v.stelle.telefono)).map((v) => ({ quando: Date.parse(v.quando), toni: v.stelle[p].map(([tono]) => tono) }));

/** Come stavano le quattro linee del Monitor a ogni misura della sessione. */
export function useMisure(misure: readonly MonitorSample[], q: Quadro): Momento[] {
  const gia = useRef<Momento[]>([]);
  return useMemo(() => {
    const u = misure[misure.length - 1], v = gia.current;
    if (!u) return (gia.current = []);
    // In pausa le stelle si spengono, ma l'ultima misura resta quella che era.
    if (v[v.length - 1]?.quando === u.t) return v;
    return (gia.current = [...v, { quando: u.t, toni: q.stelle.map((s) => s.tono) }].slice(-MAX_SAMPLES));
  }, [misure, q]);
}

const ALLORA: Record<Tono, string> = { ok: 'Andava bene', attenzione: 'Era da controllare', problema: 'C’era un problema', niente: 'Non misurato', attesa: '' };

/** Le stelle di una pagina com'erano in un'analisi passata; `oggi` presta i nomi e dice come stanno adesso. */
export function allora(v: VoceStorico['stelle'][string], quando: number, oggi: Quadro, adesso = Date.now()): Quadro {
  const stelle = oggi.stelle.map((s, i): Stella => {
    const [tono, breve] = v[i];
    return {
      id: s.id, nome: s.nome, che: 'Di allora restano solo il giudizio e il numero.', va: s.va, tono, titolo: ALLORA[tono], sotto: breve, breve, perche: `Adesso: ${s.titolo}${s.breve && `, ${s.breve}`}.`, misura: '', disegno: null, giudizi: [],
    };
  });
  const gravi = stelle.filter((s) => s.tono === 'problema'), brutte = [...gravi, ...stelle.filter((s) => s.tono === 'attenzione')], spente = stelle.filter((s) => s.tono === 'niente');
  const prima = fa(quando, adesso), detto = prima.charAt(0).toUpperCase() + prima.slice(1), nomi = elenco(brutte.map((s) => s.nome));
  const frase =
    brutte.length > 1 ? `${detto} c’erano ${brutte.length} cose da controllare: ${nomi}.`
    : brutte.length ? `${detto} c’era ${gravi.length ? 'un problema' : 'una cosa da controllare'}: ${nomi}.`
    : spente.length === 4 ? `${detto} qui non era stato misurato niente.`
    : spente.length ? `${detto} quello che era stato misurato andava bene.`
    : `${detto} andava tutto bene.`;
  const manca = spente.length && spente.length < 4 ? `Non misurato: ${elenco(spente.map((s) => s.nome))}. ` : '';
  return { stelle, frase, perche: `${manca}Di allora restano giudizi e numeri; le tabelle qui sotto sono di adesso.`, misura: '', fare: '' };
}
