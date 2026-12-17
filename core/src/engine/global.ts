// Entry point per gli ambienti senza moduli ES (goja nell'eseguibile Windows,
// in futuro il WebView di Android): espone il motore come variabile globale.
import { analyze, ENGINE_VERSION } from './analyze';
import { renderDocument } from './document';
import { inventarioRete, riassuntoPC } from './inventario';
import type { IngressoRete } from './inventario';
import { renderText } from './report';
import type { Scan } from './types';

const api = {
  version: ENGINE_VERSION,
  analyze,
  renderText,
  /** Comodità per gli host: JSON in ingresso, JSON in uscita. */
  analyzeJson(scanJson: string): string {
    return JSON.stringify(analyze(JSON.parse(scanJson) as Scan));
  },
  reportText(scanJson: string, verbose: boolean): string {
    const scan = JSON.parse(scanJson) as Scan;
    return renderText(scan, analyze(scan), { verbose });
  },
  /** Documento HTML stampabile sullo stato del PC (polaris-cli report --html). */
  reportHtml(scanJson: string, version: string, generated: string): string {
    const scan = JSON.parse(scanJson) as Scan;
    return renderDocument(scan, analyze(scan), { version, generated });
  },
  /** Inventario tecnico: {"riassunto", "html"} di un PC, al salvataggio con l'OK. */
  riassuntoPcJson(scanJson: string, versione: string, generato: string): string {
    return JSON.stringify(riassuntoPC(JSON.parse(scanJson) as Scan, versione, generato));
  },
  /** Inventario tecnico: scansioni sommate, dispositivi abbinati ai PC e mappa (EsitoRete). */
  inventarioReteJson(ingressoJson: string): string {
    return JSON.stringify(inventarioRete(JSON.parse(ingressoJson) as IngressoRete));
  },
};

(globalThis as unknown as { PolarisEngine: typeof api }).PolarisEngine = api;
