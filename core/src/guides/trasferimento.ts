import type { Guide } from './types';

// Capitolo — Trasferimento dati. I testi vengono dal LEGGIMI del vecchio STARNET Vega
// (docs/superpowers/specs/2026-12-21-vega-recupero/LEGGIMI-vega.txt); i nomi dei pulsanti sono quelli della pagina.

export const trasferimento: Guide[] = [
  {
    id: 'trasferimento-copia',
    chapter: 'trasferimento',
    title: 'Copiare i dati dal PC vecchio',
    summary: 'Copiare le cartelle di un PC su una penna USB o un disco esterno: che cosa scegliere, dove va la copia, come si controlla che sia buona e che cosa fare se qualche file non si lascia copiare.',
    level: 'base',
    tags: ['trasferimento', 'copia', 'backup', 'penna usb', 'chiavetta', 'disco esterno', 'pc vecchio', 'pc nuovo', 'salvadati', 'vega', 'verifica', 'sha-256', 'file in uso', 'accesso negato', 'efs', 'onedrive', 'fat32', 'exfat', 'file oltre 4 gb', 'rimozione sicura', 'altri utenti', 'amministratore'],
    blocks: [
      { t: 'p', text: 'La pagina **Trasferimento dati** copia le cartelle di un PC su una penna USB o un disco esterno, controlla che la copia sia buona e, se qualche file non si lascia copiare, lo segna, va avanti e alla fine spiega cosa fare. Non serve Internet e non serve avviare il PC dalla penna.' },
      { t: 'p', text: 'Il disco del PC viene soltanto letto: Polaris non modifica e non cancella nulla sul computer. Scrive solo sull\'unità che scegli, e solo quando premi **Avvia la copia**.' },
      { t: 'h', text: 'Come si usa' },
      { t: 'list', ordered: true, items: [
        '**Cosa copiare**. L\'elenco mostra gli utenti del PC e, sotto, tutti i dischi cartella per cartella. La spunta piena prende la cartella intera, il trattino solo una parte. All\'apertura è già scelto il profilo dell\'utente che sta usando il PC (Desktop, Documenti, Download, Immagini...), senza AppData. Accanto alle cartelle scelte: quanti file e quanto spazio.',
        '**Dove copiare**. La penna da cui è partito Polaris è già scelta. Le altre unità collegate compaiono da sole. Il disco di Windows non si può usare.',
        '**Avvia la copia**. Prima conta i file, poi copia, poi controlla. Se dopo il conto c\'è qualcosa da sapere, per esempio che lo spazio non basta, lo dice prima di cominciare.',
      ] },
      { t: 'h', text: 'Il nome della copia' },
      { t: 'p', text: 'Sulla penna nasce una cartella con dentro la stessa struttura del PC. In **Nome della copia** c\'è già il nome del PC: puoi scrivere quello che vuoi, per esempio il nome del cliente. Data e ora le aggiunge Polaris.' },
      { t: 'code', caption: 'Che cosa c\'è nella cartella di una copia', text: 'SalvaDati_PC-RECEPTION_2026-11-22_2310\\\n   C\\Users\\mario\\Desktop\\...\n   C\\Users\\mario\\Documents\\...\n   D\\Dati\\...\n   Rapporto_SalvaDati.html      il rapporto, da aprire o stampare\n   Rapporto_SalvaDati.txt       lo stesso rapporto in testo\n   Verifica_SalvaDati.sha256    le impronte dei file\n   Elenco_problemi.csv          solo se qualcosa è rimasto fuori (Excel)' },
      { t: 'p', text: 'Si conservano le date di modifica e gli attributi (sola lettura, nascosto). Non vengono copiati, e sono elencati come «esclusi di proposito», il registro dell\'utente (`NTUSER.DAT`), i file di memoria di Windows, il Cestino e i file di blocco temporanei di Office (`~$...`).' },
      { t: 'h', text: 'La verifica' },
      { t: 'list', items: [
        '**Controllo dei conti** (sempre): ogni file visto sul PC deve risultare copiato, già presente, escluso di proposito oppure «non copiato», con il motivo. Il rapporto mostra la somma: se i conti non tornano, lo dice.',
        '**Verifica completa** (accesa all\'inizio): mentre legge ogni file dal PC ne calcola l\'impronta SHA-256; a fine copia rilegge il file dalla penna, senza passare dalla memoria di Windows, e confronta. Se non coincide lo ricopia una volta; se è ancora diverso elimina la copia difettosa e lo segnala.',
        '**Verifica rapida**: controlla presenza e dimensione. È più veloce ma non si accorge di un contenuto rovinato: usala solo quando hai fretta.',
      ] },
      { t: 'h', text: 'Se qualcosa non si copia' },
      { t: 'p', text: 'Polaris non si ferma: segna il file e prosegue. Un file «in uso» viene tentato tre volte prima di essere segnato. Alla fine i problemi sono raggruppati per causa, ognuno con i passi per risolverlo: file aperti da un programma, accesso negato, file cifrati con EFS, spazio esaurito, file oltre 4 GB su FAT32, errori di lettura del disco, errori di scrittura o unità scollegata, file di OneDrive non scaricati, file bloccati dall\'antivirus, file modificati durante la copia.' },
      { t: 'list', items: [
        'Sistemata la causa, **Riprova i file non copiati** copia solo quelli mancanti.',
        'Se la copia è stata interrotta, **Riprendi la copia** la completa.',
        'Se hai chiuso il programma, alla riapertura scegli la stessa unità e **Aggiorna la copia**: copia solo i file nuovi, cambiati o mancanti.',
        'Un file cambiato si riconosce dalla dimensione e dalla data di modifica. Un archivio di VeraCrypt può tenerle uguali anche quando il contenuto cambia: per quello fai una copia nuova.',
      ] },
      { t: 'p', text: 'La copia si ferma da sola solo se non può più andare avanti: la destinazione è stata scollegata, oppure rifiuta 40 scritture di fila.' },
      { t: 'h', text: 'Cartelle degli altri utenti e file di OneDrive' },
      { t: 'p', text: 'Per le cartelle degli altri utenti del PC serve **Riavvia come amministratore**, in alto nella pagina: Windows chiede conferma e Polaris si riapre sulla stessa pagina.' },
      { t: 'p', text: 'I file di OneDrive «solo online» non sono sul PC ma nel cloud: di norma vengono saltati e contati a parte. Con **Scarica e copia anche i file solo online** Windows li scarica durante la copia, e servono Internet e OneDrive acceso.' },
      { t: 'h', text: 'Per andare più veloce' },
      { t: 'p', text: 'Polaris copia quattro file piccoli alla volta (due se il disco del PC è meccanico) e i file grandi uno alla volta, leggendo in anticipo dal PC mentre scrive sulla penna. Il resto lo decide l\'unità:' },
      { t: 'list', items: [
        'Usa una porta **USB 3** (di solito blu) direttamente sul PC: niente hub, niente porte frontali se puoi.',
        'La velocità la decide soprattutto la penna: un **SSD esterno** o un disco USB 3 è molte volte più veloce di una penna economica, soprattutto con tanti file piccoli.',
        'Formatta l\'unità **exFAT** o **NTFS**, non FAT32 (che non accetta file oltre 4 GB). Formattare cancella tutto quello che c\'è sull\'unità.',
        'Su Windows: Gestione dispositivi → Unità disco → la tua unità → Proprietà → Criteri → **Prestazioni migliori**. Poi però stacca sempre con «Rimozione sicura dell\'hardware».',
        'Chiudi i programmi sul PC: i file aperti non si copiano e l\'antivirus rallenta meno.',
      ] },
      { t: 'note', kind: 'warn', title: 'Prima di staccare la penna', text: 'Chiudi Polaris e usa «Rimozione sicura dell\'hardware» di Windows. Se chiudi la finestra durante una copia, Polaris chiede se andare avanti o interromperla: quello che è già stato copiato resta e la copia si può riprendere.' },
    ],
  },
];
