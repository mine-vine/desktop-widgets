// Запись видео окна для README: кадры окна (с прозрачностью) → ffmpeg → mp4 поверх обоев.
// Подключается из main.js только при WIDGETS_RECORD (в установщик не входит).
//   WIDGETS_RECORD      = путь.mp4
//   WIDGETS_RECORD_SEC  = длительность, с (по умолчанию 20)
//   WIDGETS_RECORD_FPS  = кадров в секунду (по умолчанию 30)
//   WIDGETS_RECORD_BG   = картинка-подложка (обои); без неё — чёрный фон (для окна настройки не нужна)
//   WIDGETS_FRAME_WIDTH = ширина видео (по умолчанию 1280)
//   WIDGETS_RECORD_PRESET = пресет x264 (по умолчанию slow; для 2560 px нужен veryfast, иначе ffmpeg не успевает)
const { spawn } = require('child_process');

module.exports = function record(win) {
  const out = process.env.WIDGETS_RECORD;
  const sec = Number(process.env.WIDGETS_RECORD_SEC || 20), fps = Number(process.env.WIDGETS_RECORD_FPS || 30);
  const bg = process.env.WIDGETS_RECORD_BG || '';
  const W = Number(process.env.WIDGETS_FRAME_WIDTH || 1280);
  return new Promise((resolve) => {
    let last = null, H = 0, ff = null, n = 0;
    const start = (img) => {
      const s = img.getSize();
      H = Math.round((s.height * W) / s.width / 2) * 2;
      const input = ['-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${W}x${H}`, '-framerate', String(fps), '-i', '-'];
      const args = bg
        ? ['-y', '-loop', '1', '-framerate', String(fps), '-i', bg, ...input, '-filter_complex',
          `[0]scale=${W}:-2,crop=${W}:${H}:0:0[bg];[bg][1]overlay=shortest=1:alpha=premultiplied,format=yuv420p`]
        : ['-y', ...input, '-vf', 'format=yuv420p'];
      ff = spawn('ffmpeg', [...args, '-c:v', 'libx264', '-preset', process.env.WIDGETS_RECORD_PRESET || 'slow', '-crf', process.env.WIDGETS_RECORD_PRESET ? '14' : '20', '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'inherit'] });
      ff.on('close', resolve);
    };
    win.webContents.beginFrameSubscription(false, (img) => { last = img; });
    win.webContents.invalidate();
    let t0 = 0;
    const tick = setInterval(() => {
      if (!last) return;
      if (!ff) { start(last); t0 = Date.now(); }
      // по часам, а не по таймеру: если кадр готовился дольше, повторяем его — видео идёт в реальном времени
      const due = Math.min(sec * fps, Math.floor(((Date.now() - t0) * fps) / 1000) + 1);
      if (n >= due) return;
      const buf = last.resize({ width: W, height: H, quality: 'good' }).toBitmap();
      while (n < due) { ff.stdin.write(buf); n++; }
      if (n >= sec * fps) {
        clearInterval(tick);
        win.webContents.endFrameSubscription();
        ff.stdin.end();
      }
    }, 1000 / fps);
  });
};
