// Package mega manda una copia sull'account MEGA del cliente.
package mega

import (
	"context"
	"io"
	"time"
)

// Nodo è un file o una cartella su MEGA. Modifica è la data del caricamento: MEGA non conserva quella originale.
type Nodo struct {
	ID       string
	Nome     string
	Cartella bool
	Byte     int64
	Modifica time.Time
}

// Quota è lo spazio dell'account, in byte.
type Quota struct {
	Usato  int64 `json:"usato"`
	Totale int64 `json:"totale"`
}

// Cloud è l'account su cui si carica: quello vero (gomega.go) o quello in memoria dei test (finto.go). Se ctx finisce si
// torna subito, ma quello che era già partito può arrivare lo stesso su MEGA.
type Cloud interface {
	Radice(ctx context.Context) (Nodo, error)
	Figli(ctx context.Context, n Nodo) ([]Nodo, error)
	CreaCartella(ctx context.Context, madre Nodo, nome string) (Nodo, error)
	// Apri comincia un file di dim byte: su MEGA non nasce niente finché non si chiama Chiudi.
	Apri(ctx context.Context, madre Nodo, nome string, dim int64) (Caricamento, error)
	Scarica(ctx context.Context, n Nodo, w io.Writer) error
	Rinomina(ctx context.Context, n Nodo, nome string) error
	Cancella(ctx context.Context, n Nodo) error
	Quota(ctx context.Context) (Quota, error)
	// Esci chiude la sessione, anche su MEGA; dopo, ogni altra chiamata dà errore.
	Esci()
	Email() string
}

// Caricamento è un file che sta partendo. Un pezzo non arrivato si può rimandare con gli stessi byte.
type Caricamento interface {
	Pezzi() []int // quanti byte vanno in ogni pezzo, nell'ordine; un file vuoto ne ha uno da 0
	Manda(ctx context.Context, i int, b []byte) error
	Chiudi(ctx context.Context) (Nodo, error)
}
