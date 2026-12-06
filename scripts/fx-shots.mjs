// Headless captures of the FX lab (fx-lab.html). No window is shown.
//   node scripts/fx-shots.mjs                    mark sheets (Paper, Dark) and one strip of frames per effect
//   node scripts/fx-shots.mjs --only=marks,crit  only the captures whose names start with these
//   node scripts/fx-shots.mjs --step=40          milliseconds between frames of a strip (default 40)
//   node scripts/fx-shots.mjs --scale=0.4        size of each frame in a strip, relative to the 960 x 600 stage
//   node scripts/fx-shots.mjs --dsf=0.6          device scale of the mark sheets (smaller files for review)
//   node scripts/fx-shots.mjs --out=some/dir     write somewhere else than docs/design/shots/m2/fx
//   node scripts/fx-shots.mjs --theme=dark       strips on the dark stock
//   node scripts/fx-shots.mjs --plates=cmy       strips with the louder process plates
// Frames are exact: every animation is paused and moved to the same time before each capture.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, dflt) => (process.argv.find((a) => a.startsWith(`--${name}=`)) ?? `--${name}=${dflt}`).slice(name.length + 3);
const only = arg('only', '').split(',').filter(Boolean);
const want = (name) => only.length === 0 || only.some((o) => name.startsWith(o));
const step = Number(arg('step', '40'));
const scale = Number(arg('scale', '0.4'));
const dsf = Number(arg('dsf', '1'));
const theme = arg('theme', 'paper');
const plates = arg('plates', '');
const out = path.resolve(root, arg('out', 'docs/design/shots/m2/fx'));
mkdirSync(out, { recursive: true });
const W = 960;
const H = 600;

const server = await createServer({
  root,
  logLevel: 'error',
  cacheDir: 'node_modules/.vite-fxlab',
  server: { port: 5196, strictPort: true, open: false, host: '127.0.0.1' },
});
await server.listen();
const base = 'http://127.0.0.1:5196/fx-lab.html';
const browser = await chromium.launch({ headless: true });
const errors = [];
const watch = (page) => {
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
};

try {
  // ---- mark sheets
  for (const th of ['paper', 'dark']) {
    const name = `marks-${th}`;
    if (!want(name)) continue;
    const ctx = await browser.newContext({ viewport: { width: 2120, height: 1200 }, deviceScaleFactor: dsf });
    const page = await ctx.newPage();
    watch(page);
    await page.goto(`${base}?view=marks&theme=${th}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
    console.log('shot', name);
    await ctx.close();
  }

  // ---- one strip per effect
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watch(page);
  const stageUrl = (fx) => `${base}?view=stage&hold=1&theme=${theme}${plates ? `&plates=${plates}` : ''}&fx=${encodeURIComponent(fx)}`;
  await page.goto(stageUrl(''), { waitUntil: 'networkidle' }).catch(() => {});
  const list = await page.evaluate(() => window.__FX_LAB__?.list ?? []);
  const composer = await ctx.newPage();
  for (const fx of list) {
    const name = `fx-${fx.name}`;
    if (!want(name) && !want(fx.name)) continue;
    await page.goto(stageUrl(fx.name), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => window.__FX_LAB__?.ready === true);
    const ms = await page.evaluate((n) => window.__FX_LAB__.fire(n), fx.name);
    const frames = [];
    for (let t = 0; t <= ms + 0.5; t += step) {
      await page.evaluate((time) => window.__FX_LAB__.seek(time), t);
      const buf = await page.screenshot({ type: 'png' });
      frames.push({ t, src: `data:image/png;base64,${buf.toString('base64')}` });
    }
    const cols = Math.min(frames.length, Math.max(3, Math.floor(1920 / (W * scale))));
    const fw = Math.round(W * scale);
    const fh = Math.round(H * scale);
    await composer.setViewportSize({ width: cols * (fw + 4) + 4, height: 200 });
    await composer.setContent(
      `<body style="margin:0;background:#111;font:600 11px/1 monospace;color:#fff"><div style="display:grid;grid-template-columns:repeat(${cols},${fw}px);gap:4px;padding:4px">${frames
        .map((f) => `<div style="position:relative;width:${fw}px;height:${fh}px"><img src="${f.src}" style="width:${fw}px;height:${fh}px;display:block"><span style="position:absolute;left:0;top:0;background:#111;padding:3px 5px">${fx.name} ${f.t} ms</span></div>`)
        .join('')}</div></body>`,
    );
    await composer.screenshot({ path: path.join(out, `${name}${theme === 'paper' ? '' : `-${theme}`}${plates ? `-${plates}` : ''}.png`), fullPage: true });
    console.log('strip', name, `${frames.length} frames over ${ms} ms`);
  }
  await ctx.close();
} finally {
  await browser.close();
  await server.close();
}
if (errors.length) {
  console.error([...new Set(errors)].join('\n'));
  process.exitCode = 1;
}
