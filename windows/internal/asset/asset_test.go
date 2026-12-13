package asset

import "testing"

func TestSeriale(t *testing.T) {
	vuoti := []string{"To be filled by O.E.M.", "Default string", "System Serial Number", "0", "00000000",
		"0123456789", "  none ", "N/A", "", "\x00\x00"}
	for _, s := range vuoti {
		if got := Seriale(s); got != "" {
			t.Errorf("Seriale(%q) = %q, atteso vuoto", s, got)
		}
	}
	if got := Seriale("  ABC 123\r\n"); got != "ABC 123" {
		t.Errorf("Seriale = %q", got)
	}
	if got := Testo("0"); got != "0" {
		t.Errorf("Testo non deve togliere i segnaposto: %q", got)
	}
}

func TestChiave(t *testing.T) {
	casi := []struct {
		a    Asset
		want string
	}{
		{Asset{UUID: "4c4c4544-0042-3510-8051-b4c04f4a3732", Seriale: "ABC"}, "uuid:4C4C4544-0042-3510-8051-B4C04F4A3732"},
		{Asset{UUID: "FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF", Seriale: "ABC123"}, "seriale:ABC123"},
		{Asset{UUID: "00000000-0000-0000-0000-000000000000", Seriale: "To be filled by O.E.M.", Rete: &Rete{MAC: "aa:bb:cc:dd:ee:ff"}}, "mac:AA:BB:CC:DD:EE:FF"},
		{Asset{UUID: "03000200-0400-0500-0006-000700080009"}, ""},
		{Asset{}, ""},
	}
	for _, c := range casi {
		if got := Chiave(&c.a); got != c.want {
			t.Errorf("Chiave(%+v) = %q, atteso %q", c.a, got, c.want)
		}
	}
	if Chiave(nil) != "" {
		t.Error("Chiave(nil) non vuota")
	}
}
