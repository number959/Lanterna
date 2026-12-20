package inventario

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"time"
)

// fileRete è una scansione della rete confermata dal tecnico.
type fileRete struct {
	Schema       int             `json:"schema"`
	Salvato      string          `json:"salvato"`
	Polaris      string          `json:"polaris"`
	NomeComputer string          `json:"nomeComputer"`
	Inventory    json.RawMessage `json:"inventory"`
}

// SalvaRete scrive Rete\<AAAAMMGG-hhmmss>-<nome computer>.json con
// {schema, salvato, polaris, nomeComputer, inventory}; dà il nome del file, con
// un Avviso se poi inventario.json non si aggiorna.
func SalvaRete(dir string, sc Scansione, versione string) (string, error) {
	t, err := time.Parse(time.RFC3339, sc.Salvato)
	if err != nil {
		return "", fmt.Errorf("ora della scansione non valida: %q", sc.Salvato)
	}
	mu.Lock()
	defer mu.Unlock()
	if !attivo(dir) {
		return "", ErrNonAttivo
	}
	cartella := filepath.Join(dir, cartellaRete)
	if err := os.MkdirAll(cartella, 0o755); err != nil {
		return "", nonScrivibile(err)
	}
	base := t.Format("20060102-150405") + "-" + cmp.Or(pulisciNome(sc.NomeComputer), "PC")
	nome := base + ".json"
	for i := 2; ; i++ { // due scansioni nello stesso secondo
		if _, err := os.Stat(filepath.Join(cartella, nome)); err != nil {
			break
		}
		nome = fmt.Sprintf("%s-%d.json", base, i)
	}
	f := fileRete{Schema: Schema, Salvato: sc.Salvato, Polaris: versione, NomeComputer: sc.NomeComputer, Inventory: sc.Inventory}
	if err := scriviJSON(filepath.Join(cartella, nome), f); err != nil {
		return "", err
	}
	return nome, segnaAggiornato(dir, sc.Salvato)
}

// Rete prepara l'ingresso del motore con PC salvati, nomi e scansioni (più
// nuova, se c'è) e ne decodifica l'esito.
func Rete(dir string, m Motore, nuova *Scansione) (*EsitoRete, error) {
	if m == nil {
		return nil, errors.New("Motore di analisi non disponibile")
	}
	mu.Lock()
	in, err := ingressoRete(dir)
	mu.Unlock()
	if err != nil {
		return nil, err
	}
	in.Nuova = nuova
	return esitoRete(m, in)
}

// esitoRete chiede al motore l'esito della rete per l'ingresso in.
func esitoRete(m Motore, in IngressoRete) (*EsitoRete, error) {
	if m == nil {
		return nil, errSenzaMotore
	}
	b, err := json.Marshal(in)
	if err != nil {
		return nil, err
	}
	out, err := m.Rete(b)
	if err != nil {
		return nil, err
	}
	var e EsitoRete
	if err := json.Unmarshal(out, &e); err != nil {
		return nil, err
	}
	return &e, nil
}

// ingressoRete legge PC salvati, nomi e scansioni, in ordine di salvataggio.
// Va chiamata con mu preso.
func ingressoRete(dir string) (IngressoRete, error) {
	var in IngressoRete
	if !attivo(dir) {
		return in, ErrNonAttivo
	}
	pcs, n, err := leggiTutti(dir)
	if err != nil {
		return in, err
	}
	for _, p := range pcs {
		v := nomiDi(p, n)
		in.PC = append(in.PC, PCRete{ID: p.ID, Nome: v.Nome, Stanza: v.Stanza, NomeComputer: p.Asset.NomeComputer, MAC: p.MAC, IPv4: p.IPv4})
	}
	files, err := elenca(dir, cartellaRete, nomeRete)
	if err != nil {
		return in, err
	}
	for _, f := range files {
		var x fileRete
		b, err := os.ReadFile(f.path)
		if err == nil {
			err = json.Unmarshal(bytes.TrimPrefix(b, bom), &x)
		}
		if err != nil {
			return in, fmt.Errorf("il file Rete\\%s.json non si legge (%v): spostalo fuori dalla cartella Inventario e riprova", f.nome, senzaPercorso(err))
		}
		in.Scansioni = append(in.Scansioni, Scansione{File: f.nome, Salvato: x.Salvato, NomeComputer: x.NomeComputer, Inventory: x.Inventory})
	}
	slices.SortStableFunc(in.Scansioni, func(a, b Scansione) int { return ora(a.Salvato).Compare(ora(b.Salvato)) })
	return in, nil
}
