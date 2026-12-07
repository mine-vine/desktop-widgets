# Заряд Bluetooth-устройств (то, что Windows показывает в "Bluetooth и устройства").
# Свойства читаем одним пакетным запросом — по одному устройству это очень медленно.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$BATTERY   = '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'
$CONNECTED = '{83DA6326-97A6-4088-9453-A1923F573B29} 15'

$devs = @{}
Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like 'BTH*' } | ForEach-Object { $devs[$_.InstanceId] = $_ }
if ($devs.Count -eq 0) { '[]'; exit }

$batt = Get-PnpDeviceProperty -InstanceId @($devs.Keys) -KeyName $BATTERY | Where-Object { $null -ne $_.Data }
if (-not $batt) { '[]'; exit }
$ids = @($batt | ForEach-Object InstanceId | Select-Object -Unique)
$conn = @{}
Get-PnpDeviceProperty -InstanceId $ids -KeyName $CONNECTED | ForEach-Object { $conn[$_.InstanceId] = $_.Data }

$found = @{}
foreach ($b in $batt) {
    if ($conn[$b.InstanceId] -eq $false) { continue }
    $d = $devs[$b.InstanceId]
    $name = ($d.FriendlyName -replace '\s*(Hands-Free.*|Stereo|Avrcp Transport|AG Audio)\s*$', '').Trim()
    if (-not $name) { continue }
    if (-not $found.ContainsKey($name) -or $found[$name].level -lt [int]$b.Data) {
        $found[$name] = [pscustomobject]@{ name = $name; level = [int]$b.Data; cls = [string]$d.Class }
    }
}
$list = @($found.Values | Sort-Object name)
if ($list.Count -eq 0) { '[]' } else { ConvertTo-Json -InputObject $list -Compress }
