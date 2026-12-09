'use strict';
/* Базовые виджеты: батареи, часы, погода, медиа, календарь, напоминания, фото, система.
   Каждый mount(el, ctx) рисует в el и возвращает { destroy, update? }.
   details(el, ctx) — необязательная панель подробностей, раскрывается по клику на рабочем столе. */
(() => {
  const { esc, fmtTime, bus, L } = W;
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

  // Площадной график на canvas: series = [{ data: [числа], color, fill }], max — верх шкалы, n — сколько точек влезает
  W.spark = (cv, series, max, n) => {
    const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    if (!r.width) return;
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    g.strokeStyle = 'rgba(127,127,127,.18)'; g.lineWidth = 1;
    for (const k of [0.5]) { g.beginPath(); g.moveTo(0, Math.round(r.height * k) + 0.5); g.lineTo(r.width, Math.round(r.height * k) + 0.5); g.stroke(); }
    for (const { data, color, fill } of series) {
      if (!data.length) continue;
      const x = (i) => ((n - data.length + i) / (n - 1)) * r.width, y = (v) => r.height - 1 - (Math.min(v, max) / max) * (r.height - 4);
      g.beginPath(); data.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))));
      g.strokeStyle = color; g.lineWidth = 1.8; g.lineJoin = 'round'; g.stroke();
      if (fill) {
        g.lineTo(x(data.length - 1), r.height); g.lineTo(x(0), r.height); g.closePath();
        const gr = g.createLinearGradient(0, 0, 0, r.height); gr.addColorStop(0, color); gr.addColorStop(1, 'transparent');
        g.globalAlpha = 0.28; g.fillStyle = gr; g.fill(); g.globalAlpha = 1;
      }
    }
  };
  W.cssVar = (el, name, fb) => getComputedStyle(el).getPropertyValue(name).trim() || fb;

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
    name: L('Батареи', 'Batteries'), icon: '🔋', desc: L('Заряд ПК и Bluetooth-устройств', 'PC and Bluetooth device charge'),
    sizes: [[4, 2], [2, 2]],
    defaults: { showPc: true, max: 3 },
    options: [
      { key: 'showPc', label: L('Показывать этот ПК', 'Show this PC'), type: 'toggle' },
      { key: 'max', label: L('Устройств Bluetooth', 'Bluetooth devices'), type: 'select', choices: [[1, '1'], [2, '2'], [3, '3'], [4, '4']] },
    ],
    mount(el, ctx) {
      el.innerHTML = `<h3>${L('Батареи', 'Batteries')}</h3><div class="bat-row"></div>`;
      const row = q(el, '.bat-row');
      let pc = null, bt = null, bat = null;
      const color = (p) => (p <= 20 ? 'var(--warn)' : 'var(--accent)');
      const item = ({ icon, name, level, sub, charging }) => `<div class="bat" title="${esc(name)}">
        <div class="ring" style="--p:${level};--c:${color(level)}">${W.ICONS[icon]}${charging ? BOLT : ''}</div>
        <div class="bat-name">${esc(name)}</div><div class="bat-pct">${level}%</div><div class="bat-sub">${esc(sub || '')}</div></div>`;
      const render = () => {
        const o = ctx.options, out = [], me = L('Этот ПК', 'This PC');
        if (o.showPc && pc) {
          if (pc.charging && pc.level === 1 && pc.chargingTime === 0) {
            out.push(`<div class="bat"><div class="ring" style="--p:100;--c:var(--ok)">${W.ICONS.plug}</div><div class="bat-name">${me}</div><div class="bat-pct">${L('Сеть', 'AC')}</div><div class="bat-sub">${L('от розетки', 'plugged in')}</div></div>`);
          } else {
            let sub = pc.charging ? L('Заряжается', 'Charging') : '';
            if (!pc.charging && isFinite(pc.dischargingTime)) sub = `≈ ${fmtTime(pc.dischargingTime).replace(/:\d\d$/, '')} ${L('ч', 'h')}`;
            out.push(item({ icon: 'laptop', name: me, level: Math.round(pc.level * 100), sub, charging: pc.charging }));
          }
        }
        const max = ctx.w <= 2 ? Math.min(+o.max, 3) : +o.max;
        (bt || []).slice(0, max).forEach((d) => out.push(item({ icon: guessIcon(d.name), name: d.name, level: d.level })));
        if (bt === null) out.push(`<div class="empty-hint">${L('Ищу Bluetooth-устройства…', 'Looking for Bluetooth devices…')}</div>`);
        else if (!bt.length) out.push(`<div class="empty-hint">${L('Нет Bluetooth-устройств с батареей', 'No Bluetooth devices with a battery')}</div>`);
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
    name: L('Часы', 'Clock'), icon: '🕒', desc: L('Аналоговые или цифровые', 'Analog or digital'),
    sizes: [[2, 2], [3, 3], [4, 2]],
    defaults: { style: 'analog', seconds: true, sweep: 'smooth', h24: true, date: true },
    options: [
      { key: 'style', label: L('Вид', 'Style'), type: 'select', choices: [['analog', L('Аналоговые', 'Analog')], ['minimal', L('Аналоговые без цифр', 'Analog, no numbers')], ['digital', L('Цифровые', 'Digital')]] },
      { key: 'seconds', label: L('Секунды', 'Seconds'), type: 'toggle' },
      { key: 'sweep', label: L('Секундная стрелка', 'Second hand'), type: 'select', choices: [['smooth', L('Плавная', 'Smooth')], ['tick', L('По делениям', 'Ticking')]], when: (o) => o.style !== 'digital' && o.seconds },
      { key: 'h24', label: L('24-часовой формат', '24-hour time'), type: 'toggle', when: (o) => o.style === 'digital' },
      { key: 'date', label: L('Дата', 'Date'), type: 'toggle', when: (o) => o.style === 'digital' },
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
          d.textContent = o.date ? n.toLocaleDateString(W.locale, { weekday: 'long', day: 'numeric', month: 'long' }) : '';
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
    0: [L('Ясно', 'Clear'), 'sun'], 1: [L('Преимущественно ясно', 'Mostly clear'), 'sun'], 2: [L('Переменная облачность', 'Partly cloudy'), 'partly'], 3: [L('Пасмурно', 'Overcast'), 'cloud'],
    45: [L('Туман', 'Fog'), 'fog'], 48: [L('Изморозь', 'Rime fog'), 'fog'], 51: [L('Лёгкая морось', 'Light drizzle'), 'rain'], 53: [L('Морось', 'Drizzle'), 'rain'], 55: [L('Сильная морось', 'Heavy drizzle'), 'rain'],
    56: [L('Ледяная морось', 'Freezing drizzle'), 'rain'], 57: [L('Ледяная морось', 'Freezing drizzle'), 'rain'], 61: [L('Небольшой дождь', 'Light rain'), 'rain'], 63: [L('Дождь', 'Rain'), 'rain'], 65: [L('Ливень', 'Heavy rain'), 'rain'],
    66: [L('Ледяной дождь', 'Freezing rain'), 'rain'], 67: [L('Ледяной дождь', 'Freezing rain'), 'rain'], 71: [L('Небольшой снег', 'Light snow'), 'snow'], 73: [L('Снег', 'Snow'), 'snow'], 75: [L('Сильный снег', 'Heavy snow'), 'snow'],
    77: [L('Снежная крупа', 'Snow grains'), 'snow'], 80: [L('Ливневый дождь', 'Rain showers'), 'rain'], 81: [L('Ливни', 'Showers'), 'rain'], 82: [L('Сильные ливни', 'Violent showers'), 'rain'], 85: [L('Снегопад', 'Snow showers'), 'snow'],
    86: [L('Сильный снегопад', 'Heavy snow showers'), 'snow'], 95: [L('Гроза', 'Thunderstorm'), 'storm'], 96: [L('Гроза с градом', 'Thunderstorm with hail'), 'storm'], 99: [L('Гроза с градом', 'Thunderstorm with hail'), 'storm'],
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
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}` +
      '&current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m' +
      '&hourly=temperature_2m,weather_code,is_day,precipitation_probability' +
      '&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,sunrise,sunset' +
      `&timezone=auto&forecast_days=8${units === 'f' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : '&wind_speed_unit=ms'}`;
    const d = await (await fetch(u)).json();
    weatherCache.set(k, { t: Date.now(), d });
    return d;
  }
  // для островка: та же загрузка и тот же кэш, что у виджета «Погода»
  W.getWeather = getWeather;
  W.weatherKind = (code) => WMO[code] || ['—', 'cloud'];   // → [описание, значок]
  const deg = (s) => (Math.round(s) === 0 ? 0 : Math.round(s));

  // «Живая» погода: снег, дождь, гроза, блик солнца, звёзды ясной ночью, туман — внутри карточки, за текстом.
  // Сила — по коду погоды (небольшой снег реже сильного). Кадров немного: окно на рабочем столе перерисовывается целиком.
  const FX = {
    71: ['snow', 22], 73: ['snow', 40], 75: ['snow', 65], 77: ['snow', 26], 85: ['snow', 36], 86: ['snow', 65],
    51: ['rain', 22], 53: ['rain', 30], 55: ['rain', 40], 56: ['rain', 28], 57: ['rain', 40], 61: ['rain', 34], 63: ['rain', 58],
    65: ['rain', 95], 66: ['rain', 40], 67: ['rain', 60], 80: ['rain', 45], 81: ['rain', 70], 82: ['rain', 100],
    95: ['storm', 80], 96: ['storm', 90], 99: ['storm', 100], 45: ['fog', 1], 48: ['fog', 1],
  };
  W.weatherFxMode = (code, day) => {
    if (FX[code]) return { kind: FX[code][0], n: FX[code][1] };
    if (code <= 1) return day ? { kind: 'sun', n: 1 } : { kind: 'stars', n: 18 };
    if (code === 2) return day ? { kind: 'sun', n: 0.55 } : { kind: 'stars', n: 9 };
    return null;
  };
  function weatherFx(card) {
    const cv = document.createElement('canvas');
    cv.className = 'w-fx';
    const content = card.querySelector(':scope > .content');
    if (content) card.insertBefore(cv, content); else card.prepend(cv);
    let mode = null, parts = [], raf = 0, last = 0, flash = 0, nextFlash = 0, light = true, colAt = 0;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const set = (m) => {
      mode = W.motion === false ? null : m; parts = [];
      cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
    };
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (!mode) return;
      const step = mode.kind === 'snow' || mode.kind === 'rain' || mode.kind === 'storm' ? 42 : 90;   // ~24 и ~11 кадров/с
      if (now - last < step) return;
      last = now;
      const r = card.getBoundingClientRect(), dpr = devicePixelRatio || 1, Wd = r.width, H = r.height;
      if (!Wd) return;
      if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Wd * dpr; cv.height = H * dpr; }
      const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wd, H);
      // светлая тема: белые снежинки не видны — рисуем их голубовато-серыми
      if (now - colAt > 2000) {
        colAt = now;
        const tc = getComputedStyle(card).getPropertyValue('--text').trim().match(/[\da-f]{2}/gi);
        light = !tc || tc.slice(0, 3).reduce((s, h) => s + parseInt(h, 16), 0) > 380;
      }
      const ink = light ? '255,255,255' : '110,135,175';
      const k = mode.kind, t = now / 1000;
      if (k === 'snow') {
        while (parts.length < mode.n) parts.push({ x: rnd(0, Wd), y: parts.done ? rnd(-20, -4) : rnd(0, H), r: rnd(0.7, 2.1), vy: rnd(0.35, 0.9), ph: rnd(0, 6), a: rnd(0.35, 0.8) });
        parts.done = true;
        for (const p of parts) {
          p.y += p.vy * (0.7 + p.r * 0.35); p.x += Math.sin(t * 0.9 + p.ph) * 0.35;
          if (p.y > H + 4) { p.y = rnd(-12, -4); p.x = rnd(0, Wd); }
          g.fillStyle = `rgba(${ink},${p.a})`; g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
        }
      } else if (k === 'rain' || k === 'storm') {
        while (parts.length < mode.n) parts.push({ x: rnd(0, Wd * 1.2), y: parts.length && parts.done ? rnd(-40, -5) : rnd(0, H), l: rnd(7, 15), v: rnd(9, 14), a: rnd(0.18, 0.42) });
        parts.done = true;
        g.lineCap = 'round'; g.lineWidth = 1.1;
        for (const p of parts) {
          p.y += p.v; p.x -= p.v * 0.16;
          if (p.y > H + 10) { p.y = rnd(-30, -5); p.x = rnd(0, Wd * 1.2); }
          g.strokeStyle = `rgba(${light ? '200,225,255' : '90,130,190'},${p.a})`;
          g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + p.l * 0.16, p.y - p.l); g.stroke();
        }
        if (k === 'storm') {   // вспышка молнии раз в 7–15 с
          if (!nextFlash) nextFlash = now + rnd(3000, 8000);
          if (now > nextFlash) { flash = 1; nextFlash = now + rnd(7000, 15000); }
          if (flash > 0.02) { g.fillStyle = `rgba(255,255,255,${flash * 0.22})`; g.fillRect(0, 0, Wd, H); flash *= 0.72; }
        }
      } else if (k === 'sun') {
        // мягкий тёплый блик вокруг значка солнца: «дышит», лучи медленно поворачиваются, изредка по карточке проходит отсвет
        const ic = card.querySelector('.w-icon svg'), ir = ic?.getBoundingClientRect();
        const cx = ir ? ir.left - r.left + ir.width * 0.42 : Wd * 0.8, cy = ir ? ir.top - r.top + ir.height * 0.4 : H * 0.25;
        const s = mode.n, R = Math.max(Wd, H) * 0.75;
        const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R);
        glow.addColorStop(0, `rgba(255,214,120,${(0.2 + 0.05 * Math.sin(t * 0.8)) * s})`); glow.addColorStop(0.35, `rgba(255,190,90,${0.07 * s})`); glow.addColorStop(1, 'rgba(255,190,90,0)');
        g.fillStyle = glow; g.fillRect(0, 0, Wd, H);
        g.save(); g.translate(cx, cy); g.rotate(t * 0.05);
        for (let i = 0; i < 7; i++) {
          g.rotate((Math.PI * 2) / 7);
          const ray = g.createLinearGradient(0, 0, R, 0);
          ray.addColorStop(0, `rgba(255,226,150,${0.09 * s})`); ray.addColorStop(1, 'rgba(255,226,150,0)');
          g.fillStyle = ray; g.beginPath(); g.moveTo(0, 0); g.lineTo(R, -R * 0.06); g.lineTo(R, R * 0.06); g.closePath(); g.fill();
        }
        g.restore();
        const sw = (t % 11) / 2.2;   // отсвет: 2,2 с из каждых 11
        if (sw < 1) {
          const x = -Wd * 0.4 + sw * Wd * 1.8, band = g.createLinearGradient(x - 60, 0, x + 60, H * 0.3);
          band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, `rgba(255,255,255,${0.07 * s})`); band.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = band; g.fillRect(0, 0, Wd, H);
        }
      } else if (k === 'stars') {
        while (parts.length < mode.n) parts.push({ x: rnd(0, Wd), y: rnd(0, H * 0.65), r: rnd(0.5, 1.3), ph: rnd(0, 6), sp: rnd(0.6, 1.6) });
        for (const p of parts) {
          g.fillStyle = `rgba(${ink},${0.15 + 0.5 * (0.5 + 0.5 * Math.sin(t * p.sp + p.ph))})`;
          g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
        }
      } else if (k === 'fog') {
        while (parts.length < 4) parts.push({ y: rnd(0.25, 0.95), w: rnd(0.6, 1.1), sp: rnd(0.008, 0.02), ph: rnd(0, 1), a: rnd(0.06, 0.11) });
        for (const p of parts) {
          const x = (((t * p.sp + p.ph) % 1) * 1.6 - 0.3) * Wd, rw = Wd * p.w, gr = g.createRadialGradient(x, p.y * H, 0, x, p.y * H, rw);
          gr.addColorStop(0, `rgba(${ink},${p.a})`); gr.addColorStop(1, `rgba(${ink},0)`);
          g.fillStyle = gr; g.fillRect(0, 0, Wd, H);
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return { set, destroy() { cancelAnimationFrame(raf); cv.remove(); } };
  }
  const dayName = (iso, style = 'short') => new Date(iso + 'T12:00').toLocaleDateString(W.locale, { weekday: style });
  W.define('weather', {
    name: L('Погода', 'Weather'), icon: '⛅', desc: L('Сейчас и прогноз (Open-Meteo)', 'Now and forecast (Open-Meteo)'),
    sizes: [[2, 2], [4, 2]],
    defaults: { city: { name: L('Москва', 'London'), lat: W.lang === 'en' ? 51.5072 : 55.7558, lon: W.lang === 'en' ? -0.1276 : 37.6173 }, units: 'c', fx: true },
    options: [
      { key: 'city', label: L('Город', 'City'), type: 'city' },
      { key: 'units', label: L('Единицы', 'Units'), type: 'select', choices: [['c', '°C'], ['f', '°F']] },
      { key: 'fx', label: L('Живая погода: снег, дождь, солнце', 'Live weather: snow, rain, sun'), type: 'toggle' },
    ],
    mount(el, ctx) {
      el.innerHTML = `<div class="w-now"><div class="w-city"></div><div class="w-main"><div class="w-temp">--°</div><div class="w-icon"></div></div>
        <div class="w-desc">${L('Загрузка…', 'Loading…')}</div><div class="w-hl"></div><div class="w-feels"></div><div class="w-foot"></div></div><div class="w-fc"></div>`;
      const fx = ctx.options.fx !== false && !ctx.preview && ctx.card ? weatherFx(ctx.card) : null;
      if (fx) ctx.card.__fx = fx;   // для отладки: ctx.card.__fx.set({ kind: 'rain', n: 60 })
      const load = async () => {
        const o = ctx.options;
        q(el, '.w-city').textContent = o.city.name;
        try {
          const d = await getWeather(o.city, o.units), c = d.current, [desc, kind] = WMO[c.weather_code] || ['—', 'cloud'];
          q(el, '.w-temp').textContent = `${deg(c.temperature_2m)}°`;
          q(el, '.w-icon').innerHTML = W.weatherIcon(kind, c.is_day);
          fx?.set(W.weatherFxMode(c.weather_code, c.is_day));
          q(el, '.w-desc').textContent = desc;
          q(el, '.w-hl').textContent = `↑ ${deg(d.daily.temperature_2m_max[0])}°   ↓ ${deg(d.daily.temperature_2m_min[0])}°`;
          q(el, '.w-feels').textContent = `${L('Ощущается как', 'Feels like')} ${deg(c.apparent_temperature)}°`;
          q(el, '.w-foot').textContent = L('Обновлено ', 'Updated ') + new Date().toLocaleTimeString(W.locale, { hour: '2-digit', minute: '2-digit' });
          q(el, '.w-fc').innerHTML = d.daily.time.slice(1, 6).map((t, i) => {
            const k = (WMO[d.daily.weather_code[i + 1]] || [0, 'cloud'])[1];
            return `<div class="fc-row"><span>${dayName(t)}</span>${W.weatherIcon(k)}<div class="fc-t">${deg(d.daily.temperature_2m_max[i + 1])}°<span>${deg(d.daily.temperature_2m_min[i + 1])}°</span></div></div>`;
          }).join('');
        } catch {
          q(el, '.w-desc').textContent = L('Нет сети', 'Offline'); q(el, '.w-foot').textContent = L('повтор через 15 мин', 'retry in 15 min');
        }
      };
      load();
      const t = setInterval(load, 15 * 60 * 1000);
      return { destroy: () => { clearInterval(t); fx?.destroy(); } };
    },
    // подробно: по часам на сутки и на неделю
    detailsSize: [4, 4],
    details(el, ctx) {
      el.innerHTML = `<div class="empty-hint">${L('Загрузка…', 'Loading…')}</div>`;
      const o = ctx.options;
      getWeather(o.city, o.units).then((d) => {
        const c = d.current, [desc, kind] = WMO[c.weather_code] || ['—', 'cloud'], dl = d.daily;
        const hm = (iso) => iso.slice(11, 16);
        const wind = o.units === 'f' ? L('миль/ч', 'mph') : L('м/с', 'm/s');
        // по часам: от текущего часа на 24 часа вперёд
        const from = Math.max(0, d.hourly.time.findIndex((t) => t.slice(0, 13) === c.time.slice(0, 13)));
        const hours = d.hourly.time.slice(from, from + 24).map((t, i) => {
          const k = from + i, p = d.hourly.precipitation_probability?.[k];
          return `<div class="wh"><span>${i ? t.slice(11, 13) : L('Сейчас', 'Now')}</span>${W.weatherIcon((WMO[d.hourly.weather_code[k]] || [0, 'cloud'])[1], d.hourly.is_day[k])}
            <b>${deg(d.hourly.temperature_2m[k])}°</b><i>${p >= 20 ? p + '%' : ''}</i></div>`;
        }).join('');
        // неделя: полоска диапазона температур на общей шкале, как в iOS
        const days = dl.time.slice(0, 7), lo = Math.min(...dl.temperature_2m_min.slice(0, 7)), hi = Math.max(...dl.temperature_2m_max.slice(0, 7)), span = hi - lo || 1;
        const rows = days.map((t, i) => {
          const a = ((dl.temperature_2m_min[i] - lo) / span) * 100, b = ((dl.temperature_2m_max[i] - lo) / span) * 100, p = dl.precipitation_probability_max?.[i];
          return `<div class="wdd"><span class="n">${i ? dayName(t) : L('Сегодня', 'Today')}</span><span class="ic">${W.weatherIcon((WMO[dl.weather_code[i]] || [0, 'cloud'])[1])}<i>${p >= 20 ? p + '%' : ''}</i></span>
            <span class="lo">${deg(dl.temperature_2m_min[i])}°</span><span class="rng"><i style="left:${a}%;right:${100 - b}%"></i></span><span class="hi">${deg(dl.temperature_2m_max[i])}°</span></div>`;
        }).join('');
        el.innerHTML = `<div class="wd-head"><div class="wd-now"><div class="wd-city">${esc(o.city.name)}</div><div class="wd-temp">${deg(c.temperature_2m)}°</div>
            <div class="wd-desc">${esc(desc)}</div><div class="wd-sub">${L('Ощущается как', 'Feels like')} ${deg(c.apparent_temperature)}°</div></div>
          <div class="wd-icon">${W.weatherIcon(kind, c.is_day)}</div>
          <div class="wd-facts"><div><span>${L('Влажность', 'Humidity')}</span><b>${c.relative_humidity_2m ?? '–'}%</b></div><div><span>${L('Ветер', 'Wind')}</span><b>${Math.round(c.wind_speed_10m ?? 0)} ${wind}</b></div>
            <div><span>${L('Восход', 'Sunrise')}</span><b>${hm(dl.sunrise[0])}</b></div><div><span>${L('Закат', 'Sunset')}</span><b>${hm(dl.sunset[0])}</b></div></div></div>
          <div class="wd-sec">${L('По часам', 'Hourly')}</div><div class="wd-hours">${hours}</div>
          <div class="wd-sec">${L('7 дней', '7 days')}</div><div class="wd-days">${rows}</div>`;
        // колесо мыши листает часы вбок
        const hs = q(el, '.wd-hours');
        hs.addEventListener('wheel', (e) => { hs.scrollLeft += e.deltaY; e.preventDefault(); }, { passive: false });
      }).catch(() => { el.innerHTML = `<div class="empty-hint">${L('Нет сети — прогноз недоступен', 'Offline — forecast unavailable')}</div>`; });
      return {};
    },
  });

  /* ===================== МЕДИА ===================== */
  const APP_NAMES = { msedge: 'Microsoft Edge', chrome: 'Google Chrome', firefox: 'Firefox', spotify: 'Spotify', yandex: L('Яндекс', 'Yandex'), browser: L('Яндекс Браузер', 'Yandex Browser'), opera: 'Opera', vlc: 'VLC', telegram: 'Telegram', zunemusic: L('Медиаплеер', 'Media Player'), microsoft: L('Медиаплеер', 'Media Player'), discord: 'Discord' };
  const appName = (id) => {
    if (!id) return '';
    const base = id.split('!')[0].split('\\').pop().replace(/\.exe$/i, '').toLowerCase();
    const hit = Object.keys(APP_NAMES).find((k) => base.includes(k));
    return hit ? APP_NAMES[hit] : base.replace(/^./, (c) => c.toUpperCase());
  };
  const PLAY = '<path d="M7 4v16l13-8z"/>', PAUSE = '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>';
  W.define('media', {
    name: L('Сейчас играет', 'Now playing'), icon: '🎵', desc: L('Музыка и видео Windows, управление', 'Windows music and video, with controls'),
    sizes: [[4, 2], [2, 2]],
    defaults: { showApp: true },
    options: [{ key: 'showApp', label: L('Показывать приложение', 'Show app name'), type: 'toggle' }],
    mount(el, ctx) {
      const NONE = L('Ничего не играет', 'Nothing playing'), HINT = L('Включите музыку или видео', 'Play some music or a video');
      el.innerHTML = `<div class="m-top"><div class="m-cover"><svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg></div>
        <div class="m-info"><div class="m-title">${NONE}</div><div class="m-artist">${HINT}</div><div class="m-app"></div>
        <div class="m-ctrl"><button class="round-btn prev" title="${L('Назад', 'Previous')}"><svg viewBox="0 0 24 24"><path d="M11 6 3 12l8 6zM21 6l-8 6 8 6z"/></svg></button>
        <button class="round-btn play" title="${L('Пауза/воспроизведение', 'Play/pause')}"><svg viewBox="0 0 24 24">${PLAY}</svg></button>
        <button class="round-btn next" title="${L('Вперёд', 'Next')}"><svg viewBox="0 0 24 24"><path d="m13 6 8 6-8 6zM3 6l8 6-8 6z"/></svg></button></div></div></div>
        <div class="m-bar"><div class="m-fill"></div></div><div class="m-times"><span class="m-pos">0:00</span><span class="m-left">-0:00</span></div>`;
      const card = ctx.card, cov = q(el, '.m-cover'), ico = q(el, '.play svg');
      let m = { active: false }, at = 0;
      const off = bus.on('media', (d) => {
        if ('thumb' in d) { cov.style.backgroundImage = d.thumb ? `url("${d.thumb}")` : ''; cov.classList.toggle('has-img', !!d.thumb); }
        m = d; at = performance.now();
        card.classList.toggle('idle', !d.active);
        q(el, '.m-title').textContent = d.active ? (d.title || L('Без названия', 'Untitled')) : NONE;
        q(el, '.m-artist').textContent = d.active ? (d.artist || d.album || '') : HINT;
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
  // точки в дни событий (свои + из виджетов «События»), список ближайших (4×2) и панель дня по клику
  const DAY_MS = 86400000;
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const calPicked = new Map();   // id виджета → день, по которому кликнули (панель откроется на нём)
  const calStart = (view, mon) => { const y = view.getFullYear(), mo = view.getMonth(), f = new Date(y, mo, 1).getDay(); return new Date(y, mo, 1 - (mon ? (f + 6) % 7 : f)); };
  // сетка месяца: 7 названий дней + 42 дня; byDay — события по дням (точки), sel — выбранный день
  function calGrid(view, mon, byDay, sel) {
    const today = new Date().toDateString(), mo = view.getMonth(), start = calStart(view, mon);
    // названия дней недели из локали: 2024-01-01 — понедельник
    const dow = (i) => new Date(2024, 0, 1 + i).toLocaleDateString(W.locale, { weekday: 'short' }).slice(0, 2).replace(/^./, (c) => c.toUpperCase());
    let html = (mon ? [0, 1, 2, 3, 4, 5, 6] : [6, 0, 1, 2, 3, 4, 5]).map((i) => `<div class="dow">${dow(i)}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const key = d.toDateString(), cls = ['d'], wd = d.getDay(), evs = byDay.get(key);
      if (d.getMonth() !== mo) cls.push('out');
      if (wd === 0 || wd === 6) cls.push('we');
      if (key === today) cls.push('today');
      if (sel && key === sel.toDateString()) cls.push('sel');
      let dots = '';
      if (evs?.length) {
        cls.push('has-ev');
        const colors = [...new Set(evs.map((e) => e.color || 'var(--accent)'))].slice(0, 3);
        dots = `<em>${colors.map((c) => `<i style="--c:${c}"></i>`).join('')}</em>`;
      }
      const title = evs?.length ? ` title="${esc(evs.slice(0, 6).map((e) => (e.allDay ? '' : W.eventTime(e.start) + ' ') + (e.title || '')).join('\n'))}"` : '';
      html += `<div class="${cls.join(' ')}" data-d="${ymd(d)}"${title}><span>${d.getDate()}${dots}</span></div>`;
    }
    return html;
  }
  const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  // события календаря: все источники (свои + «События») или только свои
  const calLoad = (ctx, from, to, force) => {
    const o = ctx.options;
    W.eventSource(ctx.id, o.events === 'off' ? null : o);
    if (o.events === 'off') return Promise.resolve({ list: [], errors: [] });
    return W.eventsBetween(from, to, o.events === 'own' ? [ctx.id] : null, force);
  };
  const calTitle = (view) => `<b>${view.toLocaleString(W.locale, { month: 'long' })}</b><span>${view.getFullYear()}</span>`;
  const calHead = () => `<div class="cal-head"><button class="cal-title" title="${L('К сегодняшнему дню', 'Go to today')}"></button><div class="cal-nav"><button class="p" title="${L('Предыдущий месяц', 'Previous month')}">‹</button><button class="n" title="${L('Следующий месяц', 'Next month')}">›</button></div></div>`;

  W.define('calendar', {
    name: L('Календарь', 'Calendar'), icon: '📅', desc: L('Месяц с событиями; по клику — дела на день', 'Month with your events; click for the day'),
    sizes: [[2, 2], [4, 2]],
    detailsSize: [4, 3],
    defaults: { weekStart: W.lang === 'en' ? 'sun' : 'mon', events: 'all', items: [], feeds: [] },
    options: [
      { key: 'weekStart', label: L('Неделя начинается с', 'Week starts on'), type: 'select', choices: [['mon', L('Понедельника', 'Monday')], ['sun', L('Воскресенья', 'Sunday')]] },
      { key: 'events', label: L('События в календаре', 'Events in the calendar'), type: 'select', choices: [['all', L('Все: свои и из виджетов «События»', 'All: own and from Events widgets')], ['own', L('Только добавленные здесь', 'Only the ones added here')], ['off', L('Не показывать', 'Hide')]] },
      { key: 'items', label: L('Свои события', 'Your events'), type: 'events' },
      { key: 'feeds', label: L('Календари по ссылке (ICS)', 'Calendars by link (ICS)'), type: 'feeds' },
    ],
    mount(el, ctx) {
      el.innerHTML = `<div class="cal-month">${calHead()}<div class="cal-grid"></div></div><div class="cal-side"><div class="cal-st">${L('Ближайшие', 'Coming up')}</div><div class="cal-list"></div></div>`;
      let view = new Date(); view.setDate(1);
      let lastDay = '', byDay = new Map(), soon = [], token = 0;
      const mon = () => ctx.options.weekStart !== 'sun';
      const render = () => {
        lastDay = new Date().toDateString();
        q(el, '.cal-title').innerHTML = calTitle(view);
        q(el, '.cal-grid').innerHTML = calGrid(view, mon(), byDay);
        if (ctx.w >= 4) {
          const now = new Date();
          q(el, '.cal-list').innerHTML = soon.length ? W.eventRowsHTML(soon.filter((e) => W.isUpcoming(e, now)), { now, max: 12 })
            : `<div class="ev-empty">${ctx.options.events === 'off' ? L('События скрыты в настройках', 'Events are hidden in settings') : L('На неделе ничего нет', 'Nothing this week')}</div>`;
        }
      };
      const load = async (force) => {
        const my = ++token, t0 = new Date(); t0.setHours(0, 0, 0, 0);
        const from = calStart(view, mon()), to = new Date(+from + 42 * DAY_MS), wk = new Date(+t0 + 7 * DAY_MS);
        const r = await calLoad(ctx, new Date(Math.min(from, t0)), new Date(Math.max(to, wk)), force);
        if (my !== token) return;
        byDay = W.eventsByDay(r.list);
        soon = r.list.filter((e) => e.start < wk);
        render();
      };
      const go = (dm) => { if (dm) view.setMonth(view.getMonth() + dm); else { view = new Date(); view.setDate(1); } render(); load(); };
      q(el, '.p').onclick = () => go(-1);
      q(el, '.n').onclick = () => go(1);
      q(el, '.cal-title').onclick = () => go(0);
      // клик по дню: панель подробностей откроется на нём (сам клик дальше обрабатывает карточка)
      q(el, '.cal-grid').addEventListener('click', (e) => { const d = e.target.closest('.d'); if (d) calPicked.set(ctx.id, d.dataset.d); });
      const off = bus.on('events-changed', () => load());
      render(); load();
      const t = setInterval(() => { if (new Date().toDateString() !== lastDay) load(); else if (ctx.w >= 4) render(); }, 60000);
      const reload = setInterval(() => load(true), 15 * 60 * 1000);
      return { update: () => load(), destroy: () => { clearInterval(t); clearInterval(reload); off(); W.eventSource(ctx.id, null); } };
    },
    details(el, ctx) {
      let sel = calPicked.has(ctx.id) ? parseYmd(calPicked.get(ctx.id)) : new Date();
      calPicked.delete(ctx.id);
      sel.setHours(0, 0, 0, 0);
      let view = new Date(sel); view.setDate(1);
      let byDay = new Map(), token = 0;
      el.innerHTML = `<div class="cd-month">${calHead()}<div class="cal-grid"></div></div>
        <div class="cd-day"><div class="cd-h"><b class="cd-t"></b><span class="cd-s"></span></div><div class="cd-list"></div>
          <form class="cd-add"><input class="cd-name" maxlength="120" placeholder="${L('Новое событие', 'New event')}" /><input class="cd-time" type="time" title="${L('Время (можно не указывать)', 'Time (optional)')}" /><button type="submit" title="${L('Добавить', 'Add')}">+</button></form></div>`;
      const mon = () => ctx.options.weekStart !== 'sun';
      const renderDay = () => {
        const s = sel.toLocaleDateString(W.locale, { weekday: 'long', day: 'numeric', month: 'long' });
        q(el, '.cd-t').textContent = s[0].toUpperCase() + s.slice(1);
        const list = byDay.get(sel.toDateString()) || [], now = new Date();
        q(el, '.cd-s').textContent = list.length ? (W.lang === 'en' ? `${list.length} event${list.length > 1 ? 's' : ''}` : `${list.length} ${list.length % 10 === 1 && list.length % 100 !== 11 ? 'событие' : [2, 3, 4].includes(list.length % 10) && ![12, 13, 14].includes(list.length % 100) ? 'события' : 'событий'}`) : '';
        const box = q(el, '.cd-list');
        if (!list.length) { box.innerHTML = `<div class="ev-empty">${L('В этот день ничего нет. Добавьте событие ниже', 'Nothing on this day. Add an event below')}</div>`; return; }
        box.innerHTML = W.eventRowsHTML(list, { now, days: false });
        // свои события этого календаря можно удалить прямо здесь
        [...box.querySelectorAll('.ev')].forEach((row, i) => {
          const e = list[i];
          if (e.owner !== ctx.id || !e.itemId) return;
          const b = document.createElement('button');
          b.className = 'cd-del'; b.title = L('Удалить событие', 'Delete event'); b.textContent = '×';
          b.onclick = () => ctx.save({ items: (ctx.options.items || []).filter((x) => x.id !== e.itemId) });
          row.appendChild(b);
        });
      };
      const render = () => {
        q(el, '.cal-title').innerHTML = calTitle(view);
        q(el, '.cal-grid').innerHTML = calGrid(view, mon(), byDay, sel);
        renderDay();
      };
      const load = async () => {
        const my = ++token, from = calStart(view, mon());
        const lo = new Date(Math.min(from, sel)), hi = new Date(Math.max(+from + 42 * DAY_MS, +sel + DAY_MS));
        const r = await calLoad(ctx, lo, hi);
        if (my !== token) return;
        byDay = W.eventsByDay(r.list);
        render();
      };
      const go = (dm) => {
        if (dm) view.setMonth(view.getMonth() + dm);
        else { sel = new Date(); sel.setHours(0, 0, 0, 0); view = new Date(sel); view.setDate(1); }
        render(); load();
      };
      q(el, '.p').onclick = () => go(-1);
      q(el, '.n').onclick = () => go(1);
      q(el, '.cal-title').onclick = () => go(0);
      q(el, '.cal-grid').addEventListener('click', (e) => {
        const d = e.target.closest('.d'); if (!d) return;
        sel = parseYmd(d.dataset.d);
        if (sel.getMonth() !== view.getMonth() || sel.getFullYear() !== view.getFullYear()) { view = new Date(sel); view.setDate(1); render(); load(); }
        else render();
      });
      q(el, '.cd-add').onsubmit = (e) => {
        e.preventDefault();
        const name = q(el, '.cd-name'), time = q(el, '.cd-time'), title = name.value.trim();
        if (!title) { name.focus(); return; }
        const item = { id: W.uid(), title, date: ymd(sel), time: time.value || '', repeat: 'none' };
        const items = [...(ctx.options.items || []), item].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
        // «Только свои» / «Не показывать» скрыли бы новое событие — показываем хотя бы свои
        ctx.save(ctx.options.events === 'off' ? { items, events: 'own' } : { items });
        name.value = ''; time.value = '';
      };
      const off = bus.on('events-changed', () => load());
      render(); load();
      return { destroy: off };
    },
  });


  /* ===================== НАПОМИНАНИЯ ===================== */
  W.define('reminders', {
    name: L('Напоминания', 'Reminders'), icon: '✅', desc: L('Список дел с уведомлением по времени', 'To-do list with timed alerts'),
    sizes: [[2, 4], [2, 2], [4, 2], [4, 4]],
    defaults: { title: L('Напоминания', 'Reminders') },
    options: [{ key: 'title', label: L('Заголовок', 'Title'), type: 'text' }],
    mount(el, ctx) {
      // список хранится локально (общий для рабочего стола и превью)
      const key = 'rem:' + ctx.id;
      if (!localStorage.getItem(key) && localStorage.getItem('reminders')) localStorage.setItem(key, localStorage.getItem('reminders'));
      const load = () => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } };
      let list = load();
      el.innerHTML = `<div class="r-head"><span class="r-label"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg><span class="r-t"></span></span><span class="r-count">0</span></div>
        <div class="r-empty">${L('Голова свободна — дел нет.', 'All clear — nothing to do.')}</div><ul class="r-list"></ul>
        <form class="r-form" hidden><input class="r-text" placeholder="${L('Что сделать?', 'What to do?')}" maxlength="120" autocomplete="off"><input class="r-time" type="time" title="${L('Напомнить в', 'Remind at')}"></form>
        <button class="r-add" title="${L('Добавить', 'Add')}">+</button>`;
      const save = () => { localStorage.setItem(key, JSON.stringify(list)); render(); };
      const render = () => {
        q(el, '.r-t').textContent = ctx.options.title || L('Напоминания', 'Reminders');
        q(el, '.r-count').textContent = list.filter((r) => !r.done).length;
        q(el, '.r-empty').hidden = list.length > 0;
        const sorted = [...list].sort((a, b) => a.done - b.done || (a.time || '99').localeCompare(b.time || '99'));
        q(el, '.r-list').innerHTML = sorted.map((r) => `<li data-id="${r.id}" class="${r.done ? 'done' : ''}"><button class="chk" title="${L('Готово', 'Done')}"></button>
          <div class="txt">${esc(r.text)}${r.time ? `<span class="tm">⏰ ${r.time}</span>` : ''}</div><button class="del" title="${L('Удалить', 'Delete')}">×</button></li>`).join('');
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
        if (W.islandAlive()) return;   // напоминает островок — карточкой с кнопками «Готово» и «Через 10 минут»
        const now = new Date(), hm = now.toTimeString().slice(0, 5), day = now.toDateString();
        let changed = false;
        list.forEach((r) => {
          if (!r.done && r.time === hm && r.firedOn !== day) { r.firedOn = day; changed = true; new Notification(ctx.options.title || L('Напоминание', 'Reminder'), { body: r.text }); }
        });
        if (changed) localStorage.setItem(key, JSON.stringify(list));
      }, 15000);
      render();
      return { update: render, destroy() { clearInterval(t); window.removeEventListener('storage', onStorage); } };
    },
  });

  /* ===================== ФОТО ===================== */
  W.define('photos', {
    name: L('Фото', 'Photos'), icon: '🖼️', desc: L('Слайд-шоу из ваших фотографий', 'Slideshow of your photos'),
    sizes: [[4, 2], [2, 2], [4, 4], [2, 4]],
    defaults: { photos: [], interval: 12, fit: 'cover' },
    options: [
      { key: 'photos', label: L('Фотографии', 'Photos'), type: 'photos' },
      { key: 'interval', label: L('Смена каждые', 'Change every'), type: 'select', choices: [[5, L('5 сек', '5 sec')], [12, L('12 сек', '12 sec')], [30, L('30 сек', '30 sec')], [60, L('1 мин', '1 min')], [300, L('5 мин', '5 min')]] },
      { key: 'fit', label: L('Заполнение', 'Fit'), type: 'select', choices: [['cover', L('Заполнить', 'Fill')], ['contain', L('Целиком', 'Whole photo')]] },
    ],
    mount(el, ctx) {
      const o = ctx.options;
      el.style.setProperty('--fit', o.fit);
      if (!o.photos?.length) {
        el.innerHTML = `<div class="p-empty"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/></svg>
          <div>${L('Ваши любимые моменты', 'Your favourite moments')}</div><button class="pill-btn">${L('Выбрать фото', 'Choose photos')}</button></div>`;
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
      // «Целиком»: фото меньше карточки — подгоняем рамку картинки под само фото, чтобы скруглить его углы
      const fitAll = () => {
        if (o.fit !== 'contain') return;
        const W_ = el.clientWidth, H = el.clientHeight, pad = 10;   // отступ от краёв карточки
        el.querySelectorAll('img').forEach((im) => {
          if (!im.naturalWidth) return;
          const s = Math.min((W_ - pad * 2) / im.naturalWidth, (H - pad * 2) / im.naturalHeight), w = im.naturalWidth * s, h = im.naturalHeight * s;
          Object.assign(im.style, { width: w + 'px', height: h + 'px', left: (W_ - w) / 2 + 'px', top: (H - h) / 2 + 'px' });
        });
      };
      el.classList.toggle('contain', o.fit === 'contain');
      el.querySelectorAll('img').forEach((im) => { im.onerror = () => im.remove(); im.onload = fitAll; });
      const ro = new ResizeObserver(fitAll); ro.observe(el);
      q(el, '.p-stage').onclick = () => show(idx + 1);
      show(0); fitAll();
      const t = setInterval(() => show(idx + 1), (+o.interval || 12) * 1000);
      return { destroy: () => { clearInterval(t); ro.disconnect(); } };
    },
  });

  /* ===================== СИСТЕМА ===================== */
  const GB = 1024 ** 3, GBs = L('ГБ', 'GB');
  const barColor = (p) => (p >= 90 ? 'var(--accent)' : p >= 70 ? 'var(--warn)' : 'var(--ok)');
  const uptimeText = (up) => {
    const d = Math.floor(up / 86400), h = Math.floor(up / 3600) % 24, m = Math.floor(up / 60) % 60;
    return `${d ? d + L(' д ', 'd ') : ''}${h}${L(' ч ', 'h ')}${m}${L(' мин', 'm')}`;
  };
  const fmtRate = (bps) => {
    const u = L(['Б/с', 'КБ/с', 'МБ/с', 'ГБ/с'], ['B/s', 'KB/s', 'MB/s', 'GB/s']);
    let v = bps, i = 0; while (v >= 1000 && i < 3) { v /= 1024; i++; }
    return `${v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${u[i]}`;
  };
  W.define('system', {
    name: L('Система', 'System'), icon: '📊', desc: L('Процессор, память, диск', 'CPU, memory, disk'),
    sizes: [[2, 2], [4, 2]],
    defaults: { style: 'bars' },
    options: [{ key: 'style', label: L('Вид', 'Style'), type: 'select', choices: [['bars', L('Полоски', 'Bars')], ['rings', L('Кольца', 'Rings')]] }],
    mount(el, ctx) {
      const rings = ctx.options.style === 'rings', T = L('Система', 'System'), MEM = L('Память', 'Memory');
      el.innerHTML = rings
        ? `<h3>${T}</h3><div class="s-rings">` + ['cpu', 'mem', 'disk'].map((k) => `<div class="s-ring"><div class="rg ${k}"><b>–</b></div>${{ cpu: 'CPU', mem: MEM, disk: L('Диск', 'Disk') }[k]}</div>`).join('') + '</div><div class="s-foot"></div>'
        : `<h3>${T}</h3><div class="s-row"><span>CPU</span><b class="v-cpu">–</b></div><div class="s-bar"><i class="b-cpu"></i></div>
           <div class="s-row"><span>${MEM}</span><b class="v-mem">–</b></div><div class="s-bar"><i class="b-mem"></i></div>
           <div class="s-row"><span>${L('Диск C:', 'Disk C:')}</span><b class="v-disk">–</b></div><div class="s-bar"><i class="b-disk"></i></div><div class="s-foot"></div>`;
      const set = (k, p, label) => {
        if (rings) { const r = q(el, '.rg.' + k); r.style.setProperty('--p', p); r.style.setProperty('--c', barColor(p)); r.querySelector('b').textContent = p + '%'; }
        else { const b = q(el, '.b-' + k); b.style.width = p + '%'; b.style.background = barColor(p); q(el, '.v-' + k).textContent = label; }
      };
      const off = bus.on('sys', (s) => {
        set('cpu', s.cpu, s.cpu + '%');
        const used = s.mem.total - s.mem.free;
        set('mem', Math.round((used / s.mem.total) * 100), `${(used / GB).toFixed(1)} / ${(s.mem.total / GB).toFixed(0)} ${GBs}`);
        if (s.disk) set('disk', Math.round(((s.disk.total - s.disk.free) / s.disk.total) * 100), `${L('свободно', 'free')} ${(s.disk.free / GB).toFixed(0)} ${GBs}`);
        q(el, '.s-foot').textContent = `${L('Без перезагрузки', 'Uptime')}: ${uptimeText(s.uptime)}`;
      });
      return { destroy: off };
    },
    // подробно: графики процессора и памяти за 3 минуты, сеть за минуту
    detailsSize: [4, 3],
    details(el, ctx) {
      el.innerHTML = `<div class="sd-head"><h3>${L('Система', 'System')}</h3><span class="sd-cpu"></span></div>
        <div class="sd-chart"><div class="sd-t"><span>${L('Процессор', 'CPU')} <small>${L('3 мин', '3 min')}</small></span><b class="v-c">–</b></div><canvas class="c-c"></canvas></div>
        <div class="sd-chart"><div class="sd-t"><span>${L('Память', 'Memory')} <small>${L('3 мин', '3 min')}</small></span><b class="v-m">–</b></div><canvas class="c-m"></canvas></div>
        <div class="sd-chart"><div class="sd-t"><span>${L('Сеть', 'Network')} <small>${L('1 мин', '1 min')}</small></span><b class="v-n">–</b></div><canvas class="c-n"></canvas></div>
        <div class="sd-foot"><span class="sd-disk"></span><span class="sd-up"></span></div>`;
      const acc = () => W.cssVar(ctx.card, '--accent', '#6e7bff'), ok = '#5cc98a';
      const offS = bus.on('sys', (s) => {
        const h = s.hist || [];
        q(el, '.v-c').textContent = s.cpu + '%';
        q(el, '.v-m').textContent = `${((s.mem.total - s.mem.free) / GB).toFixed(1)} / ${(s.mem.total / GB).toFixed(0)} ${GBs}`;
        q(el, '.sd-cpu').textContent = s.model ? `${s.model} · ${s.cores} ${L('потоков', 'threads')}` : '';
        W.spark(q(el, '.c-c'), [{ data: h.map((p) => p.c), color: acc(), fill: true }], 100, 90);
        W.spark(q(el, '.c-m'), [{ data: h.map((p) => p.m), color: ok, fill: true }], 100, 90);
        if (s.disk) q(el, '.sd-disk').textContent = `${L('Диск C:', 'Disk C:')} ${L('свободно', 'free')} ${(s.disk.free / GB).toFixed(0)} ${L('из', 'of')} ${(s.disk.total / GB).toFixed(0)} ${GBs}`;
        q(el, '.sd-up').textContent = `${L('Без перезагрузки', 'Uptime')} ${uptimeText(s.uptime)}`;
      });
      const offN = bus.on('net', (n) => {
        const h = n.history || [], max = Math.max(64 * 1024, ...h.map((p) => Math.max(p.d, p.u)));
        q(el, '.v-n').textContent = `↓ ${fmtRate(n.down)}  ↑ ${fmtRate(n.up)}`;
        W.spark(q(el, '.c-n'), [{ data: h.map((p) => p.d), color: acc(), fill: true }, { data: h.map((p) => p.u), color: ok, fill: false }], max, 60);
      });
      return { destroy() { offS(); offN(); } };
    },
  });
})();
