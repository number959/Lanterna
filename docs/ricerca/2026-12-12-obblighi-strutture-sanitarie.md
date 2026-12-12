# Strutture sanitarie private: obblighi e criticità informatiche urgenti al 12/12/2026

Sintesi per chi progetta la relazione alla proprietà. Le sezioni 1-3 contengono solo affermazioni confermate o corrette dai verificatori sulle fonti indicate, con le correzioni già applicate. Ciò che non si è potuto verificare è nella sezione 4; ciò che è risultato falso è scartato. I riferimenti tra parentesi quadre sono link alle fonti (elenco in fondo).

## 1. Cosa deve sapere la proprietà

### 1.1 Quali regole valgono

| Regole | Per chi |
|---|---|
| GDPR e provvedimenti del Garante privacy | ogni struttura, anche piccola |
| NIS2 (D.Lgs. 4 settembre 2024, n. 138) | strutture almeno medie, gruppo compreso, e alcuni casi particolari (1.2) |
| Requisiti di accreditamento e regole per gli accordi con il SSN | strutture accreditate o con accordi (1.6) |
| MDR e IVDR (dispositivi medici e diagnostici in vitro) | obblighi di legge solo per il fabbricante; per la struttura la MDCG 2019-16 dà indicazioni non vincolanti [mdcg] |

Il GDPR non ha scadenze di calendario: l'urgenza nasce dal rischio e dai controlli. Il piano ispettivo del Garante per agosto–dicembre 2026 (almeno 35 accertamenti) comprende FSE, app mediche e violazioni notificate «in ambito sia pubblico che privato» [gar-ispezioni].

### 1.2 NIS2: chi rientra

- La sanità è nell'Allegato I (settori ad alta criticità). Rientra chi presta legalmente assistenza sanitaria, cioè servizi di professionisti sanitari a pazienti per valutare, mantenere o ristabilire la salute. Le RSA rientrano se prestano assistenza sanitaria, anche solo in forma residuale [gu-138] [dir-2011-24] [acn-faq-settori].
- Rientra in automatico chi non è piccola impresa: almeno 50 persone, oppure fatturato annuo **e** totale di bilancio entrambi oltre 10 milioni di euro. Media impresa: **soggetto importante**. Grande impresa (almeno 250 persone, oppure fatturato oltre 50 milioni e bilancio oltre 43 milioni): **soggetto essenziale** [d138-3] [racc-2003-361] [acn-faq-settori].
- Gruppi: i dati delle imprese collegate si sommano al 100%; quelli delle associate in proporzione alla quota di capitale o di voti, la più alta delle due [racc-2003-361]. La deroga per indipendenza dal gruppo (clausola di salvaguardia) si chiede in registrazione e richiede sistemi e servizi NIS totalmente indipendenti dal gruppo. Decide l'autorità di settore; l'esito arriva con la comunicazione di aprile. Non vale per le imprese autonome né per i casi dell'art. 3, c. 10 [acn-faq-ambito] [det-314287].
- Anche una piccola struttura rientra, qualunque sia la dimensione, in tre casi: gestisce sistemi, sicurezza o servizi informatici di un soggetto NIS collegato, o ne decide o influenza in modo dominante le scelte di sicurezza (art. 3, c. 10); è soggetto critico secondo la direttiva CER (art. 3, c. 5); l'ACN la individua su proposta dell'autorità di settore (art. 3, c. 9). La comunicazione arriva al domicilio digitale: va controllata la PEC [d138-3]. Una media impresa diventa essenziale se è soggetto critico o se l'ACN la individua come tale [d138-6].
- Esempi: un poliambulatorio autonomo con 20 persone e 3 milioni di fatturato è fuori ambito, salvo i tre casi del punto precedente; una casa di cura con 150 persone è almeno soggetto importante, ed è soggetto NIS anche se non si è registrata [acn-faq-ambito] [acn-faq-reg].
- Fornire servizi a soggetti NIS non basta per rientrare, ma i clienti NIS «dovranno imporre obblighi contrattuali» ai fornitori [acn-faq-ambito].

### 1.3 NIS2: scadenze

Le righe con «circa» valgono per chi ha ricevuto la comunicazione di inserimento nell'elenco ad aprile 2025 (l'ACN ha iniziato a inviarle il 12 aprile [acn-seconda-fase]). Per gli altri entrati nel 2025, i 9 e i 18 mesi partono dalla data della propria comunicazione [det-379907] [acn-obblighi].

| Quando | Obbligo | Per chi | Al 12/12/2026 | Fonte |
|---|---|---|---|---|
| 1/12/2024–28/2/2025 | prima registrazione sulla piattaforma ACN | soggetti in ambito | passato | [acn-obblighi] |
| 31/5 dell'anno di inserimento | designare il sostituto del punto di contatto (non serve se il punto di contatto è l'unica persona dell'organizzazione) | soggetti in elenco | passato | [det-314287] |
| 15/4–31/5/2025 e 15/4–31/5/2026 | aggiornamento annuale dei dati; dal 2026 anche i fornitori rilevanti | soggetti in elenco | passato | [det-314287] [acn-tavolo] |
| 31/12/2025 | designare il referente CSIRT | entrati nel 2025 | passato | [acn-prossimi] |
| circa gennaio 2026 (9 mesi) | inizio dell'obbligo di notifica | entrati nel 2025 | in vigore | [det-379907] [acn-normativa] |
| 1/1–28/2/2026 | nuova dichiarazione, obbligatoria anche per chi era già registrato | tutti | passato | [acn-prossimi] [det-314287] |
| 1/5–30/6/2026 | prima comunicazione dell'elenco categorizzato di attività e servizi (Det. ACN 155238/2026) | soggetti in elenco | passato | [d138-42] [acn-det155238] |
| circa ottobre 2026 (18 mesi) | adottare le misure di sicurezza di base | entrati nel 2025 | passato | [acn-base] [acn-obblighi] |
| **31/12/2026** | designare il referente CSIRT | entrati nel 2026 | tra 19 giorni | [det-314287] [acn-nuovi-2026] |
| **1/1/2027** | inizio dell'obbligo di notifica | entrati nel 2026 | tra 20 giorni | [det-127434] [acn-nuovi-2026] |
| **1/1–28/2/2027** | registrazione dei nuovi soggetti; chi è già in elenco ripresenta la dichiarazione solo se qualcosa è cambiato | tutti | in arrivo | [acn-novita] [det-314287] |
| entro 31/3/2027 | l'ACN redige l'elenco dei soggetti | — | in arrivo | [acn-faq-reg] |
| 15/4–31/5/2027 | aggiornamento annuale: organi (ogni componente accetta sul portale), IP pubblici e domini, sostituto, referente CSIRT, fornitori rilevanti | soggetti in elenco | in arrivo | [det-314287] |
| 1/5–30/6/2027 | categorizzazione di attività e servizi | soggetti in elenco | in arrivo | [det-314287] |
| **31/7/2027** | adottare le misure di base (data fissa, non 18 mesi) | entrati nel 2026 | in arrivo | [det-127434] [acn-giornata] |
| sempre | comunicare ogni modifica entro 14 giorni | soggetti in elenco | — | [d138-7] |

### 1.4 NIS2: notifiche e misure di base

- **Notifica al CSIRT Italia** degli incidenti significativi: pre-notifica entro 24 ore; notifica entro 72 ore; relazione intermedia se il CSIRT la chiede; relazione finale entro un mese dalla notifica. Se l'incidente è ancora in corso: relazione mensile e relazione finale entro un mese dalla chiusura [d138-25]. Le 24 ore decorrono da quando la struttura dispone, «a valle di un'analisi anche sommaria, degli elementi oggettivi» [acn-faq-misure].
- Per ora si notificano solo gli «incidenti significativi di base»: perdita di riservatezza di dati verso l'esterno (IS-1), perdita di integrità di dati con impatto verso l'esterno (IS-2), violazione dei livelli di servizio attesi (IS-3); per i soli essenziali anche accesso non autorizzato o abuso di privilegi su dati digitali (IS-4). La causa non conta: valgono anche guasti, errori umani ed eventi naturali. Gli altri incidenti si notificano solo su base volontaria [all-3] [all-4] [acn-faq-misure]. Notifica il referente CSIRT; il punto di contatto solo in via eccezionale [det-314287]. La notifica al Garante per i dati personali è un obbligo separato (1.5).
- **Misure di base**: Determinazione ACN 379907 del 19/12/2025, applicata dal 15/1/2026, che sostituisce la 164179/2025. L'allegato 1 vale per gli importanti, l'allegato 2 per gli essenziali; le misure seguono il Framework Nazionale per la Cybersecurity e la Data Protection 2025. Adottarle significa attuare tutti i requisiti [det-379907] [acn-faq-misure].
- Tra i requisiti: inventari aggiornati di apparati (anche IoT, OT e mobili), di servizi, sistemi e software, dei servizi forniti da terzi (cloud compreso) e dei fornitori; inventario dei flussi di rete solo per gli essenziali; MFA almeno sui sistemi rilevanti, secondo la valutazione del rischio; copie di backup offline almeno dei sistemi rilevanti [all-1] [acn-faq-misure]. L'ACN ricorda che MFA, aggiornamenti e backup «per i soggetti NIS sono obbligatorie» [acn-incontri].
- Contratti: requisiti di sicurezza nei contratti con i fornitori che possono incidere sulla sicurezza dei sistemi. Valgono per i contratti firmati, rinnovati o prorogati dopo il termine per le misure, salvo motivi documentati; i contratti in corso non vanno modificati per forza [acn-faq-misure].
- In arrivo: le misure «rafforzate» sono in consultazione da settembre 2026 e dovranno integrare e sostituire quelle di base. La versione finale è attesa al Tavolo NIS di dicembre 2026, con attuazione a livelli (L1-L2 in 12 mesi, poi L3 e L4 dopo altri 6 mesi ciascuno). Al 12/12/2026 non c'è una determinazione adottata [acn-novita] [acn-giornata].
- Le regole operative cambiano spesso: la determinazione sulla piattaforma è cambiata tre volte in circa 10 mesi (379887/2025, 127437/2026, 314287/2026) [det-314287].

### 1.5 GDPR e Garante: obblighi di ogni struttura

- **Registro dei trattamenti** (art. 30): obbligatorio anche sotto i 250 dipendenti, perché si trattano dati sanitari; si mette a disposizione del Garante su richiesta [gdpr] [gar-2019].
- **RPD/DPO** (art. 37): obbligatorio quando l'attività principale è il trattamento su larga scala di dati sanitari; il singolo medico non è tenuto [gdpr] [wp243]. Per il Garante i dati dei pazienti di ospedali privati, case di cura e RSA possono rientrare «in linea generale» nella larga scala; le FAQ citano «a titolo esemplificativo» laboratori di analisi e centri di riabilitazione, e poliambulatori e centri diagnostici gestiti da società rientrano nelle stesse categorie. L'obbligo non è automatico: la scelta va motivata per iscritto [gar-2019] [gar-faq-rpd]. I contatti dell'RPD si pubblicano e si comunicano al Garante. Il ruolo è incompatibile con incarichi di alta direzione e con il responsabile IT; per un RPD esterno, con chi ha conflitti di interesse, come il fornitore di servizi IT o la software house [gar-faq-rpd].
- **DPIA** (art. 35): va fatta prima di avviare trattamenti su larga scala di dati sanitari o con nuove tecnologie. L'elenco del Garante comprende i «trattamenti non occasionali di dati relativi a soggetti vulnerabili», tra cui i pazienti; per le linee guida europee il sistema informativo ospedaliero è un caso tipico [gdpr] [gar-dpia-elenco] [wp248].
- **Fornitori** (art. 28): scelti tra chi offre garanzie sufficienti, con un contratto o una nomina che preveda istruzioni, riservatezza, misure dell'art. 32, autorizzazione dei sub-fornitori, aiuto in caso di violazione, restituzione o cancellazione dei dati. Il fornitore deve avvisare la struttura di una violazione senza ingiustificato ritardo (art. 33, par. 2) [gdpr]. Nominarlo non basta: serve vigilanza (1.7).
- **Sicurezza** (art. 32): misure adeguate al rischio, tra cui cifratura, capacità di ripristinare tempestivamente i dati e una procedura per verificare regolarmente che le misure funzionino [gdpr].
- **Violazioni dei dati**: notifica al Garante senza ingiustificato ritardo e, ove possibile, entro 72 ore (oltre, con i motivi del ritardo; si può completare per fasi), solo con la procedura online attiva dal 1/7/2021. Si evita solo se è improbabile un rischio per le persone: un rischio giudicato basso non basta. Ogni violazione, anche non notificata, va documentata; ai pazienti si comunica se il rischio è elevato [gdpr] [gar-databreach] [gar-rozzano]. Anche lo smarrimento o la distruzione di documenti e campioni è una violazione [gar-rozzano] [gar-piacenza]. Le 72 ore partono dalla ragionevole certezza che un incidente ha compromesso dati personali [edpb-9-2022]. Il caso EDPB di un ospedale colpito da ransomware, con dati ripristinati dal backup ma due giorni lavorativi di blocco e interventi rinviati, va notificato e comunicato ai pazienti [edpb-01-2021].
- **Amministratori di sistema** (provvedimento del 27/11/2008, modificato il 25/6/2009): valutazione e designazione individuale; elenco che comprende le persone dei fornitori; verifica almeno annuale; log degli accessi completi e inalterabili, conservati almeno 6 mesi. Il d.lgs. 101/2018 mantiene i provvedimenti del Garante compatibili con il GDPR, e a gennaio 2025 il Garante l'ha definito «ancora valido con valore di linea guida». Per il Garante l'accesso con account condivisi «vanifica anche l'efficacia» dei controlli sui log [gar-ads-2008] [d101-22] [gar-ads-2025].
- **Dossier sanitario** (linee guida del 4/6/2015, applicate ancora nel 2026): registrare ogni accesso, anche le sole consultazioni; log per almeno 24 mesi; alert sugli accessi anomali; controlli periodici, anche a campione, fatti da personale diverso da chi tratta i dati; su richiesta il paziente sa quale struttura o reparto ha consultato il dossier, con data e ora. Le linee guida chiedono anche criteri di cifratura dei dati sanitari [gar-dossier] [gar-asugi].
- **Referti online** (linee guida del 19/11/2009, applicate ancora nel 2026): protocolli sicuri, autenticazione, al massimo 45 giorni online; per l'e-mail, file protetto con password comunicata per un altro canale [gar-referti-2009] [gar-matera].
- **Conservazione**: cartelle cliniche e relativi referti senza limite di tempo, immagini radiologiche almeno 10 anni (Garante 2019) [gar-2019]. La direzione sanitaria, pubblica o privata, consegna la documentazione richiesta entro 7 giorni, le integrazioni entro 30 [l24-4]. Se la legge impone di conservare documenti informatici, il sistema di conservazione deve garantirne autenticità, integrità, affidabilità, leggibilità e reperibilità [cad-44].
- **Sanzioni**: fino a 10 milioni di euro o al 2% del fatturato mondiale, se più alto, per registro, sicurezza, notifica, DPIA e RPD; fino a 20 milioni o al 4% per i principi e i dati sanitari (artt. 5 e 9) [gdpr]. In sanità, nel 2023–2026, si va dall'ammonimento (casa di cura, 2025) e dai 4.000 euro a una dottoressa (FSE, 2026) fino ai 75.000 euro a una ASL per il dossier (2024); la Regione Lazio ha avuto 120.000 euro e la sua società informatica 271.000 euro (2024). Nel 2026 una società di analisi di dati sanitari ha avuto 7 milioni, tra l'altro per DPIA mancante e tempi di conservazione non definiti [gar-piacenza] [gar-fse-bo] [gar-nl-2024] [gar-lazio] [gar-7mln].

### 1.6 Accreditamento e accordi con il SSN

- La piena interoperabilità del sistema di prenotazione con il CUP è condizione «a pena di nullità» degli accordi contrattuali ed elemento di valutazione per l'accreditamento (DL 73/2024, art. 3) [dl73-3].
- Nella scelta degli erogatori privati con cui fare accordi conta anche l'alimentazione continua e tempestiva del FSE (DM 19/12/2022, allegato B); le norme regionali dovevano adeguarsi entro settembre 2023 [dm-2022].
- I requisiti regionali toccano sistemi e attrezzature: va letto il manuale della propria Regione. Emilia-Romagna (DGR 1314/2024, requisiti da possedere entro il 31/12/2024): sicurezza degli accessi, integrità e tracciatura dei dati sanitari e continuità se uno o più sistemi si fermano (1.4.1); alimentazione del FSE (2.5.8); inventario di tutte le attrezzature, manutenzione, dotazione e vetustà, documentazione e dismissione (3.2.1–3.2.7). Come riferimenti teorici di vita media indica 8 anni per le tecnologie biomediche standard e «12 anni (anche di più)» per le grandi apparecchiature [er-1314-delibera] [er-1314]. Marche (DGR 1572/2019): sicurezza nell'accesso e nella tenuta dei dati, inventario e manutenzione delle attrezzature; un requisito NOP mancante rende la struttura non accreditabile [marche-1572]. Il manuale Marche per gli accreditamenti «concorrenza» rende NOP l'alimentazione del FSE (requisito 10) e la dotazione e vetustà delle apparecchiature, con inventario (requisito 11); il termine dell'impegno ad alimentare il FSE per chi non lo faceva, il 30/6/2026, è passato [marche-conc].

### 1.7 Responsabilità dei vertici

- NIS2: gli organi di amministrazione e direttivi approvano come si attuano le misure, ne sorvegliano l'attuazione e rispondono delle violazioni. L'approvazione spetta all'organo nel suo insieme (o all'organo monocratico) e non si delega; si delegano solo le attività operative. Gli organi seguono una formazione e promuovono quella periodica del personale [d138-23] [acn-faq-oda]. I documenti da approvare sono 11: organizzazione per la sicurezza, politiche, valutazione del rischio, piano di trattamento del rischio, piani per vulnerabilità, adeguamento, continuità operativa, ripristino in caso di disastro, gestione delle crisi, formazione (che comprende gli organi) e gestione degli incidenti [acn-faq-ruoli] [all-1].
- Sanzioni NIS2 per violazioni su organi, misure e notifiche (artt. 23-25): per gli importanti fino a 7 milioni di euro o all'1,4% del fatturato mondiale, se più alto (minimo un trentesimo del massimo); per gli essenziali fino a 10 milioni o al 2% (minimo un ventesimo). Mancata registrazione o categorizzazione: fino allo 0,1% (essenziali) o allo 0,07% (importanti) del fatturato, fermi i minimi. Se la registrazione manca o è tardiva, l'ACN contesta anche tutte le altre violazioni e la più grave può salire fino al triplo [d138-38].
- Se una diffida dell'ACN non è rispettata, ai componenti degli organi, all'amministratore delegato e al legale rappresentante si può applicare l'incapacità temporanea a svolgere funzioni dirigenziali nello stesso soggetto (essenziali e importanti); negli essenziali queste persone possono anche rispondere dell'inadempimento [d138-38].
- GDPR: aver nominato il fornitore «non esonera da responsabilità» la struttura, che doveva vigilare (centro radiologico di Matera, 2026; Regione Lazio, 2024) [gar-matera] [gar-nl-2024]. Il Garante richiama «la notoria esposizione del settore sanitario al rischio cyber» (AUSL Modena, 2026) [gar-modena].

### 1.8 Contesto di rischio (dati ufficiali)

- Sanità, primo semestre 2026: 151 eventi (45 nello stesso periodo del 2025) e 102 incidenti (13), anche perché gli obblighi di notifica fanno emergere più casi. A settembre 2026 la sanità è stata il secondo settore per numero di vittime, con due strutture colpite da ransomware [acn-incontri].
- Rapporto ACN sulla sanità (gennaio 2024–giugno 2026): 292 eventi e 191 incidenti, circa 10 eventi al mese. Il ransomware pesava il 6% nel 2025 ma è la «minaccia con maggior impatto»: 8 eventi nel primo semestre 2026, già più di tutto il 2025, anche contro gruppi sanitari privati. Sugli 89 incidenti del 2024-2025, il 15,7% è partito da credenziali valide e il 14,9% da caselle di posta compromesse. Il 23/3/2026 un incidente a un operatore cloud ha avuto ripercussioni su numerose strutture sanitarie. Gli attacchi riescono spesso perché pratiche anche elementari sono ignorate o applicate male [acn-sanita-pdf].
- Tra gli IP del settore con criticità esposte su Internet: 66% configurazioni errate (si correggono cambiando la configurazione), 24% servizi esposti senza motivo (si tolgono da Internet), 10% servizi vulnerabili o obsoleti (vanno aggiornati) [acn-sanita-pdf].
- ENISA: nel 2025 la sanità è tra i cinque settori più colpiti secondo le notifiche NIS2 degli Stati UE [enisa-etl].

### 1.9 Novità UE non ancora in vigore

- Registro dei trattamenti («Omnibus IV»): il Consiglio ha adottato l'atto l'11/12/2026; attende firma e pubblicazione nella Gazzetta ufficiale UE ed entra in vigore 20 giorni dopo. Esonera chi ha meno di 1.000 dipendenti, ma non per i trattamenti ad alto rischio né per quelli che richiedono l'RPD. Oggi vale la regola attuale [oeil-omnibus4] [cons-pe49].
- Notifica delle violazioni («Digital Omnibus»): proposta di 96 ore e di notifica solo per rischio elevato; il Consiglio ha un mandato negoziale del 19/10/2026, ma resta una proposta. Oggi restano le 72 ore [cons-14532] [edpb-omnibus].

## 2. Criticità da segnalare come urgenti

Ordine proposto: prima le scadenze di legge vicine, poi le carenze già sanzionate. «Programma» indica cosa rileva il software su PC e rete (moduli già presenti nel repository o da aggiungere); «Chiedere» le domande per la struttura e i fornitori. Sui dispositivi medicali niente scansioni aggressive, come già prevede `core/src/guides/complesse.ts:71`.

**2.1 Ambito NIS2 e registrazione non verificati**
- Programma: non misurabile.
- Chiedere: persone occupate, fatturato e bilancio degli ultimi esercizi; controllanti, controllate e partecipate, e chi gestisce informatica e sicurezza del gruppo; comunicazioni ACN arrivate via PEC e loro data; accesso al portale ACN; nomi di punto di contatto e sostituto (in un gruppo il punto di contatto può essere un dipendente di un'altra impresa NIS del gruppo [det-314287]).
- Perché è urgente: gli obblighi valgono anche senza registrazione; la prossima finestra è dal 1/1 al 28/2/2027; non registrarsi costa fino allo 0,1% o allo 0,07% del fatturato e fa contestare tutte le altre violazioni [acn-faq-reg] [acn-novita] [d138-38].

**2.2 Referente CSIRT e procedura di notifica mancanti**
- Programma: non misurabile.
- Chiedere: referente CSIRT designato sul portale; procedura scritta che dica chi valuta se un incidente è significativo o è una violazione di dati, chi notifica a CSIRT e Garante e con quale reperibilità, quando si avvisano i pazienti; registro interno delle violazioni; chi accede al portale del Garante; obbligo dei fornitori di avvisare subito.
- Perché è urgente: chi è entrato nel 2026 deve designare il referente entro il 31/12/2026 e notificare dal 1/1/2027; per chi è entrato nel 2025 la notifica è già obbligatoria [det-314287] [acn-nuovi-2026]. Il Garante sanziona chi non notifica: la società privata che gestisce un ospedale a Rozzano ha avuto 20.000 euro per non aver notificato lo smaltimento per errore di un campione di tessuto, che aveva giudicato a rischio basso, più 50.000 euro per carenze di sicurezza (2025); ASL Roma 3 ha avuto 10.000 euro per non aver notificato l'indisponibilità dei dati causata dall'attacco al fornitore regionale (2024) [gar-rozzano] [gar-nl-2024]. La legge chiede di documentare ogni violazione: una procedura scritta è il modo pratico per rispettare i tempi [gdpr].

**2.3 Misure di base NIS2 non completate (entrati nel 2025)**
- Programma: produce evidenze per gli inventari (dispositivi visti in rete; per i PC analizzati: sistema, aggiornamenti, cifratura, servizi in ascolto), ma non li sostituisce.
- Chiedere: per ognuno degli 11 documenti (1.7): esiste? c'è la delibera dell'organo? Esistono gli inventari? Su quali sistemi sono attivi MFA e backup offline? Gli organi hanno fatto la formazione?
- Perché è urgente: il termine era di 18 mesi dalla comunicazione, cioè ottobre 2026 per chi l'ha ricevuta ad aprile 2025. Ogni requisito mancante è già un inadempimento, sanzionabile fino a 7 milioni o all'1,4% del fatturato per gli importanti [acn-base] [acn-faq-misure] [d138-38].

**2.4 Sistemi fuori supporto o in scadenza**
- Programma: per ogni PC rileva già nome, edizione, versione, build e data dell'ultimo aggiornamento (`pc.os`, `pc.updates` in `core/src/engine/kb/metrics.ts`). Da aggiungere: le date per Windows Server e per ogni edizione LTSC (oggi c'è solo un giudizio generico in `core/src/engine/pc.ts:83-92`) e le versioni di Office, Exchange e SQL Server, ricavabili dai programmi installati che `windows/internal/tools/tools_windows.go` già legge. Per SQL Server serve anche l'edizione, perché Express non ha ESU.
- Chiedere: ESU acquistati e per quali macchine; versione del database del gestionale, del LIS o del RIS (al fornitore); PC dentro le apparecchiature (2.6).
- Perché è urgente: il Garante ha sanzionato «l'utilizzo di software obsoleti, per i quali non erano più previsti aggiornamenti di sicurezza» (AOU Alessandria, provvedimento del 17/10/2024, 25.000 euro), 21 macchine con sistema operativo non aggiornabile (ASL Città di Torino, 2024), apparati di sicurezza non aggiornati di un fornitore (2026) e il software senza le ultime patch del fornitore di un centro radiologico (Matera, 2026) [gar-nl-alessandria] [gar-alessandria] [gar-torino] [gar-forn-2026a] [gar-matera]. Per i soggetti NIS gli aggiornamenti sono obbligatori [acn-incontri]. Due scadenze cadono tra un mese.

| Prodotto | Senza aggiornamenti dal | ESU | Fonte |
|---|---|---|---|
| Windows 10 Home, Pro, Enterprise, Education, IoT Enterprise (non LTSC) | 14/10/2025 | per Pro in uso commerciale, Enterprise ed Education 22H2: 61 dollari per PC il primo anno, poi il prezzo raddoppia; è cumulativo (chi compra ora paga 61 + 122 dollari); finisce il 10/10/2028; nessun costo aggiuntivo per le macchine virtuali in Windows 365, Azure Virtual Desktop e Azure | [ms-w10] [ms-2025] [ms-esu-w10] [ms-esu-faq] |
| Windows 11 Home e Pro 24H2 | 13/10/2026 | aggiornare alla versione corrente | [ms-2026] |
| Windows 11 Enterprise, Education e IoT Enterprise 23H2 | 10/11/2026 | aggiornare alla versione corrente | [ms-2026] |
| Windows 10 Enterprise LTSB 2016 | 13/10/2026 | a pagamento fino al 9/10/2029 (versione IoT tramite il produttore dell'apparecchio) | [ms-2016-status] [ms-esu-faq] |
| Windows 10 Enterprise LTSC 2021 | 12/1/2027 (13/1 nel centro messaggi) | a pagamento, in vendita dal 1/9/2026, fino all'8/1/2030 | [ms-2027] [ms-msgcenter] |
| Windows 10 Enterprise LTSC 2019 | supportato fino a gennaio 2029 | — | [ms-ltsc2019] |
| Windows 10 IoT Enterprise LTSC 2021 | supportato fino a gennaio 2032 | — | [ms-iot-ltsc2021] |
| Windows Embedded Standard 7 | 13/10/2020 | solo tramite i produttori, finito il 10/10/2023 | [ms-wes7] |
| Windows Server 2012 e 2012 R2 | 13/10/2026 (fine del terzo e ultimo anno di ESU) | nessuno, nemmeno a pagamento | [ms-2012r2] [ms-2026] |
| Windows Server 2016 | 12/1/2027 (13/1 nelle pagine di stato); ultimo aggiornamento a gennaio 2027 | solo Standard e Datacenter, fino all'8/1/2030; a pagamento anche in Azure | [ms-2027] [ms-msgcenter] [ms-ws2016] [ms-esu-faq] |
| Windows Server 2019 | supportato fino al 9/1/2029 | — | [ms-ws2019] |
| Office 2016 e 2019; Exchange Server 2016 e 2019 | 14/10/2025 | non verificato | [ms-2025] |
| Office 2021 e Office LTSC 2021 | 13/10/2026 | non verificato | [ms-2026] |
| SQL Server 2014 | 9/7/2024 | fino a luglio 2027 (8/7 nelle FAQ ESU, 12/7 nelle pagine del ciclo di vita); gratuito sulle macchine virtuali Azure | [ms-sql-esu] [ms-2027] |
| SQL Server 2016 | 14/7/2026 | fino al 17/7/2029 | [ms-sql-esu] |
| SQL Server 2017 | 12/10/2027 | — | [ms-2027] |
| SQL Server 2019 | supportato fino all'8/1/2030 | — | [ms-sql2019] |

L'ESU di SQL Server costa circa il 75% della licenza all'anno; vale solo per Enterprise e Standard con l'ultimo Service Pack; in sede si compra solo con Software Assurance o abbonamento; non esiste per Express, Web e Developer [ms-sql-esu] [ms-sql-eos].

**2.5 Accessi remoti e account senza MFA; account amministrativi condivisi**
- Programma: Desktop remoto attivo, con o senza NLA (`pc.rdp`); programmi in ascolto su tutte le reti (`pc.procs.listen`); programmi di assistenza remota installati. La MFA e l'esposizione su Internet non si vedono dall'interno.
- Chiedere: c'è la MFA su VPN, accessi dei fornitori, posta e account amministrativi? Gli account sono nominativi o generici? Esiste l'elenco degli amministratori di sistema, comprese le persone dei fornitori, con verifica annuale e log dei loro accessi? Elenco di IP pubblici e domini (i soggetti NIS lo comunicano già all'ACN), per un controllo dall'esterno concordato.
- Perché è urgente: l'accesso remoto senza MFA ricorre nelle sanzioni sanitarie dopo un ransomware: ASL napoletana (2023), AOU Alessandria (2024), ASL Città di Torino (2024), istituto privato di cura e riabilitazione di Firenze (2025, attacco partito dal phishing di un collaboratore esterno), AUSL Modena (2026) [gar-napoli-asl] [gar-alessandria] [gar-torino] [gar-firenze] [gar-modena]. Ad Alessandria le utenze di manutenzione erano generiche con massimi privilegi e le utenze VPN dei fornitori avevano privilegi di amministratore di dominio [gar-alessandria]. Nel 2026 due fornitori sono stati sanzionati per «utenze con privilegi amministrativi non individuali» e «credenziali generiche» [gar-forn-2026a] [gar-forn-2026b]. Gli account condivisi rendono inutili i controlli sui log [gar-ads-2025]. Per i soggetti NIS la MFA è richiesta almeno sui sistemi rilevanti [all-1]. La MFA sulla posta si giustifica con i dati ACN sulle caselle compromesse [acn-sanita-pdf], non con sanzioni del Garante.

**2.6 Rete piatta e dispositivi medicali non isolati**
- Programma: dispositivi visti in rete con metodi prudenti (ping, ARP, mDNS, UPnP, nomi; nessuna scansione di porte), VLAN visibili dal PC, test di segmentazione tra le zone.
- Chiedere (all'ingegneria clinica e ai fabbricanti): elenco dei dispositivi collegati, con sistema operativo e data di fine supporto dichiarata per iscritto; schede MDS2 e requisiti di rete; isolamento da Internet; chi li aggiorna e secondo quali indicazioni; come accede da remoto il fabbricante e con quali credenziali; chi segnala al fabbricante i sospetti eventi di sicurezza.
- Perché è urgente: la rete piatta è tra le carenze contestate dopo i ransomware: ASL napoletana (2023: «la carenza di segmentazione delle reti aveva causato la propagazione del virus»), AOU Alessandria (2024), ASL Città di Torino (2024, VLAN non separate da firewall) [gar-napoli-asl] [gar-alessandria] [gar-torino]. Nel 2026 un produttore di apparecchiature elettromedicali è stato sanzionato con 16.000 euro per credenziali generiche condivise sul server usato per l'assistenza tecnica [gar-forn-2026b]. L'ACN raccomanda una rete di gestione separata [acn-incontri]. La MDCG 2019-16 (non vincolante) indica: controlli di accesso alla rete come la segmentazione; isolamento da Internet se non serve; programmi e patch solo secondo le indicazioni del fabbricante; per i componenti a fine vita, dove possibile, misure come l'isolamento; avvisare il fabbricante di ogni sospetto evento di sicurezza [mdcg]. Il fabbricante deve indicare i requisiti minimi di rete e di sicurezza (MDR, allegato I, 17.4; IVDR, allegato I, 16.4) [mdr] [ivdr]. Per alcuni prodotti Embedded gli aggiornamenti estesi arrivano solo dal produttore dell'apparecchio [ms-wes7] [ms-esu-faq]. Nei nuovi acquisti: scheda MDS2 e aggiornamenti per tutta la vita prevista, con un piano di fine vita (ENISA, luglio 2026) [enisa-proc].

**2.7 Backup senza copia offline o mai provato; dati non cifrati**
- Programma: esito dei backup di Windows (`pc.backup`, che non vede NAS né altri programmi) e cifratura del disco con BitLocker.
- Chiedere: dove sono le copie; se almeno una è offline o immutabile, con credenziali separate; data e durata dell'ultima prova di ripristino; per quanto si conservano copie e archivio rispetto ai tempi clinici (1.5); cifratura di copie, portatili e archivi in cloud.
- Perché è urgente: per il Garante una copia offline è «una misura fondamentale» contro il ransomware; come buone pratiche indica regola 3-2-1, copie immutabili, controlli severi sugli account di backup, rete di backup separata e copie cifrate (provvedimento del 14/7/2026, 120.000 euro a una società non sanitaria) [gar-backup-2026]. Per i soggetti NIS la copia offline dei sistemi rilevanti è obbligatoria [all-1]. Il GDPR chiede ripristino tempestivo e verifiche regolari [gdpr]. A Firenze (2025) i dati sono stati ripristinati da backup immutabili [gar-firenze]. Se i dati violati erano cifrati in modo da renderli incomprensibili non serve avvisare i pazienti (art. 34, par. 3), ma la notifica al Garante va valutata comunque [gdpr]. Nei casi sanitari letti il backup non era tra le carenze contestate: va presentato come rischio grave, non come «già sanzionato».

**2.8 Accessi a cartella e dossier non tracciati; log non controllati**
- Programma: non misurabile dal PC: dipende dal gestionale.
- Chiedere al fornitore del gestionale o del dossier: si registrano anche le sole consultazioni? Per quanto tempo? Ci sono alert sugli accessi anomali? Chi fa i controlli periodici? Il paziente può sapere quale struttura o reparto ha consultato e quando? Esistono una raccolta centralizzata dei log e strumenti EDR?
- Perché è urgente: tra il 2025 e il 2026 il Garante ha sanzionato cinque strutture per il dossier: Casa di Cura Città di Roma (12.000 euro, nessun alert automatico), ULSS 3 Serenissima (18.000 euro), AOU Careggi (20.000 euro dopo la riduzione decisa dal Tribunale), AORN dei Colli (15.000 euro: «non vi erano sistemi di alert a campione, né sistemi di audit log», verifiche solo su richiesta), ASUGI (2026, trattamento dichiarato illecito) [gar-cittaroma] [gar-ulss3] [gar-careggi] [gar-aorn] [gar-asugi]. Ad Alessandria mancava un sistema di log management; a Torino l'attacco è stato scoperto tardi [gar-alessandria] [gar-torino]. L'ACN raccomanda gestione dei log e strumenti EDR/XDR [acn-incontri].

**2.9 Portale referti esposto (laboratori e diagnostica)**
- Programma: non visibile dall'interno; con l'indirizzo del portale si può concordare una verifica dall'esterno.
- Chiedere: chi gestisce il portale; quando è stato aggiornato; come si autentica il paziente; per quanti giorni restano online i referti; quando è stato fatto l'ultimo test di sicurezza; come si inviano i referti per e-mail.
- Perché è urgente: un centro diagnostico privato di Napoli è stato sanzionato con 8.000 euro per una pagina vulnerabile e password degli amministratori del sito conservate «in chiaro» (2025); un centro radiologico privato di Matera con 16.000 euro perché il software del fornitore non aveva le ultime patch e, cambiando un numero nell'indirizzo web, si vedevano referti anche del 2021: è stata sanzionata la struttura, che doveva vigilare (2026) [gar-napoli-cd] [gar-matera] [gar-referti-2009].

**2.10 Fornitori senza contratto o non controllati**
- Programma: programmi di assistenza remota installati e servizi in ascolto (2.5).
- Chiedere: elenco dei fornitori che trattano dati dei pazienti (gestionale, LIS, RIS, PACS, cloud, backup, teleassistenza, archivio esterno), con contratto o nomina ai sensi dell'art. 28; verifiche documentate su di loro (aggiornamenti, account nominativi, MFA, cifratura). Per i soggetti NIS anche: inventario dei fornitori e dei loro servizi, elenco dei fornitori rilevanti per maggio 2027, clausole di sicurezza nei contratti nuovi o rinnovati.
- Perché è urgente: un attacco al fornitore diventa una violazione che la struttura deve gestire e notificare (fornitore dei software gestionali di poliambulatori e laboratori, 2026: 26 strutture clienti coinvolte) [gar-forn-2026a]. Il Garante sanziona chi non vigila: Matera (2026); una casa di cura di Piacenza, ammonita per una cartella clinica smarrita presso un archivio esterno (2025); la Regione Lazio, 120.000 euro (2024) [gar-matera] [gar-piacenza] [gar-lazio]. Nel 2026 i disservizi da attacchi a fornitori terzi sono tra gli eventi più frequenti, e l'incidente cloud del 23/3/2026 ha avuto ripercussioni su numerose strutture [acn-sanita-pdf]. Per i soggetti NIS inventario dei fornitori e clausole sono requisiti [all-1] [acn-faq-misure] [det-314287].

**2.11 Documenti privacy di base mancanti**
- Programma: non misurabile.
- Chiedere: registro dei trattamenti aggiornato; RPD nominato, oppure valutazione scritta del perché no, con contatti pubblicati e comunicati al Garante; DPIA del gestionale clinico e dei sistemi nuovi (cloud, portale referti); registro delle violazioni; elenco degli amministratori di sistema.
- Perché è urgente: il registro va mostrato al Garante se lo chiede, e registro, DPIA e RPD mancanti si sanzionano fino a 10 milioni o al 2% del fatturato [gdpr]; nel 2026 una società di analisi di dati sanitari ha avuto 7 milioni, anche per la DPIA mancante [gar-7mln]; i controlli in corso partono anche dalle violazioni notificate [gar-ispezioni].

**2.12 Requisiti di accreditamento sui sistemi (strutture accreditate)**
- Programma: l'inventario di rete aiuta a completare l'elenco delle attrezzature collegate, ma non lo sostituisce.
- Chiedere: manuale della propria Regione; inventario di tutte le attrezzature con manutenzione e vetustà; come si garantisce la continuità se i sistemi si fermano; prova dell'alimentazione del FSE; interoperabilità della prenotazione con il CUP.
- Perché è urgente: senza interoperabilità con il CUP gli accordi con il SSN sono nulli [dl73-3]; il FSE pesa nella scelta degli erogatori [dm-2022]; in Emilia-Romagna i requisiti andavano posseduti entro il 31/12/2024 [er-1314-delibera]; nelle Marche un requisito NOP mancante, tra cui FSE e inventario nel manuale «concorrenza», rende la struttura non accreditabile [marche-1572] [marche-conc].

## 3. Testi del repository da correggere

### `core/src/guides/complesse.ts`
- **:75** presenta la IEC 80001-1 come fonte degli obblighi della struttura → «… (indicazioni MDCG 2019-16; processo secondo la norma tecnica IEC 80001-1; obblighi da GDPR, NIS2 se applicabile e accreditamento regionale)»; MDR e IVDR obbligano solo il fabbricante [mdcg] [iec-80001].
- **:79** ricalca l'impostazione dell'edizione 2010 (reti che collegano dispositivi) → «La norma tecnica IEC 80001-1:2021, che sostituisce l'edizione 2010 e non è una legge, indica come l'organizzazione sanitaria gestisce il rischio prima, durante e dopo il collegamento di un sistema IT sanitario alla propria infrastruttura IT, considerando safety (sicurezza delle persone in senso ampio), efficacia e sicurezza informatica. La MDCG 2019-16 (revisione 1, luglio 2020) non è vincolante.» [iec-80001] [mdcg]
- **:216** violazioni: mancano «senza ingiustificato ritardo e, ove possibile», la procedura online, il rischio basso che non esonera, smarrimento e distruzione di documenti e campioni, l'avviso del fornitore e la documentazione di ogni violazione (art. 33, par. 5) → riscrivere come in 1.5 [gdpr] [gar-databreach] [gar-rozzano] [edpb-9-2022].
- **:217** manca il registro; DPIA e RPD senza criteri → registro sempre obbligatorio; DPIA prima di avviare il trattamento; RPD con i criteri, la motivazione scritta, la comunicazione al Garante e le incompatibilità di 1.5 [gar-2019] [gar-faq-rpd] [gar-dpia-elenco].
- **:218** sembra che basti la nomina → aggiungere i contenuti del contratto (1.5) e la vigilanza documentata sul fornitore, che il Garante sanziona se manca [gdpr] [gar-matera] [gar-nl-2024].
- **:222** amministratori di sistema → aggiungere la modifica del 25/6/2009, il valore di linea guida («ancora valido», Garante 2025), le persone dei fornitori nell'elenco e il divieto di account amministrativi condivisi [gar-ads-2008] [gar-ads-2025].
- **:223** dossier: «registri conservati per 24 mesi… chi ha consultato» è impreciso → «registrazione di ogni accesso, comprese le sole consultazioni; log conservati per almeno 24 mesi; alert sugli accessi anomali e controlli periodici; su richiesta il paziente sa quale struttura o reparto ha consultato, con data e ora» [gar-dossier].
- **:226** NIS2 corretto ma senza soglie né date → aggiungere soglie e gruppo (1.2), calendario annuale (1.3), punto di contatto, sostituto e referente CSIRT, misure di base con i loro termini (1.4) e la data dell'ultimo controllo del testo [d138-3] [racc-2003-361] [det-314287] [det-379907] [det-127434].
- **:227-231** tabella delle notifiche incompleta → aggiungere relazione intermedia su richiesta del CSIRT, incidente in corso (relazione mensile, finale entro un mese dalla chiusura), solo incidenti significativi di base qualunque sia la causa, notifica del referente CSIRT, decorrenza (gennaio 2026 per gli entrati nel 2025, 1/1/2027 per gli entrati nel 2026) [d138-25] [all-3] [all-4] [acn-faq-misure] [det-314287].
- **:232** organi: corretto ma incompleto → aggiungere sorveglianza, divieto di delega, gli 11 documenti, formazione periodica del personale, sanzioni e sanzione accessoria (1.7) [d138-23] [acn-faq-oda] [acn-faq-ruoli] [d138-38].
- **:237-239** norme tecniche → riga IEC: «gestione del rischio prima, durante e dopo il collegamento di sistemi IT sanitari (norma tecnica)»; riga MDR: aggiungere l'IVDR (2017/746), che gli obblighi sono del fabbricante e che la MDCG non è vincolante; nuova riga: «Determinazione ACN 379907/2025: misure di base NIS obbligatorie (allegato 1 importanti, allegato 2 essenziali), basate sul Framework Nazionale per la Cybersecurity e la Data Protection 2025»; riga AgID non verificata (sezione 4) [iec-80001] [ivdr] [mdcg] [det-379907].
- **:243-248** elenco non allineato alle misure ACN → aggiungere inventario dei servizi di terzi, cloud compreso, e dei fornitori (flussi di rete obbligatori solo per gli essenziali), MFA e copia offline almeno dei sistemi rilevanti, documenti approvati dagli organi; a :245 le durate dei log (accessi degli amministratori almeno 6 mesi, accessi a cartella e dossier almeno 24 mesi) e gli alert; a :248 i requisiti di sicurezza nei contratti firmati, rinnovati o prorogati dopo il termine per le misure [all-1] [acn-faq-misure] [gar-ads-2008] [gar-dossier].
- **:204** la guida «Privacy, NIS2 e norme per le reti sanitarie» non tratta accreditamento, referti online e conservazione → aggiungere CUP, FSE e requisiti regionali con rinvio al manuale della propria Regione (1.6), linee guida sui referti online, consegna della documentazione entro 7 giorni e conservazione dei documenti digitali (1.5) [dl73-3] [dm-2022] [er-1314] [marche-1572] [gar-referti-2009] [l24-4] [cad-44].
- Da **non** correggere: **:74** («aggiornamenti validati per tutto il ciclo di vita») è giusto: la MDCG chiede di gestire la sicurezza lungo l'intero ciclo di vita e il MDR chiede la sorveglianza dopo la vendita durante l'intera vita del dispositivo (art. 83). Si può aggiungere «e indicare per iscritto la data di fine supporto» [mdcg] [mdr].

### `core/src/guides/sicurezza.ts`
- **:96** attribuisce la segmentazione alla IEC 80001-1. Correzione: «raccomandata dalla MDCG 2019-16 (controlli di accesso alla rete, come la segmentazione); la IEC 80001-1 dà il processo per gestire il rischio» [mdcg] [iec-80001].
- **:266** sembra che al CSIRT basti una comunicazione entro 24 ore. Correzione: «valutare subito gli obblighi di notifica: al Garante senza ingiustificato ritardo e, se possibile, entro 72 ore (esonera solo un rischio improbabile, non uno basso); per i soggetti NIS, se l'incidente è significativo, al CSIRT Italia: pre-notifica entro 24 ore, notifica entro 72 ore, relazione finale entro un mese; in ogni caso annotare la violazione nel registro interno.» [gdpr] [gar-rozzano] [d138-25]
- **:303** «6-12 mesi» può sembrare sufficiente per tutti i log. Aggiungere: «ma gli accessi degli amministratori vanno conservati almeno 6 mesi e gli accessi a cartella e dossier almeno 24 mesi» [gar-ads-2008] [gar-dossier].
- **:308** dossier: stessa correzione di complesse.ts:223; il provvedimento del 2008 oggi vale come linea guida [gar-dossier] [gar-ads-2025].
- **:347** backup. Aggiungere: per il Garante la copia offline è «una misura fondamentale» contro il ransomware; per i soggetti NIS è obbligatoria almeno per i sistemi rilevanti; copie e archivio devono rispettare i tempi di conservazione clinici (cartelle senza limite, immagini almeno 10 anni) e, per i documenti solo digitali, le regole di conservazione del CAD [gar-backup-2026] [all-1] [gar-2019] [cad-44].
- Da **non** correggere: **:142** («per tutto il ciclo di vita») è giusto per lo stesso motivo di complesse.ts:74; si può aggiungere «e fino a quale data».

### `core/src/guides/glossario.ts`
- **:62 ESU**: «Programma di Microsoft, di norma a pagamento, che prolunga per un periodo limitato gli aggiornamenti di sicurezza di alcuni prodotti fuori supporto (Windows 10, Windows Server, SQL Server). Per Windows 10 in azienda costa 61 dollari per PC il primo anno, il prezzo raddoppia ogni anno, è cumulativo e finisce il 10/10/2028. Non esiste per tutte le edizioni: per esempio non per SQL Server Express e, per Windows Server 2016, solo per Standard e Datacenter.» [ms-esu-w10] [ms-esu-faq] [ms-sql-esu]
- **:63 LTSC**: «Edizioni di Windows per postazioni specializzate, senza aggiornamenti di funzionalità, con una fine supporto diversa per edizione: Windows 10 Enterprise LTSB 2016 è finita il 13/10/2026, la LTSC 2021 finisce il 12/1/2027 (per entrambe esiste l'ESU a pagamento), la IoT Enterprise LTSC 2021 arriva a gennaio 2032.» [ms-2016-status] [ms-2027] [ms-esu-faq] [ms-iot-ltsc2021]
- **:153 IEC 80001-1**: «Norma tecnica (edizione 2021, sostituisce quella del 2010) sulla gestione del rischio prima, durante e dopo il collegamento di sistemi IT sanitari all'infrastruttura IT, per safety, efficacia e sicurezza informatica.» [iec-80001]
- **:175 MDCG 2019-16**: «Linea guida europea non vincolante (dicembre 2019, revisione 1 di luglio 2020). MDR e IVDR obbligano i fabbricanti, ma la sicurezza è responsabilità condivisa di fabbricanti, fornitori, strutture sanitarie, pazienti, integratori, operatori e autorità.» [mdcg]
- **:176 MDR**: aggiungere che i requisiti dell'allegato I sono obblighi del fabbricante e il rinvio al Regolamento (UE) 2017/746 (IVDR) per i diagnostici in vitro, come gli analizzatori di laboratorio [mdr] [ivdr].
- **:186 NIS2**: «… recepita con il D.Lgs. 138/2024; si applica alle strutture sanitarie almeno medie, gruppo compreso, e in casi particolari anche a strutture più piccole.» [acn-faq-settori] [d138-3]
- Voci mancanti (controllato sul file): RPD/DPO, registro dei trattamenti, responsabile del trattamento, amministratore di sistema, violazione dei dati personali, dossier sanitario, FSE, IVDR, ACN, punto di contatto, referente CSIRT.

### `core/src/engine/kb/assessment.ts`
- **:8 e :30-37** nessuna area su obblighi e scadenze. Nuova area «Obblighi e scadenze» con domande su: ambito NIS verificato, gruppo compreso; registrazione ACN e dati aggiornati; punto di contatto, sostituto e referente CSIRT; documenti approvati e formazione degli organi; misure di base entro il termine; categorizzazione; registro dei trattamenti; RPD nominato e comunicato al Garante, oppure valutazione scritta; DPIA del gestionale clinico; requisiti di accreditamento sui sistemi (sicurezza, continuità, FSE, CUP). Mancano anche domande su elenco e verifica annuale degli amministratori di sistema, tempi di conservazione di cartelle e immagini, cifratura di backup e portatili, sicurezza del portale referti. Pesi proposti: 3 per registrazione, referente CSIRT, documenti degli organi e misure di base; 2 per il resto [acn-faq-misure] [acn-faq-ruoli] [gar-2019] [dl73-3].
- **:47** `med-inventario`: «Esiste un inventario di tutte le apparecchiature, che indichi quelle collegate in rete, il sistema operativo e la data di fine supporto, condiviso tra servizi informatici e ingegneria clinica?» [er-1314] [marche-1572]
- **:55** aggiornare con regolarità non basta se il sistema è fuori supporto. Nuova domanda `acc-supporto` (peso 3, azione `patch-management`): «Sistemi operativi, server, Office, posta e database sono tutti in una versione supportata o coperta da ESU, con un elenco delle date di fine supporto?» [ms-2026] [gar-alessandria]
- **:56** `acc-contratti`: peso da 1 a 3. Testo: «I fornitori che trattano dati dei pazienti hanno contratto o nomina ai sensi dell'art. 28, con requisiti di sicurezza? Per i soggetti NIS, i contratti nuovi o rinnovati con i fornitori che possono incidere sulla sicurezza, anche se non trattano dati personali, hanno clausole di sicurezza, ed esiste un inventario dei fornitori e dei loro servizi, cloud compreso?» Aggiungere una domanda sulla vigilanza: verifiche almeno annuali su account nominativi, MFA e aggiornamenti dei fornitori con accesso ai dati clinici, ed elenco dei loro amministratori di sistema [gdpr] [gar-matera] [all-1] [acn-faq-misure].
- **:70** `inc-notifiche`: «Esiste una procedura scritta che stabilisce chi valuta e chi notifica: al Garante senza ritardo e se possibile entro 72 ore; per i soggetti NIS al CSIRT Italia (pre-notifica entro 24 ore, notifica entro 72 ore, relazione finale entro un mese); quando si avvisano i pazienti; come i fornitori segnalano i loro incidenti? Esistono un registro di tutte le violazioni e un referente CSIRT designato?» [gdpr] [d138-25] [gar-databreach] [det-314287]
- **:71** `inc-log`: «I log degli accessi amministrativi sono conservati almeno 6 mesi in forma non modificabile, e quelli degli accessi a cartella e dossier, comprese le consultazioni, almeno 24 mesi, con alert sugli accessi anomali e controlli periodici?» [gar-ads-2008] [gar-dossier]
- **:72** `inc-formazione`: «Esiste un piano di formazione approvato dagli organi di amministrazione, che comprende gli stessi organi oltre al personale (phishing, segnalazione degli incidenti)?» [d138-23] [all-1]

### Fuori dai quattro file
- `core/src/engine/pc.ts:83-92` e `core/src/engine/kb/metrics.ts:754`: Windows Server ed edizioni LTSC hanno solo un giudizio «info» generico. Il testo LTSC («riceve aggiornamenti di sicurezza per più anni») non vale più per la LTSB 2016 e sta per scadere per la LTSC 2021; Windows Server 2012/2012 R2 non ha più alcun aggiornamento. Servono le date della tabella in 2.4. Le date di Windows 10 e 11 sono già coerenti con Microsoft [ms-2016-status] [ms-2027] [ms-2012r2].

## 4. Da verificare e lacune

- **NIS2**
  - Struttura che doveva registrarsi e non l'ha fatto: le dichiarazioni fuori finestra sono «tardive» e, se presentate entro il 1° settembre, valgono per l'anno in corso; la registrazione tardiva è sanzionata. Se convenga presentarla subito o aspettare il 1/1/2027 va chiesto all'ACN o a un legale [det-314287] [d138-38].
  - Minimi delle sanzioni in euro (un ventesimo e un trentesimo del massimo: circa 500.000 e 233.333 euro, calcolo non verificato) e come si combinano con i tetti dello 0,1% e dello 0,07%: da verificare con un legale [d138-38].
  - Regola dei due esercizi consecutivi per cambiare categoria di dimensione (Raccomandazione 2003/361, art. 4): nessun testo ACN la applica alla NIS [racc-2003-361].
  - Laboratori di analisi e diagnostica per immagini: nessun testo ACN li nomina; l'inclusione deriva dalla definizione europea di prestatore di assistenza sanitaria [dir-2011-24].
  - Non verificato se qualche struttura privata sia soggetto critico (direttiva CER). Non esiste un elenco pubblico dei soggetti NIS sanitari.
  - Date di applicazione delle misure rafforzate e termini per chi entrerà nell'elenco nel 2027: da ricontrollare dopo il Tavolo di dicembre 2026 [acn-giornata].
  - Determinazioni ACN del 2026 lette solo in PDF su acn.gov.it, non in Gazzetta Ufficiale; il numero 314287 è ricavato dal nome del file. La pagina ACN sulla registrazione contiene ancora testi del 2025: fa fede la determinazione.
  - Decreti correttivi del D.Lgs. 138/2024 o modifiche europee della NIS2 (per esempio nel «Digital Omnibus»): non cercati a fondo. Gli articoli letti su Normattiva sono ancora nel testo originario (in vigore dal 16/10/2024).
- **Dati sanitari**
  - Vigenza del d.m. 14/2/1997 (immagini almeno 10 anni) dopo il d.lgs. 101/2020, che non lo abroga espressamente; la circolare del 19/12/1986 non è stata letta in originale.
  - Referti ambulatoriali e di laboratorio: nessuna regola nazionale trovata. Esempio lombardo (Titolario, versione 04, in vigore dal 1/1/2018): referti di laboratorio 5 anni; referti di prestazioni ambulatoriali 10 anni dalla chiusura del fascicolo (30 per la chirurgia); referti radiologici senza limite; immagini 10 anni [lomb-tit]. Va verificata la regola della Regione della struttura.
  - Art. 44 del CAD applicato alla documentazione clinica solo digitale: da confermare con un legale [cad-44].
  - Importo della sanzione ASUGI non leggibile (parti omesse nella pubblicazione).
  - Nessun provvedimento 2023-2026 trovato contro un laboratorio di analisi privato per ransomware.
  - Non coperti: garanzie dell'art. 2-septies del Codice privacy; obblighi FSE dei privati oltre l'accreditamento; spazio europeo dei dati sanitari (EHDS, reg. UE 2025/327); Cyber Resilience Act; AI Act.
- **Dispositivi e sistemi**
  - IEC 80001-1: letto solo il riassunto ufficiale. Non verificati il testo integrale, il rapporto con la ISO/IEC 81001-4-1 ed eventuali atti che la rendano obbligatoria [iec-80001].
  - salute.gov.it non raggiungibile: Raccomandazione n. 9 del Ministero della Salute e indicazioni ministeriali sui dispositivi non verificate.
  - Misure minime ICT AgID (complesse.ts:239): vigenza e rapporto con le misure NIS non verificati.
  - Microsoft: alcune date differiscono di un giorno tra le pagine (ora UTC o del Pacifico). Non verificati: prezzi ESU in euro e canali di acquisto, costo dell'ESU di Windows Server 2016, ESU di Office ed Exchange, fine del supporto esteso di Windows Server 2022 (passato al supporto esteso il 13/10/2026), date di SQL Server 2022.
- **Accreditamento**: verificate solo Emilia-Romagna e Marche. Per le Marche non sono verificati l'atto che adotta il manuale del 2024 né atto e ambito del manuale «concorrenza».
- **Dati sulle minacce**: il rapporto ACN sulla sanità viene aggiornato allo stesso indirizzo (versione letta: gennaio 2024–giugno 2026). Non mescolare le cifre della news ACN del 31/10/2025, che coprono periodi diversi. Le cifre della Relazione annuale ACN 2025 e i casi della Relazione annuale 2025 del Garante sono stati visti solo in risultati di ricerca.
- **Fonti fuori elenco**: MDCG 2019-16 (health.ec.europa.eu), linee guida WP243 e WP248 (ec.europa.eu), Osservatorio legislativo del Parlamento europeo e registro del Consiglio sono siti ufficiali UE ma non sono nell'elenco delle fonti primarie: se la relazione accetta solo quell'elenco, vanno segnati «da confermare».
- **Repository**: non controllate le altre guide che citano NIS2 o GDPR.
- **Da non usare** (smentito o corretto dai verificatori): «il Garante ha ordinato ad ASUGI controlli trimestrali» (era la procedura interna di ASUGI); posta senza MFA e backup senza copia offline come «carenze più sanzionate in sanità»; le date delle newsletter al posto di quelle dei provvedimenti (Regione Lazio 21/3/2024, non aprile; Alessandria 17/10/2024, non dicembre); «18 mesi dalla comunicazione» per gli entrati nel 2026; dichiarazione 2026 «eventuale» per chi era già registrato; la MDCG che limiterebbe la sicurezza alla sola durata del supporto; l'inventario ENISA «di tutte le apparecchiature» (riguarda solo i sistemi informativi clinici); «i servizi esposti si risolvono solo aggiornando»; sanzioni sanitarie «da 8.000 a 70.000 euro» e il fornitore da 120.000 euro presentato come sanitario; soglia di 750 dipendenti per il registro (era la proposta della Commissione); il numero 5 per gli eventi ransomware del 2025 (la fonte dice solo che gli 8 del 2026 superano il totale 2025); «309 incidenti significativi nel 2023» (non è nel Piano d'azione UE).

## Link alle fonti

I riferimenti tra parentesi quadre nel testo puntano a questi indirizzi.

[d138-3]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2024-09-04;138~art3
[d138-6]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2024-09-04;138~art6
[d138-7]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2024-09-04;138~art7
[d138-23]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2024-09-04;138~art23
[d138-25]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2024-09-04;138~art25
[d138-38]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2024-09-04;138~art38
[d138-42]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2024-09-04;138~art42
[gu-138]: https://www.gazzettaufficiale.it/eli/id/2024/10/01/24G00155/sg
[dir-2011-24]: https://eur-lex.europa.eu/legal-content/IT/TXT/HTML/?uri=CELEX:32011L0024
[racc-2003-361]: https://eur-lex.europa.eu/legal-content/IT/TXT/HTML/?uri=CELEX:32003H0361
[acn-faq-settori]: https://www.acn.gov.it/portale/faq/nis/settori-sottosettori-e-tipologie-di-soggetto
[acn-faq-ambito]: https://www.acn.gov.it/portale/faq/nis/ambito
[acn-faq-reg]: https://www.acn.gov.it/portale/faq/nis/registrazione
[acn-faq-misure]: https://www.acn.gov.it/portale/faq/nis/misure-di-sicurezza-e-notifica-di-incidenti
[acn-faq-ruoli]: https://www.acn.gov.it/portale/faq/nis/ruoli-e-procedure
[acn-faq-oda]: https://www.acn.gov.it/portale/w/aggiornate-le-faq-acn-sugli-obblighi-degli-organi-di-amministrazione-e-direttivi-dei-soggetti-nis
[acn-obblighi]: https://www.acn.gov.it/portale/nis/obblighi
[acn-normativa]: https://www.acn.gov.it/portale/nis/la-normativa
[acn-base]: https://www.acn.gov.it/portale/nis/modalita-specifiche-base
[acn-novita]: https://www.acn.gov.it/portale/w/le-novita-per-i-soggetti-nis
[acn-prossimi]: https://www.acn.gov.it/portale/w/nis-i-prossimi-passi-nell-attuazione-della-nuova-disciplina
[acn-nuovi-2026]: https://www.acn.gov.it/portale/w/nis-online-le-determine-sugli-adempimenti-per-i-nuovi-soggetti-e-sulle-modalita-di-accesso-alla-piattaforma-acn
[acn-tavolo]: https://www.acn.gov.it/portale/w/acn-convoca-il-tavolo-per-l-attuazione-della-disciplina-nis
[acn-det155238]: https://www.acn.gov.it/portale/w/nis-pubblicate-le-modalita-per-l-elencazione-e-la-categorizzazione-delle-attivita-e-dei-servizi
[acn-seconda-fase]: https://www.acn.gov.it/portale/w/nis-avviata-la-seconda-fase
[acn-incontri]: https://www.acn.gov.it/portale/w/acn-avvia-un-ciclo-di-incontri-con-i-settori-critici-nis
[acn-giornata]: https://www.acn.gov.it/portale/documents/d/guest/prima-giornata_nis_def
[acn-sanita-pdf]: https://www.acn.gov.it/portale/documents/20119/551838/acn_la+minaccia+cyber+al+settore+sanitario_clear.pdf/0f72c9c8-58e0-fcb0-7367-0999dced74e8?t=1762356422573
[det-314287]: https://www.acn.gov.it/portale/documents/d/guest/detacn_piattaforma_314287-2026_signeddg
[det-379907]: https://www.acn.gov.it/portale/documents/d/guest/detacn_obblighi_2511-v3_signed
[det-127434]: https://www.acn.gov.it/portale/documents/d/guest/detacn_misuresicurezza-v4_post
[all-1]: https://www.acn.gov.it/portale/documents/d/guest/allegato-1-v2
[all-3]: https://www.acn.gov.it/portale/documents/d/guest/allegato-3-v2
[all-4]: https://www.acn.gov.it/portale/documents/d/guest/allegato-4-v2
[gdpr]: https://eur-lex.europa.eu/legal-content/IT/TXT/HTML/?uri=CELEX:32016R0679
[gar-2019]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/9091942
[gar-faq-rpd]: https://www.garanteprivacy.it/faq-sul-responsabile-della-protezione-dei-dati-rpd-in-ambito-privato
[wp243]: https://ec.europa.eu/newsroom/article29/redirection/document/44100
[wp248]: https://ec.europa.eu/newsroom/article29/redirection/document/47711
[gar-dpia-elenco]: https://www.garanteprivacy.it/documents/10160/0/ALLEGATO+1+Elenco+delle+tipologie+di+trattamenti+soggetti+al+meccanismo+di+coerenza+da+sottoporre+a+valutazione+di+impatto.pdf/b9ceefa9-dd65-df86-fed4-df3c3570f59d?version=1.1
[gar-databreach]: https://www.garanteprivacy.it/data-breach
[edpb-01-2021]: https://www.edpb.europa.eu/system/files/documents/2022-01/edpb_guidelines_012021_pdbnotification_adopted_en.pdf
[edpb-9-2022]: https://www.edpb.europa.eu/system/files/2023-04/edpb_guidelines_202209_personal_data_breach_notification_v2.0_en.pdf
[gar-rozzano]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10184697
[gar-nl-2024]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10002052
[gar-lazio]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10002287
[gar-matera]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10311455
[gar-piacenza]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10132289
[gar-forn-2026a]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10280177
[gar-forn-2026b]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10286466
[gar-napoli-asl]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/9943230
[gar-alessandria]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10086523
[gar-nl-alessandria]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10086101
[gar-torino]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10074293
[gar-modena]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10250180
[gar-firenze]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10196105
[gar-backup-2026]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10292124
[gar-napoli-cd]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10184654
[gar-referti-2009]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/print/1679033
[gar-dossier]: https://www.garanteprivacy.it/documents/10160/0/Linee+guida+in+materia+di+dossier+sanitario+-+Allegato+A.pdf/64853436-7a69-4b18-b0b5-9c1abd8e2304?version=1.4
[gar-cittaroma]: https://www.garanteprivacy.it/web/guest/home/docweb/-/docweb-display/docweb/10169116
[gar-ulss3]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/print/10144184
[gar-careggi]: https://www.garanteprivacy.it/web/guest/home/docweb/-/docweb-display/docweb/10166336
[gar-aorn]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10262049
[gar-asugi]: https://www.garanteprivacy.it/web/guest/home/docweb/-/docweb-display/docweb/10272963
[gar-fse-bo]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10324489
[gar-ispezioni]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10296923
[gar-ads-2008]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/print/1577499
[gar-ads-2025]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/print/10110241
[gar-7mln]: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/10302141
[d101-22]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2018-08-10;101~art22
[l24-4]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2017-03-08;24~art4
[cad-44]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2005-03-07;82~art44
[lomb-tit]: <https://www.regione.lombardia.it/content/dam/rl/canali-tematici-servizi/01-sanita/14-monitoraggio-dei-servizi-sanitari/red-gestione-della-documentazione-sanitaria/allegati/Titolario+e+Massimario+RL+(vers04_2018).pdf>
[oeil-omnibus4]: <https://oeil.secure.europarl.europa.eu/oeil/en/procedure-file?reference=2025/0130(COD)>
[cons-pe49]: https://data.consilium.europa.eu/doc/document/PE-49-2026-INIT/en/pdf
[cons-14532]: https://data.consilium.europa.eu/doc/document/ST-14532-2026-INIT/en/pdf
[edpb-omnibus]: https://www.edpb.europa.eu/system/files/2026-02/edpb_edps_jointopinion_202602_digitalomnibus_en.pdf
[mdr]: https://eur-lex.europa.eu/legal-content/IT/TXT/HTML/?uri=CELEX:32017R0745
[ivdr]: https://eur-lex.europa.eu/legal-content/IT/TXT/HTML/?uri=CELEX:32017R0746
[mdcg]: https://health.ec.europa.eu/document/download/b23b362f-8a56-434c-922a-5b3ca4d0a7a1_en
[iec-80001]: https://webstore.iec.ch/en/publication/34263
[enisa-proc]: https://www.enisa.europa.eu/sites/default/files/2026-07/Procurement%20guidelines%20for%20the%20cybersecurity%20of%20hospitals%20and%20healthcare%20providers.pdf
[enisa-etl]: https://www.enisa.europa.eu/sites/default/files/2026-09/ENISA%20Threat%20Landscape%202026_Final.pdf
[ms-w10]: https://learn.microsoft.com/en-us/lifecycle/products/windows-10-home-and-pro
[ms-2025]: https://learn.microsoft.com/en-us/lifecycle/end-of-support/end-of-support-2025
[ms-2026]: https://learn.microsoft.com/en-us/lifecycle/end-of-support/end-of-support-2026
[ms-2027]: https://learn.microsoft.com/lifecycle/end-of-support/end-of-support-2027
[ms-esu-w10]: https://learn.microsoft.com/windows/whats-new/extended-security-updates
[ms-esu-faq]: https://learn.microsoft.com/lifecycle/faq/extended-security-updates
[ms-msgcenter]: https://learn.microsoft.com/windows/release-health/windows-message-center
[ms-2012r2]: https://learn.microsoft.com/windows/release-health/status-windows-8.1-and-windows-server-2012-r2
[ms-2016-status]: https://learn.microsoft.com/en-us/windows/release-health/status-windows-10-1607-and-windows-server-2016
[ms-ws2016]: https://learn.microsoft.com/en-us/lifecycle/products/windows-server-2016
[ms-ws2019]: https://learn.microsoft.com/en-us/lifecycle/products/windows-server-2019
[ms-ltsc2019]: https://learn.microsoft.com/en-us/lifecycle/products/windows-10-enterprise-ltsc-2019
[ms-iot-ltsc2021]: https://learn.microsoft.com/en-us/lifecycle/products/windows-10-iot-enterprise-ltsc-2021
[ms-wes7]: https://learn.microsoft.com/en-us/lifecycle/products/windows-embedded-standard-7
[ms-sql-esu]: https://learn.microsoft.com/en-us/sql/sql-server/end-of-support/extended-security-updates-frequently-asked-questions
[ms-sql-eos]: https://learn.microsoft.com/en-us/sql/sql-server/end-of-support/sql-server-end-of-support-overview
[ms-sql2019]: https://learn.microsoft.com/en-us/lifecycle/products/sql-server-2019
[dm-2022]: https://www.gazzettaufficiale.it/eli/gu/2022/12/31/305/sg/pdf
[dl73-3]: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2024-06-07;73~art3
[er-1314-delibera]: https://bur.regione.emilia-romagna.it/area-bollettini/n-245-del-23-97-2024-parte-seconda/attuazione-del-d-m-del-ministro-della-salute-19-dicembre-2022-approvazione-requisiti-generali-di-accreditamento-delle-strutture-sanitarie-pubbliche-e-private
[er-1314]: https://bur.regione.emilia-romagna.it/area-bollettini/n-245-del-23-97-2024-parte-seconda/attuazione-del-d-m-del-ministro-della-salute-19-dicembre-2022-approvazione-requisiti-generali-di-accreditamento-delle-strutture-sanitarie-pubbliche-e-private/allegato-a
[marche-1572]: https://static.regione.marche.it/portals/0/Salute/Accreditamenti/Modulistica/Allegato%20A_manuale%20operativo%20ACCREDITAMENTO%2027.02.2024.pdf
[marche-conc]: https://static.regione.marche.it/portals/0/Salute/Accreditamenti/Normativa/Anno%202023/All.%201%20MANUALE%20OPERATIVO%20accreditam%20concorrenza.pdf

Nota: la sintesi si basa sui verdetti dei verificatori, senza riaprire le fonti web. Le righe citate nella sezione 3 si riferiscono al commit 62bdf6d.
Rischio: date e regole di ACN e Microsoft cambiano spesso (tre determinazioni sulla piattaforma in circa 10 mesi). Vanno ricontrollate prima di consegnare la relazione.
