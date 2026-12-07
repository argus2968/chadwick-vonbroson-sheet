// Draws the Grimoire theme's vellum: a seamless tile of mottling and fibre (opaque WebP).
// The tile is drawn at GAIN times its real strength, because a lossy codec flattens detail that is
// only a few percent of the range. The stylesheet lays a veil of the stock colour over it
// (src/styles/theme-grimoire.css: --g-veil, 1 - 1/GAIN), which brings it back to strength and lets
// any stock tint (the page, a field) carry the same grain. Headless; no window.
//
//   node scripts/design/grimoire-vellum.mjs            writes src/assets/grimoire/vellum.webp
//   node scripts/design/grimoire-vellum.mjs --stock=#eadcb9 --q=0.6     another stock colour or WebP quality
//   node scripts/design/grimoire-vellum.mjs --preview --out=<dir>       also a preview PNG with 11 px type on it
//
// What is drawn (all seeded, so the file is the same every run):
//   - mottling: tileable fractal value noise at five scales (512 to 32 px), darkening the stock a
//     few percent toward tan where it is high and lifting it toward ivory where it is low
//   - fibre: sparse short curved hairs, some darker, some lighter than the stock, in every direction
//   - no per-pixel speckle: the stock has to stay quiet under 11 px type
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(root, 'src', 'assets', 'grimoire');
const SIZE = 1024;
const QUALITY = Number((process.argv.find((a) => a.startsWith('--q=')) ?? '--q=0.6').slice(4));
const GAIN = Number((process.argv.find((a) => a.startsWith('--gain=')) ?? '--gain=7').slice(7));
const STOCK = (process.argv.find((a) => a.startsWith('--stock=')) ?? '--stock=#eadcb9').slice(8);

const draw = ({ SIZE, QUALITY, STOCK, GAIN }) => {
  const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  // tileable value noise: a lattice of `cells` x `cells` random values, wrapped, smooth-stepped
  const lattice = (cells, seed) => {
    const R = rng(seed);
    const g = new Float32Array(cells * cells);
    for (let i = 0; i < g.length; i++) g[i] = R() * 2 - 1;
    const s = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    return (x, y) => {
      const fx = (x / SIZE) * cells;
      const fy = (y / SIZE) * cells;
      const x0 = Math.floor(fx) % cells;
      const y0 = Math.floor(fy) % cells;
      const x1 = (x0 + 1) % cells;
      const y1 = (y0 + 1) % cells;
      const tx = s(fx - Math.floor(fx));
      const ty = s(fy - Math.floor(fy));
      const a = g[y0 * cells + x0] * (1 - tx) + g[y0 * cells + x1] * tx;
      const b = g[y1 * cells + x0] * (1 - tx) + g[y1 * cells + x1] * tx;
      return a * (1 - ty) + b * ty;
    };
  };
  const layers = [[2, 0.9, 11], [4, 1, 23], [8, 0.55, 37], [16, 0.3, 53], [32, 0.16, 71]].map(([c, a, seed]) => [lattice(c, seed), a]);
  const norm = layers.reduce((n, [, a]) => n + a, 0);
  const warp = lattice(3, 97);
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  const d = img.data;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      // a little domain warp, so the clouds are not axis-aligned blobs
      const w = warp(x, y) * 26;
      let m = 0;
      for (const [f, a] of layers) m += f((x + w + SIZE) % SIZE, (y - w + SIZE) % SIZE) * a;
      m /= norm * 0.62; // about -1..1
      const i = (y * SIZE + x) * 4;
      if (m > 0) {
        // toward tan: a warm brown laid thin
        d[i] = 122; d[i + 1] = 84; d[i + 2] = 38;
        d[i + 3] = Math.min(255, Math.round((m * m * 0.1 + m * 0.025) * GAIN * 255));
      } else {
        // toward ivory
        d[i] = 255; d[i + 1] = 250; d[i + 2] = 236;
        d[i + 3] = Math.min(255, Math.round(-m * 0.085 * GAIN * 255));
      }
    }
  }
  // the mottling is an overlay; it is laid on the stock colour, so the tile is opaque
  const over = document.createElement('canvas');
  over.width = over.height = SIZE;
  over.getContext('2d').putImageData(img, 0, 0);
  ctx.fillStyle = STOCK;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(over, 0, 0);
  // fibre: short curved hairs. Each is drawn at the nine tile offsets so the edges match.
  const R = rng(4242);
  const hair = (n, len0, len1, colour, a0, a1, w0, w1) => {
    for (let k = 0; k < n; k++) {
      const x = R() * SIZE, y = R() * SIZE;
      const ang = R() * Math.PI * 2;
      const len = len0 + R() * R() * (len1 - len0);
      const bend = (R() - 0.5) * len * 0.5;
      const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
      const mx = (x + ex) / 2 - Math.sin(ang) * bend, my = (y + ey) / 2 + Math.cos(ang) * bend;
      ctx.strokeStyle = colour.replace('A', Math.min(1, (a0 + R() * (a1 - a0)) * GAIN).toFixed(3));
      ctx.lineWidth = w0 + R() * (w1 - w0);
      ctx.lineCap = 'round';
      for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) {
        if (Math.max(x, ex, mx) + ox < -2 || Math.min(x, ex, mx) + ox > SIZE + 2 || Math.max(y, ey, my) + oy < -2 || Math.min(y, ey, my) + oy > SIZE + 2) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(mx + ox, my + oy, ex + ox, ey + oy);
        ctx.stroke();
      }
    }
  };
  hair(380, 6, 30, 'rgba(96,62,24,A)', 0.05, 0.12, 0.5, 0.9);
  hair(300, 5, 26, 'rgba(255,249,232,A)', 0.08, 0.2, 0.5, 0.95);
  hair(26, 40, 100, 'rgba(110,74,30,A)', 0.03, 0.06, 0.5, 0.75);
  return c.toDataURL('image/webp', QUALITY);
};

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 });
const url = await page.evaluate(draw, { SIZE, QUALITY, STOCK, GAIN });
const buf = Buffer.from(url.split(',')[1], 'base64');
writeFileSync(path.join(out, 'vellum.webp'), buf);
console.log(`vellum.webp ${buf.length} bytes (${SIZE} px tile, quality ${QUALITY}, gain ${GAIN}: veil ${(100 * (1 - 1 / GAIN)).toFixed(1)}%)`);
if (process.argv.includes('--preview')) {
  await page.setContent(`<body style="margin:0;background:linear-gradient(color-mix(in srgb, ${STOCK} ${(100 * (1 - 1 / GAIN)).toFixed(2)}%, transparent) 0 0), url(${url});font:500 11px Arial;color:#231710"><div style="padding:40px;columns:3;column-gap:30px;max-width:1100px">${'<p style="margin:0 0 8px">Melee, 5 ft · 1d20 · Sneak Attack applies: rakish Audacity. +1d8+3 Fire splash to 2nd foe in 5 ft. Passive Perception 24 · Passive Insight 16 · Acrobatics DEX +8 · Stealth DEX +11.</p>'.repeat(18)}</div></body>`);
  await page.screenshot({ path: path.join(process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? out, 'vellum-preview.png') });
}
await browser.close();
