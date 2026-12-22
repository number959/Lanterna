// Dati del trasferimento, con gli stessi nomi di campo dell'agente (windows/internal/trasferimento e
// windows/internal/server/trasferimento.go): si cambiano insieme.

export interface Unita {
  /** «E:\» */
  radice: string;
  etichetta: string;
  tipo: 'rimovibile' | 'fisso' | 'rete' | 'ram';
  fs: string;
  /** Byte per blocco, 0 se non è noto. */
  cluster: number;
  libero: number;
  totale: number;
  /** Disco di Windows. */
  sistema: boolean;
  /** Unità da cui è partito Polaris. */
  diPartenza: boolean;
  errore?: string;
}

/** Righe del rapporto che dicono di chi è una copia e com'è finita. */
export interface Chiave {
  esito: string;
  pc: string;
  totale: string;
  stato: 'ok' | 'note' | 'avvisi' | 'incompleta' | 'interrotta' | 'sconosciuto';
}

/** Una copia trovata sulle unità collegate. */
export interface Copia {
  percorso: string;
  nome: string;
  origine: 'polaris' | 'vega' | 'iso';
  chiave: Chiave;
  /** File delle impronte. */
  manifesto?: string;
  data: string;
}

export interface UnitaECopie {
  unita: Unita[];
  copie: Copia[];
  /** Radice dell'unità da proporre, o "". */
  proposta: string;
}

export interface Nodo {
  percorso: string;
  nome: string;
  /** «collegamento» si elenca ma non si segue, «sistema» è esclusa. */
  tipo: 'cartella' | 'collegamento' | 'sistema';
}

export interface Conteggio {
  percorso: string;
  file: number;
  byte: number;
  soloOnline: number;
  byteSoloOnline: number;
  /** Sottocartelle che non si sono potute leggere. */
  nonLette: number;
  errore?: string;
}

/** Contenuto di una cartella: le sottocartelle e il conto dei file che stanno direttamente lì. */
export interface Elenco {
  nodi: Nodo[];
  sciolti: Conteggio;
}

export interface Utente {
  nome: string;
  percorso: string;
  attuale: boolean;
  /** false: serve amministratore. */
  leggibile: boolean;
}

/** Per ogni cartella vale il segno più vicino risalendo il percorso; i file sciolti hanno un segno a parte. */
export interface Selezione {
  segni: Record<string, boolean>;
  sciolti: Record<string, boolean>;
}

export interface Albero {
  utenti: Utente[];
  dischi: Nodo[];
  /** Selezione proposta all'apertura. */
  selezione: Selezione;
}

export interface Impostazioni {
  verifica: 'completa' | 'rapida';
  oneDrive: boolean;
  /** 0 = automatico. */
  parallelo: number;
}

export interface RichiestaCopia extends Selezione, Impostazioni {
  unita: string;
  nome: string;
  /** Copia da aggiornare, "" per una nuova. */
  aggiorna: string;
}

export interface Avviso {
  id: 'spazio' | 'fat32';
  titolo: string;
  testo: string;
  passi: string[];
}

export interface Avanzamento {
  fase: 'copia' | 'verifica';
  file: number;
  fileTotali: number;
  byte: number;
  byteTotali: number;
  corrente: string;
  /** Byte al secondo. */
  velocita: number;
}

export interface Causa {
  id: string;
  numero: number;
  titolo: string;
  gravita: 'errore' | 'avviso' | 'nota';
  perche: string;
  passi: string[];
}

/** Problemi con la stessa causa. */
export interface Gruppo {
  causa: Causa;
  file: number;
  cartelle?: number;
  byte: number;
  /** Al massimo 20 percorsi. */
  esempi: string[];
}

export interface Nota {
  titolo: string;
  testo: string;
  /** Passi, o percorsi che la riguardano. */
  voci?: string[];
}

export interface EsitoCopia {
  /** Riga «Esito:» del rapporto. */
  testo: string;
  titolo: string;
  /** Frase sotto il titolo, o "". */
  sotto: string;
  stato: Chiave['stato'];
  copiati: number;
  giaPresenti: number;
  nonCopiati: number;
  esclusi: number;
  soloOnline: number;
  byte: number;
  gruppi: Gruppo[];
  note: Nota[];
  rapporto: string;
}

export interface StatoCopia {
  fase: 'analisi' | 'conferma' | 'copia' | 'verifica' | 'finita';
  cartella: string;
  trovati: number;
  corrente?: string;
  avanzamento?: Avanzamento;
  /** Nella fase «conferma». */
  avvisi?: Avviso[];
  /** Nella fase «finita», se si è cominciato a copiare. */
  esito?: EsitoCopia;
  /** Controlli non superati, copia annullata o rapporto non scritto. */
  errore?: string;
}

export interface InfoTrasferimento {
  amministratore: boolean;
  pc: string;
  /** Polaris si può riaprire come amministratore: falso nel browser. */
  riavvio: boolean;
  /** L'ultimo lavoro, anche se è finito. */
  lavoro: { tipo: 'copia'; inCorso: boolean; stato: StatoCopia } | null;
}
