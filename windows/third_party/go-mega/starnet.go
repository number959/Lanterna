package mega

// Aggiunte di STARNET a go-mega v0.0.0-20261202162641-a908fc347dec (licenza MIT, vedi LICENSE).
//
// Negli altri file sono cambiati solo questi punti, segnati «STARNET»:
//   - PBKDF2 dalla libreria standard al posto di golang.org/x/crypto;
//   - chiavi di file e cartelle da crypto/rand (casuale32) al posto di math/rand;
//   - iv e mac del nodo letti sotto il mutex, perché un evento del server può riscriverli durante uno scaricamento;
//   - una risposta «-N» del server dei file è un errore (PezzoRifiutato), non la chiave che chiude il caricamento;
//   - Ferma fa finire il ciclo degli eventi, che finisce anche con ESID ed EBLOCKED, e la prova di calcolo;
//   - attributi vuoti o tagliati danno EBADATTR: prima facevano cadere il programma;
//   - una richiesta non riuscita dà il suo errore (anche StatoHTTP): prima si perdeva;
//   - il ciclo degli eventi aspetta tra una richiesta e l'altra: a errori di fila ne faceva migliaia al secondo.

import (
	"bytes"
	"crypto/rand"
	"encoding/binary"
	"slices"
	"strconv"
	"time"
)

// pausaEventi è l'attesa minima tra due richieste degli eventi; con gli errori raddoppia, fino a maxSleepTime.
const pausaEventi = 300 * time.Millisecond

// codiceNelCorpo riconosce la risposta «-N» con cui il server dei file segnala un errore.
func codiceNelCorpo(b []byte) (int, bool) {
	b = bytes.TrimSpace(b)
	if len(b) < 2 || b[0] != '-' {
		return 0, false
	}
	n, err := strconv.Atoi(string(b))
	return n, err == nil && n != 0
}

// Ferma fa finire il ciclo che ascolta gli eventi del server, al prossimo giro, e la prova di calcolo, subito.
func (m *Mega) Ferma() { m.ferma() }

func casuale32() uint32 {
	var b [4]byte
	_, _ = rand.Read(b[:]) // da Go 1.24 non dà mai errore: se il sistema non ha numeri casuali il programma si ferma
	return binary.BigEndian.Uint32(b[:])
}

// Children restituisce una copia dei figli di n.
func (fs *MegaFS) Children(n *Node) ([]*Node, error) {
	fs.mutex.Lock()
	defer fs.mutex.Unlock()
	if n == nil {
		return nil, EARGS
	}
	if n = fs.hashLookup(n.hash); n == nil {
		return nil, ENOENT
	}
	return slices.Clone(n.children), nil
}

// Logout chiude la sessione sul server.
func (m *Mega) Logout() error {
	_, err := m.api_request([]byte(`[{"a":"sml"}]`))
	return err
}

// StatoHTTP è una risposta diversa da 200 dell'API o dei server dei file.
type StatoHTTP int

func (s StatoHTTP) Error() string { return "Http Status: " + strconv.Itoa(int(s)) }

// PezzoRifiutato è un codice d'errore dato dal server dei file per un pezzo: quasi sempre il file va rispedito da capo.
type PezzoRifiutato struct{ Err error }

func (p *PezzoRifiutato) Error() string { return p.Err.Error() }
func (p *PezzoRifiutato) Unwrap() error { return p.Err }
