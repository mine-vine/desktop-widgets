// Проверка разбора календарей (W.parseICS / W.expandEvents) в node, без Electron: npm test
process.env.TZ = 'Europe/Moscow';
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
const W = { L: (ru) => ru, esc: (s) => s, bus: { on() {}, emit() {} }, define() {}, locale: 'ru-RU' };
const ctx = vm.createContext({ W, window: { api: {} }, console, Intl, Date, Map, Set, Math, JSON, Object, Promise, localStorage: { getItem() {}, setItem() {} } });
vm.runInContext(fs.readFileSync(path.join(root, 'renderer/shared/widgets-events.js'), 'utf8'), ctx);

let fail = 0;
const eq = (name, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : `\n     got ${JSON.stringify(a)}\n     exp ${JSON.stringify(b)}`)); };
const fmt = (d) => { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

const ics = [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', 'UID:a1', 'SUMMARY:Стендап\\, ежедневно', 'DTSTART;TZID=Europe/Moscow:20261201T100000', 'DTEND;TZID=Europe/Moscow:20261201T101500',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR', 'EXDATE;TZID=Europe/Moscow:20261209T100000', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:a1', 'RECURRENCE-ID;TZID=Europe/Moscow:20261211T100000', 'SUMMARY:Стендап (перенос)', 'DTSTART;TZID=Europe/Moscow:20261211T120000', 'DTEND;TZID=Europe/Moscow:20261211T121500', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:b2', 'SUMMARY:Звонок', 'DTSTART:20261208T150000Z', 'DURATION:PT45M', 'LOCATION:Zoom', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:c3', 'SUMMARY:День рождения', 'DTSTART;VALUE=DATE:20101212', 'RRULE:FREQ=YEARLY', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:d4', 'SUMMARY:Outlook встреча', 'DTSTART;TZID="Pacific Standard Time":20261210T090000', 'DTEND;TZID="Pacific Standard Time":20261210T100000', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:e5', 'SUMMARY:Отменено', 'STATUS:CANCELLED', 'DTSTART:20261209T100000Z', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:f6', 'SUMMARY:Длинное назв', ' ание со сгибом', 'DTSTART:20261213T080000Z', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:g7', 'SUMMARY:Каждый второй вторник', 'DTSTART:20260101T070000Z', 'RRULE:FREQ=MONTHLY;BYDAY=2TU', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:h8', 'SUMMARY:Последняя пятница', 'DTSTART;VALUE=DATE:20260130', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:i9', 'SUMMARY:Ежедневно до 10-го', 'DTSTART;TZID=Europe/Moscow:20180101T090000', 'RRULE:FREQ=DAILY;UNTIL=20261210', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:j10', 'SUMMARY:3 раза', 'DTSTART:20261207T060000Z', 'RRULE:FREQ=DAILY;COUNT=3;INTERVAL=2', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

const evs = ctx.W.parseICS(ics);
eq('count (cancelled dropped)', evs.length, 10);
eq('unescape comma', evs[0].title, 'Стендап, ежедневно');
eq('folded line', evs.find((e) => e.uid === 'f6').title, 'Длинное название со сгибом');
eq('Windows TZ → PST 09:00 = 20:00 MSK', fmt(evs.find((e) => e.uid === 'd4').start), '2026-12-10 20:00');
eq('UTC Z → MSK', fmt(evs.find((e) => e.uid === 'b2').start), '2026-12-08 18:00');

const from = new Date(2026, 11, 7), to = new Date(2026, 11, 21);
const out = ctx.W.expandEvents(evs, from, to).sort((a, b) => a.start - b.start).map((e) => `${fmt(e.start)} ${e.title}`);
console.log(out.join('\n'));
const has = (s) => out.includes(s);
eq('weekly Mon 7', has('2026-12-07 10:00 Стендап, ежедневно'), true);
eq('EXDATE Wed 9 removed', has('2026-12-09 10:00 Стендап, ежедневно'), false);
eq('RECURRENCE-ID: Fri 11 moved to 12:00', [has('2026-12-11 10:00 Стендап, ежедневно'), has('2026-12-11 12:00 Стендап (перенос)')], [false, true]);
eq('duration end', fmt(ctx.W.expandEvents([evs.find((e) => e.uid === 'b2')], from, to)[0].end), '2026-12-08 18:45');
eq('yearly all-day from 2010', has('2026-12-12 00:00 День рождения'), true);
eq('2nd Tuesday Dec = 8th', has('2026-12-08 10:00 Каждый второй вторник'), true);
eq('last Friday Dec = 25th', has('2026-12-25 00:00 Последняя пятница'), false); // вне окна
eq('daily since 2018, UNTIL date inclusive', out.filter((s) => s.endsWith('Ежедневно до 10-го')).map((s) => s.slice(8, 10)), ['07', '08', '09', '10']);
eq('COUNT=3 INTERVAL=2', out.filter((s) => s.endsWith('3 раза')).map((s) => s.slice(8, 10)), ['07', '09', '11']);
const lf = ctx.W.expandEvents(evs, new Date(2026, 11, 20), new Date(2027, 0, 5)).filter((e) => e.uid === 'h8').map((e) => fmt(e.start));
eq('last Friday Dec 25', lf, ['2026-12-25 00:00']);
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
