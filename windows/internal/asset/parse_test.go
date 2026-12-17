package asset

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func vale(b bool) *bool { return &b }

// controlla confronta il risultato di Parse con quello atteso, campo per campo
// in JSON, così un errore mostra solo la parte diversa.
func controlla(t *testing.T, uscita string, atteso *Asset) *Asset {
	t.Helper()
	a, err := Parse([]byte(uscita))
	if err != nil {
		t.Fatalf("Parse: %v", err)
	}
	if !reflect.DeepEqual(a, atteso) {
		x, _ := json.MarshalIndent(a, "", " ")
		y, _ := json.MarshalIndent(atteso, "", " ")
		t.Errorf("risultato diverso.\nottenuto: %s\natteso: %s", x, y)
	}
	return a
}

// Uscita completa di un PC d'ufficio, scritta come la scrive Windows
// PowerShell 5.1 (con \u0027 e le lettere accentate già protette dallo
// script), preceduta dal BOM e seguita dall'a capo.
const uscitaCompleta = "\xef\xbb\xbf" + `{"nome":"RECEPTION-01","sessione":"CLINICA\\mrossi",` +
	`"cs":{"modello":"OptiPlex 7090","dominio":"clinica.local","utente":"CLINICA\\mrossi","produttore":"Dell Inc.","sku":"0A5B","gruppo":"","inDominio":true},` +
	`"uuid":"4C4C4544-0042-3510-8051-B4C04F4A3732",` +
	`"bios":{"rilascio":"2023-05-10","versione":"1.12.0","seriale":"B5Q4JZ2"},` +
	`"scheda":{"seriale":"/B5Q4JZ2/CNFCW0012300AB/","modello":"0K6CP1","produttore":"Dell Inc."},` +
	`"cpu":"11th Gen Intel(R) Core(TM) i5-11500 @ 2.70GHz",` +
	`"ram":[{"slot":"DIMM1","seriale":"12AB34CD","modello":"M378A1K43EB2-CWE    ","byte":8589934592,"produttore":"Samsung"},` +
	`{"slot":"DIMM2","seriale":"56EF78AB","modello":"M378A1K43EB2-CWE    ","byte":8589934592,"produttore":"Samsung"}],` +
	`"dischi":[{"tipo":"SCSI","seriale":"0025_38B5_11A0_1234.","modello":"Samsung SSD 980 500GB","byte":500105249280},` +
	`{"tipo":"USB","seriale":"4C530001230512115423","modello":"SanDisk Cruzer Blade USB Device","byte":30752636928}],` +
	`"monitor":[{"seriale":[67,89,52,57,49,57,51,0,0,0,0,0,0,0,0,0],"anno":2019,"nome":[68,69,76,76,32,80,50,52,49,57,72,10,32],"codice":[65,48,66,52,0],"produttore":[68,69,76,0]},` +
	`{"seriale":[48,0],"anno":2020,"nome":null,"codice":[48,55,52,55,0],"produttore":[66,79,69,0]}],` +
	`"so":{"build":"26100","nome":"Microsoft Windows 11 Pro ","descrizione":"Reception \u00e8 l\u0027ingresso"},` +
	`"versione":"24H2","ubr":"2605",` +
	`"antivirus":["Windows Defender","ESET Security","Windows Defender"],` +
	`"rete":{"mac":"A4:BB:6D:12:34:56","dns":["192.168.1.10","8.8.8.8"],"media":"802.3","gateway":["192.168.1.1"],"dhcp":true,"ip":["192.168.1.21","fe80::1c2d:3e4f:5a6b:7c8d"]},` +
	`"stampanti":[{"commento":"","rete":false,"posizione":"","condivisione":"","condivisa":false,"driver":"Microsoft Print To PDF","nome":"Microsoft Print to PDF","porta":"PORTPROMPT:","predefinita":false},` +
	`{"commento":"Toner nuovo","rete":false,"posizione":"Ingresso","condivisione":"HPReception","condivisa":true,"driver":"HP Universal Printing PCL 6","nome":"HP LaserJet M404 Reception","porta":"IP_192.168.1.50","predefinita":true},` +
	`{"commento":"","rete":true,"posizione":"","condivisione":"","condivisa":false,"driver":"KX DRIVER for Universal Printing","nome":"\\\\SERVER\\Kyocera Sala","porta":"\\\\SERVER\\Kyocera Sala","predefinita":false},` +
	`{"commento":"","rete":false,"posizione":"","condivisione":"","condivisa":false,"driver":"Microsoft Shared Fax Driver","nome":"Fax","porta":"SHRFAX:","predefinita":false}],` +
	`"porte":[{"ip":"192.168.1.50","nome":"ip_192.168.1.50"},{"ip":"192.168.1.60","nome":"192.168.1.60"}],` +
	`"condivisioni":[{"nome":"Scansioni","percorso":"C:\\Scansioni","descrizione":"Cartella dello scanner"}],` +
	`"unita":[{"lettera":"Z:","percorso":"\\\\SERVER\\Dati"}],` +
	`"profili":["C:\\Users\\mrossi","C:\\Users\\Administrator"],` +
	`"programmi":[{"installato":"20241001","editore":"Igor Pavlov","versione":"24.08","sistema":"","nome":"7-Zip 24.08 (x64)","padre":"","per":"tutti","tipo":"","bit":64},` +
	`{"installato":"","editore":"Microsoft Corporation","versione":"14.40.33810","sistema":"1","nome":"Microsoft Visual C++ 2022 X64 Minimum Runtime - 14.40.33810","padre":"","per":"tutti","tipo":"","bit":64},` +
	`{"installato":"20241105","editore":"Microsoft Corporation","versione":"","sistema":"","nome":"Security Update for Microsoft Office 2016 (KB5002623) 32-Bit Edition","padre":"Office16.STANDARD","per":"tutti","tipo":"Security Update","bit":32},` +
	`{"installato":"20240312","editore":"AnyDesk Software GmbH","versione":"ad 8.0.9","sistema":"","nome":"AnyDesk","padre":"","per":"tutti","tipo":"","bit":32},` +
	`{"installato":"20230901","editore":"TeamViewer","versione":"15.58.4","sistema":"","nome":"TeamViewer Host","padre":"","per":"tutti","tipo":"","bit":64},` +
	`{"installato":"20231010","editore":"Nanosystems S.r.l.","versione":"4.10","sistema":"","nome":"Supremo","padre":"","per":"tutti","tipo":"","bit":32},` +
	`{"installato":"20240102","editore":"Software Contabilit\u00e0 Srl","versione":"2.1","sistema":"","nome":"Contabilit\u00e0 Facile","padre":"","per":"tutti","tipo":"","bit":32},` +
	`{"installato":"20240102","editore":"Software Contabilit\u00e0 Srl","versione":"2.1","sistema":"","nome":"contabilit\u00e0 facile","padre":"","per":"tutti","tipo":"","bit":64},` +
	`{"installato":"","editore":"NinjaOne","versione":"5.9","sistema":"1","nome":"NinjaRMMAgent","padre":"","per":"tutti","tipo":"","bit":32},` +
	`{"installato":"","editore":"Microsoft Corporation","versione":"24.226.1110.0004","sistema":"","nome":"Microsoft OneDrive","padre":"","per":"utente","tipo":"","bit":0},` +
	`{"installato":"","editore":"","versione":"","sistema":"","nome":"","padre":"","per":"tutti","tipo":"","bit":64}],` +
	`"attivazione":[1],"errori":{}}` + "\r\n"

func TestParseCompleto(t *testing.T) {
	a := controlla(t, uscitaCompleta, &Asset{
		Utente:       `CLINICA\mrossi`,
		Profili:      []string{"mrossi", "Administrator"},
		NomeComputer: "RECEPTION-01",
		Dominio:      "clinica.local",
		InDominio:    true,
		Descrizione:  "Reception è l'ingresso",
		Produttore:   "Dell Inc.",
		Modello:      "OptiPlex 7090",
		SKU:          "0A5B",
		Seriale:      "B5Q4JZ2",
		UUID:         "4C4C4544-0042-3510-8051-B4C04F4A3732",
		SchedaMadre:  &Componente{Produttore: "Dell Inc.", Modello: "0K6CP1", Seriale: "/B5Q4JZ2/CNFCW0012300AB/"},
		BIOS:         "1.12.0 10/05/2023",
		Processore:   "11th Gen Intel(R) Core(TM) i5-11500 @ 2.70GHz",
		RAMGB:        16,
		RAM: []Componente{
			{Posizione: "DIMM1", Produttore: "Samsung", Modello: "M378A1K43EB2-CWE", Seriale: "12AB34CD", GB: 8},
			{Posizione: "DIMM2", Produttore: "Samsung", Modello: "M378A1K43EB2-CWE", Seriale: "56EF78AB", GB: 8},
		},
		// La chiavetta USB (la penna con Polaris) non c'è.
		Dischi: []Componente{
			{Modello: "Samsung SSD 980 500GB", Seriale: "0025_38B5_11A0_1234.", GB: 500, Tipo: "SCSI"},
		},
		Monitor: []Componente{
			{Produttore: "DEL", Modello: "DELL P2419H", Seriale: "CY49193", Anno: 2019},
			{Produttore: "BOE", Modello: "0747", Anno: 2020},
		},
		Sistema:     "Windows 11 Pro 24H2 (build 26100.2605)",
		Attivazione: "Attivato",
		Antivirus:   []string{"Windows Defender", "ESET Security"},
		Rete: &Rete{IP: []string{"192.168.1.21"}, MAC: "A4:BB:6D:12:34:56", DHCP: vale(true), Gateway: []string{"192.168.1.1"},
			DNS: []string{"192.168.1.10", "8.8.8.8"}, Collegamento: "Cavo"},
		Stampanti: []Stampante{
			{Nome: "HP LaserJet M404 Reception", Driver: "HP Universal Printing PCL 6", Porta: "IP_192.168.1.50", IP: "192.168.1.50",
				Predefinita: true, Condivisa: true, Condivisione: "HPReception", Posizione: "Ingresso", Commento: "Toner nuovo"},
			{Nome: `\\SERVER\Kyocera Sala`, Driver: "KX DRIVER for Universal Printing", Porta: `\\SERVER\Kyocera Sala`, Rete: true},
		},
		UnitaRete:    []UnitaRete{{Lettera: "Z:", Percorso: `\\SERVER\Dati`}},
		Condivisioni: []Condivisione{{Nome: "Scansioni", Percorso: `C:\Scansioni`, Descrizione: "Cartella dello scanner"}},
		Programmi: []Programma{
			{Nome: "7-Zip 24.08 (x64)", Versione: "24.08", Editore: "Igor Pavlov", Installato: "20241001", Per: "tutti", Bit: 64},
			{Nome: "AnyDesk", Versione: "ad 8.0.9", Editore: "AnyDesk Software GmbH", Installato: "20240312", Per: "tutti", Bit: 32},
			{Nome: "Contabilità Facile", Versione: "2.1", Editore: "Software Contabilità Srl", Installato: "20240102", Per: "tutti", Bit: 32},
			{Nome: "Microsoft OneDrive", Versione: "24.226.1110.0004", Editore: "Microsoft Corporation", Per: "utente"},
			{Nome: "Supremo", Versione: "4.10", Editore: "Nanosystems S.r.l.", Installato: "20231010", Per: "tutti", Bit: 32},
			{Nome: "TeamViewer Host", Versione: "15.58.4", Editore: "TeamViewer", Installato: "20230901", Per: "tutti", Bit: 64},
		},
		// NinjaRMMAgent è nascosto (componente di sistema) ma si vede qui.
		AccessoRemoto: []string{"AnyDesk", "TeamViewer", "Supremo", "NinjaOne"},
	})
	if got := Chiave(a); got != "uuid:4C4C4544-0042-3510-8051-B4C04F4A3732" {
		t.Errorf("Chiave = %q", got)
	}
}

// Uscita di un PC dove quasi tutto è fallito: restano nome ed errori.
func TestParseMinimo(t *testing.T) {
	a := controlla(t, `{"nome":"PC-01","errori":{"computer":"Accesso negato. ","attivazione":"nessuna risposta in 20 secondi","vuoto":""}}`, &Asset{
		NomeComputer: "PC-01",
		Errori:       map[string]string{"computer": "Accesso negato.", "attivazione": "nessuna risposta in 20 secondi"},
	})
	if Chiave(a) != "" {
		t.Errorf("Chiave = %q, attesa vuota", Chiave(a))
	}
}

// ConvertTo-Json può scrivere un elenco di un elemento come l'elemento
// stesso, anche dentro gli oggetti (il seriale del monitor qui sotto).
func TestParseElencoDiUno(t *testing.T) {
	controlla(t, `{"nome":"PC-02","sessione":"PC-02\\anna",`+
		`"ram":{"slot":"DIMM1","byte":4294967296,"seriale":"AB"},"dischi":{"modello":"WDC WD10EZEX","byte":1000204886016,"tipo":"IDE"},`+
		`"monitor":{"produttore":[83,65,77],"nome":[83,50,52],"seriale":72,"anno":2021},"antivirus":"Windows Defender",`+
		`"rete":{"ip":"192.168.0.5","gateway":"192.168.0.1","dns":"192.168.0.1","mac":"00:11:22:33:44:55","dhcp":false,"media":"Native 802.11"},`+
		`"stampanti":{"nome":"Brother HL-L2350DW","porta":"IP_10.0.0.9"},"porte":{"nome":"IP_10.0.0.9","ip":"10.0.0.9"},`+
		`"condivisioni":{"nome":"Dati","righe":"Path=D:\\Dati"},"unita":{"lettera":"Y:","percorso":"\\\\nas\\foto"},`+
		`"profili":"C:\\Users\\anna","programmi":{"nome":"Mozilla Firefox (x64 it)","versione":"133.0","per":"tutti","bit":64},"attivazione":0}`,
		&Asset{
			Utente:       `PC-02\anna`,
			Profili:      []string{"anna"},
			NomeComputer: "PC-02",
			RAMGB:        4,
			RAM:          []Componente{{Posizione: "DIMM1", Seriale: "AB", GB: 4}},
			Dischi:       []Componente{{Modello: "WDC WD10EZEX", GB: 1000, Tipo: "IDE"}},
			Monitor:      []Componente{{Produttore: "SAM", Modello: "S24", Seriale: "H", Anno: 2021}},
			Attivazione:  "Non attivato",
			Antivirus:    []string{"Windows Defender"},
			Rete: &Rete{IP: []string{"192.168.0.5"}, MAC: "00:11:22:33:44:55", DHCP: vale(false), Gateway: []string{"192.168.0.1"},
				DNS: []string{"192.168.0.1"}, Collegamento: "Wi-Fi"},
			Stampanti:    []Stampante{{Nome: "Brother HL-L2350DW", Porta: "IP_10.0.0.9", IP: "10.0.0.9"}},
			UnitaRete:    []UnitaRete{{Lettera: "Y:", Percorso: `\\nas\foto`}},
			Condivisioni: []Condivisione{{Nome: "Dati", Percorso: `D:\Dati`}},
			Programmi:    []Programma{{Nome: "Mozilla Firefox (x64 it)", Versione: "133.0", Per: "tutti", Bit: 64}},
		})
}

// Valori segnaposto dei produttori: diventano vuoti, e la chiave ripiega sul
// MAC. «Unknown» come produttore resta: è un segnaposto solo nei numeri di serie.
func TestParseSegnaposto(t *testing.T) {
	a := controlla(t, `{"nome":"PC-03","cs":{"produttore":"To be filled by O.E.M.","modello":"System Product Name","sku":"Default string"},`+
		`"uuid":"FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF","bios":{"seriale":"System Serial Number","versione":"","rilascio":""},`+
		`"scheda":{"produttore":"ASUSTeK COMPUTER INC.","modello":"PRIME B450M-A","seriale":"Default string"},`+
		`"ram":[{"slot":"DIMM_A1","produttore":"Unknown","modello":"","seriale":"00000000","byte":8589934592}],`+
		`"dischi":[{"modello":"KINGSTON SA400S37240G","seriale":"   ","tipo":"IDE","byte":240054796800}],`+
		`"monitor":[{"produttore":[65,67,82,0],"nome":[0,0],"codice":[48],"seriale":[48,0],"anno":2018}],`+
		`"rete":{"mac":"10:7B:44:AA:BB:CC","ip":["192.168.1.30"]}}`,
		&Asset{
			NomeComputer: "PC-03",
			SchedaMadre:  &Componente{Produttore: "ASUSTeK COMPUTER INC.", Modello: "PRIME B450M-A"},
			RAMGB:        8,
			RAM:          []Componente{{Posizione: "DIMM_A1", Produttore: "Unknown", GB: 8}},
			Dischi:       []Componente{{Modello: "KINGSTON SA400S37240G", GB: 240, Tipo: "IDE"}},
			Monitor:      []Componente{{Produttore: "ACR", Anno: 2018}},
			Rete:         &Rete{IP: []string{"192.168.1.30"}, MAC: "10:7B:44:AA:BB:CC"},
		})
	if got := Chiave(a); got != "mac:10:7B:44:AA:BB:CC" {
		t.Errorf("Chiave = %q", got)
	}
}

// I segnaposto dei soli numeri di serie diventano vuoti in PC, scheda madre,
// RAM, dischi e monitor; «Unknown» come produttore della RAM resta.
func TestParseNumeroDiSerie(t *testing.T) {
	controlla(t, `{"nome":"PC-09","bios":{"seriale":"Unknown"},"scheda":{"modello":"H610M-E","seriale":"Chassis Serial Number"},`+
		`"ram":[{"produttore":"Unknown","seriale":"unknown"}],"dischi":[{"modello":"WDC WD10EZEX","seriale":" 123456789 "}],`+
		`"monitor":[{"nome":[80,50,52],"seriale":[85,110,107,110,111,119,110,0]}]}`,
		&Asset{
			NomeComputer: "PC-09",
			SchedaMadre:  &Componente{Modello: "H610M-E"},
			RAM:          []Componente{{Produttore: "Unknown"}},
			Dischi:       []Componente{{Modello: "WDC WD10EZEX"}},
			Monitor:      []Componente{{Modello: "P24"}},
		})
}

// null dappertutto, anche negli elementi degli elenchi: niente panico, dati
// vuoti. La rete c'è ma non si sa se usa il DHCP.
func TestParseNull(t *testing.T) {
	controlla(t, `{"nome":"PC-04","sessione":null,"cs":null,"uuid":null,"bios":{"seriale":null,"versione":null,"rilascio":null},`+
		`"scheda":null,"cpu":null,"ram":null,"dischi":[null],"monitor":[{"produttore":null,"nome":null,"codice":null,"seriale":null,"anno":null}],`+
		`"so":null,"versione":null,"ubr":null,"antivirus":[null,""],"rete":{"ip":null,"mac":null,"dhcp":null,"gateway":null,"dns":null,"media":null},`+
		`"stampanti":[null],"porte":null,"condivisioni":[{"nome":null,"righe":null}],"unita":[null],"profili":[null],`+
		`"programmi":[null],"attivazione":null,"errori":null}`,
		&Asset{NomeComputer: "PC-04", Rete: &Rete{}})
}

// Un oggetto al posto di un testo, o un testo al posto di un oggetto: quel
// dato resta vuoto (la rete vuota, come con tutti i campi a null), il resto
// si tiene.
func TestParseTipoSbagliato(t *testing.T) {
	controlla(t, `{"nome":"PC-08","cs":"rotto","rete":[1],"errori":"no","cpu":{"x":1},"ram":[{"byte":1073741824},"rotto"]}`,
		&Asset{NomeComputer: "PC-08", RAMGB: 1, RAM: []Componente{{GB: 1}}, Rete: &Rete{}})
}

// Numeri e valori logici scritti come testo, testi scritti come numeri.
func TestParseNumeriComeTesto(t *testing.T) {
	controlla(t, `{"nome":"PC-05","cs":{"inDominio":"True","sku":1234},"so":{"nome":"Microsoft Windows 10 Pro","build":19045},"ubr":"5247",`+
		`"ram":[{"byte":"17179869184"}],"dischi":[{"modello":"ST1000DM010","byte":"1000204886016"}],"monitor":[{"nome":["72","80"],"anno":"2017"}],`+
		`"stampanti":[{"nome":"Epson ET-2810","predefinita":1,"condivisa":"true","rete":"False"}],`+
		`"programmi":[{"nome":"Chrome Remote Desktop Host","bit":"64","sistema":"0"}],"attivazione":["1"]}`,
		&Asset{
			NomeComputer:  "PC-05",
			InDominio:     true,
			SKU:           "1234",
			RAMGB:         16,
			RAM:           []Componente{{GB: 16}},
			Dischi:        []Componente{{Modello: "ST1000DM010", GB: 1000}},
			Monitor:       []Componente{{Modello: "HP", Anno: 2017}},
			Sistema:       "Windows 10 Pro (build 19045.5247)",
			Attivazione:   "Attivato",
			Stampanti:     []Stampante{{Nome: "Epson ET-2810", Predefinita: true, Condivisa: true}},
			Programmi:     []Programma{{Nome: "Chrome Remote Desktop Host", Bit: 64}},
			AccessoRemoto: []string{"Chrome Remote Desktop"},
		})
}

// Cartelle condivise lette dal registro: righe Chiave=valore, solo Type 0.
func TestParseCondivisioniDalRegistro(t *testing.T) {
	controlla(t, `{"nome":"PC-06","condivisioni":[`+
		`{"nome":"Dati","righe":["CSCFlags=0","MaxUses=4294967295","Path=D:\\Dati","Permissions=0","Remark=Archivio comune","ShareName=Dati","Type=0"]},`+
		`{"nome":"Coda","righe":["Path=","Type=1"]},{"nome":"Vecchia","righe":["Path=E:\\Vecchia"]}]}`,
		&Asset{NomeComputer: "PC-06", Condivisioni: []Condivisione{
			{Nome: "Dati", Percorso: `D:\Dati`, Descrizione: "Archivio comune"},
			{Nome: "Vecchia", Percorso: `E:\Vecchia`},
		}})
}

func TestParseAccessoRemoto(t *testing.T) {
	nomi := []string{"AnyDesk", "TeamViewer 15", "TeamViewer Host", "RustDesk", "Chrome Remote Desktop Host", "Splashtop Streamer",
		"UltraVNC", "TightVNC", "VNC Server 7.0.1", "LogMeIn", "ScreenConnect Client (1a2b3c)", "ConnectWise Control Client",
		"GoTo Resolve", "Supremo", "Ammyy Admin", "NoMachine", "Parsec", "Zoho Assist - Unattended Agent", "RemotePC",
		"DWAgent", "Mesh Agent", "AteraAgent", "NinjaRMMAgent", "Datto RMM",
		// Questi no.
		"Google Chrome", "VNC Viewer 7.0.1", "Microsoft Remote Desktop", "Notepad++", "Lateral Thinking", "Parsecure"}
	var p []map[string]string
	for _, n := range nomi {
		p = append(p, map[string]string{"nome": n})
	}
	js, _ := json.Marshal(map[string]any{"nome": "PC-07", "programmi": p})
	a, err := Parse(js)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"AnyDesk", "TeamViewer", "RustDesk", "Chrome Remote Desktop", "Splashtop", "UltraVNC", "TightVNC", "RealVNC",
		"LogMeIn", "ScreenConnect", "GoTo", "Supremo", "Ammyy", "NoMachine", "Parsec", "Zoho Assist", "RemotePC", "DWService",
		"MeshCentral", "Atera", "NinjaOne", "Datto"}
	if !reflect.DeepEqual(a.AccessoRemoto, want) {
		t.Errorf("AccessoRemoto = %q\natteso %q", a.AccessoRemoto, want)
	}
	if len(a.Programmi) != len(nomi) {
		t.Errorf("programmi: %d, attesi %d", len(a.Programmi), len(nomi))
	}
}

func TestAttivazione(t *testing.T) {
	casi := []struct {
		stati lista[numero]
		want  string
	}{
		{nil, ""},
		{lista[numero]{}, "Nessuna licenza di Windows trovata"},
		{lista[numero]{5, 1}, "Attivato"},
		{lista[numero]{0}, "Non attivato"},
		{lista[numero]{3}, "Da riattivare: hardware cambiato"},
		{lista[numero]{9}, "Stato sconosciuto (9)"},
	}
	for _, c := range casi {
		if got := attivazione(c.stati); got != c.want {
			t.Errorf("attivazione(%v) = %q, atteso %q", c.stati, got, c.want)
		}
	}
}

// Uscite che non sono un oggetto JSON con il nome del computer: errore.
func TestParseNonValido(t *testing.T) {
	for _, s := range []string{"", "   \r\n", "garbage", "Errore: accesso negato.", "{", `{"nome":`, `{"nome":"PC"`,
		"<html>{</html>", "[1,2]", `{"altro":1}`, `{"nome":["x"]}`, `{"nome":"  "}`, `{"nome":null}`} {
		if a, err := Parse([]byte(s)); err == nil {
			t.Errorf("Parse(%q) = %+v, atteso errore", s, a)
		} else if strings.Contains(err.Error(), "panic") {
			t.Errorf("Parse(%q): %v", s, err)
		}
	}
}
