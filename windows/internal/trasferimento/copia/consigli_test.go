package copia

import (
	"slices"
	"strings"
	"syscall"
	"testing"

	"lanterna/internal/trasferimento/sistema"
)

// I consigli cambiano con quello che si sa della copia: chi usa il PC, da che lato è l'errore, quali programmi.
func TestConsigli(t *testing.T) {
	gruppo := func(amministratore bool, cluster int64, pp ...Problema) Causa {
		t.Helper()
		amb := ambienteProva()
		amb.Amministratore = amministratore
		p := &Piano{Cartella: "/penna/SalvaDati_prova", Unita: sistema.Unita{Cluster: cluster}}
		rp := riassumi(Richiesta{Verifica: "completa"}, amb, p, &Risultato{Problemi: pp})
		if len(rp.esito.Gruppi) != 1 {
			t.Fatalf("gruppi %+v", rp.esito.Gruppi)
		}
		return rp.esito.Gruppi[0].Causa
	}
	file := func(causa, percorso string) Problema {
		return Problema{Causa: causa, Percorso: percorso, Quando: "copia"}
	}
	cartella := func(percorso string) Problema {
		return Problema{Causa: "accesso", Percorso: percorso, Cartella: true, Quando: "analisi"}
	}
	pcMario, pcLuigi := file("accesso", `C:\Users\Mario\a.txt`), cartella(`C:\Users\Luigi`)
	fuori := file("accesso", `C:\Users\Mario\b.txt`)
	fuori.lato = LatoDestinazione
	riavvia := func(c Causa) bool {
		return slices.ContainsFunc(c.Passi, func(s string) bool { return strings.HasPrefix(s, "Premi «Riavvia come amministratore»") })
	}

	t.Run("accesso negato, non amministratore", func(t *testing.T) {
		c := gruppo(false, 0, pcMario)
		if !riavvia(c) || strings.Contains(c.Perche, "cartelle non lette") || strings.Contains(strings.Join(c.Passi, ""), "takeown") {
			t.Errorf("%q %q", c.Perche, c.Passi)
		}
		if c := gruppo(false, 0, pcMario, pcLuigi); !riavvia(c) || !strings.HasSuffix(c.Perche,
			" Delle cartelle non lette Polaris non ha potuto vedere il contenuto: quello che c'è dentro non è nella copia.") {
			t.Errorf("con una cartella non letta: %q %q", c.Perche, c.Passi)
		}
	})
	t.Run("accesso negato, già amministratore", func(t *testing.T) {
		c := gruppo(true, 0, pcLuigi)
		if riavvia(c) || len(c.Passi) != 5 || !strings.HasPrefix(c.Passi[0], "Polaris è già amministratore: ") ||
			!strings.HasSuffix(c.Passi[1], `:  takeown /F "C:\Users\Luigi" /R /A`) ||
			!strings.HasSuffix(c.Passi[2], `:  icacls "C:\Users\Luigi" /grant *S-1-5-32-544:F /T`) ||
			!strings.HasPrefix(c.Passi[4], "Attenzione: questi due comandi cambiano i permessi sul PC di origine.") {
			t.Errorf("%q", c.Passi)
		}
	})
	t.Run("i comandi non toccano mai un disco intero, Windows o i programmi", func(t *testing.T) {
		const segnaposto = `C:\percorso\della\cartella`
		for _, x := range []struct {
			voluta string
			pp     []Problema
		}{
			{`C:\Users\Mario\Documenti`, []Problema{file("accesso", `C:\Users\Mario\Documenti\a.txt`), file("accesso", `c:\users\mario\documenti\x\b.txt`)}},
			{`C:\Users\Mario\Documenti`, []Problema{file("accesso", `C:\Users\Mario\Documenti\a.txt`)}},
			{`C:\Users\Mario`, []Problema{file("accesso", `C:\Users\Mario\Documenti\a.txt`), file("accesso", `C:\Users\Mario\Documenti2\b.txt`)}},
			{segnaposto, []Problema{pcMario, pcLuigi}}, // in comune hanno solo C:\Users
			{segnaposto, []Problema{file("accesso", `C:\pagefile.sys`)}},
			{segnaposto, []Problema{cartella(`D:\Archivio`), cartella(`E:\Altro`)}},
			{segnaposto, []Problema{cartella(`C:\Windows\System32\config`)}},
			{segnaposto, []Problema{cartella(`C:\Program Files (x86)\Gestionale\dati`)}},
			{segnaposto, []Problema{cartella(`C:\ProgramData\Microsoft\Crypto`)}},
			{`C:\Users\Luigi`, []Problema{pcLuigi, fuori}}, // quello sulla destinazione non conta
		} {
			if c := gruppo(true, 0, x.pp...); !strings.Contains(c.Passi[1], `"`+x.voluta+`"`) || !strings.Contains(c.Passi[2], `"`+x.voluta+`"`) {
				t.Errorf("voluta %s: %q", x.voluta, c.Passi[1:3])
			}
		}
	})
	t.Run("accesso negato sulla destinazione", func(t *testing.T) {
		c := gruppo(false, 0, fuori)
		if c.Perche != "Windows nega la scrittura in questi punti della destinazione." || len(c.Passi) != 3 || riavvia(c) ||
			c.Passi[1] != "Se la destinazione è un disco NTFS usato su un altro PC, riavvia Polaris come amministratore." {
			t.Errorf("%q %q", c.Perche, c.Passi)
		}
		if c := gruppo(true, 0, fuori); len(c.Passi) != 2 || strings.Contains(strings.Join(c.Passi, ""), "amministratore") {
			t.Errorf("già amministratore: %q", c.Passi)
		}
		if c := gruppo(false, 0, pcMario, fuori); !riavvia(c) || !strings.Contains(c.Perche, "nega la lettura") {
			t.Errorf("da tutti e due i lati: %q %q", c.Perche, c.Passi)
		}
	})
	t.Run("programmi riconosciuti", func(t *testing.T) {
		if c := gruppo(false, 0, file("in-uso", `C:\Dati\x.bin`)); !strings.HasPrefix(c.Passi[0], "Chiudi i programmi aperti sul PC") || len(c.Passi) != 4 {
			t.Errorf("nessun programma: %q", c.Passi)
		}
		c := gruppo(false, 0, file("in-uso", `C:\Posta\Archivio.PST`), file("in-uso", `C:\Posta\b.ost`),
			file("in-uso", `C:\Gestionale\dati.mdb`), file("in-uso", `C:\Users\Mario\AppData\Roaming\Thunderbird\Profiles\x`))
		if !strings.HasPrefix(c.Passi[0], "Chiudi sul PC: Outlook, Access, Thunderbird. Controlla anche le icone") ||
			len(c.Passi) != 5 || !strings.HasPrefix(c.Passi[3], "Tra questi ci sono file di database: non vanno copiati «a caldo».") {
			t.Errorf("%q", c.Passi)
		}
		if c := gruppo(false, 0, file("in-uso", `C:\Users\Mario\AppData\Local\Google\Chrome\User Data\0001.ldb`)); len(c.Passi) != 4 ||
			!strings.HasPrefix(c.Passi[0], "Chiudi sul PC: Chrome. ") {
			t.Errorf("i .ldb di Chrome non sono database di Access: %q", c.Passi)
		}
		if c := gruppo(false, 0, file("in-uso", `C:\a.xlsx`)); len(c.Passi) != 4 || !strings.HasPrefix(c.Passi[0], "Chiudi sul PC: Excel. ") {
			t.Errorf("senza database: %q", c.Passi)
		}
		if c := gruppo(false, 0, file("modificato", `C:\a.xlsx`), file("modificato", `C:\db.mdf`)); len(c.Passi) != 2 ||
			c.Passi[0] != "Chiudi sul PC: Excel, SQL Server." {
			t.Errorf("modificati: %q", c.Passi)
		}
	})
	t.Run("spazio finito con blocchi grandi", func(t *testing.T) {
		pr := file("spazio", `C:\a.txt`)
		if a, b := gruppo(false, 64<<10-1, pr), gruppo(false, 64<<10, pr); len(a.Passi) != 2 || len(b.Passi) != 3 {
			t.Errorf("%q %q", a.Passi, b.Passi)
		}
		if c := gruppo(false, 128<<10, pr); len(c.Passi) != 3 || !strings.HasPrefix(c.Passi[2],
			"Questa unità usa blocchi da 131,1 KB: ogni file, anche minuscolo, occupa almeno 131,1 KB.") {
			t.Errorf("%q", c.Passi)
		}
	})
	if c := CausaPer("in-uso"); !strings.HasPrefix(c.Passi[0], "Chiudi i programmi") || len(c.Passi) != 4 {
		t.Errorf("la tabella delle cause è cambiata: %q", c.Passi)
	}
}

// Il motore dice da che lato è l'errore di ogni file.
func TestLatoDelProblema(t *testing.T) {
	m := &motore{amb: ambienteProva(), p: &Piano{Cartella: t.TempDir()}}
	for _, lato := range []Lato{LatoPC, LatoDestinazione} {
		if pr := m.errore(syscall.Errno(5), lato, Voce{Sorgente: "a"}); pr.lato != lato {
			t.Errorf("lato %v invece di %v", pr.lato, lato)
		}
	}
}
