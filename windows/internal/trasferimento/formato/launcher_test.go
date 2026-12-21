package formato

import (
	"fmt"
	"regexp"
	"strings"
	"testing"
	"time"
)

// Le regole con cui il launcher STARNET.exe elenca e apre le copie (branch penna-starnet,
// launcher/src/Api.cs:217-258 e :393), riportate in §3.2-3.5 di salvadati.md e riscritte qui.
var (
	launcherElenco = regexp.MustCompile(`(?i)^SalvaDati_(.+)_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})$`)
	launcherApri   = regexp.MustCompile(`^SalvaDati_[^\\/:*?"<>|]+$`)
)

// launcherVoce dà il titolo e la data che il launcher mostra per una cartella.
func launcherVoce(nome string) (titolo, data string, ok bool) {
	m := launcherElenco.FindStringSubmatch(nome)
	if m == nil {
		return "", "", false
	}
	return strings.ReplaceAll(m[1], "_", " "), fmt.Sprintf("%s-%s-%s %s:%s", m[2], m[3], m[4], m[5], m[6]), true
}

// launcherApribile dice se il launcher accetta di aprire la cartella o il suo rapporto.
func launcherApribile(nome string) bool {
	return launcherApri.MatchString(nome) && !strings.Contains(nome, "..")
}

func TestLauncher(t *testing.T) {
	quando := time.Date(2026, 12, 20, 15, 30, 0, 0, time.Local)
	for _, c := range casiNome {
		nome := NomeCopia(PulisciNome(c.scritto, "PC-PROVA"), quando)
		titolo, data, ok := launcherVoce(nome)
		if !ok || titolo != c.titolo || data != "2026-12-20 15:30" {
			t.Errorf("%q: il launcher elenca %v con titolo %q e data %q; voglio %q e 2026-12-20 15:30",
				nome, ok, titolo, data, c.titolo)
		}
		if !launcherApribile(nome) {
			t.Errorf("%q: il launcher non la apre", nome)
		}
	}
	// Le regole riscritte rifiutano quello che rifiuta il launcher (launcher/tests/sicurezza.py e §3.5).
	for _, no := range []string{"../STARNET", `SalvaDati_..\..\x`, "SalvaDati_X/../../etc",
		"SalvaDati_Archivio..vecchio_2026-12-20_1530", "salvadati_x_2026-12-20_1530"} {
		if launcherApribile(no) {
			t.Errorf("%q non va aperta", no)
		}
	}
}
