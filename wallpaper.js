// Что сейчас нарисовано на рабочем столе — для эффекта стекла под виджетами.
// 1) Wallpaper Engine запущен → берём его текущие обои:
//    video  → сам видеофайл (стекло «живое»),
//    scene/web/прочее → превью проекта (квадрат из центра экрана, края заливаем крайним цветом; GIF анимируется).
// 2) Иначе → обычные обои Windows (TranscodedWallpaper).
const { app, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const desktop = require('./desktop');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));

// ---------- Wallpaper Engine ----------
let weConfigPath; // undefined = ещё не искали, null = не установлен
function findWeConfig() {
  if (weConfigPath !== undefined) return weConfigPath;
  weConfigPath = null;
  const libs = new Set(['C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam']);
  try {
    const out = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8', windowsHide: true });
    const m = /SteamPath\s+REG_SZ\s+(.+)/.exec(out);
    if (m) {
      const steam = path.normalize(m[1].trim());
      libs.add(steam);
      const vdf = fs.readFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8');
      for (const x of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(path.normalize(x[1].replace(/\\\\/g, '\\')));
    }
  } catch {}
  for (const lib of libs) {
    const p = path.join(lib, 'steamapps', 'common', 'wallpaper_engine', 'config.json');
    if (fs.existsSync(p)) { weConfigPath = p; break; }
  }
  return weConfigPath;
}

function weSelection() {
  const cfgPath = findWeConfig();
  if (!cfgPath || !desktop.hasWindowClass('WPEDesktopDX11Window')) return null;
  let cfg; try { cfg = readJson(cfgPath); } catch { return null; }
  for (const user of Object.values(cfg)) {
    const sel = user?.general?.wallpaperconfig?.selectedwallpapers;
    if (!sel) continue;
    const keys = Object.keys(sel).sort((a, b) => (b.includes('Monitor0') ? 1 : 0) - (a.includes('Monitor0') ? 1 : 0));
    for (const k of keys) {
      const file = sel[k]?.file;
      if (!file) continue;
      // в настройках бывает и project.json, и сам файл обоев (scene.pkg, видео, index.html) — проект лежит рядом
      const p = path.normalize(file);
      return /project\.json$/i.test(p) ? p : path.join(path.dirname(p), 'project.json');
    }
  }
  return null;
}

function edgeColor(file) {
  try {
    const img = nativeImage.createFromPath(file);
    if (img.isEmpty()) return '#000000';
    const s = img.resize({ width: 32, height: 32 }), bmp = s.toBitmap();
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      if (x > 1 && x < 30) continue; // только левый и правый края
      const i = (y * 32 + x) * 4; b += bmp[i]; g += bmp[i + 1]; r += bmp[i + 2]; n++;
    }
    return '#' + [r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('');
  } catch { return '#000000'; }
}

function weInfo() {
  const projFile = weSelection();
  if (!projFile || !fs.existsSync(projFile)) return null;
  const dir = path.dirname(projFile);
  let proj; try { proj = readJson(projFile); } catch { return null; }
  let type = (proj.type || '').toLowerCase();
  // пресет поверх другого проекта: тип берём у родителя
  if (!type && proj.dependency) {
    try { type = (readJson(path.join(dir, '..', proj.dependency, 'project.json')).type || '').toLowerCase(); } catch {}
  }
  const preview = proj.preview && path.join(dir, proj.preview);
  const title = proj.title || '';
  if (type === 'video' && proj.file && fs.existsSync(path.join(dir, proj.file))) {
    return { source: 'wallpaper-engine', type, title, kind: 'video', fit: 'cover', url: pathToFileURL(path.join(dir, proj.file)).href, paletteFile: preview };
  }
  if (preview && fs.existsSync(preview)) {
    return { source: 'wallpaper-engine', type, title, kind: 'image', fit: 'square', fill: edgeColor(preview), url: pathToFileURL(preview).href, paletteFile: preview };
  }
  return null;
}

// ---------- обычные обои Windows ----------
let wallCopy = null, wallMtime = 0;
function windowsInfo() {
  const src = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
  if (!fs.existsSync(src)) return null;
  // у файла нет расширения — копируем с .jpg, чтобы его поняли и Chromium, и nativeImage
  const m = fs.statSync(src).mtimeMs, ud = app.getPath('userData');
  if (m !== wallMtime || !wallCopy || !fs.existsSync(wallCopy)) {
    try {
      fs.readdirSync(ud).filter((f) => /^wallpaper-\d+\.jpg$/.test(f)).forEach((f) => fs.rmSync(path.join(ud, f)));
      wallCopy = path.join(ud, `wallpaper-${Math.round(m)}.jpg`);
      fs.copyFileSync(src, wallCopy); wallMtime = m;
    } catch { wallCopy = null; return null; }
  }
  return { source: 'windows', kind: 'image', fit: 'cover', url: pathToFileURL(wallCopy).href, paletteFile: wallCopy };
}

function info() {
  const d = screen.getPrimaryDisplay();
  // демо-режим для картинок в README: свои обои вместо настоящих
  const demo = process.env.WIDGETS_DEMO_WALLPAPER;
  if (demo) return { source: 'windows', kind: 'image', fit: 'cover', url: pathToFileURL(demo).href, paletteFile: demo, display: d.bounds, workArea: d.workArea };
  const w = weInfo() || windowsInfo() || { source: 'none', kind: 'image', url: null };
  return { ...w, display: d.bounds, workArea: d.workArea };
}

// Цвета обоев: средний и самый «сочный» — для темы «Под обои»
function palette() {
  const i = info();
  if (!i.paletteFile) return null;
  const img = nativeImage.createFromPath(i.paletteFile);
  if (img.isEmpty()) return null;
  const small = img.resize({ width: 48, height: 27, quality: 'good' });
  const { width, height } = small.getSize(), bmp = small.toBitmap();
  let r = 0, g = 0, b = 0, best = [128, 128, 128], bestScore = -1;
  for (let k = 0; k < width * height; k++) {
    const B = bmp[k * 4], G = bmp[k * 4 + 1], R = bmp[k * 4 + 2];
    r += R; g += G; b += B;
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B), sat = mx ? (mx - mn) / mx : 0;
    const score = sat * (mx / 255) * (mx > 60 ? 1 : 0.2);
    if (score > bestScore) { bestScore = score; best = [R, G, B]; }
  }
  const n = width * height, hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  // на почти бесцветных обоях «сочного» цвета нет — берём светлый нейтральный
  return { average: hex([r / n, g / n, b / n]), vivid: bestScore < 0.15 ? '#e8e8ee' : hex(best) };
}

// Отпечаток текущих обоев — чтобы заметить смену
function fingerprint() {
  const i = info();
  return JSON.stringify([i.source, i.url, i.fill, i.display, i.workArea]);
}

module.exports = { info, palette, fingerprint };
