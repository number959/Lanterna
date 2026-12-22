package copia

import (
	"errors"
	"io/fs"
	"strings"
	"syscall"
	"testing"
)

func TestClassifica(t *testing.T) {
	const pc, dest = LatoPC, LatoDestinazione
	for _, c := range []struct {
		err  error
		lato Lato
		attr uint32
		fat  bool
		want string
	}{
		{syscall.Errno(32), pc, 0, false, "in-uso"},
		{syscall.Errno(1224), pc, 0, false, "in-uso"},
		{syscall.Errno(5), pc, 0, false, "accesso"},
		{syscall.Errno(5), pc, 0x4000, false, "efs"},
		{syscall.Errno(5), dest, 0x4000, false, "accesso"},
		{syscall.Errno(6002), pc, 0, false, "efs"},
		{syscall.Errno(6000), pc, 0, false, "efs"},
		{syscall.Errno(6022), pc, 0, false, "efs"},
		{syscall.Errno(6023), pc, 0, false, "altro"},
		{syscall.Errno(23), pc, 0, false, "lettura"},
		{syscall.Errno(23), dest, 0, false, "scrittura"},
		{syscall.Errno(1117), pc, 0, false, "lettura"},
		{syscall.Errno(3), pc, 0, false, "sparito"},
		{syscall.Errno(3), dest, 0, false, "percorso"},
		{syscall.Errno(1), pc, 0, false, "speciale"},
		{syscall.Errno(1), dest, 0, false, "altro"},
		{syscall.Errno(362), pc, 0, false, "cloud"},
		{syscall.Errno(398), pc, 0, false, "cloud"},
		{syscall.Errno(384), pc, 0, false, "altro"},
		{syscall.Errno(5), pc, 0x400000, false, "cloud"},
		{syscall.Errno(5), dest, 0x400000, false, "accesso"},
		{syscall.Errno(9999), pc, 0x1000, false, "cloud"},
		{syscall.Errno(32), pc, 0x1000, false, "in-uso"},
		{syscall.Errno(112), dest, 0, false, "spazio"},
		{syscall.Errno(223), dest, 0, true, "fat32"},
		{syscall.Errno(223), dest, 0, false, "altro"},
		{syscall.Errno(225), pc, 0, false, "virus"},
		{syscall.Errno(19), dest, 0, false, "protetta"},
		{syscall.Errno(1167), dest, 0, false, "dispositivo"},
		{syscall.Errno(1167), pc, 0, false, "lettura"}, // il disco del PC, non la destinazione
		{syscall.Errno(21), pc, 0x1000, false, "cloud"},
		{syscall.Errno(1920), pc, 0, false, "speciale"},
		{syscall.Errno(1920), pc, 0x400000, false, "cloud"},
		{syscall.Errno(206), dest, 0, false, "percorso"},
		{syscall.Errno(123), dest, 0, false, "nome"},
		{syscall.Errno(4393), pc, 0, false, "speciale"},
		{syscall.Errno(9999), pc, 0, false, "altro"},
		{errors.New("non è di Windows"), pc, 0, false, "altro"},
		{&fs.PathError{Op: "open", Path: "x", Err: syscall.Errno(32)}, pc, 0, false, "in-uso"},
	} {
		if got := Classifica(c.err, c.lato, c.attr, c.fat); got != c.want {
			t.Errorf("Classifica(%v, lato %d, attr %#x, FAT %v) = %q, voluto %q", c.err, c.lato, c.attr, c.fat, got, c.want)
		}
	}
}

func TestCause(t *testing.T) {
	voluti := []struct{ id, titolo, gravita string }{
		{"in-uso", "File aperti da un programma", "errore"},
		{"accesso", "Accesso negato", "errore"},
		{"efs", "File cifrati con EFS di Windows", "errore"},
		{"sparito", "File non più presenti al momento della copia", "errore"},
		{"percorso", "Percorso troppo lungo o non raggiungibile", "errore"},
		{"nome", "Nome non accettato dalla destinazione", "errore"},
		{"fat32", "File più grandi di 4 GB su una destinazione FAT32", "errore"},
		{"spazio", "Spazio esaurito sulla destinazione", "errore"},
		{"lettura", "Errori di lettura dal disco del PC", "errore"},
		{"scrittura", "Errori di scrittura sulla destinazione", "errore"},
		{"dispositivo", "Destinazione scollegata durante la copia", "errore"},
		{"protetta", "Destinazione protetta da scrittura", "errore"},
		{"cloud", "File di OneDrive che non si sono scaricati", "errore"},
		{"virus", "File bloccati dall'antivirus", "errore"},
		{"modificato", "File aperti o modificati mentre venivano copiati", "avviso"},
		{"verifica", "Copia non identica all'originale", "errore"},
		{"speciale", "File speciali di sistema (non sono dati)", "nota"},
		{"non-tentato", "File non ancora copiati (copia interrotta)", "errore"},
		{"altro", "Altri errori", "errore"},
	}
	if len(Cause) != len(voluti) {
		t.Fatalf("%d cause, volute %d", len(Cause), len(voluti))
	}
	for i, v := range voluti {
		c := Cause[i]
		if c.ID != v.id || c.Titolo != v.titolo || c.Gravita != v.gravita || c.Numero != i+1 {
			t.Errorf("causa %d = %s %q %s n.%d, voluta %s %q %s", i+1, c.ID, c.Titolo, c.Gravita, c.Numero, v.id, v.titolo, v.gravita)
		}
		if c.Perche == "" || (c.Gravita == "errore" && len(c.Passi) == 0) {
			t.Errorf("%s: manca il perché o un passo", c.ID)
		}
		for _, s := range append([]string{c.Titolo, c.Perche}, c.Passi...) {
			if strings.Contains(s, "Vega") || strings.Contains(s, "%") || strings.TrimSpace(s) == "" {
				t.Errorf("%s: testo vuoto, con «Vega» o con un segnaposto: %q", c.ID, s)
			}
		}
		if got := CausaPer(v.id); got.ID != v.id {
			t.Errorf("CausaPer(%q) = %q", v.id, got.ID)
		}
	}
	if got := CausaPer("sconosciuta"); got.ID != "altro" {
		t.Errorf("CausaPer di un id sconosciuto = %q, voluto altro", got.ID)
	}
	// CausaPer dà una copia: cambiarla non tocca la tabella.
	c := CausaPer("in-uso")
	c.Passi[0] = "cambiato"
	if Cause[0].Passi[0] == "cambiato" {
		t.Error("CausaPer ha dato i passi della tabella, non una copia")
	}
}

func TestTransitorio(t *testing.T) {
	for _, n := range []uint32{4, 32, 33, 1450} {
		if !Transitorio(syscall.Errno(n)) {
			t.Errorf("Transitorio(%d) falso", n)
		}
	}
	if Transitorio(syscall.Errno(5)) || Transitorio(errors.New("x")) || Transitorio(nil) {
		t.Error("5, un errore qualsiasi o nil sono transitori")
	}
	avvolto := &fs.PathError{Op: "open", Path: "x", Err: syscall.Errno(33)}
	if !Transitorio(avvolto) || CodiceWindows(avvolto) != 33 || CodiceWindows(errors.New("x")) != 0 || CodiceWindows(nil) != 0 {
		t.Error("CodiceWindows o Transitorio sbagliati su un errore avvolto, uno qualsiasi o nil")
	}
}
