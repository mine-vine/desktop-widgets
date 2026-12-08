// Desktop Widgets — главный процесс Electron
const {
  app, BrowserWindow, Tray, Menu, ipcMain, dialog, nativeImage, globalShortcut,
  screen, shell, session, desktopCapturer, net,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const sock = require('net');
const { spawn, execFile } = require('child_process');
const { pathToFileURL } = require('url');
const desktop = require('./desktop');

// папка настроек одна и та же у установленной версии и у запуска из исходников
// (WIDGETS_DEMO_DIR — отдельная папка для съёмки картинок в README, см. docs/capture.md)
const DEMO = process.env.WIDGETS_DEMO_DIR || '';
app.setPath('userData', DEMO || path.join(app.getPath('appData'), 'desktop-widgets'));
// при съёмке окно может быть закрыто другими окнами — Chromium тогда перестаёт его перерисовывать
if (DEMO) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

const PRELOAD = path.join(__dirname, 'preload.js');
// PowerShell не умеет читать из app.asar — в установленной версии скрипты лежат в app.asar.unpacked
const HELPERS = path.join(__dirname.replace(/app\.asar$/, 'app.asar.unpacked'), 'helpers');
// запуск вместе с Windows идёт с этим ключом: тогда окно настройки не открываем
const AUTOSTART = '--autostart';
let desk = null, editor = null, tray = null;
const all = () => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
const broadcast = (ch, data, except) => all().forEach((w) => { if (w.webContents !== except) w.webContents.send(ch, data); });

// ================= конфиг =================
// Хранится целиком в одном JSON. Структуру (тема + список виджетов) создаёт рендерер.
const configFile = path.join(app.getPath('userData'), 'config.json');
let config = null;
try { config = JSON.parse(fs.readFileSync(configFile, 'utf8')); } catch {}
let saveTimer = null;
const saveConfig = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFile(configFile, JSON.stringify(config, null, 2), () => {}), 300);
};
ipcMain.handle('config:get', () => config);
ipcMain.on('config:set', (e, cfg) => {
  const was = lang();
  config = cfg; saveConfig(); broadcast('config', cfg, e.sender);
  if (lang() !== was) applyLang();
  syncFloats();
});

// ================= язык =================
// config.lang: 'auto' (как в Windows) | 'ru' | 'en'. Окна читают язык при загрузке — при смене перезагружаем их.
function lang() {
  const l = config?.lang;
  if (l === 'ru' || l === 'en') return l;
  return /^(ru|be|uk|kk)/i.test(app.getPreferredSystemLanguages?.()[0] || app.getLocale()) ? 'ru' : 'en';
}
const T = (ru, en) => (lang() === 'en' ? en : ru);
ipcMain.on('lang:get', (e) => { e.returnValue = lang(); });
function applyLang() {
  desk?.reload();
  editor?.reload();
  floats.forEach((w) => w.reload());
  if (tray) { buildMenu(); tray.setToolTip('Desktop Widgets'); }
}

// ================= окно на рабочем столе =================
function createDesk() {
  const wa = screen.getPrimaryDisplay().workArea;
  desk = new BrowserWindow({
    x: wa.x, y: wa.y, width: wa.width, height: wa.height,
    frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: false, show: false, backgroundColor: '#00000000',
    title: 'Desktop Widgets', webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: false },
  });
  desktop.setRegion(desk, []); // до первой отрисовки окно «пустое» и не мешает кликам
  desk.loadFile(path.join(__dirname, 'renderer', 'desktop.html'));
  desk.once('ready-to-show', () => { desk.showInactive(); attachDesk(); });
  // клик по виджету поднимает окно над программами — сразу возвращаем его вниз
  desk.on('focus', () => { if (deskLive) try { desktop.sink(desk); } catch {} });
  desk.webContents.on('console-message', (e) => { if (e.level === 'error') console.error('[desk]', e.message); });
  desk.on('closed', () => { desk = null; if (!app.isQuitting) setTimeout(createDesk, 2000); });
  debugSnapshot(desk, 'WIDGETS_SNAPSHOT');
}
// Живое стекло: окно не встраивается в рабочий стол, а «принадлежит» ему и скрыто от захвата экрана,
// чтобы стекло могло снимать анимированные обои под собой. Авто — когда запущен Wallpaper Engine.
let deskLive = false;
function wantLive() {
  const mode = config?.theme?.liveGlass || 'auto';
  if (wallSource === null) wallSource = wallpaper.info().source;
  if (mode === 'off') return false;
  // «Авто»: живое стекло, если на рабочем столе есть окно Wallpaper Engine — даже если его настройки прочитать не вышло
  if (weRunning === null) weRunning = desktop.hasWindowClass('WPEDesktopDX11Window');
  return mode === 'on' || wallSource === 'wallpaper-engine' || weRunning;
}
function attachDesk() {
  if (!desk) return;
  const was = deskLive;
  deskLive = wantLive();
  try {
    if (deskLive) deskLive = desktop.own(desk);           // не вышло — откатываемся к встраиванию
    if (!deskLive) { desktop.disown(desk); desktop.attach(desk); }
  } catch (e) { console.error('attach:', e); }
  if (was !== deskLive) sendWallpaper();
}
// после перезапуска Проводника рабочий стол новый — встраиваемся заново; живое окно держим внизу
setInterval(() => {
  // свернуть виджеты нельзя (у окон нет кнопки на панели задач — вернуть было бы нечем): Win+D и т.п. — разворачиваем обратно
  for (const w of [desk, ...floats.values()]) if (w && !w.isDestroyed() && w.isMinimized()) w.showInactive();
  if (!desk || !desk.isVisible()) return;
  try {
    if (deskLive !== wantLive()) attachDesk();
    else if (deskLive ? !desktop.isOwned(desk) : !desktop.isAttached(desk)) attachDesk();
    else if (deskLive && !desktop.isSunk(desk)) desktop.sink(desk);
  } catch {}
}, 1000);
function fitDeskToScreen() {
  if (!desk) return;
  const wa = screen.getPrimaryDisplay().workArea;
  if (!deskLive) desktop.detach(desk);
  desk.setBounds(wa);
  attachDesk();
  sendWallpaper();
}

// ================= виджеты поверх всех окон =================
// Виджет с options.onTop рисуется не на рабочем столе, а в своём маленьком окне поверх программ.
// Окно можно перетаскивать за карточку; место запоминаем в float-pos.json.
const floats = new Map();   // id виджета → окно
const floatPosFile = path.join(app.getPath('userData'), 'float-pos.json');
let floatPos = {};
try { floatPos = JSON.parse(fs.readFileSync(floatPosFile, 'utf8')) || {}; } catch {}
let floatPosTimer = null;
const saveFloatPos = () => {
  clearTimeout(floatPosTimer);
  floatPosTimer = setTimeout(() => fs.writeFile(floatPosFile, JSON.stringify(floatPos), () => {}), 500);
};
const FLOAT_PAD = 24;   // = W.MARGIN: карточка стоит с таким отступом от края окна (как клетка 0 на столе)
const cellSpan = (n) => n * 100 + (n - 1) * 14;   // = W.span
function floatBounds(w) {
  const s = config?.theme?.scale || 1;
  const width = Math.round((cellSpan(w.w) + 2 * FLOAT_PAD) * s), height = Math.round((cellSpan(w.h) + 2 * FLOAT_PAD) * s);
  // по умолчанию — там же, где виджет стоял на рабочем столе
  const wa = screen.getPrimaryDisplay().workArea;
  const p = floatPos[w.id] || { x: wa.x + Math.round(w.x * 114 * s), y: wa.y + Math.round(w.y * 114 * s) };
  // экран могли отключить — возвращаем окно в видимую область
  const d = screen.getDisplayMatching({ x: p.x, y: p.y, width, height }).workArea;
  const x = Math.min(Math.max(p.x, d.x - FLOAT_PAD * s), d.x + d.width - width + FLOAT_PAD * s);
  const y = Math.min(Math.max(p.y, d.y - FLOAT_PAD * s), d.y + d.height - height + FLOAT_PAD * s);
  return { x: Math.round(x), y: Math.round(y), width, height };
}
function syncFloats() {
  const want = new Map((config?.widgets || []).filter((w) => w.options?.onTop === true).map((w) => [w.id, w]));
  for (const [id, win] of floats) if (!want.has(id)) { floats.delete(id); win.destroy(); }
  for (const [id, w] of want) {
    const b = floatBounds(w);
    const old = floats.get(id);
    if (old) {
      const cur = old.getBounds();
      if (cur.width !== b.width || cur.height !== b.height) old.setBounds({ x: cur.x, y: cur.y, width: b.width, height: b.height });
      continue;
    }
    const win = new BrowserWindow({
      ...b, frame: false, transparent: true, resizable: false, minimizable: false, maximizable: false,
      fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, show: false, backgroundColor: '#00000000',
      title: 'Desktop Widgets', webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: false },
    });
    desktop.setRegion(win, []);   // до отрисовки окно не перехватывает клики
    win.loadFile(path.join(__dirname, 'renderer', 'float.html'), { query: { id } });
    // «поверх всех» включаем уже у показанного окна — до показа Windows этот флаг теряет
    win.once('ready-to-show', () => { win.showInactive(); win.setAlwaysOnTop(true, 'screen-saver'); });
    win.webContents.on('console-message', (e) => { if (e.level === 'error') console.error('[float]', e.message); });
    win.on('closed', () => { if (floats.get(id) === win) floats.delete(id); });
    floats.set(id, win);
  }
}

// Перетаскивание окна «поверх всех»: пока кнопка мыши зажата на карточке, окно едет за курсором.
// (CSS-область перетаскивания не годится: в ней перестают нажиматься кнопки виджета)
let floatDrag = null;
const stopFloatDrag = () => { if (floatDrag) { clearInterval(floatDrag.timer); floatDrag = null; } };
ipcMain.on('float:drag', (e, on) => {
  stopFloatDrag();
  const win = BrowserWindow.fromWebContents(e.sender);
  const id = [...floats].find(([, w]) => w === win)?.[0];
  if (!on || !id) return;
  const c = screen.getCursorScreenPoint(), [wx, wy] = win.getPosition();
  const dx = c.x - wx, dy = c.y - wy, t0 = Date.now();
  const timer = setInterval(() => {
    if (win.isDestroyed() || Date.now() - t0 > 60000) return stopFloatDrag();   // страховка, если отпускание потерялось
    const p = screen.getCursorScreenPoint();
    win.setPosition(p.x - dx, p.y - dy);
    floatPos[id] = { x: p.x - dx, y: p.y - dy }; saveFloatPos();
  }, 16);
  floatDrag = { timer };
});

// Форма окна = прямоугольники виджетов: клики мимо виджетов уходят на рабочий стол.
ipcMain.on('region:set', (e, rects) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || (win !== desk && ![...floats.values()].includes(win))) return;
  const k = screen.getPrimaryDisplay().scaleFactor * win.webContents.getZoomFactor();
  try {
    desktop.setRegion(win, rects.map((r) => ({
      x: Math.round(r.x * k), y: Math.round(r.y * k), w: Math.round(r.w * k), h: Math.round(r.h * k), r: Math.round(r.r * k),
    })));
  } catch (err) { console.error('region:', err); }
});

function toggleDesk() {
  if (!desk) return;
  if (desk.isVisible()) desk.hide(); else { desk.showInactive(); attachDesk(); }
}

// ================= редактор =================
function openEditor() {
  if (editor) { editor.show(); editor.focus(); return; }
  editor = new BrowserWindow({
    width: 1400, height: 880, minWidth: 1100, minHeight: 680, title: 'Desktop Widgets',
    backgroundColor: '#09090b', autoHideMenuBar: true, icon: appIcon(), show: false,
    // свой заголовок окна: системные кнопки рисуются поверх тёмной полосы
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0d0d10', symbolColor: '#d4d4d8', height: 47 },
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: false },
  });
  editor.loadFile(path.join(__dirname, 'renderer', 'editor.html'));
  editor.once('ready-to-show', () => editor.show());
  editor.webContents.on('console-message', (e) => { if (e.level === 'error') console.error('[editor]', e.message); });
  editor.on('closed', () => { editor = null; });
  debugSnapshot(editor, 'WIDGETS_EDITOR_SNAPSHOT');
}
ipcMain.on('editor:open', openEditor);

// отладка: WIDGETS_SNAPSHOT / WIDGETS_EDITOR_SNAPSHOT = путь.png, WIDGETS_EVAL / WIDGETS_EDITOR_EVAL = JS до снимка
function debugSnapshot(win, envName) {
  const out = process.env[envName];
  if (!out) return;
  setTimeout(async () => {
    const js = process.env[envName.replace('SNAPSHOT', 'EVAL')];
    // WIDGETS_RECORD: видео вместо снимков (docs/capture/record.js); сценарий запускается вместе с записью
    if (process.env.WIDGETS_RECORD) {
      const rec = require('./docs/capture/record.js')(win);
      if (js) setTimeout(() => win.webContents.executeJavaScript(js).catch((e) => console.error('eval failed', e)), 300);
      await rec;
      fs.writeFileSync(process.env.WIDGETS_RECORD + '.done', '');
      return;
    }
    if (js) await win.webContents.executeJavaScript(js).then((r) => console.log('eval ok', envName, r), (e) => console.error('eval failed', envName, e));
    win.webContents.invalidate();
    await new Promise((r) => setTimeout(r, 1200));
    // WIDGETS_FRAMES = N: серия кадров (out-000.png, out-001.png…) раз в WIDGETS_FRAME_MS — для GIF в README
    const frames = Number(process.env.WIDGETS_FRAMES || 1), every = Number(process.env.WIDGETS_FRAME_MS || 100);
    for (let i = 0; i < frames; i++) {
      const t = Date.now();
      const file = frames > 1 ? out.replace(/.png$/i, '-' + String(i).padStart(3, '0') + '.png') : out;
      win.webContents.invalidate();
      let img = await win.webContents.capturePage();
      // WIDGETS_FRAME_WIDTH: уменьшить кадр до сохранения — так серия снимается заметно быстрее
      if (process.env.WIDGETS_FRAME_WIDTH) img = img.resize({ width: Number(process.env.WIDGETS_FRAME_WIDTH), quality: 'good' });
      fs.writeFileSync(file, img.toPNG());
      await new Promise((r) => setTimeout(r, Math.max(0, every - (Date.now() - t))));
    }
    console.log('snapshot saved', envName);
  }, Number(process.env.WIDGETS_SNAPSHOT_DELAY || 8000));
}

// ================= трей =================
// иконка окна: та же, что у установщика (build/icon.png), иначе — нарисованная для трея
function appIcon() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png'));
  return img.isEmpty() ? trayIcon() : img;
}
function trayIcon() {
  const s = 32, buf = Buffer.alloc(s * s * 4);
  const boxes = [[3, 3, 14, 14], [17, 3, 28, 14], [3, 17, 14, 28], [17, 17, 28, 28]];
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const i = (y * s + x) * 4;
    const hit = boxes.findIndex(([x0, y0, x1, y1]) => {
      if (x < x0 || x > x1 || y < y0 || y > y1) return false;
      const cx = Math.min(Math.max(x, x0 + 3), x1 - 3), cy = Math.min(Math.max(y, y0 + 3), y1 - 3);
      return (x - cx) ** 2 + (y - cy) ** 2 <= 9.5;
    });
    if (hit >= 0) {
      const red = hit === 0;
      buf[i] = red ? 58 : 245; buf[i + 1] = red ? 73 : 240; buf[i + 2] = red ? 229 : 240; buf[i + 3] = 255;
    }
  }
  return nativeImage.createFromBitmap(buf, { width: s, height: s });
}
const loginArgs = () => (app.isPackaged ? { args: [AUTOSTART] } : { path: process.execPath, args: [path.resolve(__dirname), AUTOSTART] });
function buildMenu() {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: T('Настроить виджеты…', 'Customize widgets…'), click: openEditor },
    { label: T('Показать / скрыть  (Ctrl+Alt+W)', 'Show / hide  (Ctrl+Alt+W)'), click: toggleDesk },
    { type: 'separator' },
    {
      label: T('Запускать вместе с Windows', 'Start with Windows'), type: 'checkbox', checked: app.getLoginItemSettings(loginArgs()).openAtLogin,
      click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked, ...loginArgs() }),
    },
    {
      label: T('Язык', 'Language'), submenu: [['auto', T('Как в Windows', 'Same as Windows')], ['ru', 'Русский'], ['en', 'English']].map(([v, label]) => ({
        label, type: 'radio', checked: (config?.lang || 'auto') === v,
        click: () => { const was = lang(); config = { ...config, lang: v }; saveConfig(); broadcast('config', config); if (lang() !== was) applyLang(); else buildMenu(); },
      })),
    },
    { label: T('Перезагрузить виджеты', 'Reload widgets'), click: () => desk?.reload() },
    { label: T('Выход', 'Quit'), click: () => app.quit() },
  ]));
}

// ================= медиа (Windows Media Session) =================
let mediaProc = null, lastMedia = { active: false }, lastThumb = null;
function startMedia() {
  if (DEMO) return demoMedia();
  mediaProc = spawn('powershell.exe', ['-NoProfile', '-NoLogo', '-ExecutionPolicy', 'Bypass', '-File', path.join(HELPERS, 'media.ps1')], { windowsHide: true });
  lineReader(mediaProc, (m) => {
    if ('thumb' in m) lastThumb = m.thumb;
    lastMedia = m;
    broadcast('media', m);
  });
  mediaProc.on('exit', () => { mediaProc = null; if (!app.isQuitting) setTimeout(startMedia, 3000); });
}
// демо-режим: выдуманные треки с обложками из папки демо (cover.png, cover2.png…), позиция идёт сама.
// «Следующий трек» (кнопка виджета или WIDGETS_DEMO_TRACK_MS) меняет трек — видно, как акцент следует за обложкой.
let demoNext = null;
function demoMedia() {
  const tracks = [['Northern Lights', 'Aurora Waves', 'cover.png'], ['Deep Blue', 'Tidal Echo', 'cover2.png'], ['Evergreen', 'Forest Avenue', 'cover3.png']]
    .map(([title, artist, f]) => { try { return { title, artist, thumb: 'data:image/png;base64,' + fs.readFileSync(path.join(DEMO, f)).toString('base64') }; } catch { return null; } })
    .filter(Boolean);
  if (!tracks.length) tracks.push({ title: 'Northern Lights', artist: 'Aurora Waves', thumb: null });
  let i = 0, t0 = Date.now() - 83000;
  const tick = (changed) => {
    const t = tracks[i % tracks.length];
    lastThumb = t.thumb;
    lastMedia = { active: true, title: t.title, artist: t.artist, album: 'Demo', app: 'Spotify.exe', status: 'Playing', pos: ((Date.now() - t0) / 1000) % 214, dur: 214, key: 'demo' + i };
    if (changed) lastMedia.thumb = t.thumb;
    broadcast('media', lastMedia);
  };
  demoNext = (d = 1) => { i = (i + d + tracks.length) % tracks.length; t0 = Date.now(); tick(true); };
  tick(true); setInterval(() => tick(false), 5000);
  if (process.env.WIDGETS_DEMO_TRACK_MS) setInterval(() => demoNext(), Number(process.env.WIDGETS_DEMO_TRACK_MS));
}
ipcMain.handle('media:get', () => ({ ...lastMedia, thumb: lastThumb }));
ipcMain.on('media:cmd', (_e, cmd) => {
  if (demoNext && (cmd === 'next' || cmd === 'prev')) return demoNext(cmd === 'next' ? 1 : -1);
  if (mediaProc && ['toggle', 'next', 'prev'].includes(cmd)) mediaProc.stdin.write(cmd + '\n');
});

function lineReader(proc, onJson) {
  let acc = '';
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (d) => {
    acc += d;
    let n;
    while ((n = acc.indexOf('\n')) >= 0) {
      const line = acc.slice(0, n).trim(); acc = acc.slice(n + 1);
      if (line.startsWith('{')) { try { onJson(JSON.parse(line)); } catch {} }
    }
  });
  proc.stderr.on('data', () => {});
}

// ================= батареи Bluetooth (кэш, опрос раз в 3 мин) =================
// прошлый результат храним на диске: опрос идёт ~20 с, а показать хочется сразу
const btFile = path.join(app.getPath('userData'), 'bt-cache.json');
let btCache = null, btBusy = false;
try { btCache = JSON.parse(fs.readFileSync(btFile, 'utf8')); } catch {}
function pollBt() {
  if (btBusy) return; btBusy = true;
  execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HELPERS, 'bt-battery.ps1')],
    { windowsHide: true, timeout: 90000, encoding: 'utf8' }, (_err, out) => {
      btBusy = false;
      try {
        const r = JSON.parse((out || '').trim() || '[]'); btCache = Array.isArray(r) ? r : [r];
        fs.writeFile(btFile, JSON.stringify(btCache), () => {});
      } catch { btCache = btCache || []; }
      broadcast('bt', btCache);
    });
}
ipcMain.handle('bt:get', () => btCache);

// ================= нагрузка системы (раз в 2 с всем окнам) =================
// hist — последние 3 минуты (CPU и память в %) для графиков в подробностях виджета «Система»
let prevCpu = os.cpus(), lastSys = null, sysHist = [];
const cpuInfo = { model: (os.cpus()[0]?.model || '').replace(/\s+/g, ' ').replace(/\((R|TM)\)/gi, '').trim(), cores: os.cpus().length };
function pollSys() {
  const cur = os.cpus();
  let idle = 0, total = 0;
  cur.forEach((c, i) => {
    const p = prevCpu[i]?.times || c.times, t = (k) => c.times[k] - p[k];
    idle += t('idle'); total += t('user') + t('nice') + t('sys') + t('idle') + t('irq');
  });
  prevCpu = cur;
  let disk = null;
  try { const s = fs.statfsSync((process.env.SystemDrive || 'C:') + '\\'); disk = { total: s.blocks * s.bsize, free: s.bavail * s.bsize }; } catch {}
  const cpu = total ? Math.round(100 * (1 - idle / total)) : 0, mem = { total: os.totalmem(), free: os.freemem() };
  sysHist = [...sysHist, { c: cpu, m: Math.round((1 - mem.free / mem.total) * 100) }].slice(-90);
  lastSys = { cpu, mem, disk, uptime: os.uptime(), hist: sysHist, ...cpuInfo };
  broadcast('sys', lastSys);
}
ipcMain.handle('sys:get', () => lastSys);

// ================= сеть: скорость, Wi-Fi, пинг =================
let netProc = null, lastNet = { down: 0, up: 0, ssid: '', ping: null, history: [] };
function startNet() {
  netProc = spawn('powershell.exe', ['-NoProfile', '-NoLogo', '-ExecutionPolicy', 'Bypass', '-File', path.join(HELPERS, 'net.ps1')], { windowsHide: true });
  let prev = null;
  lineReader(netProc, (m) => {
    if (prev && m.t > prev.t) {
      const dt = (m.t - prev.t) / 1000;
      lastNet.down = Math.max(0, (m.rx - prev.rx) / dt);
      lastNet.up = Math.max(0, (m.tx - prev.tx) / dt);
      lastNet.history = [...lastNet.history, { d: lastNet.down, u: lastNet.up }].slice(-60);
    }
    if ('ssid' in m) lastNet.ssid = DEMO && m.ssid ? 'Home' : m.ssid; // в демо-режиме не светим имя сети
    prev = m;
    broadcast('net', lastNet);
  });
  netProc.on('exit', () => { netProc = null; if (!app.isQuitting) setTimeout(startNet, 3000); });
}
function pollPing() {
  const t0 = process.hrtime.bigint();
  const s = sock.connect({ host: '1.1.1.1', port: 443, timeout: 3000 });
  const done = (ok) => { s.destroy(); lastNet.ping = ok ? Number(process.hrtime.bigint() - t0) / 1e6 : null; };
  s.once('connect', () => done(true)); s.once('timeout', () => done(false)); s.once('error', () => done(false));
}
ipcMain.handle('net:get', () => lastNet);

// ================= обои (для эффекта стекла): Windows или Wallpaper Engine =================
const wallpaper = require('./wallpaper');
let wallSource = null, weRunning = null; // кэш: проверяется раз в 5 с
// live: окно скрыто от захвата → рабочий стол может снимать экран под стеклом (редактор — нет)
const wallpaperInfo = (forDesk = true) => ({ ...wallpaper.info(), live: forDesk && deskLive });
ipcMain.handle('wallpaper:get', (e) => wallpaperInfo(!!desk && e.sender === desk.webContents));
ipcMain.handle('wallpaper:palette', () => wallpaper.palette());
// источник для захвата: основной экран
// стекло снимает весь экран (запасной путь) → окно виджетов надо прятать от захвата, иначе оно увидит само себя
ipcMain.on('desk:exclude-capture', (e, on) => {
  if (!desk || e.sender !== desk.webContents) return;
  try { desktop.setCaptureExcluded(desk, !!on && deskLive); } catch (err) { console.error('exclude:', err); }
});
// window — само окно рабочего стола (обои + значки, без программ поверх); screen — запасной: весь экран
ipcMain.handle('wallpaper:capture-source', async () => {
  const id = String(screen.getPrimaryDisplay().id);
  const list = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
  let host = 0; try { host = desktop.findDesktopHost(); } catch {}
  return { window: host ? `window:${host}:0` : null, screen: (list.find((s) => s.display_id === id) || list[0])?.id || null };
});
function sendWallpaper() {
  if (desk) desk.webContents.send('wallpaper', wallpaperInfo(true));
  if (editor) editor.webContents.send('wallpaper', wallpaperInfo(false));
}
let wallPrint = '';
setInterval(() => {
  try { weRunning = desktop.hasWindowClass('WPEDesktopDX11Window'); } catch {}
  const fp = wallpaper.fingerprint();
  if (wallPrint && fp !== wallPrint) { wallSource = wallpaper.info().source; sendWallpaper(); }
  wallPrint = fp;
}, 5000);

// ================= разное =================
ipcMain.handle('photos:pick', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    title: T('Выберите фотографии', 'Choose photos'), properties: ['openFile', 'multiSelections'],
    filters: [{ name: T('Изображения', 'Images'), extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'] }],
  });
  return r.canceled ? null : r.filePaths.map((p) => pathToFileURL(p).href);
});

// Быстрый запуск: выбрать программу/файл/папку → имя + иконка
ipcMain.handle('launcher:pick', async (e, kind) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    title: kind === 'folder' ? T('Выберите папку', 'Choose a folder') : T('Выберите программу или файл', 'Choose an app or file'),
    properties: [kind === 'folder' ? 'openDirectory' : 'openFile'],
    filters: kind === 'folder' ? [] : [{ name: T('Программы и ярлыки', 'Apps and shortcuts'), extensions: ['exe', 'lnk', 'url', 'bat', 'cmd'] }, { name: T('Все файлы', 'All files'), extensions: ['*'] }],
  });
  if (r.canceled) return null;
  const p = r.filePaths[0];
  return { name: path.basename(p).replace(/\.(exe|lnk|url|bat|cmd)$/i, ''), target: p, icon: (await iconsFor([p]))[0] };
});
// Иконки ярлыков такими, как их рисует Проводник (helpers/icons.ps1): у .lnk Electron отдаёт общую заглушку,
// а у ярлыков приложений из Store вообще нет пути к .exe. Запасной путь — app.getFileIcon.
function iconsFor(paths) {
  return new Promise((resolve) => {
    const out = paths.map(() => null);
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HELPERS, 'icons.ps1'), '64', ...paths],
      { windowsHide: true, timeout: 20000, maxBuffer: 16 * 1024 * 1024 }, async (_err, stdout) => {
        for (const line of String(stdout || '').split(/\r?\n/)) {
          try { const o = JSON.parse(line); if (o.data) out[o.i] = o.data; } catch {}
        }
        for (let i = 0; i < paths.length; i++) {
          if (!out[i]) try { out[i] = (await app.getFileIcon(paths[i], { size: 'large' })).toDataURL(); } catch {}
        }
        resolve(out);
      });
  });
}
ipcMain.handle('launcher:icons', (_e, targets) => {
  if (!Array.isArray(targets)) return [];
  const ok = targets.map((t) => typeof t === 'string' && t && !/^https?:/i.test(t) && fs.existsSync(t));
  const list = targets.filter((_, i) => ok[i]);
  return iconsFor(list).then((icons) => { let k = 0; return ok.map((v) => (v ? icons[k++] : null)); });
});
ipcMain.on('launcher:open', (_e, target) => {
  if (typeof target !== 'string' || !target) return;
  if (/^https?:\/\//i.test(target)) shell.openExternal(target);
  else shell.openPath(target);
});

// JSON из интернета для виджетов, которым мешает CORS (только разрешённые адреса)
const FETCH_ALLOW = ['www.cbr-xml-daily.ru'];
ipcMain.handle('fetch:json', async (_e, url) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !FETCH_ALLOW.includes(u.host)) throw new Error('host not allowed');
  const r = await net.fetch(url);
  return r.json();
});
// Календарь по ICS-ссылке (адрес вводит сам пользователь; webcal:// = https://). Только текст, до 8 МБ.
ipcMain.handle('fetch:text', async (_e, url) => {
  const u = new URL(String(url).trim().replace(/^webcal:\/\//i, 'https://'));
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad url');
  const r = await net.fetch(u.href, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const text = await r.text();
  if (text.length > 8e6 || !/BEGIN:VCALENDAR/.test(text.slice(0, 2000))) throw new Error('not a calendar');
  return text;
});

// ================= старт =================
app.whenReady().then(() => {
  app.setAppUserModelId('com.desktopwidgets.app'); // = appId установщика, как у ярлыка
  // визуализатор: звук системы (loopback) без диалога выбора экрана
  session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((s) => cb({ video: s[0], audio: 'loopback' })).catch(() => cb({}));
  });
  createDesk();
  syncFloats();
  tray = new Tray(trayIcon());
  tray.setToolTip('Desktop Widgets');
  tray.on('click', openEditor);
  buildMenu();
  globalShortcut.register('Control+Alt+W', toggleDesk);
  startMedia(); startNet();
  pollSys(); setInterval(pollSys, 2000);
  pollBt(); setInterval(pollBt, 3 * 60 * 1000);
  pollPing(); setInterval(pollPing, 5000);
  screen.on('display-metrics-changed', fitDeskToScreen);
  screen.on('display-added', fitDeskToScreen); screen.on('display-removed', fitDeskToScreen);
  // запуск по ярлыку открывает окно настройки; автозапуск с Windows — только виджеты
  if (process.env.WIDGETS_EDITOR_SNAPSHOT || !process.argv.includes(AUTOSTART)) openEditor();
});
// повторный запуск (ярлык, когда виджеты уже работают) — просто показать окно настройки
app.on('second-instance', openEditor);
app.on('before-quit', () => { app.isQuitting = true; mediaProc?.kill(); netProc?.kill(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', (e) => e.preventDefault());
