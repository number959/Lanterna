package asset

// AssetScript legge i dati del PC per l'inventario e scrive un solo oggetto
// JSON con i dati grezzi, che poi Parse pulisce e interpreta. È per Windows
// PowerShell 5.1, in sola lettura, senza diritti di amministratore e senza
// file temporanei: passa a powershell.exe sulla riga di comando (winps), come
// pcinfo.PSScript, da cui resta separato perché legge i numeri di serie.
// Le letture sono quelle di scripts/inventario-veloce, provato su Windows.
//
// Ogni parte ha il suo try/catch: un errore lascia vuota solo quella parte e
// finisce in "errori" (parte → motivo). Nessun metodo su valori che possono
// mancare: l'errore fermerebbe l'istruzione e se ne perderebbero i dati.
// Ogni lettura CIM ha un tempo massimo di 15 secondi, dato a tutte con
// $PSDefaultParameterValues: una classe bloccata (per esempio Win32_Printer
// che aspetta un server di stampa spento) finisce in "errori" e il resto si
// salva. L'attivazione, in un runspace a parte, ha il suo limite.
// I testi dei monitor (WmiMonitorID) escono come codici numerici: li
// decodifica Parse.
const AssetScript = `$ErrorActionPreference='Stop';$PSDefaultParameterValues['Get-CimInstance:OperationTimeoutSec']=15;$r=[ordered]@{};$e=[ordered]@{};` +
	// Utente della sessione: Parse lo usa se Windows non dice chi è collegato
	// (per esempio in Desktop remoto).
	`$r.nome="$env:COMPUTERNAME";$r.sessione="$env:USERDOMAIN\$env:USERNAME";` +
	`try{$c=Get-CimInstance Win32_ComputerSystem;$r.cs=@{utente="$($c.UserName)";dominio="$($c.Domain)";inDominio=[bool]$c.PartOfDomain;gruppo="$($c.Workgroup)";produttore="$($c.Manufacturer)";modello="$($c.Model)";sku="$($c.SystemSKUNumber)"}}catch{$e.computer="$_"};` +
	`try{$r.uuid="$((Get-CimInstance Win32_ComputerSystemProduct).UUID)"}catch{$e.uuid="$_"};` +
	`try{$b=Get-CimInstance Win32_BIOS|Select-Object -First 1;$d='';if($b.ReleaseDate){$d=$b.ReleaseDate.ToString('yyyy-MM-dd')};$r.bios=@{seriale="$($b.SerialNumber)";versione="$($b.SMBIOSBIOSVersion)";rilascio=$d}}catch{$e.bios="$_"};` +
	`try{$m=Get-CimInstance Win32_BaseBoard|Select-Object -First 1;$r.scheda=@{produttore="$($m.Manufacturer)";modello="$($m.Product)";seriale="$($m.SerialNumber)"}}catch{$e.schedaMadre="$_"};` +
	`try{$r.cpu="$((Get-CimInstance Win32_Processor|Select-Object -First 1).Name)"}catch{$e.processore="$_"};` +
	`try{$r.ram=@(Get-CimInstance Win32_PhysicalMemory|ForEach-Object{@{slot="$($_.DeviceLocator)";produttore="$($_.Manufacturer)";modello="$($_.PartNumber)";seriale="$($_.SerialNumber)";byte=[long]$_.Capacity}})}catch{$e.ram="$_"};` +
	// Tutti i dischi, con l'interfaccia: quelli USB li toglie Parse.
	`try{$r.dischi=@(Get-CimInstance Win32_DiskDrive|ForEach-Object{@{modello="$($_.Model)";seriale="$($_.SerialNumber)";tipo="$($_.InterfaceType)";byte=[long]$_.Size}})}catch{$e.dischi="$_"};` +
	`try{$r.monitor=@(Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorID|ForEach-Object{@{produttore=[int[]]$_.ManufacturerName;nome=[int[]]$_.UserFriendlyName;codice=[int[]]$_.ProductCodeID;seriale=[int[]]$_.SerialNumberID;anno=[int]$_.YearOfManufacture}})}catch{$e.monitor="$_"};` +
	`try{$o=Get-CimInstance Win32_OperatingSystem;$r.so=@{nome="$($o.Caption)";descrizione="$($o.Description)";build="$($o.BuildNumber)"}}catch{$e.sistema="$_"};` +
	`try{$v=Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion';$r.versione="$($v.DisplayVersion)";$r.ubr="$($v.UBR)"}catch{$e.versione="$_"};` +
	`try{$r.antivirus=@(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct|ForEach-Object{"$($_.displayName)"})}catch{$e.antivirus="$_"};` +
	// Scheda di rete principale: quella con il gateway. Cavo o Wi-Fi da
	// Get-NetAdapter, a parte: se non risponde il resto della rete resta.
	`try{$n=Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled = True'|Where-Object{$_.DefaultIPGateway}|Select-Object -First 1;` +
	`if($n){$t='';try{$t="$((Get-NetAdapter -InterfaceIndex $n.InterfaceIndex).PhysicalMediaType)"}catch{$e.collegamento="$_"};` +
	`$r.rete=@{ip=[string[]]$n.IPAddress;mac="$($n.MACAddress)";dhcp=[bool]$n.DHCPEnabled;gateway=[string[]]$n.DefaultIPGateway;dns=[string[]]$n.DNSServerSearchOrder;media=$t}}}catch{$e.rete="$_"};` +
	// L'IP delle stampanti sta nelle porte TCP/IP: Parse le unisce per nome.
	`try{$r.stampanti=@(Get-CimInstance Win32_Printer|ForEach-Object{@{nome="$($_.Name)";driver="$($_.DriverName)";porta="$($_.PortName)";predefinita=[bool]$_.Default;condivisa=[bool]$_.Shared;condivisione="$($_.ShareName)";rete=[bool]$_.Network;posizione="$($_.Location)";commento="$($_.Comment)"}})}catch{$e.stampanti="$_"};` +
	`try{$r.porte=@(Get-CimInstance Win32_TCPIPPrinterPort|ForEach-Object{@{nome="$($_.Name)";ip="$($_.HostAddress)"}})}catch{$e.ipStampanti="$_"};` +
	// Cartelle condivise: se WMI dà errore o niente, si leggono dal registro
	// (righe Path=, Remark=, Type=, le legge Parse), che non chiede
	// l'amministratore.
	`$s=@();try{$s=@(Get-CimInstance Win32_Share -Filter 'Type=0'|ForEach-Object{@{nome="$($_.Name)";percorso="$($_.Path)";descrizione="$($_.Description)"}})}catch{$e.condivisioni="$_"};` +
	`if(-not $s){try{$k=Get-Item 'HKLM:\SYSTEM\CurrentControlSet\Services\LanmanServer\Shares';$s=@($k.GetValueNames()|ForEach-Object{@{nome="$_";righe=[string[]]$k.GetValue($_)}});$e.Remove('condivisioni')}catch{}};$r.condivisioni=$s;` +
	// Solo nome e percorso: le altre proprietà interrogherebbero il server
	// delle unità scollegate.
	`try{$r.unita=@(Get-CimInstance Win32_MappedLogicalDisk -Property Name,ProviderName|ForEach-Object{@{lettera="$($_.Name)";percorso="$($_.ProviderName)"}})}catch{$e.unitaRete="$_"};` +
	`try{$r.profili=@(Get-CimInstance Win32_UserProfile|Where-Object{-not $_.Special}|ForEach-Object{"$($_.LocalPath)"})}catch{$e.profili="$_"};` +
	// Programmi dalle tre chiavi Uninstall: per tutti a 64 e a 32 bit, poi per
	// l'utente (lì i bit non si sanno: 0). Una voce illeggibile si salta.
	// Componenti di sistema e aggiornamenti li toglie Parse.
	`$u='\Microsoft\Windows\CurrentVersion\Uninstall\*';try{$r.programmi=@(foreach($c in @(@("HKLM:\SOFTWARE$u",'tutti',64),@("HKLM:\SOFTWARE\WOW6432Node$u",'tutti',32),@("HKCU:\SOFTWARE$u",'utente',0))){` +
	`Get-ItemProperty $c[0] -ErrorAction SilentlyContinue|ForEach-Object{@{nome="$($_.DisplayName)";versione="$($_.DisplayVersion)";editore="$($_.Publisher)";installato="$($_.InstallDate)";sistema="$($_.SystemComponent)";padre="$($_.ParentKeyName)";tipo="$($_.ReleaseType)";per=$c[1];bit=$c[2]}}})}catch{$e.programmi="$_"};` +
	// Per ultima l'attivazione di Windows, che è lenta: gira in un runspace a
	// parte e si aspetta al massimo 20 secondi. Non un job (Start-Job): il
	// processo figlio erediterebbe l'uscita di powershell.exe e Go
	// aspetterebbe anche lui. Si legge solo LicenseStatus, mai la chiave.
	`try{$p=[powershell]::Create().AddScript({Get-CimInstance SoftwareLicensingProduct -Filter "Name like 'Windows%' and PartialProductKey is not null"|ForEach-Object{[int]$_.LicenseStatus}});$h=$p.BeginInvoke();` +
	`if($h.AsyncWaitHandle.WaitOne(20000)){$x=[int[]]@($p.EndInvoke($h));if($p.HadErrors){$e.attivazione="$($p.Streams.Error[0])"}else{$r.attivazione=$x}}else{$e.attivazione='nessuna risposta in 20 secondi'}}catch{$e.attivazione="$_"};` +
	// Le lettere non ASCII diventano \uXXXX: l'uscita non dipende dalla code
	// page della console. Se non si può, esce il JSON così com'è.
	`$r.errori=$e;$j=ConvertTo-Json -InputObject $r -Depth 6 -Compress;try{$j=[regex]::Replace($j,'[^\x00-\x7f]',{param($m)'\u{0:x4}' -f [int][char]$m.Value})}catch{};$j`
