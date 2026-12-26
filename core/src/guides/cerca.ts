// La ricerca della Guida con parole tue: si scrive una domanda come si parla e si trova l'articolo che risponde.
// Tutto nel PC, senza modelli né rete: radici delle parole, modi di dire, un errore di battitura perdonato, e un punteggio
// che premia le parole rare, i titoli e chi copre più domanda.

export interface Voce<T> {
  cosa: T;
  titolo: string;
  /** Parole chiave, anche della gente. */
  parole?: string;
  riassunto?: string;
  /** Pezzi del testo originale: servono anche per l'estratto. */
  testo: string[];
}

export interface Trovato<T> {
  cosa: T;
  punti: number;
  /** Le radici con cui si è cercato, errori di battitura già corretti: servono a evidenziarle. */
  trovate: Set<string>;
  estratto?: string;
}

/** Minuscolo e senza accenti: "Qualità" e "qualita" coincidono. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// ------------------------------------------------------------------ parole

/** Parole che non dicono che cosa si cerca: articoli, preposizioni, pronomi, verbi per tutto, saluti, abbreviazioni da messaggio (già senza accenti). */
const VUOTE = new Set(
  `il lo la gli le un uno una di da ad in con su per tra fra del dello della dei degli delle dell al allo alla ai agli alle all dal dallo dalla dai dagli dalle dall
  nel nello nella nei negli nelle nell sul sullo sulla sui sugli sulle sull col ed od ma se che chi cui ne oppure pero perche quindi anche allora mentre
  io tu lui lei noi voi loro mi ti ci vi si me te mio mia miei mie tuo tua tuoi tue suo sua suoi sue nostro nostra nostri nostre
  questo questa questi queste quest quello quella quelli quelle quel quei quell cosa cose cos qualcosa qualcuno come com quando dove dov quanto quanta quanti quante quale quali qual
  sono sei siamo era erano essere stato stata sia siano sara ho hai ha abbiamo avete hanno avere avuto avevo aveva abbia faccio fai fa fare fanno facciamo fatto far va vai vado vanno andare sta sto stanno
  posso puo puoi possono possiamo possa potrei potrebbe devo devi deve devono dobbiamo dovrei bisogna voglio vuole vuoi vogliono vogliamo vorrei so sai sa sanno sapere riesco riesce serve servono serviva servirebbe conviene succede capita
  mettere metto mette mettono messo messa tenere tengo tiene tieni dare dire dice dicono dicendo detto vuol significa
  non piu gia ancora sempre mai molto bene cosi qui qua ora adesso poi dopo volta volte caso casi modo ogni qualche tutto tutti tutta tutte altro altra altri altre niente nulla
  proprio davvero magari insomma cioe invece comunque appunto almeno ormai siccome nemmeno neanche ciao salve grazie scusa scusate favore aiutami aiutatemi nn xke xche pke perke cmq qnd qlc`.split(/\s+/),
);

/** Parole con un finale che sembra di un verbo e non lo è: si toglie solo l'ultima vocale. */
const NOMI = /^(telefono|telefonat[aeio]|microfono|lontano|strano|italiano|cellulare|lettere|carattere|perdit[ae])$/;
/** Finali di verbi, di nomi fatti dai verbi, di superlativi e avverbi. I primi vogliono almeno quattro lettere davanti, gli altri tre. */
const FINALE = /^(?:(.{4,}?)(?:[aei]r(?:si|mi|l[aeio])|ut[aeio]|ando|ava(?:no)?)|(.{3,}?)(?:are|(?<!i)ere|ire|[ai]t[aeio]|[ao]no|endo|isc[eoi]|iscono|[ai]ment[io]|azion[ei]|ator[ei]|ezz[ae]|[ae]?mente|issim[aeio]))$/;

/** La parte che resta uguale: stampante e stampanti, lento e lentissimo, spegne e spegnersi. Sigle, numeri e parole corte restano intere. */
function radice(p: string): string {
  if (p.length < 4 || /\d/.test(p) || p === 'file' || p === 'wifi') return p;
  const m = NOMI.test(p) ? null : FINALE.exec(p);
  const r = (m ? m[1] ?? m[2] : p.replace(/[aeio]$/, '')).replace(/i$/, '').replace(/([cg])h$/, '$1');
  // Il trattino tiene lontane le radici corte dalle sigle: «rame» non è RAM.
  return r.length < 4 ? `${r}-` : r;
}

const PAROLA = /[a-z0-9]+(?:[.,/-][a-z0-9]+)*/g;
/** Numeri e sigle con segni in mezzo (802.1x, 169.254, 3-2-1, 24/7): valgono interi. */
const COMPOSTA = /\d.*[./-]|[./-].*\d/;

/** Le parole di un testo, tutte scritte nello stesso modo: Wi-Fi, wi fi e wifi; 2,4 e 2.4; 5GHz e 5 GHz; win11 e Windows 11. Senza numeri, un segno in mezzo separa: modem/router. */
function parole(testo: string): string[] {
  const t = fold(testo)
    .replace(/[‐-―−]/g, '-')
    .replace(/\b(wi[ -]?fi|wfi|wify|wiffi)(?![a-z])/g, 'wifi ')
    .replace(/\bwin(dows)?[ -]?(?=(7|8|10|11)\b)/g, 'windows ')
    .replace(/\b(usb|cat|tpm|office)(?=\d)/g, '$1 ')
    .replace(/\be-?mail\b/g, 'mail')
    .replace(/\btcp[ /]ip\b/g, 'tcpip')
    .replace(/(\d)([gm]hz|[kmgt]b|[kmg]bps|[kmg]bit|mega|giga|tera|dbm|ms)\b/g, '$1 $2');
  return (t.match(PAROLA) ?? []).flatMap((p) => (/\d/.test(p) ? p.replace(/,(?=\d)/g, '.') : p.split(/[.,/-]/)));
}

/** Le parti di una parola composta. Una cifra vale solo se è scritta da sola: il 6 di «wifi 6», non gli 1 di 192.168.1.1. */
const pezzi = (p: string) => p.split(/[.,/-]/).filter((x) => (x.length > 1 || (x === p && /\d/.test(x))) && !VUOTE.has(x)).map(radice);

/** Le radici delle parole di un testo, senza quelle vuote. Di 802.1x dà l'intero e le parti. */
export function radici(testo: string): string[] {
  return parole(testo).flatMap((p) => (COMPOSTA.test(p) ? [p, ...pezzi(p)] : pezzi(p)));
}

// ------------------------------------------------------------- modi di dire

/**
 * Come parla la gente, e come lo chiama la guida: solo parole che valgono per tanti articoli, quelle di uno solo stanno nei suoi `tags`.
 * Le parole unite da «|» dicono la stessa cosa e contano come una; la prima vale un po' di più. `$&` è quella scritta.
 */
const MODI: [RegExp, string][] = [
  [/\bcad(e|ono|eva|evano|uta|ere)\b|\bsi (stacca|scollega|interrompe)\b/g, '$&|disconnette|disconnessioni'],
  [/\b(computer|pc|portatile|notebook|laptop)\b/g, '$&|pc|computer'],
  [/\b(cellular\w*|telefonin\w*|smartphone)\b/g, 'telefono|smartphone|cellulare'],
  [/\b(scatol\w*|aggeggio|apparecchio|coso) (di|del|dell|per) (internet|wifi)\b/g, 'router|modem'],
  [/\b(ripetitor\w*|extender|repeater|amplificator\w*)\b/g, 'ripetitore|mesh|point'],
  [/\bantenn[ae]\b/g, 'antenna|point'],
  [/\b(chiavett|pennett|penn)[ae]( usb)?\b|\bpen ?drive\b/g, 'chiavetta|penna|usb'],
  [/\bhard ?disk\b|\bdisco (rigido|fisso)\b|\bhd\b/g, 'disco|hdd'],
  [/\b(cervello|processore|cpu)\b/g, 'processore|cpu'],
  [/\bsenza fili\b/g, 'wifi'],
  [/\b(filo|fili|cavett[oi])\b/g, 'cavo'],
  [/\b(fogli[oi]?|letter[ae]|fattur[ae]|bollett[ae]|tesi|tesina)\b/g, '$&|documento|file'],
  [/\b(mail|posta)\b/g, '$&|mail|posta'],
  [/\b(camer[ae]|cameretta|bagno|cucina|salott?o|soggiorno|giardino|terrazz[ao]|taverna|mansarda|cantina|garage)\b/g, 'stanza'],
  [/\bpiano (di )?(sopra|sotto|superiore|inferiore|terra)\b/g, 'solaio|stanza'],
  [/\bci mett\w+ (una vita|un secolo|un sacco|tant\w+|tropp\w+|molto|ore)\b|\bv(a|anno) (piano|pianissimo)\b/g, 'lento'],
  [/\b(lumac\w+|rallent\w+)\b/g, '$&|lento'],
  [/\b(impall|piant|inchiod|incant|congel)at[oaie]\b|\bsi (impalla|pianta|inchioda|incanta)\b/g, '$&|bloccato'],
  [/\b(scherm\w+( \w+){0,2}|tutt[oa]) (blu|azzurr[oa])\b/g, '$& minidump|bsod|arresto'],
  [/\b(prend|ricev)\w+ (bene|male|meglio|peggio|poco)\b|\bnon (prende|arriva)\b|\btacc(a|he)\b|\bcampo\b/g, '$&|segnale|copertura'],
  [/\b(dov e|dove e|dove sono) (finit|andat)[oaie]\b|\bnon (trov|c e piu)\w*\b/g, 'trovo|sparito'],
  [/\bsa\w* dove (sono$|siamo\b|sto\b|mi trovo\b|vado\b)/g, 'posizione'],
  [/\b(port\w+ via|trasfer\w+|spostar\w*|passare)\b/g, '$&|trasferimento|copiare'],
  [/\b(accen[ds]\w+|acces[oaie])\b/g, 'accendere|acceso|avvio'],
  [/\b(tolg\w+|togli\w*|tolt[oaie])\b/g, 'togliere|rimuovere|disinstallare'],
  [/\bconness[oaie]\b|\battacc(are|at[oaie]|o (il|lo|la|i|gli|le|un|una))\b/g, 'collegato|connesso|connessione'],
  [/\bnon (mi |ti |ci |gli |le )?(va|vanno|funziona\w*)\b/g, 'problema|guasto'],
];

/** I concetti della domanda: per ognuno la parola scritta e le radici che lo dicono. */
function concetti(domanda: string): { parola: string; radici: string[] }[] {
  // shortcut: contano i primi 400 caratteri, una sessantina di parole; basta finché si cerca con una frase.
  // «ad accendersi» non è Active Directory, «dominio AD» sì: conta la maiuscola, se la frase non è tutta maiuscola.
  const q = domanda.slice(0, 400), sigle = /[a-z]/.test(q) || q.trim() === 'AD' ? q.replace(/\bAD\b/g, 'active directory') : q;
  let d = parole(sigle).join(' ');
  for (const [da, a] of MODI) d = d.replace(da, a);
  return d.split(' ').flatMap((g) => {
    const r = COMPOSTA.test(g) ? [g] : g.split('|').flatMap(pezzi);
    return r.length ? [{ parola: g, radici: r }] : [];
  });
}

/** Le parole della domanda che contano, già semplificate: servono a evidenziarle nei risultati. */
export function paroleDi(domanda: string): string[] {
  return [...new Set(concetti(domanda).flatMap((c) => c.radici))];
}

/** Una lettera sbagliata, in meno, in più, o due vicine scambiate. */
function quasiUguali(a: string, b: string): boolean {
  if (a.length > b.length) return quasiUguali(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

// ------------------------------------------------------------------- indice

/** Dove sta una radice: per ogni voce il peso di titolo, parole chiave e riassunto, e i pezzi di testo che la contengono. */
type Indice = Map<string, Map<number, Posto>>;
interface Posto {
  peso: number;
  pezzi: number[];
}

const TITOLO = 10, PAROLE = 8, RIASSUNTO = 4, TESTO = 2;

/** Quanto conta una parola in una voce, da 0 a 1: cresce sempre meno, così una parola sola non copre le altre. */
function forza({ peso, pezzi: { length: n } }: Posto): number {
  const p = peso + (TESTO * n) / (n + 1);
  return p / (p + 6);
}

const indici = new WeakMap<readonly Voce<unknown>[], { dove: Indice; fatte: number }>();

const indice = (voci: readonly Voce<unknown>[]) => {
  let x = indici.get(voci);
  if (!x) indici.set(voci, (x = { dove: new Map(), fatte: 0 }));
  return x;
};

/** Prepara l'indice un po' alla volta, per non fermare la pagina: lavora al massimo `entro` millesimi di secondo e dice se ha finito. */
export function prepara(voci: readonly Voce<unknown>[], entro = Infinity): boolean {
  const x = indice(voci);
  for (const fine = performance.now() + entro; x.fatte < voci.length && performance.now() < fine; x.fatte++) indicizza(voci[x.fatte], x.fatte, x.dove);
  return x.fatte === voci.length;
}

function indicizza(v: Voce<unknown>, i: number, dove: Indice) {
  const posto = (r: string) => {
    let qui = dove.get(r);
    if (!qui) dove.set(r, (qui = new Map()));
    let p = qui.get(i);
    if (!p) qui.set(i, (p = { peso: 0, pezzi: [] }));
    return p;
  };
  for (const [campo, peso] of [[v.titolo, TITOLO], [v.parole, PAROLE], [v.riassunto, RIASSUNTO]] as const) {
    for (const r of new Set(radici(campo ?? ''))) posto(r).peso += peso;
  }
  v.testo.forEach((t, j) => {
    for (const r of new Set(radici(t))) posto(r).pezzi.push(j);
  });
}

/** Il testo com'è scritto, diviso in pezzi: quelli di posto dispari sono parole. Serve a ritrovarci le radici cercate. */
export const inParole = (testo: string) => testo.split(/([\p{L}\p{N}]+(?:[.,/‑-][\p{L}\p{N}]+)*)/u);

/** Il testo intorno alla prima parola trovata, tagliato tra una parola e l'altra. */
function ritaglia(testo: string, trovate: Set<string>): string {
  const p = inParole(testo);
  const i = p.slice(0, Math.max(0, p.findIndex((x, k) => k % 2 === 1 && radici(x).some((r) => trovate.has(r))))).join('').length;
  const da = i > 60 ? Math.min(i, testo.indexOf(' ', i - 60) + 1) : 0;
  const a = testo.length > i + 110 ? Math.max(testo.lastIndexOf(' ', i + 110), i + 60) : testo.length;
  return (da ? '…' : '') + testo.slice(da, a).trim() + (a < testo.length ? '…' : '');
}

/**
 * Le voci che rispondono alla domanda, dalla più vicina. Non serve che ci siano tutte le parole: quelle che la guida non conosce
 * si ignorano, le altre contano secondo quanto sono rare e dove stanno.
 */
export function cerca<T>(domanda: string, voci: readonly Voce<T>[], quanti = 40): Trovato<T>[] {
  prepara(voci);
  const { dove } = indice(voci);

  // Le radici che la guida conosce: una sola per parola, o le due o tre che dicono la stessa cosa.
  const gruppi = concetti(domanda).flatMap(({ parola, radici: tutte }) => {
    const note = tutte.filter((r) => dove.has(r));
    if (note.length) return [note];
    if (COMPOSTA.test(parola)) return pezzi(parola).filter((r) => dove.has(r)).map((r) => [r]);
    if (!/^[a-z]{3,}$/.test(parola)) return [];
    // Una parola a metà, mentre si scrive: valgono quelle che cominciano così.
    const inizi = [...dove.keys()].filter((r) => r.startsWith(parola));
    if (inizi.length) return [inizi];
    // Un errore di battitura: tra le parole che ci somigliano vince la più usata. Nelle corte la prima lettera è giusta, se no «gatto» diventa «fatto».
    const simili = parola.length < 5 ? [] : [...dove].filter(([r]) => r.length > (r[0] === parola[0] ? 4 : 6) && Math.abs(r.length - tutte[0].length) < 2 && quasiUguali(r, tutte[0]));
    if (simili.length) return [[simili.reduce((a, b) => (b[1].size > a[1].size ? b : a))[0]]];
    // Un finale che non si conosce: vale la radice con cui la parola comincia (segmentaz, stampantina).
    const radicate = [...dove.keys()].filter((r) => r.length > 4 && parola.startsWith(r));
    return radicate.length ? [radicate] : [];
  });

  const punti = new Map<number, number>(), coperto = new Map<number, number>();
  const rarita = gruppi.map((g) => {
    const qui = new Map<number, number>();
    g.forEach((r, k) => {
      for (const [i, p] of dove.get(r)!) qui.set(i, Math.max(qui.get(i) ?? 0, forza(p) * (k ? 0.8 : 1)));
    });
    const rara = Math.log(1 + voci.length / qui.size);
    for (const [i, f] of qui) {
      punti.set(i, (punti.get(i) ?? 0) + rara * f);
      coperto.set(i, (coperto.get(i) ?? 0) + rara);
    }
    return rara;
  });
  const tutto = rarita.reduce((a, b) => a + b, 0), trovate = new Set(gruppi.flat());

  /** Il pezzo di testo con più parole della domanda. Un titoletto o la casella di una tabella dicono poco: contano la metà di una frase, se non hanno tutte le parole della domanda. */
  const estratto = (i: number) => {
    const { testo } = voci[i], valore = new Map<number, number>();
    gruppi.forEach((g, k) => new Set(g.flatMap((r) => dove.get(r)!.get(i)?.pezzi ?? [])).forEach((j) => valore.set(j, (valore.get(j) ?? 0) + rarita[k])));
    const conta = ([j, v]: [number, number]) => ((v < tutto || gruppi.length < 2) && testo[j].length < 40 ? v / 2 : v);
    const meglio = [...valore].sort((a, b) => conta(b) - conta(a) || a[0] - b[0])[0];
    return meglio && ritaglia(testo[meglio[0]], trovate);
  };

  // Chi copre tutta la domanda tiene i suoi punti, chi ne copre una parte ne perde fino a metà.
  const ordine = [...punti].map(([i, p]) => ({ i, punti: (p * (1 + coperto.get(i)! / tutto)) / 2 })).sort((a, b) => b.punti - a.punti);
  // Chi scrive solo il nome di una voce («router», «che cos'è un driver») la trova subito dopo la prima risposta, non in mezzo a quaranta.
  const nome = (t: string) => {
    const r = radici(t);
    return r.length === gruppi.length && r.every((x) => trovate.has(x));
  };
  for (const x of ordine) if (coperto.get(x.i) === tutto && voci[x.i].titolo.split(', ').some(nome)) x.punti = ordine[0].punti;
  ordine.sort((a, b) => b.punti - a.punti);
  return ordine
    .filter((x) => x.punti >= ordine[0].punti / 5)
    .slice(0, quanti)
    .map((x) => ({ cosa: voci[x.i].cosa, punti: x.punti, trovate, estratto: estratto(x.i) }));
}
