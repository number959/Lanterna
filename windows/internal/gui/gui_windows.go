//go:build windows

package gui

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/pkg/edge"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"

	"lanterna/internal/trasferimento/sistema"
	"lanterna/internal/winapi"
)

// RuntimeVersion restituisce la versione di WebView2 installata ("" se manca).
func RuntimeVersion() string {
	v, _ := webviewloader.GetInstalledVersion()
	return v
}

// Run apre la finestra sull'URL indicato e ritorna quando viene chiusa. Se domanda dà un testo, prima di chiuderla lo
// mostra con Sì e No: con Sì resta aperta.
func Run(url string, domanda func() string) error {
	// Si verifica il runtime prima di creare la finestra: senza, go-webview2
	// mostrerebbe comunque una finestra vuota. POLARIS_SKIP_WEBVIEW2_CHECK=1
	// salta il controllo (solo per collaudare la gestione dell'errore).
	if os.Getenv("POLARIS_SKIP_WEBVIEW2_CHECK") != "1" {
		if v, err := webviewloader.GetInstalledVersion(); err == nil && v == "" {
			return ErrNoWebView2
		}
	}
	// Dati del motore WebView2 fuori dalla cartella del programma, che deve
	// restare portatile (anche su chiavetta in sola lettura). I processi di
	// WebView2 girano sempre con l'utente collegato a Windows: se Polaris è
	// aperto con un altro account (amministratore), nella cartella di quello
	// non potrebbero scrivere e la finestra non si aprirebbe.
	local := os.Getenv("LOCALAPPDATA")
	if p := sistema.AltroProfilo(); p != "" {
		local = filepath.Join(p, "AppData", "Local")
	}
	// Due finestre sulla stessa cartella devono avere gli stessi argomenti, altrimenti la seconda non si apre: chi li
	// cambia cambia anche il nome. "WebView2" era quella delle versioni senza argomenti, fino alla 0.13.1. Da
	// amministratore WebView2 non legge la variabile qui sotto: quella finestra ha una cartella sua, così si apre anche
	// mentre l'altra si chiude, e la sua musica aspetta il primo clic.
	cartella := "Finestra"
	if winapi.Elevated() {
		cartella = "Finestra amministratore"
	}
	data := filepath.Join(local, "STARNET Polaris", cartella)
	// La musica dell'apertura parte con la finestra, senza aspettare un clic. go-webview2 non passa argomenti al motore:
	// si usa la variabile documentata da Microsoft, solo mentre la finestra si crea, così non la ereditano i programmi
	// avviati da Polaris.
	const argomenti = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"
	prima, cera := os.LookupEnv(argomenti)
	os.Setenv(argomenti, strings.TrimSpace(prima+" --autoplay-policy=no-user-gesture-required"))
	width, height := windowSize()
	w := crea(webview2.WebViewOptions{
		AutoFocus: true,
		DataPath:  data,
		WindowOptions: webview2.WindowOptions{
			Title:  "STARNET Polaris",
			Width:  width,
			Height: height,
			IconId: 1, // icona incorporata da go-winres (rsrc_windows_*.syso)
			Center: true,
		},
	})
	if cera {
		os.Setenv(argomenti, prima)
	} else {
		os.Unsetenv(argomenti)
	}
	if w == nil {
		hideOrphanWindow()
		return ErrNoWebView2
	}
	defer w.Destroy()
	// go-webview2 ha il comando per dire alla pagina se si vede, ma non lo espone.
	pagina := (*edge.Chromium)(reflect.ValueOf(w).Elem().FieldByName("browser").Elem().UnsafePointer())
	sorveglia(uintptr(w.Window()), domanda, chiedi, func(si bool) {
		if si {
			pagina.Show()
		} else {
			pagina.Hide()
		}
	})
	w.Navigate(url)
	w.Run()
	return nil
}

// crea apre la finestra; nil se non si riesce. go-webview2 non riconosce gli errori di WebView2 e va in panico: Polaris si
// chiuderebbe senza dire niente.
func crea(o webview2.WebViewOptions) (w webview2.WebView) {
	defer func() {
		if recover() != nil {
			w = nil
		}
	}()
	return webview2.NewWithOptions(o)
}

// sorveglia si mette davanti alla procedura della finestra, per due cose che go-webview2 non prevede. La chiusura passa da
// domanda: se dà un testo lo mostra con chiedi, e se la risposta è di restare la finestra non si chiude. E siVede sa quando
// la finestra si riduce a icona e quando torna: WebView2 da solo non se ne accorge e la pagina continuerebbe a disegnare.
func sorveglia(hwnd uintptr, domanda func() string, chiedi func(hwnd uintptr, testo string) (resta bool), siVede func(bool)) {
	const (
		wmSize        = 0x0005
		wmClose       = 0x0010
		sizeMinimized = 1
		gwlpWndProc   = ^uintptr(3) // -4
	)
	user32 := windows.NewLazySystemDLL("user32.dll")
	imposta, chiama := user32.NewProc("SetWindowLongPtrW"), user32.NewProc("CallWindowProcW")
	if unsafe.Sizeof(hwnd) == 4 {
		imposta = user32.NewProc("SetWindowLongW") // a 32 bit l'altra non c'è
	}
	var prima uintptr
	aperta := false // con la domanda a schermo un'altra richiesta di chiusura non ne apre una seconda
	ridotta := false
	prima, _, _ = imposta.Call(hwnd, gwlpWndProc, windows.NewCallback(func(h, msg, wp, lp uintptr) uintptr {
		if msg == wmSize && ridotta != (wp == sizeMinimized) {
			ridotta = !ridotta
			siVede(!ridotta)
		}
		if msg == wmSize && ridotta {
			return 0 // go-webview2 farebbe la pagina larga zero
		}
		if msg == wmClose {
			if aperta {
				return 0
			}
			if testo := domanda(); testo != "" {
				aperta = true
				resta := chiedi(h, testo)
				aperta = false
				if resta {
					return 0
				}
			}
		}
		r, _, _ := chiama.Call(prima, h, msg, wp, lp)
		return r
	}))
}

// chiedi mostra una domanda con Sì e No sopra la finestra (0 = nessuna) e dice se la risposta è Sì.
func chiedi(hwnd uintptr, testo string) bool {
	return messaggio(hwnd, testo, windows.MB_YESNO|windows.MB_ICONWARNING|windows.MB_SETFOREGROUND) == idSi
}

const idSi = 6 // IDYES

func messaggio(hwnd uintptr, testo string, tipo uint32) int32 {
	t, _ := windows.UTF16PtrFromString("STARNET Polaris")
	m, _ := windows.UTF16PtrFromString(testo)
	r, _ := windows.MessageBox(windows.HWND(hwnd), m, t, tipo)
	return r
}

// Fallback avvisa che WebView2 manca o non parte, apre l'interfaccia nel browser
// predefinito e tiene vivo il programma finché l'utente non lo chiude. La
// domanda è quella di Run: con Sì la pagina si riapre nel browser.
func Fallback(indirizzo, domanda func() string) {
	for {
		url := indirizzo()
		Apri(url)
		messaggio(0, "Su questo PC il componente Microsoft Edge WebView2 manca o non parte, quindi STARNET Polaris si è aperto nel browser:\n\n"+url+
			"\n\nPer la finestra integrata installa \"WebView2 Runtime\" dal sito Microsoft (gratuito).\n\nPremi OK per chiudere STARNET Polaris.",
			windows.MB_OK|windows.MB_ICONINFORMATION|windows.MB_SETFOREGROUND)
		if testo := domanda(); testo == "" || !chiedi(0, testo) {
			return
		}
	}
}

// Apri apre un indirizzo nel browser predefinito.
func Apri(url string) {
	verb, _ := windows.UTF16PtrFromString("open")
	u, _ := windows.UTF16PtrFromString(url)
	_ = windows.ShellExecute(0, verb, u, nil, nil, windows.SW_SHOWNORMAL)
}

// Error mostra un errore bloccante in una finestra di dialogo.
func Error(msg string) { messaggio(0, msg, windows.MB_OK|windows.MB_ICONERROR) }

// windowSize calcola la dimensione della finestra in pixel fisici: 1320×880
// alla scala del sistema (il programma dichiara DPI per-monitor, quindi
// Windows non ingrandisce da solo), mai oltre il 94 % dell'area di lavoro.
// go-webview2 centra la finestra con aritmetica senza segno: se fosse più
// grande dello schermo finirebbe parzialmente fuori a sinistra.
func windowSize() (uint, uint) {
	user32 := windows.NewLazySystemDLL("user32.dll")
	dpi := uintptr(96)
	if p := user32.NewProc("GetDpiForSystem"); p.Find() == nil {
		if r, _, _ := p.Call(); r >= 96 {
			dpi = r
		}
	}
	w, h := uint(1320*dpi/96), uint(880*dpi/96)
	var work struct{ Left, Top, Right, Bottom int32 }
	if r, _, _ := user32.NewProc("SystemParametersInfoW").Call(0x0030, 0, uintptr(unsafe.Pointer(&work)), 0); r != 0 { // SPI_GETWORKAREA
		if maxW := uint(work.Right-work.Left) * 94 / 100; maxW > 0 && w > maxW {
			w = maxW
		}
		if maxH := uint(work.Bottom-work.Top) * 94 / 100; maxH > 0 && h > maxH {
			h = maxH
		}
	}
	return w, h
}

// hideOrphanWindow nasconde la finestra che go-webview2 crea e mostra prima
// di incorporare WebView2 e che lascia aperta se l'incorporamento fallisce.
// Non la si distrugge: la sua procedura, su WM_DESTROY, chiama
// PostQuitMessage e il WM_QUIT chiuderebbe subito il messaggio di avviso.
// Resta nascosta fino all'uscita del programma.
func hideOrphanWindow() {
	user32 := windows.NewLazySystemDLL("user32.dll")
	find, show := user32.NewProc("FindWindowW"), user32.NewProc("ShowWindow")
	cls, _ := windows.UTF16PtrFromString("webview")
	h, _, _ := find.Call(uintptr(unsafe.Pointer(cls)), 0)
	if h == 0 {
		return
	}
	var pid uint32
	if _, err := windows.GetWindowThreadProcessId(windows.HWND(h), &pid); err == nil && pid == windows.GetCurrentProcessId() {
		show.Call(h, 0) // SW_HIDE
	}
}
