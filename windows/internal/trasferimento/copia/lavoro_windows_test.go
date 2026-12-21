package copia

import (
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"golang.org/x/sys/windows"

	"lanterna/internal/trasferimento/formato"
)

// Il lavoro intero su Windows: un file tenuto aperto in esclusiva finisce nel rapporto con il codice vero di Windows,
// e «Riprova» lo copia quando si libera. I messaggi non dicono percorsi, che nella CI contengono il nome dell'utente.
func TestLavoroWindows(t *testing.T) {
	src, r, amb := lavoroProva(t, map[string]string{"a.txt": "a", "posta.pst": "posta"})
	nome, err := windows.UTF16PtrFromString(filepath.Join(src, "posta.pst"))
	if err != nil {
		t.Fatal(err)
	}
	// Anche in scrittura, come Outlook con i .pst: un file tenuto in sola lettura, da amministratore si copia (TestInUsoWindows).
	h, err := windows.CreateFile(nome, windows.GENERIC_READ|windows.GENERIC_WRITE, 0, nil, windows.OPEN_EXISTING, windows.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		t.Fatal(err)
	}
	chiudi := sync.OnceFunc(func() {
		if err := windows.CloseHandle(h); err != nil {
			t.Errorf("l'handle del file tenuto in esclusiva era già chiuso: %v", err)
		}
	})
	defer chiudi()

	l := Avvia(r, amb)
	s := finito(t, l)
	if e := s.Esito; s.Errore != "" || e == nil {
		t.Fatalf("la copia non ha un esito, o i rapporti non si sono scritti (errore: %v)", s.Errore != "")
	} else if e.Testo != "COMPLETATA CON ERRORI: 1 file non copiato" || len(e.Gruppi) != 1 || e.Gruppi[0].Causa.ID != "in-uso" {
		t.Fatalf("esito %q, %d gruppi", e.Testo, len(e.Gruppi))
	}
	if csv := leggi(t, filepath.Join(s.Cartella, formato.NomeProblemi)); !strings.Contains(csv, `;5;"copia";32;"`) {
		t.Error("nell'elenco dei problemi manca il codice 32")
	}
	if c, ok := formato.Riconosci(s.Cartella); !ok || c.Origine != formato.OriginePolaris || c.Chiave.Stato != formato.StatoAvvisi {
		t.Errorf("copia riconosciuta: %v, origine %v, stato %v", ok, c.Origine, c.Chiave.Stato)
	}

	chiudi()
	s = finito(t, l.Riprova())
	if e := s.Esito; s.Errore != "" || e == nil {
		t.Fatalf("Riprova non ha un esito, o i rapporti non si sono scritti (errore: %v)", s.Errore != "")
	} else if e.Testo != "COMPLETATA: 1 file copiato e verificato" || e.GiaPresenti != 1 {
		t.Errorf("Riprova: esito %q, %d già presenti", e.Testo, e.GiaPresenti)
	}
	if esiste(filepath.Join(s.Cartella, formato.NomeProblemi)) || esiste(filepath.Join(s.Cartella, formato.NomeBlocco)) {
		t.Error("dopo «Riprova» restano l'elenco dei problemi o il blocco")
	}
	if m := leggi(t, filepath.Join(s.Cartella, formato.NomeManifesto)); strings.Count(m, "\n") != 2 {
		t.Errorf("il manifesto ha %d righe, attese 2", strings.Count(m, "\n"))
	}
}
