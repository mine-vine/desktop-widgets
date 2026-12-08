// Демо-набор для картинок в README: обои, обложка трека и раскладка виджетов без личных данных.
// Запуск: node docs/capture/make-demo.js <папка>  → <папка>/wallpaper.png, cover.png, config.json
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const dir = path.resolve(process.argv[2] || 'demo');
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

// обложка трека
fs.writeFileSync(path.join(dir, 'cover.png'), png(300, 300, blobs([
  [0.2, 0.2, 0.7, 0.7, [255, 120, 60], 1],
  [0.9, 0.9, 0.7, 0.7, [220, 40, 150], 1],
  [0.5, 0.55, 0.18, 0.18, [255, 230, 200], 0.55],
], [40, 10, 60])));

const mk = (type, x, y, w, h, options) => ({ id: `${type}-demo`, type, x, y, w, h, options, style: {} });
const config = {
  version: 2,
  theme: {
    preset: 'custom', name: 'Матовое стекло', scale: 1, accent: '#a9b4ff', card: '#0b0b18', opacity: 0.32, text: '#ffffff',
    radius: 24, glass: 'frosted', blur: 30, border: true, glow: false, font: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif', liveGlass: 'off',
  },
  widgets: [
    mk('clock', 0, 0, 2, 2, { style: 'analog', seconds: true, sweep: 'smooth', h24: true, date: true }),
    mk('weather', 2, 0, 2, 2, { city: { name: 'Москва', lat: 55.7558, lon: 37.6173 }, units: 'c' }),
    mk('calendar', 4, 0, 2, 2, { weekStart: 'mon' }),
    mk('media', 0, 2, 4, 2, { showApp: true }),
    mk('pomodoro', 4, 2, 2, 2, { work: 25, rest: 5, longRest: 15, sound: true }),
    mk('system', 0, 4, 2, 2, { style: 'bars' }),
    mk('network', 2, 4, 2, 2, { bits: true }),
    mk('countdown', 4, 4, 2, 2, { title: 'Новый год', date: `${new Date().getFullYear() + 1}-01-01T00:00` }),
    mk('currency', 0, 6, 2, 2, { codes: ['USD', 'EUR', 'CNY'] }),
    mk('batteries', 2, 6, 4, 2, { showPc: true, max: 3 }),
    mk('worldclock', 12, 0, 2, 4, { zones: ['Europe/London', 'America/New_York', 'Asia/Tokyo'] }),
    mk('note', 12, 4, 2, 4, { text: 'Купить подарки\nЗаписаться в зал\nДоделать отчёт\nПозвонить бабушке', paper: 'theme', size: 15 }),
  ],
};
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config, null, 2));
console.log('демо готово:', dir);
