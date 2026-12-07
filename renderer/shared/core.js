'use strict';
/* Ядро: реестр типов виджетов, темы, общий движок отрисовки.
   Один и тот же движок рисует виджеты и на рабочем столе, и в превью редактора. */

const W = (window.W = { types: {}, order: [] });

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
  ['"Cascadia Code", Consolas, monospace', 'Моноширинный'],
  ['Georgia, "Times New Roman", serif', 'С засечками'],
  ['"Segoe Print", "Comic Sans MS", cursive', 'Рукописный'],
];
W.themes = {
  dark:     { name: 'Тёмное стекло',  accent: '#e5493a', card: '#26223a', opacity: 0.8,  text: '#f4f2f7', radius: 26, glass: 'none',    blur: 24, border: true,  glow: false, font: W.FONTS[0][0] },
  liquid:   { name: 'Liquid Glass',   accent: '#0a84ff', card: '#141a2e', opacity: 0.2, text: '#ffffff', radius: 30, glass: 'liquid',  blur: 12, border: false, glow: false, font: W.FONTS[0][0] },
  frosted:  { name: 'Матовое стекло', accent: '#ff9f0a', card: '#16141f', opacity: 0.38, text: '#ffffff', radius: 24, glass: 'frosted', blur: 30, border: true,  glow: false, font: W.FONTS[0][0] },
  light:    { name: 'Светлая',        accent: '#007aff', card: '#f5f5f7', opacity: 0.9,  text: '#1d1d1f', radius: 22, glass: 'none',    blur: 24, border: true,  glow: false, font: W.FONTS[0][0] },
  neon:     { name: 'Неон',           accent: '#00f0ff', card: '#07070f', opacity: 0.88, text: '#e8fbff', radius: 16, glass: 'none',    blur: 24, border: true,  glow: true,  font: W.FONTS[1][0] },
  minimal:  { name: 'Минимализм',     accent: '#ffffff', card: '#000000', opacity: 0.0,  text: '#ffffff', radius: 0,  glass: 'none',    blur: 24, border: false, glow: false, font: W.FONTS[0][0] },
  terminal: { name: 'Терминал',       accent: '#39ff7a', card: '#040804', opacity: 0.9,  text: '#39ff7a', radius: 6,  glass: 'none',    blur: 24, border: true,  glow: true,  font: W.FONTS[2][0] },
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
    ensureDefs();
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

  updateGlass() {
    if (!this.cfg) return;
    // живой захват нужен, только пока есть хоть один стеклянный виджет
    if (this.wallInfo?.live && !this.preview) {
      const any = [...this.inst.values()].some((it) => this.glass[it.card.dataset.glass]);
      if (!any && this.liveStream) { this.stopLive(); this.wallSize = null; for (const L of Object.values(this.glass)) { L.media?.remove(); L.media = null; } }
      else if (any && !this.liveStream) { this.startLive(); }
    }
    const s = this.cfg.theme.scale || 1, rad = (this.cfg.theme.radius || 0) * s, M = 90;
    for (const [mode, L] of Object.entries(this.glass)) {
      const items = [...this.inst.values()].filter((it) => it.card.dataset.glass === mode);
      if (!items.length || !this.wallSize) { L.el.hidden = true; L.media?.pause?.(); continue; }
      const rects = items.map(({ cfg: c }) => ({ x: W.at(c.x) * s, y: W.at(c.y) * s, w: W.span(c.w) * s, h: W.span(c.h) * s }));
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
    r.setProperty('--accent', t.accent); r.setProperty('--card-rgb', `${R},${G},${B}`); r.setProperty('--card-a', t.opacity);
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
    return it;
  }

  render(cfg) {
    this.cfg = cfg;
    this.applyTheme(cfg.theme);
    const seen = new Set();
    for (const c of cfg.widgets) {
      if (!W.types[c.type]) continue;
      seen.add(c.id);
      const key = JSON.stringify([c.type, c.w, c.h, c.options]);
      let it = this.inst.get(c.id);
      if (it && it.key !== key) {
        // если тип и размер те же и виджет умеет обновляться на месте — не пересоздаём
        if (it.api.update && it.cfg.type === c.type && it.cfg.w === c.w && it.cfg.h === c.h) { it.cfg = c; it.api.update(c.options); }
        else { it.api.destroy?.(); it.card.remove(); it = null; }
      }
      if (!it) { it = this.mount(c); this.inst.set(c.id, it); }
      it.cfg = c; it.key = key;
      this.applyCardStyle(it);
    }
    for (const [id, it] of this.inst) if (!seen.has(id)) { it.api.destroy?.(); it.card.remove(); this.inst.delete(id); }
    this.updateGlass();
    this.onRender?.();
  }

  // прямоугольники виджетов в пикселях окна (для формы окна на рабочем столе)
  rects() {
    const s = this.cfg?.theme.scale || 1, r = this.cfg?.theme.radius || 0;
    return (this.cfg?.widgets || []).filter((c) => W.types[c.type]).map((c) => ({
      x: W.at(c.x) * s, y: W.at(c.y) * s, w: W.span(c.w) * s, h: W.span(c.h) * s, r: Math.min(r, W.span(Math.min(c.w, c.h)) / 2) * s,
    }));
  }
};
