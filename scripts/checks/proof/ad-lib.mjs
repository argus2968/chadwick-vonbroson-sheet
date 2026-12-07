// Art director's review rig (round: table first pass). Headless only: no window is shown.
// Opens the built single file from disk (dist-single/index.html), the way Charlie opens it.
// Stills go to docs/design/shots/m3/table-review/art-director/. Changes no source file.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'table-review', 'art-director');
fs.mkdirSync(out, { recursive: true });
export const fileUrl = pathToFileURL(path.join(root, 'dist-single', 'index.html')).href;
export const launch = () => chromium.launch({ headless: true });
export const P = (name) => (path.isAbsolute(name) ? name : path.join(out, name));

/** A fresh browser on the real defaults. window.__faces is a queue of [face, sides] the next dice take. */
export async function open(browser, { w = 1280, h = 1300, theme, touch, dpr = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch ?? w <= 820, deviceScaleFactor: dpr });
  await ctx.addInitScript(() => {
    window.__faces = [];
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buf) => {
      if (!(buf instanceof Uint32Array) || buf.length !== 1) return real(buf);
      const next = window.__faces.shift();
      if (!next) return real(buf);
      buf[0] = Math.floor(((next[0] - 0.5) / next[1]) * 0x1_0000_0000);
      return buf;
    };
    window.__t0 = null;
    const mark = () => {
      if (window.__arm) {
        window.__t0 = Date.now();
        window.__arm = false;
      }
    };
    addEventListener('pointerdown', mark, true);
    addEventListener('keydown', mark, true);
  });
  const page = await ctx.newPage();
  page.errs = [];
  page.ext = [];
  page.on('pageerror', (e) => page.errs.push('pageerror ' + e.message));
  page.on('console', (m) => m.type() === 'error' && page.errs.push('console ' + m.text()));
  page.on('request', (r) => /^https?:/.test(r.url()) && page.ext.push(r.url()));
  await page.goto(fileUrl, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForSelector('.sheet');
  await page.waitForTimeout(900);
  if (theme && theme !== 'paper') {
    await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
    await page.waitForTimeout(500);
  }
  await page.mouse.move(2, 2);
  return { ctx, page };
}

export const faces = (page, l) => page.evaluate((x) => (window.__faces = x), l);
export const card = (page, name) =>
  page.locator('.tcard', { has: page.locator('.tcard__name', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }) }).first();
export const shot = (page, name, clip) => page.screenshot({ path: P(name), ...(clip ? { clip } : {}) });
export const full = (page, name) => page.screenshot({ path: P(name), fullPage: true });
export const park = async (page) => {
  await page.mouse.move(700, 6);
  await page.waitForTimeout(260);
};
export const box = (page, sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }, sel);

export const stage = (page) =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const t = (s) => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    return {
      beat: q('.ev')?.getAttribute('data-beat') ?? null,
      title: t('.ev__title b'),
      total: t('.sun__total'),
      verdict: t('.verdict'),
      dice: [...document.querySelectorAll('.ev__dice .sdie')].map((d) => `${d.textContent.trim()}${d.dataset.state === 'dropped' ? 'x' : ''}`),
      offers: [...document.querySelectorAll('.offer')].map((o) => o.dataset.boost),
      next: [...document.querySelectorAll('.ev__next .go, .ev__next .btn, .ev__choices .go')].map((b) => (b.querySelector('b')?.textContent ?? b.textContent).trim()),
      say: t('.ev__say'),
      tokens: Object.fromEntries([...document.querySelectorAll('.ttoken[data-token]')].map((b) => [b.dataset.token, b.dataset.used === 'true' ? 'used' : 'ready'])),
      phase: q('.table')?.getAttribute('data-phase') ?? null,
      caption: t('.tline__body'),
    };
  });

/**
 * Films `fn` (one pointer press or key) with the browser's screencast and returns the frames with
 * their time after the press in ms. The press's time is taken inside the page (pointerdown/keydown).
 */
export async function film(page, fn, { ms = 1300 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', (f) => {
    frames.push({ data: f.data, t: f.metadata.timestamp * 1000 });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1 });
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    window.__t0 = null;
    window.__arm = true;
  });
  const before = Date.now();
  await fn();
  await page.waitForTimeout(ms);
  await cdp.send('Page.stopScreencast');
  const t0 = (await page.evaluate(() => window.__t0)) ?? before;
  await cdp.detach().catch(() => {});
  return { t0, frames: frames.map((f) => ({ data: f.data, at: Math.round(f.t - t0) })) };
}

/**
 * A contact sheet: what was on screen at each `every` ms after the press, cropped to `clip`
 * ({x,y,w,h} in page pixels), `cols` across, each cell `cellW` wide. Written as a PNG.
 */
export async function sheet(browser, reel, name, { clip, every = 40, count = 16, cols = 4, cellW = 380, start = 0, vw = 1280, vh = 1300, title = '' } = {}) {
  const cells = [];
  for (let k = 0; k < count; k++) {
    const at = start + k * every;
    let pick = null;
    for (const f of reel.frames) if (f.at <= at) pick = f;
    pick ??= reel.frames[0];
    cells.push({ at, frameAt: pick?.at ?? null, data: pick?.data ?? '' });
  }
  const scale = cellW / clip.w;
  const cellH = Math.round(clip.h * scale);
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#111;font:600 12px/1 monospace;color:#eee}
    h1{font:700 13px/1 monospace;margin:0;padding:6px 8px;color:#ffd75a}
    .g{display:grid;grid-template-columns:repeat(${cols},${cellW}px);gap:3px;padding:3px;width:max-content}
    .c{position:relative;width:${cellW}px;height:${cellH}px;overflow:hidden;background:#000}
    .c img{position:absolute;left:${-clip.x * scale}px;top:${-clip.y * scale}px;width:${vw * scale}px;height:${vh * scale}px}
    .c b{position:absolute;left:0;top:0;padding:3px 5px;background:#000;color:#ffd75a}
    .c[data-same] b{color:#888}
  </style><h1>${title} · every ${every} ms · ${reel.frames.length} frames filmed</h1><div class="g">${cells
    .map((c, i) => `<div class="c" ${i > 0 && cells[i - 1].frameAt === c.frameAt ? 'data-same' : ''}><img src="data:image/jpeg;base64,${c.data}"><b>+${c.at}${c.frameAt === null ? '' : ` (f ${c.frameAt})`}</b></div>`)
    .join('')}</div>`;
  const ctx = await browser.newContext({ viewport: { width: cols * (cellW + 3) + 6, height: 600 } });
  const p = await ctx.newPage();
  await p.setContent(html);
  await p.waitForTimeout(200);
  await p.screenshot({ path: P(name), fullPage: true });
  await ctx.close();
  return cells.map((c) => c.frameAt);
}

/** The same crop ({x,y,w,h} in the stills' pixels) of several stills, `cols` across, each cell `cellW` wide. */
export async function crops(browser, files, name, { clip, cellW = clip.w, cols = 2, labels = [] } = {}) {
  const scale = cellW / clip.w;
  const cellH = Math.round(clip.h * scale);
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#111;font:700 12px/1 monospace;color:#ffd75a}
    .g{display:grid;grid-template-columns:repeat(${cols},${cellW}px);gap:4px;padding:4px;width:max-content}
    figure{margin:0}figcaption{padding:4px}
    .c{position:relative;width:${cellW}px;height:${cellH}px;overflow:hidden}
    .c img{position:absolute;left:${-clip.x * scale}px;top:${-clip.y * scale}px;transform-origin:0 0;transform:scale(${scale})}
  </style><div class="g">${files
    .map((f, i) => `<figure><figcaption>${labels[i] ?? path.basename(f).replace(/\.png$/, '')}</figcaption><div class="c"><img src="data:image/png;base64,${fs.readFileSync(P(f)).toString('base64')}"></div></figure>`)
    .join('')}</div>`;
  const ctx = await browser.newContext({ viewport: { width: cols * (cellW + 4) + 8, height: 600 } });
  const p = await ctx.newPage();
  await p.setContent(html);
  await p.waitForTimeout(300);
  await p.screenshot({ path: P(name), fullPage: true });
  await ctx.close();
}

/** The whole scrolled page as one tall still: the window is made as tall as the page's scroller for the shot. */
export async function tall(page, name) {
  const size = page.viewportSize();
  const h = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.querySelector('.app')?.scrollHeight ?? 0));
  await page.setViewportSize({ width: size.width, height: Math.min(h, 9000) });
  await page.waitForTimeout(500);
  await page.screenshot({ path: P(name) });
  await page.setViewportSize(size);
  await page.waitForTimeout(300);
  return h;
}

/** One tall still cut into `parts` columns of `partH` pixels each, side by side (reads top to bottom, left to right). */
export async function columns(browser, file, name, { w, partH, parts, label = '' } = {}) {
  const src = `data:image/png;base64,${fs.readFileSync(P(file)).toString('base64')}`;
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#111;font:700 12px/1 monospace;color:#ffd75a}
    h1{font:700 12px/1 monospace;margin:0;padding:5px}
    .g{display:grid;grid-template-columns:repeat(${parts},${w}px);gap:6px;padding:4px;width:max-content}
    .c{position:relative;width:${w}px;height:${partH}px;overflow:hidden;background:#000}
    .c img{position:absolute;left:0}
  </style><h1>${label}</h1><div class="g">${Array.from({ length: parts }, (_, i) => `<div class="c"><img src="${src}" style="top:${-i * partH}px"></div>`).join('')}</div>`;
  const ctx = await browser.newContext({ viewport: { width: parts * (w + 6) + 8, height: 600 } });
  const p = await ctx.newPage();
  await p.setContent(html);
  await p.waitForTimeout(300);
  await p.screenshot({ path: P(name), fullPage: true });
  await ctx.close();
}

/** Several stills side by side in one image (each given as a PNG path), scaled to `cellW`. */
export async function board(browser, files, name, { cellW = 640, cols = files.length, labels = [] } = {}) {
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#111;font:700 13px/1 monospace;color:#ffd75a}
    .g{display:grid;grid-template-columns:repeat(${cols},${cellW}px);gap:4px;padding:4px;width:max-content}
    figure{margin:0}figcaption{padding:5px 4px}img{display:block;width:${cellW}px}
  </style><div class="g">${files
    .map((f, i) => `<figure><figcaption>${labels[i] ?? path.basename(f)}</figcaption><img src="data:image/png;base64,${fs.readFileSync(P(f)).toString('base64')}"></figure>`)
    .join('')}</div>`;
  const ctx = await browser.newContext({ viewport: { width: cols * (cellW + 4) + 8, height: 600 } });
  const p = await ctx.newPage();
  await p.setContent(html);
  await p.waitForTimeout(250);
  await p.screenshot({ path: P(name), fullPage: true });
  await ctx.close();
}
