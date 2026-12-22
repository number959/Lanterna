package copia

import (
	"errors"
	"slices"
	"syscall"

	"lanterna/internal/trasferimento/sistema"
)

// Causa è un gruppo di problemi della copia, con il perché e i passi per risolverlo (§10.1 e §12.3 di motore.md).
type Causa struct {
	ID      string   `json:"id"`     // "in-uso" … "altro"
	Numero  int      `json:"numero"` // 1-19, ordine di §10.1 di motore.md
	Titolo  string   `json:"titolo"`
	Gravita string   `json:"gravita"` // "errore", "avviso", "nota"
	Perche  string   `json:"perche"`
	Passi   []string `json:"passi"`
}

const (
	riprova = "Premi «Riprova i file non copiati»."

	perchePredefinito = "Windows ha rifiutato questi file con un errore che non rientra nei casi comuni: codice e " +
		"messaggio sono accanto a ogni file."
	manoPredefinita = "Se l'errore resta, prova a copiare a mano uno di questi file con Esplora file: il messaggio che " +
		"compare indica la causa esatta."
)

// Cause sono le 19 cause nell'ordine del vecchio Vega. I testi valgono senza sapere l'unità o i programmi aperti:
// dove Vega scriveva la lettera dell'unità, i comandi usano «X:» con la spiegazione.
var Cause = []Causa{
	{ID: "in-uso", Numero: 1, Titolo: "File aperti da un programma", Gravita: "errore",
		Perche: "Windows non lascia leggere questi file perché un programma li tiene aperti in modo esclusivo.",
		Passi: []string{
			"Chiudi i programmi aperti sul PC, soprattutto quelli che lavorano su questi file. Controlla anche le " +
				"icone vicino all'orologio.",
			"Premi «Riprova i file non copiati»: Polaris copia solo quelli che mancano.",
			"Se non sai quale programma li blocca: Start → scrivi «resmon» → Monitoraggio risorse → scheda CPU → " +
				"«Handle associati» → scrivi il nome del file nella casella di ricerca. Compare il programma che lo " +
				"tiene aperto.",
			"Se restano bloccati a programmi chiusi, riavvia il PC e apri Polaris prima di ogni altro programma.",
		}},
	{ID: "accesso", Numero: 2, Titolo: "Accesso negato", Gravita: "errore",
		Perche: "Windows nega la lettura: sono cartelle di un altro utente del PC o file con permessi ristretti.",
		Passi: []string{
			"Premi «Riavvia come amministratore» nella barra in alto e ripeti la copia: da amministratore Polaris " +
				"legge anche le cartelle degli altri utenti e i file protetti.",
			"Se Windows chiede una password, serve quella di un account amministratore del PC.",
		}},
	{ID: "efs", Numero: 3, Titolo: "File cifrati con EFS di Windows", Gravita: "errore",
		Perche: "Questi file sono cifrati con EFS, la cifratura di Windows legata all'utente che li ha creati: un " +
			"altro utente, anche amministratore, non può leggerli.",
		Passi: []string{
			"Accedi a Windows con l'utente proprietario dei file e apri Polaris da lì: per lui si leggono normalmente " +
				"e nella copia arrivano in chiaro.",
			"Se quell'utente non può più accedere, serve il suo certificato EFS con la chiave privata (un file .pfx " +
				"salvato in passato con «cipher /x» o esportato da certmgr.msc → Personale → Certificati).",
			"Senza quell'utente e senza quel certificato i file non sono recuperabili: non è un limite di Polaris.",
		}},
	{ID: "sparito", Numero: 4, Titolo: "File non più presenti al momento della copia", Gravita: "errore",
		Perche: "Tra l'analisi e la copia questi file sono stati cancellati, spostati o rinominati. Succede con i " +
			"file temporanei e quando sul PC ci sono programmi aperti.",
		Passi: []string{
			"Di solito non c'è nulla da fare: guarda l'elenco e controlla che non ci sia qualcosa che ti serve.",
			"Se un file ti serve ed esiste ancora, premi «Riprova i file non copiati».",
		}},
	{ID: "percorso", Numero: 5, Titolo: "Percorso troppo lungo o non raggiungibile", Gravita: "errore",
		Perche: "La destinazione non accetta questi percorsi: sono troppo lunghi oppure la cartella che li contiene " +
			"non si è potuta creare.",
		Passi: []string{
			"Guarda nell'elenco il messaggio di Windows accanto a ogni file.",
			"Se il percorso è lunghissimo, accorcia sul PC il nome delle cartelle più esterne (bastano quelle) e " +
				"premi «Riprova i file non copiati».",
		}},
	{ID: "nome", Numero: 6, Titolo: "Nome non accettato dalla destinazione", Gravita: "errore",
		Perche: "La destinazione non accetta il nome di questi file.",
		Passi: []string{
			`Rinomina il file sul PC: togli i caratteri  \ / : * ? " < > |  e gli spazi o i punti alla fine del nome.`,
			"Se due file della stessa cartella hanno lo stesso nome e cambiano solo le maiuscole, rinominane uno: " +
				"sulle penne e sui dischi esterni quei due nomi sono lo stesso file.",
			"Poi premi «Riprova i file non copiati».",
		}},
	{ID: "fat32", Numero: 7, Titolo: "File più grandi di 4 GB su una destinazione FAT32", Gravita: "errore",
		Perche: "La destinazione è formattata FAT32, che non accetta file più grandi di 4 GB.",
		Passi: []string{
			"Per tenere quello che c'è già sull'unità: apri il Prompt dei comandi come amministratore e scrivi  " +
				"convert X: /FS:NTFS  (X: è la lettera della destinazione; trasforma FAT32 in NTFS senza cancellare " +
				"nulla).",
			"Oppure salva altrove il contenuto dell'unità e formattala: Esplora file → tasto destro sull'unità → " +
				"Formatta → File system «exFAT» (o NTFS).",
			"Poi premi «Riprova i file non copiati».",
		}},
	{ID: "spazio", Numero: 8, Titolo: "Spazio esaurito sulla destinazione", Gravita: "errore",
		Perche: "Sulla destinazione è finito lo spazio: questi file sono rimasti fuori.",
		Passi: []string{
			"Libera spazio sull'unità (o collegane una più capiente).",
			"Premi «Riprova i file non copiati»: riparte da dove si è fermato, senza ricopiare quello che c'è già.",
		}},
	{ID: "lettura", Numero: 9, Titolo: "Errori di lettura dal disco del PC", Gravita: "errore",
		Perche: "Windows non è riuscito a leggere questi file dal disco del PC (errore di lettura o file system " +
			"danneggiato). Spesso è il primo segno di un disco che sta cedendo.",
		Passi: []string{
			"Controlla subito la salute del disco con STARNET Polaris o con CrystalDiskInfo: se lo stato è " +
				"«Attenzione» o «A rischio» il disco va sostituito. Tutto quello che si leggeva è già nella copia.",
			"Premi «Riprova i file non copiati»: a volte al secondo tentativo il disco riesce a leggerli.",
			"Non lanciare «chkdsk /r» adesso: su un disco che sta cedendo può peggiorare le cose. A dati salvati, " +
				"«chkdsk C: /scan» controlla il file system senza riavviare.",
			"Per i file che restano illeggibili serve un recupero a basso livello: avvia il PC dalla penna con " +
				"SalvaDati.iso, la versione avviabile, oppure clona il disco con ddrescue, che salta i settori rovinati.",
		}},
	{ID: "scrittura", Numero: 10, Titolo: "Errori di scrittura sulla destinazione", Gravita: "errore",
		Perche: "La destinazione ha dato errori mentre scrivevo o rileggevo questi file. Di solito è la porta o il " +
			"cavo USB, oppure l'unità che sta cedendo.",
		Passi: []string{
			"Collega l'unità a una porta USB sul retro del PC, senza hub né prolunghe, e premi «Riprova i file non " +
				"copiati».",
			"Controlla il file system della destinazione: Prompt dei comandi come amministratore →  chkdsk X: /f  " +
				"(X: è la lettera della destinazione)",
			"Se gli errori tornano su file diversi, l'unità è difettosa o ha una capacità falsa: provala con H2testw " +
				"e sostituiscila. Non fidarti di quella copia.",
		}},
	{ID: "dispositivo", Numero: 11, Titolo: "Destinazione scollegata durante la copia", Gravita: "errore",
		Perche: "L'unità di destinazione è sparita a metà lavoro: si è staccata o si è spenta.",
		Passi: []string{
			"Ricollegala a una porta USB del PC, meglio sul retro e senza hub. Un disco esterno senza alimentatore " +
				"ha bisogno di una porta USB 3 (blu) o di un hub alimentato.",
			"Premi «Riprova i file non copiati». Se hai chiuso Polaris, riaprilo e scegli «Aggiorna la copia " +
				"esistente»: riprende dai file mancanti.",
			"Se si scollega da sola: Pannello di controllo → Opzioni risparmio energia → Modifica impostazioni " +
				"combinazione → Cambia impostazioni avanzate risparmio energia → Impostazioni USB → Impostazione di " +
				"sospensione selettiva USB → Disabilitata.",
		}},
	{ID: "protetta", Numero: 12, Titolo: "Destinazione protetta da scrittura", Gravita: "errore",
		Perche: "La destinazione è in sola lettura: Windows non lascia scriverci.",
		Passi: []string{
			"Se la penna o la scheda SD ha un selettore di blocco (lock), spostalo.",
			"Prompt dei comandi come amministratore:  diskpart  →  list disk  →  select disk N (il numero della " +
				"penna: controlla la dimensione!)  →  attributes disk clear readonly",
			"Se la penna è diventata di sola lettura da sola, la memoria è a fine vita: va sostituita.",
		}},
	{ID: "cloud", Numero: 13, Titolo: "File di OneDrive che non si sono scaricati", Gravita: "errore",
		Perche: "Questi file stanno su OneDrive e non sul PC: per copiarli Windows doveva scaricarli, e il download " +
			"non è riuscito (OneDrive chiuso, non connesso o senza Internet).",
		Passi: []string{
			"Apri OneDrive (l'icona della nuvola vicino all'orologio) e controlla che sia connesso e sincronizzato.",
			"In Esplora file: tasto destro sulla cartella di OneDrive → «Mantieni sempre su questo dispositivo». A " +
				"download finito premi «Riprova i file non copiati».",
			"In alternativa lasciali nel cloud: si ritrovano accedendo a OneDrive con lo stesso account dal nuovo PC.",
		}},
	{ID: "virus", Numero: 14, Titolo: "File bloccati dall'antivirus", Gravita: "errore",
		Perche: "L'antivirus ha impedito di leggere questi file perché li considera infetti o indesiderati.",
		Passi: []string{
			"Guarda che cosa ha trovato: Sicurezza di Windows → Protezione da virus e minacce → Cronologia protezione.",
			"Non forzare la copia. Solo se sei certo che sia un falso allarme, consenti il file da quella schermata e " +
				"premi «Riprova i file non copiati».",
		}},
	{ID: "modificato", Numero: 15, Titolo: "File aperti o modificati mentre venivano copiati", Gravita: "avviso",
		Perche: "Questi file sono nella copia, ma mentre venivano letti cambiavano, o un programma li teneva aperti per " +
			"scriverci (gestionale, posta, registri): la copia potrebbe essere stata presa a metà di una modifica.",
		Passi: []string{
			"Chiudi i programmi che li usano.",
			"Premi «Riprova i file non copiati»: vengono ricopiati anche questi.",
		}},
	{ID: "verifica", Numero: 16, Titolo: "Copia non identica all'originale", Gravita: "errore",
		Perche: "Dopo la copia Polaris ha riletto questi file dalla destinazione e non coincidevano con l'originale, " +
			"anche dopo averli ricopiati una seconda volta. Le copie difettose sono state eliminate, per non " +
			"confonderle con quelle buone.",
		Passi: []string{
			"Cambia porta USB (direttamente sul PC, niente hub) e premi «Riprova i file non copiati».",
			"Se succede ancora, la destinazione è difettosa o ha una capacità falsa: controllala con H2testw oppure " +
				"con  chkdsk X: /f  (X: è la lettera della destinazione) e usa un'altra unità.",
		}},
	{ID: "speciale", Numero: 17, Titolo: "File speciali di sistema (non sono dati)", Gravita: "nota",
		Perche: perchePredefinito, Passi: []string{riprova, manoPredefinita}},
	{ID: "non-tentato", Numero: 18, Titolo: "File non ancora copiati (copia interrotta)", Gravita: "errore",
		Perche: "La copia si è fermata prima di arrivare a questi file.",
		Passi: []string{
			"Premi «Riprova i file non copiati» per completarla: quello che è già stato copiato resta e non viene " +
				"rifatto.",
			"Se hai chiuso Polaris: riaprilo, scegli la stessa unità e «Aggiorna la copia esistente».",
		}},
	{ID: "altro", Numero: 19, Titolo: "Altri errori", Gravita: "errore",
		Perche: perchePredefinito, Passi: []string{riprova, manoPredefinita}},
}

// CausaPer dà una copia della causa con quell'id; un id sconosciuto dà «altro».
func CausaPer(id string) Causa {
	for _, c := range Cause {
		if c.ID == id {
			c.Passi = slices.Clone(c.Passi)
			return c
		}
	}
	return CausaPer("altro")
}

// Lato dice dove è successo l'errore.
type Lato int

const (
	LatoPC Lato = iota
	LatoDestinazione
)

// CodiceWindows è il codice di errore di Windows; 0 se l'errore non ne ha uno.
func CodiceWindows(err error) uint32 {
	var e syscall.Errno
	if errors.As(err, &e) {
		return uint32(e)
	}
	return 0
}

// Transitorio dice se l'errore può passare da solo e vale la pena ritentare (§10.5 di motore.md).
func Transitorio(err error) bool {
	switch CodiceWindows(err) {
	case 4, 32, 33, 1450:
		return true
	}
	return false
}

// Classifica dà l'id della causa di un errore: prima il codice di Windows (§10.2 di motore.md), poi le correzioni con
// gli attributi del file sul PC e «fat32» solo su una destinazione FAT (§10.3).
func Classifica(err error, lato Lato, attr uint32, destFAT bool) string {
	id := perCodice(CodiceWindows(err), lato)
	if lato == LatoPC {
		if id == "accesso" && attr&sistema.AttrCifrato != 0 {
			id = "efs"
		}
		if attr&sistema.AttrSoloOnline != 0 &&
			slices.Contains([]string{"altro", "accesso", "lettura", "dispositivo", "speciale"}, id) {
			id = "cloud"
		}
		if id == "dispositivo" { // è il disco del PC che non risponde, non la destinazione
			id = "lettura"
		}
	}
	if id == "fat32" && !destFAT {
		id = "altro"
	}
	return id
}

// Codici di Windows che finiscono sempre nella stessa causa (mappa di cats.go:93 del vecchio Vega).
var causaDelCodice = map[uint32]string{
	2: "sparito", 5: "accesso", 1314: "accesso", 19: "protetta", 29: "scrittura",
	20: "dispositivo", 21: "dispositivo", 31: "dispositivo", 53: "dispositivo", 55: "dispositivo", 59: "dispositivo",
	64: "dispositivo", 67: "dispositivo", 433: "dispositivo", 1006: "dispositivo", 1167: "dispositivo", 1617: "dispositivo",
	32: "in-uso", 33: "in-uso", 1224: "in-uso",
	39: "spazio", 112: "spazio", 1295: "spazio",
	123: "nome", 267: "nome",
	161: "percorso", 206: "percorso",
	223: "fat32",
	225: "virus", 226: "virus",
	1920: "speciale", 4390: "speciale", 4392: "speciale", 4393: "speciale", 4394: "speciale",
}

func perCodice(n uint32, lato Lato) string {
	dest := lato == LatoDestinazione
	switch {
	case slices.Contains([]uint32{23, 27, 30, 121, 483, 1117, 1127, 1128, 1392, 1393}, n): // errori del supporto
		if dest {
			return "scrittura"
		}
		return "lettura"
	case n == 358 || (n >= 362 && n <= 366) || (n >= 374 && n <= 383) || (n >= 386 && n <= 398) || n == 404 || n == 426:
		return "cloud" // OneDrive
	case n >= 6000 && n <= 6022:
		return "efs"
	case n == 1 || n == 50:
		if dest {
			return "altro"
		}
		return "speciale"
	case n == 3:
		if dest {
			return "percorso"
		}
		return "sparito"
	}
	if id, ok := causaDelCodice[n]; ok {
		return id
	}
	return "altro"
}
