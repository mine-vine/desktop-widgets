// Рисует иконку приложения (те же 4 плитки, что в трее, на тёмной подложке) → build/icon.ico и build/icon.png.
// Запуск: node build/make-icon.js (делается автоматически перед сборкой установщика).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SS = 4; // сглаживание: считаем 4×4 подвыборки на пиксель

// скруглённый прямоугольник в единицах 0..1
function inRound(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

const TILES = [[0.2, 0.2, 0.47, 0.47], [0.53, 0.2, 0.8, 0.47], [0.2, 0.53, 0.47, 0.8], [0.53, 0.53, 0.8, 0.8]];

function shade(x, y) {
  const t = TILES.findIndex(([x0, y0, x1, y1]) => inRound(x, y, x0, y0, x1, y1, 0.07));
  if (t === 0) return [74, 89, 240, 255];
  if (t > 0) return [246, 243, 248, 255];
  if (inRound(x, y, 0.04, 0.04, 0.96, 0.96, 0.22)) {
    const k = y; // лёгкий вертикальный градиент подложки
    return [Math.round(38 - 14 * k), Math.round(34 - 12 * k), Math.round(52 - 16 * k), 255];
  }
  return [0, 0, 0, 0];
}

function render(size) {
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const c = shade((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
      r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3];
    }
    const i = (y * size + x) * 4;
    if (a) { px[i] = Math.round(r / a); px[i + 1] = Math.round(g / a); px[i + 2] = Math.round(b / a); }
    px[i + 3] = Math.round(a / (SS * SS));
  }
  return px;
}

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const px = render(size);
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ICO с PNG внутри (поддерживается с Windows Vista)
const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = sizes.map(png);
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let off = head.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  head[e] = s & 255; head[e + 1] = s & 255; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(images[i].length, e + 8); head.writeUInt32LE(off, e + 12);
  off += images[i].length;
});
fs.writeFileSync(path.join(__dirname, 'icon.ico'), Buffer.concat([head, ...images]));
fs.writeFileSync(path.join(__dirname, 'icon.png'), images[sizes.length - 1]);
console.log('icon.ico / icon.png готовы');
