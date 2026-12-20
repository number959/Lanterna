"""Genera STARNET/catalogo.json: categorie e schede in italiano dei programmi consigliati.

I dati tecnici (file, versione, SHA-256) vengono da _scaricati.json (pagine di PortableApps.com lette
al momento della preparazione del pacchetto) e servono solo come riserva: il launcher legge sempre
la pagina aggiornata del programma prima di scaricarlo.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

CATEGORIE = [
    # vetrina: i programmi della categoria si presentano in grande, in cima alla pagina
    {"id": "starnet", "nome": "STARNET", "icona": "star", "colore": "#00b9fe", "vetrina": True,
     "descr": "Il software STARNET"},
    {"id": "diagnosi", "nome": "Diagnosi hardware", "icona": "chip", "colore": "#00b9fe",
     "descr": "Processore, memoria, dischi e sensori: capire come sta il PC"},
    {"id": "sistema", "nome": "Sistema e processi", "icona": "pulse", "colore": "#8c93ff",
     "descr": "Cosa gira, cosa parte con Windows, cosa togliere"},
    {"id": "file", "nome": "File e dischi", "icona": "folder", "colore": "#2fd6b5",
     "descr": "Cercare, misurare, comprimere e confrontare"},
    {"id": "avvio", "nome": "Chiavette avviabili", "icona": "usb", "colore": "#ffb547",
     "descr": "Creare e aggiornare chiavette USB di avvio"},
    {"id": "rete", "nome": "Rete", "icona": "net", "colore": "#4f9dff",
     "descr": "Apparati, server e diagnosi della connessione"},
    {"id": "sicurezza", "nome": "Sicurezza", "icona": "shield", "colore": "#4be08f",
     "descr": "Password, cifratura e antivirus d'emergenza"},
    {"id": "ufficio", "nome": "Ufficio", "icona": "doc", "colore": "#ff86bd",
     "descr": "Testi, PDF e scansioni"},
    {"id": "internet", "nome": "Internet", "icona": "globe", "colore": "#b693ff",
     "descr": "Un browser sempre a portata di mano"},
]

# admin: "richiesto" = il programma chiede da solo i permessi di amministratore;
#        "consigliato" = funziona anche senza, ma come amministratore vede/fa di piu'.
P = [
    # ------------------------------------------------------------------ diagnosi
    dict(id="CPU-ZPortable", pagina="utilities/cpu-z-portable", nome="CPU-Z", categoria="diagnosi",
         breve="Carta d'identità di processore, scheda madre e RAM",
         cosa="Mostra nel dettaglio i componenti principali del PC: modello e frequenza del processore, "
              "scheda madre e versione del BIOS, quantità e tipo di RAM con i banchi montati negli slot, "
              "scheda video.",
         serve=["Sapere che PC hai davanti senza aprirlo e senza cercare documenti",
                "Capire quanta RAM si può aggiungere e di che tipo (schede Memory e SPD)",
                "Annotare i dati per un inventario o un preventivo di potenziamento"],
         nota="Nella scheda SPD trovi marca e modello di ogni banco di RAM: utile per comprarne uno identico.",
         parole="cpu processore scheda madre bios ram memoria slot spd inventario hardware"),
    dict(id="HWMonitorPortable", pagina="utilities/hwmonitor-portable", nome="HWMonitor", categoria="diagnosi",
         breve="Temperature, tensioni e ventole in tempo reale",
         cosa="Legge i sensori del PC e mostra in tempo reale le temperature di processore, dischi e scheda "
              "video, le tensioni di alimentazione, la velocità delle ventole e i consumi, conservando i "
              "valori minimi e massimi raggiunti.",
         serve=["Capire se un PC si spegne o rallenta perché scalda troppo",
                "Verificare che le ventole girino e che il dissipatore non sia intasato di polvere",
                "Nei portatili, controllare l'usura della batteria rispetto alla capacità originale"],
         nota="Lascialo aperto mentre il PC lavora o durante un test pesante: le colonne Min e Max registrano "
              "i picchi raggiunti.",
         parole="temperatura sensori ventole tensioni surriscaldamento batteria usura watt"),
    dict(id="CrystalDiskInfoPortable", pagina="utilities/crystaldiskinfo_portable", nome="CrystalDiskInfo",
         categoria="diagnosi",
         breve="Salute di hard disk e SSD (SMART)",
         cosa="Legge i dati SMART di hard disk e SSD e dà subito un giudizio sullo stato di salute (Buono, "
              "Attenzione, Critico), con temperatura, ore di accensione, settori riallocati e vita residua "
              "degli SSD.",
         serve=["Decidere se un disco va sostituito prima che si guasti",
                "Capire se un PC lento o che si blocca ha il disco che sta cedendo",
                "Prima di un recupero dati: con un disco in stato Attenzione o Critico, copia subito i dati "
                "importanti"],
         nota="Con un disco in stato Critico evita test pesanti e deframmentazioni: prima metti al sicuro i "
              "dati, ad esempio con SalvaDati.",
         parole="smart disco ssd hdd nvme salute guasto settori temperatura ore"),
    dict(id="CrystalDiskMarkPortable", pagina="utilities/crystaldiskmark_portable", nome="CrystalDiskMark",
         categoria="diagnosi",
         breve="Misura la velocità reale di dischi e chiavette",
         cosa="Esegue un test di lettura e scrittura e misura la velocità del disco in MB/s, sia con file "
              "grandi letti in sequenza sia con tanti piccoli accessi casuali, che sono quelli che si "
              "percepiscono nell'uso di tutti i giorni.",
         serve=["Verificare se un SSD rende quanto dovrebbe o se è collegato a una porta lenta",
                "Confrontare chiavette e dischi esterni prima di usarli per i backup",
                "Capire se un PC lento ha un disco lento"],
         nota="Il test scrive file di prova sul disco scelto: non usarlo su dischi che stanno per guastarsi.",
         parole="velocità benchmark disco ssd chiavetta usb lettura scrittura prestazioni"),
    dict(id="QuickMemoryTestOKPortable", pagina="utilities/quickmemorytestok-portable",
         nome="QuickMemoryTestOK", categoria="diagnosi",
         breve="Test veloce della RAM, senza riavviare",
         cosa="Controlla la memoria RAM alla ricerca di errori direttamente da Windows, senza riavviare il "
              "PC, e mostra quanta memoria è stata verificata.",
         serve=["Indagare su schermate blu, blocchi e riavvii improvvisi",
                "Controllare un banco di RAM appena montato",
                "Fare un primo controllo prima di un test completo all'avvio"],
         nota="Verifica solo la memoria libera: chiudi gli altri programmi prima di iniziare. Per un test "
              "completo serve un programma che si avvia al posto di Windows, come Memtest86+ caricato su Ventoy.",
         parole="ram memoria test errori schermata blu bsod blocchi"),
    dict(id="WhyNotWin11Portable", pagina="utilities/whynotwin11-portable", nome="WhyNotWin11",
         categoria="diagnosi",
         breve="Questo PC può passare a Windows 11?",
         cosa="Controlla uno per uno i requisiti di Windows 11 (processore supportato, TPM 2.0, Secure Boot, "
              "avvio UEFI, memoria, spazio su disco) e mostra in verde quelli soddisfatti e in rosso quelli "
              "che mancano.",
         serve=["Pianificare il passaggio a Windows 11 dei PC con Windows 10, che da ottobre 2025 non riceve "
                "più aggiornamenti gratuiti",
                "Capire se basta attivare TPM o Secure Boot dal BIOS",
                "Fare l'elenco dei PC da sostituire"],
         nota="Spesso TPM e Secure Boot sono solo disattivati nel BIOS. Se il disco è cifrato con BitLocker, "
              "sospendi BitLocker prima di cambiare il BIOS: altrimenti al riavvio verrà chiesta la chiave "
              "di ripristino.",
         parole="windows 11 requisiti tpm secure boot uefi aggiornamento compatibilità"),
    # ------------------------------------------------------------------ sistema
    dict(id="ProcessExplorerPortable", pagina="utilities/process-explorer-portable", nome="Process Explorer",
         categoria="sistema",
         breve="Il Task Manager per tecnici",
         cosa="Mostra tutti i processi in esecuzione ad albero (chi ha avviato chi) con l'uso di processore, "
              "memoria e disco, la firma digitale dei file e il controllo su VirusTotal. Permette anche di "
              "scoprire quale programma tiene bloccato un file.",
         serve=["Trovare cosa rallenta il PC o consuma processore e memoria",
                "Individuare processi sospetti, senza firma o avviati da cartelle insolite",
                "Sbloccare un file «in uso da un altro programma»: menu Find, voce Find Handle or DLL"],
         nota="È di Microsoft Sysinternals: durante l'installazione il programma viene scaricato dal sito "
              "Microsoft. Per il controllo antivirus usa il menu Options, voce VirusTotal.com.",
         admin="consigliato",
         parole="processi task manager cpu memoria virus firma handle file bloccato sysinternals"),
    dict(id="ProcessMonitorPortable", pagina="utilities/process-monitor-portable", nome="Process Monitor",
         categoria="sistema",
         breve="Registra in diretta file, registro e processi",
         cosa="Registra in tempo reale tutto ciò che fanno i programmi: file aperti e scritti, chiavi di "
              "registro lette e modificate, processi avviati, attività di rete. I filtri permettono di "
              "isolare un singolo programma.",
         serve=["Capire perché un programma non parte o dà errore (cerca i risultati NAME NOT FOUND e "
                "ACCESS DENIED)",
                "Scoprire dove un programma salva configurazioni e dati",
                "Analizzare il comportamento di un programma sospetto"],
         nota="Strumento avanzato: registra milioni di eventi in pochi minuti. Avvia la cattura, riproduci il "
              "problema, fermala con Ctrl+E e filtra con Ctrl+L. Si scarica dal sito Microsoft durante "
              "l'installazione.",
         parole="monitor registro file accessi errore access denied debug sysinternals"),
    dict(id="AutorunsPortable", pagina="utilities/autoruns-portable", nome="Autoruns", categoria="sistema",
         breve="Tutto ciò che parte con Windows",
         cosa="Elenca tutto quello che si avvia da solo: programmi all'accesso, servizi, driver, operazioni "
              "pianificate, estensioni di Esplora risorse e dei browser. Ogni voce si disattiva togliendo la "
              "spunta, senza cancellarla.",
         serve=["Velocizzare l'avvio di un PC lento",
                "Trovare malware e adware che si riattivano a ogni riavvio",
                "Controllare cosa ha aggiunto all'avvio un programma appena installato"],
         nota="Nel menu Options attiva Hide Microsoft Entries per vedere solo le voci di terze parti. Meglio "
              "disattivare (togliere la spunta) che eliminare: si torna indietro con un clic.",
         admin="consigliato",
         parole="avvio esecuzione automatica servizi driver malware adware lento startup sysinternals"),
    dict(id="RevoUninstallerPortable", pagina="utilities/revo_uninstaller_portable", nome="Revo Uninstaller",
         categoria="sistema",
         breve="Disinstalla a fondo, anche i programmi ostinati",
         cosa="Disinstalla i programmi avviando il loro programma di disinstallazione, poi cerca e rimuove "
              "gli avanzi rimasti: cartelle, file e chiavi di registro.",
         serve=["Rimuovere programmi che non si disinstallano o danno errore",
                "Pulire a fondo prima di reinstallare un software che non funziona",
                "Eliminare barre degli strumenti e software indesiderato"],
         nota="Nella ricerca degli avanzi scegli la modalità Moderata e controlla l'elenco prima di "
              "cancellare.",
         parole="disinstallare rimuovere programmi avanzi registro pulizia"),
    dict(id="BleachBitPortable", pagina="utilities/bleachbit_portable", nome="BleachBit", categoria="sistema",
         breve="Libera spazio: cache, temporanei, cronologie",
         cosa="Cancella file temporanei, cache dei browser, cronologie, registri e altri file inutili di "
              "Windows e dei programmi, mostrando prima quanto spazio si recupera.",
         serve=["Recuperare spazio su un disco pieno",
                "Pulire un PC prima di passarlo a un altro utente",
                "Distruggere in modo sicuro file riservati"],
         nota="Usa prima Anteprima per vedere cosa verrà cancellato. Pulire i browser elimina anche accessi "
              "salvati e cronologia; la distruzione dei file è irreversibile.",
         parole="pulizia spazio disco temporanei cache cronologia privacy cancellazione sicura"),
    # ------------------------------------------------------------------ file
    dict(id="EverythingPortable", pagina="utilities/everything-portable", nome="Everything", categoria="file",
         breve="Trova qualsiasi file in un istante",
         cosa="Cerca file e cartelle per nome su tutti i dischi: i risultati compaiono mentre scrivi, anche "
              "tra milioni di file, e si ordinano per dimensione, data o percorso.",
         serve=["Ritrovare un documento quando l'utente non ricorda dove l'ha salvato",
                "Trovare tutti i file di un tipo, ad esempio *.pst o *.xlsx, prima di un backup",
                "Scoprire i file più grandi ordinando per dimensione"],
         nota="Al primo avvio crea l'indice dei dischi, di solito in pochi secondi.",
         parole="cerca ricerca trova file cartelle nome veloce indice"),
    dict(id="WinDirStatPortable", pagina="utilities/windirstat_portable", nome="WinDirStat", categoria="file",
         breve="Mappa colorata di cosa occupa il disco",
         cosa="Analizza un disco o una cartella e mostra cosa occupa spazio: un elenco ordinato per "
              "dimensione e una mappa colorata in cui ogni rettangolo è un file, grande in proporzione al "
              "file stesso.",
         serve=["Capire perché il disco C: è pieno",
                "Trovare file enormi dimenticati: video, ISO, vecchi backup",
                "Stimare quanto spazio serve per copiare i dati di un utente"],
         nota="Un clic su un rettangolo della mappa mostra subito di quale file si tratta e dove si trova.",
         admin="consigliato",
         parole="spazio disco pieno occupazione cartelle grandi mappa analisi"),
    dict(id="7-ZipPortable", pagina="utilities/7-zip_portable", nome="7-Zip", categoria="file",
         breve="Apri e crea archivi ZIP, 7Z, RAR, ISO",
         cosa="Comprime ed estrae archivi in quasi tutti i formati (ZIP, 7Z, RAR, TAR, GZ, ISO, CAB e altri) "
              "e crea archivi protetti da password con cifratura AES-256.",
         serve=["Aprire allegati e archivi che Windows non gestisce, come RAR e 7Z",
                "Spedire file riservati in un archivio cifrato con password",
                "Estrarre il contenuto di un'immagine ISO senza masterizzarla"],
         nota="Per nascondere anche i nomi dei file nell'archivio cifrato, scegli il formato 7z e attiva la "
              "cifratura dei nomi dei file.",
         parole="zip rar 7z archivio comprimere estrarre password iso"),
    dict(id="WinMergePortable", pagina="utilities/winmerge_portable", nome="WinMerge", categoria="file",
         breve="Confronta file e cartelle",
         cosa="Confronta due file di testo o due cartelle ed evidenzia le differenze riga per riga; con le "
              "cartelle indica quali file mancano, quali sono diversi e quali identici.",
         serve=["Verificare che una copia di backup sia completa rispetto all'originale",
                "Vedere cosa è cambiato tra due versioni di un file di configurazione",
                "Allineare a mano due cartelle copiando solo le differenze"],
         nota="Per cartelle molto grandi scegli il confronto per data e dimensione: è molto più rapido del "
              "confronto per contenuto.",
         parole="confronto differenze cartelle file diff sincronizzare backup"),
    dict(id="RapidCRCUnicodePortable", pagina="utilities/rapid-crc-unicode-portable", nome="Rapid CRC Unicode",
         categoria="file",
         breve="Impronte digitali dei file: MD5 e SHA",
         cosa="Calcola e verifica le impronte digitali (MD5, SHA-1, SHA-256, CRC32) di file e cartelle e "
              "controlla i file di verifica .md5 e .sha.",
         serve=["Verificare che un file scaricato, come un'ISO o un installer, sia integro e non manomesso",
                "Confrontare due copie dello stesso file senza aprirle",
                "Creare un file di impronte per controllare un archivio nel tempo"],
         nota="Confronta l'impronta calcolata con quella pubblicata dal sito ufficiale: se cambia anche un "
              "solo carattere, il file non è quello originale.",
         parole="hash md5 sha256 checksum crc verifica integrità impronta"),
    # ------------------------------------------------------------------ avvio
    dict(id="RufusPortable", pagina="utilities/rufus-portable", nome="Rufus", categoria="avvio",
         breve="Crea chiavette avviabili da un file ISO",
         cosa="Scrive un'immagine ISO o IMG su una chiavetta USB e la rende avviabile: installazione di "
              "Windows o Linux, strumenti di diagnosi, aggiornamenti del BIOS.",
         serve=["Preparare una chiavetta di installazione di Windows 10 o 11",
                "Per Windows 11 può togliere i controlli su TPM e Secure Boot e l'obbligo dell'account "
                "Microsoft",
                "Scrivere le immagini che con Ventoy non si avviano"],
         nota="Cancella tutto il contenuto della chiavetta scelta: controlla bene quale unità è selezionata. "
              "Non usarlo su questa penna: perderesti Ventoy e tutti i dati.",
         parole="usb avviabile iso windows installazione chiavetta boot"),
    dict(id="VentoyPortable", pagina="utilities/ventoy-portable", nome="Ventoy", categoria="avvio",
         breve="Prepara e aggiorna chiavette multi-ISO",
         cosa="Prepara una chiavetta multi-ISO: dopo l'installazione basta copiarci i file ISO e, "
              "all'accensione del PC, un menu permette di scegliere quale avviare. È il sistema con cui si "
              "avvia questa penna.",
         serve=["Aggiornare Ventoy su una chiavetta senza perdere i file (pulsante Aggiorna)",
                "Preparare altre chiavette multi-ISO",
                "Attivare il supporto Secure Boot (menu Opzioni) per avviare anche i PC che lo hanno attivo"],
         nota="Installa cancella tutta la chiavetta; Aggiorna sostituisce solo la parte di avvio e lascia i "
              "file. Per aggiornare proprio questa penna, avvia Ventoy da una copia sul PC e non dalla penna "
              "stessa.",
         parole="ventoy usb multiboot iso avvio chiavetta secure boot"),
    # ------------------------------------------------------------------ rete
    dict(id="PuTTYPortable", pagina="internet/putty_portable", nome="PuTTY", categoria="rete",
         breve="Terminale SSH, Telnet e porta seriale",
         cosa="Programma per collegarsi alla riga di comando di server, switch, router, firewall e "
              "centralini tramite SSH, Telnet o cavo seriale (console).",
         serve=["Configurare switch e firewall via SSH",
                "Collegarsi alla porta console di un apparato con un cavo USB-seriale",
                "Gestire server Linux, NAS e centralini VoIP"],
         nota="Per la porta seriale scegli Serial, indica la porta COM (la trovi in Gestione dispositivi) e la "
              "velocità, di solito 9600 o 115200.",
         parole="ssh telnet seriale console switch router terminale comandi"),
    dict(id="WinSCPPortable", pagina="internet/winscp_portable", nome="WinSCP", categoria="rete",
         breve="Trasferisci file con SFTP, FTP e SCP",
         cosa="Copia file tra il PC e server, NAS o apparati di rete con SFTP, SCP, FTP, FTPS e WebDAV, con "
              "due pannelli affiancati come in Esplora risorse.",
         serve=["Scaricare log e backup da server Linux e NAS",
                "Caricare firmware e configurazioni sugli apparati",
                "Modificare al volo file di configurazione remoti"],
         nota="Se salvi le password delle connessioni sulla penna, proteggile con una password principale "
              "(Opzioni, Preferenze, Sicurezza).",
         parole="sftp ftp scp trasferimento file server nas upload download"),
    dict(id="WinMTRPortable", pagina="utilities/winmtr_portable", nome="WinMTR", categoria="rete",
         breve="Dove si perde la connessione?",
         cosa="Unisce traceroute e ping: mostra tutti i passaggi (router) tra il PC e una destinazione e "
              "misura in continuo, per ognuno, perdita di pacchetti e tempi di risposta.",
         serve=["Capire se un problema di rete è in sede, nel router o presso il provider",
                "Raccogliere prove da inviare all'assistenza del provider",
                "Diagnosticare chiamate VoIP e videochiamate che si interrompono"],
         nota="Lascialo girare qualche minuto verso un indirizzo pubblico (ad esempio 8.8.8.8), poi copia il "
              "risultato con Copy Text to clipboard.",
         parole="ping traceroute rete latenza perdita pacchetti provider connessione voip"),
    dict(id="AngryIPScannerPortable", pagina="utilities/angry-ip-scanner-portable", nome="Angry IP Scanner",
         categoria="rete",
         breve="Chi c'è in rete e quali porte espone",
         cosa="Scansiona un intervallo di indirizzi IP e mostra i dispositivi accesi con nome, indirizzo MAC "
              "e porte aperte.",
         serve=["Trovare l'indirizzo IP di una stampante, di un NAS o di una telecamera",
                "Fare l'inventario dei dispositivi presenti in una rete",
                "Controllare quali dispositivi espongono servizi (porte aperte)"],
         nota="Usalo solo su reti che gestisci o per cui hai l'autorizzazione: le scansioni possono far "
              "scattare gli allarmi di firewall e antivirus.",
         parole="scansione rete ip porte dispositivi stampante telecamera mac inventario lan"),
    dict(id="TCPViewPortable", pagina="utilities/tcpview-portable", nome="TCPView", categoria="rete",
         breve="Le connessioni di rete, programma per programma",
         cosa="Elenca in tempo reale tutte le connessioni TCP e UDP del PC con il programma che le ha aperte, "
              "l'indirizzo remoto e lo stato: le nuove connessioni compaiono in verde, quelle chiuse in rosso.",
         serve=["Scoprire quale programma comunica verso l'esterno",
                "Individuare connessioni sospette verso indirizzi sconosciuti",
                "Capire quale processo occupa una porta, ad esempio la 80 o la 443"],
         nota="È di Microsoft Sysinternals: durante l'installazione il programma viene scaricato dal sito "
              "Microsoft. Con il tasto destro su una connessione puoi chiuderla o vedere il processo.",
         parole="connessioni tcp udp porte rete processi netstat sysinternals"),
    # ------------------------------------------------------------------ sicurezza
    dict(id="KeePassXCPortable", pagina="utilities/keepassxc-portable", nome="KeePassXC", categoria="sicurezza",
         breve="Cassaforte cifrata per le password",
         cosa="Gestore di password open source: conserva password, accessi e note riservate in un unico file "
              "cifrato, protetto da una password principale, e genera password robuste.",
         serve=["Avere sempre con te, in modo sicuro, le password di apparati, server e servizi",
                "Generare password lunghe e diverse per ogni servizio",
                "Condividere un archivio di credenziali con chi deve poterlo usare"],
         nota="Il file .kdbx è illeggibile senza la password principale: tienine sempre una copia di riserva, "
              "perché se perdi il file o la password i dati non si recuperano.",
         parole="password credenziali cassaforte keepass cifratura gestore accessi"),
    dict(id="VeraCryptPortable", pagina="security/veracrypt-portable", nome="VeraCrypt", categoria="sicurezza",
         breve="Contenitori e dischi cifrati",
         cosa="Crea contenitori cifrati (un file che si apre come un disco con la sua lettera) e cifra "
              "intere chiavette o dischi esterni con algoritmi robusti come AES.",
         serve=["Trasportare dati personali o riservati sulla penna: se la penna si perde, restano "
                "illeggibili (utile anche per il GDPR)",
                "Proteggere i backup su dischi esterni",
                "Conservare documenti riservati sul PC"],
         nota="Per aprire i contenitori servono i diritti di amministratore sul PC in uso. Una password "
              "dimenticata non si recupera in alcun modo.",
         parole="cifratura crittografia contenitore disco gdpr privacy password truecrypt"),
    dict(id="TrellixStingerPortable", pagina="security/trellix-stinger-portable", nome="Trellix Stinger",
         categoria="sicurezza",
         breve="Antivirus d'emergenza, senza installazione",
         cosa="Scanner antivirus portatile (l'ex McAfee Stinger) che cerca e rimuove virus e malware diffusi, "
              "anche sui PC dove l'antivirus manca o è stato disattivato.",
         serve=["Avere un secondo parere su un PC sospetto",
                "Ripulire un PC infetto quando l'antivirus installato non funziona più",
                "Controllare un PC prima di collegarlo alla rete aziendale"],
         nota="Non sostituisce l'antivirus. Le firme sono quelle del giorno dell'installazione: aggiornalo "
              "dal launcher prima di usarlo.",
         parole="antivirus malware virus scansione infezione mcafee trellix"),
    # ------------------------------------------------------------------ ufficio
    dict(id="Notepad++Portable", pagina="development/notepadpp_portable", nome="Notepad++", categoria="ufficio",
         breve="Editor di testo per tecnici",
         cosa="Editor di testo veloce con schede, colori della sintassi per decine di linguaggi, ricerca e "
              "sostituzione anche su più file e gestione di codifiche (UTF-8, ANSI) e fine riga.",
         serve=["Leggere e modificare file di configurazione, script e log",
                "Aprire log molto grandi che il Blocco note fatica a gestire",
                "Cercare un testo in tutti i file di una cartella (menu Cerca, Trova nei file)"],
         nota="Se le lettere accentate appaiono come simboli strani, cambia la codifica dal menu Codifica "
              "(UTF-8 o ANSI).",
         parole="testo editor log configurazione codice script notepad txt"),
    dict(id="SumatraPDFPortable", pagina="office/sumatra_pdf_portable", nome="SumatraPDF", categoria="ufficio",
         breve="Lettore PDF leggero e veloce",
         cosa="Lettore molto leggero per PDF, ePub, XPS e documenti scansionati (DjVu): si apre in un istante "
              "anche sui PC più lenti.",
         serve=["Leggere e stampare PDF su PC senza un lettore installato",
                "Aprire PDF di dubbia provenienza con meno rischi: non esegue script",
                "Consultare manuali tecnici durante gli interventi"],
         nota="Serve per leggere e stampare: per firmare o compilare moduli PDF usa il lettore installato sul "
              "PC.",
         parole="pdf lettore visualizzatore stampa epub documenti"),
    dict(id="NAPS2Portable", pagina="graphics_pictures/naps2-portable", nome="NAPS2", categoria="ufficio",
         breve="Scansioni in PDF con testo ricercabile",
         cosa="Programma di scansione semplice e completo: acquisisce da scanner e multifunzione (anche "
              "fronte/retro e dall'alimentatore), permette di ruotare, ritagliare e riordinare le pagine e "
              "salva in PDF con testo ricercabile (OCR).",
         serve=["Scansionare documenti su un PC senza il software del produttore",
                "Creare PDF in cui si può cercare il testo",
                "Unire più scansioni in un unico PDF"],
         nota="Usa il driver dello scanner già installato sul PC (WIA o TWAIN) e molti scanner di rete anche "
              "senza driver (eSCL). Per l'OCR in italiano scarica la lingua dalle impostazioni OCR.",
         parole="scanner scansione pdf ocr documenti multifunzione twain wia"),
    # ------------------------------------------------------------------ internet
    dict(id="FirefoxPortable", pagina="internet/firefox_portable", nome="Firefox", categoria="internet",
         lingua="Italian",
         breve="Browser di emergenza, in italiano",
         cosa="Il browser Mozilla Firefox in versione portatile e in italiano: segnalibri, impostazioni ed "
              "estensioni restano sulla penna e non toccano il PC.",
         serve=["Navigare quando il browser del PC è guasto, infetto o bloccato",
                "Accedere alle pagine di gestione di router, switch, NAS e stampanti",
                "Scaricare driver e aggiornamenti su un PC appena reinstallato"],
         nota="Se salvi password nel profilo della penna, imposta una password principale (Impostazioni, "
              "Privacy e sicurezza).",
         parole="browser internet web navigare firefox mozilla"),
]


# Programmi pubblicati come release su GitHub. Il launcher legge l'ultima versione dall'API di GitHub, scarica
# lo zip "asset" e lo verifica con il file .sha256 della release; "riserva" serve solo se GitHub non risponde.
# "conserva": cartelle create dal programma accanto all'eseguibile, da non perdere negli aggiornamenti.
GITHUB = [
    dict(id="STARNETPolaris", fonte="github", repo="number959/Lanterna",
         asset="STARNET-Polaris-{versione}-windows-amd64.zip", eseguibile="Polaris.exe",
         conserva=["strumenti-scaricati"],
         nome="STARNET Polaris", categoria="starnet", marchio=True, editore="STARNET",
         slogan="La stella polare del tuo PC e della tua rete",
         breve="Diagnostica di PC e rete con il piano d'azione",
         cosa="Analizza il PC e la rete e, per ogni valore, spiega cosa significa, quanto è grave e cosa fare, "
              "con un piano d'azione passo passo. Sul PC controlla Windows, dischi (anche SMART e usura), "
              "memoria, schermate blu, driver, avvio e sicurezza; in rete misura Wi-Fi, rete locale, Internet "
              "e DNS e disegna la mappa dei dispositivi.",
         serve=["Capire in pochi minuti perché un PC è lento, si blocca o si riavvia",
                "Trovare i problemi di Wi-Fi e di rete: segnale, canali, router, DNS, VLAN",
                "Preparare un documento sullo stato del PC da stampare o salvare in PDF"],
         nota="Per Windows 10 e 11 a 64 bit; funziona anche senza permessi di amministratore. Il kit per i PC "
              "senza Internet (Computer > Cassetta degli attrezzi > Kit per i PC senza Internet) si salva su "
              "questa penna, accanto a Polaris, e il launcher lo conserva negli aggiornamenti. Le impostazioni "
              "restano sul PC usato, in %LOCALAPPDATA%\\STARNET Polaris.",
         parole="polaris starnet diagnostica diagnosi rete wifi wi-fi lan vlan router dns internet velocità "
                "dischi smart nvme ssd schermate blu bsod driver lento sensori temperatura rapporto documento kit",
         url="https://github.com/number959/Lanterna/releases",
         admin="consigliato",
         admin_nota="Come amministratore legge anche SMART, NVMe, temperatura e usura dei dischi e le "
                    "schermate blu.",
         spazio="80 MB",
         riserva={"versione": "0.13.1", "tag": "v0.13.1", "file": "STARNET-Polaris-0.13.1-windows-amd64.zip",
                  "sha256": "214c83a1885648e90990789a356bdcdacbe7fa3f48312292cc4843fb8529870a", "dim": "35 MB"}),
]


def main():
    out = sys.argv[1]
    pins = json.load(open(sys.argv[2], encoding="utf-8")) if len(sys.argv) > 2 else {}
    admin_auto = json.load(open(sys.argv[3], encoding="utf-8")) if len(sys.argv) > 3 else {}
    sel = json.load(open(ROOT + "/launcher/research/selezione.json", encoding="utf-8"))
    lic = {x["appid"].replace("%2B", "+"): x["licenza"] for x in sel}
    cats = {c["id"] for c in CATEGORIE}
    ids = set()
    progs = []
    for p in GITHUB:
        assert p["categoria"] in cats, p["id"]
        assert p["id"] not in ids, p["id"]
        ids.add(p["id"])
        for k in ("nome", "breve", "cosa", "nota", "slogan", "repo", "asset", "eseguibile", "url"):
            assert p.get(k), (p["id"], k)
        assert "{versione}" in p["asset"] and p["url"].startswith("https://github.com/" + p["repo"] + "/")
        assert p["riserva"]["file"] == p["asset"].replace("{versione}", p["riserva"]["versione"])
        assert len(p["serve"]) == 3, p["id"]
        assert len(p["breve"]) <= 52, (p["id"], len(p["breve"]))
        progs.append(dict(p))
    for p in P:
        assert p["categoria"] in cats, p["id"]
        assert p["id"] not in ids, p["id"]
        ids.add(p["id"])
        for k in ("nome", "breve", "cosa", "nota", "pagina"):
            assert p.get(k), (p["id"], k)
        assert len(p["serve"]) == 3, p["id"]
        assert len(p["breve"]) <= 52, (p["id"], len(p["breve"]))
        q = dict(p)
        q["url"] = "https://portableapps.com/apps/" + p["pagina"]
        assert p["id"] in lic, p["id"]
        q["licenza"] = lic[p["id"]]
        if admin_auto.get(p["id"]) == "richiesto":
            q["admin"] = "richiesto"
        if p["id"] in pins:
            q["riserva"] = pins[p["id"]]
        progs.append(q)
    data = {
        "formato": 1,
        "nota": "Catalogo del launcher STARNET. Puoi modificare i testi; 'id' deve coincidere con il nome "
                "della cartella in PortableApps.",
        "categorie": CATEGORIE,
        "programmi": progs,
    }
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("programmi:", len(progs))


if __name__ == "__main__":
    main()
