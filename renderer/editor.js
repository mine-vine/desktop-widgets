'use strict';
/* Окно-редактор: галерея виджетов, темы, живое превью экрана с перетаскиванием, свойства виджета. */
(async () => {
  const $ = (s, el = document) => el.querySelector(s);
  const { esc, L } = W;
  const api = window.api;

  // статичные подписи из editor.html: data-en / data-en-title / data-en-ph
  if (W.lang === 'en') {
    document.querySelectorAll('[data-en]').forEach((e) => (e.textContent = e.dataset.en));
    document.querySelectorAll('[data-en-title]').forEach((e) => (e.title = e.dataset.enTitle));
    document.querySelectorAll('[data-en-ph]').forEach((e) => (e.placeholder = e.dataset.enPh));
  }

  let cfg = await api.getConfig();
  if (!cfg || cfg.version !== 2) { cfg = W.defaultConfig(); api.setConfig(cfg); }
  let wall = await api.getWallpaper();
  let sel = null, K = 1;

  const engine = new W.Engine($('#preview'), { preview: true });
  engine.setWallpaper(wall);

  const scr = () => ({ w: wall.workArea.width, h: wall.workArea.height });
  const grid = () => { const s = cfg.theme.scale || 1; return { cols: W.cells(scr().w / s), rows: W.cells(scr().h / s) }; };
  const byId = (id) => cfg.widgets.find((w) => w.id === id);

  // ---------- изменения + отмена (правки в течение 0.7 с склеиваются в один шаг) ----------
  const undo = [];
  let snap = null, snapT = 0;
  const flushUndo = () => { if (snap) { undo.push(snap); if (undo.length > 80) undo.shift(); snap = null; } $('#undo').disabled = !undo.length; };
  function commit(next, { inspector = false, theme = false } = {}) {
    if (!snap) snap = JSON.stringify(cfg);
    clearTimeout(snapT); snapT = setTimeout(flushUndo, 700);
    cfg = next;
    api.setConfig(cfg);
    engine.render(cfg); renderOverlay(); status();
    if (inspector) renderInspector();
    if (theme) renderTheme();
    $('#undo').disabled = false;
  }
  function doUndo() {
    clearTimeout(snapT); flushUndo();
    const s = undo.pop(); if (!s) return;
    cfg = JSON.parse(s); api.setConfig(cfg);
    if (sel && !byId(sel)) sel = null;
    engine.render(cfg); renderOverlay(); renderInspector(); renderTheme(); status();
    $('#undo').disabled = !undo.length;
  }
  const patchWidget = (id, patch, opts) => commit({
    ...cfg,
    widgets: cfg.widgets.map((w) => (w.id !== id ? w : {
      ...w, ...patch,
      options: patch.options ? { ...w.options, ...patch.options } : w.options,
      style: patch.style ? Object.fromEntries(Object.entries({ ...w.style, ...patch.style }).filter(([, v]) => v !== undefined)) : w.style,
    })),
  }, opts);
  const patchTheme = (patch, opts) => commit({ ...cfg, theme: { ...cfg.theme, preset: 'custom', ...patch } }, opts);

  let toastT = 0;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200);
  }
  const plural = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);
  function status() {
    const g = grid();
    const out = cfg.widgets.filter((w) => w.x + w.w > g.cols || w.y + w.h > g.rows).length;
    const n = cfg.widgets.length;
    const words = W.lang === 'en' ? (n === 1 ? 'widget' : 'widgets') : plural(n, 'виджет', 'виджета', 'виджетов');
    $('#status').innerHTML = `<span><b>${n}</b> ${words}</span><span>${L('Сетка', 'Grid')} <b>${g.cols}×${g.rows}</b></span><span>${scr().w}×${scr().h}</span>${out ? `<span class="warn">${out} ${L('не помещается', "don't fit")}</span>` : ''}`;
  }

  // ---------- геометрия ----------
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const collides = (id, r) => cfg.widgets.some((w) => w.id !== id && overlaps(r, w));
  function findSpot(w, h, ignoreId = null) {
    const g = grid();
    for (let y = 0; y + h <= g.rows; y++) for (let x = 0; x + w <= g.cols; x++) if (!collides(ignoreId, { x, y, w, h })) return { x, y };
    return null;
  }

  // ---------- сцена (уменьшенный экран) ----------
  const screenEl = $('#screen'), stage = $('#stage'), overlay = $('#overlay');
  // фон превью = те же обои, что под стеклом (картинка, превью или видео Wallpaper Engine)
  let bgMedia = null;
  function paintWallpaper() {
    const { w, h } = scr();
    screenEl.style.width = w + 'px'; screenEl.style.height = h + 'px';
    bgMedia?.remove(); bgMedia = null;
    if (!engine.wallSize) return;
    screenEl.style.background = wall.fill || '#000';
    bgMedia = engine.makeMedia();
    const r = engine.wallRect();
    Object.assign(bgMedia.style, { position: 'absolute', left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', maxWidth: 'none', pointerEvents: 'none' });
    screenEl.prepend(bgMedia);
  }
  engine.onWall = paintWallpaper;
  function layoutStage() {
    const r = $('#stage-wrap').getBoundingClientRect(), { w, h } = scr();
    K = Math.max(0.1, Math.min((r.width - 44) / w, (r.height - 44) / h));
    stage.style.width = w * K + 'px'; stage.style.height = h * K + 'px';
    screenEl.style.transform = `scale(${K})`;
  }
  new ResizeObserver(layoutStage).observe($('#stage-wrap'));

  function renderOverlay() {
    const s = cfg.theme.scale || 1, g = grid();
    let cells = '';
    for (let y = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++) cells += `<div class="cell" style="left:${W.at(x)}px;top:${W.at(y)}px;width:${W.UNIT}px;height:${W.UNIT}px"></div>`;
    overlay.innerHTML = `<div class="zoomer" style="position:absolute;inset:0;zoom:${s}"><div class="grid-bg">${cells}</div>` +
      cfg.widgets.filter((w) => W.types[w.type]).map((w) => `<div class="ov ${w.id === sel ? 'sel' : ''} ${w.y === 0 ? 'top' : ''}" data-id="${w.id}"
        style="left:${W.at(w.x)}px;top:${W.at(w.y)}px;width:${W.span(w.w)}px;height:${W.span(w.h)}px;--r:${cfg.theme.radius}px">
        <span class="tag">${esc(W.types[w.type].name)}</span></div>`).join('') + '</div>';
  }
  function select(id) {
    sel = id;
    overlay.querySelectorAll('.ov').forEach((o) => o.classList.toggle('sel', o.dataset.id === id));
    renderInspector();
  }

  // перетаскивание по сетке
  overlay.addEventListener('pointerdown', (e) => {
    const box = e.target.closest('.ov');
    if (!box) { select(null); return; }
    const w = byId(box.dataset.id); if (!w) return;
    select(w.id);
    const start = { px: e.clientX, py: e.clientY }, step = (W.UNIT + W.GAP) * (cfg.theme.scale || 1) * K, g = grid();
    let nx = w.x, ny = w.y, bad = false;
    box.setPointerCapture(e.pointerId); box.classList.add('drag'); overlay.classList.add('dragging');
    const move = (ev) => {
      const x = Math.max(0, Math.min(g.cols - w.w, w.x + Math.round((ev.clientX - start.px) / step)));
      const y = Math.max(0, Math.min(g.rows - w.h, w.y + Math.round((ev.clientY - start.py) / step)));
      if (x === nx && y === ny) return;
      nx = x; ny = y;
      bad = collides(w.id, { x, y, w: w.w, h: w.h });
      box.style.left = W.at(x) + 'px'; box.style.top = W.at(y) + 'px'; box.classList.toggle('bad', bad);
      engine.render({ ...cfg, widgets: cfg.widgets.map((o) => (o.id === w.id ? { ...o, x, y } : o)) });
    };
    const up = () => {
      box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up);
      overlay.classList.remove('dragging'); box.classList.remove('drag');
      if ((nx !== w.x || ny !== w.y) && !bad) patchWidget(w.id, { x: nx, y: ny });
      else { if (bad) toast(L('Там уже есть виджет — место занято', 'That spot is taken by another widget')); engine.render(cfg); renderOverlay(); }
    };
    box.addEventListener('pointermove', move); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  });

  // ---------- галерея ----------
  const GROUPS = [
    [L('Время', 'Time'), ['clock', 'worldclock', 'calendar', 'events', 'countdown', 'pomodoro']],
    [L('Продуктивность', 'Productivity'), ['reminders', 'note', 'launcher']],
    [L('Медиа', 'Media'), ['media', 'visualizer', 'photos']],
    [L('Информация', 'Info'), ['weather', 'currency']],
    [L('Система', 'System'), ['system', 'network', 'batteries']],
  ];
  const listed = new Set(GROUPS.flatMap(([, t]) => t));
  const rest = W.order.filter((t) => !listed.has(t));
  if (rest.length) GROUPS.push([L('Другое', 'Other'), rest]);
  function renderGallery() {
    const q = $('#search').value.trim().toLowerCase();
    const hit = (t) => !q || (W.types[t].name + ' ' + (W.types[t].desc || '')).toLowerCase().includes(q);
    const html = GROUPS.map(([g, list]) => {
      const items = list.filter((t) => W.types[t] && hit(t));
      if (!items.length) return '';
      return `<div class="g-group">${g}</div>` + items.map((t) => {
        const d = W.types[t];
        return `<button class="g-item" data-type="${t}" title="${L('Добавить на рабочий стол', 'Add to desktop')}">${EI.tile(t)}<span class="gt"><b>${esc(d.name)}</b><small>${esc(d.desc || '')}</small></span><span class="add">${EI.icon('plus')}</span></button>`;
      }).join('');
    }).join('');
    $('#gallery').innerHTML = html || `<div class="g-empty">${L('Ничего не нашлось', 'Nothing found')}</div>`;
  }
  $('#search-ic').innerHTML = EI.icon('search');
  $('#search').addEventListener('input', renderGallery);
  renderGallery();
  $('#gallery').addEventListener('click', (e) => {
    const b = e.target.closest('.g-item'); if (!b) return;
    const def = W.types[b.dataset.type];
    for (const [w, h] of def.sizes) {
      const spot = findSpot(w, h);
      if (!spot) continue;
      const nw = { id: b.dataset.type + '-' + W.uid(), type: b.dataset.type, ...spot, w, h, options: structuredClone(def.defaults), style: {} };
      sel = nw.id;
      commit({ ...cfg, widgets: [...cfg.widgets, nw] }, { inspector: true });
      return;
    }
    toast(L('Нет свободного места — уменьшите виджеты в «Оформление → Размер виджетов» или уберите лишние', 'No free space — make widgets smaller in Appearance → Widget size, or remove some'));
  });
  document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
    $('#tab-add').hidden = b.dataset.tab !== 'add'; $('#tab-theme').hidden = b.dataset.tab !== 'theme';
  }));

  // ---------- элементы форм ----------
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const field = (label, inner, val = '') => h(`<div class="field"><div class="lbl"><span>${esc(label)}</span><span class="val">${val}</span></div></div>`).appendChild(inner).parentElement;
  const debounce = (fn, ms) => { let t = 0; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const INHERIT = L('как в теме', 'theme default');

  function colorField(label, value, fallback, onChange, onReset) {
    const el = h(`<div class="field"><div class="lbl"><span>${esc(label)}</span></div><div class="color"><input type="color"><code></code>${onReset ? `<button class="x-btn" title="${INHERIT}">×</button>` : ''}</div></div>`);
    const inp = $('input', el), code = $('code', el);
    const show = (v) => { inp.value = v || fallback; code.innerHTML = v ? v : `<span class="inherit">${INHERIT}</span>`; };
    show(value);
    inp.addEventListener('input', () => { code.textContent = inp.value; onChange(inp.value); });
    if (onReset) $('button', el).onclick = () => { show(null); onReset(); };
    return el;
  }
  function rangeField(label, value, { min, max, step, fmt = (v) => v, inherit = false }, onChange, onReset) {
    const el = h(`<div class="field"><div class="lbl"><span>${esc(label)}</span><span class="row"><span class="val"></span>${onReset ? `<button class="x-btn" title="${INHERIT}">×</button>` : ''}</span></div><input type="range" min="${min}" max="${max}" step="${step}"></div>`);
    const inp = $('input', el), val = $('.val', el);
    const show = (v, inh) => {
      inp.value = v; val.innerHTML = inh ? `<span class="inherit">${INHERIT}</span>` : fmt(+v);
      inp.style.setProperty('--p', ((v - min) / (max - min)) * 100 + '%');
    };
    show(value, inherit);
    inp.addEventListener('input', () => { show(inp.value, false); onChange(+inp.value); });
    if (onReset) $('.x-btn', el).onclick = () => { onReset(); };
    return el;
  }
  const toggleField = (label, value, onChange) => {
    const el = h(`<label class="switch"><span>${esc(label)}</span><input type="checkbox"></label>`);
    $('input', el).checked = !!value; $('input', el).onchange = (e) => onChange(e.target.checked);
    return el;
  };
  function selectField(label, value, choices, onChange) {
    const s = h(`<select class="inp">${choices.map(([v, l]) => `<option value="${esc(String(v))}">${esc(l)}</option>`).join('')}</select>`);
    s.value = String(value);
    s.onchange = () => onChange(choices.find(([v]) => String(v) === s.value)[0]);
    return field(label, s);
  }
  function segField(label, value, choices, onChange) {
    const el = h(`<div class="seg">${choices.map(([v, l]) => `<button data-v="${v}" class="${v === value ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`);
    el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); onChange(b.dataset.v); };
    return field(label, el);
  }
  const fmtEventWhen = (x) => {
    const d = new Date(x.date + 'T' + (x.time || '00:00'));
    if (isNaN(d)) return '';
    const rep = { weekly: L('каждую неделю', 'weekly'), monthly: L('каждый месяц', 'monthly'), yearly: L('каждый год', 'yearly') }[x.repeat];
    return d.toLocaleDateString(W.locale, { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }) +
      (x.time ? ', ' + d.toLocaleTimeString(W.locale, { hour: W.lang === 'en' ? 'numeric' : '2-digit', minute: '2-digit' }) : '') + (rep ? ' · ' + rep : '');
  };

  // контрол для опции виджета по её схеме
  function optionControl(w, o) {
    const v = w.options[o.key];
    const set = (val, rerender = false) => patchWidget(w.id, { options: { [o.key]: val } }, { inspector: rerender });
    const needsRerender = W.types[w.type].options.some((x) => x.when);
    switch (o.type) {
      case 'toggle': return toggleField(o.label, v, (val) => set(val, needsRerender));
      case 'select': return selectField(o.label, v, o.choices, (val) => set(val, needsRerender));
      case 'text': { const i = h('<input class="inp">'); i.value = v ?? ''; i.oninput = debounce(() => set(i.value), 250); return field(o.label, i); }
      case 'textarea': { const i = h('<textarea class="inp"></textarea>'); i.value = v ?? ''; i.oninput = debounce(() => set(i.value), 300); return field(o.label, i); }
      case 'number': { const i = h(`<input class="inp" type="number" min="${o.min}" max="${o.max}">`); i.value = v; i.onchange = () => { const n = Math.max(o.min, Math.min(o.max, Math.round(+i.value || o.min))); i.value = n; set(n); }; return field(o.label, i); }
      case 'datetime': { const i = h('<input class="inp" type="datetime-local">'); i.value = v || ''; i.onchange = () => set(i.value); return field(o.label, i); }
      case 'styles': {
        // плитки с иконками: [значение, подпись, svg-пути 24×24]
        const el = h(`<div class="styles">${o.choices.map(([val, l, svg]) => `<button class="st ${val === v ? 'on' : ''}" data-v="${val}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${svg}</svg><span>${esc(l)}</span></button>`).join('')}</div>`);
        el.onclick = (e) => { const b = e.target.closest('.st'); if (!b) return; el.querySelectorAll('.st').forEach((x) => x.classList.toggle('on', x === b)); set(b.dataset.v, needsRerender); };
        return field(o.label, el);
      }
      case 'swatches': {
        const el = h(`<div class="swatches">${o.choices.map(([val, l, c]) => `<button class="sw ${val === v ? 'on' : ''}" data-v="${val}" title="${esc(l)}" style="background:${c}"></button>`).join('')}</div>`);
        el.onclick = (e) => { const b = e.target.closest('.sw'); if (!b) return; el.querySelectorAll('.sw').forEach((x) => x.classList.toggle('on', x === b)); set(b.dataset.v); };
        return field(o.label, el);
      }
      case 'multi': {
        const cur = new Set(v || []);
        const el = h(`<div class="checklist">${o.choices.map(([val, l]) => `<label><input type="checkbox" value="${esc(val)}" ${cur.has(val) ? 'checked' : ''}>${esc(l)}</label>`).join('')}</div>`);
        el.onchange = (e) => {
          const picked = [...el.querySelectorAll('input:checked')].map((x) => x.value);
          if (o.max && picked.length > o.max) { e.target.checked = false; toast(L(`Не больше ${o.max}`, `No more than ${o.max}`)); return; }
          // сохраняем порядок: старые по порядку + новые в конец
          const order = [...(v || []).filter((x) => picked.includes(x)), ...picked.filter((x) => !(v || []).includes(x))];
          v = order; set(order);
        };
        return field(`${o.label}${o.max ? L(` (до ${o.max})`, ` (up to ${o.max})`) : ''}`, el);
      }
      case 'city': {
        const el = h(`<div><div class="row"><input class="inp" placeholder="${L('Найти город…', 'Find a city…')}"><button class="btn small">${L('Найти', 'Search')}</button></div><div class="results"></div></div>`);
        const inp = $('input', el), res = $('.results', el);
        const search = async () => {
          const qv = inp.value.trim(); if (!qv) return;
          res.innerHTML = `<span class="inherit">${L('Ищу…', 'Searching…')}</span>`;
          try {
            const r = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=${W.lang}&name=${encodeURIComponent(qv)}`)).json();
            res.innerHTML = (r.results || []).map((g, i) => `<button data-i="${i}">${esc(g.name)}<small>${esc([g.admin1, g.country].filter(Boolean).join(', '))}</small></button>`).join('') || `<span class="inherit">${L('Ничего не найдено', 'Nothing found')}</span>`;
            res.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const g = r.results[+b.dataset.i]; set({ name: g.name, lat: g.latitude, lon: g.longitude }, true); };
          } catch { res.innerHTML = `<span class="inherit">${L('Нет сети', 'Offline')}</span>`; }
        };
        $('button', el).onclick = search; inp.onkeydown = (e) => { if (e.key === 'Enter') search(); };
        return field(o.label, el, esc(v?.name || ''));
      }
      case 'photos': {
        const list = v || [];
        const el = h(`<div><div class="thumbs">${list.slice(0, 15).map((s) => `<img src="${esc(s)}">`).join('')}</div>
          <div class="row"><button class="btn small pick">${list.length ? L('Заменить…', 'Replace…') : L('Выбрать фото…', 'Choose photos…')}</button>${list.length ? `<button class="btn small more">${L('Добавить', 'Add')}</button><button class="btn small danger clr">${L('Очистить', 'Clear')}</button>` : ''}</div></div>`);
        $('.pick', el).onclick = async () => { const r = await api.pickPhotos(); if (r?.length) set(r, true); };
        if (list.length) {
          $('.more', el).onclick = async () => { const r = await api.pickPhotos(); if (r?.length) set([...list, ...r.filter((x) => !list.includes(x))], true); };
          $('.clr', el).onclick = () => set([], true);
        }
        return field(o.label, el, list.length ? `${list.length} ${L('шт.', '')}` : '');
      }
      case 'launcher': {
        const items = v || [];
        const el = h(`<div><div class="l-list">${items.map((it, i) => `<div class="l-row" data-i="${i}">${it.icon ? `<img src="${esc(it.icon)}">` : `<span class="ph">${esc((it.name || '?')[0].toUpperCase())}</span>`}
          <input value="${esc(it.name)}" title="${esc(it.target)}"><button class="x-btn up" title="${L('Выше', 'Move up')}">↑</button><button class="x-btn del" title="${L('Убрать', 'Remove')}">×</button></div>`).join('')}</div>
          <div class="row"><button class="btn small file">${L('+ Программа', '+ App')}</button><button class="btn small dir">${L('+ Папка', '+ Folder')}</button><button class="btn small web">${L('+ Сайт', '+ Website')}</button></div>
          <div class="site-form" hidden style="margin-top:8px"><input class="inp url" placeholder="https://…" style="margin-bottom:6px"><div class="row"><input class="inp nm" placeholder="${L('Название', 'Name')}"><button class="btn small primary ok">OK</button></div></div></div>`);
        const save = (arr) => set(arr, true);
        el.querySelectorAll('.l-row').forEach((row) => {
          const i = +row.dataset.i;
          $('input', row).onchange = (e) => save(items.map((it, k) => (k === i ? { ...it, name: e.target.value } : it)));
          $('.del', row).onclick = () => save(items.filter((_, k) => k !== i));
          $('.up', row).onclick = () => { if (!i) return; const a = [...items]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; save(a); };
        });
        const add = async (kind) => { const r = await api.pickLaunch(kind); if (r) save([...items, r]); };
        $('.file', el).onclick = () => add('file'); $('.dir', el).onclick = () => add('folder');
        $('.web', el).onclick = () => { $('.site-form', el).hidden = false; $('.url', el).focus(); };
        $('.ok', el).onclick = () => {
          let url = $('.url', el).value.trim(); if (!url) return;
          if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
          let name = $('.nm', el).value.trim();
          if (!name) { try { name = new URL(url).hostname.replace(/^www\./, ''); } catch { name = url; } }
          save([...items, { name, target: url, icon: null }]);
        };
        return field(o.label, el);
      }
      case 'actions': {
        // сценарий «Кнопки»: список действий по порядку, у каждого — свой параметр
        const items = v || [], A = W.ACTIONS;
        const param = (a) => {
          const d = A[a.type];
          if (d.choices) return `<select class="inp p">${d.choices.map(([cv, cl]) => `<option value="${esc(cv)}" ${cv === a.v ? 'selected' : ''}>${esc(cl)}</option>`).join('')}</select>`;
          if (a.type === 'open') return `<span class="p-open" title="${esc(a.v || '')}">${esc(a.name || a.v || L('не выбрано', 'not set'))}</span>`;
          return `<span class="p-num"><input class="inp p" type="number" min="${d.min}" max="${d.max}" value="${esc(String(a.v ?? d.def))}"><small>${esc(d.unit)}</small></span>`;
        };
        const el = h(`<div><div class="ac-list">${items.map((a, i) => A[a.type] ? `<div class="ac-row" data-i="${i}"><b>${i + 1}</b><span class="ac-k">${esc(A[a.type].label)}</span>${param(a)}
            <button class="x-btn up" title="${L('Выше', 'Move up')}">↑</button><button class="x-btn del" title="${L('Убрать', 'Remove')}">×</button></div>` : '').join('') || `<div class="ac-empty">${L('Пока ничего — добавьте первое действие', 'Nothing yet — add the first action')}</div>`}</div>
          <div class="row ac-add"><select class="inp add-k"><option value="">${L('+ Добавить действие…', '+ Add an action…')}</option>${Object.entries(A).map(([k, d]) => `<option value="${k}">${esc(d.label)}</option>`).join('')}</select>
            <button class="btn small try" ${items.length ? '' : 'disabled'} title="${L('Выполнить сценарий сейчас', 'Run the scene now')}">▶ ${L('Проверить', 'Try')}</button></div>
          <div class="open-form" hidden><div class="row"><button class="btn small file">${L('Программа', 'App')}</button><button class="btn small dir">${L('Папка', 'Folder')}</button><input class="inp url" placeholder="https://…"><button class="btn small primary ok">OK</button></div></div></div>`);
        const save = (arr) => set(arr, true);
        const patch = (i, p) => save(items.map((a, k) => (k === i ? { ...a, ...p } : a)));
        el.querySelectorAll('.ac-row').forEach((row) => {
          const i = +row.dataset.i, a = items[i], d = A[a.type], p = $('.p', row);
          if (p) p.onchange = () => patch(i, { v: d.choices ? p.value : Math.max(d.min, Math.min(d.max, Math.round(+p.value || d.def))) });
          $('.del', row).onclick = () => save(items.filter((_, k) => k !== i));
          $('.up', row).onclick = () => { if (!i) return; const arr = [...items]; [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; save(arr); };
        });
        const form = $('.open-form', el), addK = $('.add-k', el);
        addK.onchange = () => {
          const k = addK.value; if (!k) return;
          if (k === 'open') { form.hidden = false; addK.value = ''; return; }
          save([...items, { type: k, v: A[k].def }]);
        };
        const addOpen = async (kind) => { const r = await api.pickLaunch(kind); if (r) save([...items, { type: 'open', v: r.target, name: r.name }]); };
        $('.file', el).onclick = () => addOpen('file'); $('.dir', el).onclick = () => addOpen('folder');
        $('.ok', el).onclick = () => {
          let url = $('.url', el).value.trim(); if (!url) return;
          if (!/^[a-z][\w+.-]*:/i.test(url)) url = 'https://' + url;
          let name; try { name = new URL(url).hostname.replace(/^www\./, '') || url; } catch { name = url; }
          save([...items, { type: 'open', v: url, name }]);
        };
        $('.url', el).onkeydown = (e) => { if (e.key === 'Enter') $('.ok', el).click(); };
        $('.try', el).onclick = () => { W.runActions(items); toast(L('Сценарий запущен', 'Scene started')); };
        return field(o.label, el);
      }
      case 'events': {
        // свои события: название, дата, время (пусто = весь день), повтор
        const items = v || [];
        const today = new Date(), iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        const el = h(`<div><div class="ev-rows">${items.map((x, i) => `<div class="ev-row" data-i="${i}"><i style="background:${esc(x.color || 'var(--acc)')}"></i>
            <span class="t"><b>${esc(x.title)}</b><small>${esc(fmtEventWhen(x))}${x.link ? ` · <span title="${esc(x.link)}">🔗 ${L('созвон', 'call')}</span>` : ''}</small></span><button class="x-btn del" title="${L('Удалить', 'Delete')}">×</button></div>`).join('')}</div>
          <div class="ev-form"><input class="inp nm" placeholder="${L('Например: День рождения мамы', 'e.g. Mom’s birthday')}" maxlength="80">
            <input class="inp lk" type="url" spellcheck="false" placeholder="${L('Ссылка на созвон (необязательно)', 'Meeting link (optional)')}" title="${L('Zoom, Google Meet, Teams, Телемост — любая ссылка. За 5 минут до начала островок покажет кнопку «Подключиться»', 'Zoom, Google Meet, Teams — any link. 5 minutes before the start the island shows a Join button')}">
            <div class="row"><input class="inp dt" type="date" value="${iso}"><input class="inp tm" type="time" title="${L('Пусто — на весь день', 'Empty = all day')}"></div>
            <div class="row"><select class="inp rp"><option value="none">${L('Не повторять', 'Does not repeat')}</option><option value="weekly">${L('Каждую неделю', 'Weekly')}</option><option value="monthly">${L('Каждый месяц', 'Monthly')}</option><option value="yearly">${L('Каждый год', 'Yearly')}</option></select>
            <button class="btn small primary add">${L('Добавить', 'Add')}</button></div></div></div>`);
        el.querySelectorAll('.ev-row .del').forEach((b) => (b.onclick = () => { const i = +b.closest('.ev-row').dataset.i; set(items.filter((_, k) => k !== i), true); }));
        $('.add', el).onclick = () => {
          const title = $('.nm', el).value.trim(), date = $('.dt', el).value;
          if (!title || !date) { toast(L('Укажите название и дату', 'Enter a name and a date')); return; }
          let link = $('.lk', el).value.trim();
          if (link && !/^https?:\/\//i.test(link)) link = /^[\w-]+(\.[\w-]+)+\//.test(link) ? 'https://' + link : '';   // «zoom.us/j/…» без https — допишем
          if ($('.lk', el).value.trim() && !link) { toast(L('Ссылка должна начинаться с https://', 'The link must start with https://')); return; }
          set([...items, { id: W.uid(), title, date, time: $('.tm', el).value || '', repeat: $('.rp', el).value, ...(link ? { link } : {}) }]
            .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), true);
        };
        $('.nm', el).onkeydown = $('.lk', el).onkeydown = (e) => { if (e.key === 'Enter') $('.add', el).click(); };
        return field(o.label, el, items.length ? String(items.length) : '');
      }
      case 'feeds': {
        // календари по ICS-ссылке: название + адрес; цвет — по порядку
        const items = v || [];
        const el = h(`<div><div class="ev-rows">${items.map((f, i) => `<div class="ev-row" data-i="${i}"><i style="background:${W.EVENT_COLORS[i % W.EVENT_COLORS.length]}"></i>
            <span class="t"><input class="nm-edit" value="${esc(f.name || '')}" placeholder="${L('Название', 'Name')}"><small title="${esc(f.url)}">${esc(f.url.replace(/^\w+:\/\//, '').replace(/([^/]{6})[^/]{10,}$/, '$1…'))}</small></span>
            <button class="x-btn del" title="${L('Отключить', 'Remove')}">×</button></div>`).join('')}</div>
          <div class="ev-form"><input class="inp url" placeholder="${L('Ссылка на календарь (iCal / ICS)', 'Calendar link (iCal / ICS)')}" spellcheck="false">
            <div class="row"><input class="inp nm" placeholder="${L('Название: Работа, Семья…', 'Name: Work, Family…')}"><button class="btn small primary add">${L('Подключить', 'Connect')}</button></div></div>
          <details class="howto"><summary>${L('Где взять ссылку?', 'Where do I get the link?')}</summary>
            <p><b>Google:</b> ${L('Настройки календаря → «Интеграция календаря» → «Секретный адрес в формате iCal».', 'Calendar settings → “Integrate calendar” → “Secret address in iCal format”.')}</p>
            <p><b>Outlook:</b> ${L('Параметры → Календарь → Общие календари → «Опубликовать календарь» → ссылка ICS.', 'Settings → Calendar → Shared calendars → “Publish a calendar” → ICS link.')}</p>
            <p><b>${L('Яндекс', 'Yandex')}:</b> ${L('Настройки календаря → «Экспорт» → ссылка iCal.', 'Calendar settings → “Export” → iCal link.')}</p>
            <p><b>Apple iCloud:</b> ${L('Календарь → «Поделиться» → «Публичный календарь» → скопировать ссылку.', 'Calendar → Share → “Public calendar” → copy link.')}</p>
            <p class="inherit">${L('Ссылка хранится только на этом компьютере.', 'The link is stored only on this computer.')}</p></details></div>`);
        el.querySelectorAll('.ev-row').forEach((row) => {
          const i = +row.dataset.i;
          $('.del', row).onclick = () => set(items.filter((_, k) => k !== i), true);
          $('.nm-edit', row).onchange = (e) => set(items.map((f, k) => (k === i ? { ...f, name: e.target.value.trim() } : f)));
        });
        $('.add', el).onclick = async () => {
          const url = $('.url', el).value.trim();
          if (!/^(https?|webcal):\/\//i.test(url)) { toast(L('Нужна ссылка, начинающаяся с https:// или webcal://', 'The link must start with https:// or webcal://')); return; }
          const b = $('.add', el); b.disabled = true; b.textContent = L('Проверяю…', 'Checking…');
          try {
            const n = W.parseICS(await api.fetchText(url)).length;
            set([...items, { url, name: $('.nm', el).value.trim() || L('Календарь', 'Calendar') }], true);
            toast(L(`Календарь подключён: ${n} событий`, `Calendar connected: ${n} events`));
          } catch { toast(L('Не удалось загрузить календарь — проверьте ссылку', 'Could not load the calendar — check the link')); b.disabled = false; b.textContent = L('Подключить', 'Connect'); }
        };
        return field(o.label, el, items.length ? String(items.length) : '');
      }
    }
    return h('<div></div>');
  }

  // ---------- инспектор ----------
  function renderInspector() {
    const box = $('#inspector'), w = byId(sel);
    if (!w) {
      box.innerHTML = `<div class="insp-empty"><span class="halo">${EI.icon('pointer')}</span><b>${L('Ничего не выбрано', 'Nothing selected')}</b><p>${L('Нажмите на виджет в превью, чтобы настроить его, или добавьте новый из списка слева.', 'Click a widget in the preview to customize it, or add a new one from the list on the left.')}</p></div>`;
      return;
    }
    const def = W.types[w.type], t = cfg.theme, st = w.style || {}, base = { ...(def.styleFor?.(w.options) || {}) };
    box.innerHTML = `<div class="insp-head">${EI.tile(w.type, 44)}<div><b>${esc(def.name)}</b><span>${esc(def.desc || '')}</span></div></div>
      <div class="sec"><div class="sec-t">${L('Размер', 'Size')}</div><div class="chips">${def.sizes.map(([a, b]) => `<button class="chip ${a === w.w && b === w.h ? 'on' : ''}" data-s="${a}x${b}">
        <span class="mini" style="grid-template-columns:repeat(${a},5px)">${'<i></i>'.repeat(a * b)}</span>${a}×${b}</button>`).join('')}</div></div>
      <div class="sec opts"><div class="sec-t">${L('Настройки', 'Settings')}</div></div>
      ${def.details ? `<div class="note tip">${L('На рабочем столе нажмите на виджет — откроются подробности.', 'Click the widget on the desktop to open details.')}</div>` : ''}
      <div class="sec sty"><div class="sec-t">${L('Свой стиль', 'Custom style')}<button class="x-btn reset-style">${L('сбросить', 'reset')}</button></div></div>
      <div class="actions"><button class="btn dup">${EI.icon('copy')}${L('Дублировать', 'Duplicate')}</button><button class="btn danger del">${EI.icon('trash')}${L('Удалить', 'Delete')}</button></div>`;

    $('.chips', box).onclick = (e) => {
      const b = e.target.closest('.chip'); if (!b) return;
      const [nw, nh] = b.dataset.s.split('x').map(Number), g = grid();
      let pos = { x: Math.min(w.x, Math.max(0, g.cols - nw)), y: Math.min(w.y, Math.max(0, g.rows - nh)) };
      if (collides(w.id, { ...pos, w: nw, h: nh })) pos = findSpot(nw, nh, w.id);
      if (!pos) { toast(L('Для такого размера нет места', 'No room for this size')); return; }
      patchWidget(w.id, { ...pos, w: nw, h: nh }, { inspector: true });
    };
    const opts = $('.opts', box);
    const visible = def.options.filter((o) => !o.when || o.when(w.options));
    if (!visible.length) opts.appendChild(h(`<div class="inherit">${L('У этого виджета нет настроек', 'This widget has no settings')}</div>`));
    visible.forEach((o) => opts.appendChild(optionControl(w, o)));

    const sty = $('.sty', box);
    const setS = (k, v) => patchWidget(w.id, { style: { [k]: v } });
    const resetS = (k) => patchWidget(w.id, { style: { [k]: undefined } }, { inspector: true });
    sty.appendChild(colorField(L('Акцент', 'Accent'), st.accent, base.accent || t.accent, (v) => setS('accent', v), () => resetS('accent')));
    sty.appendChild(colorField(L('Фон', 'Background'), st.card, base.card || t.card, (v) => setS('card', v), () => resetS('card')));
    sty.appendChild(colorField(L('Текст', 'Text'), st.text, base.text || t.text, (v) => setS('text', v), () => resetS('text')));
    sty.appendChild(rangeField(L('Непрозрачность фона', 'Background opacity'), st.opacity ?? base.opacity ?? t.opacity, { min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%', inherit: st.opacity == null },
      (v) => setS('opacity', v), () => resetS('opacity')));
    sty.appendChild(selectField(L('Эффект стекла', 'Glass effect'), st.glass || '', [['', L('Как в теме', 'Theme default')], ['none', L('Без стекла', 'No glass')], ['frosted', L('Матовое стекло', 'Frosted glass')], ['liquid', 'Liquid glass']], (v) => setS('glass', v || undefined)));
    $('.reset-style', box).onclick = () => commit({ ...cfg, widgets: cfg.widgets.map((x) => (x.id === w.id ? { ...x, style: {} } : x)) }, { inspector: true });

    $('.dup', box).onclick = () => {
      const spot = findSpot(w.w, w.h); if (!spot) { toast(L('Нет места для копии', 'No room for a copy')); return; }
      const copy = { ...structuredClone(w), id: w.type + '-' + W.uid(), ...spot };
      sel = copy.id; commit({ ...cfg, widgets: [...cfg.widgets, copy] }, { inspector: true });
    };
    $('.del', box).onclick = removeSelected;
  }
  function removeSelected() {
    if (!sel) return;
    const id = sel; sel = null;
    commit({ ...cfg, widgets: cfg.widgets.filter((w) => w.id !== id) }, { inspector: true });
  }

  // ---------- тема ----------
  function renderTheme() {
    const t = cfg.theme, el = $('#theme-panel');
    el.innerHTML = `<div class="sec"><div class="sec-t">${L('Готовые темы', 'Themes')}</div><div class="presets">${Object.entries(W.themes).map(([id, p]) => {
      const [r, g, b] = W.hexToRgb(p.card), bg = `rgba(${r},${g},${b},${Math.max(p.opacity, 0.15)})`;
      return `<button class="preset ${t.preset === id ? 'on' : ''}" data-id="${id}"><div class="pv"><i style="background:${bg};color:${p.text};border-radius:${Math.min(p.radius, 12)}px;${p.glass === 'liquid' ? 'box-shadow:inset 1px 1px 0 rgba(255,255,255,.7),inset 0 0 8px rgba(255,255,255,.3);backdrop-filter:blur(4px)' : ''}">${L('Аа', 'Aa')}</i><i style="background:${p.accent};border-radius:${Math.min(p.radius, 12)}px"></i></div><span class="pn">${esc(p.name)}</span></button>`;
    }).join('')}</div></div>
    <div class="sec"><button class="btn wide" id="from-wall">${EI.icon('sparkles')}${L('Подобрать цвета под обои', 'Match colors to wallpaper')}</button></div>
    <div class="sec custom"><div class="sec-t">${L('Настроить', 'Customize')}</div></div>
    <div class="sec app"><div class="sec-t">${L('Приложение', 'App')}</div></div>`;
    el.querySelector('.presets').onclick = (e) => {
      const b = e.target.closest('.preset'); if (!b) return;
      commit({ ...cfg, theme: { ...W.themeFrom(b.dataset.id), scale: cfg.theme.scale || 1, liveGlass: cfg.theme.liveGlass, coverAccent: cfg.theme.coverAccent } }, { theme: true, inspector: true });
    };
    $('#from-wall').onclick = async () => {
      const p = await api.wallpaperPalette();
      if (!p) { toast(L('Не удалось прочитать обои', 'Could not read the wallpaper')); return; }
      const avg = W.hexToRgb(p.average).map((v) => Math.round(v * 0.35)), hex = '#' + avg.map((v) => v.toString(16).padStart(2, '0')).join('');
      patchTheme({ accent: p.vivid, card: hex, text: '#ffffff' }, { theme: true, inspector: true });
    };
    const c = $('.custom', el);
    c.appendChild(segField(L('Эффект стекла', 'Glass effect'), t.glass, [['none', L('Нет', 'None')], ['frosted', L('Матовое', 'Frosted')], ['liquid', 'Liquid glass']], (v) => patchTheme({ glass: v }, { theme: true })));
    if (t.glass !== 'none' && !wall.url) c.appendChild(h(`<div class="note">${L('Не нашёл файл обоев — стекло будет без размытия фона', 'Wallpaper file not found — glass will have no background blur')}</div>`));
    if (t.glass !== 'none') c.appendChild(rangeField(L('Размытие', 'Blur'), t.blur, { min: 0, max: 60, step: 1, fmt: (v) => v + ' px' }, (v) => patchTheme({ blur: v })));
    c.appendChild(segField(L('Живое стекло', 'Live glass'), t.liveGlass || 'auto', [['auto', L('Авто', 'Auto')], ['on', L('Всегда', 'Always')], ['off', L('Выкл', 'Off')]], (v) => patchTheme({ liveGlass: v }, { theme: true })));
    c.appendChild(h(`<div class="note">${L('Под стеклом видна анимация обоев (Wallpaper Engine и любые другие) — только сам рабочий стол, без окон программ. «Авто» — когда запущен Wallpaper Engine.', 'Animated wallpaper shows through the glass (Wallpaper Engine or any other) — only the desktop itself, never app windows. “Auto” turns it on when Wallpaper Engine is running.')}</div>`));
    c.appendChild(colorField(L('Акцентный цвет', 'Accent color'), t.accent, t.accent, (v) => patchTheme({ accent: v })));
    c.appendChild(toggleField(L('Акцент под обложку трека', 'Accent from album art'), !!t.coverAccent, (v) => patchTheme({ coverAccent: v })));
    c.appendChild(h(`<div class="note">${L('Пока играет музыка, акцент всех виджетов плавно перекрашивается в цвет обложки.', 'While music plays, all widgets smoothly take on the color of the album art.')}</div>`));
    c.appendChild(colorField(L('Фон карточек', 'Card background'), t.card, t.card, (v) => patchTheme({ card: v })));
    c.appendChild(rangeField(L('Непрозрачность фона', 'Background opacity'), t.opacity, { min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%' }, (v) => patchTheme({ opacity: v })));
    c.appendChild(colorField(L('Цвет текста', 'Text color'), t.text, t.text, (v) => patchTheme({ text: v })));
    c.appendChild(rangeField(L('Скругление углов', 'Corner radius'), t.radius, { min: 0, max: 44, step: 1, fmt: (v) => v + ' px' }, (v) => patchTheme({ radius: v })));
    c.appendChild(selectField(L('Шрифт', 'Font'), t.font, W.FONTS, (v) => patchTheme({ font: v })));
    c.appendChild(rangeField(L('Размер виджетов', 'Widget size'), t.scale || 1, { min: 0.7, max: 1.4, step: 0.05, fmt: (v) => Math.round(v * 100) + '%' }, (v) => patchTheme({ scale: v })));
    c.appendChild(toggleField(L('Тонкая рамка', 'Thin border'), t.border !== false, (v) => patchTheme({ border: v })));
    c.appendChild(toggleField(L('Неоновое свечение', 'Neon glow'), !!t.glow, (v) => patchTheme({ glow: v })));
    // островок сверху экрана (main.js: syncIsland)
    const isl = { enabled: false, key: 'ralt', ...cfg.island }, app = $('.app', el);
    const patchIsland = (p) => commit({ ...cfg, island: { ...cfg.island, ...p } }, { theme: true });   // только то, что выбрали: умолчания живут в коде
    app.appendChild(toggleField(L('Островок сверху экрана', 'Top-of-screen island'), isl.enabled, (v) => patchIsland({ enabled: v })));
    if (isl.enabled) {
      app.appendChild(selectField(L('Клавиша вызова', 'Hotkey'), isl.key, [['ralt', L('Правый Alt', 'Right Alt')], ['rctrl', L('Правый Ctrl', 'Right Ctrl')],['dblctrl', L('Ctrl дважды', 'Ctrl twice')]], (v) => patchIsland({ key: v })));
      app.appendChild(toggleField(L('Клавиши громкости — в островке', 'Volume keys show in the island'), isl.volKeys !== false, (v) => patchIsland({ volKeys: v })));
      app.appendChild(toggleField(L('История буфера обмена', 'Clipboard history'), isl.clipboard !== false, (v) => patchIsland({ clipboard: v })));
      app.appendChild(toggleField(L('«Не беспокоить» во время встреч', 'Do not disturb during meetings'), isl.dndMeetings !== false, (v) => patchIsland({ dndMeetings: v })));
      app.appendChild(toggleField(L('Уведомления Windows — в островке', 'Windows notifications in the island'), isl.notifications !== false, (v) => patchIsland({ notifications: v })));
      if (isl.notifications !== false) {
        // программы, от которых уведомления в островке не показывать (кнопка «Скрыть» на карточке добавляет сюда же)
        const mute = h(`<input class="inp" placeholder="${L('Например: Discord, Outlook', 'e.g. Discord, Outlook')}">`);
        mute.value = (isl.notifMute || []).join(', ');
        mute.onchange = () => patchIsland({ notifMute: mute.value.split(',').map((s) => s.trim()).filter(Boolean) });
        app.appendChild(field(L('Не показывать от программ', 'Mute apps'), mute));
        app.appendChild(h(`<div class="note tip" style="padding:0 0 6px;border:0">${L('Чтобы снизу не выскакивали те же уведомления, включите в Windows «Не беспокоить» (Параметры → Система → Уведомления) — в островке они всё равно появятся.', 'To stop the same notifications popping up at the bottom, turn on Do not disturb in Windows (Settings → System → Notifications) — they will still appear in the island.')}</div>`));
      }
    }
    app.appendChild(h(`<div class="note">${L('Тонкая линия у верхнего края: прогресс таймера «Помодоро», трек или скорое событие. Клики проходят сквозь неё. Короткое нажатие клавиши раскрывает панель с управлением, Esc или клик мимо — сворачивает. В полноэкранных играх и видео островок прячется.', 'A thin line at the top edge: Pomodoro progress, the current track or an upcoming event. Clicks go through it. A short tap of the hotkey opens a panel with controls; Esc or a click outside closes it. Hidden in full-screen games and videos.')}</div>`));
    // язык — настройка приложения, а не темы (окна перезагрузятся)
    app.appendChild(selectField(L('Язык', 'Language'), cfg.lang || 'auto', [['auto', L('Как в Windows', 'Same as Windows')], ['ru', 'Русский'], ['en', 'English']],
      (v) => commit({ ...cfg, lang: v })));
  }

  // ---------- клавиатура и кнопки ----------
  const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key.toLowerCase() === 'z' && !typing()) { e.preventDefault(); doUndo(); return; }
    if (typing() || !sel) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { removeSelected(); return; }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) {
      e.preventDefault();
      const w = byId(sel), g = grid(), x = w.x + d[0], y = w.y + d[1];
      if (x < 0 || y < 0 || x + w.w > g.cols || y + w.h > g.rows || collides(w.id, { x, y, w: w.w, h: w.h })) return;
      patchWidget(w.id, { x, y });
    }
  });
  $('#undo').innerHTML = EI.icon('undo');
  $('#reset').innerHTML = EI.icon('reset') + L('Сбросить', 'Reset');
  $('#undo').onclick = doUndo;
  $('#reset').onclick = () => {
    if (!confirm(L('Вернуть набор виджетов и тему по умолчанию? Это можно отменить кнопкой «Отменить».', 'Restore the default widgets and theme? You can undo this.'))) return;
    sel = null; commit({ ...W.defaultConfig(), lang: cfg.lang }, { inspector: true, theme: true });
  };

  // изменения с рабочего стола (текст заметки, фото…) и смена обоев
  api.on('config', (c) => {
    cfg = c;
    if (sel && !byId(sel)) sel = null;
    engine.render(cfg); renderOverlay(); status();
    if (!$('#inspector').contains(document.activeElement)) renderInspector();
  });
  api.on('wallpaper', (wp) => { wall = wp; engine.setWallpaper(wp); paintWallpaper(); layoutStage(); renderOverlay(); status(); });

  // старт
  paintWallpaper(); layoutStage();
  engine.render(cfg); renderOverlay(); renderInspector(); renderTheme(); status();
  $('#undo').disabled = true;
  window.__editor = { select, get cfg() { return cfg; }, engine, tab: (t) => document.querySelector(`.tabs [data-tab="${t}"]`).click() }; // для отладки и съёмки
})();
