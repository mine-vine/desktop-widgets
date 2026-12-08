# Картинки для README

Картинки снимаются в **демо-режиме**: отдельная папка настроек, свои обои, выдуманный трек и скрытое имя Wi-Fi,
поэтому личные фото, музыка и обои в кадр не попадают.

- `docs/capture/make-demo.js` — создаёт демо-набор: обои, обложку трека и раскладку виджетов.
- `docs/capture/capture.ps1` — запускает виджеты в демо-режиме и сохраняет снимок или серию кадров.

Установленная версия виджетов на время съёмки должна быть закрыта (они делят одну блокировку «одна копия»).

```powershell
# рабочий стол (прозрачный фон — потом накладывается на обои)
.\docs\capture\capture.ps1 -Out C:\tmp\desk.png -Target desk -Delay 9000
ffmpeg -i $env:TEMP\desktop-widgets-demo\wallpaper.png -i C:\tmp\desk.png -filter_complex "[0]crop=2560:1528:0:0[bg];[bg][1]overlay,scale=1280:-1" docs\images\desktop.png

# окно настройки с выбранным виджетом
.\docs\capture\capture.ps1 -Out C:\tmp\editor.png -Target editor -Eval "__editor.select('media-demo')"

# серия кадров → GIF (частоту кадров берите по фактическому времени съёмки)
.\docs\capture\capture.ps1 -Out C:\tmp\f\t.png -Target editor -Frames 64 -Ms 150 -Width 1000 `
  -Eval "document.querySelector('[data-tab=theme]').click(); let k=1; setInterval(()=>{ const p=document.querySelectorAll('.preset'); p[k++ % p.length].click() }, 1300)"
ffmpeg -framerate 6 -i C:\tmp\f\t-%03d.png -vf "crop=772:ih:0:0,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle" docs\images\themes.gif
```

Переменные окружения, которые понимает приложение (только для съёмки):

| Переменная | Что делает |
|---|---|
| `WIDGETS_DEMO_DIR` | папка настроек вместо `%APPDATA%\desktop-widgets`, выдуманный трек, имя Wi-Fi «Home» |
| `WIDGETS_DEMO_WALLPAPER` | картинка вместо настоящих обоев |
| `WIDGETS_SNAPSHOT` / `WIDGETS_EDITOR_SNAPSHOT` | куда сохранить снимок рабочего стола / окна настройки |
| `WIDGETS_EVAL` / `WIDGETS_EDITOR_EVAL` | JS, выполняемый перед снимком |
| `WIDGETS_SNAPSHOT_DELAY` | пауза перед снимком, мс |
| `WIDGETS_FRAMES`, `WIDGETS_FRAME_MS`, `WIDGETS_FRAME_WIDTH` | серия кадров: сколько, как часто, до какой ширины уменьшать |
