// Generates the PWA / iOS icons into public/ without any image dependencies.
// Run: npm run icons
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const BG = [0x00, 0x00, 0x00];
// Gold, shaded top-light to bottom-dark like brushed metal.
const GOLD_TOP = [0xf1, 0xdf, 0xb2];
const GOLD_BOTTOM = [0xa9, 0x84, 0x3f];

// Glyph in a 100×100 design space: a loaded barbell (bar, collars, plates).
// Everything sits within the central 64% so maskable crops are safe.
const SHAPES = [
  { x: 18, y: 47.5, w: 64, h: 5, r: 2.5 }, // bar
  { x: 22, y: 30, w: 7, h: 40, r: 3 }, // left outer plate
  { x: 30.5, y: 35, w: 5.5, h: 30, r: 2.5 }, // left inner plate
  { x: 71, y: 30, w: 7, h: 40, r: 3 }, // right outer plate
  { x: 64, y: 35, w: 5.5, h: 30, r: 2.5 }, // right inner plate
];

function insideRoundRect(px, py, { x, y, w, h, r }) {
  if (px < x || px > x + w || py < y || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

function render(size, scale = 1) {
  const SS = 4; // 4×4 supersampling for anti-aliasing
  const px = Buffer.alloc(size * size * 3);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let hits = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          // map to design space, scaled about the centre
          const u = (((i + (sx + 0.5) / SS) / size) * 100 - 50) / scale + 50;
          const v = (((j + (sy + 0.5) / SS) / size) * 100 - 50) / scale + 50;
          if (SHAPES.some((s) => insideRoundRect(u, v, s))) hits++;
        }
      }
      const a = hits / (SS * SS);
      const o = (j * size + i) * 3;
      const t = Math.min(1, Math.max(0, (((j / size) * 100 - 50) / scale + 50 - 30) / 40));
      for (let c = 0; c < 3; c++) {
        const fg = GOLD_TOP[c] * (1 - t) + GOLD_BOTTOM[c] * t;
        px[o + c] = Math.round(BG[c] * (1 - a) + fg * a);
      }
    }
  }
  return px;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // filter: none
    rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const targets = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.82],
  ['apple-touch-icon.png', 180, 1],
];
for (const [name, size, scale] of targets) {
  writeFileSync(join(OUT, name), png(size, render(size, scale)));
  console.log('wrote', name);
}

const rects = SHAPES.map((s) => `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.r}"/>`).join('');
writeFileSync(
  join(OUT, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0.3" x2="0" y2="0.7"><stop offset="0" stop-color="#f1dfb2"/><stop offset="1" stop-color="#a9843f"/></linearGradient></defs><rect width="100" height="100" rx="22" fill="#000"/><g fill="url(#g)">${rects}</g></svg>\n`,
);
console.log('wrote favicon.svg');
