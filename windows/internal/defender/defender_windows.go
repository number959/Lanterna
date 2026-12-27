//go:build windows

package defender

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"syscall"
	"time"

	"golang.org/x/sys/windows"

	"lanterna/internal/pcinfo"
	"lanterna/internal/probe"
	"lanterna/internal/winapi"
	"lanterna/internal/winps"
)

const createNoWindow = 0x08000000

// tool trova MpCmdRun.exe nella cartella di Defender.
func tool() (string, error) {
	pf := os.Getenv("ProgramFiles")
	if pf == "" {
		pf = `C:\Program Files`
	}
	p := filepath.Join(pf, "Windows Defender", "MpCmdRun.exe")
	if _, err := os.Stat(p); err != nil {
		return "", ErrUnavailable
	}
	return p, nil
}

// Available dice se lo strumento di Defender è presente.
func Available() error {
	_, err := tool()
	return err
}

func command(ctx context.Context, path string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, path, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
	return cmd
}

// controllabile dice perché un percorso non si può controllare. Le cartelle di rete restano fuori: lì Defender lavora con
// l'account del PC, che di solito non ha il permesso di leggerle (documentazione Microsoft).
func controllabile(path string) error {
	v := filepath.VolumeName(path)
	if len(v) != 2 || !filepath.IsAbs(path) {
		return errors.New("serve una cartella o un'unità di questo PC, con la sua lettera: le cartelle di rete si controllano dal PC che le contiene")
	}
	radice, err := windows.UTF16PtrFromString(v + `\`)
	if err != nil {
		return err
	}
	if windows.GetDriveType(radice) == windows.DRIVE_REMOTE {
		return errors.New(v + " è una cartella di rete: si controlla dal PC che la contiene")
	}
	if _, err := os.Stat(path); err != nil {
		return errors.New("il percorso non c'è più, o Windows non lo lascia leggere")
	}
	return nil
}

// esegui lancia MpCmdRun e ne aspetta la fine. Se ctx viene annullato durante una
// scansione, la scansione viene fermata con l'apposito comando di Defender
// (terminare il programma non basterebbe: la scansione la esegue il servizio).
// Custom finisce quando finisce il programma.
func esegui(ctx context.Context, action, path string) (out []byte, code int, err error) {
	args, err := Args(action, path)
	if err != nil {
		return nil, 0, err
	}
	exe, err := tool()
	if err != nil {
		return nil, 0, err
	}
	cmd := command(ctx, exe, args...)
	cmd.Cancel = func() error {
		if action == Quick || action == Full {
			stop, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer cancel()
			_ = command(stop, exe, CancelArgs...).Run()
		}
		return cmd.Process.Kill()
	}
	out, err = cmd.CombinedOutput()
	if ctx.Err() != nil {
		return nil, 0, ctx.Err()
	}
	if err != nil {
		var ee *exec.ExitError
		if !errors.As(err, &ee) {
			return nil, 0, err
		}
		code = ee.ExitCode()
	}
	return out, code, CheckExit(action, code, string(out))
}

func aggiorna(ctx context.Context) error {
	_, _, err := esegui(ctx, Update, "")
	return err
}

func connessione(ctx context.Context) string {
	r := raggiunge(ctx, probe.HTTPClient(), servizioCloud, probe.HTTPTargets)
	if r != Online && winapi.ProxyAutomatico() {
		return "" // Polaris non sa usare quel proxy, Defender forse sì
	}
	return r
}

func leggi(ctx context.Context, p *Prep) {
	ctx, cancel := context.WithTimeout(ctx, 40*time.Second)
	defer cancel()
	var insieme sync.WaitGroup
	insieme.Go(func() {
		out, _ := winps.Command(ctx, cloudPS).Output()
		p.Cloud = cloud(out)
	})
	if d, _, err := pcinfo.DefenderStatus(ctx); err == nil && d != nil {
		p.defender, p.SignatureAgeDays, p.Passive = d, d.SignatureAgeDays, d.Mode == "passive" || d.Mode == "edr"
	}
	insieme.Wait()
}

// Run esegue l'azione e attende la fine. path e pronto servono solo a Custom:
// pronto riceve la preparazione quando è finita, e poi comincia il controllo.
func Run(ctx context.Context, action, path string, pronto func(*Prep)) (*Result, error) {
	var prep *Prep
	if action == Custom {
		if err := controllabile(path); err != nil {
			return nil, err
		}
		prep = prepara(ctx, aggiorna, connessione, leggi)
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		pronto(prep)
	}
	start := time.Now()
	out, code, err := esegui(ctx, action, path)
	if err != nil {
		return nil, err
	}
	res := &Result{Action: action, StartedAt: start.UTC().Format(time.RFC3339), DurationMs: time.Since(start).Milliseconds(), Prep: prep}
	if action == Custom {
		if res.Path, res.Found = path, ParseFound(out); code != 0 && len(res.Found) == 0 {
			return nil, errors.New("Microsoft Defender non è riuscito a controllare tutto")
		}
		for i := range res.Found {
			var files []string
			for _, f := range res.Found[i].Files {
				if ctx.Err() != nil {
					return nil, ctx.Err()
				}
				files = append(files, veri(f)...)
			}
			res.Found[i].Files = files
		}
		res.NewThreats, res.Defender = len(res.Found), prep.defender
		res.Message = Message(action, res.NewThreats, nil)
		return res, nil
	}
	sctx, cancel := context.WithTimeout(context.Background(), 40*time.Second)
	defer cancel()
	if d, threats, err := pcinfo.DefenderStatus(sctx); err == nil {
		res.Defender, res.Threats = d, threats
		res.NewThreats = NewSince(threats, start)
	}
	res.Message = Message(action, res.NewThreats, res.Defender)
	return res, nil
}
