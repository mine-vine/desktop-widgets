'use strict';
/* Ядро: реестр типов виджетов, темы, общий движок отрисовки.
   Один и тот же движок рисует виджеты и на рабочем столе, и в превью редактора. */

const W = (window.W = { types: {}, order: [] });

// ---------- язык интерфейса: L('по-русски', 'in English') ----------
W.lang = window.api?.lang === 'en' ? 'en' : 'ru';
W.L = (ru, en) => (W.lang === 'en' ? en : ru);
W.locale = W.lang === 'en' ? 'en-US' : 'ru-RU';
document.documentElement.lang = W.lang;

// ---------- анимации ----------
W.EASE = 'cubic-bezier(.33, 1, .68, 1)';                 // = ease() ниже: стекло едет вместе с карточкой
W.ease = (t) => 1 - (1 - t) ** 3;
W.motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- геометрия сетки (в базовых пикселях, до масштаба темы) ----------
W.UNIT = 100; W.GAP = 14; W.MARGIN = 24;
W.span = (n) => n * W.UNIT + (n - 1) * W.GAP;      // ширина/высота виджета в n клеток
W.at = (n) => W.MARGIN + n * (W.UNIT + W.GAP);      // координата клетки n
W.cells = (px) => Math.max(1, Math.floor((px - 2 * W.MARGIN + W.GAP) / (W.UNIT + W.GAP)));

// ---------- мелкие помощники ----------
W.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
W.fmtTime = (s) => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};
W.uid = () => Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 7);
W.store = (ns) => ({
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(`${ns}:${k}`)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(`${ns}:${k}`, JSON.stringify(v)),
});
W.hexToRgb = (hex) => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex || '');
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [38, 34, 58];
};
W.define = (type, def) => { W.types[type] = { sizes: [[2, 2]], defaults: {}, options: [], ...def }; W.order.push(type); };
W.rgbToHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

// Яркий «фирменный» цвет картинки (обложки трека): самый насыщенный оттенок, приведённый к читаемой яркости.
// Серые и почти чёрные обложки → null (остаётся акцент темы).
W.imageAccent = (src) => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => {
    const N = 32, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, N, N);
    const px = g.getImageData(0, 0, N, N).data, bins = Array.from({ length: 24 }, () => [0, 0, 0, 0]);
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i], gg = px[i + 1], b = px[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (mx + mn) / 510;
      if (mx === mn || l < 0.12 || l > 0.93) continue;
      const s = (mx - mn) / (255 - Math.abs(mx + mn - 255));
      if (s < 0.18) continue;                      // приглушённые обложки (сепия, плёнка) тоже дают цвет
      let h = mx === r ? (gg - b) / (mx - mn) : mx === gg ? 2 + (b - r) / (mx - mn) : 4 + (r - gg) / (mx - mn);
      h = ((h * 60) + 360) % 360;
      const w = s * s * (1 - Math.abs(l - 0.55)), bin = bins[Math.floor(h / 15)];
      bin[0] += w; bin[1] += r * w; bin[2] += gg * w; bin[3] += b * w;
    }
    const best = bins.reduce((a, b) => (b[0] > a[0] ? b : a));
    if (best[0] < 3) return resolve(null);
    // в HSL: насыщенность не ниже 0.6, яркость 0.52–0.66 — читается и на тёмном, и на светлом фоне
    let [r, gg, b] = best.slice(1).map((v) => v / best[0] / 255);
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), d = mx - mn;
    let h = d === 0 ? 0 : mx === r ? ((gg - b) / d) % 6 : mx === gg ? (b - r) / d + 2 : (r - gg) / d + 4;
    h = (h * 60 + 360) % 360;
    let l = (mx + mn) / 2, s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    s = Math.max(s, 0.6); l = Math.min(0.66, Math.max(0.52, l));
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
    [r, gg, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    resolve(W.rgbToHex([r + m, gg + m, b + m].map((v) => v * 255)));
  };
  img.onerror = () => resolve(null);
  img.src = src;
});
// островок жив (страница раз в 10 с отмечается в localStorage) — тогда он сам показывает напоминания
// и конец помодоро карточкой, а виджеты не дублируют это уведомлением Windows
W.islandAlive = () => Date.now() - (Number(localStorage.getItem('island:alive')) || 0) < 25000;
W.chime = () => {
  try {
    const a = new AudioContext(), t = a.currentTime;
    [880, 1320].forEach((f, i) => {
      const o = a.createOscillator(), g = a.createGain();
      o.frequency.value = f; o.connect(g); g.connect(a.destination);
      g.gain.setValueAtTime(0.0001, t + i * 0.18); g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.6);
      o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.65);
    });
  } catch {}
};

// ---------- шина данных от главного процесса ----------
W.bus = {
  L: {}, last: {},
  on(ch, cb) { (this.L[ch] ||= new Set()).add(cb); if (ch in this.last) cb(this.last[ch]); return () => this.L[ch].delete(cb); },
  emit(ch, d) { this.last[ch] = d; this.L[ch]?.forEach((cb) => { try { cb(d); } catch (e) { console.error(e); } }); },
};
['media', 'sys', 'bt', 'net'].forEach((ch) => window.api.on(ch, (d) => W.bus.emit(ch, d)));
window.api.getMedia().then((d) => d && W.bus.emit('media', d));
window.api.getSys().then((d) => d && W.bus.emit('sys', d));
window.api.getBt().then((d) => d && W.bus.emit('bt', d));
window.api.getNet().then((d) => d && W.bus.emit('net', d));

// ---------- темы ----------
W.FONTS = [
  ['"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif', 'Segoe UI'],
  ['Bahnschrift, "Segoe UI", sans-serif', 'Bahnschrift'],
  ['"Cascadia Code", Consolas, monospace', W.L('Моноширинный', 'Monospace')],
  ['Georgia, "Times New Roman", serif', W.L('С засечками', 'Serif')],
  ['"Segoe Print", "Comic Sans MS", cursive', W.L('Рукописный', 'Handwritten')],
];
const L = W.L;
W.themes = {
  dark:     { name: L('Тёмное стекло', 'Dark glass'),     accent: '#e5493a', card: '#26223a', opacity: 0.8,  text: '#f4f2f7', radius: 26, glass: 'none',    blur: 24, border: true,  glow: false, font: W.FONTS[0][0] },
  liquid:   { name: 'Liquid Glass',                        accent: '#0a84ff', card: '#141a2e', opacity: 0.2, text: '#ffffff', radius: 30, glass: 'liquid',  blur: 12, border: false, glow: false, font: W.FONTS[0][0] },
  frosted:  { name: L('Матовое стекло', 'Frosted glass'), accent: '#ff9f0a', card: '#16141f', opacity: 0.38, text: '#ffffff', radius: 24, glass: 'frosted', blur: 30, border: true,  glow: false, font: W.FONTS[0][0] },
  light:    { name: L('Светлая', 'Light'),                 accent: '#007aff', card: '#f5f5f7', opacity: 0.9,  text: '#1d1d1f', radius: 22, glass: 'none',    blur: 24, border: true,  glow: false, font: W.FONTS[0][0] },
  neon:     { name: L('Неон', 'Neon'),                     accent: '#00f0ff', card: '#07070f', opacity: 0.88, text: '#e8fbff', radius: 16, glass: 'none',    blur: 24, border: true,  glow: true,  font: W.FONTS[1][0] },
  minimal:  { name: L('Минимализм', 'Minimal'),            accent: '#ffffff', card: '#000000', opacity: 0.0,  text: '#ffffff', radius: 0,  glass: 'none',    blur: 24, border: false, glow: false, font: W.FONTS[0][0] },
  terminal: { name: L('Терминал', 'Terminal'),             accent: '#39ff7a', card: '#040804', opacity: 0.9,  text: '#39ff7a', radius: 6,  glass: 'none',    blur: 24, border: true,  glow: true,  font: W.FONTS[2][0] },
};
W.themeFrom = (id) => ({ preset: id, scale: 1, ...W.themes[id] });

// Общие для всех виджетов настройки стиля (переопределяют тему)
W.STYLE_FIELDS = ['accent', 'card', 'opacity', 'text', 'glass'];

W.defaultConfig = () => {
  const mk = (type, x, y, w, h, options = {}) => ({ id: type + '-' + W.uid(), type, x, y, w, h, options: { ...W.types[type].defaults, ...options }, style: {} });
  // переносим данные из первой версии (город, фото)
  let oldCity = null, oldPhotos = null;
  try { oldCity = JSON.parse(localStorage.getItem('city')); oldPhotos = JSON.parse(localStorage.getItem('photos')); } catch {}
  return {
    version: 2,
    theme: W.themeFrom('dark'),
    widgets: [
      mk('batteries', 0, 0, 4, 2), mk('clock', 4, 0, 2, 2), mk('weather', 6, 0, 2, 2, oldCity ? { city: oldCity } : {}),
      mk('media', 0, 2, 4, 2), mk('calendar', 4, 2, 2, 2), mk('reminders', 6, 2, 2, 4),
      mk('photos', 0, 4, 4, 2, oldPhotos ? { photos: oldPhotos } : {}), mk('system', 4, 4, 2, 2),
    ],
  };
};

// ---------- SVG-фильтр «жидкого стекла» (преломление) ----------
function ensureDefs() {
  if (document.getElementById('w-defs')) return;
  const d = document.createElement('div');
  d.id = 'w-defs';
  // одна и та же «волна» для слоя стекла в полном (1), половинном (2) и четвертном (4) разрешении
  d.innerHTML = `<svg width="0" height="0" style="position:absolute">` + [1, 2, 4].map((q) => `
    <filter id="lg-distort-${q}" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="${0.006 * q} ${0.009 * q}" numOctaves="2" seed="11" result="noise"/>
      <feGaussianBlur in="noise" stdDeviation="${3 / q}" result="soft"/>
      <feDisplacementMap in="SourceGraphic" in2="soft" scale="${90 / q}" xChannelSelector="R" yChannelSelector="G"/>
    </filter>`).join('') + '</svg>';
  document.body.appendChild(d);
}

// ---------- движок ----------
W.Engine = class Engine {
  constructor(root, { preview = false } = {}) {
    this.root = root; this.preview = preview; this.inst = new Map();
    this.layer = document.createElement('div');
    this.layer.className = 'w-layer';
    root.classList.add('w-root');
    this.glass = {};
    for (const mode of ['frosted', 'liquid']) {
      const el = document.createElement('div');
      el.className = `w-glass ${mode}`; el.hidden = true;
      const inner = document.createElement('div'); inner.className = 'g-in'; el.appendChild(inner);
      root.appendChild(el);
      this.glass[mode] = { el, inner, media: null };
    }
    root.appendChild(this.layer);
    this.wallInfo = null; this.wallSize = null;
    this.onOptions = null;   // (id, patch) — виджет сам меняет свои настройки (заметка, фото…)
    this.onRender = null;
    this.anims = new Map();  // id → { from, to, t0, dur }: прямоугольник, который сейчас едет (для стекла и формы окна)
    this.panel = null;       // раскрытая карточка подробностей
    ensureDefs();
    // акцент под обложку трека: следим за медиа и пересчитываем цвет при смене обложки
    W.bus.on('media', (d) => this.onMedia(d));
    if (!preview) {
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closeDetails(); });
      // клик мимо виджетов уходит рабочему столу — окно теряет фокус, панель закрываем
      window.addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus()) this.closeDetails(); }, 150));
    }
  }

  onMedia(d) {
    if ('thumb' in d) this.thumb = d.thumb;
    const src = d.active ? this.thumb || null : null;
    if (src === this.coverSrc) return;
    this.coverSrc = src;
    const apply = (c) => { if (this.coverSrc !== src) return; this.coverColor = c; if (this.cfg) this.applyTheme(this.cfg.theme); };
    if (!src) apply(null); else W.imageAccent(src).then(apply);
  }

  // ---------- геометрия и анимация прямоугольников ----------
  static cellRect(c) { return { x: W.at(c.x), y: W.at(c.y), w: W.span(c.w), h: W.span(c.h) }; }
  cur(key, rect) {
    const a = this.anims.get(key); if (!a) return rect;
    const k = W.ease(Math.min(1, (performance.now() - a.t0) / a.dur)), m = (p) => a.from[p] + (a.to[p] - a.from[p]) * k;
    return { x: m('x'), y: m('y'), w: m('w'), h: m('h') };
  }
  animRect(key, from, to, dur) {
    this.anims.set(key, { from, to, t0: performance.now(), dur });
    if (this.raf) return;
    const tick = () => {
      const now = performance.now();
      for (const [k, a] of this.anims) if (now - a.t0 >= a.dur) this.anims.delete(k);
      this.updateGlass();
      if (this.anims.size) this.raf = requestAnimationFrame(tick);
      else { this.raf = 0; this.onRender?.(); }       // анимация кончилась — форма окна снова точно по виджетам
    };
    this.raf = requestAnimationFrame(tick);
  }
  // FLIP: карточка уже стоит на новом месте, а выглядит так, будто едет со старого
  static flip(from, to) { return `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.w / to.w}, ${from.h / to.h})`; }
  slide(it, from, to, resized) {
    if (!W.motion) return;
    const dur = 420;
    it.card.style.animation = 'none';
    it.card.animate([{ transform: Engine.flip(from, to), transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: dur, easing: W.EASE });
    if (resized) it.card.querySelector('.content').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, delay: 160, fill: 'backwards' });
    this.animRect(it.cfg.id, from, to, dur);
  }
  // убрать карточку: плавно гаснет и уменьшается
  dropCard(it) {
    it.api.destroy?.();
    const card = it.card;
    if (!W.motion) { card.remove(); return; }
    card.style.pointerEvents = 'none'; card.style.zIndex = 0;
    card.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.94)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' })
      .finished.then(() => card.remove(), () => card.remove());
  }

  // ---------- подробности по клику (только рабочий стол) ----------
  openDetails(id) {
    if (this.preview) return;
    const it = this.inst.get(id), def = it && W.types[it.cfg.type];
    if (!def?.details) return;
    if (this.panel && !this.panel.closing) { const same = this.panel.id === id; this.closeDetails(); if (same) return; }
    const s = this.cfg.theme.scale || 1, c = it.cfg;
    const cols = W.cells(this.root.clientWidth / s), rows = W.cells(this.root.clientHeight / s);
    const w = Math.min(def.detailsSize?.[0] || 4, cols), h = Math.min(def.detailsSize?.[1] || 3, rows);
    // раскрываемся от виджета вправо-вниз, у края экрана — влево-вверх
    let x = c.x, y = c.y;
    if (x + w > cols) x = Math.max(0, Math.min(c.x + c.w - w, cols - w));
    if (y + h > rows) y = Math.max(0, Math.min(c.y + c.h - h, rows - h));
    const box = { x, y, w, h }, to = Engine.cellRect(box), from = Engine.cellRect(c);
    const card = document.createElement('section');
    card.className = `card w-detail wt-${c.type}`;
    card.innerHTML = `<div class="g-tint"></div><div class="g-shine"></div><div class="content"></div><button class="d-close" title="${W.L('Закрыть', 'Close')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
    for (const p of ['--accent', '--card-rgb', '--card-a', '--text']) { const v = it.card.style.getPropertyValue(p); if (v) card.style.setProperty(p, v); }
    card.dataset.glass = it.card.dataset.glass; card.dataset.size = `${w}x${h}`;
    Object.assign(card.style, { left: to.x + 'px', top: to.y + 'px', width: to.w + 'px', height: to.h + 'px', animation: 'none' });
    this.layer.appendChild(card);
    let api = {};
    const eng = this;
    const dctx = {
      id, card, w, h, close: () => this.closeDetails(),
      get options() { return eng.inst.get(id)?.cfg.options || c.options; },   // живые: панель может менять настройки виджета
      save: (patch) => this.onOptions?.(id, patch),
    };
    try { api = def.details(card.querySelector('.content'), dctx) || {}; } catch (e) { console.error(c.type, e); }
    // виджеты под панелью гаснут, чтобы не просвечивать сквозь неё
    const over = (o) => o.x < box.x + box.w && box.x < o.x + o.w && o.y < box.y + box.h && box.y < o.y + o.h;
    const hidden = [...this.inst.values()].filter((o) => over(o.cfg)).map((o) => {
      o.hidden = true;
      return { o, a: o.card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: W.motion ? 180 : 0, fill: 'forwards' }) };
    });
    this.panel = { id, card, api, hidden, from, to, glass: card.dataset.glass };
    card.querySelector('.d-close').onclick = () => this.closeDetails();
    let idle = 0;
    card.addEventListener('mouseleave', () => { clearTimeout(idle); idle = setTimeout(() => this.closeDetails(), 8000); });
    card.addEventListener('mouseenter', () => clearTimeout(idle));
    this.panel.stopIdle = () => clearTimeout(idle);
    if (W.motion) {
      card.animate([{ transform: Engine.flip(from, to), transformOrigin: '0 0', opacity: 0.4 }, { transform: 'none', transformOrigin: '0 0', opacity: 1 }], { duration: 380, easing: W.EASE });
      card.querySelector('.content').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 150, fill: 'backwards' });
      this.animRect('panel', from, to, 380);
    }
    this.updateGlass(); this.onRender?.();
  }
  closeDetails() {
    const p = this.panel; if (!p || p.closing) return;
    p.closing = true; p.stopIdle();
    try { p.api.destroy?.(); } catch {}
    p.hidden.forEach(({ o, a }) => { o.hidden = false; a.reverse(); a.finished.then(() => a.cancel(), () => {}); });
    const done = () => { p.card.remove(); if (this.panel === p) this.panel = null; this.updateGlass(); this.onRender?.(); };
    if (!W.motion) { done(); return; }
    // сворачиваемся обратно в виджет
    const open = p.to;
    p.to = p.from;
    this.animRect('panel', open, p.from, 300);
    p.card.style.pointerEvents = 'none';
    p.card.querySelector('.content').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' });
    p.card.animate([{ transform: 'none', transformOrigin: '0 0', opacity: 1 }, { transform: Engine.flip(p.from, open), transformOrigin: '0 0', opacity: 0 }], { duration: 300, easing: W.EASE, fill: 'forwards' })
      .finished.then(done, done);
  }

  /* Обои под стеклом. info = { kind: 'image'|'video', url, fit: 'cover'|'square', fill, display, workArea } (DIP).
     Стекло — по одному слою на режим (матовое / жидкое): картинка или видео обоев во весь экран,
     размытая фильтром и обрезанная clip-path точно по карточкам этого режима. Так видео декодируется
     один раз на слой, а размытие «видит» обои и за краем карточки — как настоящее стекло. */
  setWallpaper(info) {
    this.wallInfo = info || null; this.wallSize = null;
    for (const L of Object.values(this.glass)) { L.media?.remove(); L.media = null; }
    // живое стекло: снимаем экран под собой (окно виджетов скрыто от захвата — себя не видим)
    if (info?.live && !this.preview) { this.startLive(); return; }
    this.stopLive();
    if (!info?.url) { this.updateGlass(); return; }
    const fail = () => { this.wallSize = null; this.updateGlass(); };
    if (info.kind === 'video') {
      const v = document.createElement('video');
      v.muted = true; v.preload = 'metadata';
      v.onloadedmetadata = () => { this.wallSize = { w: v.videoWidth, h: v.videoHeight }; v.src = ''; this.updateGlass(); this.onWall?.(); };
      v.onerror = fail; v.src = info.url;
    } else {
      const img = new Image();
      img.onload = () => { this.wallSize = { w: img.naturalWidth, h: img.naturalHeight }; this.updateGlass(); this.onWall?.(); };
      img.onerror = fail; img.src = info.url;
    }
  }

  async startLive() {
    if (this.liveStream || this.liveToken) return;
    const token = (this.liveToken = {});
    try {
      const src = await window.api.captureSource();
      const d = this.wallInfo.display;
      const grab = (id) => navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxWidth: Math.round(d.width / 2), maxHeight: Math.round(d.height / 2), maxFrameRate: 24 } },
      });
      // сначала только окно рабочего стола (без программ поверх), не вышло — весь экран
      let s = null;
      if (src.window) try { s = await grab(src.window); this.liveSource = 'window'; } catch (e) { console.error('live glass (window):', e?.message || e); }
      // запасной путь: весь экран — тогда окно виджетов прячем от захвата, чтобы стекло не видело само себя
      if (!s) { window.api.excludeFromCapture(true); s = await grab(src.screen); this.liveSource = 'screen'; }
      if (token !== this.liveToken) { s.getTracks().forEach((t) => t.stop()); return; }
      this.liveStream = s; this.liveToken = null;
      // поток оборвался (перезапуск Проводника, смена экрана) — переподключаемся
      s.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (this.liveStream !== s) return;
        this.stopLive(); setTimeout(() => { if (this.wallInfo?.live) this.setWallpaper(this.wallInfo); }, 2000);
      });
      this.wallSize = { w: d.width, h: d.height };
      this.updateGlass(); this.onWall?.();
    } catch (e) {
      console.error('live glass:', e?.message || e);
      if (token === this.liveToken) { this.liveToken = null; this.setWallpaper({ ...this.wallInfo, live: false }); }
    }
  }

  stopLive() {
    if (this.liveSource === 'screen') window.api?.excludeFromCapture?.(false);
    this.liveSource = null;
    this.liveToken = null;
    this.liveStream?.getTracks().forEach((t) => t.stop());
    this.liveStream = null;
  }

  wallRect() {
    const { display: d, workArea: wa } = this.wallInfo, { w: iw, h: ih } = this.wallSize;
    const fit = this.liveStream ? 'cover' : this.wallInfo.fit; // захват = ровно весь экран
    let cw, ch;
    if (fit === 'square') { ch = d.height; cw = (d.height * iw) / ih; }   // превью Wallpaper Engine — квадрат из центра
    else { const k = Math.max(d.width / iw, d.height / ih); cw = iw * k; ch = ih * k; }
    return { x: (d.width - cw) / 2 - (wa.x - d.x), y: (d.height - ch) / 2 - (wa.y - d.y), w: cw, h: ch };
  }

  makeMedia() {
    const info = this.wallInfo;
    if (this.liveStream) {
      const v = document.createElement('video');
      Object.assign(v, { muted: true, autoplay: true, playsInline: true, srcObject: this.liveStream });
      v.play().catch(() => {});
      return v;
    }
    if (info.kind === 'video') {
      const v = document.createElement('video');
      Object.assign(v, { muted: true, loop: true, autoplay: true, playsInline: true, src: info.url });
      v.play().catch(() => {});
      return v;
    }
    const img = document.createElement('img'); img.src = info.url; img.alt = ''; img.draggable = false;
    return img;
  }

  // всё, что сейчас лежит на экране: карточки (с учётом анимации) и раскрытая панель
  shapes() {
    const out = [];
    for (const it of this.inst.values()) if (!it.hidden) out.push({ r: this.cur(it.cfg.id, Engine.cellRect(it.cfg)), glass: it.card.dataset.glass });
    if (this.panel) out.push({ r: this.cur('panel', this.panel.to), glass: this.panel.glass });
    return out;
  }

  updateGlass() {
    if (!this.cfg) return;
    const shapes = this.shapes();
    // живой захват нужен, только пока есть хоть один стеклянный виджет
    if (this.wallInfo?.live && !this.preview) {
      const any = shapes.some((x) => this.glass[x.glass]);
      if (!any && this.liveStream) { this.stopLive(); this.wallSize = null; for (const L of Object.values(this.glass)) { L.media?.remove(); L.media = null; } }
      else if (any && !this.liveStream) { this.startLive(); }
    }
    const s = this.cfg.theme.scale || 1, rad = (this.cfg.theme.radius || 0) * s, M = 90;
    for (const [mode, L] of Object.entries(this.glass)) {
      const items = shapes.filter((x) => x.glass === mode);
      if (!items.length || !this.wallSize) { L.el.hidden = true; L.media?.pause?.(); continue; }
      const rects = items.map(({ r }) => ({ x: r.x * s, y: r.y * s, w: r.w * s, h: r.h * s }));
      const bx = Math.min(...rects.map((r) => r.x)) - M, by = Math.min(...rects.map((r) => r.y)) - M;
      const bw = Math.max(...rects.map((r) => r.x + r.w)) + M - bx, bh = Math.max(...rects.map((r) => r.y + r.h)) + M - by;
      Object.assign(L.el.style, { left: bx + 'px', top: by + 'px', width: bw + 'px', height: bh + 'px', background: this.wallInfo.fill || '#000' });
      L.el.hidden = false;
      // фильтры считаем в уменьшенном слое (q раз) и растягиваем обратно: после размытия разницы не видно,
      // а пикселей в 4–16 раз меньше — для живого видео это главное
      const blur = (this.cfg.theme.blur ?? 12) * (mode === 'liquid' ? 0.5 : 1);
      const q = blur >= 12 ? 4 : blur >= 6 ? 2 : 1;
      Object.assign(L.inner.style, {
        width: bw / q + 'px', height: bh / q + 'px', transform: `scale(${q})`,
        filter: mode === 'liquid' ? `url(#lg-distort-${q}) blur(${blur / q}px) saturate(1.9) brightness(1.06)` : `blur(${blur / q}px) saturate(1.5)`,
      });
      if (!L.media) { L.media = this.makeMedia(); L.inner.appendChild(L.media); }
      L.media.play?.().catch?.(() => {});
      const wr = this.wallRect();
      Object.assign(L.media.style, { left: (wr.x - bx) / q + 'px', top: (wr.y - by) / q + 'px', width: wr.w / q + 'px', height: wr.h / q + 'px' });
      const path = rects.map(({ x, y, w, h }) => {
        const r = Math.min(rad, w / 2, h / 2); x -= bx; y -= by;
        return `M${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h - r}A${r},${r} 0 0 1 ${x + w - r},${y + h}` +
          `H${x + r}A${r},${r} 0 0 1 ${x},${y + h - r}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}Z`;
      }).join('');
      L.el.style.clipPath = `path('${path}')`;
    }
  }

  applyTheme(t) {
    const r = this.root.style, [R, G, B] = W.hexToRgb(t.card);
    r.setProperty('--accent', (t.coverAccent && this.coverColor) || t.accent); r.setProperty('--card-rgb', `${R},${G},${B}`); r.setProperty('--card-a', t.opacity);
    r.setProperty('--text', t.text); r.setProperty('--radius', `${t.radius}px`); r.setProperty('--blur', `${t.blur}px`);
    r.setProperty('--font', t.font);
    this.layer.style.zoom = t.scale || 1;
    this.root.dataset.glow = !!t.glow; this.root.dataset.border = t.border !== false;
  }

  styleOf(c) {
    const def = W.types[c.type];
    return { ...(def.styleFor?.(c.options) || {}), ...Object.fromEntries(Object.entries(c.style || {}).filter(([, v]) => v !== '' && v != null)) };
  }

  applyCardStyle(it) {
    const c = it.cfg, st = this.styleOf(c), cs = it.card.style;
    ['--accent', '--card-rgb', '--card-a', '--text'].forEach((p) => cs.removeProperty(p));
    if (st.accent) cs.setProperty('--accent', st.accent);
    if (st.card) cs.setProperty('--card-rgb', W.hexToRgb(st.card).join(','));
    if (st.opacity != null) cs.setProperty('--card-a', st.opacity);
    if (st.text) cs.setProperty('--text', st.text);
    it.card.dataset.glass = st.glass || this.cfg.theme.glass || 'none';
    cs.left = W.at(c.x) + 'px'; cs.top = W.at(c.y) + 'px';
    cs.width = W.span(c.w) + 'px'; cs.height = W.span(c.h) + 'px';
    it.card.dataset.size = `${c.w}x${c.h}`;
  }

  mount(c) {
    const def = W.types[c.type];
    const card = document.createElement('section');
    card.className = `card wt-${c.type}`;
    card.dataset.id = c.id;
    card.innerHTML = '<div class="g-tint"></div><div class="g-shine"></div><div class="content"></div>';
    this.layer.appendChild(card);
    const it = { cfg: c, card, key: '', api: {} };
    const ctx = {
      id: c.id, preview: this.preview, w: c.w, h: c.h, card,
      get options() { return it.cfg.options; },
      store: W.store(c.id),
      save: (patch) => this.onOptions?.(c.id, patch),
    };
    try { it.api = def.mount(card.querySelector('.content'), ctx) || {}; } catch (e) { console.error(c.type, e); }
    // клик по виджету раскрывает подробности (кнопки и поля внутри работают как обычно)
    if (def.details && !this.preview) {
      card.classList.add('has-details');
      card.addEventListener('click', (e) => {
        if (e.target.closest('button, a, input, textarea, select, label, [contenteditable]')) return;
        this.openDetails(c.id);
      });
    }
    return it;
  }

  render(cfg) {
    const first = !this.cfg;
    this.cfg = cfg;
    this.applyTheme(cfg.theme);
    const seen = new Set();
    let n = 0;
    for (const c of cfg.widgets) {
      if (!W.types[c.type]) continue;
      seen.add(c.id);
      const key = JSON.stringify([c.type, c.w, c.h, c.options]);
      let it = this.inst.get(c.id), was = it ? Engine.cellRect(it.cfg) : null, resized = false;
      if (it && it.key !== key) {
        // если тип и размер те же и виджет умеет обновляться на месте — не пересоздаём
        if (it.api.update && it.cfg.type === c.type && it.cfg.w === c.w && it.cfg.h === c.h) { it.cfg = c; it.api.update(c.options); }
        else { this.dropCard(it); it = null; resized = true; }
      }
      if (!it) {
        it = this.mount(c); this.inst.set(c.id, it);
        // при запуске виджеты появляются по очереди
        if (first && W.motion) it.card.style.animationDelay = Math.min(n * 45, 600) + 'ms';
      }
      it.cfg = c; it.key = key;
      this.applyCardStyle(it);
      const now = Engine.cellRect(c);
      if (was && (was.x !== now.x || was.y !== now.y || was.w !== now.w || was.h !== now.h)) this.slide(it, was, now, resized);
      n++;
    }
    for (const [id, it] of this.inst) if (!seen.has(id)) { this.dropCard(it); this.inst.delete(id); }
    if (this.panel && !this.inst.has(this.panel.id)) this.closeDetails();
    this.updateGlass();
    this.onRender?.();
  }

  // прямоугольники виджетов в пикселях окна (для формы окна на рабочем столе);
  // пока что-то едет — и старое, и новое место, чтобы карточку не обрезало
  rects() {
    if (!this.cfg) return [];
    const s = this.cfg.theme.scale || 1, rad = this.cfg.theme.radius || 0;
    const list = this.cfg.widgets.filter((c) => W.types[c.type]).map((c) => Engine.cellRect(c));
    for (const a of this.anims.values()) list.push(a.from, a.to);
    if (this.panel) list.push(this.panel.to);
    return list.map((c) => ({ x: c.x * s, y: c.y * s, w: c.w * s, h: c.h * s, r: Math.min(rad, Math.min(c.w, c.h) / 2) * s }));
  }
};
