'use strict';
/* Базовые виджеты: батареи, часы, погода, медиа, календарь, напоминания, фото, система.
   Каждый mount(el, ctx) рисует в el и возвращает { destroy, update? }. */
(() => {
  const { esc, fmtTime, bus } = W;
  const q = (el, s) => el.querySelector(s);

  W.ICONS = {
    laptop: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/></svg>',
    headphones: '<svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/></svg>',
    keyboard: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>',
    mouse: '<svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/></svg>',
    gamepad: '<svg viewBox="0 0 24 24"><path d="M6 8h12a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L15 13H9l-1.6 1.8A3 3 0 0 1 2 13v-1a4 4 0 0 1 4-4z"/><path d="M7 11v2M6 12h2M16 11h.01M18 12h.01"/></svg>',
    bt: '<svg viewBox="0 0 24 24"><path d="m7 7 10 10-5 5V2l5 5L7 17"/></svg>',
    plug: '<svg viewBox="0 0 24 24"><path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/></svg>',
  };

  /* ===================== БАТАРЕИ ===================== */
  const BOLT = '<span class="bolt"><svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg></span>';
  const guessIcon = (name) => {
    const n = name.toLowerCase();
    if (/(head|bud|pods|ear|наушн|wh-|wf-|jbl|tune|sound|audio|колонк|speaker)/.test(n)) return 'headphones';
    if (/(keyb|клав|kb)/.test(n)) return 'keyboard';
    if (/(mouse|мыш|keris|mx master|viper|deathadder|g\d{3}|pulsefire)/.test(n)) return 'mouse';
    if (/(controller|gamepad|xbox|dualsense|dualshock|джойст)/.test(n)) return 'gamepad';
    return 'bt';
  };
  W.define('batteries', {
    name: 'Батареи', icon: '🔋', desc: 'Заряд ПК и Bluetooth-устройств',
    sizes: [[4, 2], [2, 2]],
    defaults: { showPc: true, max: 3 },
    options: [
      { key: 'showPc', label: 'Показывать этот ПК', type: 'toggle' },
      { key: 'max', label: 'Устройств Bluetooth', type: 'select', choices: [[1, '1'], [2, '2'], [3, '3'], [4, '4']] },
    ],
    mount(el, ctx) {
      el.innerHTML = '<h3>Батареи</h3><div class="bat-row"></div>';
      const row = q(el, '.bat-row');
      let pc = null, bt = null, bat = null;
      const color = (p) => (p <= 20 ? 'var(--warn)' : 'var(--accent)');
      const item = ({ icon, name, level, sub, charging }) => `<div class="bat" title="${esc(name)}">
        <div class="ring" style="--p:${level};--c:${color(level)}">${W.ICONS[icon]}${charging ? BOLT : ''}</div>
        <div class="bat-name">${esc(name)}</div><div class="bat-pct">${level}%</div><div class="bat-sub">${esc(sub || '')}</div></div>`;
      const render = () => {
        const o = ctx.options, out = [];
        if (o.showPc && pc) {
          if (pc.charging && pc.level === 1 && pc.chargingTime === 0) {
            out.push(`<div class="bat"><div class="ring" style="--p:100;--c:var(--ok)">${W.ICONS.plug}</div><div class="bat-name">Этот ПК</div><div class="bat-pct">Сеть</div><div class="bat-sub">от розетки</div></div>`);
          } else {
            let sub = pc.charging ? 'Заряжается' : '';
            if (!pc.charging && isFinite(pc.dischargingTime)) sub = `≈ ${fmtTime(pc.dischargingTime).replace(/:\d\d$/, '')} ч`;
            out.push(item({ icon: 'laptop', name: 'Этот ПК', level: Math.round(pc.level * 100), sub, charging: pc.charging }));
          }
        }
        const max = ctx.w <= 2 ? Math.min(+o.max, 3) : +o.max;
        (bt || []).slice(0, max).forEach((d) => out.push(item({ icon: guessIcon(d.name), name: d.name, level: d.level })));
        if (bt === null) out.push('<div class="empty-hint">Ищу Bluetooth-устройства…</div>');
        else if (!bt.length) out.push('<div class="empty-hint">Нет Bluetooth-устройств с батареей</div>');
        row.innerHTML = out.join('');
      };
      const onPc = () => render();
      navigator.getBattery?.().then((b) => { bat = b; pc = b; ['levelchange', 'chargingchange', 'dischargingtimechange'].forEach((e) => b.addEventListener(e, onPc)); render(); });
      const off = bus.on('bt', (d) => { bt = d; render(); });
      render();
      return {
        update: render,
        destroy() { off(); if (bat) ['levelchange', 'chargingchange', 'dischargingtimechange'].forEach((e) => bat.removeEventListener(e, onPc)); },
      };
    },
  });

  /* ===================== ЧАСЫ ===================== */
  W.define('clock', {
    name: 'Часы', icon: '🕒', desc: 'Аналоговые или цифровые',
    sizes: [[2, 2], [3, 3], [4, 2]],
    defaults: { style: 'analog', seconds: true, sweep: 'smooth', h24: true, date: true },
    options: [
      { key: 'style', label: 'Вид', type: 'select', choices: [['analog', 'Аналоговые'], ['minimal', 'Аналоговые без цифр'], ['digital', 'Цифровые']] },
      { key: 'seconds', label: 'Секунды', type: 'toggle' },
      { key: 'sweep', label: 'Секундная стрелка', type: 'select', choices: [['smooth', 'Плавная'], ['tick', 'По делениям']], when: (o) => o.style !== 'digital' && o.seconds },
      { key: 'h24', label: '24-часовой формат', type: 'toggle', when: (o) => o.style === 'digital' },
      { key: 'date', label: 'Дата', type: 'toggle', when: (o) => o.style === 'digital' },
    ],
    mount(el, ctx) {
      const o = ctx.options;
      let raf = 0, timer = 0, sweepTimer = 0;
      if (o.style === 'digital') {
        el.innerHTML = '<div class="digital"><div class="d-time"></div><div class="d-date"></div></div>';
        const t = q(el, '.d-time'), d = q(el, '.d-date');
        const tick = () => {
          const n = new Date();
          let h = n.getHours(), suffix = '';
          if (!o.h24) { suffix = h < 12 ? ' AM' : ' PM'; h = h % 12 || 12; }
          t.innerHTML = `${o.h24 ? String(h).padStart(2, '0') : h}:${String(n.getMinutes()).padStart(2, '0')}` +
            (o.seconds ? `<small>${String(n.getSeconds()).padStart(2, '0')}</small>` : '') + (suffix ? `<small>${suffix}</small>` : '');
          d.textContent = o.date ? n.toLocaleDateString('ru', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
        };
        tick(); timer = setInterval(tick, 1000);
      } else {
        const minimal = o.style === 'minimal';
        let ticks = '', nums = '';
        for (let i = 0; i < 60; i++) {
          const a = (i * 6 * Math.PI) / 180, big = i % 5 === 0;
          if (minimal && !big) continue;
          const r1 = big ? (minimal ? 80 : 86) : 89, r2 = 95;
          ticks += `<line class="tick" stroke-width="${big ? (minimal ? 3.2 : 2.4) : 1}" opacity="${big ? 1 : .55}" x1="${100 + r1 * Math.sin(a)}" y1="${100 - r1 * Math.cos(a)}" x2="${100 + r2 * Math.sin(a)}" y2="${100 - r2 * Math.cos(a)}"/>`;
        }
        if (!minimal) for (let h = 1; h <= 12; h++) {
          const a = (h * 30 * Math.PI) / 180;
          nums += `<text class="num" x="${100 + 72 * Math.sin(a)}" y="${100 - 72 * Math.cos(a)}">${h}</text>`;
        }
        // секундная стрелка — отдельный слой поверх циферблата: его поворачивает компоновщик (GPU)
        el.innerHTML = `<div class="face-box"><svg viewBox="0 0 200 200" class="face">${ticks}${nums}
          <line class="hand hand-h" x1="100" y1="100" x2="100" y2="${minimal ? 50 : 58}" stroke-width="4.5"/>
          <line class="hand hand-m" x1="100" y1="100" x2="100" y2="${minimal ? 24 : 34}" stroke-width="3"/></svg>
          <svg viewBox="0 0 200 200" class="face sec ${o.sweep === 'tick' ? 'tick-mode' : 'sweep'}">
          ${o.seconds ? '<line class="hand hand-s" x1="100" y1="114" x2="100" y2="26" stroke-width="1.4"/>' : ''}
          <circle cx="100" cy="100" r="4" class="hub"/></svg></div>`;
        const hH = q(el, '.hand-h'), hM = q(el, '.hand-m'), sec = q(el, '.sec');
        const rot = (e, deg) => e && e.setAttribute('transform', `rotate(${deg} 100 100)`);
        const smooth = o.seconds && o.sweep !== 'tick';
        let tickDeg = null;
        // часовая и минутная — раз в секунду; секундная по делениям — здесь же, плавная — в sweep()
        const frame = () => {
          const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
          rot(hM, m * 6); rot(hH, h * 30);
          if (!smooth && o.seconds) {
            // угол только растёт, чтобы после 59 с стрелка не крутилась назад
            tickDeg = tickDeg === null ? s * 6 : tickDeg + (((s * 6 - tickDeg) % 360) + 360) % 360;
            sec.style.transform = `rotate(${tickDeg}deg)`;
          }
          timer = setTimeout(frame, 1000 - d.getMilliseconds() + 5);
        };
        // плавная секундная: 15 шагов в секунду (кончик сдвигается меньше чем на пиксель — глаз видит плавное
        // движение), а окно на рабочем столе перерисовывается вчетверо реже, чем при 60 кадрах
        const sweep = () => {
          const d = new Date();
          sec.style.transform = `rotate(${(d.getSeconds() + d.getMilliseconds() / 1000) * 6}deg)`;
          sweepTimer = setTimeout(sweep, 66);
        };
        if (smooth) sweep();
        frame();
      }
      return { destroy() { cancelAnimationFrame(raf); clearInterval(timer); clearTimeout(timer); clearTimeout(sweepTimer); } };
    },
  });

  /* ===================== ПОГОДА ===================== */
  const WMO = {
    0: ['Ясно', 'sun'], 1: ['Преимущественно ясно', 'sun'], 2: ['Переменная облачность', 'partly'], 3: ['Пасмурно', 'cloud'],
    45: ['Туман', 'fog'], 48: ['Изморозь', 'fog'], 51: ['Лёгкая морось', 'rain'], 53: ['Морось', 'rain'], 55: ['Сильная морось', 'rain'],
    56: ['Ледяная морось', 'rain'], 57: ['Ледяная морось', 'rain'], 61: ['Небольшой дождь', 'rain'], 63: ['Дождь', 'rain'], 65: ['Ливень', 'rain'],
    66: ['Ледяной дождь', 'rain'], 67: ['Ледяной дождь', 'rain'], 71: ['Небольшой снег', 'snow'], 73: ['Снег', 'snow'], 75: ['Сильный снег', 'snow'],
    77: ['Снежная крупа', 'snow'], 80: ['Ливневый дождь', 'rain'], 81: ['Ливни', 'rain'], 82: ['Сильные ливни', 'rain'], 85: ['Снегопад', 'snow'],
    86: ['Сильный снегопад', 'snow'], 95: ['Гроза', 'storm'], 96: ['Гроза с градом', 'storm'], 99: ['Гроза с градом', 'storm'],
  };
  W.weatherIcon = (kind, day = 1) => {
    const sun = '<g stroke="#f6c453" stroke-width="2.4" stroke-linecap="round"><path d="M22 6v4M22 34v4M6 22h4M34 22h4M10.7 10.7l2.8 2.8M30.5 30.5l2.8 2.8M10.7 33.3l2.8-2.8M30.5 13.5l2.8-2.8"/></g><circle cx="22" cy="22" r="7.5" fill="#f6c453"/>';
    const moon = '<path d="M28 9a12 12 0 1 0 9 17 10 10 0 0 1-9-17z" fill="#d9dcf0"/>';
    const cloud = (x = 0, y = 0, f = '#f2f2f6') => `<path transform="translate(${x} ${y})" d="M18 46h26a9 9 0 0 0 0-18 12 12 0 0 0-23-2 10 10 0 0 0-3 20z" fill="${f}"/>`;
    const body = {
      sun: day ? `<g transform="translate(10 10)">${sun}</g>` : `<g transform="translate(8 8)">${moon}</g>`,
      partly: (day ? `<g transform="translate(14 0)">${sun}</g>` : `<g transform="translate(16 -2)">${moon}</g>`) + cloud(0, 6),
      cloud: cloud(-4, -2, '#cfd0da') + cloud(4, 6),
      fog: cloud(0, -2, '#cfd0da') + '<g stroke="#cfd0da" stroke-width="2.4" stroke-linecap="round"><path d="M14 52h36M20 58h28"/></g>',
      rain: cloud(0, -2, '#d6d7e0') + '<g stroke="#7fb6ff" stroke-width="2.4" stroke-linecap="round"><path d="M22 50l-2 6M32 50l-2 6M42 50l-2 6"/></g>',
      snow: cloud(0, -2) + '<g fill="#e8f0ff"><circle cx="21" cy="53" r="2.2"/><circle cx="31" cy="56" r="2.2"/><circle cx="41" cy="53" r="2.2"/></g>',
      storm: cloud(0, -2, '#b9bac6') + '<path d="M33 46l-6 9h5l-3 8 9-11h-5l3-6z" fill="#f6c453"/>',
    }[kind] || cloud();
    return `<svg viewBox="0 0 64 64">${body}</svg>`;
  };
  const weatherCache = new Map();
  async function getWeather(city, units) {
    const k = `${city.lat},${city.lon},${units}`, c = weatherCache.get(k);
    if (c && Date.now() - c.t < 10 * 60 * 1000) return c.d;
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,apparent_temperature,weather_code,is_day` +
      `&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=6${units === 'f' ? '&temperature_unit=fahrenheit' : ''}`;
    const d = await (await fetch(u)).json();
    weatherCache.set(k, { t: Date.now(), d });
    return d;
  }
  W.define('weather', {
    name: 'Погода', icon: '⛅', desc: 'Сейчас и прогноз (Open-Meteo)',
    sizes: [[2, 2], [4, 2]],
    defaults: { city: { name: 'Москва', lat: 55.7558, lon: 37.6173 }, units: 'c' },
    options: [
      { key: 'city', label: 'Город', type: 'city' },
      { key: 'units', label: 'Единицы', type: 'select', choices: [['c', '°C'], ['f', '°F']] },
    ],
    mount(el, ctx) {
      el.innerHTML = `<div class="w-now"><div class="w-city"></div><div class="w-main"><div class="w-temp">--°</div><div class="w-icon"></div></div>
        <div class="w-desc">Загрузка…</div><div class="w-hl"></div><div class="w-feels"></div><div class="w-foot"></div></div><div class="w-fc"></div>`;
      const r = (s) => (Math.round(s) === 0 ? 0 : Math.round(s));
      const load = async () => {
        const o = ctx.options;
        q(el, '.w-city').textContent = o.city.name;
        try {
          const d = await getWeather(o.city, o.units), c = d.current, [desc, kind] = WMO[c.weather_code] || ['—', 'cloud'];
          q(el, '.w-temp').textContent = `${r(c.temperature_2m)}°`;
          q(el, '.w-icon').innerHTML = W.weatherIcon(kind, c.is_day);
          q(el, '.w-desc').textContent = desc;
          q(el, '.w-hl').textContent = `↑ ${r(d.daily.temperature_2m_max[0])}°   ↓ ${r(d.daily.temperature_2m_min[0])}°`;
          q(el, '.w-feels').textContent = `Ощущается как ${r(c.apparent_temperature)}°`;
          q(el, '.w-foot').textContent = 'Обновлено ' + new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
          q(el, '.w-fc').innerHTML = d.daily.time.slice(1, 6).map((t, i) => {
            const day = new Date(t + 'T12:00').toLocaleDateString('ru', { weekday: 'short' });
            const k = (WMO[d.daily.weather_code[i + 1]] || [0, 'cloud'])[1];
            return `<div class="fc-row"><span>${day}</span>${W.weatherIcon(k)}<div class="fc-t">${r(d.daily.temperature_2m_max[i + 1])}°<span>${r(d.daily.temperature_2m_min[i + 1])}°</span></div></div>`;
          }).join('');
        } catch {
          q(el, '.w-desc').textContent = 'Нет сети'; q(el, '.w-foot').textContent = 'повтор через 15 мин';
        }
      };
      load();
      const t = setInterval(load, 15 * 60 * 1000);
      return { destroy: () => clearInterval(t) };
    },
  });

  /* ===================== МЕДИА ===================== */
  const APP_NAMES = { msedge: 'Microsoft Edge', chrome: 'Google Chrome', firefox: 'Firefox', spotify: 'Spotify', yandex: 'Яндекс', browser: 'Яндекс Браузер', opera: 'Opera', vlc: 'VLC', telegram: 'Telegram', zunemusic: 'Медиаплеер', microsoft: 'Медиаплеер', discord: 'Discord' };
  const appName = (id) => {
    if (!id) return '';
    const base = id.split('!')[0].split('\\').pop().replace(/\.exe$/i, '').toLowerCase();
    const hit = Object.keys(APP_NAMES).find((k) => base.includes(k));
    return hit ? APP_NAMES[hit] : base.replace(/^./, (c) => c.toUpperCase());
  };
  const PLAY = '<path d="M7 4v16l13-8z"/>', PAUSE = '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>';
  W.define('media', {
    name: 'Сейчас играет', icon: '🎵', desc: 'Музыка и видео Windows, управление',
    sizes: [[4, 2], [2, 2]],
    defaults: { showApp: true },
    options: [{ key: 'showApp', label: 'Показывать приложение', type: 'toggle' }],
    mount(el, ctx) {
      el.innerHTML = `<div class="m-top"><div class="m-cover"><svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg></div>
        <div class="m-info"><div class="m-title">Ничего не играет</div><div class="m-artist">Включите музыку или видео</div><div class="m-app"></div>
        <div class="m-ctrl"><button class="round-btn prev" title="Назад"><svg viewBox="0 0 24 24"><path d="M11 6 3 12l8 6zM21 6l-8 6 8 6z"/></svg></button>
        <button class="round-btn play" title="Пауза/воспроизведение"><svg viewBox="0 0 24 24">${PLAY}</svg></button>
        <button class="round-btn next" title="Вперёд"><svg viewBox="0 0 24 24"><path d="m13 6 8 6-8 6zM3 6l8 6-8 6z"/></svg></button></div></div></div>
        <div class="m-bar"><div class="m-fill"></div></div><div class="m-times"><span class="m-pos">0:00</span><span class="m-left">-0:00</span></div>`;
      const card = ctx.card, cov = q(el, '.m-cover'), ico = q(el, '.play svg');
      let m = { active: false }, at = 0;
      const off = bus.on('media', (d) => {
        if ('thumb' in d) { cov.style.backgroundImage = d.thumb ? `url("${d.thumb}")` : ''; cov.classList.toggle('has-img', !!d.thumb); }
        m = d; at = performance.now();
        card.classList.toggle('idle', !d.active);
        q(el, '.m-title').textContent = d.active ? (d.title || 'Без названия') : 'Ничего не играет';
        q(el, '.m-artist').textContent = d.active ? (d.artist || d.album || '') : 'Включите музыку или видео';
        q(el, '.m-app').textContent = d.active && ctx.options.showApp ? appName(d.app) : '';
        ico.innerHTML = d.status === 'Playing' ? PAUSE : PLAY;
        if (!d.active) { cov.style.backgroundImage = ''; cov.classList.remove('has-img'); }
      });
      const t = setInterval(() => {
        const fill = q(el, '.m-fill');
        if (!m.active || !m.dur) { fill.style.width = '0'; q(el, '.m-pos').textContent = '0:00'; q(el, '.m-left').textContent = '-0:00'; return; }
        let pos = m.pos + (m.status === 'Playing' ? (performance.now() - at) / 1000 : 0);
        pos = Math.min(pos, m.dur);
        fill.style.width = `${(pos / m.dur) * 100}%`;
        q(el, '.m-pos').textContent = fmtTime(pos); q(el, '.m-left').textContent = '-' + fmtTime(m.dur - pos);
      }, 250);
      q(el, '.play').onclick = () => {
        window.api.mediaCmd('toggle');
        if (m.active) { m = { ...m, status: m.status === 'Playing' ? 'Paused' : 'Playing' }; ico.innerHTML = m.status === 'Playing' ? PAUSE : PLAY; }
      };
      q(el, '.next').onclick = () => window.api.mediaCmd('next');
      q(el, '.prev').onclick = () => window.api.mediaCmd('prev');
      return { destroy() { off(); clearInterval(t); } };
    },
  });

  /* ===================== КАЛЕНДАРЬ ===================== */
  W.define('calendar', {
    name: 'Календарь', icon: '📅', desc: 'Месяц с листанием',
    sizes: [[2, 2]],
    defaults: { weekStart: 'mon' },
    options: [{ key: 'weekStart', label: 'Неделя начинается с', type: 'select', choices: [['mon', 'Понедельника'], ['sun', 'Воскресенья']] }],
    mount(el, ctx) {
      el.innerHTML = '<div class="cal-head"><button class="cal-title" title="К сегодняшнему дню"></button><div class="cal-nav"><button class="p">‹</button><button class="n">›</button></div></div><div class="cal-grid"></div>';
      let view = new Date(); view.setDate(1);
      let lastDay = '';
      const render = () => {
        const today = new Date(), y = view.getFullYear(), mo = view.getMonth(), mon = ctx.options.weekStart !== 'sun';
        lastDay = today.toDateString();
        q(el, '.cal-title').innerHTML = `<b>${view.toLocaleString('ru', { month: 'long' })}</b><span>${y}</span>`;
        const start = mon ? (new Date(y, mo, 1).getDay() + 6) % 7 : new Date(y, mo, 1).getDay();
        const names = mon ? ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] : ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
        let html = names.map((d) => `<div class="dow">${d}</div>`).join('');
        for (let i = 0; i < 42; i++) {
          const d = new Date(y, mo, 1 - start + i), cls = ['d'], wd = d.getDay();
          if (d.getMonth() !== mo) cls.push('out');
          if (wd === 0 || wd === 6) cls.push('we');
          if (d.toDateString() === today.toDateString()) cls.push('today');
          html += `<div class="${cls.join(' ')}"><span>${d.getDate()}</span></div>`;
        }
        q(el, '.cal-grid').innerHTML = html;
      };
      q(el, '.p').onclick = () => { view.setMonth(view.getMonth() - 1); render(); };
      q(el, '.n').onclick = () => { view.setMonth(view.getMonth() + 1); render(); };
      q(el, '.cal-title').onclick = () => { view = new Date(); view.setDate(1); render(); };
      render();
      const t = setInterval(() => { if (new Date().toDateString() !== lastDay) render(); }, 60000);
      return { update: render, destroy: () => clearInterval(t) };
    },
  });

  /* ===================== НАПОМИНАНИЯ ===================== */
  W.define('reminders', {
    name: 'Напоминания', icon: '✅', desc: 'Список дел с уведомлением по времени',
    sizes: [[2, 4], [2, 2], [4, 2], [4, 4]],
    defaults: { title: 'Напоминания' },
    options: [{ key: 'title', label: 'Заголовок', type: 'text' }],
    mount(el, ctx) {
      // список хранится локально (общий для рабочего стола и превью)
      const key = 'rem:' + ctx.id;
      if (!localStorage.getItem(key) && localStorage.getItem('reminders')) localStorage.setItem(key, localStorage.getItem('reminders'));
      const load = () => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } };
      let list = load();
      el.innerHTML = `<div class="r-head"><span class="r-label"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg><span class="r-t"></span></span><span class="r-count">0</span></div>
        <div class="r-empty">Голова свободна — дел нет.</div><ul class="r-list"></ul>
        <form class="r-form" hidden><input class="r-text" placeholder="Что сделать?" maxlength="120" autocomplete="off"><input class="r-time" type="time" title="Напомнить в"></form>
        <button class="r-add" title="Добавить">+</button>`;
      const save = () => { localStorage.setItem(key, JSON.stringify(list)); render(); };
      const render = () => {
        q(el, '.r-t').textContent = ctx.options.title || 'Напоминания';
        q(el, '.r-count').textContent = list.filter((r) => !r.done).length;
        q(el, '.r-empty').hidden = list.length > 0;
        const sorted = [...list].sort((a, b) => a.done - b.done || (a.time || '99').localeCompare(b.time || '99'));
        q(el, '.r-list').innerHTML = sorted.map((r) => `<li data-id="${r.id}" class="${r.done ? 'done' : ''}"><button class="chk" title="Готово"></button>
          <div class="txt">${esc(r.text)}${r.time ? `<span class="tm">⏰ ${r.time}</span>` : ''}</div><button class="del" title="Удалить">×</button></li>`).join('');
      };
      q(el, '.r-list').addEventListener('click', (e) => {
        const li = e.target.closest('li'); if (!li) return;
        const r = list.find((x) => x.id === li.dataset.id);
        if (e.target.classList.contains('chk')) { r.done = !r.done; save(); }
        if (e.target.classList.contains('del')) { list = list.filter((x) => x !== r); save(); }
      });
      const form = q(el, '.r-form');
      const toggle = (show) => { form.hidden = !show; ctx.card.classList.toggle('adding', show); if (show) { q(el, '.r-text').value = ''; q(el, '.r-time').value = ''; q(el, '.r-text').focus(); } };
      q(el, '.r-add').onclick = () => toggle(form.hidden);
      form.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggle(false); });
      q(el, '.r-time').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); form.requestSubmit(); } });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = q(el, '.r-text').value.trim(); if (!text) return;
        list.push({ id: W.uid(), text, time: q(el, '.r-time').value || null, done: false, firedOn: null });
        save(); toggle(false);
      });
      const onStorage = (e) => { if (e.key === key) { list = load(); render(); } };
      window.addEventListener('storage', onStorage);
      // уведомления шлёт только рабочий стол, не превью
      const t = ctx.preview ? 0 : setInterval(() => {
        const now = new Date(), hm = now.toTimeString().slice(0, 5), day = now.toDateString();
        let changed = false;
        list.forEach((r) => {
          if (!r.done && r.time === hm && r.firedOn !== day) { r.firedOn = day; changed = true; new Notification(ctx.options.title || 'Напоминание', { body: r.text }); }
        });
        if (changed) localStorage.setItem(key, JSON.stringify(list));
      }, 15000);
      render();
      return { update: render, destroy() { clearInterval(t); window.removeEventListener('storage', onStorage); } };
    },
  });

  /* ===================== ФОТО ===================== */
  W.define('photos', {
    name: 'Фото', icon: '🖼️', desc: 'Слайд-шоу из ваших фотографий',
    sizes: [[4, 2], [2, 2], [4, 4], [2, 4]],
    defaults: { photos: [], interval: 12, fit: 'cover' },
    options: [
      { key: 'photos', label: 'Фотографии', type: 'photos' },
      { key: 'interval', label: 'Смена каждые', type: 'select', choices: [[5, '5 сек'], [12, '12 сек'], [30, '30 сек'], [60, '1 мин'], [300, '5 мин']] },
      { key: 'fit', label: 'Заполнение', type: 'select', choices: [['cover', 'Заполнить'], ['contain', 'Целиком']] },
    ],
    mount(el, ctx) {
      const o = ctx.options;
      el.style.setProperty('--fit', o.fit);
      if (!o.photos?.length) {
        el.innerHTML = `<div class="p-empty"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/></svg>
          <div>Ваши любимые моменты</div><button class="pill-btn">Выбрать фото</button></div>`;
        q(el, 'button').onclick = async () => { const r = await window.api.pickPhotos(); if (r?.length) ctx.save({ photos: r }); };
        return {};
      }
      el.innerHTML = `<div class="p-stage">${o.photos.map((s) => `<img src="${esc(s)}" alt="" draggable="false">`).join('')}</div>`;
      let idx = 0;
      const show = (i) => {
        const imgs = el.querySelectorAll('img'); if (!imgs.length) return;
        idx = (i + imgs.length) % imgs.length;
        imgs.forEach((im, k) => im.classList.toggle('on', k === idx));
      };
      el.querySelectorAll('img').forEach((im) => (im.onerror = () => im.remove()));
      q(el, '.p-stage').onclick = () => show(idx + 1);
      show(0);
      const t = setInterval(() => show(idx + 1), (+o.interval || 12) * 1000);
      return { destroy: () => clearInterval(t) };
    },
  });

  /* ===================== СИСТЕМА ===================== */
  const GB = 1024 ** 3;
  const barColor = (p) => (p >= 90 ? 'var(--accent)' : p >= 70 ? 'var(--warn)' : 'var(--ok)');
  W.define('system', {
    name: 'Система', icon: '📊', desc: 'Процессор, память, диск',
    sizes: [[2, 2], [4, 2]],
    defaults: { style: 'bars' },
    options: [{ key: 'style', label: 'Вид', type: 'select', choices: [['bars', 'Полоски'], ['rings', 'Кольца']] }],
    mount(el, ctx) {
      const rings = ctx.options.style === 'rings';
      el.innerHTML = rings
        ? '<h3>Система</h3><div class="s-rings">' + ['cpu', 'mem', 'disk'].map((k) => `<div class="s-ring"><div class="rg ${k}"><b>–</b></div>${{ cpu: 'CPU', mem: 'Память', disk: 'Диск' }[k]}</div>`).join('') + '</div><div class="s-foot"></div>'
        : `<h3>Система</h3><div class="s-row"><span>CPU</span><b class="v-cpu">–</b></div><div class="s-bar"><i class="b-cpu"></i></div>
           <div class="s-row"><span>Память</span><b class="v-mem">–</b></div><div class="s-bar"><i class="b-mem"></i></div>
           <div class="s-row"><span>Диск C:</span><b class="v-disk">–</b></div><div class="s-bar"><i class="b-disk"></i></div><div class="s-foot"></div>`;
      const set = (k, p, label) => {
        if (rings) { const r = q(el, '.rg.' + k); r.style.setProperty('--p', p); r.style.setProperty('--c', barColor(p)); r.querySelector('b').textContent = p + '%'; }
        else { const b = q(el, '.b-' + k); b.style.width = p + '%'; b.style.background = barColor(p); q(el, '.v-' + k).textContent = label; }
      };
      const off = bus.on('sys', (s) => {
        set('cpu', s.cpu, s.cpu + '%');
        const used = s.mem.total - s.mem.free;
        set('mem', Math.round((used / s.mem.total) * 100), `${(used / GB).toFixed(1)} / ${(s.mem.total / GB).toFixed(0)} ГБ`);
        if (s.disk) set('disk', Math.round(((s.disk.total - s.disk.free) / s.disk.total) * 100), `свободно ${(s.disk.free / GB).toFixed(0)} ГБ`);
        const up = s.uptime, d = Math.floor(up / 86400), h = Math.floor(up / 3600) % 24, m = Math.floor(up / 60) % 60;
        q(el, '.s-foot').textContent = `Без перезагрузки: ${d ? d + ' д ' : ''}${h} ч ${m} мин`;
      });
      return { destroy: off };
    },
  });
})();
