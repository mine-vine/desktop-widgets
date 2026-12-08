'use strict';
/* Новые виджеты: помодоро, быстрый запуск, заметка, обратный отсчёт, валюты, сеть, мировые часы, визуализатор. */
(() => {
  const { esc, bus, L } = W;
  const q = (el, s) => el.querySelector(s);
  const pad = (n) => String(n).padStart(2, '0');
  const plural = (n, a, b, c, en1, en2) => { if (W.lang === 'en') return Math.abs(n) === 1 ? en1 : en2; const m = Math.abs(n) % 100, k = m % 10; return m > 10 && m < 20 ? c : k > 1 && k < 5 ? b : k === 1 ? a : c; };

  /* ===================== ПОМОДОРО ===================== */
  W.define('pomodoro', {
    name: L('Помодоро', 'Pomodoro'), icon: '🍅', desc: L('Таймер работы и перерывов', 'Focus and break timer'),
    sizes: [[2, 2]],
    floatable: true,   // можно вынести поверх всех окон (options.onTop, см. float.js)
    defaults: { work: 25, rest: 5, longRest: 15, sound: true, onTop: false },
    options: [
      { key: 'work', label: L('Работа, мин', 'Focus, min'), type: 'number', min: 1, max: 120 },
      { key: 'rest', label: L('Перерыв, мин', 'Break, min'), type: 'number', min: 1, max: 60 },
      { key: 'longRest', label: L('Длинный перерыв (после 4), мин', 'Long break (after 4), min'), type: 'number', min: 1, max: 60 },
      { key: 'sound', label: L('Звуковой сигнал', 'Sound'), type: 'toggle' },
      { key: 'onTop', label: L('Поверх всех окон', 'Always on top'), type: 'toggle' },
    ],
    mount(el, ctx) {
      const C = 2 * Math.PI * 50;
      el.innerHTML = `<button class="pm-pin" title=""><svg viewBox="0 0 24 24"><path d="M16 3l5 5-2.5 1.5-3.6 3.6.6 4.4-1.5 1.5-4-4L5 20l-1-1 5-5-4-4L6.5 8.5l4.4.6 3.6-3.6z"/></svg></button>
        <div class="pm-mode"></div><div class="pm-ring"><svg viewBox="0 0 112 112"><circle class="pm-track" cx="56" cy="56" r="50"/>
        <circle class="pm-prog" cx="56" cy="56" r="50" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg><div class="pm-time"></div></div>
        <div class="pm-ctrl"><button class="round-btn go" title="${L('Старт/пауза', 'Start/pause')}"></button><button class="round-btn reset" title="${L('Сбросить', 'Reset')}"><svg viewBox="0 0 24 24"><path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg></button><div class="pm-dots"></div></div>`;
      const today = () => new Date().toDateString();
      const st = { mode: 'work', left: ctx.options.work * 60, running: false, done: ctx.store.get('done', { day: today(), n: 0 }) };
      if (st.done.day !== today()) st.done = { day: today(), n: 0 };
      const total = () => 60 * (st.mode === 'work' ? ctx.options.work : st.mode === 'long' ? ctx.options.longRest : ctx.options.rest);
      let endAt = 0, lastTotal = 0;
      // состояние таймера переживает переезд виджета между рабочим столом и окном поверх всех (и перезапуск)
      const saved = ctx.preview ? null : ctx.store.get('timer', null);
      if (saved && ['work', 'rest', 'long'].includes(saved.mode)) {
        st.mode = saved.mode; st.running = !!saved.running; endAt = saved.endAt || 0;
        st.left = st.running ? Math.max(0, (endAt - Date.now()) / 1000) : Math.min(saved.left ?? total(), total());
      } else st.left = total();
      lastTotal = total();
      const keep = () => { if (!ctx.preview) ctx.store.set('timer', { mode: st.mode, left: st.left, running: st.running, endAt }); };
      const pin = q(el, '.pm-pin');
      pin.hidden = ctx.preview;
      pin.onclick = () => ctx.save({ onTop: !ctx.options.onTop });
      const render = () => {
        pin.classList.toggle('on', !!ctx.options.onTop);
        pin.title = ctx.options.onTop ? L('Вернуть на рабочий стол', 'Back to the desktop') : L('Поверх всех окон', 'Always on top');
        q(el, '.pm-mode').textContent = st.mode === 'work' ? L('Фокус', 'Focus') : st.mode === 'long' ? L('Длинный перерыв', 'Long break') : L('Перерыв', 'Break');
        q(el, '.pm-time').textContent = `${pad(Math.floor(st.left / 60))}:${pad(Math.floor(st.left % 60))}`;
        q(el, '.pm-prog').style.strokeDashoffset = C * (1 - st.left / total());
        q(el, '.go').innerHTML = st.running ? '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>';
        q(el, '.pm-dots').innerHTML = [0, 1, 2, 3].map((i) => `<i class="${i < st.done.n % 4 || (st.done.n && st.done.n % 4 === 0 && st.mode === 'long') ? 'on' : ''}"></i>`).join('');
      };
      const next = (quiet) => {
        if (st.mode === 'work') {
          st.done.n++; ctx.store.set('done', st.done);
          st.mode = st.done.n % 4 === 0 ? 'long' : 'rest';
        } else st.mode = 'work';
        st.left = total(); st.running = false; keep();
        if (!ctx.preview && !quiet) {
          if (ctx.options.sound) W.chime();
          new Notification(L('Помодоро', 'Pomodoro'), { body: st.mode === 'work' ? L('Перерыв окончен — за работу!', 'Break is over — back to work!') : L('Время отдохнуть', 'Time for a break') });
        }
      };
      const t = setInterval(() => {
        if (!st.running) return;
        st.left = Math.max(0, (endAt - Date.now()) / 1000);
        if (st.left <= 0) next();
        render();
      }, 500);
      q(el, '.go').onclick = () => { st.running = !st.running; if (st.running) endAt = Date.now() + st.left * 1000; keep(); render(); };
      q(el, '.reset').onclick = () => { st.running = false; st.mode = 'work'; st.left = total(); keep(); render(); };
      // таймер дотикал, пока виджет переезжал или приложение было закрыто
      // (давно — без сигнала: напоминать о перерыве, который был час назад, незачем)
      if (st.running && st.left <= 0) next(Date.now() - endAt > 60000);
      render();
      return {
        update() {
          // новая длительность: не начатый таймер берёт её сразу, поставленный на паузу — сохраняет остаток
          const T = total();
          if (!st.running && (st.left === lastTotal || st.left > T)) { st.left = T; keep(); }
          lastTotal = T; render();
        },
        destroy: () => clearInterval(t),
      };
    },
  });

  /* ===================== БЫСТРЫЙ ЗАПУСК ===================== */
  W.define('launcher', {
    name: L('Быстрый запуск', 'Launcher'), icon: '🚀', desc: L('Ярлыки программ, папок и сайтов', 'Shortcuts to apps, folders and sites'),
    sizes: [[4, 2], [2, 2], [4, 1], [6, 1]],
    defaults: { items: [] },
    options: [{ key: 'items', label: L('Ярлыки', 'Shortcuts'), type: 'launcher' }],
    mount(el, ctx) {
      const render = () => {
        const items = ctx.options.items || [];
        if (!items.length) { el.innerHTML = `<div class="empty-hint">${L('Добавьте программы, папки и сайты в настройках виджета', 'Add apps, folders and sites in the widget settings')}</div>`; return; }
        el.innerHTML = '<div class="l-grid">' + items.map((it, i) => {
          const site = /^https?:/i.test(it.target);
          const ico = it.icon ? `<img src="${esc(it.icon)}" alt="">` : esc((it.name || '?').trim()[0]?.toUpperCase() || '?');
          return `<button class="l-item" data-i="${i}" title="${esc(it.name)}\n${esc(it.target)}"><div class="l-ico ${site && !it.icon ? 'site' : ''}">${ico}</div><div class="l-name">${esc(it.name)}</div></button>`;
        }).join('') + '</div>';
      };
      el.addEventListener('click', (e) => {
        const b = e.target.closest('.l-item'); if (!b || ctx.preview) return;
        const it = ctx.options.items[+b.dataset.i]; if (it) window.api.launch(it.target);
      });
      render();
      // ярлыки, добавленные раньше, могли сохраниться с заглушкой вместо иконки — один раз обновляем
      if (!ctx.preview && !refreshed.has(ctx.id)) {
        refreshed.add(ctx.id);
        const items = ctx.options.items || [];
        if (items.length) window.api.launchIcons(items.map((it) => it.target)).catch(() => [])
          .then((icons) => {
            if (!icons.some((ic, i) => ic && ic !== items[i].icon)) return;
            ctx.save({ items: items.map((it, i) => (icons[i] ? { ...it, icon: icons[i] } : it)) });
          });
      }
      return { update: render };
    },
  });
  const refreshed = new Set();

  /* ===================== ЗАМЕТКА ===================== */
  const PAPER = {
    theme: null,
    yellow: { card: '#ffe27a', text: '#3d3100', opacity: 0.96, glass: 'none', accent: '#e0a800' },
    pink: { card: '#ffb3c7', text: '#4a0f22', opacity: 0.96, glass: 'none', accent: '#e8457a' },
    blue: { card: '#a9d6ff', text: '#0c2a47', opacity: 0.96, glass: 'none', accent: '#2f7fd8' },
    green: { card: '#b6ecb0', text: '#123a10', opacity: 0.96, glass: 'none', accent: '#3fa037' },
    purple: { card: '#d2c1ff', text: '#25124d', opacity: 0.96, glass: 'none', accent: '#7a4fe0' },
  };
  W.define('note', {
    name: L('Заметка', 'Note'), icon: '📝', desc: L('Стикер с текстом, редактируется прямо на столе', 'Sticky note you can edit right on the desktop'),
    sizes: [[2, 2], [4, 2], [2, 4], [4, 4]],
    defaults: { text: '', paper: 'yellow', size: 15 },
    options: [
      { key: 'paper', label: L('Цвет бумаги', 'Paper color'), type: 'swatches', choices: [['yellow', L('Жёлтая', 'Yellow'), '#ffe27a'], ['pink', L('Розовая', 'Pink'), '#ffb3c7'], ['blue', L('Голубая', 'Blue'), '#a9d6ff'], ['green', L('Зелёная', 'Green'), '#b6ecb0'], ['purple', L('Сиреневая', 'Lilac'), '#d2c1ff'], ['theme', L('Как тема', 'Theme'), 'linear-gradient(135deg,#555,#222)']] },
      { key: 'size', label: L('Размер текста', 'Text size'), type: 'select', choices: [[13, L('Мелкий', 'Small')], [15, L('Обычный', 'Normal')], [19, L('Крупный', 'Large')], [26, L('Огромный', 'Huge')]] },
      { key: 'text', label: L('Текст', 'Text'), type: 'textarea' },
    ],
    styleFor: (o) => PAPER[o.paper] || {},
    mount(el, ctx) {
      el.innerHTML = `<span class="n-pin"></span><textarea placeholder="${L('Напишите что-нибудь…', 'Write something…')}" spellcheck="false"></textarea>`;
      const ta = q(el, 'textarea');
      const sync = () => { el.style.setProperty('--note-size', (ctx.options.size || 15) + 'px'); if (document.activeElement !== ta) ta.value = ctx.options.text || ''; };
      let tm = 0;
      ta.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => ctx.save({ text: ta.value }), 400); });
      ta.readOnly = ctx.preview;
      sync();
      return { update: sync, destroy: () => clearTimeout(tm) };
    },
  });

  /* ===================== ОБРАТНЫЙ ОТСЧЁТ ===================== */
  const nextNewYear = () => `${new Date().getFullYear() + 1}-01-01T00:00`;
  W.define('countdown', {
    name: L('Обратный отсчёт', 'Countdown'), icon: '⏳', desc: L('Сколько осталось до события', 'Time left until an event'),
    sizes: [[2, 2], [4, 2]],
    defaults: { title: L('Новый год', 'New Year'), date: nextNewYear() },
    options: [
      { key: 'title', label: L('Событие', 'Event'), type: 'text' },
      { key: 'date', label: L('Дата и время', 'Date and time'), type: 'datetime' },
    ],
    mount(el, ctx) {
      const wide = ctx.w >= 4;
      el.innerHTML = wide
        ? `<div class="cd-title"></div><div class="cd-sub"></div><div class="cd-row"><div><b class="d">0</b><span>${L('дней', 'days')}</span></div><div><b class="h">0</b><span>${L('часов', 'hours')}</span></div><div><b class="m">0</b><span>${L('минут', 'min')}</span></div><div><b class="s">0</b><span>${L('секунд', 'sec')}</span></div></div>`
        : '<div class="cd-title"></div><div class="cd-big"></div><div class="cd-unit"></div><div class="cd-sub"></div>';
      const tick = () => {
        const o = ctx.options, target = new Date(o.date);
        q(el, '.cd-title').textContent = o.title || L('Событие', 'Event');
        const valid = !isNaN(target);
        let ms = valid ? target - Date.now() : 0;
        const past = ms <= 0; ms = Math.max(0, ms);
        const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
        const when = valid ? target.toLocaleDateString(W.locale, { day: 'numeric', month: 'long', year: 'numeric' }) : L('укажите дату', 'set a date');
        if (wide) {
          q(el, '.cd-sub').textContent = past ? L('Наступило! 🎉', 'It’s here! 🎉') : when;
          q(el, '.d').textContent = d; q(el, '.h').textContent = h; q(el, '.m').textContent = m; q(el, '.s').textContent = pad(s);
        } else if (past) {
          q(el, '.cd-big').textContent = '🎉'; q(el, '.cd-unit').textContent = L('Наступило!', 'It’s here!'); q(el, '.cd-sub').textContent = when;
        } else if (d > 0) {
          q(el, '.cd-big').textContent = d; q(el, '.cd-unit').textContent = plural(d, 'день', 'дня', 'дней', 'day', 'days');
          q(el, '.cd-sub').textContent = L(`${h} ч ${m} мин · ${when}`, `${h} h ${m} min · ${when}`);
        } else {
          q(el, '.cd-big').textContent = `${h}:${pad(m)}`; q(el, '.cd-unit').textContent = L('часов', 'hours'); q(el, '.cd-sub').textContent = `${pad(s)} ${L('сек', 'sec')} · ${when}`;
        }
      };
      tick();
      const t = setInterval(tick, 1000);
      return { update: tick, destroy: () => clearInterval(t) };
    },
  });

  /* ===================== КУРСЫ ВАЛЮТ (ЦБ РФ) ===================== */
  let cbr = null, cbrAt = 0;
  async function getCbr() {
    if (cbr && Date.now() - cbrAt < 30 * 60 * 1000) return cbr;
    cbr = await window.api.fetchJson('https://www.cbr-xml-daily.ru/daily_json.js'); cbrAt = Date.now();
    return cbr;
  }
  const CUR = [['USD', L('Доллар США', 'US dollar')], ['EUR', L('Евро', 'Euro')], ['CNY', L('Юань', 'Yuan')], ['GBP', L('Фунт', 'Pound')], ['JPY', L('Иена', 'Yen')], ['TRY', L('Лира', 'Lira')], ['KZT', L('Тенге', 'Tenge')], ['BYN', L('Бел. рубль', 'Belarusian ruble')], ['AED', L('Дирхам', 'Dirham')], ['CHF', L('Франк', 'Franc')], ['UAH', L('Гривна', 'Hryvnia')], ['AMD', L('Драм', 'Dram')]];
  W.define('currency', {
    name: L('Курсы валют', 'Exchange rates'), icon: '💱', desc: L('Официальные курсы ЦБ РФ', 'Official Bank of Russia rates (RUB)'),
    sizes: [[2, 2], [2, 4], [4, 2]],
    defaults: { codes: ['USD', 'EUR', 'CNY'] },
    options: [{ key: 'codes', label: L('Валюты', 'Currencies'), type: 'multi', choices: CUR.map(([c, n]) => [c, `${c} — ${n}`]), max: 8 }],
    mount(el, ctx) {
      el.innerHTML = `<h3>${L('Курсы ЦБ', 'RUB rates')}</h3><div class="cur-list"><div class="empty-hint">${L('Загрузка…', 'Loading…')}</div></div><div class="cur-foot"></div>`;
      const load = async () => {
        try {
          const d = await getCbr();
          q(el, '.cur-list').innerHTML = (ctx.options.codes || []).map((c) => {
            const v = d.Valute[c]; if (!v) return '';
            const per = v.Nominal >= 10 ? v.Nominal : 1, val = (v.Value / v.Nominal) * per, prev = (v.Previous / v.Nominal) * per, diff = val - prev;
            const cls = diff > 0.0001 ? 'up' : diff < -0.0001 ? 'down' : '';
            return `<div class="cur"><span class="cur-code">${per > 1 ? per + ' ' : ''}${c}</span><span class="cur-val">${val.toFixed(2)} ₽</span>
              <span class="cur-d ${cls}">${cls === 'up' ? '▲' : cls === 'down' ? '▼' : '•'} ${Math.abs(diff).toFixed(2)}</span></div>`;
          }).join('');
          q(el, '.cur-foot').textContent = L('на ', 'as of ') + new Date(d.Date).toLocaleDateString(W.locale, { day: 'numeric', month: 'long' });
        } catch { q(el, '.cur-list').innerHTML = `<div class="empty-hint">${L('Нет связи с ЦБ', 'Can’t reach the bank')}</div>`; }
      };
      load();
      const t = setInterval(load, 60 * 60 * 1000);
      return { update: load, destroy: () => clearInterval(t) };
    },
  });

  /* ===================== СЕТЬ ===================== */
  const fmtSpeed = (bps, bits) => {
    let v = bits ? bps * 8 : bps;
    const u = W.lang === 'en' ? (bits ? ['bit/s', 'Kbit/s', 'Mbit/s', 'Gbit/s'] : ['B/s', 'KB/s', 'MB/s', 'GB/s']) : bits ? ['бит/с', 'Кбит/с', 'Мбит/с', 'Гбит/с'] : ['Б/с', 'КБ/с', 'МБ/с', 'ГБ/с'];
    let i = 0; while (v >= 1000 && i < 3) { v /= 1024; i++; }
    return [v >= 100 ? v.toFixed(0) : v.toFixed(1), u[i]];
  };
  W.define('network', {
    name: L('Сеть', 'Network'), icon: '📶', desc: L('Скорость загрузки/отдачи, пинг, Wi-Fi', 'Download/upload speed, ping, Wi-Fi'),
    sizes: [[2, 2], [4, 2]],
    defaults: { bits: true },
    options: [{ key: 'bits', label: L('Единицы', 'Units'), type: 'select', choices: [[true, L('Мбит/с', 'Mbit/s')], [false, L('МБ/с', 'MB/s')]] }],
    mount(el, ctx) {
      el.innerHTML = `<div class="n-head"><h3>${L('Сеть', 'Network')}</h3><span class="n-ssid"></span></div>
        <div class="n-speeds"><div class="n-sp"><span><i class="dot" style="background:var(--accent)"></i>${L('Загрузка', 'Down')}</span><b class="dn">–</b></div>
        <div class="n-sp"><span><i class="dot" style="background:var(--ok)"></i>${L('Отдача', 'Up')}</span><b class="upl">–</b></div></div>
        <canvas></canvas><div class="n-foot"><span class="ping"></span><span>${L('60 сек', '60 s')}</span></div>`;
      const cv = q(el, 'canvas');
      const draw = (hist) => {
        const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
        if (!r.width) return;
        cv.width = r.width * dpr; cv.height = r.height * dpr;
        const g = cv.getContext('2d'); g.scale(dpr, dpr);
        const css = getComputedStyle(ctx.card), max = Math.max(50 * 1024, ...hist.map((p) => Math.max(p.d, p.u)));
        const line = (key, color, fill) => {
          g.beginPath();
          hist.forEach((p, i) => { const x = (i / 59) * r.width + (60 - hist.length) / 59 * r.width, y = r.height - (p[key] / max) * (r.height - 4) - 1; i ? g.lineTo(x, y) : g.moveTo(x, y); });
          g.strokeStyle = color; g.lineWidth = 1.8; g.lineJoin = 'round'; g.stroke();
          if (fill && hist.length) { g.lineTo(r.width, r.height); g.lineTo((60 - hist.length) / 59 * r.width, r.height); g.closePath(); g.globalAlpha = 0.18; g.fillStyle = color; g.fill(); g.globalAlpha = 1; }
        };
        line('d', css.getPropertyValue('--accent').trim() || '#e5493a', true);
        line('u', '#5cc98a', false);
      };
      const off = bus.on('net', (n) => {
        const b = !!ctx.options.bits, [dv, du] = fmtSpeed(n.down, b), [uv, uu] = fmtSpeed(n.up, b);
        q(el, '.dn').innerHTML = `${dv}<small>${du}</small>`; q(el, '.upl').innerHTML = `${uv}<small>${uu}</small>`;
        q(el, '.n-ssid').textContent = n.ssid ? `Wi-Fi: ${n.ssid}` : L('Проводная / нет Wi-Fi', 'Wired / no Wi-Fi');
        q(el, '.ping').textContent = n.ping != null ? L(`Пинг ${Math.round(n.ping)} мс`, `Ping ${Math.round(n.ping)} ms`) : L('Нет интернета', 'Offline');
        draw(n.history || []);
      });
      return { destroy: off };
    },
  });

  /* ===================== МИРОВЫЕ ЧАСЫ ===================== */
  const ZONES = [
    ['Europe/Moscow', L('Москва', 'Moscow')], ['Europe/Kaliningrad', L('Калининград', 'Kaliningrad')], ['Europe/Samara', L('Самара', 'Samara')], ['Asia/Yekaterinburg', L('Екатеринбург', 'Yekaterinburg')],
    ['Asia/Novosibirsk', L('Новосибирск', 'Novosibirsk')], ['Asia/Vladivostok', L('Владивосток', 'Vladivostok')], ['Europe/Minsk', L('Минск', 'Minsk')], ['Europe/Kyiv', L('Киев', 'Kyiv')],
    ['Asia/Almaty', L('Алматы', 'Almaty')], ['Asia/Tashkent', L('Ташкент', 'Tashkent')], ['Asia/Tbilisi', L('Тбилиси', 'Tbilisi')], ['Asia/Yerevan', L('Ереван', 'Yerevan')],
    ['Europe/London', L('Лондон', 'London')], ['Europe/Berlin', L('Берлин', 'Berlin')], ['Europe/Paris', L('Париж', 'Paris')], ['Europe/Istanbul', L('Стамбул', 'Istanbul')],
    ['Asia/Dubai', L('Дубай', 'Dubai')], ['Asia/Kolkata', L('Дели', 'Delhi')], ['Asia/Bangkok', L('Бангкок', 'Bangkok')], ['Asia/Shanghai', L('Пекин', 'Beijing')],
    ['Asia/Tokyo', L('Токио', 'Tokyo')], ['Asia/Seoul', L('Сеул', 'Seoul')], ['Australia/Sydney', L('Сидней', 'Sydney')], ['America/New_York', L('Нью-Йорк', 'New York')],
    ['America/Chicago', L('Чикаго', 'Chicago')], ['America/Los_Angeles', L('Лос-Анджелес', 'Los Angeles')], ['America/Sao_Paulo', L('Сан-Паулу', 'São Paulo')], ['UTC', 'UTC'],
  ];
  const SUN = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5" fill="#f6c453"/><g stroke="#f6c453" stroke-width="2" stroke-linecap="round"><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></g></svg>';
  const MOON = '<svg viewBox="0 0 24 24"><path d="M15 3a9 9 0 1 0 6 13A7.5 7.5 0 0 1 15 3z" fill="#c9cdf0"/></svg>';
  W.define('worldclock', {
    name: L('Мировые часы', 'World clock'), icon: '🌍', desc: L('Время в разных городах', 'Time in other cities'),
    sizes: [[2, 2], [4, 2], [2, 4]],
    defaults: { zones: ['Europe/London', 'America/New_York', 'Asia/Tokyo'] },
    options: [{ key: 'zones', label: L('Города', 'Cities'), type: 'multi', choices: ZONES, max: 8 }],
    mount(el, ctx) {
      el.innerHTML = '<div class="wc-list"></div>';
      const offsetOf = (tz, d) => { const s = d.toLocaleString('en-US', { timeZone: tz, hour12: false }); return (new Date(s) - new Date(d.toLocaleString('en-US', { hour12: false }))) / 36e5; };
      const tick = () => {
        const now = new Date();
        q(el, '.wc-list').innerHTML = (ctx.options.zones || []).map((tz) => {
          const name = (ZONES.find((z) => z[0] === tz) || [tz, tz.split('/').pop()])[1];
          let hh, mm;
          try { [hh, mm] = now.toLocaleTimeString('ru', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(':'); } catch { return ''; }
          const off = Math.round(offsetOf(tz, now) * 2) / 2, day = +hh >= 7 && +hh < 20;
          const offTxt = off === 0 ? L('как у вас', 'local') : `${off > 0 ? '+' : ''}${off} ${L('ч', 'h')}`;
          return `<div class="wc">${day ? SUN : MOON}<div class="wc-city">${esc(name)}<span class="wc-off">${offTxt}</span></div><div class="wc-time">${hh}:${mm}</div></div>`;
        }).join('') || `<div class="empty-hint">${L('Выберите города в настройках', 'Pick cities in the settings')}</div>`;
      };
      tick();
      const t = setInterval(tick, 10000);
      return { update: tick, destroy: () => clearInterval(t) };
    },
  });

  /* ===================== ВИЗУАЛИЗАТОР ЗВУКА ===================== */
  // Один захват системного звука на окно, сколько бы визуализаторов ни было
  let audio = null;
  function getAnalyser() {
    if (audio) return audio;
    audio = (async () => {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      stream.getVideoTracks().forEach((t) => t.stop());
      if (!stream.getAudioTracks().length) throw new Error('no audio');
      const ac = new AudioContext(), src = ac.createMediaStreamSource(stream), an = ac.createAnalyser();
      an.fftSize = 1024; an.smoothingTimeConstant = 0.78; src.connect(an);
      return an;
    })();
    audio.catch(() => { audio = null; });
    return audio;
  }
  // стили: [значение, подпись, иконка (svg-пути в 24×24)] — иконки показывает редактор
  const VIS_STYLES = [
    ['bars', L('Столбики', 'Bars'), '<path d="M4 20v-6M8 20V8M12 20V4M16 20V10M20 20v-4"/>'],
    ['peaks', L('С пиками', 'Peaks'), '<path d="M5 20v-4M10 20v-8M15 20v-5M20 20v-10"/><path d="M4 12.5h2M9 8.5h2M14 11.5h2M19 6.5h2" stroke-width="2.4"/>'],
    ['mirror', L('Зеркальные', 'Mirror'), '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10v4"/>'],
    ['blocks', L('Эквалайзер', 'Equalizer'), '<path d="M4 19h4M4 16h4M10 19h4M10 16h4M10 13h4M10 10h4M10 7h4M16 19h4M16 16h4M16 13h4"/>'],
    ['spectrum', L('Горы', 'Spectrum'), '<path d="M3 20c2 0 2.5-9 5-9s2.5 5 4.5 5 2.5-11 5-11 2.5 15 3.5 15z" fill="currentColor" fill-opacity=".22"/>'],
    ['wave', L('Волна', 'Wave'), '<path d="M3 12c3 0 3-7 6-7s3 14 6 14 3-7 6-7"/><path d="M3 12c3 0 3 4 6 4s3-8 6-8 3 4 6 4" opacity=".5"/>'],
    ['scope', L('Сигнал', 'Scope'), '<path d="M3 12h3l2-6 3 12 3-9 2 3h5"/>'],
    ['circle', L('Круг', 'Circle'), '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v3.5M12 18v3.5M2.5 12h3.5M18 12h3.5M5.3 5.3l2.4 2.4M16.3 16.3l2.4 2.4M5.3 18.7l2.4-2.4M16.3 7.7l2.4-2.4"/>'],
  ];
  W.visStyles = VIS_STYLES;
  const BAR_STYLES = ['bars', 'peaks', 'mirror', 'blocks', 'circle'];

  W.define('visualizer', {
    name: L('Визуализатор', 'Visualizer'), icon: '🎚️', desc: L('Звук с ПК: столбики, эквалайзер, волна, осциллограф, круг', 'PC audio: bars, equalizer, wave, scope, circle'),
    sizes: [[4, 2], [4, 1], [2, 2], [6, 2]],
    defaults: { style: 'bars', bars: 48, color: 'accent', gain: 1, glow: false },
    options: [
      { key: 'style', label: L('Стиль', 'Style'), type: 'styles', choices: VIS_STYLES },
      { key: 'bars', label: L('Количество полос', 'Number of bars'), type: 'select', choices: [[24, '24'], [48, '48'], [72, '72'], [96, '96']], when: (o) => BAR_STYLES.includes(o.style) },
      { key: 'color', label: L('Цвет', 'Color'), type: 'swatches', choices: [
        ['accent', L('Акцент темы', 'Theme accent'), 'var(--acc)'],
        ['rainbow', L('Радуга', 'Rainbow'), 'conic-gradient(from 90deg, #ff4d6d, #ffd166, #06d6a0, #4cc9f0, #7b61ff, #ff4d6d)'],
        ['sunset', L('Закат', 'Sunset'), 'linear-gradient(135deg, #ff3d8b, #ff9f43)'],
        ['ocean', L('Океан', 'Ocean'), 'linear-gradient(135deg, #22e1d6, #4f6bff)'],
        ['aurora', L('Сияние', 'Aurora'), 'linear-gradient(135deg, #3ef0a0, #9b5cff)'],
        ['text', L('Цвет текста', 'Text color'), '#f4f4f5'],
      ] },
      { key: 'gain', label: L('Чувствительность', 'Sensitivity'), type: 'select', choices: [[0.7, L('Низкая', 'Low')], [1, L('Обычная', 'Normal')], [1.5, L('Высокая', 'High')], [2.2, L('Максимальная', 'Max')]] },
      { key: 'glow', label: L('Свечение', 'Glow'), type: 'toggle' },
    ],
    mount(el, ctx) {
      el.innerHTML = '<canvas></canvas><div class="v-msg"></div>';
      const cv = q(el, 'canvas'), msg = q(el, '.v-msg');
      let an = null, data = null, td = null, raf = 0, phase = 0, last = 0, quiet = 0, css = null, cssAt = 0;
      let accent = [110, 123, 255], text = [255, 255, 255], peaks = [];
      if (!ctx.preview) {
        getAnalyser().then((a) => { an = a; data = new Uint8Array(a.frequencyBinCount); td = new Uint8Array(a.fftSize); })
          .catch(() => { msg.textContent = L('Нет доступа к звуку системы', 'No access to system audio'); });
      }
      // CSS-цвет → [r, g, b] через сам canvas (понимает любой формат)
      const rgbOf = (g, c, fb) => {
        g.fillStyle = '#000'; g.fillStyle = c || '#000'; const s = g.fillStyle;
        if (s[0] === '#') return [1, 3, 5].map((k) => parseInt(s.slice(k, k + 2), 16));
        const m = s.match(/[\d.]+/g); return m ? m.slice(0, 3).map(Number) : fb;
      };
      const frame = (now = performance.now()) => {
        raf = requestAnimationFrame(frame);
        // не чаще 30 кадров/с: каждый кадр перерисовывает всё окно на рабочем столе
        if (now - last < 32) return;
        last = now;
        const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
        if (!r.width) return;
        const o = ctx.options, st = o.style || 'bars', gain = +o.gain || 1;
        const n = BAR_STYLES.includes(st) ? +o.bars || 48 : 64;
        const vals = new Array(n);
        phase += 0.04;
        if (an) {
          an.getByteFrequencyData(data);
          // логарифмическая шкала частот: больше полос на басы/середину
          for (let i = 0; i < n; i++) {
            const a = Math.floor(Math.pow(i / n, 1.8) * data.length * 0.7), b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / n, 1.8) * data.length * 0.7));
            let s = 0; for (let k = a; k < b; k++) s += data[k];
            vals[i] = Math.min(1, (s / (b - a) / 255) * gain);
          }
          // тишина: последний (пустой) кадр уже нарисован — дальше не перерисовываем
          quiet = Math.max(...vals) < 0.01 && !peaks.some((p) => p > 0.01) ? quiet + 1 : 0;
          if (quiet > 3) return;
        } else {
          for (let i = 0; i < n; i++) vals[i] = Math.max(0, 0.25 + 0.22 * Math.sin(i * 0.35 + phase) * Math.sin(phase * 0.7 + i * 0.11) + 0.12 * Math.sin(i * 1.7 + phase * 2));
        }
        if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = r.width * dpr; cv.height = r.height * dpr; }
        const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
        if (!css || now - cssAt > 1000) {
          css = getComputedStyle(ctx.card); cssAt = now;
          accent = rgbOf(g, css.getPropertyValue('--accent').trim(), accent);
          text = rgbOf(g, css.getPropertyValue('--text').trim(), text);
        }
        // цвет в точке t ∈ [0, 1] (слева направо / по кругу) с прозрачностью a
        const pal = (t, a = 1) => {
          switch (o.color) {
            case 'rainbow': return `hsla(${(t * 300 + phase * 20) % 360},90%,62%,${a})`;
            case 'sunset': return `hsla(${(330 + t * 65) % 360},95%,62%,${a})`;
            case 'ocean': return `hsla(${175 + t * 60},85%,58%,${a})`;
            case 'aurora': return `hsla(${150 + t * 120},85%,62%,${a})`;
            case 'text': return `rgba(${text},${a})`;
            default: return `rgba(${accent},${a})`;
          }
        };
        const W_ = r.width, H = r.height, bw = W_ / n, tOf = (i) => i / Math.max(1, n - 1);
        const vgrad = (y0, y1, stops) => { const gr = g.createLinearGradient(0, y0, 0, y1); stops.forEach(([p, c]) => gr.addColorStop(p, c)); return gr; };
        const hgrad = (a) => { const gr = g.createLinearGradient(0, 0, W_, 0); for (let k = 0; k <= 4; k++) gr.addColorStop(k / 4, pal(k / 4, a)); return gr; };
        const glow = (c, b = 12) => { if (o.glow) { g.shadowColor = c; g.shadowBlur = b; } };
        // пики падают медленнее столбиков
        if (peaks.length !== n) peaks = new Array(n).fill(0);
        for (let i = 0; i < n; i++) peaks[i] = Math.max(vals[i], peaks[i] - 0.014);

        if (st === 'bars' || st === 'peaks') {
          const top = st === 'peaks' ? H - 6 : H;
          vals.forEach((v, i) => {
            const t = tOf(i), h = Math.max(3, v * top), x = i * bw + bw * 0.18, w = bw * 0.64;
            glow(pal(t, 0.7));
            g.fillStyle = vgrad(H - h, H, [[0, pal(t, 1)], [1, pal(t, 0.4)]]);
            g.beginPath(); g.roundRect(x, H - h, w, h, Math.min(w / 2, 4)); g.fill();
            if (st === 'peaks') {
              g.fillStyle = pal(t, 1);
              g.beginPath(); g.roundRect(x, H - peaks[i] * top - 6, w, 2.5, 1.25); g.fill();
            }
          });
        } else if (st === 'mirror') {
          vals.forEach((v, i) => {
            const t = tOf(i), h = Math.max(1.5, v * H * 0.5), x = i * bw + bw * 0.18, w = bw * 0.64;
            glow(pal(t, 0.7));
            g.fillStyle = vgrad(H / 2 - h, H / 2 + h, [[0, pal(t, 1)], [0.5, pal(t, 0.45)], [1, pal(t, 1)]]);
            g.beginPath(); g.roundRect(x, H / 2 - h, w, h * 2, Math.min(w / 2, 4)); g.fill();
          });
        } else if (st === 'blocks') {
          const S = Math.max(5, Math.min(24, Math.floor(H / 7))), sh = H / S;
          vals.forEach((v, i) => {
            const t = tOf(i), lit = Math.round(v * S), pk = Math.min(S - 1, Math.round(peaks[i] * S)), x = i * bw + bw * 0.12, w = bw * 0.76;
            for (let s = 0; s < S; s++) {
              const on = s < lit || (s === pk && pk > 0);
              if (on) glow(pal(t, 0.6), 8); else g.shadowBlur = 0;
              g.fillStyle = on ? pal(t, 0.5 + (0.5 * s) / S) : pal(t, 0.07);
              g.beginPath(); g.roundRect(x, H - (s + 1) * sh + 1, w, sh - 2, 1.5); g.fill();
            }
          });
        } else if (st === 'spectrum') {
          const pts = vals.map((v, i) => [i * bw + bw / 2, H - 2 - v * (H - 6) * 0.95]);
          const path = () => {
            g.moveTo(0, pts[0][1]);
            for (let i = 0; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
            g.lineTo(W_, pts[pts.length - 1][1]);
          };
          g.beginPath(); path(); g.lineTo(W_, H); g.lineTo(0, H); g.closePath();
          const fill = g.createLinearGradient(0, 0, W_, 0);
          for (let k = 0; k <= 4; k++) fill.addColorStop(k / 4, pal(k / 4, 0.42));
          g.fillStyle = fill; g.fill();
          // затухание заливки книзу
          g.globalCompositeOperation = 'destination-out';
          g.fillStyle = vgrad(0, H, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.7)']]); g.fillRect(0, 0, W_, H);
          g.globalCompositeOperation = 'source-over';
          glow(pal(0.5, 0.8));
          g.beginPath(); path(); g.strokeStyle = hgrad(1); g.lineWidth = 2.2; g.lineJoin = 'round'; g.stroke();
        } else if (st === 'wave') {
          // три полупрозрачные волны: басы, середина, верха
          const avg = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += vals[i]; return s / (b - a); };
          const bands = [avg(0, n / 6) * 1.1, avg(n / 6, n / 2) * 1.4, avg(n / 2, n) * 2.2];
          const mid = H / 2, steps = Math.max(48, Math.round(W_ / 4));
          g.lineWidth = 1.6;
          bands.forEach((e, k) => {
            const A = Math.min(1, e) * H * 0.46 + 1, f = (1.2 + k * 0.7) * Math.PI * 2, ph = phase * (1.6 + k * 0.5) + k * 2;
            const y = (s, sign) => { const x = s / steps; return mid + sign * A * Math.pow(Math.sin(Math.PI * x), 2) * Math.sin(x * f + ph); };
            g.beginPath();
            for (let s = 0; s <= steps; s++) g.lineTo((s / steps) * W_, y(s, -1));
            for (let s = steps; s >= 0; s--) g.lineTo((s / steps) * W_, y(s, 1));
            g.closePath();
            const t = k / 2;
            g.fillStyle = pal(t, 0.2); g.shadowBlur = 0; g.fill();
            glow(pal(t, 0.8), 10);
            g.strokeStyle = pal(t, 0.9); g.stroke();
          });
          g.shadowBlur = 0; g.fillStyle = pal(0.5, 0.25); g.fillRect(0, mid - 0.5, W_, 1);
        } else if (st === 'scope') {
          const mid = H / 2, amp = H * 0.45;
          let N = 256, at = (k) => Math.sin(k * 0.11 + phase * 3) * 0.35 * Math.sin(phase * 0.9) + Math.sin(k * 0.37 - phase * 5) * 0.15;
          if (an) {
            an.getByteTimeDomainData(td);
            // начинаем с перехода через ноль вверх — картинка не «бегает»
            let z = 0; while (z < td.length / 2 && !(td[z] < 128 && td[z + 1] >= 128)) z++;
            N = Math.min(512, td.length - z); at = (k) => (td[z + k] - 128) / 128;
          }
          g.shadowBlur = 0; g.fillStyle = pal(0.5, 0.18); g.fillRect(0, mid - 0.5, W_, 1);
          glow(pal(0.5, 0.9), 14);
          g.beginPath();
          for (let k = 0; k < N; k++) g.lineTo((k / (N - 1)) * W_, mid - Math.max(-1, Math.min(1, at(k) * gain)) * amp);
          g.strokeStyle = hgrad(1); g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();
        } else if (st === 'circle') {
          const cx = W_ / 2, cy = H / 2, R = Math.min(W_, H) / 2 - 2, r0 = R * 0.46;
          const bass = vals.slice(0, Math.max(1, n >> 3)).reduce((s, v) => s + v, 0) / Math.max(1, n >> 3);
          g.fillStyle = pal(0, 0.1 + bass * 0.18);
          g.beginPath(); g.arc(cx, cy, r0 * (0.72 + bass * 0.22), 0, Math.PI * 2); g.fill();
          g.strokeStyle = pal(0, 0.3); g.lineWidth = 1.5;
          g.beginPath(); g.arc(cx, cy, r0, 0, Math.PI * 2); g.stroke();
          g.lineCap = 'round'; g.lineWidth = Math.max(1.5, Math.min(5, ((Math.PI * 2 * r0) / n) * 0.55));
          for (let i = 0; i < n; i++) {
            // зеркально по кругу: басы сверху, верха снизу — без шва
            const m = Math.floor((1 - Math.abs((2 * i) / n - 1)) * (n - 1)), v = vals[m];
            const a = (i / n) * Math.PI * 2 - Math.PI / 2, l0 = r0 + 3, l1 = l0 + Math.max(1.5, v * (R - l0));
            const t = m / (n - 1);
            glow(pal(t, 0.7), 8);
            g.strokeStyle = pal(t, 0.95);
            g.beginPath(); g.moveTo(cx + Math.cos(a) * l0, cy + Math.sin(a) * l0); g.lineTo(cx + Math.cos(a) * l1, cy + Math.sin(a) * l1); g.stroke();
          }
          g.lineCap = 'butt';
        }
        g.shadowBlur = 0;
      };
      frame();
      return { destroy: () => cancelAnimationFrame(raf) };
    },
  });
})();
