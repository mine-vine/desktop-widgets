'use strict';
/* Окно-редактор: галерея виджетов, темы, живое превью экрана с перетаскиванием, свойства виджета. */
(async () => {
  const $ = (s, el = document) => el.querySelector(s);
  const { esc } = W;
  const api = window.api;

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
    $('#status').innerHTML = `<span><b>${n}</b> ${plural(n, 'виджет', 'виджета', 'виджетов')}</span><span>Сетка <b>${g.cols}×${g.rows}</b></span><span>${scr().w}×${scr().h}</span>${out ? `<span class="warn">${out} не помещается</span>` : ''}`;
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
      else { if (bad) toast('Там уже есть виджет — место занято'); engine.render(cfg); renderOverlay(); }
    };
    box.addEventListener('pointermove', move); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  });

  // ---------- галерея ----------
  const GROUPS = [
    ['Время', ['clock', 'worldclock', 'calendar', 'countdown', 'pomodoro']],
    ['Продуктивность', ['reminders', 'note', 'launcher']],
    ['Медиа', ['media', 'visualizer', 'photos']],
    ['Информация', ['weather', 'currency']],
    ['Система', ['system', 'network', 'batteries']],
  ];
  const listed = new Set(GROUPS.flatMap(([, t]) => t));
  const rest = W.order.filter((t) => !listed.has(t));
  if (rest.length) GROUPS.push(['Другое', rest]);
  function renderGallery() {
    const q = $('#search').value.trim().toLowerCase();
    const hit = (t) => !q || (W.types[t].name + ' ' + (W.types[t].desc || '')).toLowerCase().includes(q);
    const html = GROUPS.map(([g, list]) => {
      const items = list.filter((t) => W.types[t] && hit(t));
      if (!items.length) return '';
      return `<div class="g-group">${g}</div>` + items.map((t) => {
        const d = W.types[t];
        return `<button class="g-item" data-type="${t}" title="Добавить на рабочий стол">${EI.tile(t)}<span class="gt"><b>${esc(d.name)}</b><small>${esc(d.desc || '')}</small></span><span class="add">${EI.icon('plus')}</span></button>`;
      }).join('');
    }).join('');
    $('#gallery').innerHTML = html || '<div class="g-empty">Ничего не нашлось</div>';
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
    toast('Нет свободного места — уменьшите виджеты в «Тема → Размер» или уберите лишние');
  });
  document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
    $('#tab-add').hidden = b.dataset.tab !== 'add'; $('#tab-theme').hidden = b.dataset.tab !== 'theme';
  }));

  // ---------- элементы форм ----------
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const field = (label, inner, val = '') => h(`<div class="field"><div class="lbl"><span>${esc(label)}</span><span class="val">${val}</span></div></div>`).appendChild(inner).parentElement;
  const debounce = (fn, ms) => { let t = 0; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  function colorField(label, value, fallback, onChange, onReset) {
    const el = h(`<div class="field"><div class="lbl"><span>${esc(label)}</span></div><div class="color"><input type="color"><code></code>${onReset ? '<button class="x-btn" title="Как в теме">×</button>' : ''}</div></div>`);
    const inp = $('input', el), code = $('code', el);
    const show = (v) => { inp.value = v || fallback; code.innerHTML = v ? v : `<span class="inherit">как в теме</span>`; };
    show(value);
    inp.addEventListener('input', () => { code.textContent = inp.value; onChange(inp.value); });
    if (onReset) $('button', el).onclick = () => { show(null); onReset(); };
    return el;
  }
  function rangeField(label, value, { min, max, step, fmt = (v) => v, inherit = false }, onChange, onReset) {
    const el = h(`<div class="field"><div class="lbl"><span>${esc(label)}</span><span class="row"><span class="val"></span>${onReset ? '<button class="x-btn" title="Как в теме">×</button>' : ''}</span></div><input type="range" min="${min}" max="${max}" step="${step}"></div>`);
    const inp = $('input', el), val = $('.val', el);
    const show = (v, inh) => {
      inp.value = v; val.innerHTML = inh ? `<span class="inherit">как в теме</span>` : fmt(+v);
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
          if (o.max && picked.length > o.max) { e.target.checked = false; toast(`Не больше ${o.max}`); return; }
          // сохраняем порядок: старые по порядку + новые в конец
          const order = [...(v || []).filter((x) => picked.includes(x)), ...picked.filter((x) => !(v || []).includes(x))];
          v = order; set(order);
        };
        return field(`${o.label}${o.max ? ` (до ${o.max})` : ''}`, el);
      }
      case 'city': {
        const el = h(`<div><div class="row"><input class="inp" placeholder="Найти город…"><button class="btn small">Найти</button></div><div class="results"></div></div>`);
        const inp = $('input', el), res = $('.results', el);
        const search = async () => {
          const qv = inp.value.trim(); if (!qv) return;
          res.innerHTML = '<span class="inherit">Ищу…</span>';
          try {
            const r = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=ru&name=${encodeURIComponent(qv)}`)).json();
            res.innerHTML = (r.results || []).map((g, i) => `<button data-i="${i}">${esc(g.name)}<small>${esc([g.admin1, g.country].filter(Boolean).join(', '))}</small></button>`).join('') || '<span class="inherit">Ничего не найдено</span>';
            res.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const g = r.results[+b.dataset.i]; set({ name: g.name, lat: g.latitude, lon: g.longitude }, true); };
          } catch { res.innerHTML = '<span class="inherit">Нет сети</span>'; }
        };
        $('button', el).onclick = search; inp.onkeydown = (e) => { if (e.key === 'Enter') search(); };
        return field(o.label, el, esc(v?.name || ''));
      }
      case 'photos': {
        const list = v || [];
        const el = h(`<div><div class="thumbs">${list.slice(0, 15).map((s) => `<img src="${esc(s)}">`).join('')}</div>
          <div class="row"><button class="btn small pick">${list.length ? 'Заменить…' : 'Выбрать фото…'}</button>${list.length ? '<button class="btn small more">Добавить</button><button class="btn small danger clr">Очистить</button>' : ''}</div></div>`);
        $('.pick', el).onclick = async () => { const r = await api.pickPhotos(); if (r?.length) set(r, true); };
        if (list.length) {
          $('.more', el).onclick = async () => { const r = await api.pickPhotos(); if (r?.length) set([...list, ...r.filter((x) => !list.includes(x))], true); };
          $('.clr', el).onclick = () => set([], true);
        }
        return field(o.label, el, list.length ? `${list.length} шт.` : '');
      }
      case 'launcher': {
        const items = v || [];
        const el = h(`<div><div class="l-list">${items.map((it, i) => `<div class="l-row" data-i="${i}">${it.icon ? `<img src="${esc(it.icon)}">` : `<span class="ph">${esc((it.name || '?')[0].toUpperCase())}</span>`}
          <input value="${esc(it.name)}" title="${esc(it.target)}"><button class="x-btn up" title="Выше">↑</button><button class="x-btn del" title="Убрать">×</button></div>`).join('')}</div>
          <div class="row"><button class="btn small file">+ Программа</button><button class="btn small dir">+ Папка</button><button class="btn small web">+ Сайт</button></div>
          <div class="site-form" hidden style="margin-top:8px"><input class="inp url" placeholder="https://…" style="margin-bottom:6px"><div class="row"><input class="inp nm" placeholder="Название"><button class="btn small primary ok">OK</button></div></div></div>`);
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
    }
    return h('<div></div>');
  }

  // ---------- инспектор ----------
  function renderInspector() {
    const box = $('#inspector'), w = byId(sel);
    if (!w) {
      box.innerHTML = `<div class="insp-empty"><span class="halo">${EI.icon('pointer')}</span><b>Ничего не выбрано</b><p>Нажмите на виджет в превью, чтобы настроить его, или добавьте новый из списка слева.</p></div>`;
      return;
    }
    const def = W.types[w.type], t = cfg.theme, st = w.style || {}, base = { ...(def.styleFor?.(w.options) || {}) };
    box.innerHTML = `<div class="insp-head">${EI.tile(w.type, 44)}<div><b>${esc(def.name)}</b><span>${esc(def.desc || '')}</span></div></div>
      <div class="sec"><div class="sec-t">Размер</div><div class="chips">${def.sizes.map(([a, b]) => `<button class="chip ${a === w.w && b === w.h ? 'on' : ''}" data-s="${a}x${b}">
        <span class="mini" style="grid-template-columns:repeat(${a},5px)">${'<i></i>'.repeat(a * b)}</span>${a}×${b}</button>`).join('')}</div></div>
      <div class="sec opts"><div class="sec-t">Настройки</div></div>
      <div class="sec sty"><div class="sec-t">Свой стиль<button class="x-btn reset-style">сбросить</button></div></div>
      <div class="actions"><button class="btn dup">${EI.icon('copy')}Дублировать</button><button class="btn danger del">${EI.icon('trash')}Удалить</button></div>`;

    $('.chips', box).onclick = (e) => {
      const b = e.target.closest('.chip'); if (!b) return;
      const [nw, nh] = b.dataset.s.split('x').map(Number), g = grid();
      let pos = { x: Math.min(w.x, Math.max(0, g.cols - nw)), y: Math.min(w.y, Math.max(0, g.rows - nh)) };
      if (collides(w.id, { ...pos, w: nw, h: nh })) pos = findSpot(nw, nh, w.id);
      if (!pos) { toast('Для такого размера нет места'); return; }
      patchWidget(w.id, { ...pos, w: nw, h: nh }, { inspector: true });
    };
    const opts = $('.opts', box);
    const visible = def.options.filter((o) => !o.when || o.when(w.options));
    if (!visible.length) opts.appendChild(h('<div class="inherit">У этого виджета нет настроек</div>'));
    visible.forEach((o) => opts.appendChild(optionControl(w, o)));

    const sty = $('.sty', box);
    const setS = (k, v) => patchWidget(w.id, { style: { [k]: v } });
    const resetS = (k) => patchWidget(w.id, { style: { [k]: undefined } }, { inspector: true });
    sty.appendChild(colorField('Акцент', st.accent, base.accent || t.accent, (v) => setS('accent', v), () => resetS('accent')));
    sty.appendChild(colorField('Фон', st.card, base.card || t.card, (v) => setS('card', v), () => resetS('card')));
    sty.appendChild(colorField('Текст', st.text, base.text || t.text, (v) => setS('text', v), () => resetS('text')));
    sty.appendChild(rangeField('Непрозрачность фона', st.opacity ?? base.opacity ?? t.opacity, { min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%', inherit: st.opacity == null },
      (v) => setS('opacity', v), () => resetS('opacity')));
    sty.appendChild(selectField('Эффект стекла', st.glass || '', [['', 'Как в теме'], ['none', 'Без стекла'], ['frosted', 'Матовое стекло'], ['liquid', 'Liquid glass']], (v) => setS('glass', v || undefined)));
    $('.reset-style', box).onclick = () => commit({ ...cfg, widgets: cfg.widgets.map((x) => (x.id === w.id ? { ...x, style: {} } : x)) }, { inspector: true });

    $('.dup', box).onclick = () => {
      const spot = findSpot(w.w, w.h); if (!spot) { toast('Нет места для копии'); return; }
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
    el.innerHTML = `<div class="sec"><div class="sec-t">Готовые темы</div><div class="presets">${Object.entries(W.themes).map(([id, p]) => {
      const [r, g, b] = W.hexToRgb(p.card), bg = `rgba(${r},${g},${b},${Math.max(p.opacity, 0.15)})`;
      return `<button class="preset ${t.preset === id ? 'on' : ''}" data-id="${id}"><div class="pv"><i style="background:${bg};color:${p.text};border-radius:${Math.min(p.radius, 12)}px;${p.glass === 'liquid' ? 'box-shadow:inset 1px 1px 0 rgba(255,255,255,.7),inset 0 0 8px rgba(255,255,255,.3);backdrop-filter:blur(4px)' : ''}">Аа</i><i style="background:${p.accent};border-radius:${Math.min(p.radius, 12)}px"></i></div><span class="pn">${esc(p.name)}</span></button>`;
    }).join('')}</div></div>
    <div class="sec"><button class="btn wide" id="from-wall">${EI.icon('sparkles')}Подобрать цвета под обои</button></div>
    <div class="sec custom"><div class="sec-t">Настроить</div></div>`;
    el.querySelector('.presets').onclick = (e) => {
      const b = e.target.closest('.preset'); if (!b) return;
      commit({ ...cfg, theme: { ...W.themeFrom(b.dataset.id), scale: cfg.theme.scale || 1, liveGlass: cfg.theme.liveGlass } }, { theme: true, inspector: true });
    };
    $('#from-wall').onclick = async () => {
      const p = await api.wallpaperPalette();
      if (!p) { toast('Не удалось прочитать обои'); return; }
      const avg = W.hexToRgb(p.average).map((v) => Math.round(v * 0.35)), hex = '#' + avg.map((v) => v.toString(16).padStart(2, '0')).join('');
      patchTheme({ accent: p.vivid, card: hex, text: '#ffffff' }, { theme: true, inspector: true });
    };
    const c = $('.custom', el);
    c.appendChild(segField('Эффект стекла', t.glass, [['none', 'Нет'], ['frosted', 'Матовое'], ['liquid', 'Liquid glass']], (v) => patchTheme({ glass: v }, { theme: true })));
    if (t.glass !== 'none' && !wall.url) c.appendChild(h('<div class="note">Не нашёл файл обоев — стекло будет без размытия фона</div>'));
    if (t.glass !== 'none') c.appendChild(rangeField('Размытие', t.blur, { min: 0, max: 60, step: 1, fmt: (v) => v + ' px' }, (v) => patchTheme({ blur: v })));
    c.appendChild(segField('Живое стекло', t.liveGlass || 'auto', [['auto', 'Авто'], ['on', 'Всегда'], ['off', 'Выкл']], (v) => patchTheme({ liveGlass: v }, { theme: true })));
    c.appendChild(h('<div class="note">Под стеклом видна анимация обоев (Wallpaper Engine и любые другие) — только сам рабочий стол, без окон программ. «Авто» — когда запущен Wallpaper Engine.</div>'));
    c.appendChild(colorField('Акцентный цвет', t.accent, t.accent, (v) => patchTheme({ accent: v })));
    c.appendChild(colorField('Фон карточек', t.card, t.card, (v) => patchTheme({ card: v })));
    c.appendChild(rangeField('Непрозрачность фона', t.opacity, { min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%' }, (v) => patchTheme({ opacity: v })));
    c.appendChild(colorField('Цвет текста', t.text, t.text, (v) => patchTheme({ text: v })));
    c.appendChild(rangeField('Скругление углов', t.radius, { min: 0, max: 44, step: 1, fmt: (v) => v + ' px' }, (v) => patchTheme({ radius: v })));
    c.appendChild(selectField('Шрифт', t.font, W.FONTS, (v) => patchTheme({ font: v })));
    c.appendChild(rangeField('Размер виджетов', t.scale || 1, { min: 0.7, max: 1.4, step: 0.05, fmt: (v) => Math.round(v * 100) + '%' }, (v) => patchTheme({ scale: v })));
    c.appendChild(toggleField('Тонкая рамка', t.border !== false, (v) => patchTheme({ border: v })));
    c.appendChild(toggleField('Неоновое свечение', !!t.glow, (v) => patchTheme({ glow: v })));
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
  $('#reset').innerHTML = EI.icon('reset') + 'Сбросить';
  $('#undo').onclick = doUndo;
  $('#reset').onclick = () => {
    if (!confirm('Вернуть набор виджетов и тему по умолчанию? Это можно отменить кнопкой «Отменить».')) return;
    sel = null; commit(W.defaultConfig(), { inspector: true, theme: true });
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
  window.__editor = { select, get cfg() { return cfg; } }; // для отладки
})();
