import { analyze, CATEGORY_LABELS } from './analyze';
import { maschera, renderDocument, testoGpu } from './document';
import { ACTIONS } from './kb/actions';
import type { Scan } from './types';

// Inventario tecnico (spec 6.10): il riassunto di un PC per il file del PC e
// per l'Excel della struttura, con il documento stampabile. Lo esegue anche
// goja all'OK del salvataggio: solo ES2015, niente Intl.

export interface ProblemaPC {
  gravita: 'Critico' | 'Attenzione';
  area: string;
  problema: string;
  cosaFare: string;
}

export interface RiassuntoPC {
  /** "72 su 100, discreta" */
  voto: string;
  /** La frase di sintesi dell'analisi (headline). */
  frase: string;
  problemi: ProblemaPC[];
  schedaVideo: string;
  saluteDischi: string;
  spazio: string;
  bitlocker: string;
  tpm: string;
  secureBoot: string;
  /** "—" dove manca, per esempio su Windows Server. */
  windows11: string;
}

/**
 * Riassunto del PC da un'analisi sola, con il documento stampabile di
 * polaris-cli report --html. Ogni testo è mascherato come nel documento (MAC
 * e IP pubblici); un campo senza dati vale "—". Voto e problemi sono quelli
 * dell'analisi automatica.
 */
export function riassuntoPC(scan: Scan, versione: string, generato: string): { riassunto: RiassuntoPC; html: string } {
  const a = analyze(scan);
  const testo = (s: string) => maschera(s) || '—';
  const valore = (id: string) => {
    const f = a.findings.find((x) => x.id === id);
    return testo(f ? f.value : '');
  };
  const dischi: string[] = [];
  const spazio: string[] = [];
  for (const f of a.findings) {
    if (f.id.indexOf('pc.disk.') === 0) dischi.push(`${f.title}: ${f.value}`);
    if (f.id.indexOf('pc.space.') === 0) spazio.push(`${f.id.slice('pc.space.'.length)}: ${f.value}`);
  }
  const problemi: ProblemaPC[] = a.findings
    .filter((f) => f.severity === 'crit' || f.severity === 'warn')
    .map((f) => ({
      gravita: f.severity === 'crit' ? 'Critico' : 'Attenzione',
      area: testo(CATEGORY_LABELS[f.category]),
      problema: testo(`${f.title}: ${f.value}`),
      cosaFare: testo(f.actions.length ? f.actions.map((id) => ACTIONS[id].title).join('; ') : f.verdict),
    }));
  return {
    riassunto: {
      voto: `${a.score} su 100, ${a.grade}`,
      frase: testo(a.headline),
      problemi,
      schedaVideo: testo(((scan.pc && scan.pc.gpus) || []).map(testoGpu).join('; ')),
      saluteDischi: testo(dischi.join('; ')),
      spazio: testo(spazio.join('; ')),
      bitlocker: valore('pc.encryption'),
      tpm: valore('pc.tpm'),
      secureBoot: valore('pc.secureboot'),
      windows11: valore('pc.win11'),
    },
    html: renderDocument(scan, a, { version: versione, generated: generato }),
  };
}
