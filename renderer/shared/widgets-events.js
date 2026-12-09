'use strict';
/* Виджет «События»: свои события (из окна настройки) + календари по ICS-ссылке
   (Google, Outlook, Яндекс, Apple — у всех есть «секретный адрес в формате iCal»). */
(() => {
  const { esc, bus, L } = W;
  const q = (el, s) => el.querySelector(s);
  const DAY = 86400000;
  W.EVENT_COLORS = ['#4dabf7', '#ff6b6b', '#51cf66', '#fcc419', '#cc5de8', '#ff922b', '#20c997'];

  /* ---------- ICS ---------- */
  // Windows-имена часовых поясов (Outlook) → IANA
  const WIN_TZ = {
    'Russian Standard Time': 'Europe/Moscow', 'Kaliningrad Standard Time': 'Europe/Kaliningrad', 'Russia Time Zone 3': 'Europe/Samara',
    'Ekaterinburg Standard Time': 'Asia/Yekaterinburg', 'N. Central Asia Standard Time': 'Asia/Novosibirsk', 'North Asia Standard Time': 'Asia/Krasnoyarsk',
    'North Asia East Standard Time': 'Asia/Irkutsk', 'Vladivostok Standard Time': 'Asia/Vladivostok', 'Belarus Standard Time': 'Europe/Minsk',
    'FLE Standard Time': 'Europe/Kyiv', 'GMT Standard Time': 'Europe/London', 'W. Europe Standard Time': 'Europe/Berlin',
    'Central Europe Standard Time': 'Europe/Budapest', 'Romance Standard Time': 'Europe/Paris', 'E. Europe Standard Time': 'Europe/Chisinau',
    'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver',
    'Pacific Standard Time': 'America/Los_Angeles', 'China Standard Time': 'Asia/Shanghai', 'Tokyo Standard Time': 'Asia/Tokyo',
    'India Standard Time': 'Asia/Kolkata', 'Arabian Standard Time': 'Asia/Dubai', 'Turkey Standard Time': 'Europe/Istanbul',
    'Central Asia Standard Time': 'Asia/Almaty', 'West Asia Standard Time': 'Asia/Tashkent', 'UTC': 'UTC', 'Coordinated Universal Time': 'UTC',
  };
  const fmtCache = new Map();
  // смещение часового пояса tz в момент ts (мс)
  const tzOffset = (ts, tz) => {
    let f = fmtCache.get(tz);
    if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); fmtCache.set(tz, f); }
    const p = Object.fromEntries(f.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ts;
  };
  // «настенное» время в поясе tz → Date
  const zoned = (y, mo, d, h, mi, s, tz) => {
    const guess = Date.UTC(y, mo, d, h, mi, s);
    let t = guess - tzOffset(guess, tz);
    t = guess - tzOffset(t, tz);          // второй проход — на случай перехода на летнее время
    return new Date(t);
  };
  // DTSTART/DTEND/EXDATE → { date, allDay }
  const parseDate = (val, params) => {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(val.trim());
    if (!m) return null;
    const [, y, mo, d, h, mi, s = '0', z] = m;
    if (h === undefined || params.VALUE === 'DATE') return { date: new Date(+y, mo - 1, +d), allDay: true };
    if (z) return { date: new Date(Date.UTC(+y, mo - 1, +d, +h, +mi, +s)), allDay: false };
    const tzid = params.TZID && (WIN_TZ[params.TZID.replace(/^"|"$/g, '')] || params.TZID.replace(/^"|"$/g, ''));
    if (tzid) try { return { date: zoned(+y, mo - 1, +d, +h, +mi, +s, tzid), allDay: false }; } catch {}
    return { date: new Date(+y, mo - 1, +d, +h, +mi, +s), allDay: false };       // «плавающее» время = местное
  };
  const parseDuration = (v) => {
    const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v || '');
    if (!m) return 0;
    return (m[1] === '-' ? -1 : 1) * ((+m[2] || 0) * 7 * DAY + (+m[3] || 0) * DAY + (+m[4] || 0) * 3600000 + (+m[5] || 0) * 60000 + (+m[6] || 0) * 1000);
  };
  const unescapeText = (s) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

  W.parseICS = (text) => {
    const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
    const events = [];
    let cur = null;
    for (const line of lines) {
      if (line === 'BEGIN:VEVENT') { cur = { exdates: [] }; continue; }
      if (line === 'END:VEVENT') { if (cur?.start) events.push(cur); cur = null; continue; }
      if (!cur) continue;
      const m = /^([A-Za-z0-9-]+)((?:;[^:]*)?):(.*)$/.exec(line);
      if (!m) continue;
      const name = m[1].toUpperCase(), params = {};
      m[2].split(';').slice(1).forEach((p) => { const i = p.indexOf('='); if (i > 0) params[p.slice(0, i).toUpperCase()] = p.slice(i + 1); });
      const v = m[3];
      if (name === 'SUMMARY') cur.title = unescapeText(v);
      else if (name === 'LOCATION') cur.location = unescapeText(v);
      // ссылка на созвон: Google кладёт её в X-GOOGLE-CONFERENCE, Outlook/Teams — в описание, иные — в URL
      else if (name === 'DESCRIPTION') cur.description = unescapeText(v).slice(0, 4000);
      else if (name === 'URL') cur.url = v;
      else if (name === 'X-GOOGLE-CONFERENCE' || name === 'X-MICROSOFT-SKYPETEAMSMEETINGURL') cur.conf = v;
      else if (name === 'UID') cur.uid = v;
      else if (name === 'STATUS') cur.status = v.toUpperCase();
      else if (name === 'DTSTART') { const d = parseDate(v, params); if (d) { cur.start = d.date; cur.allDay = d.allDay; } }
      else if (name === 'DTEND') { const d = parseDate(v, params); if (d) cur.end = d.date; }
      else if (name === 'DURATION') cur.duration = parseDuration(v);
      else if (name === 'RRULE') cur.rrule = Object.fromEntries(v.split(';').map((p) => p.split('=')).map(([k, x]) => [k.toUpperCase(), x]));
      else if (name === 'EXDATE') v.split(',').forEach((x) => { const d = parseDate(x, params); if (d) cur.exdates.push(+d.date); });
      else if (name === 'RECURRENCE-ID') { const d = parseDate(v, params); if (d) cur.recurrenceId = +d.date; }
    }
    return events.filter((e) => e.status !== 'CANCELLED');
  };

  /* ---------- повторения (RRULE: DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY) ---------- */
  const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  // n-й (или с конца, n < 0) день недели wd в месяце mo (mo может выходить за 0–11)
  const nthWeekday = (y, mo, wd, n) => {
    const M = new Date(y, mo, 1).getMonth();
    if (n > 0) { const d = new Date(y, mo, 1); d.setDate(1 + ((wd - d.getDay() + 7) % 7) + (n - 1) * 7); return d.getMonth() === M ? d : null; }
    const d = new Date(y, mo + 1, 0); d.setDate(d.getDate() - ((d.getDay() - wd + 7) % 7) + (n + 1) * 7); return d.getMonth() === M ? d : null;
  };
  const withTime = (day, src) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), src.getHours(), src.getMinutes(), src.getSeconds());
  // все повторы события, начинающиеся в [from, to)
  function expand(ev, from, to) {
    const len = ev.end ? ev.end - ev.start : ev.duration || (ev.allDay ? DAY : 0);
    const out = [], skip = new Set(ev.exdates || []);
    const push = (s) => { if (!skip.has(+s) && s < to && +s + Math.max(len, 1) > +from) out.push({ ...ev, start: s, end: new Date(+s + len) }); };
    const r = ev.rrule;
    if (!r) { push(ev.start); return out; }
    const iv = Math.max(1, +r.INTERVAL || 1), count = +r.COUNT || Infinity;
    // UNTIL только датой (так пишут многие календари) — включительно до конца дня
    const u = r.UNTIL ? parseDate(r.UNTIL, {}) : null, until = u ? (u.allDay ? new Date(+u.date + DAY - 1) : u.date) : null;
    const byday = (r.BYDAY || '').split(',').filter(Boolean).map((x) => ({ n: +(x.slice(0, -2) || 0), wd: WD[x.slice(-2)] }));
    let n = 0;
    const emit = (s) => { if (s < ev.start) return true; if ((until && s > until) || n >= count || s >= to) return false; n++; push(s); return true; };
    const base = ev.start;
    // без COUNT считать повторы не нужно — сразу перескакиваем к началу окна (старые ежедневные события)
    let i0 = 0;
    if (!r.COUNT && from > base) {
      const gap = from - base, months = (from.getFullYear() - base.getFullYear()) * 12 + from.getMonth() - base.getMonth();
      i0 = Math.max(0, Math.floor({ DAILY: gap / DAY, WEEKLY: gap / (7 * DAY), MONTHLY: months, YEARLY: months / 12 }[r.FREQ] / iv || 0) - 1);
    }
    for (let i = i0; i < i0 + 3000; i++) {
      if (r.FREQ === 'DAILY') { if (!emit(new Date(base.getFullYear(), base.getMonth(), base.getDate() + i * iv, base.getHours(), base.getMinutes(), base.getSeconds()))) break; }
      else if (r.FREQ === 'WEEKLY') {
        const wk = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay() + i * 7 * iv);
        const days = byday.length ? byday.map((b) => b.wd).sort((a, b) => a - b) : [base.getDay()];
        let go = true;
        for (const wd of days) { if (!emit(withTime(new Date(wk.getFullYear(), wk.getMonth(), wk.getDate() + wd), base))) { go = false; break; } }
        if (!go) break;
      } else if (r.FREQ === 'MONTHLY') {
        const y = base.getFullYear(), mo = base.getMonth() + i * iv;
        let days;
        if (byday.length) days = byday.map((b) => nthWeekday(y, mo, b.wd, b.n || 1)).filter(Boolean);
        else {
          const md = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : [base.getDate()];
          days = md.map((d) => (d > 0 ? new Date(y, mo, d) : new Date(y, mo + 1, d + 1))).filter((d) => d.getMonth() === ((mo % 12) + 12) % 12);
        }
        let go = true;
        for (const d of days.sort((a, b) => a - b)) if (!emit(withTime(d, base))) { go = false; break; }
        if (!go) break;
      } else if (r.FREQ === 'YEARLY') {
        const d = new Date(base.getFullYear() + i * iv, base.getMonth(), base.getDate(), base.getHours(), base.getMinutes(), base.getSeconds());
        if (d.getDate() === base.getDate() && !emit(d)) break;          // 29 февраля — только в високосные
      } else { push(base); break; }
    }
    return out;
  }
  W.expandEvents = (list, from, to) => {
    // перенесённые повторы (RECURRENCE-ID) заменяют исходные
    const moved = new Map();
    list.forEach((e) => { if (e.recurrenceId && e.uid) (moved.get(e.uid) || moved.set(e.uid, new Set()).get(e.uid)).add(e.recurrenceId); });
    return list.flatMap((e) => expand(e.recurrenceId || !moved.has(e.uid) ? e : { ...e, exdates: [...(e.exdates || []), ...moved.get(e.uid)] }, from, to));
  };


  // свои события из настроек → формат ICS-событий (без цвета — берётся акцент темы)
  const ownEvents = (items) => (items || []).filter((x) => x.title && x.date).map((x) => {
    const [y, mo, d] = x.date.split('-').map(Number), [h, mi] = (x.time || '00:00').split(':').map(Number);
    const rr = { weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' }[x.repeat];
    return { title: x.title, start: new Date(y, mo - 1, d, h, mi), allDay: !x.time, duration: x.time ? 3600000 : DAY, rrule: rr ? { FREQ: rr } : null, color: x.color || null, own: true, itemId: x.id, join: x.link || null };
  });

  /* ---------- загрузка календарей (через главный процесс: CORS) ---------- */
  const feedCache = new Map();     // url → { t, events, error }
  const inflight = new Map();      // url → Promise: календарь и события грузят одну ссылку один раз
  const feedKey = (url) => 'ics:' + url;
  function loadFeed(url, force) {
    const c = feedCache.get(url);
    if (c && !force && Date.now() - c.t < 15 * 60 * 1000) return Promise.resolve(c);
    if (inflight.has(url)) return inflight.get(url);
    const p = (async () => {
      try {
        const text = await window.api.fetchText(url);
        const r = { t: Date.now(), events: W.parseICS(text) };
        try { localStorage.setItem(feedKey(url), text.length < 4e6 ? text : ''); } catch {}
        return r;
      } catch {
        // нет сети — показываем то, что загрузили в прошлый раз
        const saved = localStorage.getItem(feedKey(url));
        return { t: Date.now(), events: saved ? W.parseICS(saved) : [], error: true };
      }
    })().then((r) => { feedCache.set(url, r); inflight.delete(url); return r; });
    inflight.set(url, p);
    return p;
  }

  /* ---------- общий источник событий: виджеты «События» и «Календарь» ---------- */
  // id виджета → { items, feeds }. «Календарь» показывает события всех источников, «События» — только свои.
  const sources = new Map();
  let changedT = 0;
  const changed = () => { clearTimeout(changedT); changedT = setTimeout(() => bus.emit('events-changed'), 50); };
  W.eventSource = (id, o) => {
    const items = (o && o.items) || [], feeds = ((o && o.feeds) || []).filter((f) => f.url);
    const key = JSON.stringify([items, feeds]), cur = sources.get(id);
    if (!items.length && !feeds.length) { if (cur) { sources.delete(id); changed(); } return; }
    if (cur?.key === key) return;
    sources.set(id, { items, feeds, key });
    changed();
  };
  // все повторы событий в [from, to) → { list, errors }; ids — только эти источники
  W.eventsBetween = async (from, to, ids, force) => {
    const use = [...sources.entries()].filter(([id]) => !ids || ids.includes(id));
    let all = [];
    const errors = [];
    await Promise.all(use.map(async ([id, s]) => {
      all = all.concat(W.expandEvents(ownEvents(s.items), from, to).map((e) => ({ ...e, owner: id })));
      const res = await Promise.all(s.feeds.map((f) => loadFeed(f.url, force)));
      res.forEach((r, i) => {
        const f = s.feeds[i], color = f.color || W.EVENT_COLORS[i % W.EVENT_COLORS.length];
        if (r.error) errors.push(f.name || L('календарь', 'calendar'));
        all = all.concat(W.expandEvents(r.events, from, to).map((e) => ({ ...e, color, src: f.name || '' })));
      });
    }));
    return { list: all.sort((a, b) => a.start - b.start || b.allDay - a.allDay), errors };
  };
  W.hasEventSources = () => sources.size > 0;
  // события по дням: 'Mon Dec 08 2026' → [события] (многодневные — в каждый свой день)
  W.eventsByDay = (list) => {
    const m = new Map();
    for (const e of list) {
      const d = new Date(e.start); d.setHours(0, 0, 0, 0);
      let k = 0;
      do { const key = d.toDateString(); (m.get(key) || m.set(key, []).get(key)).push(e); d.setDate(d.getDate() + 1); k++; } while (k < 40 && d < e.end);
    }
    return m;
  };

  const sameDay = (a, b) => a.toDateString() === b.toDateString();
  const timeFmt = (d) => d.toLocaleTimeString(W.locale, { hour: W.lang === 'en' ? 'numeric' : '2-digit', minute: '2-digit' });
  W.eventTime = timeFmt;
  const dayLabel = (d) => {
    const today = new Date(), tm = new Date(today); tm.setDate(tm.getDate() + 1);
    if (sameDay(d, today)) return L('Сегодня', 'Today');
    if (sameDay(d, tm)) return L('Завтра', 'Tomorrow');
    return d.toLocaleDateString(W.locale, { weekday: 'short', day: 'numeric', month: 'short' });
  };
  const inText = (ms) => {
    const m = Math.round(ms / 60000);
    if (m < 60) return L(`через ${m} мин`, `in ${m} min`);
    const h = Math.floor(m / 60), r = m % 60;
    return L(`через ${h} ч${r ? ' ' + r + ' мин' : ''}`, `in ${h}h${r ? ' ' + r + 'm' : ''}`);
  };
  // строки списка событий (общие для «Событий» и «Календаря»); days = false — без заголовков дней
  W.eventRowsHTML = (list, { now = new Date(), days = true, max = 60 } = {}) => {
    let html = '', last = '';
    for (const e of list.slice(0, max)) {
      const day = e.start < now && !e.allDay ? now : e.start, key = day.toDateString();
      if (days && key !== last) { html += `<div class="ev-day">${esc(dayLabel(day))}</div>`; last = key; }
      const live = !e.allDay && e.start <= now && e.end > now, soon = !e.allDay && e.start > now && e.start - now < 3 * 3600000;
      const when = e.allDay ? L('весь день', 'all day') : timeFmt(e.start);
      const sub = live ? `<b class="live">${L('сейчас', 'now')}</b>` : soon ? `<b>${inText(e.start - now)}</b>` : esc(e.location || e.src || '');
      html += `<div class="ev ${live ? 'is-live' : ''}" style="--c:${e.color || 'var(--accent)'}"><i></i><span class="tm ${e.allDay ? 'ad' : ''}">${when}</span><span class="tt"><span class="nm">${esc(e.title || L('Без названия', 'Untitled'))}</span>${sub ? `<span class="sb">${sub}</span>` : ''}</span></div>`;
    }
    return html;
  };
  // ссылка на онлайн-встречу (Zoom, Google Meet, Teams, Телемост, Webex, Jitsi) — для кнопки «Подключиться»
  const MEET = /https?:\/\/[^\s"'<>]*?(?:zoom\.us\/(?:j|my|w|s)\/|meet\.google\.com\/|teams\.microsoft\.com\/(?:l\/meetup-join|meet)|teams\.live\.com\/meet|telemost\.yandex\.(?:ru|com)\/|[\w.-]*webex\.com\/|meet\.jit\.si\/)[^\s"'<>]*/i;
  W.meetingLink = (e) => {
    if (e.join && /^https?:\/\//i.test(e.join)) return e.join;   // своё событие: ссылку указали явно — любую
    for (const s of [e.conf, e.url, e.location, e.description, e.title]) {
      const m = s && MEET.exec(s);
      if (m) return m[0].replace(/[).,;>\]]+$/, '');
    }
    return null;
  };
  W.isUpcoming = (e, now = new Date()) => e.end > now || (e.allDay && sameDay(e.start, now));

  W.define('events', {
    name: L('События', 'Events'), icon: '🗓️', desc: L('Ближайшие встречи: свои и из Google, Outlook, Яндекс Календаря', 'Upcoming events: your own and from Google, Outlook, iCloud'),
    sizes: [[2, 2], [2, 4], [4, 2], [4, 4]],
    defaults: { title: '', items: [], feeds: [], days: 14, remind: 10 },
    options: [
      { key: 'items', label: L('Свои события', 'Your events'), type: 'events' },
      { key: 'feeds', label: L('Календари по ссылке (ICS)', 'Calendars by link (ICS)'), type: 'feeds' },
      { key: 'days', label: L('Показывать на', 'Show the next'), type: 'select', choices: [[3, L('3 дня', '3 days')], [7, L('неделю', 'week')], [14, L('2 недели', '2 weeks')], [30, L('месяц', 'month')], [90, L('3 месяца', '3 months')]] },
      { key: 'remind', label: L('Уведомление', 'Notification'), type: 'select', choices: [[0, L('Не напоминать', 'Off')], [5, L('За 5 минут', '5 minutes before')], [10, L('За 10 минут', '10 minutes before')], [15, L('За 15 минут', '15 minutes before')], [30, L('За 30 минут', '30 minutes before')], [60, L('За час', '1 hour before')]] },
      { key: 'title', label: L('Заголовок', 'Title'), type: 'text' },
    ],
    mount(el, ctx) {
      el.innerHTML = `<div class="ev-head"><span class="ev-t"></span><span class="ev-date"></span></div><div class="ev-list"></div><div class="ev-foot"></div>`;
      let list = [], errors = [], token = 0;
      const fired = new Set(JSON.parse(localStorage.getItem('evn:' + ctx.id) || '[]'));
      const render = () => {
        const o = ctx.options, now = new Date();
        q(el, '.ev-t').textContent = o.title || L('События', 'Events');
        { const s = now.toLocaleDateString(W.locale, { weekday: 'long', day: 'numeric', month: 'long' }); q(el, '.ev-date').textContent = s[0].toUpperCase() + s.slice(1); }
        const upcoming = list.filter((e) => W.isUpcoming(e, now));
        const box = q(el, '.ev-list');
        if (!upcoming.length) {
          const empty = !(o.items || []).length && !(o.feeds || []).length;
          box.innerHTML = `<div class="ev-empty">${empty ? L('Добавьте событие или подключите календарь в настройках виджета', 'Add an event or connect a calendar in the widget settings') : L('Ближайших событий нет', 'No upcoming events')}</div>`;
        } else box.innerHTML = W.eventRowsHTML(upcoming, { now });
        q(el, '.ev-foot').textContent = errors.length ? `${L('Не обновилось', 'Not updated')}: ${errors.join(', ')}` : '';
        // уведомления (только рабочий стол)
        if (!ctx.preview && +o.remind) {
          for (const e of upcoming) {
            if (e.allDay) continue;
            const left = e.start - now, k = `${+e.start}|${e.title}`;
            if (left > 0 && left <= o.remind * 60000 && !fired.has(k)) {
              fired.add(k);
              new Notification(e.title || L('Событие', 'Event'), { body: `${timeFmt(e.start)} · ${inText(left)}${e.location ? ' · ' + e.location : ''}` });
              localStorage.setItem('evn:' + ctx.id, JSON.stringify([...fired].slice(-200)));
            }
          }
        }
      };
      const load = async (force) => {
        const my = ++token, now = new Date();
        const from = new Date(now.getFullYear(), now.getMonth(), now.getDate()), to = new Date(+from + (+ctx.options.days || 14) * DAY);
        W.eventSource(ctx.id, ctx.options);
        const r = await W.eventsBetween(from, to, [ctx.id], force);
        if (my !== token) return;
        list = r.list; errors = r.errors;
        render();
      };
      load();
      const tick = setInterval(render, 30000);                        // «через 5 мин», «сейчас», уведомления
      const reload = setInterval(() => load(true), 15 * 60 * 1000);   // календари — раз в 15 минут
      return {
        update: () => load(),
        destroy() { clearInterval(tick); clearInterval(reload); W.eventSource(ctx.id, null); },
      };
    },
  });
})();
