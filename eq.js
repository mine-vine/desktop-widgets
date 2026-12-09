'use strict';
// Настоящий эквалайзер звука через Equalizer APO (бесплатный системный аудиофильтр для Windows).
// Сами мы звук не обрабатываем: пишем свой файл фильтров в папку настроек Equalizer APO
// и один раз подключаем его строкой «Include:» в config.txt. Equalizer APO перечитывает файлы сам, сразу.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const FILE = 'desktopwidgets-eq.txt';
const BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const Q = 1.41;   // октава на полосу

let dir = null, found = false, error = null, lastText = null, demo = '';

// папка настроек: из реестра (её пишет установщик Equalizer APO), иначе стандартная
function locate() {
  return new Promise((resolve) => {
    // демо-копия никогда не трогает настоящий Equalizer APO: «установлен», только если есть <демо>\eqapo
    if (demo) { const d = path.join(demo, 'eqapo'); return resolve(fs.existsSync(d) ? d : null); }
    execFile('reg', ['query', 'HKLM\\SOFTWARE\\EqualizerAPO', '/v', 'ConfigPath'], { windowsHide: true }, (err, out) => {
      const m = !err && /ConfigPath\s+REG_\w+\s+(.+)/i.exec(out || '');
      const cands = [m && m[1].trim(), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'EqualizerAPO', 'config')].filter(Boolean);
      resolve(cands.find((d) => fs.existsSync(path.join(d, 'config.txt'))) || null);
    });
  });
}

async function refresh() {
  dir = await locate();
  found = !!dir;
  if (!found) error = null;
  return status();
}
const status = () => ({ found, error, dir });

const fmt = (n) => (Math.round(n * 10) / 10).toFixed(1);
// текст файла фильтров: предусилитель (минус самое большое усиление — чтобы громкие места не хрипели) + пиковые фильтры
function render({ enabled, bands }) {
  const g = BANDS.map((_, i) => Math.max(-12, Math.min(12, +bands?.[i] || 0)));
  // в самом файле — только ASCII: так его одинаково прочтёт любая версия Equalizer APO
  const lines = ['# Desktop Widgets equalizer. Written by the app - change the bands in the widget.'];
  if (!enabled || g.every((x) => x === 0)) return lines.concat('# off').join('\r\n') + '\r\n';
  const top = Math.max(0, ...g);
  if (top > 0) lines.push(`Preamp: -${fmt(top)} dB`);
  BANDS.forEach((f, i) => { if (g[i]) lines.push(`Filter: ON PK Fc ${f} Hz Gain ${fmt(g[i])} dB Q ${Q}`); });
  return lines.join('\r\n') + '\r\n';
}

// один раз дописываем в config.txt строку подключения нашего файла
function ensureInclude() {
  const cfg = path.join(dir, 'config.txt');
  const text = fs.readFileSync(cfg, 'utf8');
  if (text.toLowerCase().includes(FILE)) return;
  fs.appendFileSync(cfg, `${/\n$/.test(text) || !text ? '' : '\r\n'}# Desktop Widgets equalizer\r\nInclude: ${FILE}\r\n`);
}

function apply(state) {
  if (!found) return status();
  const text = render(state);
  if (text === lastText) return status();
  try {
    ensureInclude();
    fs.writeFileSync(path.join(dir, FILE), text);
    lastText = text; error = null;
  } catch (e) {
    error = e.code === 'EPERM' || e.code === 'EACCES' ? 'perm' : String(e.message || e);
  }
  return status();
}
// виджет эквалайзера удалили — выключаем фильтры, если файл наш есть
function off() {
  if (!found || !fs.existsSync(path.join(dir, FILE))) return;
  apply({ enabled: false, bands: [] });
}

module.exports = { BANDS, refresh, status, apply, off, render, setDemo: (d) => { demo = d || ''; } };
