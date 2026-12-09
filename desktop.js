// Встраивание окна в слой рабочего стола Windows (как у Rainmeter / Wallpaper Engine).
// Окно становится дочерним для окна, в котором живут значки рабочего стола:
// любые программы его перекрывают, а «Свернуть все» (Win+D) его не прячет.
const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const fn = (name, ret, args) => user32.func('__stdcall', name, ret, args);

const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
const POINT = koffi.struct('POINT', { x: 'long', y: 'long' });
const EnumProc = koffi.proto('__stdcall', 'EnumWindowsProc', 'bool', ['intptr_t', 'intptr_t']);

const FindWindowW = fn('FindWindowW', 'intptr_t', ['str16', 'str16']);
const FindWindowExW = fn('FindWindowExW', 'intptr_t', ['intptr_t', 'intptr_t', 'str16', 'str16']);
const EnumWindows = fn('EnumWindows', 'bool', [koffi.pointer(EnumProc), 'intptr_t']);
const EnumChildWindows = fn('EnumChildWindows', 'bool', ['intptr_t', koffi.pointer(EnumProc), 'intptr_t']);
const GetClassNameW = fn('GetClassNameW', 'int', ['intptr_t', koffi.out(koffi.pointer('char16_t')), 'int']);
// GetParent у WS_POPUP возвращает владельца, а не родителя — берём GetAncestor(GA_PARENT)
const GetAncestor = fn('GetAncestor', 'intptr_t', ['intptr_t', 'uint']);
const GetDesktopWindow = fn('GetDesktopWindow', 'intptr_t', []);
const parentOf = (h) => { const p = GetAncestor(h, 1); return p === GetDesktopWindow() ? 0 : p; };
const SetParent = fn('SetParent', 'intptr_t', ['intptr_t', 'intptr_t']);
const IsWindow = fn('IsWindow', 'bool', ['intptr_t']);
const GetWindowRect = fn('GetWindowRect', 'bool', ['intptr_t', koffi.out(koffi.pointer(RECT))]);
const ScreenToClient = fn('ScreenToClient', 'bool', ['intptr_t', koffi.inout(koffi.pointer(POINT))]);
const SetWindowPos = fn('SetWindowPos', 'bool', ['intptr_t', 'intptr_t', 'int', 'int', 'int', 'int', 'uint']);
const GetWindow = fn('GetWindow', 'intptr_t', ['intptr_t', 'uint']);
const SetWindowLongPtrW = fn('SetWindowLongPtrW', 'intptr_t', ['intptr_t', 'int', 'intptr_t']);
const IsWindowVisible = fn('IsWindowVisible', 'bool', ['intptr_t']);
const SetWindowDisplayAffinity = fn('SetWindowDisplayAffinity', 'bool', ['intptr_t', 'uint']);
const GetWindowDisplayAffinity = fn('GetWindowDisplayAffinity', 'bool', ['intptr_t', koffi.out(koffi.pointer('uint32'))]);

const gdi32 = koffi.load('gdi32.dll');
const CreateRectRgn = gdi32.func('__stdcall', 'CreateRectRgn', 'intptr_t', ['int', 'int', 'int', 'int']);
const CreateRoundRectRgn = gdi32.func('__stdcall', 'CreateRoundRectRgn', 'intptr_t', ['int', 'int', 'int', 'int', 'int', 'int']);
const CombineRgn = gdi32.func('__stdcall', 'CombineRgn', 'int', ['intptr_t', 'intptr_t', 'intptr_t', 'int']);
const DeleteObject = gdi32.func('__stdcall', 'DeleteObject', 'bool', ['intptr_t']);
const SetWindowRgn = fn('SetWindowRgn', 'int', ['intptr_t', 'intptr_t', 'bool']);
const RGN_OR = 2;

const HWND_TOP = 0;
const SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40;

const hwndOf = (win) => {
  const b = win.getNativeWindowHandle();
  return Number(b.length >= 8 ? b.readBigUInt64LE(0) : b.readUInt32LE(0));
};

// Окно, внутри которого лежат значки рабочего стола (SHELLDLL_DefView).
// В Windows 11 24H2+ это Progman, в более старых сборках — иногда отдельный WorkerW.
function findDesktopHost() {
  const progman = FindWindowW('Progman', null);
  if (progman && FindWindowExW(progman, 0, 'SHELLDLL_DefView', null)) return progman;
  let host = 0;
  EnumWindows((h) => {
    if (FindWindowExW(h, 0, 'SHELLDLL_DefView', null)) { host = h; return false; }
    return true;
  }, 0);
  return host || progman || 0;
}

function attach(win) {
  const hwnd = hwndOf(win);
  const host = findDesktopHost();
  if (!host) return 0;
  if (parentOf(hwnd) === host) return host;
  const r = {};
  GetWindowRect(hwnd, r);                 // экранные координаты (физические пиксели)
  SetParent(hwnd, host);
  const pt = { x: r.left, y: r.top };
  ScreenToClient(host, pt);               // → координаты внутри окна рабочего стола
  SetWindowPos(hwnd, HWND_TOP, pt.x, pt.y, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
  return host;
}

function detach(win) {
  const hwnd = hwndOf(win);
  if (!parentOf(hwnd)) return;
  const r = {};
  GetWindowRect(hwnd, r);
  SetParent(hwnd, 0);
  SetWindowPos(hwnd, HWND_TOP, r.left, r.top, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
}

// true, если окно всё ещё сидит в текущем окне рабочего стола (после перезапуска Проводника — нет)
function isAttached(win) {
  const p = parentOf(hwndOf(win));
  return !!p && IsWindow(p) && p === findDesktopHost();
}

// Форма окна: видимы и кликабельны только перечисленные прямоугольники (физические пиксели,
// относительно окна). Всё остальное прозрачно для мыши — клики уходят на рабочий стол.
function setRegion(win, rects) {
  const rgn = CreateRectRgn(0, 0, 0, 0);
  for (const r of rects) {
    const part = CreateRoundRectRgn(r.x, r.y, r.x + r.w + 1, r.y + r.h + 1, r.r * 2, r.r * 2);
    CombineRgn(rgn, rgn, part, RGN_OR);
    DeleteObject(part);
  }
  if (!SetWindowRgn(hwndOf(win), rgn, true)) DeleteObject(rgn); // при успехе регионом владеет система
}

// Есть ли где-нибудь (в т.ч. внутри рабочего стола) окно такого класса — например, рендер Wallpaper Engine.
// cls — имя класса или RegExp (у Wallpaper Engine класс зависит от типа обоев: DX11 — сцены и видео, CEF — веб)
function hasWindowClass(cls) {
  if (typeof cls === 'string' && FindWindowW(cls, null)) return true;
  const match = typeof cls === 'string' ? (s) => s === cls : (s) => cls.test(s);
  let found = false;
  // в Windows 11 24H2+ WorkerW — дочернее окно Progman, поэтому обходим всё дерево окон
  const buf = Buffer.alloc(512);
  EnumChildWindows(GetDesktopWindow(), (h) => {
    const n = GetClassNameW(h, buf, 256);
    if (n > 0 && match(buf.toString('utf16le', 0, n * 2))) { found = true; return false; }
    return true;
  }, 0);
  return found;
}

// ---------- режим «живого стекла» ----------
// Встроенное (дочернее) окно попадало бы в снимок рабочего стола само, поэтому для живого стекла окно
// остаётся верхнеуровневым, но «принадлежит» рабочему столу: Win+D его не сворачивает, а мы держим его
// сразу над рабочим столом, под всеми программами. Стекло снимает само окно рабочего стола (обои + значки),
// куда виджеты больше не входят.
const GW_HWNDNEXT = 2, GW_HWNDPREV = 3, GW_OWNER = 4, GWLP_HWNDPARENT = -8;
const WDA_NONE = 0, WDA_EXCLUDEFROMCAPTURE = 0x11;

function own(win) {
  const h = hwndOf(win), host = findDesktopHost();
  if (!host) return false;
  if (parentOf(h)) detach(win);
  if (GetWindow(h, GW_OWNER) !== host) SetWindowLongPtrW(h, GWLP_HWNDPARENT, host);
  sink(win);
  return isOwned(win);
}

function disown(win) {
  const h = hwndOf(win);
  SetWindowDisplayAffinity(h, WDA_NONE);
  if (GetWindow(h, GW_OWNER)) SetWindowLongPtrW(h, GWLP_HWNDPARENT, 0);
}

// true, если окно принадлежит текущему рабочему столу
function isOwned(win) {
  return GetWindow(hwndOf(win), GW_OWNER) === findDesktopHost();
}

// Скрыть окно от захвата экрана — нужно, только если стекло снимает весь экран (запасной путь)
function setCaptureExcluded(win, on) {
  const h = hwndOf(win), a = [0];
  SetWindowDisplayAffinity(h, on ? WDA_EXCLUDEFROMCAPTURE : WDA_NONE);
  GetWindowDisplayAffinity(h, a);
  return a[0] === (on ? WDA_EXCLUDEFROMCAPTURE : WDA_NONE);
}

// Опустить окно вниз — сразу над рабочим столом (ниже нельзя: тогда его закроет сам рабочий стол)
function sink(win) {
  const h = hwndOf(win), host = findDesktopHost();
  const prev = GetWindow(host, GW_HWNDPREV);
  if (prev && prev !== h) SetWindowPos(h, prev, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);
}

// Лежит ли окно на месте: следующее видимое окно под ним — рабочий стол
function isSunk(win) {
  const h = hwndOf(win), host = findDesktopHost();
  let x = GetWindow(h, GW_HWNDNEXT);
  while (x && x !== host && !IsWindowVisible(x)) x = GetWindow(x, GW_HWNDNEXT);
  return x === host;
}

// ---------- островок: клавиша вызова и полноэкранные программы ----------
// Клавишу опрашиваем (GetAsyncKeyState), а не ставим системный перехватчик клавиатуры:
// перехватчики антивирусы и античиты принимают за кейлоггер.
const GetAsyncKeyState = fn('GetAsyncKeyState', 'short', ['int']);
const GetForegroundWindow = fn('GetForegroundWindow', 'intptr_t', []);
const IsZoomed = fn('IsZoomed', 'bool', ['intptr_t']);
const MONITORINFO = koffi.struct('MONITORINFO', { cbSize: 'uint32', rcMonitor: RECT, rcWork: RECT, dwFlags: 'uint32' });
const MonitorFromWindow = fn('MonitorFromWindow', 'intptr_t', ['intptr_t', 'uint32']);
const GetMonitorInfoW = fn('GetMonitorInfoW', 'bool', ['intptr_t', koffi.inout(koffi.pointer(MONITORINFO))]);

const SetForegroundWindow = fn('SetForegroundWindow', 'bool', ['intptr_t']);
const keyDown = (vk) => (GetAsyncKeyState(vk) & 0x8000) !== 0;
// окно, в котором пользователь работал, — чтобы вернуть ему фокус после ввода в островке
const foreground = () => GetForegroundWindow();
const setForeground = (h) => !!h && IsWindow(h) && SetForegroundWindow(h);
// зажата ли какая-нибудь клавиша или кнопка мыши, кроме перечисленных (тогда это сочетание, а не одиночное нажатие)
function otherKeyDown(except) {
  for (let vk = 0x01; vk <= 0xfe; vk++) {
    if (vk === 0x07 || except.includes(vk)) continue;
    if (keyDown(vk)) return true;
  }
  return false;
}
// впереди программа во весь экран (игра, видео, презентация) — не развёрнутое окно и не рабочий стол
function foregroundFullscreen() {
  const h = GetForegroundWindow();
  if (!h || IsZoomed(h)) return false;
  const buf = Buffer.alloc(512), n = GetClassNameW(h, buf, 256);
  if (['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd'].includes(buf.toString('utf16le', 0, n * 2))) return false;
  const r = {};
  if (!GetWindowRect(h, r)) return false;
  const mi = { cbSize: koffi.sizeof(MONITORINFO), rcMonitor: {}, rcWork: {}, dwFlags: 0 };
  if (!GetMonitorInfoW(MonitorFromWindow(h, 2), mi)) return false;
  const m = mi.rcMonitor;
  return r.left <= m.left && r.top <= m.top && r.right >= m.right && r.bottom >= m.bottom;
}

// окно обоев Wallpaper Engine: WPEDesktopDX11Window (сцены, видео), WPEDesktopCEFWindow (веб) и т.п.
const WE_WINDOW = /^WPEDesktop.*Window$/;

// буфер обмена (история в островке): номер версии меняется при каждом копировании — читаем содержимое только тогда.
// Менеджеры паролей помечают скопированное особыми форматами «не сохранять в историю» — такое пропускаем.
const GetClipboardSequenceNumber = fn('GetClipboardSequenceNumber', 'uint32', []);
const RegisterClipboardFormatW = fn('RegisterClipboardFormatW', 'uint32', ['str16']);
const IsClipboardFormatAvailable = fn('IsClipboardFormatAvailable', 'bool', ['uint32']);
let privateFormats = null;
const clipSeq = () => GetClipboardSequenceNumber();
const clipPrivate = () => {
  privateFormats ||= ['ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore', 'CanIncludeInClipboardHistory'].map((n) => RegisterClipboardFormatW(n));
  return privateFormats.some((f) => f && IsClipboardFormatAvailable(f));
};

module.exports = { WE_WINDOW, clipSeq, clipPrivate, keyDown, otherKeyDown, foregroundFullscreen, foreground, setForeground, attach, detach, isAttached, findDesktopHost, setRegion, hasWindowClass, own, disown, isOwned, sink, isSunk, setCaptureExcluded };