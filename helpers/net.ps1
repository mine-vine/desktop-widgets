# Раз в секунду печатает суммарные байты (приём/передача) по активным сетевым адаптерам.
# Раз в 30 секунд добавляет имя Wi-Fi сети.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$NI = [System.Net.NetworkInformation.NetworkInterface]
$i = 0
while ($true) {
    $rx = 0; $tx = 0
    foreach ($n in $NI::GetAllNetworkInterfaces()) {
        if ($n.OperationalStatus -ne 'Up') { continue }
        if ($n.NetworkInterfaceType -eq 'Loopback' -or $n.NetworkInterfaceType -eq 'Tunnel') { continue }
        $s = $n.GetIPStatistics()
        $rx += $s.BytesReceived; $tx += $s.BytesSent
    }
    $o = [ordered]@{ t = [DateTimeOffset]::Now.ToUnixTimeMilliseconds(); rx = $rx; tx = $tx }
    if ($i % 30 -eq 0) {
        $ssid = ''
        $line = (netsh wlan show interfaces) | Where-Object { $_ -match '^\s*SSID\s*:' } | Select-Object -First 1
        if ($line) { $ssid = ($line -split ':', 2)[1].Trim() }
        $o.ssid = $ssid
    }
    Write-Output ($o | ConvertTo-Json -Compress)
    $i++
    Start-Sleep -Seconds 1
}
