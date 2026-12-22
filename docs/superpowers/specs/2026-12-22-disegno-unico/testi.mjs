// Le dodici pagine di Polaris, tutte fatte allo stesso modo: una costellazione con quattro stelle grandi, una per risposta.
// I valori vengono dalla dimostrazione «Casa» di Polaris; armadio, inventario e trasferimento sono inventati.
// com'è = [titolo, sotto, breve, valore sulla scala]; guai = quando è andata male, in sessantesimi del tempo della pagina.
const ore = [24, 'ore'], giorni = [30, 'giorni'];
const S = (da, a, su, ...g) => ({ da, a, su, g });

// I comandi di ogni pagina stanno sempre nello stesso posto. RAGGIO: una misura che riscrive le stelle; se no, che cosa dice l'anteprima.
export const RAGGIO = 1;
export const PAGINE = [
  { id: 'panoramica', comandi: [['Rifai l’analisi', RAGGIO], ['Salva il rapporto', 'Nell’anteprima non salva niente.']], nome: 'Panoramica', da: ['stella', 'Internet'], a: ['pc', 'questo PC'], tempo: giorni,
    insiemi: [
      ['Internet', ['internet'], [['internet', 900, -0.5, -0.42, 0.33], ['operatore', 800, 0.52, -0.5, 0.33], ['dns', 900, -0.05, 0.62, 0.22]], 'La linea, l’operatore e i nomi dei siti.'],
      ['Router', ['router'], [['router', 1100, -0.5, 0.42, 0.33], ['firewall', 1100, 0.52, -0.42, 0.33]], 'La porta di casa: chi entra e chi esce.'],
      ['Rete di casa', ['wifi', 'rete', 'infra'], [['wifi', 1000, -0.52, -0.48, 0.3], ['switch', 1100, 0.56, -0.44, 0.33], ['dispositivi', 1100, 0.05, 0.62, 0.32]], 'Wi-Fi, cavi e apparecchi.'],
      ['Computer', ['computer'], null, 'Il PC su cui gira Polaris.'],
    ],
    bene: ['Va tutto bene.', 'Internet, router, rete e computer sono a posto.', 'Nessun problema aperto su 61 controlli.'] },

  { id: 'computer', comandi: [['Rifai l’analisi', RAGGIO], ['Prova la velocità', RAGGIO]], nome: 'Computer', da: ['stella', 'si accende'], a: ['pc', 'i tuoi programmi'], tempo: giorni,
    stelle: [
      { nome: 'Avvio', disegno: 'scie', bene: ['Parte in fretta', '48 secondi, 5 programmi da soli', '48 s', 48], che: 'Ogni scia è un programma che parte da solo. Il muro è il momento in cui il PC è pronto: meno scie ci sono, prima arriva.',
        scala: S(0, 180, false, [60, 'veloce', 'ok'], [130, 'lento', 'attenzione'], [999, 'molto lento', 'problema']), guai: [[8, 60]], azione: 'Alleggerisci l’avvio', seguito: ['accensione lenta', 'memoria occupata'],
        male: ['attenzione', ['Parte piano', '1 min 42 s, 14 programmi da soli', '102 s', 102], 'Il PC ci mette un minuto e 42 a partire.', 'Dopo l’accesso partono da soli 14 programmi, e si pestano i piedi.', '41 s fino al desktop. Acme Update Service aggiunge 17 s a ogni avvio.', 'Togli dall’avvio quelli che non servono.'] },
      { nome: 'Memoria', disegno: 'cristallo', bene: ['Ce n’è abbastanza', '62 % in uso, 3 GB liberi', '62 %', 62], che: 'Ogni cella è un pezzo di memoria, accesa se è occupata. Sopra l’85 % Windows si appoggia al disco e tutto rallenta.',
        scala: S(0, 100, false, [70, 'libera', 'ok'], [85, 'piena', 'attenzione'], [999, 'quasi finita', 'problema']), guai: [[30, 34]], male: ['attenzione', ['Era quasi piena', '86 % in uso, 1,1 GB liberi', '86 %', 86], 'La memoria era quasi piena.', 'Windows spostava i dati sul disco.', 'chrome.exe 2,4 GB, ms-teams.exe 0,9 GB.', 'Chiudi i programmi pesanti.'] },
      { nome: 'Disco', disegno: 'disco', bene: ['Ha spazio', '92 GB liberi su 237', '39 %', 39], che: 'Gli anelli sono gli anni: dentro i file di oggi, fuori quelli fermi da più tempo. Lo spicchio buio è lo spazio libero.',
        scala: S(0, 60, true, [20, 'largo', 'ok'], [10, 'poco', 'attenzione'], [-1, 'quasi finito', 'problema']), guai: [[22, 60]], azione: 'Libera il disco', seguito: ['Windows non si aggiorna', 'programmi che si bloccano', 'scrittura lenta'],
        male: ['problema', ['È quasi pieno', '9,8 GB liberi su 237', '4 %', 4], 'Il disco di Windows è quasi pieno.', 'Gli aggiornamenti non trovano posto e i programmi si bloccano.', 'C: 9,8 GB liberi su 237. SSD NVMe integro, usura 18 %, 41 °C.', 'Libera spazio, cominciando dai file fermi da anni.'] },
      { nome: 'Stabilità', disegno: 'giorni', bene: ['Regge bene', 'una schermata blu in 30 giorni', '1 in 30 giorni', 1], che: 'Un giro è un giorno, qui gli ultimi nove. I getti sono le schermate blu: se vengono sempre alla stessa ora si mettono in fila da sole.',
        scala: S(0, 10, false, [1, 'normale', 'ok'], [3, 'qualcuna', 'attenzione'], [99, 'troppe', 'problema']), guai: [] },
    ],
    bene: ['Il PC sta bene.', 'Parte in fretta, ha memoria e spazio, non si blocca.', 'Avvio 48 s, memoria al 62 %, disco con 92 GB liberi.'] },

  { id: 'wifi', comandi: [['Misura qui', RAGGIO]], nome: 'Wi-Fi', da: ['wifi', 'access point'], a: ['pc', 'questo PC'], tempo: [60, 'secondi'], viva: true, nomi: ['Segnale', 'Canale', 'Velocità', 'Protezione'], disegni: ['segnale', 'canale', 'corsie', 'scudo'],
    // Una per situazione: che cosa entra nel piano, e che cosa si tira dietro.
    casi: [
      null,
      ['Avvicina l’access point', 'Qui il Wi-Fi arriva debole.', 'Spostalo, o aggiungine uno.', ['chiamate interrotte', 'pagine lente'], 'A questo livello una videochiamata si interrompe.'],
      ['Cambia canale al Wi-Fi', 'Il canale del Wi-Fi è intasato.', 'Sposta l’access point sul canale 1.', ['chiamate a scatti', 'risposte lente', 'invii ripetuti'], 'Cinque reti parlano sullo stesso canale, una alla volta.'],
      null,
      ['Trova il disturbo del Wi-Fi', 'Qualcosa disturba il Wi-Fi.', 'Cerca un microonde o una telecamera senza fili.', ['chiamate a scatti', 'invii ripetuti'], 'Il segnale c’è, ma il rumore lo copre.'],
      ['Proteggi gli ordini del Wi-Fi', 'Qualcuno butta fuori i dispositivi.', 'Attiva la PMF sull’access point.', ['PC che si scollega', 'telecamere cieche'], 'Arrivano ordini di disconnessione a raffica, e il segnale è buono.'],
    ] },

  { id: 'rete', comandi: [['Cerca gli apparecchi', RAGGIO]], nome: 'Rete locale', da: ['router', 'router'], a: ['pc', 'questo PC'], tempo: ore,
    stelle: [
      { nome: 'Risposta', disegno: 'corde', bene: ['Rispondono subito', 'il router in 3 millesimi', '3 ms', 3], che: 'Ogni apparecchio è una corda. Se risponde subito vibra veloce, se ci mette tanto è larga e lenta.',
        scala: S(0, 60, false, [10, 'pronta', 'ok'], [30, 'lenta', 'attenzione'], [999, 'molto lenta', 'problema']), guai: [] },
      { nome: 'Cavi', disegno: 'coppie', bene: ['I cavi corrono', 'salotto: 1000 Mbit/s su quattro coppie', '1000 Mbit/s', 1000], che: 'L’impulso corre nelle quattro coppie di fili. Dove il filo è rotto sbatte e torna indietro.',
        scala: S(0, 1000, true, [1000, 'pieno', 'ok'], [100, 'un decimo', 'attenzione'], [-1, 'quasi fermo', 'problema']), guai: [[31, 60]], azione: 'Rifai il cavo del salotto', seguito: ['copie lente dal NAS', 'TV che si ferma'],
        male: ['attenzione', ['Uno lavora a metà', 'salotto: 100 Mbit/s invece di 1000', '100 Mbit/s', 100], 'Il cavo del salotto lavora a metà.', 'Dentro ha quattro coppie di fili e ne passano due: va a 100 invece che a 1000.', 'DESKTOP-SALOTTO negozia 100BASE-TX su una porta da 1000. Quale coppia è rotta lo dice un tester.', 'Rifai i due connettori, o cambia il cavo.'] },
      { nome: 'Porte', disegno: 'interruttore', bene: ['Le porte sono a posto', '5 usate su 8, nessun errore', '5 su 8'], che: 'Ogni luce è una porta dello switch. Quelle accese stanno lavorando, quelle spente sono libere.', guai: [] },
      { nome: 'Apparecchi', disegno: 'stelle', bene: ['Ci sono tutti', '12 accesi su 12', '12 su 12'], che: 'La casa fotografata di notte: il router al centro, e ogni apparecchio lascia una scia lunga quanto è rimasto acceso.', guai: [[52, 60]], azione: 'Riaccendi la telecamera', seguito: ['ingresso senza occhi'],
        male: ['attenzione', ['Ne manca uno', 'la telecamera, spenta dalle 17:30', '11 su 12'], 'La telecamera dell’ingresso è spenta.', 'Non risponde dalle 17:30. Gli altri undici apparecchi ci sono.', 'cam-ingresso, 192.168.1.40: ultimo contatto alle 17:30.', 'Guarda l’alimentatore, poi il cavo.'] },
    ],
    bene: ['In casa si parla bene.', 'Router, cavi e apparecchi rispondono tutti.', '12 apparecchi, porte a 1000 Mbit/s, router in 3 ms.'] },

  { id: 'internet', comandi: [['Test di velocità', RAGGIO]], nome: 'Internet e DNS', da: ['internet', 'il sito'], a: ['pc', 'questo PC'], tempo: ore,
    stelle: [
      { nome: 'Sito', disegno: 'sito', bene: ['Risponde bene', '33 millesimi, nessuna perdita', '33 ms', 33], che: 'Quanto ci mette un sito vicino a rispondere, andata e ritorno. Sotto i 50 millesimi non te ne accorgi.',
        scala: S(0, 150, false, [50, 'pronto', 'ok'], [100, 'si sente', 'attenzione'], [999, 'lento', 'problema']), guai: [] },
      { nome: 'Percorso', disegno: 'salti', bene: ['La strada è pulita', '7 passaggi, nessuno lento', '7 passaggi'], che: 'Ogni colonna è un passaggio verso il sito: più è alta, più tempo ci vuole. Quella che non risponde è normale.', guai: [] },
      { nome: 'Nomi (DNS)', disegno: 'domande', bene: ['I nomi arrivano subito', '34 millesimi', '34 ms', 34], che: 'Prima di aprire un sito il PC ne chiede l’indirizzo. Se questa risposta è lenta, ogni pagina nuova parte in ritardo.',
        scala: S(0, 200, false, [50, 'pronti', 'ok'], [150, 'lenti', 'attenzione'], [999, 'molto lenti', 'problema']), guai: [[18, 33]],
        male: ['attenzione', ['Ogni sito partiva tardi', '118 millesimi', '118 ms', 118], 'I siti partivano in ritardo.', 'Il router ci metteva 118 millesimi a dare gli indirizzi.', 'DNS del router: 118 ms. Cloudflare: 34 ms.', 'Passa ai DNS di Cloudflare, 1.1.1.1.'] },
      { nome: 'Linea', disegno: 'corsie', dati: 8, bene: ['La linea corre', '94 Mbit/s in arrivo, 28 in uscita', '94 Mbit/s', 94], che: 'Quanta roba passa insieme. Con 94 Mbit/s vanno quattro film in alta definizione e avanza posto.',
        scala: S(0, 200, true, [30, 'comoda', 'ok'], [10, 'stretta', 'attenzione'], [-1, 'ferma', 'problema']), guai: [] },
    ],
    bene: ['Internet va bene.', 'La linea corre e i siti rispondono subito. Se qualcosa è lento, la causa è in casa.', '94 Mbit/s, sito in 33 ms, DNS in 34 ms, nessuna perdita.'] },

  { id: 'router', comandi: [['Rifai l’analisi', RAGGIO]], nome: 'Router e sicurezza', da: ['internet', 'chi sta fuori'], a: ['pc', 'casa tua'], tempo: giorni,
    stelle: [
      { nome: 'Porte', disegno: 'porte', bene: ['Nessuna di troppo', 'aperte la 53 e la 80, solo verso casa', '2 aperte'], che: 'Ogni arco è una porta del router. Quelle chiuse fermano chi prova a entrare.', guai: [[0, 24]],
        male: ['problema', ['Ce n’era una di troppo', 'Telnet, la 23', 'porta 23'], 'Il router aveva una porta aperta di troppo.', 'Con Telnet la password passa in chiaro: è la prima che provano.', 'TCP 23 aperta fino a 18 giorni fa.', 'Spegni Telnet dalla pagina del router.'] },
      { nome: 'UPnP', disegno: 'scudo', bene: ['Non apre niente da solo', 'UPnP spento', 'spento'], che: 'Con UPnP acceso qualunque apparecchio di casa può far aprire una porta al router, senza chiederti niente. Sono i buchi nello scudo.', guai: [[0, 44]],
        male: ['attenzione', ['Apriva porte da solo', 'UPnP acceso', 'acceso'], 'Il router apriva porte da solo.', 'Un apparecchio infetto poteva farsi aprire la strada.', 'UPnP IGD attivo, MiniUPnPd 1.9. Spento 8 giorni fa.', 'Spegnilo dalla pagina del router.'] },
      { nome: 'Firewall', disegno: 'muro', bene: ['Il muro è su', 'tre profili accesi', 'acceso'], che: 'Il firewall di Windows: quello che arriva senza essere stato chiesto rimbalza.', guai: [] },
      { nome: 'Cifratura', disegno: 'combinazione', bene: ['Il disco è chiuso', 'BitLocker attivo, chiave salvata', 'attiva'], che: 'Se qualcuno porta via il disco, senza la chiave non legge niente.', guai: [[0, 12]],
        male: ['attenzione', ['Il disco si poteva leggere', 'protezione mai attivata', 'aperto'], 'Il disco si poteva leggere.', 'Era cifrato, ma con la chiave scritta sopra.', 'BitLocker in attesa di attivazione.', 'Attiva la protezione e salva la chiave.'] },
    ],
    bene: ['La casa è chiusa bene.', 'Dal router non si entra, e il PC si difende da solo.', 'Nessuna porta di troppo, UPnP spento, firewall e BitLocker attivi.'] },

  { id: 'infra', comandi: [['Interroga gli apparati', RAGGIO]], nome: 'Infrastruttura', da: ['operatore', 'la linea'], a: ['dispositivi', 'la rete'], tempo: giorni,
    stelle: [
      { nome: 'Firewall', disegno: 'unita', dati: 'firewall', bene: ['Regge il traffico', 'carico 12 %, acceso da 41 giorni', '12 %', 12], che: 'L’armadio com’è davvero, un apparecchio per stella. Le luci sono quelle che vedresti aprendo lo sportello.',
        scala: S(0, 100, false, [60, 'tranquillo', 'ok'], [85, 'sotto sforzo', 'attenzione'], [999, 'al limite', 'problema']), guai: [] },
      { nome: 'Switch', disegno: 'unita', dati: 'switch', bene: ['Tutte le porte corrono', '24 a 1000 Mbit/s, nessun errore', '24 su 24'], che: 'Ogni porta che lampeggia sta passando dati. Quelle ambra vanno più piano di quanto potrebbero.', guai: [[40, 60]], azione: 'Cambia due cavi allo switch', seguito: ['due uffici lenti'],
        male: ['attenzione', ['Due porte vanno piano', 'la 7 e la 19, a 100 Mbit/s', '22 su 24'], 'Due porte dello switch vanno a un decimo.', 'Di solito è il cavo, o un connettore rovinato.', 'Porte 7 e 19 a 100 Mbit/s. Sulla 19 crescono gli errori CRC.', 'Cambia i due cavi e guarda se gli errori si fermano.'] },
      { nome: 'Server', disegno: 'unita', dati: 'server', bene: ['Lavora tranquillo', 'processore 8 %, 31 gradi', '8 %', 8], che: 'Dischi, ventole e carico del server. Le ventole girano più forte se si scalda.',
        scala: S(0, 100, false, [60, 'tranquillo', 'ok'], [85, 'sotto sforzo', 'attenzione'], [999, 'al limite', 'problema']), guai: [] },
      { nome: 'NAS', disegno: 'unita', dati: 'nas', bene: ['I dischi reggono', 'quattro dischi, RAID 5 integro', '4 su 4'], che: 'I quattro dischi lavorano insieme: se ne cede uno i dati restano, se ne cedono due si perdono.', guai: [[49, 60]], azione: 'Cambia il disco 3 del NAS', seguito: ['copie di sicurezza a rischio', 'cartelle condivise lente'],
        male: ['problema', ['Un disco sta cedendo', 'il terzo di quattro', '3 su 4'], 'Un disco del NAS sta cedendo.', 'I dati ci sono ancora tutti, ma se ne cede un altro si perdono.', 'RAID 5 degradato, disco 3: 214 settori riallocati, in aumento.', 'Cambia il disco 3 prima di tutto il resto.'] },
    ],
    bene: ['L’armadio è a posto.', 'Firewall, switch, server e NAS lavorano senza errori.', '24 porte a 1000 Mbit/s, RAID 5 integro.'] },

  { id: 'piano', comandi: [['Stampa il piano', 'Nell’anteprima non stampa.']], nome: 'Piano d’azione', da: ['stella', 'adesso'], a: ['pc', 'tutto a posto'], tempo: null, bene: ['Non c’è più niente da fare.', 'Rifai l’analisi per esserne sicuro.'] },

  { id: 'monitor', comandi: [], nome: 'Monitor', da: ['internet', 'Internet'], a: ['pc', 'questo PC'], tempo: [60, 'minuti'],
    stelle: [
      { nome: 'Sito', disegno: 'andamento', dati: [44, 3], bene: ['Come al solito', '44 millesimi, dentro la sua nuvola', '44 ms', 44], scala: S(0, 150, false, [50, 'pronto', 'ok'], [100, 'si sente', 'attenzione'], [999, 'lento', 'problema']), guai: [] },
      { nome: 'Nomi (DNS)', disegno: 'andamento', dati: [34, 3], bene: ['Come al solito', '34 millesimi', '34 ms', 34], scala: S(0, 150, false, [50, 'pronto', 'ok'], [100, 'si sente', 'attenzione'], [999, 'lento', 'problema']), guai: [] },
      { nome: 'Operatore', disegno: 'andamento', dati: [24, 2], bene: ['Come al solito', '24 millesimi', '24 ms', 24], scala: S(0, 150, false, [50, 'pronto', 'ok'], [100, 'si sente', 'attenzione'], [999, 'lento', 'problema']), guai: [] },
      { nome: 'Router', disegno: 'andamento', dati: [3, 0.5, true], tonoBene: 'info', bene: ['Ogni tanto sparisce', '3 millesimi, un buco alle 14:09', '3 ms', 3], scala: S(0, 60, false, [10, 'pronto', 'ok'], [30, 'lento', 'attenzione'], [999, 'molto lento', 'problema']), guai: [[33, 36]],
        male: ['problema', ['Era sparito', 'nessuna risposta per 40 secondi', '—'], 'Il router era sparito.', 'Per 40 secondi non ha risposto, e con lui tutto il resto.', 'Persi 200 pacchetti su 200, dalle 14:09:10 alle 14:09:50.', 'Se ricapita, guarda l’alimentatore del router.'] },
    ].map((l) => ({ ...l, che: 'La nebbia è come va di solito questa linea. La misura di adesso ci corre dentro: quando ne esce, la vedi subito.' })),
    bene: ['Tutto risponde come al solito.', 'C’è stato solo un buco alle 14:09, di 40 secondi, verso il router.', 'Router 3 ms, operatore 24, DNS 34, sito 44. Persi 0,4 %.'] },

  { id: 'guida', comandi: [['Tutte le guide', 'L’elenco non è in questa anteprima.']], nome: 'Guida', da: ['stella', 'la misura'], a: ['', ''], tempo: null,
    stelle: [
      { nome: 'Laboratorio', disegno: 'righe', dati: 0, bene: ['SNR 19 dB, MCS 4', 'per il laboratorio', 'SNR 19'], che: 'RSSI −71 dBm, SNR 19 dB, MCS 4, ritrasmissioni 18 %, canale largo 20 MHz.', guai: [] },
      { nome: 'Tecnico', disegno: 'righe', dati: 1, bene: ['−71 dBm, tre reti sopra', 'per il tecnico', '−71 dBm'], che: 'Segnale a −71 dBm sul canale 11, con altre tre reti e due muri in mezzo.', guai: [] },
      { nome: 'Ufficio', disegno: 'righe', dati: 2, bene: ['Serve un altro access point', 'per l’ufficio', 'uno in più'], che: 'Nello studio il segnale è debole: serve un access point in più.', guai: [] },
      { nome: 'Cliente', disegno: 'righe', dati: 3, bene: ['Qui il Wi-Fi arriva male', 'per il cliente', 'arriva male'], che: 'In quella stanza il Wi-Fi arriva male. Metto un ripetitore e passa.', guai: [] },
    ],
    bene: ['La stessa cosa, detta in quattro modi.', 'Dalla misura alle parole semplici. Apri la stella giusta per chi hai davanti.', 'Ogni valore di Polaris ha la sua spiegazione qui.'] },

  { id: 'inventario', comandi: [['Aggiorna il foglio Excel', 'Nell’anteprima non scrive niente.']], nome: 'Inventario tecnico', da: ['stella', 'la clinica'], a: ['', ''], tempo: [4, 'visite'],
    stelle: [
      { nome: 'Secondo piano', disegno: 'piano', dati: { stanze: 4, pc: 6 }, bene: ['Finito', '6 PC e 2 stampanti', '6 su 6'], che: 'Ogni colonna di luce è un PC salvato, nella sua stanza.', guai: [[0, 15]], male: ['attenzione', ['Da fare', 'nessun PC salvato', '0 su 6'], 'Il secondo piano era da fare.', '', '', ''] },
      { nome: 'Primo piano', disegno: 'piano', dati: { stanze: 5, pc: 9 }, bene: ['Finito', '9 PC e 3 stampanti', '9 su 9'], che: 'Ogni colonna di luce è un PC salvato, nella sua stanza.', guai: [[0, 30]], male: ['attenzione', ['Da fare', 'nessun PC salvato', '0 su 9'], 'Il primo piano era da fare.', '', '', ''] },
      { nome: 'Piano terra', disegno: 'piano', dati: { stanze: 5, pc: 10, vuote: [[1, 'Accettazione'], [4, 'Ambulatorio 2'], [7, 'Archivio']] }, bene: ['Finito', '10 PC e una stampante', '10 su 10'], che: 'Le stanze buie sono quelle dove non sei ancora passato.', guai: [[0, 60]],
        male: ['attenzione', ['Mancano tre stanze', '7 PC salvati su 10', '7 su 10'], 'Al piano terra mancano tre stanze.', 'Accettazione, Ambulatorio 2 e Archivio non hanno ancora un PC salvato.', '22 PC salvati, 25 visti in rete.', 'Passa di lì e apri Polaris dalla penna.'] },
      { nome: 'Interrato', disegno: 'piano', dati: { stanze: 3, pc: 4, nuovo: 2 }, tonoBene: 'info', bene: ['C’è un PC nuovo', 'il 3 dicembre non c’era', '1 nuovo'], che: 'Rispetto all’ultima volta le cose uguali si spengono: resta acceso solo quello che è cambiato.', guai: [] },
    ],
    bene: ['L’inventario è finito.', '25 PC salvati su 25, e uno è nuovo.', 'Il foglio Excel della struttura è aggiornato.'] },

  { id: 'trasferimento', comandi: [['Avvia il ritorno', 'Nell’anteprima non copia niente.']], nome: 'Trasferimento dati', da: ['pc', 'PC vecchio'], a: ['pc', 'PC nuovo'], tempo: null,
    stelle: [
      { nome: 'Lettura', disegno: 'convoglio', dati: 0, bene: ['Letto tutto', '48.210 file, 112 GB', '112 GB'], che: 'Le cartelle del PC vecchio, aperte solo in lettura: lì non si scrive niente.', guai: [] },
      { nome: 'Copia', disegno: 'convoglio', dati: 1, bene: ['È sulla penna', '112 GB a 94 MB al secondo', '112 GB'], che: 'La penna che si riempie. Se la stacchi, la copia riprende da dove era.', guai: [] },
      { nome: 'Controllo', disegno: 'convoglio', dati: 2, bene: ['Tutti uguali', '48.210 file controllati', 'tutti uguali'], che: 'Ogni file attraversa un varco che lo rilegge. Quello rovinato esce di lato, e gli altri non si fermano.', guai: [[0, 60]], bottone: 'Ricopialo',
        male: ['attenzione', ['Uno è rovinato', '1 file su 48.210', '1 rovinato'], 'Un file non è uguale all’originale.', 'La copia ha un’impronta diversa da quella del PC vecchio. Gli altri sono a posto.', 'SHA-256 diversa: Documenti\\Bilancio 2025.xlsx.', 'Ricopialo: ci vuole un attimo.'] },
      { nome: 'Ritorno', disegno: 'convoglio', dati: 3, aspetta: 2, bene: ['Pronto per il PC nuovo', 'niente viene sostituito', 'pronto'], attesa: ['Aspetta il controllo', 'parte quando i file sono tutti uguali', 'fermo'], che: 'Sul PC nuovo i file tornano nelle loro cartelle. Quelli che ci sono già non si toccano.', guai: [] },
    ],
    bene: ['La copia è buona.', '48.210 file uguali agli originali. Puoi portarli sul PC nuovo.', 'Impronte SHA-256 tutte uguali, rapporto scritto nella cartella.'] },
];

/** Le 32 idee: numero, nome, pagina e stella dove si vede (o null se vale ovunque), che cosa è diventata. */
export const IDEE = [
  [1, 'Carta del cielo', 'panoramica', null, 'è diventata il disegno di tutta Polaris'],
  [2, 'La stella che si consuma', 'panoramica', null, 'la stella STARNET: dove c’è un guasto la punta si sgretola'],
  [3, 'Il taglio a S', null, 'chi', 'l’interruttore Cliente o Tecnico'],
  [4, 'I problemi pesano', 'computer', null, 'più è grave, più la stella è gonfia e strappa i fili'],
  [5, 'Dodici direzioni', null, 'menu', 'il menu: dodici costellazioni attorno alla stella polare'],
  [6, 'Un solo spazio', 'panoramica', null, 'voli dentro una stella, invece di cambiare pagina'],
  [7, 'Indietro nel tempo', null, 'tempo', 'la striscia del tempo, in ogni pagina'],
  [8, 'La cornice viva', null, 'menu', 'le figure del menu che si spezzano dove c’è un guasto'],
  [9, 'Il cavo aperto', 'rete', 1, 'le quattro coppie di fili'],
  [10, 'Lo scandaglio', 'internet', 1, 'le colonne dei passaggi verso il sito'],
  [11, 'Corde di luce', 'rete', 0, 'le corde che vibrano'],
  [12, 'L’armadio in luce', 'infra', 1, 'un apparecchio per stella'],
  [13, 'Il campo del Wi-Fi', 'wifi', 0, 'il segnale stanza per stanza, dentro la stella'],
  [14, 'La cascata', 'wifi', 1, 'i canali nel tempo, dentro la stella'],
  [15, 'Si legge dalla scala', 'computer', 2, 'la luce della stella diventa il suo numero, grande'],
  [16, 'Il filo che canta', 'monitor', 3, 'il suono di ogni risposta'],
  [17, 'Smontato', 'computer', null, 'ogni stella è un pezzo del computer, da aprire'],
  [18, 'Gli anelli', 'computer', 3, 'gli anelli dei giorni'],
  [19, 'Le scie dell’avvio', 'computer', 0, 'i programmi che corrono verso il muro'],
  [20, 'La sonda nel disco', 'computer', 2, 'gli anelli dei file, da oggi a cinque anni fa'],
  [21, 'La nuvola del normale', 'monitor', 0, 'la nebbia dietro ogni misura'],
  [22, 'Cifre che pesano', 'computer', 2, 'più è grave, più il numero è grosso'],
  [23, 'L’elica dei giorni', 'computer', 3, 'insieme agli anelli: un giro è un giorno'],
  [24, 'Il reticolo', 'computer', 1, 'le celle della memoria'],
  [25, 'La lente', null, 'chi', 'insieme all’interruttore Cliente o Tecnico'],
  [26, 'La reazione a catena', 'piano', 0, 'quello che ogni guasto si tira dietro'],
  [27, 'La messa a fuoco', 'guida', null, 'la stessa cosa detta in quattro modi'],
  [28, 'Ieri e oggi si annullano', 'inventario', 3, 'resta acceso solo quello che è cambiato'],
  [29, 'Scritto dal laser', 'monitor', null, 'il raggio della stella polare che riscrive la pagina'],
  [30, 'La pianta che cresce', 'inventario', 2, 'i piani dell’edificio, stanza per stanza'],
  [31, 'Luce rossa', null, 'rossa', 'un interruttore, vale ovunque'],
  [32, 'Il convoglio', 'trasferimento', 2, 'i file che attraversano il varco'],
];
