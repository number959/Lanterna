package formato

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestBlocco(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, NomeBlocco)
	inizio := time.Date(2026, 12, 21, 15, 30, 0, 0, time.Local)
	mio := Blocco{PID: 100, Avvio: inizio.Add(-time.Hour), PC: "PC-A", Lavoro: "copia", Inizio: inizio}
	altro := Blocco{PID: 200, Avvio: inizio, PC: "PC-A", Lavoro: "ritorno", Inizio: inizio}
	vivo := func(pid int, avvio time.Time) bool { return pid == mio.PID && avvio.Equal(mio.Avvio) }
	morto := func(int, time.Time) bool { return false }

	libera, err := PrendiBlocco(dir, mio, vivo)
	if err != nil {
		t.Fatal(err)
	}
	dati, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	if k := strings.Join(chiaviJSON(t, dati), " "); k != "avvio inizio lavoro pc pid" {
		t.Errorf("chiavi del blocco: %s", k)
	}

	_, err = PrendiBlocco(dir, altro, vivo)
	var occ *OccupataError
	if !errors.As(err, &occ) || occ.Altro.PID != mio.PID {
		t.Fatalf("secondo blocco con il primo vivo: %v", err)
	}
	if voluto := "Su questa copia sta già lavorando un altro Polaris (copia, dalle 15:30): " +
		"aspetta che finisca o chiudilo."; err.Error() != voluto {
		t.Errorf("messaggio %q", err)
	}

	// Il processo del primo non c'è più: il blocco è abbandonato.
	liberaAltro, err := PrendiBlocco(dir, altro, morto)
	if err != nil {
		t.Fatalf("blocco abbandonato: %v", err)
	}
	libera() // il blocco non è più suo: non deve cancellarlo
	if _, err := os.Stat(p); err != nil {
		t.Fatalf("libera ha cancellato il blocco di un altro (%v)", err)
	}
	liberaAltro()
	if _, err := os.Stat(p); !os.IsNotExist(err) {
		t.Fatalf("libera non ha cancellato il file (%v)", err)
	}
	liberaAltro() // la seconda volta non fa niente

	// Un blocco di un altro PC, anche con il processo vivo, è abbandonato.
	if _, err := PrendiBlocco(dir, Blocco{PID: mio.PID, Avvio: mio.Avvio, PC: "PC-B", Lavoro: "mega", Inizio: inizio}, morto); err != nil {
		t.Fatal(err)
	}
	if _, err := PrendiBlocco(dir, mio, vivo); err != nil {
		t.Errorf("blocco di un altro PC: %v", err)
	}
	// Anche un file illeggibile.
	if err := os.WriteFile(p, []byte("{rotto"), 0o666); err != nil {
		t.Fatal(err)
	}
	libera, err = PrendiBlocco(dir, mio, vivo)
	if err != nil {
		t.Fatalf("blocco illeggibile: %v", err)
	}
	libera()

	// La penna si stacca: il lavoro finisce, ma il file resta lì con il nostro processo, vivo. Non deve bloccarci.
	staccata := dir + ".staccata"
	libera, err = PrendiBlocco(dir, mio, morto)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(dir, staccata); err != nil {
		t.Fatal(err)
	}
	libera()
	ancora, err := PrendiBlocco(staccata, mio, vivo)
	if err != nil {
		t.Fatalf("blocco rimasto sulla penna staccata: %v", err)
	}
	if _, err := PrendiBlocco(staccata, mio, vivo); !errors.As(err, &occ) {
		t.Errorf("lo stesso processo sta lavorando davvero: %v", err)
	}
	ancora()
	// Il blocco di un altro Polaris partito nello stesso momento: l'ha scritto lui, qui non risulta preso.
	gemello, err := json.Marshal(Blocco{PID: altro.PID, Avvio: mio.Avvio, PC: mio.PC, Lavoro: "copia", Inizio: inizio})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(staccata, NomeBlocco), gemello, 0o666); err != nil {
		t.Fatal(err)
	}
	if _, err := PrendiBlocco(staccata, mio, func(int, time.Time) bool { return true }); !errors.As(err, &occ) {
		t.Errorf("un altro Polaris partito insieme a questo: %v", err)
	}

	if m := (&OccupataError{Altro: Blocco{Lavoro: "mega", Inizio: inizio}}).Error(); !strings.Contains(m, "(caricamento su MEGA, dalle 15:30)") {
		t.Errorf("messaggio per MEGA: %q", m)
	}
}
