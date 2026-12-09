# Читает текущий медиа-сеанс Windows (то, что показывает оверлей громкости)
# и раз в секунду печатает JSON. Команды toggle/next/prev принимает через stdin.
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

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$MgrT = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$PropT = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
$StreamT = [Windows.Storage.Streams.IRandomAccessStreamWithContentType]

$mgr = Await ($MgrT::RequestAsync()) $MgrT
if (-not $mgr) { Write-Output '{"error":"no-manager"}'; exit 1 }

# Console.In.ReadLineAsync в .NET Framework блокирует — читаем через поток
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
$pending = $stdin.ReadLineAsync()
$lastKey = ''
$thumb = $null
$thumbKey = ''
$thumbTries = 0
$sticky = ''

# Поток обложки приходит «голым» COM-объектом, и PowerShell не может сам передать его в .NET-метод
# (AsStreamForRead / ContentType) — вызываем их через рефлексию, она делает приведение интерфейса сама.
$AsStream = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [type[]]@([Windows.Storage.Streams.IInputStream]))
$CTypeProp = [Windows.Storage.Streams.IContentTypeProvider].GetProperty('ContentType')
function ReadThumb($props) {
    if (-not $props.Thumbnail) { return $null }
    try {
        $rs = Await ($props.Thumbnail.OpenReadAsync()) $StreamT
        if (-not $rs) { return $null }
        $net = $AsStream.Invoke($null, @($rs))
        $ms = New-Object System.IO.MemoryStream
        $net.CopyTo($ms)
        $res = $null
        if ($ms.Length -gt 0) {
            $ct = $CTypeProp.GetValue($rs); if (-not $ct) { $ct = 'image/png' }
            $res = "data:$ct;base64," + [Convert]::ToBase64String($ms.ToArray())
        }
        $ms.Dispose(); $net.Dispose()
        return $res
    } catch { return $null }
}

while ($true) {
    # «текущий» сеанс Windows — не всегда тот, что играет (например, пауза в браузере при играющей музыке):
    # берём играющий, иначе текущий
    # после паузы остаёмся на последнем показанном плеере, чтобы «Play» запускал его же
    $all = @($mgr.GetSessions())
    $s = $null
    foreach ($x in $all) { if ([string]$x.GetPlaybackInfo().PlaybackStatus -eq 'Playing') { if (-not $s -or $x.SourceAppUserModelId -eq $sticky) { $s = $x } } }
    if (-not $s) { foreach ($x in $all) { if ($x.SourceAppUserModelId -eq $sticky) { $s = $x } } }
    if (-not $s) { $s = $mgr.GetCurrentSession() }
    if ($s) { $sticky = $s.SourceAppUserModelId }

    # команды из Node
    if ($pending.IsCompleted) {
        $cmd = $pending.Result
        if ($null -eq $cmd) { exit 0 }   # stdin закрыт — родитель умер
        if ($s) {
            switch -regex ($cmd.Trim()) {
                '^toggle$' { $null = Await ($s.TryTogglePlayPauseAsync()) ([bool]) }
                '^play$'   { $null = Await ($s.TryPlayAsync()) ([bool]) }
                '^pause$'  { $null = Await ($s.TryPauseAsync()) ([bool]) }
                '^next$'   { $null = Await ($s.TrySkipNextAsync()) ([bool]) }
                '^prev$'   { $null = Await ($s.TrySkipPreviousAsync()) ([bool]) }
                # перемотка: seek <секунды> (позиция — в тиках по 100 нс)
                '^seek ([\d.]+)$' {
                    $sec = [double]::Parse($matches[1], [Globalization.CultureInfo]::InvariantCulture)
                    $null = Await ($s.TryChangePlaybackPositionAsync([long]($sec * 10000000))) ([bool])
                }
            }
        }
        $pending = $stdin.ReadLineAsync()
        Start-Sleep -Milliseconds 250
        continue
    }

    if (-not $s) {
        Write-Output '{"active":false}'
    } else {
        $p = Await ($s.TryGetMediaPropertiesAsync()) $PropT
        $pb = $s.GetPlaybackInfo()
        $tl = $s.GetTimelineProperties()
        $status = [string]$pb.PlaybackStatus

        $pos = $tl.Position.TotalSeconds
        if ($status -eq 'Playing' -and $tl.LastUpdatedTime.Year -gt 2000) {
            $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds
        }
        $dur = ($tl.EndTime - $tl.StartTime).TotalSeconds
        if ($dur -gt 0 -and $pos -gt $dur) { $pos = $dur }

        $key = "$($s.SourceAppUserModelId)|$($p.Title)|$($p.Artist)"
        if ($key -ne $thumbKey) { $thumbKey = $key; $thumb = $null; $thumbTries = 0 }
        # плеер может выставить обложку чуть позже названия — пробуем несколько секунд
        if (-not $thumb -and $thumbTries -lt 6) {
            $thumbTries++
            $got = ReadThumb $p
            if ($got) { $thumb = $got; $lastKey = '' }   # отправим обложку в этом же цикле
        }

        $o = [ordered]@{
            active = $true
            title  = [string]$p.Title
            artist = [string]$p.Artist
            album  = [string]$p.AlbumTitle
            app    = [string]$s.SourceAppUserModelId
            status = $status
            pos    = [math]::Round([math]::Max(0, $pos), 1)
            dur    = [math]::Round([math]::Max(0, $dur), 1)
            key    = $key
        }
        # обложку отправляем только когда трек сменился
        if ($key -ne $lastKey) { $o.thumb = $thumb; $lastKey = $key }
        Write-Output ($o | ConvertTo-Json -Compress)
    }

    # ждём ~1 с, но реагируем на команды быстрее
    for ($i = 0; $i -lt 10 -and -not $pending.IsCompleted; $i++) { Start-Sleep -Milliseconds 100 }
}
