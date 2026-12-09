// Desktop Widgets — главный процесс Electron
const {
  app, BrowserWindow, Tray, Menu, ipcMain, dialog, nativeImage, globalShortcut,
  screen, shell, session, desktopCapturer, net, clipboard,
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
  syncFloats(); syncIsland(); syncEq();
});

// ================= эквалайзер (Equalizer APO) =================
// Источник правды — настройки виджета «Эквалайзер» в конфиге; пока тянут ползунок — eq:live без сохранения.
const eq = require('./eq');
eq.setDemo(DEMO);
const eqWidget = () => config?.widgets?.find((w) => w.type === 'equalizer');
function syncEq() {
  const w = eqWidget();
  if (!w) return eq.off();
  const st = eq.apply({ enabled: w.options?.enabled !== false, bands: w.options?.bands || [] });
  if (st.error) broadcast('eq', st);
}
ipcMain.handle('eq:status', async (_e, recheck) => { if (recheck) { await eq.refresh(); syncEq(); } return eq.status(); });
ipcMain.handle('eq:live', (_e, s) => eq.apply(s));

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
  island?.reload();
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
  if (weRunning === null) weRunning = desktop.hasWindowClass(desktop.WE_WINDOW);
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
  if (island) island.setBounds(islandBounds());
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

// ================= островок сверху экрана =================
// Тонкая линия у верхнего края (прозрачна для мыши): прогресс таймера, трек, скорое событие.
// Одиночное нажатие клавиши (по умолчанию правый Alt) раскрывает панель; Esc или та же клавиша — сворачивает.
// В полноэкранных программах островок прячется целиком.
let island = null, islandOpen = false, islandTimer = null, islandFs = false, islandRect = null;
const ISLAND = { w: 460, h: 420 };   // DIP; панель внутри меньше — лишнее прозрачно и не ловит клики (регион)
// volKeys — клавиши громкости показывают пилюлю островка вместо плашки Windows; clipboard — история буфера в панели;
// dndMeetings — «Не беспокоить» само включается, пока идёт встреча из календаря
const islandCfg = () => ({ enabled: false, key: 'ralt', volKeys: true, clipboard: true, dndMeetings: true, notifications: true, ...(config?.island || {}) });
function islandBounds() {
  const d = screen.getPrimaryDisplay().bounds;
  return { x: Math.round(d.x + (d.width - ISLAND.w) / 2), y: d.y, width: ISLAND.w, height: ISLAND.h };
}
function syncIsland() {
  if (!islandCfg().enabled) {
    if (island) { const w = island; island = null; islandOpen = false; w.destroy(); }
    clearInterval(islandTimer); islandTimer = null;
    syncVolKeys(); syncClip(); syncNotif();
    return;
  }
  if (!island) {
    const win = new BrowserWindow({
      ...islandBounds(), frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
      fullscreenable: false, skipTaskbar: true, hasShadow: false, focusable: false, alwaysOnTop: true, show: false,
      backgroundColor: '#00000000', title: 'Desktop Widgets', webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: false },
    });
    island = win; islandOpen = false;
    win.setIgnoreMouseEvents(true);   // свёрнутый — только линия, клики проходят к программам под ней
    win.loadFile(path.join(__dirname, 'renderer', 'island.html'));
    win.once('ready-to-show', () => { if (!islandFs) win.showInactive(); win.setAlwaysOnTop(true, 'screen-saver'); });
    win.webContents.on('console-message', (e) => { if (e.level === 'error') console.error('[island]', e.message); });
    win.on('closed', () => { if (island === win) { island = null; islandOpen = false; } });
    debugSnapshot(win, 'WIDGETS_ISLAND_SNAPSHOT');
    volume('get');   // помощник громкости запускается ~2.5 с (компиляция) — заранее, чтобы пилюля показала уровень сразу
  }
  if (!islandTimer) islandTimer = setInterval(islandTick, 30);
  syncVolKeys(); syncClip(); syncNotif();
}
// клики окно ловит, только когда есть что нажимать: панель, пилюля громкости или карточка с кнопками
let islandHover = false, islandCard = false;
const islandMouse = () => island?.setIgnoreMouseEvents(!(islandOpen || islandHover || islandCard));
function setIslandOpen(open) {
  if (!island || islandOpen === open) return;
  islandOpen = open; islandHover = false;
  islandMouse();
  if (!open) islandFocus(false);
  kb.mouse = true;   // кнопка, которой открыли, ещё может быть зажата — «клик мимо» считаем со следующего нажатия
  island.webContents.send('island', { open, hover: false });   // форму окна (линия / пилюля / панель) задаёт сама страница
}
// курсор на линии → окно начинает ловить мышь (колёсико — громкость), ушёл — снова пропускает клики
function setIslandHover(on) {
  if (!island || islandOpen || islandHover === on) return;
  islandHover = on;
  islandMouse();
  island.webContents.send('island', { open: false, hover: on });
}
// карточка с кнопками («Подключиться», «Готово»…) выехала сама — её кнопки должны нажиматься
ipcMain.on('island:card', (e, on) => {
  if (!island || e.sender !== island.webContents) return;
  islandCard = !!on;
  if (islandCard) setIslandHover(false);
  islandMouse();
});
// ввод текста (быстрое напоминание): окно островка обычно не берёт фокус, на время ввода — берёт,
// а потом возвращает его окну, в котором вы работали
let islandPrevFg = 0, islandFocused = false;
function islandFocus(on) {
  if (!island || islandFocused === on) return;
  islandFocused = on;
  if (on) { islandPrevFg = desktop.foreground(); island.setFocusable(true); island.focus(); }
  else {
    // фокус возвращаем, только если он всё ещё у островка (вы могли уже кликнуть в другое окно)
    const mine = island.isFocused();
    island.setFocusable(false);
    if (mine) desktop.setForeground(islandPrevFg);
    islandPrevFg = 0;
  }
}
ipcMain.on('island:set', (_e, open) => setIslandOpen(!!open));
ipcMain.on('island:focus', (_e, on) => { if (islandOpen) islandFocus(!!on); });

// ================= громкость системы (helpers/volume.ps1, запускается при первом использовании) =================
let volProc = null;
const volQueue = [];
function volume(cmd) {
  if (!/^(get|mute|(step|set) -?\d*\.?\d+)$/.test(String(cmd))) return Promise.resolve(null);
  if (!volProc) {
    volProc = spawn('powershell.exe', ['-NoProfile', '-NoLogo', '-ExecutionPolicy', 'Bypass', '-File', path.join(HELPERS, 'volume.ps1')], { windowsHide: true });
    lineReader(volProc, (m) => { onAudioDev(m); volQueue.shift()?.(m.error ? null : m); });
    volProc.on('exit', () => { volProc = null; volQueue.splice(0).forEach((r) => r(null)); });
  }
  return new Promise((resolve) => { volQueue.push(resolve); volProc.stdin.write(cmd + '\n'); });
}
ipcMain.handle('volume', (_e, cmd) => volume(cmd));

// сменилось устройство вывода (подключили наушники / отключили) — островок скажет; батарею наушников перечитаем
let audioDev = null;
function onAudioDev(m) {
  if (!m?.dev) return;
  if (audioDev && m.dev !== audioDev) { island?.webContents.send('audio-dev', { name: m.name || '' }); setTimeout(pollBt, 4000); }
  audioDev = m.dev;
}

// Клавиши громкости на клавиатуре — глобальные горячие клавиши (RegisterHotKey, не перехватчик клавиатуры):
// нажатие приходит нам, а не Windows, поэтому её плашка не появляется — громкость меняем сами и показываем пилюлю островка.
// Удержание повторяем сами, пока клавиша зажата (GetAsyncKeyState).
const VK_VOL = { VolumeMute: 0xAD, VolumeDown: 0xAE, VolumeUp: 0xAF };
let volKeysOn = false, volHeld = null;
async function volKey(cmd) {
  const r = await volume(process.env.WIDGETS_VOLKEY_DRY ? 'get' : cmd);   // DRY — для проверки, не трогая громкость
  if (r) island?.webContents.send('vol-key', r);
}
function volKeyPress(name) {
  if (volHeld) return;   // уже держат — повторяет таймер ниже (повторы самой Windows не считаем)
  const cmd = name === 'VolumeMute' ? 'mute' : name === 'VolumeUp' ? 'step 0.02' : 'step -0.02';
  volKey(cmd);
  const t0 = Date.now(), vk = VK_VOL[name];
  volHeld = setInterval(() => {
    const held = desktop.keyDown(vk) && Date.now() - t0 < 15000;
    if (!held) { clearInterval(volHeld); volHeld = null; return; }
    if (cmd !== 'mute' && Date.now() - t0 > 450) volKey(cmd);
  }, 60);
}
function syncVolKeys() {
  const want = !!island && islandCfg().enabled && islandCfg().volKeys !== false && !islandFs;
  if (want === volKeysOn) return;
  volKeysOn = want;
  for (const name of Object.keys(VK_VOL)) {
    if (!want) { globalShortcut.unregister(name); continue; }
    if (!globalShortcut.register(name, () => volKeyPress(name))) console.error('volume key is taken by another app:', name);
  }
}

// ================= история буфера обмена (только в памяти, последние 5) =================
let clipT = null, clipSeqSeen = -1, clipItems = [], clipId = 0;
const clipList = () => clipItems.map((x) => ({ id: x.id, kind: x.kind, text: x.kind === 'text' ? x.text.slice(0, 300) : '', thumb: x.thumb || '', size: x.w ? `${x.w}×${x.h}` : '' }));
const sendClip = () => island?.webContents.send('clip', clipList());
function clipTick() {
  const seq = desktop.clipSeq();
  if (seq === clipSeqSeen) return;
  clipSeqSeen = seq;
  try {
    if (desktop.clipPrivate()) return;   // менеджер паролей попросил не сохранять
    let item = null;
    if (clipboard.availableFormats().some((f) => f.startsWith('image/'))) {
      const img = clipboard.readImage();
      if (!img.isEmpty()) {
        const s = img.getSize(), small = img.resize({ width: 64 });
        const hash = require('crypto').createHash('md5').update(small.toBitmap()).digest('hex');
        item = { kind: 'img', img, w: s.width, h: s.height, thumb: img.resize({ height: Math.min(80, s.height) }).toDataURL(), key: `img:${s.width}x${s.height}:${hash}` };
      }
    }
    if (!item) {
      const text = clipboard.readText();
      if (text && text.trim()) item = { kind: 'text', text: text.slice(0, 50000), key: 't:' + text.slice(0, 50000) };
    }
    if (!item) return;
    clipItems = [{ ...item, id: ++clipId }, ...clipItems.filter((x) => x.key !== item.key)].slice(0, 5);
    sendClip();
  } catch {}
}
function syncClip() {
  const want = !!island && islandCfg().clipboard !== false;
  if (want && !clipT) { clipSeqSeen = -1; clipT = setInterval(clipTick, 700); clipTick(); }
  if (!want && clipT) { clearInterval(clipT); clipT = null; clipItems = []; sendClip(); }
}
ipcMain.handle('clip:get', () => clipList());
// Уведомления Windows в островке: помощник читает центр уведомлений и присылает новые.
// В демо-копии не запускаем (там нельзя показывать настоящие уведомления), если не попросили WIDGETS_NOTIF=1.
let notifProc = null;
function syncNotif() {
  const want = !!island && islandCfg().notifications !== false && (!DEMO || process.env.WIDGETS_NOTIF === '1');
  if (want && !notifProc) {
    const p = spawn('powershell.exe', ['-NoProfile', '-NoLogo', '-ExecutionPolicy', 'Bypass', '-File', path.join(HELPERS, 'notif.ps1')], { windowsHide: true });
    notifProc = p;
    lineReader(p, (m) => island?.webContents.send('notif', m));
    // упал — перезапуск через 10 с (если всё ещё нужен); статус «нет доступа» — выходит сам, не перезапускаем
    p.on('exit', (code) => { if (notifProc === p) { notifProc = null; if (code && !app.isQuitting) setTimeout(syncNotif, 10000); } });
  }
  if (!want && notifProc) { const p = notifProc; notifProc = null; p.kill(); }
}
app.on('will-quit', () => notifProc?.kill());
// клик по уведомлению в островке — открываем его программу (через её AppUserModelID, как меню «Пуск»)
ipcMain.on('notif:open', (_e, aumid) => {
  if (typeof aumid !== 'string' || !aumid || /["\r\n]/.test(aumid)) return;
  spawn('explorer.exe', ['shell:AppsFolder\\' + aumid], { detached: true, stdio: 'ignore' }).unref();
});
ipcMain.on('clip:copy', (_e, id) => {
  const x = clipItems.find((i) => i.id === id);
  if (!x) return;
  if (x.kind === 'img') clipboard.writeImage(x.img); else clipboard.writeText(x.text);   // запись поднимет его наверх списка
});

// Клавиша вызова: срабатывает на короткое одиночное нажатие (не на Ctrl+C), «dblctrl» — на двойное нажатие любого Ctrl.
const VK = { CTRL: 0x11, ALT: 0x12, LCTRL: 0xa2, RCTRL: 0xa3, RALT: 0xa5, ESC: 0x1b };
const islandKeys = (k) => (k === 'ralt' ? [VK.RALT] : k === 'dblctrl' ? [VK.LCTRL, VK.RCTRL] : [VK.RCTRL]);
const kb = { down: false, t0: 0, dirty: false, lastTap: 0, esc: false, mouse: false, fsCheck: 0, devCheck: 0, hoverT: 0, leaveT: 0 };
// курсор относительно окна островка (DIP)
function islandCursor() {
  const p = screen.getCursorScreenPoint(), b = island.getBounds(), z = island.webContents.getZoomFactor();
  return { x: (p.x - b.x) / z, y: (p.y - b.y) / z, w: b.width / z };
}
const inRect = (c, r) => !!r && c.x >= r.x && c.y >= r.y && c.x <= r.x + r.w && c.y <= r.y + r.h;
// наведение: курсор задержался на линии (верхние 5 px, ширина линии) — так мышь, пролетающая к вкладкам, не цепляет островок
function islandHoverTick(now) {
  const c = islandCursor(), onLine = c.y >= 0 && c.y <= 5 && Math.abs(c.x - c.w / 2) <= 95;
  if (!islandHover) {
    if (!onLine) { kb.hoverT = 0; return; }
    kb.hoverT ||= now;
    if (now - kb.hoverT > 180) { kb.hoverT = 0; kb.leaveT = 0; setIslandHover(true); }
    return;
  }
  if (onLine || inRect(c, islandRect)) { kb.leaveT = 0; return; }
  kb.leaveT ||= now;
  if (now - kb.leaveT > 350) { kb.leaveT = 0; setIslandHover(false); }
}
// клик мимо панели (окно островка не берёт фокус, поэтому blur не придёт — смотрим на кнопки мыши)
function islandClickOutside() {
  const m = [0x01, 0x02, 0x04].some(desktop.keyDown);
  const pressed = m && !kb.mouse;
  kb.mouse = m;
  return pressed && !!islandRect && !inRect(islandCursor(), islandRect);
}
function islandTick() {
  if (!island) return;
  try {
    const now = Date.now();
    // полноэкранная программа впереди — прячемся (раз в секунду хватает)
    if (now - kb.fsCheck > 1000) {
      kb.fsCheck = now;
      const fs = desktop.foregroundFullscreen();
      if (fs !== islandFs) {
        islandFs = fs;
        if (fs) { setIslandOpen(false); setIslandHover(false); island.hide(); } else { island.showInactive(); island.setAlwaysOnTop(true, 'screen-saver'); }
        island.webContents.send('island', { fs });   // спрятан — важное островок продублирует уведомлением Windows
        syncVolKeys();   // в полноэкранной игре клавиши громкости — снова Windows (её плашку там видно)
      }
      // устройство вывода сменилось (подключили наушники) — сверяемся раз в 2 с
      if (now - kb.devCheck > 2000) { kb.devCheck = now; volume('get'); }
    }
    const key = islandCfg().key, vks = islandKeys(key);
    const ignore = [...vks, VK.CTRL, VK.ALT, ...(key === 'ralt' ? [VK.LCTRL] : [])];   // правый Alt в некоторых раскладках = Ctrl+Alt
    const isDown = vks.some(desktop.keyDown);
    if (isDown) {
      if (!kb.down) { kb.down = true; kb.t0 = now; kb.dirty = false; }
      if (!kb.dirty && desktop.otherKeyDown(ignore)) kb.dirty = true;
    } else if (kb.down) {
      kb.down = false;
      if (!kb.dirty && now - kb.t0 < 450 && !islandFs) {
        if (key !== 'dblctrl') setIslandOpen(!islandOpen);
        else if (now - kb.lastTap < 400) { kb.lastTap = 0; setIslandOpen(!islandOpen); }
        else kb.lastTap = now;
      }
    }
    // окно островка не берёт фокус (чтобы не мешать вводу), поэтому Esc ловим так же
    const esc = islandOpen && desktop.keyDown(VK.ESC);
    if (esc && !kb.esc) setIslandOpen(false);
    kb.esc = esc;
    if (islandOpen && islandClickOutside()) setIslandOpen(false);
    if (!islandOpen && !islandFs && !islandCard) islandHoverTick(now);   // над карточкой колёсико не нужно — там кнопки
  } catch (e) { console.error('island:', e); }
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
  if (!win || (win !== desk && win !== island && ![...floats.values()].includes(win))) return;
  if (win === island) islandRect = rects[0] || null;   // для «клик мимо — свернуть»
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
let demoNext = null, demoSeek = null;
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
  demoSeek = (sec) => { t0 = Date.now() - Math.min(sec, 213) * 1000; tick(false); };
  tick(true); setInterval(() => tick(false), 5000);
  if (process.env.WIDGETS_DEMO_TRACK_MS) setInterval(() => demoNext(), Number(process.env.WIDGETS_DEMO_TRACK_MS));
}
ipcMain.handle('media:get', () => ({ ...lastMedia, thumb: lastThumb }));
ipcMain.on('media:cmd', (_e, cmd) => {
  if (demoNext && (cmd === 'next' || cmd === 'prev')) return demoNext(cmd === 'next' ? 1 : -1);
  if (demoSeek && /^seek \d+(\.\d+)?$/.test(cmd)) return demoSeek(+cmd.slice(5));
  // seek N — перемотка на N секунд (островок: клик по полоске трека)
  // play / pause — «Кнопка» на рабочем столе: «включить музыку» не должна её выключать, если уже играет
  if (mediaProc && (['toggle', 'play', 'pause', 'next', 'prev'].includes(cmd) || /^seek \d+(\.\d+)?$/.test(cmd))) mediaProc.stdin.write(cmd + '\n');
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
  try { weRunning = desktop.hasWindowClass(desktop.WE_WINDOW); } catch {}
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
  syncFloats(); syncIsland();
  eq.refresh().then(syncEq);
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
app.on('before-quit', () => { app.isQuitting = true; mediaProc?.kill(); netProc?.kill(); volProc?.kill(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', (e) => e.preventDefault());
