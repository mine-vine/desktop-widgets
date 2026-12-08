// Демо-набор для картинок в README: обои, обложка трека и раскладка виджетов без личных данных.
// Запуск: node docs/capture/make-demo.js <папка> [ru|en]  → <папка>/wallpaper.png, cover*.png, config.json
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const dir = path.resolve(process.argv[2] || 'demo');
const EN = process.argv[3] === 'en', T = (ru, en) => (EN ? en : ru);
fs.mkdirSync(dir, { recursive: true });

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
// shade(x, y) → [r, g, b] в 0..255 для точки в долях 0..1
function png(w, h, shade) {
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = shade(x / w, y / h), i = y * (w * 3 + 1) + 1 + x * 3;
    raw[i] = c[0]; raw[i + 1] = c[1]; raw[i + 2] = c[2];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const blobs = (list, base) => (x, y) => {
  let [r, g, b] = base;
  for (const [cx, cy, rx, ry, col, k] of list) {
    const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2, a = Math.exp(-d) * k;
    r += col[0] * a; g += col[1] * a; b += col[2] * a;
  }
  const n = (Math.random() - 0.5) * 5; // лёгкое зерно против полос в градиенте
  return [clamp(r + n), clamp(g + n), clamp(b + n)];
};

// обои: тёмное «северное сияние»
fs.writeFileSync(path.join(dir, 'wallpaper.png'), png(2560, 1600, blobs([
  [0.12, 0.95, 0.32, 0.30, [40, 80, 230], 0.75],
  [0.58, 0.62, 0.22, 0.28, [130, 50, 220], 0.6],
  [0.86, 0.18, 0.24, 0.20, [10, 170, 160], 0.55],
  [0.98, 0.95, 0.20, 0.22, [230, 60, 140], 0.55],
  [0.40, 0.08, 0.18, 0.12, [70, 110, 240], 0.35],
], [5, 6, 14])));

// обложки треков: тёплая, синяя, зелёная — акцент виджетов подстраивается под каждую
const covers = [
  [[[0.2, 0.2, 0.7, 0.7, [255, 120, 60], 1], [0.9, 0.9, 0.7, 0.7, [220, 40, 150], 1], [0.5, 0.55, 0.18, 0.18, [255, 230, 200], 0.55]], [40, 10, 60]],
  [[[0.25, 0.8, 0.7, 0.6, [20, 120, 255], 1], [0.85, 0.15, 0.6, 0.6, [40, 220, 255], 0.9], [0.5, 0.45, 0.15, 0.15, [220, 240, 255], 0.5]], [5, 15, 50]],
  [[[0.15, 0.3, 0.6, 0.7, [40, 200, 90], 1], [0.9, 0.85, 0.7, 0.6, [190, 230, 40], 0.8], [0.55, 0.5, 0.16, 0.16, [235, 255, 220], 0.45]], [5, 35, 20]],
];
covers.forEach(([b, base], i) => fs.writeFileSync(path.join(dir, i ? `cover${i + 1}.png` : 'cover.png'), png(300, 300, blobs(b, base))));

// свои события относительно сегодняшнего дня
const p2 = (n) => String(n).padStart(2, '0');
const day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const soon = (min) => { const d = new Date(Date.now() + min * 60000); d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5); return d; };
const s1 = soon(25), s2 = soon(120);
const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, hm = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const events = [
  { id: 'e1', title: T('Созвон с командой', 'Team sync'), date: iso(s1), time: hm(s1), repeat: 'none', color: '#4dabf7' },
  { id: 'e2', title: T('Спортзал', 'Gym'), date: iso(s2), time: hm(s2), repeat: 'weekly', color: '#51cf66' },
  { id: 'e3', title: T('Обед с Аней', 'Lunch with Anna'), date: day(1), time: '13:00', repeat: 'none', color: '#ff922b' },
  { id: 'e4', title: T('День рождения мамы', 'Mom’s birthday'), date: day(2), time: '', repeat: 'yearly', color: '#ff6b6b' },
  { id: 'e5', title: T('Сдать отчёт', 'Report due'), date: day(3), time: '11:00', repeat: 'none', color: '#cc5de8' },
  { id: 'e6', title: T('Стоматолог', 'Dentist'), date: day(5), time: '09:40', repeat: 'none', color: '#20c997' },
];

const mk = (type, x, y, w, h, options) => ({ id: `${type}-demo`, type, x, y, w, h, options, style: {} });
const config = {
  version: 2,
  theme: {
    preset: 'custom', name: T('Матовое стекло', 'Frosted glass'), scale: 1, accent: '#a9b4ff', card: '#0b0b18', opacity: 0.32, text: '#ffffff',
    radius: 24, glass: 'frosted', blur: 30, border: true, glow: false, font: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif', liveGlass: 'off', coverAccent: true,
  },
  lang: EN ? 'en' : 'ru',
  widgets: [
    mk('clock', 0, 0, 2, 2, { style: 'analog', seconds: true, sweep: 'smooth', h24: true, date: true }),
    mk('weather', 2, 0, 2, 2, { city: EN ? { name: 'London', lat: 51.5072, lon: -0.1276 } : { name: 'Москва', lat: 55.7558, lon: 37.6173 }, units: 'c' }),
    mk('calendar', 4, 0, 2, 2, { weekStart: EN ? 'sun' : 'mon', events: 'all', items: [], feeds: [] }),
    mk('media', 0, 2, 4, 2, { showApp: true }),
    mk('pomodoro', 4, 2, 2, 2, { work: 25, rest: 5, longRest: 15, sound: true }),
    mk('system', 0, 4, 2, 2, { style: 'bars' }),
    mk('network', 2, 4, 2, 2, { bits: true }),
    mk('countdown', 4, 4, 2, 2, { title: T('Новый год', 'New Year'), date: `${new Date().getFullYear() + 1}-01-01T00:00` }),
    mk('worldclock', 0, 6, 2, 2, { zones: EN ? ['America/New_York', 'Asia/Tokyo', 'Australia/Sydney'] : ['Europe/London', 'America/New_York', 'Asia/Tokyo'] }),
    mk('batteries', 2, 6, 4, 2, { showPc: true, max: 3 }),
    mk('events', 12, 0, 2, 4, { title: '', items: events, feeds: [], days: 14, remind: 0 }),
    mk('note', 12, 4, 2, 4, { text: T('Купить подарки\nЗаписаться в зал\nДоделать отчёт\nПозвонить бабушке', 'Buy gifts\nBook the gym\nFinish the report\nCall grandma'), paper: 'theme', size: 15 }),
  ],
};
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config, null, 2));
console.log('демо готово:', dir);
