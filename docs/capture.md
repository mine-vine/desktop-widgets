# Картинки и видео для README

Всё снимается в **демо-режиме**: отдельная папка настроек, свои обои, выдуманные треки и скрытое имя Wi-Fi,
поэтому личные фото, музыка, события и обои в кадр не попадают.

- `docs/capture/make-demo.js` — демо-набор: обои, три обложки треков, раскладка виджетов и примеры событий (на русском или английском).
- `docs/capture/capture.ps1` — запускает виджеты в демо-режиме и сохраняет снимок, серию кадров или видео.
- `docs/capture/scene-desk.js` — сценарий демо-видео: подробности погоды и системы, смена треков, перестановка виджетов.
- `docs/capture/record.js` — запись видео (подключается только при съёмке, в установщик не входит). Нужен `ffmpeg` в PATH.

Установленная версия виджетов на время съёмки должна быть закрыта (они делят одну блокировку «одна копия»).
Язык — параметр `-Lang ru|en`; картинки английского README лежат в `docs/images/en`.

```powershell
# рабочий стол (прозрачный фон — потом накладывается на обои)
.\docs\capture\capture.ps1 -Out C:\tmp\desk.png -Target desk -Lang en -Delay 9000
ffmpeg -i $env:TEMP\desktop-widgets-demo\wallpaper.png -i C:\tmp\desk.png -filter_complex "[0]crop=2560:1528:0:0[bg];[bg][1]overlay,scale=1280:-1" docs\images\en\desktop.png

# окно настройки с выбранным виджетом
.\docs\capture\capture.ps1 -Out C:\tmp\editor.png -Target editor -Lang en -Width 1400 -Eval "__editor.select('events-demo')"

# демо-видео (18 с, 30 кадров/с, сразу поверх обоев) и GIF-превью к нему
.\docs\capture\capture.ps1 -Out C:\tmp\demo.mp4 -Target desk -Lang en -Delay 9000 -Record 18 -Eval (Get-Content -Raw docs\capture\scene-desk.js)
ffmpeg -i C:\tmp\demo.mp4 -vf "fps=12,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" docs\images\en\demo.gif

# серия кадров → GIF (частоту кадров берите по фактическому времени съёмки)
.\docs\capture\capture.ps1 -Out C:\tmp\f\t.png -Target editor -Lang en -Frames 64 -Ms 150 -Width 1000 `
  -Eval "__editor.tab('theme'); let k=1; setInterval(()=>{ const p=document.querySelectorAll('.preset'); p[k++ % p.length].click() }, 1300)"
ffmpeg -framerate 5 -i C:\tmp\f\t-%03d.png -vf "crop=772:ih:0:0,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle" docs\images\en\themes.gif
```

В `-Eval` доступны `__editor` (окно настройки: `select(id)`, `tab('add'|'theme')`, `cfg`, `engine`)
и `__desk` (рабочий стол: `engine.openDetails(id)`, `engine.closeDetails()`, `cfg`). У виджетов демо-набора id вида `<тип>-demo`.

Переменные окружения, которые понимает приложение (только для съёмки):

| Переменная | Что делает |
|---|---|
| `WIDGETS_DEMO_DIR` | папка настроек вместо `%APPDATA%\desktop-widgets`, выдуманные треки, имя Wi-Fi «Home» |
| `WIDGETS_DEMO_WALLPAPER` | картинка вместо настоящих обоев |
| `WIDGETS_DEMO_TRACK_MS` | переключать демо-трек каждые N мс |
| `WIDGETS_SNAPSHOT` / `WIDGETS_EDITOR_SNAPSHOT` | куда сохранить снимок рабочего стола / окна настройки |
| `WIDGETS_EVAL` / `WIDGETS_EDITOR_EVAL` | JS, выполняемый перед снимком (или в начале записи) |
| `WIDGETS_SNAPSHOT_DELAY` | пауза перед снимком, мс |
| `WIDGETS_FRAMES`, `WIDGETS_FRAME_MS`, `WIDGETS_FRAME_WIDTH` | серия кадров: сколько, как часто, до какой ширины уменьшать |
| `WIDGETS_RECORD`, `WIDGETS_RECORD_SEC`, `WIDGETS_RECORD_FPS`, `WIDGETS_RECORD_BG` | видео: файл mp4, длительность, частота кадров, подложка-обои |
