package copia

import (
	"fmt"
	"path/filepath"
	"slices"
	"strings"

	"lanterna/internal/trasferimento/formato"
)

// adatta cambia il perché e i passi di un gruppo di problemi secondo quello che si sa di questa copia (§12.3 di motore.md).
func (s *riepilogo) adatta(c *Causa, pp []Problema) {
	switch c.ID {
	case "in-uso", "modificato":
		nomi, database := programmi(pp)
		if len(nomi) > 0 {
			c.Passi[0] = "Chiudi sul PC: " + strings.Join(nomi, ", ") + "."
			if c.ID == "in-uso" {
				c.Passi[0] += " Controlla anche le icone vicino all'orologio e, in Gestione attività (Ctrl+Maiusc+Esc), che il " +
					"programma non sia rimasto tra i processi."
			}
		}
		if database && c.ID == "in-uso" {
			c.Passi = slices.Insert(c.Passi, 3, "Tra questi ci sono file di database: non vanno copiati «a caldo». Fai il backup "+
				"dal programma che li usa oppure ferma il suo servizio (services.msc), poi riprova.")
		}
	case "accesso":
		pc := slices.DeleteFunc(slices.Clone(pp), func(p Problema) bool { return p.lato != LatoPC })
		if len(pc) == 0 {
			c.Perche = "Windows nega la scrittura in questi punti della destinazione."
			c.Passi = []string{"Controlla che l'unità non sia protetta da scrittura e che la cartella della copia non sia aperta o " +
				"bloccata da un altro programma."}
			if !s.amb.Amministratore {
				c.Passi = append(c.Passi, "Se la destinazione è un disco NTFS usato su un altro PC, riavvia Polaris come amministratore.")
			}
			c.Passi = append(c.Passi, "Poi premi «Riprova i file non copiati».")
			return
		}
		if slices.ContainsFunc(pc, func(p Problema) bool { return p.Cartella }) {
			c.Perche += " Delle cartelle non lette Polaris non ha potuto vedere il contenuto: quello che c'è dentro non è nella copia."
		}
		if s.amb.Amministratore {
			dir := daSbloccare(pc)
			c.Passi = []string{
				"Polaris è già amministratore: questi elementi hanno permessi che escludono anche gli amministratori.",
				`Apri il Prompt dei comandi come amministratore e prendi possesso della cartella:  takeown /F "` + dir + `" /R /A`,
				`Poi concedi la lettura agli amministratori:  icacls "` + dir + `" /grant *S-1-5-32-544:F /T`,
				riprova,
				"Attenzione: questi due comandi cambiano i permessi sul PC di origine. Usali solo se il PC è tuo o sei " +
					"autorizzato a farlo.",
			}
		}
	case "spazio":
		if b := s.p.Unita.Cluster; b >= 64<<10 {
			c.Passi = append(c.Passi, fmt.Sprintf("Questa unità usa blocchi da %s: ogni file, anche minuscolo, occupa almeno %[1]s. "+
				"Con tanti file piccoli conviene formattarla NTFS, oppure exFAT con unità di allocazione più piccola.", formato.Dimensione(b)))
		}
	}
}

// daSbloccare è la cartella più interna che contiene tutti i problemi, per i comandi che cambiano i permessi. Un disco intero,
// C:\Users, le cartelle di Windows e quelle dei programmi no: lì quei comandi rovinano il PC, e resta un segnaposto.
func daSbloccare(pp []Problema) string {
	var comune []string
	for i, p := range pp {
		parti := strings.Split(p.Percorso, `\`)
		if !p.Cartella {
			parti = parti[:len(parti)-1]
		}
		if i == 0 {
			comune = parti
		}
		n := 0
		for n < len(comune) && n < len(parti) && strings.EqualFold(comune[n], parti[n]) {
			n++
		}
		comune = comune[:n]
	}
	if len(comune) < 3 || strings.HasPrefix(strings.ToLower(comune[1]), "windows") ||
		strings.HasPrefix(strings.ToLower(comune[1]), "program") {
		return `C:\percorso\della\cartella`
	}
	return strings.Join(comune, `\`)
}

// programmi riconosce i programmi che tengono aperti dei file, nell'ordine in cui compaiono, e dice se tra i file ci sono
// database (§12.4 di motore.md). Prima la cartella e poi l'estensione: anche Chrome, Edge e Teams hanno file .ldb.
func programmi(pp []Problema) (nomi []string, database bool) {
	for _, p := range pp {
		percorso := strings.ToLower(p.Percorso)
		nome := programmaPerEstensione[filepath.Ext(percorso)]
		if i := slices.IndexFunc(programmaPerCartella, func(c [2]string) bool { return strings.Contains(percorso, c[0]) }); i >= 0 {
			nome = programmaPerCartella[i][1]
		}
		database = database || slices.Contains([]string{"Access", "SQL Server", "Firebird", "MySQL/MariaDB"}, nome)
		if nome != "" && !slices.Contains(nomi, nome) {
			nomi = append(nomi, nome)
		}
	}
	return nomi, database
}

var programmaPerCartella = [][2]string{
	{`\thunderbird\`, "Thunderbird"}, {`\mozilla\firefox\`, "Firefox"}, {`\google\chrome\`, "Chrome"},
	{`\microsoft\edge\`, "Edge"}, {`\microsoft\teams\`, "Teams"}, {"msteams", "Teams"},
	{`\microsoft\onedrive\`, "OneDrive"}, {`\microsoft\outlook\`, "Outlook"}, {`\whatsapp`, "WhatsApp"},
	{`\telegram desktop\`, "Telegram"},
}

var programmaPerEstensione = map[string]string{
	".ost": "Outlook", ".pst": "Outlook",
	".ldb": "Access", ".mdb": "Access", ".accdb": "Access", ".laccdb": "Access",
	".ldf": "SQL Server", ".mdf": "SQL Server", ".ndf": "SQL Server",
	".fdb": "Firebird", ".gdb": "Firebird",
	".ibd": "MySQL/MariaDB", ".myd": "MySQL/MariaDB", ".myi": "MySQL/MariaDB",
	".vhd": macchinaVirtuale, ".vdi": macchinaVirtuale, ".vhdx": macchinaVirtuale, ".vmdk": macchinaVirtuale, ".avhdx": macchinaVirtuale,
	".xls": "Excel", ".xlsb": "Excel", ".xlsm": "Excel", ".xlsx": "Excel",
	".doc": "Word", ".docm": "Word", ".docx": "Word",
	".ppt": "PowerPoint", ".pptx": "PowerPoint",
}

const macchinaVirtuale = "la macchina virtuale accesa"
