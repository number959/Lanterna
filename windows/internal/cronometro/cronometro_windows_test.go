package cronometro

import (
	"testing"
	"time"
)

func TestCronometroWindows(t *testing.T) {
	passo := func(adesso func() time.Duration) time.Duration { // di quanto va avanti alla volta, al minimo
		minimo := time.Hour
		for range 5 {
			prima := adesso()
			dopo := prima
			for dopo == prima {
				dopo = adesso()
			}
			minimo = min(minimo, dopo-prima)
		}
		return minimo
	}
	inizio, passato := time.Now(), Parte()
	mio := passo(passato)
	t.Logf("il cronometro va avanti di %v alla volta, l'orologio di Go di %v", mio, passo(func() time.Duration { return time.Since(inizio) }))
	if mio > 10*time.Microsecond {
		t.Error("troppo grossolano per un ping")
	}
	time.Sleep(200 * time.Millisecond)
	if d := (passato() - time.Since(inizio)).Abs(); d > 50*time.Millisecond {
		t.Errorf("dopo 200 ms differisce dall'orologio di %v", d)
	}
}
