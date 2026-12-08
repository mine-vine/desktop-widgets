# Снимок или серия кадров окна виджетов в демо-режиме (без личных данных). См. docs/capture.md.
#   .\docs\capture\capture.ps1 -Out C:\tmp\desk.png -Target desk
#   .\docs\capture\capture.ps1 -Out C:\tmp\f\t.png -Target editor -Frames 60 -Ms 150 -Width 1000 -Eval "..."
param(
  [Parameter(Mandatory)][string]$Out,
  [ValidateSet('desk', 'editor')][string]$Target = 'editor',
  [string]$Eval = '', [int]$Frames = 1, [int]$Ms = 150, [int]$Width = 0, [int]$Delay = 7000,
  [string]$Demo = "$env:TEMP\desktop-widgets-demo"
)
$proj = Resolve-Path "$PSScriptRoot\..\.."
if (-not (Test-Path "$Demo\wallpaper.png")) { node "$proj\docs\capture\make-demo.js" $Demo | Out-Null }
# свежая папка настроек на каждый запуск
Remove-Item -Recurse -Force "$Demo\userdata" -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force "$Demo\userdata" | Out-Null
Copy-Item "$Demo\config.json", "$Demo\cover.png" "$Demo\userdata\" -Force
foreach ($v in 'WIDGETS_SNAPSHOT', 'WIDGETS_EVAL', 'WIDGETS_EDITOR_SNAPSHOT', 'WIDGETS_EDITOR_EVAL', 'WIDGETS_FRAME_WIDTH') { Remove-Item "Env:$v" -ErrorAction SilentlyContinue }
$env:WIDGETS_DEMO_DIR = "$Demo\userdata"; $env:WIDGETS_DEMO_WALLPAPER = "$Demo\wallpaper.png"
$env:WIDGETS_SNAPSHOT_DELAY = "$Delay"; $env:WIDGETS_FRAMES = "$Frames"; $env:WIDGETS_FRAME_MS = "$Ms"
if ($Width) { $env:WIDGETS_FRAME_WIDTH = "$Width" }
$argv = @('.')
if ($Target -eq 'desk') { $env:WIDGETS_SNAPSHOT = $Out; $env:WIDGETS_EVAL = $Eval; $argv += '--autostart' }
else { $env:WIDGETS_EDITOR_SNAPSHOT = $Out; $env:WIDGETS_EDITOR_EVAL = $Eval }
$last = if ($Frames -gt 1) { $Out -replace '\.png$', ('-{0:D3}.png' -f ($Frames - 1)) } else { $Out }
Remove-Item $last -ErrorAction SilentlyContinue
Start-Process "$proj\node_modules\electron\dist\electron.exe" -ArgumentList $argv -WorkingDirectory $proj | Out-Null
$limit = [int](($Delay + $Frames * $Ms) / 1000) + 60
for ($i = 0; $i -lt $limit -and -not (Test-Path $last); $i++) { Start-Sleep 1 }
Start-Sleep 1
Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$proj*" } | Stop-Process -Force
if (Test-Path $last) { "готово: $Out" } else { Write-Error 'кадры не сохранились' }
