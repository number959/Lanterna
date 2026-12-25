# Waveshare ESP32-C5-Touch-LCD-3.5: che cosa serve sapere per scrivere il programma senza la scheda

Ricerca del 25 dicembre 2026. Prima le conclusioni, poi i fatti con le fonti, poi i limiti, poi quello che non si è potuto verificare.

Come leggerlo:

- Le frasi tra « » sono copiate dalla fonte, nella sua lingua, con l'indirizzo della pagina.
- **[SUPPONGO]** segna quello che ho dedotto io e che va controllato.
- **[PROVATO]** segna quello che ho fatto davvero, qui, senza la scheda.
- Tutto il resto ha una fonte accanto.

---

## 1. Conclusioni

1. **Il programma si può cominciare subito, ma manca una parte dei numeri dei piedini.** Le pagine ufficiali dicono solo: schermo CS = GPIO8, I2C = GPIO27 e GPIO26, tasto BOOT = GPIO28, espansore all'indirizzo 0x24, tasto PWR = EXIO6. Tutto il resto (clock e dati dello schermo, DC, scheda SD, audio, interruzione del touch, linee di reset sull'espansore) sta nello schema elettrico e negli esempi, che Waveshare tiene su GitHub: qui GitHub è vietato e non li ho aperti. **È l'unica cosa che blocca davvero.** Serve il permesso di aprire quel repository, oppure qualcuno che scarichi lo schema e gli esempi.
2. **Nel frattempo tutti i piedini vanno in un solo file di configurazione**, così quando arrivano i numeri giusti si cambia un punto solo.
3. **Ambiente: ESP-IDF 5.5.4**, la versione con cui Waveshare ha compilato i suoi esempi. Il minimo per questo chip è la 5.5.2. La 5.5.7 è molto più leggera da scaricare, ma è del 16/12/2026: con la regola dei 14 giorni si può usare dal 30/12/2026. La 6.1.1 è la versione stabile di oggi, ma Waveshare non dice di averla provata.
4. **Il driver dello schermo nel registro di Espressif non dichiara l'ESP32-C5** e il gestore dei componenti lo scarta. Rimedio: copiarlo nel progetto (la licenza Apache 2.0 lo permette) e togliere l'elenco dei chip.
5. **Schermo**: ST7796, 320 × 480 in verticale, 16 bit per pixel (RGB565), SPI a 60 MHz. Un fotogramma intero impiega circa 41 ms: si ridisegnano solo le zone che cambiano. Colori invertiti, ordine BGR e specchio orizzontale sono l'ipotesi di partenza, presa da una scheda sorella.
6. **Ascolto del Wi-Fi: si può fare senza trasmettere niente.** Modalità promiscua con il filtro sui soli frame di gestione (beacon e deauth arrivano con potenza, canale e rumore di fondo) e scansione passiva. Limite: nelle reti con PMF, sempre attivo con il WPA3, il motivo di un deauth diretto a un solo dispositivo è cifrato. La radio è una sola: un canale alla volta, mai 2,4 e 5 GHz insieme.
7. **Paese**: il valore di partenza è «01» e copre solo i canali 1-11, 36-48 e 52-64. Va impostato IT, che arriva a 1-13, 36-64, 100-140 e 149-173. Sui canali DFS la scheda cerca le reti solo ascoltando. Un giro completo in ascolto dura circa 14 secondi (39 canali).
8. **USB**: il PC con Windows 10 o 11 vede la scheda come porta COM (VID 303A, PID 1001) con il driver usbser.sys, già dentro Windows. Attenzione alla privacy: il numero di serie USB è l'indirizzo MAC della scheda.
9. **Prima scrittura**: tenere premuto BOOT, dare un colpo a RESET, lasciare BOOT. Prima di scrivere conviene copiare tutta la memoria della scheda (32 MB). Per tornare al programma di fabbrica si scrive un solo file all'indirizzo 0x0, dal sito WaveHub o con esptool.
10. **Prove senza scheda**: QEMU di Espressif non ha l'ESP32-C5 (tra i chip RISC-V solo l'ESP32-C3). Le pagine si disegnano e si provano sul PC con LVGL: l'ho fatto, in 320 × 480 e RGB565, con tocco simulato e foto della schermata.
11. **Tester dei cavi**: liberi GPIO0, GPIO1 (che misura anche tensioni) e GPIO9, più 8 linee lente dell'espansore (E8-E15), proprio quante i fili di un cavo RJ45. Lavorano a 3,3 V: mai su porte accese o con alimentazione PoE.
12. **Batteria**: 500 mAh, solo in alcune versioni. Stimo da un'ora e mezza a due ore e mezza con schermo acceso e ascolto continuo. È una stima: Waveshare non pubblica consumi.

---

## 2. Fatti con le fonti

### 2.1 La scheda in una tabella

Fonte principale: <https://docs.waveshare.com/ESP32-C5-Touch-LCD-3.5> (da qui in poi "pagina principale").

| Parte | Che cosa c'è | Collegamento noto | Collegamento ignoto |
|---|---|---|---|
| Modulo | ESP32-C5-WROOM-1U-N32R8, RISC-V a 240 MHz, 384 KB SRAM, 8 MB PSRAM, 32 MB flash | | |
| Schermo | IPS 3,5", 320 × 480, ST7796, SPI | CS = GPIO8 | clock, dati, DC; linea di reset sull'espansore |
| Touch | FT6336, I2C | bus GPIO27/GPIO26, indirizzo 0x38 | interruzione; linea di reset sull'espansore |
| Luce dello schermo | PWM dell'espansore | I2C 0x24 | se il valore alto accende o spegne |
| Audio | ES8311, amplificatore NS4150B, microfono, altoparlante | I2C 0x18 | I2S; linea che accende l'amplificatore |
| Alimentazione | AXP2101 | I2C 0x34 | uso di ogni uscita di tensione |
| Movimento | QMI8658 | I2C 0x6B **[SUPPONGO]** | interruzione |
| Orologio | PCF85063 | I2C 0x51 | interruzione |
| Temperatura e umidità | SHTC3 | I2C 0x70 | |
| Scheda SD (TF) | consigliata fino a 64 GB, FAT32 | stesso SPI dello schermo | CS |
| Tasti | BOOT, PWR, RESET | BOOT = GPIO28 basso; PWR = EXIO6 alto | |
| LED | alimentazione e carica | | se il programma li può comandare |
| USB-C | seriale e JTAG del chip | GPIO13 (D-), GPIO14 (D+) | |
| Antenna | connettore IPEX 1, antenna doppia banda inclusa | | |
| Telecamera | connettore per BF3901 | | tutti i piedini |
| Connettori | 2 × 16 femmina passo 2,54 mm; batteria e altoparlante MX1.25 a 2 poli | vedi 2.2 | |

Frasi copiate dalla pagina principale:

- «Utilizes the ESP32-C5-WROOM-1U series module, equipped with a RISC-V 32-bit processor running at up to 240 MHz.»
- «Integrated 384 KB SRAM, 320 KB ROM, 8 MB PSRAM, and 32 MB Flash»
- «Onboard 3.5inch capacitive touch IPS screen with a resolution of 320 × 480, supporting 262K color display.»
- «Built-in ST7796 display driver chip and FT6336 capacitive touch chip, communicating via SPI and I2C interfaces respectively.»
- «Onboard QMI8658 six-axis sensor, PCF85063 RTC chip, SHTC3 temperature and humidity sensor, and TF card slot, etc.»
- «Onboard ES8311 audio codec chip, NS4150B amplifier chip, microphone, and speaker»
- «AXP2101 Highly integrated power management chip»
- «IPEX Gen 1 antenna connector for connecting the included FPC dual-band Wi-Fi antenna»
- «PWR button controls power on/off, supports custom functions»
- «Exposes UART, I2C, and some I/O interfaces; integrated full‑speed USB serial port.»

La sigla completa del modulo (N32R8) la dà CNX Software il 30/09/2026 (fonte secondaria): <https://www.cnx-software.com/2026/09/30/esp32-c5-devkit-features-3-5-inch-touch-lcd-optional-camera-and-battery/>.

Quattro versioni in vendita: 35416 (senza batteria), 35417 (con batteria), 35418 (con telecamera, senza batteria), 35419 (con telecamera e batteria). **Va chiesto quale è stata ordinata**: cambiano batteria e telecamera.

**Il bus I2C.** Per la nostra scheda Waveshare scrive solo la coppia "GPIO27/GPIO26". **[SUPPONGO]** dati (SDA) = GPIO27 e clock (SCL) = GPIO26, come sulle sorelle da 1,54 e 2,73 pollici: «This product shares a single I2C bus: SDA GPIO27, SCL GPIO26.» (<https://docs.waveshare.com/ESP32-C5-LCD-2.73/ESP-IDF>). Se l'espansore non risponde a 0x24, la prima prova è scambiare i due.

Indirizzi I2C, da dove vengono:

- 0x24: pagina Arduino della nostra scheda, <https://docs.waveshare.com/ESP32-C5-Touch-LCD-3.5/Arduino>: «If IO extension not found at 0x24 is output, check the development board power supply and the I2C configuration corresponding to GPIO27/GPIO26.»
- 0x38 (touch): driver FT6x36 di Espressif e di terzi, per esempio <https://components.espressif.com/components/lambage/esp_lcd_touch_ft6336u>.
- 0x34 (AXP2101): scheda tecnica, <https://files.waveshare.com/wiki/common/X-power-AXP2101_SWcharge_V1.0.pdf>: «performs as a TWSI slave device with default address 0x68/0x69» (sono gli indirizzi a 8 bit di 0x34).
- 0x18 (ES8311): scheda tecnica, <https://files.waveshare.com/wiki/common/ES8311.DS.pdf>: «The chip address must be 0011 00x» (0x18, oppure 0x19 se il piedino CE è alto).
- 0x6B, 0x51 e 0x70: pagina della scheda sorella da 2,73 pollici con gli stessi chip, <https://docs.waveshare.com/ESP32-C5-LCD-2.73/FAQ>. L'orologio e il sensore di temperatura hanno un indirizzo solo; il QMI8658 può averne due (0x6A o 0x6B), quindi il suo è una supposizione.

Un espansore I2C esterno per il tester dei cavi deve avere un indirizzo diverso da tutti questi, 0x24 compreso.

### 2.2 Piedini: quelli liberi e quelli che mancano

**Connettore esterno**, letto sull'etichetta nella foto ufficiale, che mostra la versione con telecamera (<https://docs.waveshare.com/assets/images/C5-3.5-Size-0c5c5cd0a8e0d9db8a4d1025abb90cbf.webp>):

| | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Fila sopra | 5V | G | SWD | NC | NC | NC | NC | 0 | 1 | 9 | 28 | ADC | SCL | SDA | G | 3V3 |
| Fila sotto | BAT | G | E8 | E9 | E10 | E11 | E12 | E13 | E14 | E15 | RST | PWR | TX | RX | G | 3V3 |

- **Liberi, collegati al chip**: GPIO0, GPIO1, GPIO9. La scheda tecnica del chip li mette tra quelli senza vincoli: «GPIO pins can be freely used without restrictions.» (<https://documentation.espressif.com/esp32-c5_datasheet_en.pdf>, versione 1.5 del 3/9/2026). Di questi solo GPIO1 misura tensioni (ADC1, canale 0). GPIO9 ha anche un comparatore.
- **Da non usare come liberi**: GPIO28 è il tasto BOOT. Se un circuito esterno lo tiene basso all'accensione, la scheda non parte: «The ESP32-C5 will enter the serial bootloader when GPIO28 is held low on reset.» (<https://docs.espressif.com/projects/esptool/en/latest/esp32c5/advanced-topics/boot-mode-selection.html>)
- **Lenti, passano dall'espansore via I2C**: E8-E15 e ADC. L'esempio ufficiale usa proprio queste otto linee: «toggles the output level of EXIO8-EXIO15 every 1 second. EXIO0-EXIO7 do not participate in this test.» (<https://docs.waveshare.com/ESP32-C5-Touch-LCD-3.5/ESP-IDF>). Le altre non si toccano: EXIO6 è il tasto PWR, e tra le rimanenti **[SUPPONGO]** ci sono i reset di schermo e touch e l'accensione dell'amplificatore.
- **Da lasciare staccato**: SWD. **[SUPPONGO]** è la linea con cui Waveshare programma l'espansore: toccarla potrebbe rovinarne il programma, che non è pubblicato.
- **Condivisi**: SCL e SDA (tutti i chip della scheda), TX e RX (GPIO11 e GPIO12, la seconda seriale: «GPIO11, GPIO12 : UART0 interface.», stessa scheda tecnica).
- **Limiti elettrici**: 3,3 V. Un'uscita dà circa 40 mA e ne assorbe circa 28 (valori tipici della scheda tecnica).

**Per esclusione**: il modulo porta fuori 21 GPIO (0-14 e 23-28). Tolti quelli noti (0, 1, 8, 9, 11, 12, 13, 14, 26, 27, 28) ne restano dieci: 2, 3, 4, 5, 6, 7, 10, 23, 24, 25. Lì devono stare SPI, DC, scheda SD, audio I2S, interruzione del touch e telecamera.

**[SUPPONGO]** clock = GPIO6 e dati = GPIO7, per due motivi indipendenti:

- sono i piedini veloci dell'SPI di questo chip, e sopra i 40 MHz contano: «When an SPI Host is set to 40 MHz or lower frequencies, routing SPI pins via the GPIO matrix will behave the same compared to routing them via IOMUX.» (<https://docs.espressif.com/projects/esp-idf/en/v5.5.4/esp32c5/api-reference/peripherals/spi_master.html>);
- la scheda sorella da 2,73 pollici, che ha lo stesso CS (GPIO8) e lo stesso I2C (GPIO27/26), li usa così: «SCLK GPIO6, MOSI GPIO7, MISO GPIO5, DC GPIO4, CS GPIO8» (<https://docs.waveshare.com/ESP32-C5-LCD-2.73/ESP-IDF>).

DC = GPIO4 e MISO = GPIO5 sono più deboli: vengono solo dalla sorella. Il CS della scheda SD di sicuro è diverso (la sorella usa GPIO9, che qui è sul connettore). Le altre sorelle con ESP32-C5 (1,54 e 2,8 pollici) hanno piedini tutti diversi: **non si copiano a occhi chiusi**.

**[SUPPONGO]** nella versione con telecamera qualcuno dei piedini "liberi" potrebbe servire alla telecamera, perché dieci piedini sono pochi per tutto il resto. Da controllare sullo schema prima di progettare il tester dei cavi.

### 2.3 Schermo, touch e luce

- Velocità e colori: «The LCD uses a 60 MHz SPI clock and RGB565 pixel format. LCD reset, touch reset, and backlight PWM are controlled by the I/O expander chip.» (pagina Arduino)
- Orientamento: «The desktop uses a 320 × 480 portrait screen» (<https://docs.waveshare.com/ESP32-C5-Touch-LCD-3.5/Instructions-For-Use>)
- Luce: «The BSP's backlight interface uses a 0%-100% brightness parameter, and the example calls bsp_display_backlight_on() to turn on the backlight.» (pagina ESP-IDF)
- Schermo e scheda SD sono sullo stesso SPI: «The example first sets the LCD chip select pin GPIO8 to high level to prevent the LCD from interfering with the TF card that shares the SPI bus.» (pagina ESP-IDF)
- La scheda tecnica dell'ST7796S garantisce in scrittura un ciclo minimo di 66 ns, cioè circa 15 MHz (<https://files.waveshare.com/wiki/common/ST7796S_Datasheet.pdf>). Waveshare lavora a 60 MHz, quattro volte sopra: funziona, ma se compaiono righe o colori sbagliati la prima cosa da fare è scendere a 40 MHz.
- Tempi, calcolati da me: 320 × 480 × 16 bit = 2.457.600 bit, cioè 41 ms a 60 MHz (al massimo 24 schermate intere al secondo) e 61 ms a 40 MHz.

**Comandi di avvio.** Il driver di Espressif `esp_lcd_st7796` 1.5.0 manda, dopo il reset: `11` e 100 ms di attesa; `36` (orientamento); `3A 05` (RGB565); `F0 C3`; `F0 96`; `B4 01`; `B7 C6`; `E8 40 8A 00 00 29 19 A5 33`; `C1 06`; `C2 A7`; `C5 18`; `E0 F0 09 0B 06 04 15 2F 54 42 3C 17 14 18 1B`; `E1 F0 09 0B 06 04 03 2D 43 42 3B 16 14 17 1B`; `F0 3C`; `F0 69`; infine `29`. (<https://components.espressif.com/components/espressif/esp_lcd_st7796>)

**Colori e verso.** Waveshare vende uno schermo uguale (ST7796, 3,5 pollici, 320 × 480, SPI) su un'altra scheda e ne pubblica il driver, <https://components.espressif.com/components/waveshare/esp32_p4_wifi6_touch_lcd_3_5> 2.0.3: stessi comandi di avvio, modo SPI 3, ordine BGR, «esp_lcd_panel_invert_color(panel_handle, true)», «esp_lcd_panel_mirror(panel_handle, true, false)», byte scambiati, touch con `esp_lcd_touch_ft5x06`. **[SUPPONGO]** che valga anche qui: è il punto di partenza, e la prima prova sulla scheda dirà se è giusto.

**L'espansore.** È un piccolo microcontrollore già programmato da Waveshare. Quello che sa fare è scritto nel driver `custom_io_expander_ch32v003` 2.0.0 (<https://components.espressif.com/components/waveshare/custom_io_expander_ch32v003>): indirizzo 0x24, registri 0x02 direzione, 0x03 uscite, 0x04 ingressi, 0x05 PWM (0-255), 0x06 ADC. Quel driver però ha **8 linee e la nostra scheda ne ha 16**: i registri delle altre otto non sono pubblicati nel registro. Non si può usare così com'è.

### 2.4 Audio, batteria, tasti

- ES8311 e amplificatore NS4150B: c'è un componente di Espressif per il primo (`es8311` 1.0.0~1, Apache 2.0, solo ESP-IDF sotto la 6.0; in alternativa `esp_codec_dev`). I piedini I2S e la linea che accende l'amplificatore non sono documentati fuori dallo schema. Sulle sorelle 1,54 e 2,8 l'amplificatore si accende con EXIO3: **[SUPPONGO]** qualcosa di simile, da verificare.
- Batteria: la variante con batteria ha «OPTIONAL 3.7V 500mA Lithium Batt x1» (<https://www.waveshare.com/esp32-c5-touch-lcd-3.5.htm>; intende 500 mAh).
- Carica, dall'esempio ufficiale: «Constant current charging current: 400 mA» e «Charging cutoff voltage: 4.2 V», con l'avviso: «Before modifying the AXP2101 charging current or cutoff voltage, you must confirm that the battery specifications and hardware charging design allow that parameter.» (pagina ESP-IDF)
- Tasti: «EXIO6 is an expander chip pin, not GPIO6 of the ESP32-C5.» e «Use a short press when testing PWR to avoid triggering the long-press power off.» (pagina Instructions-For-Use)
- Nella foto ufficiale dell'esempio AXP2101 la batteria risulta al 30% con 4,148 V mentre è in carica: la percentuale del chip va presa con cautela finché non la si prova.

### 2.5 Ambiente: ESP-IDF, chip, componenti

- «The 7 ESP-IDF examples on this page have been compiled successfully with ESP-IDF v5.5.4, with the target chip being esp32c5. When using other ESP-IDF versions, component dependencies and interfaces may be inconsistent.» (pagina ESP-IDF)
- Versioni di oggi secondo Espressif: v6.1.1, v6.0.3, v5.5.7, v5.4.5, v5.3.6 (<https://dl.espressif.com/dl/esp-idf/idf_versions.txt>). «If starting a new project, use the latest stable release.» (<https://docs.espressif.com/projects/esp-idf/en/stable/esp32c5/versions.html>)
- La serie 5.5 riceve correzioni fino al 21 gennaio 2028 (<https://dl.espressif.com/dl/esp-idf/support-periods.svg>).
- **Revisioni del chip**: v0.0, v0.1, v1.0, v1.2. La v1.0 è «Supported since ESP-IDF v5.5.2.»; per la v1.2 serve almeno la 5.5.2 (file `COMPATIBILITY.md` dentro lo zip ufficiale 6.1.1). Si riconosce dall'etichetta del modulo: riga "Specification Identifier", MC = v1.0, MD = v1.2 (<https://docs.espressif.com/projects/esp-chip-errata/en/latest/esp32c5/01-chip-identification/index.html>). La stampa anche esptool quando si collega.

**Componenti utili** (<https://components.espressif.com>, letti il 25/12/2026):

| Componente | Versione | Data | Licenza | Note |
|---|---|---|---|---|
| lvgl/lvgl | 9.5.0 | 18/02/2026 | MIT | la 9.6.1 è del 16/12/2026: per la regola dei 14 giorni dal 30/12 |
| espressif/esp_lvgl_port | 2.9.3 | 08/12/2026 | Apache 2.0 | ESP-IDF 5.2 o più; gestisce anche lo scambio dei byte |
| espressif/esp_lcd_st7796 | 1.5.0 | 06/10/2026 | Apache 2.0 | **non dichiara esp32c5** |
| espressif/esp_lcd_touch | 1.2.1 | 10/12/2025 | Apache 2.0 | |
| espressif/esp_lcd_touch_ft5x06 | 1.1.1 | 12/08/2026 | Apache 2.0 | è quello che Waveshare usa con l'FT6336 |
| espressif/es8311 | 1.0.0~1 | 08/08/2024 | Apache 2.0 | ESP-IDF sotto la 6.0 |
| kevincoooool/pmic_axp2101 | 1.1.2 | 17/08/2026 | Apache 2.0 | di terzi |
| cube32esp/xpowerslib | 0.3.3 | 26/04/2026 | MIT | di terzi |
| waveshare/pcf85063a | 2.1.0 | 15/09/2026 | Apache 2.0 | |
| joltwallet/littlefs | 1.23.4 | 01/12/2026 | MIT | per le pagine web nella memoria |

- `esp_lvgl_adapter` 0.8.0~1 vuole ESP-IDF 5.5.5 o più: con la 5.5.4 non va.
- Il driver ST7796 dichiara solo `esp32, esp32s2, esp32s3, esp32p4, esp32c3`. La regola del gestore dei componenti: «A list of targets that the component supports. This field is optional and can be omitted if the component is compatible with all targets.» (<https://docs.espressif.com/projects/idf-component-manager/en/latest/reference/manifest_file.html>). Ho letto anche il codice del gestore (2.4.8): le versioni con un elenco che non contiene il chip vengono saltate.
- Nel registro **non c'è** un pacchetto Waveshare per la nostra scheda. Gli esempi ne usano uno di nome `esp32_c5_touch_lcd_3_5` (si legge nella foto dell'esempio 05), ma sta solo nel loro repository.

### 2.6 Che cosa scaricare per compilare su Linux x86_64

Lo specchio di Espressif: «When the install process is downloading a tool from github.com, the URL will be rewritten to use this server instead.» Si attiva con «export IDF_GITHUB_ASSETS="dl.espressif.com/github_assets"» (<https://docs.espressif.com/projects/esp-idf/en/v5.5.4/esp32c5/get-started/linux-macos-setup.html>, <https://docs.espressif.com/projects/esp-idf/en/v5.5.4/esp32c5/api-guides/tools/idf-tools.html>).

Il pacchetto: `https://dl.espressif.com/github_assets/espressif/esp-idf/releases/download/vX/esp-idf-vX.zip`. Le misure vengono dal server e dai file `tools.json` dentro gli zip.

| | 5.5.4 | 5.5.7 | 6.1.1 |
|---|---|---|---|
| Data dello zip | 27/03/2026 | 16/12/2026 | 16/11/2026 |
| Zip di ESP-IDF | 1829 MB | 285 MB | 328 MB |
| Aperto | 2190 MB (464 senza `.git`) | 642 MB (480) | 720 MB (532) |
| Compilatore RISC-V, scaricato | 292 MB | 98 MB | 394 MB |
| Compilatore RISC-V, aperto | 2143 MB | 672 MB | 2898 MB |
| Altri strumenti, scaricati | 43 MB | 51 MB | 68 MB |
| **Totale strumenti da scaricare** | **335 MB** | **149 MB** | **462 MB** |

- Comando: `./install.sh esp32c5`. Installa compilatore `riscv32-esp-elf`, debugger `riscv32-esp-elf-gdb`, `openocd-esp32`, `esp-rom-elfs` (nella 6.1.1 anche `esp-clangd`). Non servono i compilatori Xtensa.
- Prima, dal sistema: «git wget flex bison gperf python3 python3-pip python3-venv cmake ninja-build ccache libffi-dev libssl-dev dfu-util libusb-1.0-0».
- Dal registro di Python: esptool, idf-component-manager e gli altri moduli, con le versioni fissate da `https://dl.espressif.com/dl/esp-idf/espidf.constraints.v5.5.txt` (esptool 4.14 con ESP-IDF 5.5; 5.3 o più con la 6.1).
- Trucco misurato: nella 5.5.4 il peso è quasi tutto la cronologia `.git` (1707 MB su 1829). Il server accetta letture a pezzi, quindi si può scaricare solo il resto: **114 MB**. **[SUPPONGO]** che la compilazione funzioni anche senza `.git`; non l'ho provato.
- Pacchetti già pronti, tutto compreso, per lavorare senza rete: <https://dl.espressif.com/dl/eim/>. Linux: 5.5.6 2438 MB, 5.5.7 2287 MB, 6.1.1 2564 MB. Windows: 3310, 2754 e 3588 MB.
- In questo ambiente cloud restano circa 5 GB liberi: ci sta comoda solo la 5.5.7. Sul PC dove si sviluppa Polaris lo spazio non è un problema.

### 2.7 Wi-Fi: ascolto e scansione

Guida: <https://docs.espressif.com/projects/esp-idf/en/v5.5.4/esp32c5/api-guides/wifi.html>. Funzioni: <https://docs.espressif.com/projects/esp-idf/en/v5.5.4/esp32c5/api-reference/network/esp_wifi.html>. Ho cercato le frasi citate in questa parte anche nella guida, nelle funzioni e nei file della 6.1.1: ci sono tutte.

**Ascolto (modalità promiscua)**

- «The Wi-Fi sniffer mode can be enabled in the Wi-Fi mode of WIFI_MODE_NULL», anche senza essere collegati a una rete.
- Solo frame di gestione: `WIFI_PROMIS_FILTER_MASK_MGMT`, «Filter the packets with type of WIFI_PKT_MGMT».
- Che cosa arriva: per ogni frame l'intestazione 802.11 e tutto il contenuto, più i dati della radio. Per l'ESP32-C5 i campi sono (dai file di ESP-IDF, uguali in 5.5.4, 5.5.7 e 6.1.1): `rssi` potenza in dBm, `noise_floor` rumore di fondo, `channel` canale, `second` canale secondario, `timestamp` in microsecondi, `rate`, `cur_bb_format` (tipo di trasmissione), `sig_len` «the length of the reception MPDU», `dump_len` «the length of the reception MPDU excluding the FCS», `rx_state` «reception state, 0: successful, others: failure».
- Beacon e deauth hanno lo stesso tipo (gestione): è il nostro programma a distinguerli dal primo byte, sottotipo 8 per i beacon e 12 per i deauth, e a leggere il codice del motivo nei deauth.
- **Reti con PMF** (obbligatorio con il WPA3): «PMF provides protection against these attacks by encrypting unicast management frames and providing integrity checks for broadcast management frames.» (<https://docs.espressif.com/projects/esp-idf/en/v5.5.4/esp32c5/api-guides/wifi-security.html>). Quindi un deauth diretto a un solo dispositivo arriva cifrato: se ne conosce il tipo ma non il motivo. **[SUPPONGO]** che gli indirizzi restino leggibili, perché nello standard 802.11 l'intestazione non si cifra; non l'ho provato.
- Il lavoro pesante va fuori dalla funzione di ricezione: «The callback will be called directly in the Wi-Fi driver task».
- L'ascolto rallenta la connessione: «Please note that the sniffer has a great impact on the throughput of the station or AP Wi-Fi connection.»
- Esempi ufficiali che dichiarano l'ESP32-C5: `examples/network/simple_sniffer` e `examples/wifi/scan`.

**Scansione normale (`esp_wifi_scan_start`)**

- Vuole la modalità stazione, anche senza collegarsi: «is supported only in station or station/AP mode».
- Attiva se non si dice altro: «Scan by sending a probe request. The default scan is an active scan.»
- Passiva, senza trasmettere: «No probe request is sent out. Just switch to the specific channel and wait for a beacon.»
- Tempi per canale se non si dice altro: «scan_time.active.max:120 milliseconds, scan_time.passive:360 milliseconds».
- Dati di ogni rete (`wifi_ap_record_t`): indirizzo dell'access point, nome, canale primario e secondario, potenza, tipo di protezione e cifratura, antenna, generazioni supportate (802.11 b, g, n, ac, ax), WPS, FTM, paese, dati Wi-Fi 6, larghezza di banda.
- Reti nascoste: «If an AP with a hidden SSID is on a passive scan channel, scanning may not discover that AP.»

**Bande**

- «WIFI_BAND_MODE_AUTO does not mean simultaneous dual-band support; it only allows automatic band selection.»
- `esp_wifi_set_band_mode` sceglie solo 2,4, solo 5 o automatico. Per spostarsi di canale basta `esp_wifi_set_channel`.

**Italia e DFS**

- «The default country is "01" (world safe mode) and ieee80211d_enabled is TRUE.» Va chiamata `esp_wifi_set_country_code("IT", ...)`. L'impostazione resta nella memoria: «The country configuration is stored into flash.»
- Regole dentro ESP-IDF per l'Italia (file `components/esp_wifi/regulatory`):

| Canali | Potenza massima | DFS |
|---|---|---|
| 1-13 | 20 dBm | no |
| 36-48 | 23 dBm | no |
| 52-64 | 20 dBm | sì |
| 100-140 | 26 dBm | sì |
| 149-173 | 13 dBm | no |

- «ESP32-C5 supports DFS channels in the 5 GHz band, but only supports passive radar detection.»
- «During scanning, the device can listen to DFS channels, detect access points (APs) operating on DFS channels, and connect to them.»
- In automatico: «5 GHz band: active scanning on non-DFS channels, passive scanning on DFS channels». Polaris non deve trasmettere niente di suo, quindi va chiesta sempre la scansione passiva.
- Calcolo mio: 13 canali a 2,4 GHz + 26 a 5 GHz = 39. A 360 ms l'uno sono 14 secondi, a 120 ms circa 5.

### 2.8 USB, prima scrittura e ritorno al programma di fabbrica

**Come la vede il PC**

- «The ESP32-C5-Touch-LCD-3.5 uses the native USB function of the ESP32-C5.» (<https://docs.waveshare.com/ESP32-C5-Touch-LCD-3.5/FAQ>). È la porta seriale e JTAG dentro il chip, a 12 Mbps.
- VID 0x303A, PID 0x1001. «the Serial is set to the device MAC address. Each device has a unique MAC address, leading to different COM port numbers by default with incremental assignment.» (<https://docs.espressif.com/projects/esp-iot-solution/en/latest/usb/usb_overview/usb_device_const_COM.html>). Il numero di serie USB quindi non va mai nei rapporti di Polaris.
- Driver: «If your device belongs to the communications and CDC control device class, Usbser.sys loads automatically.» e «You don't need to write your own INF file to reference the driver.» (<https://learn.microsoft.com/en-us/windows-hardware/drivers/usbcon/usb-driver-installation-based-on-compatible-ids>)
- Quando Polaris apre la porta COM non deve lasciare RTS attivo e DTR spento: è la combinazione che riavvia la scheda (manuale tecnico del chip, capitolo 37, <https://documentation.espressif.com/esp32-c5_technical_reference_manual_en.pdf>).

**La prima volta**

- «If you are flashing for the first time, you need to get the ESP32-C5 into the download mode manually. To do so, press and hold the BOOT button and then press the RESET button once. After that release the BOOT button.» (<https://docs.espressif.com/projects/esp-idf/en/v5.5.4/esp32c5/get-started/establish-serial-connection.html>)
- Se la porta non compare, Waveshare consiglia: «hold down BOOT, then connect the USB data cable, and release BOOT after the device is recognized; power on again after downloading is complete.»
- Dopo la prima volta l'ingresso è automatico: «The USB Serial/JTAG Controller is able to put the ESP32-C5 into download mode automatically.» (<https://docs.espressif.com/projects/esp-idf/en/v5.5.4/esp32c5/api-guides/usb-serial-jtag-console.html>)
- Se la scheda resta in attesa dopo la scrittura si preme RESET, oppure si usa «--after watchdog-reset» (<https://docs.espressif.com/projects/esptool/en/latest/esp32c5/troubleshooting.html>).

**Ordine consigliato**

1. Copia di tutta la memoria: «esptool -p PORT -b 460800 read-flash 0 ALL flash_contents.bin» (<https://docs.espressif.com/projects/esptool/en/latest/esp32c5/esptool/basic-commands.html>). Con esptool 4 il comando si scrive `read_flash`.
2. Scrittura del nostro programma con `idf.py -p PORTA flash`.
3. Ritorno alla fabbrica, in uno di questi modi:
   - rimettere la copia fatta al punto 1, all'indirizzo 0x0;
   - dal browser (Chrome o Edge) con WaveHub: <https://hub.waveshare.com/projects/WS-54H2R52X>. «Flashing erases the entire flash memory.»
   - con il file unico di Waveshare, sempre a 0x0: «The merged image includes the bootloader, partition table, application, and voice model.» (<https://docs.waveshare.com/ESP32-C5-Touch-LCD-3.5/Firmware-Flashing>). Nome `ESP32-C5-Touch-LCD-3.5_FactoryOnly_20261022.bin`, 8.580.095 byte, impronta SHA-256 dichiarata da WaveHub `4aaac1808cfc5fe7f7e518e5a700dcd2df49395875427f9bc96d76f36b766aec`.

### 2.9 Provare senza la scheda

**QEMU: no.** Nel file `tools.json` di ESP-IDF (5.5.4 e 6.1.1) `qemu-riscv32` vale solo per `esp32c3`. La pagina di QEMU esiste per ESP32, ESP32-C3 ed ESP32-S3; per l'ESP32-C5 non c'è (errore 404). Per l'ESP32-C3 c'è anche uno schermo finto: «QEMU supports a virtual framebuffer device. This device doesn't exist in the real ESP32-C3 hardware, but it can be used to test graphics applications in QEMU.» (<https://docs.espressif.com/projects/esp-idf/en/stable/esp32c3/api-guides/tools/qemu.html>). Le stesse pagine LVGL si possono quindi far girare anche lì, ma il Wi-Fi e i chip della scheda no.

**LVGL sul PC: sì.**

- «You can try out LVGL using only your PC (i.e. without any development boards).» (<https://lvgl.io/docs/open/9.5/integration/pc/>)
- Con una finestra: driver SDL, anche su Windows (<https://lvgl.io/docs/open/9.5/integration/pc/sdl>).
- Senza finestra, per le prove automatiche: «The Test module provides functions to emulate clicks, key presses, encoder turns, time passing, and compare the UI with reference images.» e «a dummy display can be created» (<https://lvgl.io/docs/open/9.5/debugging/test>).

**[PROVATO]** il 25/12/2026, in questo ambiente: LVGL 9.5.0 compilata con gcc in 17 secondi (463 file); una pagina di prova 320 × 480 in RGB565; un tocco simulato sul pulsante ha cambiato la scritta; la schermata è stata salvata in PNG e al secondo giro è risultata uguale alla prima. File: `lvgl_pc/foto/prova.png` e `script/prova_lvgl.c` in questa cartella. Un'avvertenza utile: la foto si salva solo se in LVGL è acceso anche il file system (`LV_USE_FS_STDIO`), altrimenti la funzione risponde "riuscito" e non scrive niente.

**Logica del programma sul PC.** ESP-IDF ha anche un bersaglio "linux", ma: «Running ESP-IDF applications on host is currently still an experimental feature, thus there is no guarantee for API stability.» (<https://docs.espressif.com/projects/esp-idf/en/stable/esp32c5/api-guides/host-apps.html>). Più semplice tenere la lettura dei beacon e dei deauth in file C senza dipendenze e provarli con gcc.

### 2.10 Consumi e batteria

Dalla scheda tecnica del chip (a 3,3 V, solo il chip):

| Stato | Corrente |
|---|---|
| Ricezione a 2,4 GHz | 87-91 mA |
| Ricezione a 5 GHz | 110-113 mA |
| Trasmissione a 2,4 GHz (picco) | 245-320 mA |
| Trasmissione a 5 GHz (picco) | 381-408 mA |
| Processore a 240 MHz, radio spenta | 18-43 mA |
| Sonno leggero | 0,25 mA |
| Sonno profondo | 0,012 mA |

Il consumo dello schermo acceso non è pubblicato. **[SUPPONGO]**: batteria 500 mAh × 3,7 V = 1,85 Wh; scheda in ascolto con schermo acceso tra 0,75 e 1 W; quindi **da un'ora e mezza a due ore e mezza**, di più abbassando o spegnendo la luce. Si misura con l'AXP2101 appena arriva la scheda.

---

## 3. Limiti ed errori noti

**Del chip** (<https://docs.espressif.com/projects/esp-chip-errata/en/latest/esp32c5/03-errata-description/index.html>):

- Fino alla v1.0: «After a DMA write to PSRAM completes, a subsequent DMA read or CACHE read of the same PSRAM region may return inconsistent data.» Corretto nella v1.2. Per sicurezza le zone di memoria dello schermo si tengono nella SRAM interna, a strisce.
- Tutte le revisioni: il modulo RMT può segnalare uno stato falso della sua memoria. «The probability is very low. The module does not raise an error interrupt, so software cannot detect the failure.» Riguarda il tester dei cavi, se userà l'RMT: si evita accendendo il modo "wrap".
- Nessun errore elencato per Wi-Fi, USB, ADC e I2C.

**Della scheda e della documentazione**:

- Sigla dell'espansore diversa tra testo (CH32V003) ed etichetta (CH32V006).
- Le schede tecniche dei componenti mancano dalla pagina: «Related resources are still being prepared.»
- «The domestic download source is still pending synchronization»: la copia cinese dei file può essere vecchia.
- Con Arduino si arriva al massimo a 16 MB di flash su 32; con ESP-IDF no.
- «When the TF card fails to mount, the current example configuration will attempt to format the card.» **Attenzione**: l'esempio Arduino può cancellare la scheda SD. Il nostro programma non deve farlo mai.
- Schermo incollato: «The screen and the backplate use an optical bonding structure. Do not disassemble it yourself»
- CNX Software avverte che lo schermo SPI può rallentare: «rendering may reach limits (become sluggish) if the UI is too complex on the 3.5-inch model.»

**Dell'uso**:

- L'antenna va collegata prima di accendere la radio: «If RF function is enabled, make sure an antenna is connected. Operation without an antenna may result in unstable behavior or potential damage to the RF circuit.» (<https://documentation.espressif.com/esp32-c5-wroom-1_wroom-1u_datasheet_en.pdf>)
- GPIO27 è anche una delle due linee I2C e deve essere alto per entrare in scrittura: «GPIO27 must also be driven High, in order to enter the serial bootloader reliably.» Un circuito esterno sull'I2C che lo tiene basso impedisce di aggiornare il programma.
- Nel sonno profondo la porta USB sparisce dal PC: «If the application enters Deep-sleep mode, the USB Serial/JTAG device disappears from the system.»
- esptool è sotto licenza GPL 2.0 o successiva: se un giorno Polaris lo includesse nel pacchetto, la licenza andrebbe rispettata. Il file del programma si può scrivere anche dal browser.

---

## 4. Quello che non si è potuto verificare, e come chiuderlo

| Che cosa | Perché | Come si chiude |
|---|---|---|
| Piedini di SPI, DC, SD, touch, I2S; linee dell'espansore; suoi registri a 16 linee | schema ed esempi solo su GitHub (`waveshareteam/ESP32-C5-Touch-LCD-3.5`), vietato in questa ricerca; la copia Waveshare su Gitee non l'ho aperta | permesso di aprire quel repository, oppure i file scaricati a mano |
| Se la luce si accende con il PWM alto o basso | non scritto | come sopra, o prova sulla scheda |
| Colori, verso e comandi di avvio | presi da una scheda sorella | prima prova: rosso, verde, blu e una freccia verso l'alto |
| Revisione del chip che arriverà | dipende dal lotto | etichetta del modulo, o esptool |
| Ascolto a 5 GHz e frame persi mentre lo schermo si aggiorna | serve la scheda | contare i beacon di una rete nota per 10 minuti (circa 10 al secondo) |
| Durata della batteria | consumo dello schermo non pubblicato | misura con l'AXP2101 |
| Piedini liberi con la telecamera montata | non scritto | schema |
| Compilazione vera per ESP32-C5 | fuori da questa ricerca, e lo spazio qui è poco | primo passo della costruzione |

**Che cosa ho controllato**: 10 pagine di Waveshare in inglese e 9 in cinese sulla nostra scheda, comprese le foto dell'uscita seriale; le pagine delle sorelle con ESP32-C5 e con schermo da 3,5 pollici; il registro dei componenti; il vecchio wiki (nessuna pagina); il server dei file di Waveshare (schemi delle sorelle sì, il nostro no: quattro nomi provati, tutti 404); cinque ricerche sul web. La mappa dei piedini della nostra scheda non c'è in nessuno di questi posti.

**Che cosa non ho fatto**: non ho compilato niente per l'ESP32-C5, non ho scaricato il programma di fabbrica, non ho aperto GitHub né Gitee, non ho modificato il repository Lanterna e non ho usato il PC di sviluppo.
