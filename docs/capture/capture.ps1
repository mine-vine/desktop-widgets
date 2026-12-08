# Снимок, серия кадров или видео окна виджетов в демо-режиме (без личных данных). См. docs/capture.md.
#   .\docs\capture\capture.ps1 -Out C:\tmp\desk.png -Target desk
#   .\docs\capture\capture.ps1 -Out C:\tmp\f\t.png -Target editor -Frames 60 -Ms 150 -Width 1000 -Eval "..."
#   .\docs\capture\capture.ps1 -Out C:\tmp\demo.mp4 -Target desk -Record 18 -Eval (Get-Content -Raw docs\capture\scene-desk.js)
param(
  [Parameter(Mandatory)][string]$Out,
  [ValidateSet('desk', 'editor')][string]$Target = 'editor',
  [string]$Eval = '', [int]$Frames = 1, [int]$Ms = 150, [int]$Width = 0, [int]$Delay = 7000,
  [string]$Demo = "$env:TEMP\desktop-widgets-demo",
  [ValidateSet('ru', 'en')][string]$Lang = 'ru',
  [int]$TrackMs = 0,       # смена демо-трека каждые N мс (видно, как акцент следует за обложкой)
  [int]$Record = 0,        # записать видео (mp4) длиной N секунд вместо снимков; нужен ffmpeg в PATH
  [string]$Preset = '',    # пресет x264 для -Record (veryfast — для записи в полном разрешении)
  [switch]$KeepConfig      # не пересоздавать config.json (своя раскладка в $Demo)
)
$proj = Resolve-Path "$PSScriptRoot\..\.."
# демо-набор пересоздаём каждый раз: события считаются от сегодняшнего дня, язык — из -Lang
if (-not $KeepConfig -or -not (Test-Path "$Demo\config.json")) { node "$proj\docs\capture\make-demo.js" $Demo $Lang | Out-Null }
# свежая папка настроек на каждый запуск
Remove-Item -Recurse -Force "$Demo\userdata" -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force "$Demo\userdata" | Out-Null
Copy-Item "$Demo\config.json", "$Demo\cover*.png" "$Demo\userdata\" -Force
foreach ($v in 'WIDGETS_DEMO_TRACK_MS', 'WIDGETS_SNAPSHOT', 'WIDGETS_EVAL', 'WIDGETS_EDITOR_SNAPSHOT', 'WIDGETS_EDITOR_EVAL', 'WIDGETS_FRAME_WIDTH',
  'WIDGETS_RECORD', 'WIDGETS_RECORD_SEC', 'WIDGETS_RECORD_BG', 'WIDGETS_RECORD_PRESET') { Remove-Item "Env:$v" -ErrorAction SilentlyContinue }
$env:WIDGETS_DEMO_DIR = "$Demo\userdata"; $env:WIDGETS_DEMO_WALLPAPER = "$Demo\wallpaper.png"
$env:WIDGETS_SNAPSHOT_DELAY = "$Delay"; $env:WIDGETS_FRAMES = "$Frames"; $env:WIDGETS_FRAME_MS = "$Ms"
if ($Width) { $env:WIDGETS_FRAME_WIDTH = "$Width" }
if ($TrackMs) { $env:WIDGETS_DEMO_TRACK_MS = "$TrackMs" }
$argv = @('.')
if ($Target -eq 'desk') { $env:WIDGETS_SNAPSHOT = $Out; $env:WIDGETS_EVAL = $Eval; $argv += '--autostart' }
else { $env:WIDGETS_EDITOR_SNAPSHOT = $Out; $env:WIDGETS_EDITOR_EVAL = $Eval }
if ($Record) {
  $env:WIDGETS_RECORD = $Out; $env:WIDGETS_RECORD_SEC = "$Record"
  if ($Preset) { $env:WIDGETS_RECORD_PRESET = $Preset }
  if ($Target -eq 'desk') { $env:WIDGETS_RECORD_BG = "$Demo\wallpaper.png" }   # окно прозрачное — подкладываем обои
  $last = "$Out.done"; $limit = [int]($Delay / 1000) + $Record * 3 + 60
} else {
  $last = if ($Frames -gt 1) { $Out -replace '\.png$', ('-{0:D3}.png' -f ($Frames - 1)) } else { $Out }
  $limit = [int](($Delay + $Frames * $Ms) / 1000) + 60
}
Remove-Item $last -ErrorAction SilentlyContinue
Start-Process "$proj\node_modules\electron\dist\electron.exe" -ArgumentList $argv -WorkingDirectory $proj -RedirectStandardOutput "$Demo\log.txt" -RedirectStandardError "$Demo\err.txt" | Out-Null
for ($i = 0; $i -lt $limit -and -not (Test-Path $last); $i++) { Start-Sleep 1 }
Start-Sleep 1
Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$proj*" } | Stop-Process -Force
# переменные демо-режима живут в сессии PowerShell — убираем, иначе следующий запуск виджетов из неё откроет демо-папку
Get-ChildItem Env: | Where-Object Name -like 'WIDGETS_*' | ForEach-Object { Remove-Item "Env:$($_.Name)" }
if ($Record) { Remove-Item $last -ErrorAction SilentlyContinue; if (Test-Path $Out) { "готово: $Out" } else { Write-Error 'видео не записалось' } }
elseif (Test-Path $last) { "готово: $Out" } else { Write-Error 'кадры не сохранились' }
