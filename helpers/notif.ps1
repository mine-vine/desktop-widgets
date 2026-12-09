# Уведомления Windows для островка: раз в секунду смотрит центр уведомлений и печатает JSON-строку
# на каждое НОВОЕ уведомление (те, что уже были при запуске, пропускает). Ничего не хранит и никуда не отправляет.
#   {"status":"Allowed"|"Denied"|...}                       — один раз при старте
#   {"id":…,"app":"Discord","aumid":"…","title":"…","body":"…","icon":"data:…"}
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$type) {
    $t = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
    if (-not $t.Wait(3000)) { return $null }
    $t.Result
}

$null = [Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.UI.Notifications.UserNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.UI.Notifications.KnownNotificationBindings, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$ListT = [System.Collections.Generic.IReadOnlyList[Windows.UI.Notifications.UserNotification]]
$AccessT = [Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus]
$StreamT = [Windows.Storage.Streams.IRandomAccessStreamWithContentType]
$AsStream = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [type[]]@([Windows.Storage.Streams.IInputStream]))

$l = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
$st = $l.GetAccessStatus()
if ("$st" -eq 'Unspecified') { $r = Await ($l.RequestAccessAsync()) $AccessT; if ($r) { $st = $r } }
[Console]::Out.WriteLine((@{ status = "$st" } | ConvertTo-Json -Compress))
if ("$st" -ne 'Allowed') { exit 0 }

# значок программы — один раз на программу
$icons = @{}
function AppIcon($info) {
    $key = "$($info.Id)|$($info.DisplayInfo.DisplayName)"
    if ($icons.ContainsKey($key)) { return $icons[$key] }
    $res = ''
    try {
        $ref = $info.DisplayInfo.GetLogo((New-Object Windows.Foundation.Size 64, 64))
        $rs = Await ($ref.OpenReadAsync()) $StreamT
        if ($rs) {
            $net = $AsStream.Invoke($null, @($rs)); $ms = New-Object System.IO.MemoryStream; $net.CopyTo($ms)
            if ($ms.Length -gt 0 -and $ms.Length -lt 400000) { $res = 'data:image/png;base64,' + [Convert]::ToBase64String($ms.ToArray()) }
            $ms.Dispose(); $net.Dispose()
        }
    } catch {}
    $icons[$key] = $res
    return $res
}

$seen = New-Object 'System.Collections.Generic.HashSet[uint32]'
$first = $true
while ($true) {
    $list = Await ($l.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) $ListT
    if ($list) {
        $now = New-Object 'System.Collections.Generic.HashSet[uint32]'
        foreach ($n in $list) {
            [void]$now.Add($n.Id)
            if ($seen.Contains($n.Id)) { continue }
            [void]$seen.Add($n.Id)
            if ($first) { continue }
            # старше минуты — не новость (например, центр уведомлений синхронизировался)
            if (([DateTimeOffset]::Now - $n.CreationTime).TotalSeconds -gt 60) { continue }
            $info = $n.AppInfo
            $app = "$($info.DisplayInfo.DisplayName)"
            $aumid = ''; try { $aumid = "$($info.AppUserModelId)" } catch {}
            if (-not $aumid) { $aumid = "$($info.Id)" }
            if ($app -eq 'Desktop Widgets' -or $aumid -eq 'com.desktopwidgets.app') { continue }   # свои же уведомления
            $texts = @()
            try {
                $b = $n.Notification.Visual.GetBinding([Windows.UI.Notifications.KnownNotificationBindings]::ToastGeneric)
                if ($b) { $texts = @($b.GetTextElements() | ForEach-Object { "$($_.Text)" } | Where-Object { $_ }) }
            } catch {}
            $title = if ($texts.Count) { $texts[0] } else { $app }
            $body = if ($texts.Count -gt 1) { ($texts[1..($texts.Count - 1)] -join ' ') } else { '' }
            if ($title.Length -gt 200) { $title = $title.Substring(0, 200) }
            if ($body.Length -gt 400) { $body = $body.Substring(0, 400) }
            $o = @{ id = [uint32]$n.Id; app = $app; aumid = $aumid; title = $title; body = $body; icon = (AppIcon $info) }
            [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress))
        }
        # убранные из центра уведомлений забываем, чтобы список не рос
        $seen.IntersectWith($now)
        $first = $false
    }
    [Console]::Out.Flush()
    Start-Sleep -Milliseconds 1000
}
