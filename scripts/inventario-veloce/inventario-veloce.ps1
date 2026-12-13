# inventario-veloce.ps1
# Salva i dati di questo PC (utente, numeri di serie, rete) in inventario.csv,
# e i programmi installati in programmi.csv, nella cartella dello script.
# Sola lettura: non cambia niente sul PC. Non servono diritti di amministratore.
# Si avvia con un doppio clic su inventario-veloce.cmd.
# Senza domande: inventario-veloce.ps1 -Postazione 'Reception 1' -Stanza 'Ingresso' -Note ''

param(
    [string]$Postazione,
    [string]$Stanza,
    [string]$Note
)

$ErrorActionPreference = 'SilentlyContinue'
$fileCsv = Join-Path $PSScriptRoot 'inventario.csv'
$fileProg = Join-Path $PSScriptRoot 'programmi.csv'

# Toglie a capo e caratteri di controllo.
function Pulito($v) {
    if ($null -eq $v) { return '' }
    return (("$v") -replace '[\x00-\x1F]+', ' ').Trim()
}
# Come Pulito, ma lascia vuoti i valori segnaposto dei produttori.
function Seriale($v) {
    $s = Pulito $v
    if ($s -match '^(To be filled by O\.E\.M\.|Default string|System Serial Number|System Product Name|Not Specified|None|N/A|0+|0123456789)$') { return '' }
    return $s
}
# I campi di WmiMonitorID sono numeri: li trasforma in testo.
function DaCodici($a) {
    if ($null -eq $a) { return '' }
    return Seriale ((($a | Where-Object { $_ -ne 0 }) | ForEach-Object { [char]$_ }) -join '')
}
function Uuid($u) {
    $s = Seriale $u
    if ($s -match '^(0|-)+$' -or $s -match '^(F|-)+$' -or $s -eq '03000200-0400-0500-0006-000700080009') { return '' }
    return $s
}
function SoloIPv4($lista) {
    return (($lista | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' }) -join ', ')
}

Write-Host ''
Write-Host 'Inventario veloce: dati di questo PC'
Write-Host ''
if (-not $PSBoundParameters.ContainsKey('Postazione')) { $Postazione = Read-Host 'Nome postazione (es. Reception 1)' }
if (-not $PSBoundParameters.ContainsKey('Stanza')) { $Stanza = Read-Host 'Stanza' }
if (-not $PSBoundParameters.ContainsKey('Note')) { $Note = Read-Host 'Note (Invio per saltare)' }
$postazione = Pulito $Postazione
$stanza = Pulito $Stanza
$note = Pulito $Note
Write-Host ''
Write-Host 'Raccolgo i dati, attendi...'

$data = Get-Date -Format 'dd/MM/yyyy HH:mm'
$cs = Get-CimInstance Win32_ComputerSystem
$prod = Get-CimInstance Win32_ComputerSystemProduct
$bios = Get-CimInstance Win32_BIOS
$mb = Get-CimInstance Win32_BaseBoard
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
# Nessun metodo su valori che possono mancare: un errore farebbe perdere tutta la riga.
$biosData = ''
if ($bios.ReleaseDate) { $biosData = $bios.ReleaseDate.ToString('dd/MM/yyyy') }

# Utente collegato; se Windows non lo dice, chi ha avviato lo script.
$utente = Pulito $cs.UserName
if (-not $utente) { $utente = "$env:USERDOMAIN\$env:USERNAME" }
$profili = (Get-CimInstance Win32_UserProfile | Where-Object { -not $_.Special -and $_.LocalPath } |
    ForEach-Object { Split-Path $_.LocalPath -Leaf }) -join ', '
$gruppo = if ($cs.PartOfDomain) { 'Dominio ' + $cs.Domain } else { 'Gruppo di lavoro ' + $cs.Workgroup }

$moduli = Get-CimInstance Win32_PhysicalMemory
$ramGb = [math]::Round((($moduli | Measure-Object Capacity -Sum).Sum) / 1GB)
$ram = ($moduli | ForEach-Object {
    '{0}: {1} GB {2} {3} SN {4}' -f (Pulito $_.DeviceLocator), [math]::Round($_.Capacity / 1GB),
        (Seriale $_.Manufacturer), (Seriale $_.PartNumber), (Seriale $_.SerialNumber)
}) -join ' | '

# Le chiavette USB (compresa questa) non contano.
$dischi = (Get-CimInstance Win32_DiskDrive | Where-Object { $_.InterfaceType -ne 'USB' } | ForEach-Object {
    '{0} {1} GB SN {2}' -f (Pulito $_.Model), [math]::Round($_.Size / 1GB), (Seriale $_.SerialNumber)
}) -join ' | '

$monitor = (Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID | ForEach-Object {
    '{0} {1} SN {2} ({3})' -f (DaCodici $_.ManufacturerName), (DaCodici $_.UserFriendlyName),
        (DaCodici $_.SerialNumberID), $_.YearOfManufacture
}) -join ' | '

# Scheda di rete principale: quella con il gateway.
$nic = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled = True' |
    Where-Object { $_.DefaultIPGateway } | Select-Object -First 1
$dhcp = ''
$collegamento = ''
if ($nic) {
    $dhcp = if ($nic.DHCPEnabled) { 'DHCP' } else { 'statico' }
    $na = Get-NetAdapter -InterfaceIndex $nic.InterfaceIndex
    if ($na) { $collegamento = if ($na.PhysicalMediaType -match '802\.11') { 'Wi-Fi' } else { 'Cavo' } }
}

$antivirus = (Get-CimInstance -Namespace root\SecurityCenter2 -ClassName AntiVirusProduct |
    ForEach-Object { $_.displayName }) -join ', '

$stampanti = (Get-CimInstance Win32_Printer |
    Where-Object { $_.Name -notmatch 'PDF|XPS|OneNote|Fax' } |
    ForEach-Object { '{0} [{1}]' -f $_.Name, $_.PortName }) -join ' | '

$unita = (Get-CimInstance Win32_MappedLogicalDisk |
    ForEach-Object { '{0} {1}' -f $_.Name, $_.ProviderName }) -join ' | '

# Cartelle condivise: dal registro, che si legge anche senza amministratore.
$condivisioni = ''
$k = Get-Item 'HKLM:\SYSTEM\CurrentControlSet\Services\LanmanServer\Shares'
if ($k) {
    $condivisioni = ($k.GetValueNames() | ForEach-Object {
        $percorso = ($k.GetValue($_) | Where-Object { $_ -like 'Path=*' }) -replace '^Path=', ''
        '{0} = {1}' -f $_, $percorso
    }) -join ' | '
}

$chiavi = @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$programmi = @(Get-ItemProperty $chiavi | Where-Object {
        $_.DisplayName -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName -and
        $_.ReleaseType -notmatch 'Update|Hotfix'
    } | Sort-Object DisplayName -Unique | ForEach-Object {
        [pscustomobject]@{
            'Data' = $data
            'Postazione' = $postazione
            'Nome computer' = $env:COMPUTERNAME
            'Programma' = Pulito $_.DisplayName
            'Versione' = Pulito $_.DisplayVersion
            'Editore' = Pulito $_.Publisher
            'Installato il' = Pulito $_.InstallDate
        }
    })

$riga = [pscustomobject]@{
    'Data' = $data
    'Postazione' = $postazione
    'Stanza' = $stanza
    'Utente' = $utente
    'Profili sul PC' = $profili
    'Note' = $note
    'Nome computer' = $env:COMPUTERNAME
    'Dominio o gruppo' = $gruppo
    'Descrizione PC' = Pulito $os.Description
    'Produttore' = Seriale $cs.Manufacturer
    'Modello' = Seriale $cs.Model
    'SKU' = Seriale $cs.SystemSKUNumber
    'Numero di serie' = Seriale $bios.SerialNumber
    'UUID' = Uuid $prod.UUID
    'Scheda madre' = ('{0} {1}' -f (Seriale $mb.Manufacturer), (Seriale $mb.Product)).Trim()
    'Seriale scheda madre' = Seriale $mb.SerialNumber
    'BIOS' = ('{0} {1}' -f (Pulito $bios.SMBIOSBIOSVersion), $biosData).Trim()
    'Processore' = Pulito $cpu.Name
    'RAM GB' = $ramGb
    'Moduli RAM' = $ram
    'Dischi' = $dischi
    'Monitor' = $monitor
    'Sistema operativo' = ('{0} {1} (build {2}.{3})' -f (Pulito $os.Caption), (Pulito $cv.DisplayVersion), $os.BuildNumber, $cv.UBR)
    'Antivirus' = $antivirus
    'IP' = SoloIPv4 $nic.IPAddress
    'MAC' = Pulito $nic.MACAddress
    'DHCP o statico' = $dhcp
    'Gateway' = SoloIPv4 $nic.DefaultIPGateway
    'DNS' = ($nic.DNSServerSearchOrder -join ', ')
    'Cavo o Wi-Fi' = $collegamento
    'Stampanti' = $stampanti
    'Unita di rete' = $unita
    'Cartelle condivise' = $condivisioni
    'Programmi' = $programmi.Count
}

Write-Host ''
Write-Host ('Utente:          ' + $riga.Utente)
Write-Host ('Modello:         ' + $riga.Produttore + ' ' + $riga.Modello)
Write-Host ('Numero di serie: ' + $riga.'Numero di serie')
Write-Host ('Dischi:          ' + $riga.Dischi)
Write-Host ('Monitor:         ' + $riga.Monitor)
Write-Host ('Programmi:       ' + $riga.Programmi)
Write-Host ''

try {
    $riga | Export-Csv -Path $fileCsv -Delimiter ';' -Encoding UTF8 -NoTypeInformation -Append -ErrorAction Stop
    if ($programmi.Count -gt 0) {
        $programmi | Export-Csv -Path $fileProg -Delimiter ';' -Encoding UTF8 -NoTypeInformation -Append -ErrorAction Stop
    }
    Write-Host "Salvato in $fileCsv" -ForegroundColor Green
} catch {
    Write-Host "ERRORE: non riesco a scrivere in $PSScriptRoot." -ForegroundColor Red
    Write-Host 'Chiudi inventario.csv e programmi.csv se sono aperti in Excel, poi riprova.' -ForegroundColor Red
}
