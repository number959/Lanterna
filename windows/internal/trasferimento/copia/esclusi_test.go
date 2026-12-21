package copia

import (
	"os"
	"path/filepath"
	"testing"
)

// Testi delle regole, da §5.2 e §5.4 di motore.md.
const (
	testoRegistro = "File di sistema di Windows (registro dell'utente, memoria virtuale)"
	testoOffice   = "File di blocco temporanei di Office (~$...)"
)

func TestEsclusi(t *testing.T) {
	base := t.TempDir()
	profilo := filepath.Join(base, "mario")
	scrivi(t, filepath.Join(profilo, "NTUSER.DAT"), "r")
	altra := filepath.Join(base, "Documenti")
	if err := os.MkdirAll(altra, 0o755); err != nil {
		t.Fatal(err)
	}
	finestre := filepath.Join(profilo, "AppData", "Local", "Microsoft", "Windows")
	casi := []struct {
		dir, nome string
		byte      int64
		radice    bool
		vuole     string
	}{
		{base, "hiberfil.sys", 1 << 30, true, testoRegistro},
		{base, "hiberfil.sys", 1 << 30, false, ""},
		{base, "PageFile.sys", 1, true, testoRegistro},
		{base, "pagefile.sys", 1, false, ""},
		{base, "swapfile.sys", 1, true, testoRegistro},
		{base, "dumpstack.log", 1, true, testoRegistro},
		{base, "dumpstack.log.tmp", 1, true, testoRegistro},
		{base, "dumpstack.log.tmp", 1, false, ""},
		{base, "dumpstack.log.old", 1, true, ""},
		{profilo, "NTUSER.DAT", 1, false, testoRegistro},
		{profilo, "ntuser.dat.LOG2", 1, false, testoRegistro},
		{profilo, "ntuser.ini", 1, false, testoRegistro},
		{profilo, "ntuser.pol", 1, false, testoRegistro},
		{altra, "ntuser.dat.LOG2", 1, false, ""},
		{altra, "ntuser.ini", 1, false, ""},
		{altra, "ntuser.pol", 1, false, ""},
		{finestre, "UsrClass.dat", 1, false, testoRegistro},
		{finestre, "UsrClass.dat.LOG1", 1, false, testoRegistro},
		{altra, "UsrClass.dat", 1, false, ""},
		{altra, "~$x.docx", 4096, false, testoOffice},
		{altra, "~$x.docx", 4097, false, ""},
		{altra, "lettera.docx", 10, false, ""},
	}
	for _, c := range casi {
		if got := Regola(c.dir, c.nome, c.byte, c.radice); got != c.vuole {
			t.Errorf("Regola(%s, %q, %d, %v) = %q, voglio %q", c.dir, c.nome, c.byte, c.radice, got, c.vuole)
		}
	}
}

// Le cartelle SalvaDati_* si escludono solo nella radice dell'unità della destinazione; la copia stessa sempre.
func TestCartelleEscluse(t *testing.T) {
	const (
		sistemaT = "Cartelle di sistema (Cestino, punti di ripristino)"
		copie    = "Copie già presenti sull'unità (cartelle SalvaDati_…)"
	)
	radice := filepath.VolumeName(os.TempDir()) + string(filepath.Separator)
	dest := t.TempDir()
	copia := filepath.Join(dest, "SalvaDati_PC_2026-12-21_1530")
	casi := []struct {
		dir, nome      string
		radice, stessa bool
		vuole          string
	}{
		{radice, "$Recycle.Bin", true, true, sistemaT},
		{radice, "System Volume Information", true, false, sistemaT},
		{dest, "$Recycle.Bin", false, true, ""},
		{radice, "SalvaDati_PC_2026-12-01_0900", true, true, copie},
		{radice, "salvadati_vecchia", true, true, copie},
		{radice, "SalvaDati_PC_2026-12-01_0900", true, false, ""},
		{dest, "SalvaDati_PC_2026-12-01_0900", false, true, ""},
		{dest, "SalvaDati_PC_2026-12-21_1530", false, true, copie},
		{dest, "SALVADATI_PC_2026-12-21_1530", false, false, copie},
		{radice, "Dati", true, true, ""},
	}
	for _, c := range casi {
		if got := regolaCartella(c.dir, c.nome, c.radice, c.stessa, copia); got != c.vuole {
			t.Errorf("regolaCartella(%s, %q, radice %v, stessa unità %v) = %q, voglio %q", c.dir, c.nome, c.radice,
				c.stessa, got, c.vuole)
		}
	}
}
