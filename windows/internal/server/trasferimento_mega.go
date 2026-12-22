package server

import (
	"context"
	"errors"
	"time"

	"lanterna/internal/trasferimento/mega"
)

var errFuori = errors.New("Prima accedi a MEGA.")

// sessioneMEGA è l'account MEGA aperto dalla pagina, al massimo uno. Sta sotto trasfJob.mu. La password non ci passa mai.
type sessioneMEGA struct {
	cloud   mega.Cloud // nil = fuori
	spazio  mega.Quota // Totale 0 = non si sa
	accessi mega.Accessi

	annulla context.CancelFunc // ferma l'accesso in corso; nil = nessuno
	inizio  time.Time          // dell'accesso in corso
	calcolo bool               // MEGA ha chiesto la prova di calcolo
}

// messaggio dice a che punto è l'accesso in corso; "" se non ce n'è.
func (m *sessioneMEGA) messaggio(ora time.Time) string {
	switch {
	case m.annulla == nil:
		return ""
	case m.calcolo:
		return "MEGA chiede al PC una prova di calcolo prima di far entrare: di solito bastano pochi secondi, sui PC lenti anche un minuto."
	case ora.Sub(m.inizio) > 6*time.Second:
		return "Leggo l'elenco dei file dell'account: con tanti file ci vuole un po'."
	}
	return "Mi collego a MEGA…"
}

// togli dimentica la sessione. Chi chiama la chiude con Esci, senza il mutex: ci possono volere secondi.
func (m *sessioneMEGA) togli() mega.Cloud {
	c := m.cloud
	m.cloud, m.spazio = nil, mega.Quota{}
	return c
}

// segui aspetta la fine di un caricamento su c: aggiorna lo spazio e, se MEGA ha chiuso la sessione, torna all'accesso.
func (j *trasfJob) segui(l *mega.LavoroMEGA, c mega.Cloud) {
	<-l.Fatto()
	e := l.Stato().Esito
	j.mu.Lock()
	chiusa := false
	if j.mega.cloud == c {
		if chiusa = e.Causa == "sessione" || e.Causa == "bloccato"; chiusa {
			j.mega.togli()
		} else if e.Spazio.Totale > 0 {
			j.mega.spazio = e.Spazio
		}
	}
	j.mu.Unlock()
	if chiusa {
		c.Esci()
	}
}
