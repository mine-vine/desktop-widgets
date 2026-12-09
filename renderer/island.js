'use strict';
// Островок у верхнего края экрана (окно создаёт main.js: syncIsland).
//  • свёрнутый — тонкая линия-индикатор, мышь проходит насквозь;
//  • курсор задержался на линии — пилюля с громкостью: колёсико меняет, клик — без звука;
//  • предупреждения (садится батарея, пропал интернет, высокий пинг) сами выезжают пилюлей на несколько секунд;
//  • карточки с кнопками выезжают сами: встреча через 5 минут, напоминание, конец помодоро, конец таймера;
//  • клавиша вызова — панель: погода и состояние, таймеры, музыка, ближайшее событие, строка ввода
//    (напоминание, «таймер 10», «заметка …»).
(async () => {
  const { L } = W;
  const $ = (s) => document.querySelector(s);
  const line = $('.line'), fill = $('.line .fill'), panel = $('.panel'), pill = $('.pill'), body = document.body;
  const PLAY = '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
  const IC = {
    vol: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="m16 9 5 6m0-6-5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    bat: '<path d="M7 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm12 4h1.5v4H19z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 9h3v6H8z"/>',
    head: '<path d="M4 15v-3a8 8 0 0 1 16 0v3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3" y="14" width="5" height="7" rx="2"/><rect x="16" y="14" width="5" height="7" rx="2"/>',
    net: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="19.5" r="1.6"/>',
    off: '<path d="M2 9a15 15 0 0 1 20 0M8.5 16a5 5 0 0 1 7 0M3 3l18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    ok: '<path d="m5 12 5 5 9-10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    tomato: '<circle cx="12" cy="13.5" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 6V3M9 5.5l3 1 3-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    music: '<path d="M9 18V6l11-2.5v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="2.8"/><circle cx="17.5" cy="15.5" r="2.8"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    clip: '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 4.5V3h6v1.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    clock: '<circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 9v4.5l3 2M9.5 2.5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  };
  const REST = '#51cf66', WARN = '#ff6b6b', OK = '#51cf66';
  const pad2 = (n) => String(n).padStart(2, '0');
  let cfg = await window.api.getConfig(), open = false, hover = false, coverColor = null;
  let fsNow = false;   // впереди полноэкранная программа — островок спрятан, важное дублируем уведомлением Windows

  /* ---------- тема ---------- */
  const theme = () => {
    const t = cfg.theme || {}, r = document.documentElement.style;
    const acc = (t.coverAccent && coverColor) || t.accent || '#7c5cff';
    r.setProperty('--accent', acc);
    // текст на кнопке цвета акцента: на светлом акценте (белая тема) — тёмный, иначе белый
    const m = String(acc).match(/^rgba?\((\d+)\D+(\d+)\D+(\d+)/i), [ar, ag, ab] = m ? m.slice(1).map(Number) : W.hexToRgb(acc);
    r.setProperty('--on-accent', (0.299 * ar + 0.587 * ag + 0.114 * ab) > 170 ? '#111' : '#fff');
    r.setProperty('--card-rgb', W.hexToRgb(t.card).join(','));
    r.setProperty('--card-a', Math.max(Number(t.opacity ?? 0.6), 0.9));   // поверх программ — плотная, чтобы читалась
    r.setProperty('--text', t.text || '#fff');
    r.setProperty('--text-rgb', W.hexToRgb(t.text || '#ffffff').join(','));
    if (t.font) r.setProperty('--font', t.font);
  };

  /* ---------- музыка ---------- */
  let m = { active: false }, mAt = 0, thumb = null;
  const onMedia = (d) => {
    if ('thumb' in d) thumb = d.thumb || null;
    const src = d.active ? thumb : null;
    if (src !== (m.active ? m.src : null)) {
      if (!src) { coverColor = null; theme(); }
      else W.imageAccent(src).then((c) => { if (m.src === src) { coverColor = c; theme(); draw(); } });
    }
    m = { ...d, src }; mAt = performance.now();
    $('.cover').style.backgroundImage = src ? `url("${src}")` : '';
    $('.m-title').textContent = d.title || L('Без названия', 'Untitled');
    $('.m-artist').textContent = d.artist || d.album || '';
    $('.m-play').innerHTML = d.status === 'Playing' ? PAUSE : PLAY;
    // сменился трек — обложка и название на 3 секунды (при запуске приложения и при открытой панели — нет)
    const key = d.active && d.title ? d.title + '|' + (d.artist || '') : null;
    if (key && key !== trackKey) {
      const startup = trackKey === null && Date.now() - bootAt < 6000;
      trackKey = key;
      clearTimeout(trackT);
      if (!startup) trackT = setTimeout(showTrack, 700);   // обложка приходит чуть позже названия
    }
    draw();
  };
  let trackKey = null, trackT = 0;
  const bootAt = Date.now();
  function showTrack() {
    if (open || !m.active || !m.title) return;
    peek('music', m.title, coverColor || 'var(--accent)', { sub: m.artist || m.album || '', img: m.src || '', ttl: 3000, tag: 'track' });
  }
  const mediaPos = () => {
    if (!m.active || !m.dur) return null;
    return Math.min(m.dur, m.pos + (m.status === 'Playing' ? (performance.now() - mAt) / 1000 : 0)) / m.dur;
  };
  $('.m-play').onclick = () => {
    window.api.mediaCmd('toggle');
    if (m.active) { m = { ...m, pos: (mediaPos() ?? 0) * (m.dur || 0), status: m.status === 'Playing' ? 'Paused' : 'Playing' }; mAt = performance.now(); $('.m-play').innerHTML = m.status === 'Playing' ? PAUSE : PLAY; draw(); }
  };
  $('.m-prev').onclick = () => window.api.mediaCmd('prev');
  $('.m-next').onclick = () => window.api.mediaCmd('next');
  // клик по полоске трека — перемотка туда
  $('.seek').addEventListener('click', (e) => {
    if (!m.active || !m.dur) return;
    const r = e.currentTarget.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    window.api.mediaCmd('seek ' + (f * m.dur).toFixed(1));
    m = { ...m, pos: f * m.dur }; mAt = performance.now(); draw();   // сразу на экране, не дожидаясь плеера
  });

  /* ---------- громкость: колёсико над пилюлей (и над строкой музыки в панели), клик по пилюле — без звука ---------- */
  let vol = null, volWant = 0, volBusy = false;
  const showVol = () => {
    const v = $('.pill .vol');
    v.classList.toggle('muted', !!vol?.mute);
    $('.v-ic').innerHTML = vol?.mute || vol?.vol === 0 ? IC.mute : IC.vol;
    $('.vbar i').style.width = vol ? Math.round(vol.vol * 100) + '%' : '0';
    $('.vpct').textContent = vol ? (vol.mute ? L('выкл', 'off') : Math.round(vol.vol * 100) + '%') : '—';
  };
  const volCmd = async (cmd) => { const r = await window.api.volume(cmd); if (r) { vol = r; showVol(); } };
  // шаги копим, пока идёт предыдущая команда, — быстрое вращение колёсика не создаёт очередь
  const volFlush = async () => {
    if (volBusy || !volWant) return;
    volBusy = true;
    const s = volWant; volWant = 0;
    if (vol) { vol = { vol: Math.max(0, Math.min(1, vol.vol + s)), mute: vol.mute && vol.vol + s <= 0 }; showVol(); }   // сразу на экране
    await volCmd('step ' + s.toFixed(3));
    volBusy = false;
    volFlush();
  };
  const onWheel = (e) => {
    if (!(hover && pill.contains(e.target)) && !(open && e.target.closest('.r-media'))) return;
    e.preventDefault();
    volWant += (e.deltaY < 0 ? 1 : -1) * 0.02 * Math.max(1, Math.round(Math.abs(e.deltaY) / 100));
    volFlush();
  };
  window.addEventListener('wheel', onWheel, { passive: false });
  // клавиши громкости на клавиатуре (main.js: глобальные горячие клавиши) — пилюля на 1,5 с вместо плашки Windows
  let volFlash = false, volFlashT = 0;
  window.api.on('vol-key', (r) => {
    vol = r; showVol();
    volFlash = true; clearTimeout(volFlashT);
    volFlashT = setTimeout(() => { volFlash = false; mode(); }, 1500);
    mode();
  });
  pill.addEventListener('click', () => { if (hover) volCmd('mute'); });
  // громкость могли поменять клавишами или в другой программе — пока пилюля открыта, сверяемся
  setInterval(() => { if (hover && !volBusy && !volWant) volCmd('get'); }, 1500);

  /* ---------- таймер «Фокус» (виджет помодоро хранит состояние в localStorage, общем для всех окон) ---------- */
  const pomo = () => cfg.widgets?.find((w) => w.type === 'pomodoro');
  const timer = () => {
    const w = pomo(); if (!w) return null;
    const o = { work: 25, rest: 5, longRest: 15, ...w.options };
    const s = W.store(w.id).get('timer', null) || { mode: 'work', running: false };
    const total = 60 * (s.mode === 'work' ? o.work : s.mode === 'long' ? o.longRest : o.rest);
    const left = s.running ? Math.max(0, (s.endAt - Date.now()) / 1000) : Math.min(s.left ?? total, total);
    return { ...s, id: w.id, total, left };
  };
  // кнопки островка пишут то же состояние — виджет подхватит его через событие storage
  const setTimer = (s) => { const w = pomo(); if (w) W.store(w.id).set('timer', s); lastT = timer(); draw(); };
  // конец помодоро: виджет сам переключил режим (работа → перерыв или обратно) — карточка с кнопкой «Начать…»
  let lastT = null;
  const startPomo = () => { const t = timer(); if (t) setTimer({ mode: t.mode, left: t.total, running: true, endAt: Date.now() + t.total * 1000 }); };
  const onTimerStore = () => {
    const t = timer(), was = lastT; lastT = t;
    // именно «дотикал», а не «сбросили»: прежний шёл и его время вышло
    if (was && t && was.running && !t.running && t.mode !== was.mode && was.endAt && was.endAt <= Date.now() + 2000) {
      const mins = Math.round(t.total / 60);
      if (t.mode === 'work') peek('tomato', L('Перерыв окончен', 'Break is over'), 'var(--accent)', { sub: L(`Дальше — фокус ${mins} мин`, `Next: ${mins} min of focus`), actions: [{ label: L('Начать фокус', 'Start focus'), primary: true, run: startPomo }], ttl: 120000, notify: true, kind: 'pomodoro' });
      else peek('tomato', L('Время отдохнуть', 'Time for a break'), REST, { sub: L(`Перерыв ${mins} мин`, `${mins} min break`), actions: [{ label: L('Начать перерыв', 'Start break'), primary: true, run: startPomo }], ttl: 120000, notify: true, kind: 'pomodoro' });
    }
    draw();
  };
  $('.tm-go').onclick = () => {
    const t = timer(); if (!t) return;
    setTimer(t.running ? { mode: t.mode, left: t.left, running: false, endAt: 0 } : { mode: t.mode, left: t.left, running: true, endAt: Date.now() + t.left * 1000 });
  };
  $('.tm-reset').onclick = () => {
    const w = pomo(); if (!w) return;
    setTimer({ mode: 'work', left: 60 * (w.options?.work || 25), running: false, endAt: 0 });
  };
  window.addEventListener('storage', (e) => {
    if (e.key?.endsWith(':timer')) onTimerStore();
    else if (e.key === QT) draw();
    else if (e.key === 'island:dnd') {
      // «Кнопка» на рабочем столе включила или выключила «Не беспокоить»
      dndManual = e.newValue === '1';
      if (dndManual) dndSkipUntil = 0;
      else if (dndAuto()) dndSkipUntil = Math.max(...meetingsNow().map((x) => +x.end));
      dndRelease(); draw();
    }
  });

  /* ---------- ближайшее событие: те же источники, что у виджетов «События» и «Календарь» ---------- */
  let events = [], known = new Set();
  const loadEvents = async () => {
    const ids = new Set();
    for (const w of cfg.widgets || []) {
      if (w.type === 'events') { W.eventSource(w.id, w.options); ids.add(w.id); }
      if (w.type === 'calendar') { W.eventSource(w.id, w.options?.events === 'off' ? null : w.options); ids.add(w.id); }
    }
    for (const id of known) if (!ids.has(id)) W.eventSource(id, null);   // виджет удалили
    known = ids;
    const now = new Date(), to = new Date(now.getTime() + 86400000);
    try { events = (await W.eventsBetween(now, to)).list.filter((e) => !e.allDay && e.end > now); } catch { events = []; }
    draw();
  };
  const nextEvent = () => events.find((e) => e.end > Date.now()) || null;
  // ссылку на созвон, вставленную прямо в название своего события, в тексте не показываем — для неё есть кнопка
  const evTitle = (e) => {
    let t = e.title || '';
    const l = W.meetingLink({ title: t });
    if (l) t = t.replace(l, '').replace(/\s+/g, ' ').replace(/[\s·:—-]+$/, '').trim();
    return t || L('Встреча', 'Meeting');
  };
  // за 5 минут до встречи — карточка; со ссылкой на созвон — кнопка «Подключиться»
  const meetSaid = new Set();
  function checkMeetings() {
    const now = Date.now();
    for (const e of events) {
      const dt = e.start - now, key = (e.uid || e.title || '') + '|' + +e.start;
      if (dt <= 0 || dt > 5 * 60000 || meetSaid.has(key)) continue;
      meetSaid.add(key);
      const link = W.meetingLink(e);
      peek('cal', evTitle(e),e.color || 'var(--accent)', {
        sub: `${W.eventTime(e.start)} · ${inText(dt)}`,
        actions: link ? [{ label: L('Подключиться', 'Join'), primary: true, run: () => window.api.launch(link) }] : [{ label: L('Понятно', 'Got it'), primary: true }],
        ttl: dt + 2 * 60000, notify: true, kind: 'meeting',
      });
    }
  }
  const inText = (ms) => {
    const mnt = Math.max(1, Math.round(ms / 60000));
    if (mnt < 60) return L(`через ${mnt} мин`, `in ${mnt} min`);
    const h = Math.floor(mnt / 60), r = mnt % 60;
    return L(`через ${h} ч${r ? ' ' + r + ' мин' : ''}`, `in ${h}h${r ? ' ' + r + 'm' : ''}`);
  };

  /* ---------- погода: город и единицы — как у виджета «Погода» ---------- */
  let wx = null;
  const loadWeather = async () => {
    const w = cfg.widgets?.find((x) => x.type === 'weather');
    if (!w?.options?.city) { wx = null; draw(); return; }
    try {
      const d = await W.getWeather(w.options.city, w.options.units || 'c'), c = d.current;
      const [desc, kind] = W.weatherKind(c.weather_code);
      wx = { t: Math.round(c.temperature_2m) || 0, desc, kind, day: c.is_day, city: w.options.city.name, hi: Math.round(d.daily.temperature_2m_max[0]), lo: Math.round(d.daily.temperature_2m_min[0]) };
    } catch { /* нет сети — оставим прошлое значение */ }
    draw();
  };

  /* ---------- предупреждения: батареи и сеть ---------- */
  const warns = new Map();   // ключ → { icon, text } — пока условие держится (точка у линии и строка в панели)
  /* ---------- «Не беспокоить»: вручную (кнопка-луна в панели) или само, пока идёт встреча из календаря ---------- */
  const DND = 'island:dnd';
  let dndManual = localStorage.getItem(DND) === '1', dndSkipUntil = 0;
  const meetingsNow = () => { const now = Date.now(); return events.filter((e) => e.start <= now && e.end > now); };
  const dndAuto = () => cfg.island?.dndMeetings !== false && Date.now() >= dndSkipUntil && meetingsNow().length > 0;
  function dndOn() { return dndManual || dndAuto(); }
  function dndToggle() {
    if (dndOn()) {
      dndManual = false;
      if (dndAuto()) dndSkipUntil = Math.max(...meetingsNow().map((e) => +e.end));   // выключили во время встречи — до её конца
    } else dndManual = true;
    localStorage.setItem(DND, dndManual ? '1' : '0');
    dndRelease(); draw();
  }
  // напоминания, пришедшие в «Не беспокоить», выезжают, когда режим закончится
  function dndRelease() { if (held.length && !dndOn()) held.splice(0).forEach((p) => peek(p.icon, p.text, p.color, p)); }

  // очередь «выезжающих» сообщений. Простое — 5 с; карточка (есть actions) — с кнопками и крестиком, висит до ttl.
  // more: { sub, actions: [{ label, primary, run }], ttl, notify, kind, img, tag }
  //   notify — если островок спрятан (полный экран), дублируем уведомлением Windows;
  //   kind   — meeting / timer / pomodoro / reminder / info: в «Не беспокоить» выезжают только встречи и таймеры,
  //            напоминания ждут конца режима, остальное молча пропускаем;
  //   img    — картинка вместо значка (обложка трека); tag — новое сообщение с тем же тегом заменяет старое.
  const peeks = [], held = [];
  let peekNow = null, peekT = 0;
  const LOUD = new Set(['meeting', 'timer', 'pomodoro']);
  const peek = (icon, text, color = WARN, more = {}) => {
    const p = { icon, text, color, kind: 'info', ...more };
    if (dndOn() && !LOUD.has(p.kind)) { if (p.kind === 'reminder') held.push(p); return; }
    if (fsNow && p.notify) { try { new Notification(p.text, { body: p.sub || '', silent: true }); } catch {} }
    if (p.tag) {
      for (let i = peeks.length - 1; i >= 0; i--) if (peeks[i].tag === p.tag) peeks.splice(i, 1);
      if (peekNow?.tag === p.tag) { peeks.unshift(p); nextPeek(); return; }
    }
    peeks.push(p);
    if (!peekNow) nextPeek();
  };
  const btn = (label, cls, onclick) => { const b = document.createElement('button'); b.className = 'abtn ' + cls; b.textContent = label; b.onclick = (e) => { e.stopPropagation(); onclick(); }; return b; };
  function nextPeek() {
    clearTimeout(peekT);
    peekNow = peeks.shift() || null;
    const card = !!peekNow?.actions?.length;
    if (peekNow) {
      const p = peekNow;
      const ic = $('.a-ic');
      ic.innerHTML = p.img ? '' : `<svg viewBox="0 0 24 24">${IC[p.icon] || ''}</svg>`;
      if (p.img) { const im = new Image(); im.src = p.img; ic.appendChild(im); }
      $('.a-t').textContent = p.text;
      $('.a-sub').textContent = p.sub || ''; $('.a-sub').hidden = !p.sub;
      $('.pill .alert').style.setProperty('--c', p.color);
      const box = $('.a-btns'); box.innerHTML = '';
      if (card) {
        for (const a of p.actions) box.appendChild(btn(a.label, a.primary ? 'primary' : '', () => { try { a.run?.(); } finally { nextPeek(); } })).title = a.title || '';
        box.appendChild(btn('✕', 'x', () => nextPeek())).title = L('Закрыть', 'Close');
      }
      peekT = setTimeout(nextPeek, p.ttl || 5000);
    }
    body.classList.toggle('card', card);
    body.classList.toggle('has-img', !!peekNow?.img);
    window.api.islandCard(card);   // кнопки карточки должны нажиматься — окно на это время ловит клики (только в её форме)
    mode();
  }
  const setWarn = (key, on, icon, text) => { if (on) warns.set(key, { icon, text }); else warns.delete(key); draw(); };

  // батарея ноутбука (у настольного ПК Chromium отдаёт «100%, заряжается» — такую не показываем)
  let pcBat = null, pcLowSaid = false, pcCharging = null;
  const durText = (s) => { const mn = Math.round(s / 60), h = Math.floor(mn / 60), r = mn % 60; return h ? L(`${h} ч${r ? ' ' + r + ' мин' : ''}`, `${h}h${r ? ' ' + r + 'm' : ''}`) : L(`${mn} мин`, `${mn} min`); };
  // зарядку подключили / отключили — процент и сколько осталось (если Windows знает)
  const onCharging = (b) => {
    const pct = Math.round(b.level * 100);
    if (b.charging) {
      const t = Number.isFinite(b.chargingTime) && b.chargingTime > 0 ? L('до полной ~', 'full in ~') + durText(b.chargingTime) : '';
      peek('bat', L(`Зарядка подключена · ${pct}%`, `Charging · ${pct}%`), OK, { sub: t });
    } else {
      const t = Number.isFinite(b.dischargingTime) && b.dischargingTime > 0 ? L('хватит примерно на ', 'about ') + durText(b.dischargingTime) + L('', ' left') : '';
      peek('bat', L(`Работа от батареи · ${pct}%`, `On battery · ${pct}%`), pct <= 15 ? WARN : 'var(--accent)', { sub: t });
    }
  };
  const onPcBat = () => {
    const b = pcBat; if (!b) return;
    if (pcCharging !== null && b.charging !== pcCharging) onCharging(b);
    pcCharging = b.charging;
    const low = !b.charging && b.level <= 0.15;
    if (low && !pcLowSaid) { pcLowSaid = true; peek('bat', L(`Батарея ${Math.round(b.level * 100)}% — подключите зарядку`, `Battery ${Math.round(b.level * 100)}% — plug in the charger`)); }
    if (b.charging || b.level > 0.2) pcLowSaid = false;
    setWarn('pc', low, 'bat', L(`Батарея ноутбука: ${Math.round(b.level * 100)}%`, `Laptop battery: ${Math.round(b.level * 100)}%`));
  };
  navigator.getBattery?.().then((b) => { pcBat = b; ['levelchange', 'chargingchange'].forEach((e) => b.addEventListener(e, onPcBat)); onPcBat(); });

  // наушники, мыши и прочее по Bluetooth (опрос в main.js раз в 3 минуты)
  const btSaid = new Set();
  let btList = [];
  // сменилось устройство вывода звука: «WH-1000XM5 подключены · 80%» (заряд — из опроса Bluetooth, если он его знает)
  const onAudioDev = ({ name }) => {
    if (!name) return;
    const type = name.replace(/\s*\(.*$/, '').trim(), inner = (name.match(/\((.+)\)\s*$/) || [])[1] || name;
    const short = inner.replace(/\s+(stereo|hands-free(\s+ag\s+audio)?)$/i, '').trim();
    const head = /наушн|headphone|headset|гарнитур|buds|pods|wh-|wf-|hands-free/i.test(name);
    const lo = short.toLowerCase();
    const bt = btList.find((d) => d?.name && (d.name.toLowerCase().includes(lo) || lo.includes(d.name.toLowerCase())));
    const pct = typeof bt?.level === 'number' ? ` · ${bt.level}%` : '';
    if (head) peek('head', L(`${short} подключены`, `${short} connected`) + pct, 'var(--accent)');
    else peek('vol', L('Звук: ', 'Sound: ') + (type || short), 'var(--accent)', { sub: type && type !== short ? short : '' });
  };
  window.api.on('audio-dev', onAudioDev);

  /* ---------- уведомления Windows: выезжают из островка ---------- */
  const muted = () => (cfg.island?.notifMute || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  const muteApp = (app) => {
    const list = [...new Set([...(cfg.island?.notifMute || []), app])];
    cfg = { ...cfg, island: { ...(cfg.island || {}), notifMute: list } };
    window.api.setConfig(cfg);
  };
  const onNotif = (n) => {
    if (!n || n.status || cfg.island?.notifications === false) return;
    const app = n.app || '';
    if (muted().includes(app.toLowerCase())) return;
    // заголовок уже содержит имя программы (или его нет) — не повторяем
    const title = n.title || app, sub = [title !== app ? app : '', n.body].filter(Boolean).join(' · ');
    const actions = [];
    if (n.aumid) actions.push({ label: L('Открыть', 'Open'), primary: true, run: () => window.api.notifOpen(n.aumid) });
    if (app) actions.push({ label: L('Отключить', 'Mute'), title: L('Больше не показывать уведомления от ', 'Stop showing notifications from ') + app, run: () => muteApp(app) });
    peek('bell', title, 'var(--accent)', { sub, img: n.icon || '', kind: 'notif', ttl: 7000, actions, notify: false, tag: 'notif:' + app });   // от одной программы — показываем последнее
  };
  window.api.on('notif', onNotif);
  const onBt = (list) => {
    btList = Array.isArray(list) ? list : [];
    for (const [k] of warns) if (k.startsWith('bt:')) warns.delete(k);
    for (const d of Array.isArray(list) ? list : []) {
      if (typeof d?.level !== 'number' || !d.name) continue;
      const low = d.level <= 15, icon = /audio|media/i.test(d.cls || '') || /buds|pods|head|наушн|wh-|wf-/i.test(d.name) ? 'head' : 'bat';
      if (low && !btSaid.has(d.name)) { btSaid.add(d.name); peek(icon, L(`${d.name}: ${d.level}% — пора зарядить`, `${d.name}: ${d.level}% — time to charge`)); }
      if (d.level > 20) btSaid.delete(d.name);
      if (low) warns.set('bt:' + d.name, { icon, text: `${d.name}: ${d.level}%` });
    }
    draw();
  };

  // интернет: пинг до 1.1.1.1 раз в 5 с (main.js). Нет ответа 12 с — «нет интернета»; пинг > 300 мс 15 с — «медленный»
  let ping = null, offSince = 0, offSaid = false, slowSince = 0, slowSaid = false;
  const onNet = (n) => {
    const now = Date.now();
    ping = n?.ping ?? null;
    if (ping == null) {
      offSince ||= now;
      if (!offSaid && now - offSince > 12000) { offSaid = true; peek('off', L('Нет интернета', 'No internet connection')); }
    } else {
      if (offSaid) peek('net', L('Интернет снова есть', 'Back online'), OK);
      offSince = 0; offSaid = false;
      if (ping > 300) {
        slowSince ||= now;
        if (!slowSaid && now - slowSince > 15000) { slowSaid = true; peek('net', L(`Медленный интернет · пинг ${Math.round(ping)} мс`, `Slow internet · ping ${Math.round(ping)} ms`)); }
      } else if (ping < 200) { slowSince = 0; slowSaid = false; }
    }
    setWarn('off', offSaid, 'off', L('Нет интернета', 'No internet connection'));
    if (slowSaid) warns.set('slow', { icon: 'net', text: L(`Высокий пинг: ${Math.round(ping ?? 0)} мс`, `High ping: ${Math.round(ping ?? 0)} ms`) }); else warns.delete('slow');
  };

  /* ---------- быстрое напоминание: «позвонить маме в 18:00», «чайник через 10 минут» ---------- */
  const remInput = $('.rem-in'), remNote = $('.rem-note');
  const remWidget = () => cfg.widgets?.find((w) => w.type === 'reminders');
  const hm = (d) => pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  // время ищем в конце или в начале фразы; без времени — просто пункт списка
  function parseReminder(s) {
    let text = s.trim(), time = null, x;
    const cut = (mm) => { text = (text.slice(0, mm.index) + ' ' + text.slice(mm.index + mm[0].length)).replace(/\s+/g, ' ').trim(); };
    if ((x = text.match(/(?:^|\s)(?:через|in)\s+(\d{1,3})\s*(мин[а-яё]*\.?|час[а-яё]*|ч\.?|min[a-z]*|m|hours?|h)(?=\s|$)/i))) {
      const n = +x[1], ms = /^(ч|час|h)/i.test(x[2]) ? n * 3600000 : n * 60000;
      time = hm(new Date(Date.now() + ms)); cut(x);
    } else if ((x = text.match(/(?:^|\s)(?:(?:в|во|к|at)\s+)?(\d{1,2})[:.](\d{2})(?=\s|$)/i)) || (x = text.match(/(?:^|\s)(?:в|во|к|at)\s+(\d{1,2})(?:\s*(?:ч|час[а-яё]*|h))?(?=\s|$)/i))) {
      const h = +x[1], mi = +(x[2] || 0);
      if (h < 24 && mi < 60) { time = pad2(h) + ':' + pad2(mi); cut(x); }
    }
    return { text: text || s.trim(), time };
  }
  // список напоминаний виджета (localStorage rem:<id>) — виджет обновится по событию storage
  const remList = (wid) => { try { return JSON.parse(localStorage.getItem('rem:' + wid)) || []; } catch { return []; } };
  const remSave = (wid, list) => localStorage.setItem('rem:' + wid, JSON.stringify(list));
  const remPatch = (wid, id, patch) => { const list = remList(wid), r = list.find((x) => x.id === id); if (r) { Object.assign(r, patch); remSave(wid, list); } };

  // сработавшее напоминание — карточка «Готово» / «Через 10 минут» (пока островок жив, виджет уведомлений не шлёт)
  function checkReminders() {
    const now = new Date(), t = hm(now), day = now.toDateString();
    for (const w of (cfg.widgets || []).filter((x) => x.type === 'reminders')) {
      const list = remList(w.id);
      const due = list.filter((r) => !r.done && r.time === t && r.firedOn !== day);
      if (!due.length) continue;
      due.forEach((r) => { r.firedOn = day; });
      remSave(w.id, list);
      for (const r of due) {
        W.chime();
        peek('bell', r.text, 'var(--accent)', {
          sub: `${w.options?.title || L('Напоминание', 'Reminder')} · ${r.time}`,
          actions: [
            { label: L('Готово', 'Done'), primary: true, run: () => remPatch(w.id, r.id, { done: true }) },
            { label: L('Через 10 минут', 'In 10 min'), run: () => remPatch(w.id, r.id, { time: hm(new Date(Date.now() + 600000)), firedOn: null }) },
          ],
          ttl: 10 * 60000, notify: true, kind: 'reminder',
        });
      }
    }
  }

  /* ---------- быстрый таймер («таймер 10 чай»): свой, отдельно от помодоро, переживает перезапуск ---------- */
  const QT = 'island:qtimer';
  const qtGet = () => { try { return JSON.parse(localStorage.getItem(QT)); } catch { return null; } };
  const qtSet = (v) => { if (v) localStorage.setItem(QT, JSON.stringify(v)); else localStorage.removeItem(QT); draw(); };
  const qtStart = (sec, label = '') => qtSet({ endAt: Date.now() + sec * 1000, total: sec, label });
  const fmtDur = (s) => (s < 60 ? L(`${s} с`, `${s} s`) : s < 3600 ? L(`${+(s / 60).toFixed(1)} мин`, `${+(s / 60).toFixed(1)} min`) : L(`${+(s / 3600).toFixed(1)} ч`, `${+(s / 3600).toFixed(1)} h`));
  function qtCheck() {
    const q = qtGet();
    if (!q || q.endAt > Date.now()) return;
    localStorage.removeItem(QT);
    if (Date.now() - q.endAt > 10 * 60000) return;   // дотикал, пока приложение было закрыто, — давно, молча
    W.chime();
    peek('clock', L(`Таймер на ${fmtDur(q.total)} закончился`, `${fmtDur(q.total)} timer is up`), 'var(--accent)', {
      sub: q.label || '', ttl: 5 * 60000, notify: true, kind: 'timer',
      actions: [{ label: 'OK', primary: true }, { label: L('+5 минут', '+5 min'), run: () => qtStart(300, q.label) }],
    });
  }
  $('.qt-x').onclick = () => qtSet(null);
  $('.qt-x').title = L('Отменить таймер', 'Cancel timer');

  /* ---------- «заметка купить молоко» — строка в конец виджета «Заметка» ---------- */
  const noteWidget = () => cfg.widgets?.find((w) => w.type === 'note');
  function addNote(text) {
    const w = noteWidget(); if (!w) return false;
    const cur = w.options?.text || '', next = !cur ? text : cur.endsWith('\n') ? cur + text : cur + '\n' + text;
    cfg = { ...cfg, widgets: cfg.widgets.map((x) => (x.id === w.id ? { ...x, options: { ...x.options, text: next } } : x)) };
    window.api.setConfig(cfg);
    return true;
  }

  /* ---------- строка ввода: напоминание, «таймер 10», «заметка …» ---------- */
  function parseCommand(s) {
    const v = s.trim(); let x;
    if ((x = v.match(/^(?:таймер|timer)\s+(\d+(?:[.,]\d+)?)\s*(сек[а-яё]*|с|secs?|seconds?|s|мин[а-яё]*|м|mins?|minutes?|m|час[а-яё]*|ч|hours?|h)?(?:\s+(.*))?$/i))) {
      const n = parseFloat(x[1].replace(',', '.')), u = (x[2] || 'м').toLowerCase();
      const sec = Math.round(n * (/^(с|s)/.test(u) ? 1 : /^(ч|h)/.test(u) ? 3600 : 60));
      if (sec >= 1 && sec <= 86400) return { kind: 'timer', sec, label: (x[3] || '').trim() };
    }
    if ((x = v.match(/^(?:заметка|note)\s*[:—-]?\s+(.+)$/i))) return { kind: 'note', text: x[1].trim() };
    return { kind: 'rem', ...parseReminder(v) };
  }
  const remPreview = () => {
    remNote.classList.remove('ok');
    const v = remInput.value.trim();
    if (!v) { remNote.textContent = L('Enter — добавить. Ещё: «таймер 10», «заметка купить молоко»', 'Enter to add. Also: “timer 10”, “note buy milk”'); return; }
    const c = parseCommand(v);
    if (c.kind === 'timer') remNote.textContent = '⏱ ' + L(`Таймер на ${fmtDur(c.sec)}`, `Timer for ${fmtDur(c.sec)}`) + (c.label ? ' · ' + c.label : '');
    else if (c.kind === 'note') remNote.textContent = noteWidget() ? '📝 ' + L('В заметку: ', 'To the note: ') + c.text : L('Нет виджета «Заметка» — добавьте его в настройках', 'No Note widget — add one in settings');
    else if (!remWidget()) remNote.textContent = L('Нет виджета «Напоминания» — добавьте его в настройках', 'No Reminders widget — add one in settings');
    else remNote.textContent = c.time ? `⏰ ${c.time} · ${c.text}` : L(`Без времени · ${c.text}`, `No time · ${c.text}`);
  };
  const remSync = () => {
    remInput.placeholder = L('Позвонить маме в 18:00 · таймер 10 · заметка …', 'Call mom at 18:00 · timer 10 · note …');
    if (!remInput.value) remPreview();
  };
  // окно островка обычно не берёт фокус (не мешает вводу в других программах) — на время ввода просим фокус у main.js
  let wantType = false;
  remInput.addEventListener('mousedown', () => { wantType = true; window.api.islandFocus(true); });
  window.addEventListener('focus', () => { if (wantType) remInput.focus(); });
  window.addEventListener('blur', () => { wantType = false; });
  remInput.addEventListener('input', remPreview);
  $('.rem').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = remInput.value.trim();
    if (!v) return;
    const c = parseCommand(v);
    let done;
    if (c.kind === 'timer') { qtStart(c.sec, c.label); done = '⏱ ' + L(`Таймер на ${fmtDur(c.sec)} запущен`, `${fmtDur(c.sec)} timer started`); }
    else if (c.kind === 'note') { if (!addNote(c.text)) return; done = '📝 ' + L('Добавлено в заметку', 'Added to the note') + ' · ' + c.text; }
    else {
      const w = remWidget(); if (!w) return;
      remSave(w.id, [...remList(w.id), { id: W.uid(), text: c.text, time: c.time, done: false, firedOn: null }]);
      done = '✓ ' + L('Добавлено', 'Added') + (c.time ? ` · ⏰ ${c.time}` : '') + ' · ' + c.text;
    }
    remInput.value = '';
    remNote.textContent = done;
    remNote.classList.add('ok');
    wantType = false; remInput.blur(); window.api.islandFocus(false);   // фокус — обратно в программу, где вы работали
  });

  /* ---------- история буфера обмена (main.js хранит последние 5 в памяти; клик — снова в буфер) ---------- */
  let clips = [];
  $('.clip-h').textContent = L('Буфер обмена', 'Clipboard');
  function drawClips() {
    $('.r-clip').hidden = !clips.length;
    $('.clips').innerHTML = clips.map((c) => (c.kind === 'img'
      ? `<button class="clip img" data-id="${c.id}" title="${W.esc(c.size)}"><img src="${c.thumb}" alt=""></button>`
      : `<button class="clip txt" data-id="${c.id}" title="${W.esc(c.text)}"><span>${W.esc(c.text.slice(0, 120))}</span></button>`)).join('');
    if (open) shape();
  }
  $('.clips').addEventListener('click', (e) => {
    const b = e.target.closest('.clip'); if (!b) return;
    window.api.clipCopy(+b.dataset.id);
    remNote.textContent = '✓ ' + L('Скопировано — вставьте через Ctrl+V', 'Copied — paste with Ctrl+V');
    remNote.classList.add('ok');
  });
  $('.clips').addEventListener('wheel', (e) => { if (e.deltaY) { e.currentTarget.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  const onClips = (l) => { clips = Array.isArray(l) ? l : []; if (open) drawClips(); };
  window.api.on('clip', onClips);
  window.api.clipGet().then((l) => { clips = Array.isArray(l) ? l : []; });

  // кнопка «Не беспокоить» среди значков панели (список перерисовываем, только если он изменился — иначе клик теряется)
  let chipsHtml = '';
  $('.chips').addEventListener('click', (e) => { if (e.target.closest('.dnd')) dndToggle(); });

  /* ---------- отрисовка ---------- */
  function draw() {
    const t = timer(), ev = nextEvent(), now = Date.now(), mp = mediaPos(), q = qtGet(), qLeft = q ? Math.max(0, (q.endAt - now) / 1000) : 0;
    const soon = ev && ev.start - now <= 15 * 60000;   // скоро (или уже идёт) — линия пульсирует цветом события
    // линия: быстрый таймер → помодоро (идёт или на паузе) → музыка → скорое событие → тихая короткая полоска
    let state = 'idle', p = 0, c = '';
    if (q) { state = 'qt'; p = 1 - qLeft / q.total; }
    else if (t && (t.running || t.left < t.total)) { state = 'timer'; p = 1 - t.left / t.total; c = t.mode === 'work' ? '' : REST; }
    else if (m.active && m.status === 'Playing' && mp != null) { state = 'media'; p = mp; c = coverColor || ''; }
    else if (soon) { state = 'soon'; c = ev.color || ''; }
    line.classList.toggle('idle', state === 'idle');
    line.classList.toggle('soon', state === 'soon');
    line.classList.toggle('paused', state === 'timer' && !t.running);
    line.style.setProperty('--c', c || 'var(--accent)');
    fill.style.width = state === 'idle' ? '0' : (p * 100).toFixed(2) + '%';
    $('.dot').classList.toggle('on', warns.size > 0);
    const dnd = dndOn();
    $('.dot').classList.toggle('dnd', dnd);
    dndRelease();
    if (!open) return;

    // погода и состояние
    $('.r-top').hidden = false;   // там же кнопка «Не беспокоить» — строка есть всегда
    if (wx) {
      $('.wx-ic').innerHTML = W.weatherIcon(wx.kind, wx.day);
      $('.wx-l1').innerHTML = `<b>${wx.t}°</b>${W.esc(wx.desc)}`;
      $('.wx-l2').textContent = `${wx.city} · ↑${wx.hi}° ↓${wx.lo}°`;
    } else { $('.wx-ic').innerHTML = ''; $('.wx-l1').textContent = ''; $('.wx-l2').textContent = ''; }
    const dndTip = dnd ? L(`«Не беспокоить» включено${dndManual ? '' : ' (идёт встреча)'}: выезжают только встречи и таймеры. Нажмите, чтобы выключить`, `Do not disturb is on${dndManual ? '' : ' (in a meeting)'}: only meetings and timers pop out. Click to turn off`)
      : L('Не беспокоить: выезжают только встречи и таймеры', 'Do not disturb: only meetings and timers pop out');
    let chips = `<button class="chip dnd ${dnd ? 'on' : ''}" title="${dndTip}"><svg viewBox="0 0 24 24">${IC.moon}</svg></button>`;
    chips += ping == null
      ? `<span class="chip bad"><svg viewBox="0 0 24 24">${IC.off}</svg>${L('нет сети', 'offline')}</span>`
      : `<span class="chip ${ping > 300 ? 'bad' : ''}"><svg viewBox="0 0 24 24">${IC.net}</svg>${Math.round(ping)} ${L('мс', 'ms')}</span>`;
    if (pcBat && !(pcBat.charging && pcBat.level >= 0.999)) chips += `<span class="chip ${!pcBat.charging && pcBat.level <= 0.15 ? 'bad' : ''}"><svg viewBox="0 0 24 24">${IC.bat}</svg>${Math.round(pcBat.level * 100)}%${pcBat.charging ? ' ⚡' : ''}</span>`;
    if (chips !== chipsHtml) { chipsHtml = chips; $('.chips').innerHTML = chips; }

    $('.r-warns').hidden = !warns.size;
    $('.warns').innerHTML = [...warns.values()].map((w) => `<div class="warn-i"><svg class="i" viewBox="0 0 24 24">${IC[w.icon]}</svg>${W.esc(w.text)}</div>`).join('');

    $('.r-timer').hidden = !t;
    if (t) {
      $('.tm-mode').textContent = t.mode === 'work' ? L('Фокус', 'Focus') : t.mode === 'long' ? L('Длинный перерыв', 'Long break') : L('Перерыв', 'Break');
      $('.tm-big').textContent = `${pad2(Math.floor(t.left / 60))}:${pad2(Math.floor(t.left % 60))}`;
      $('.r-timer .bar i').style.width = ((1 - t.left / t.total) * 100).toFixed(2) + '%';
      $('.r-timer').style.setProperty('--c', t.mode === 'work' ? 'var(--accent)' : REST);
      $('.tm-go').innerHTML = t.running ? PAUSE : PLAY;
    }
    $('.r-qt').hidden = !q;
    if (q) {
      $('.qt-label').textContent = L('Таймер', 'Timer') + (q.label ? ' · ' + q.label : '');
      $('.qt-time').textContent = W.fmtTime(Math.ceil(qLeft));
      $('.r-qt .bar i').style.width = ((1 - qLeft / q.total) * 100).toFixed(2) + '%';
    }
    $('.r-media').hidden = !m.active;
    if (m.active) { $('.r-media .bar i').style.width = ((mp ?? 0) * 100).toFixed(2) + '%'; $('.r-media').style.setProperty('--c', coverColor || 'var(--accent)'); }
    $('.r-event').hidden = !ev;
    if (ev) {
      $('.r-event').style.setProperty('--c', ev.color || 'var(--accent)');
      $('.ev-when').textContent = ev.start <= now ? L('Сейчас', 'Now') + ' · ' + L('до', 'until') + ' ' + W.eventTime(ev.end) : W.eventTime(ev.start) + ' · ' + inText(ev.start - now);
      $('.ev-title').textContent = evTitle(ev);
      const link = W.meetingLink(ev), join = $('.ev-join');
      join.hidden = !link;
      join.textContent = L('Подключиться', 'Join');
      join.onclick = () => { if (link) window.api.launch(link); };
    }
    shape();
  }

  /* ---------- режим и форма окна: линия / пилюля / панель ---------- */
  // форма (регион) — только то, что видно: всё остальное окно не ловит клики и не закрывает программы под собой
  let lastShape = '', shrinkT = 0, cur = 'line';
  function mode() {
    const next = open ? 'panel' : hover || volFlash ? 'vol' : peekNow ? 'peek' : 'line';
    body.classList.toggle('open', next === 'panel');
    body.classList.toggle('show-pill', next === 'vol' || next === 'peek');
    body.classList.toggle('m-vol', next === 'vol');
    body.classList.toggle('m-peek', next === 'peek');
    const was = cur; cur = next;
    clearTimeout(shrinkT);
    // большая форма — сразу, меньшая — когда прежняя уехала вверх
    if (next === 'line' && was !== 'line') shrinkT = setTimeout(shape, W.motion ? 340 : 0);
    else if (next === 'vol' && was === 'panel') shrinkT = setTimeout(shape, W.motion ? 340 : 0);
    else shape();
  }
  function shape() {
    const W0 = innerWidth;
    const rect = cur === 'panel' ? { x: (W0 - panel.offsetWidth) / 2, y: 0, w: panel.offsetWidth, h: panel.offsetHeight, r: 0 }   // скругление снизу рисует CSS
      : cur === 'line' ? { x: (W0 - 200) / 2, y: 0, w: 200, h: 6, r: 0 }                                                         // линия во всю длину и точка
      : { x: pill.offsetLeft, y: 0, w: pill.offsetWidth, h: pill.offsetHeight, r: 0 };
    const k = JSON.stringify(rect);
    if (k === lastShape) return;
    lastShape = k;
    window.api.setRegion([rect]);
  }

  window.api.on('island', (d) => {
    if ('fs' in d) { fsNow = !!d.fs; return; }
    const wasOpen = open;
    open = !!d.open; hover = !!d.hover && !open;
    if (hover) { showVol(); volCmd('get'); }
    if (open && !wasOpen) { remSync(); drawClips(); draw(); }
    if (!open) { wantType = false; remInput.blur(); }
    mode();
  });
  window.api.on('config', (c) => { cfg = c; theme(); loadEvents(); loadWeather(); remSync(); });

  // подписки — в конце: шина сразу отдаёт последнее значение, а обработчикам нужны все функции выше
  theme(); remSync();
  W.bus.on('media', onMedia);
  W.bus.on('net', onNet);
  W.bus.on('bt', onBt);
  W.bus.on('events-changed', loadEvents);
  W.bus.on('events-changed', () => setTimeout(checkMeetings, 500));
  loadEvents().then(checkMeetings); loadWeather();
  lastT = timer();
  // «островок жив» — виджеты «Помодоро» и «Напоминания» не дублируют его карточки уведомлением Windows (W.islandAlive)
  const alive = () => localStorage.setItem('island:alive', String(Date.now()));
  alive(); setInterval(alive, 10000);
  window.addEventListener('beforeunload', () => localStorage.removeItem('island:alive'));
  setInterval(loadEvents, 5 * 60000);
  setInterval(loadWeather, 10 * 60000);
  setInterval(() => { qtCheck(); draw(); }, 1000);
  setInterval(() => { checkMeetings(); checkReminders(); }, 15000);
  checkReminders();
  draw(); mode();
  window.__island = { peek, parseReminder, parseCommand, qtStart, checkMeetings, checkReminders, setTimer, timer, hm, queue: () => peeks.map((p) => p.text), state: () => ({ open, hover, fsNow, dnd: dndOn(), held: held.length, clips: clips.length }), dndToggle, onMedia, showTrack, onAudioDev, onCharging, onClips, onNotif, skip: () => nextPeek() };   // для отладки
})();
