/* Generates the PWA PNG icons at build time (pure Node, no dependencies).
   The GitHub connector used to publish this repo is text-only, so binary
   PNGs cannot be committed reliably; Vercel runs this via buildCommand
   (see vercel.json) and the generated icons ship with every deployment.
   Design matches icons/icon.svg: gold coin + chart arrow on dark navy. */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const BG = [11, 18, 32], GOLD = [245, 179, 1], GOLD_L = [255, 207, 51], INK = [11, 18, 32], SKY = [56, 189, 248];
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function inTri(px, py, a, b, c) {
  const s = (p, q, r) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
  const d1 = s([px, py], a, b), d2 = s([px, py], b, c), d3 = s([px, py], c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
function render(size, padFrac) {
  const SS = 3, S = size * SS;
  const out = Buffer.alloc(size * size * 4);
  const p = padFrac, box = 1 - 2 * p;
  const X = f => p + f * box, Y = f => p + f * box;
  const pts = [[150, 330], [220, 260], [275, 295], [365, 180]].map(([x, y]) => [X(x / 512), Y(y / 512)]);
  const tri = [[365, 148], [384, 228], [302, 206]].map(([x, y]) => [X(x / 512), Y(y / 512)]);
  const lineHalf = (34 / 512 * box) / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const fx = (x * SS + sx + 0.5) / S, fy = (y * SS + sy + 0.5) / S;
      let col = BG;
      // soft sky glow, top right
      const gd = Math.hypot(fx - 0.82, fy - 0.10);
      if (gd < 0.55) { const a = 0.16 * (1 - gd / 0.55); col = col.map((v, i) => v + (SKY[i] - v) * a); }
      const cd = Math.hypot(fx - X(0.5), fy - Y(0.5));
      if (cd < 0.335 * box) col = GOLD;
      if (cd < 0.275 * box) col = GOLD_L;
      for (let i = 0; i < pts.length - 1; i++)
        if (distSeg(fx, fy, ...pts[i], ...pts[i + 1]) < lineHalf) col = INK;
      if (inTri(fx, fy, ...tri)) col = INK;
      r += col[0]; g += col[1]; b += col[2];
    }
    const o = (y * size + x) * 4, n = SS * SS;
    out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
  }
  return encodePng(size, out);
}
const dir = path.join(__dirname, 'icons');
fs.mkdirSync(dir, { recursive: true });
for (const [name, size, pad] of [
  ['icon-192.png', 192, 0.02],
  ['icon-512.png', 512, 0.02],
  ['icon-maskable-512.png', 512, 0.14],
  ['apple-touch-icon.png', 180, 0.02],
]) {
  fs.writeFileSync(path.join(dir, name), render(size, pad));
  console.log('generated icons/' + name);
}
