// Shared helpers for the BRIEF-M3 section 5 proof (reviewer lens). Headless only, single file from disk.
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { mkdirSync } from 'node:fs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const fileUrl = pathToFileURL(path.join(root, 'dist-single', 'index.html')).href;
export const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'proof', 'section5');
mkdirSync(out, { recursive: true });

export async function launch() {
  return chromium.launch({ headless: true });
}

/** A fresh context and page on the single file. `faces`: window.__faces queue of [face, sides] for the dice. */
export async function open(browser, { w = 1280, h = 1300, theme } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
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
    const mr = Math.random;
    Math.random = () => {
      const next = window.__faces.shift();
      return next ? (next[0] - 0.5) / next[1] : mr();
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  const external = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => /^https?:/.test(r.url()) && external.push(r.url()));
  await page.goto(fileUrl, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  if (theme && theme !== 'paper') {
    await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
    await page.waitForTimeout(300);
  }
  await page.mouse.move(2, 2);
  return { ctx, page, errors, external };
}

export const sheet = (page) =>
  page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null');
    return v?.character ?? v;
  });
export const ui = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}'));
export const faces = (page, list) => page.evaluate((l) => (window.__faces = l), list);
export const blur = (page) => page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
export const shot = (page, name, full = false) => page.screenshot({ path: path.join(out, `${name}.png`), fullPage: full });

export function reporter() {
  const results = [];
  const ok = (name, pass, detail = '') => {
    results.push({ name, pass: !!pass, detail });
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  (${typeof detail === 'string' ? detail : JSON.stringify(detail)})` : ''}`);
    return !!pass;
  };
  const note = (s) => console.log(`      ${s}`);
  const done = () => {
    const f = results.filter((r) => !r.pass);
    console.log(`\n${results.length - f.length} of ${results.length} passed`);
    return f.length;
  };
  return { ok, note, done, results };
}

/** Hover an element and return the ms until a .tip at the given depth is visible (null if none in `max` ms). */
export async function hoverOpen(page, locator, { depth = 0, max = 1200 } = {}) {
  await page.mouse.move(2, 2);
  if (depth === 0) {
    const gone = await page.waitForFunction(() => document.querySelectorAll('.tip').length === 0, null, { timeout: 1500, polling: 50 }).catch(() => null);
    if (!gone) {
      for (let i = 0; i < 5 && (await page.locator('.tip').count()); i++) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
      }
    }
    await page.waitForTimeout(80);
  }
  const pt = await pickPoint(page, locator);
  if (!pt) return { ms: null, title: null, why: 'not hittable on screen' };
  const t0 = await page.evaluate(() => performance.now());
  await page.mouse.move(pt.x, pt.y, { steps: 1 });
  const r = await page
    .waitForFunction(
      (d) => {
        const t = [...document.querySelectorAll(`.tip[data-depth="${d}"]`)].find((e) => getComputedStyle(e.parentElement).visibility !== 'hidden');
        return t ? { at: performance.now(), title: t.getAttribute('aria-label') } : null;
      },
      depth,
      { timeout: max, polling: 'raf' },
    )
    .then((h) => h.jsonValue())
    .catch(() => null);
  if (!r) return { ms: null, title: null };
  return { ms: Math.round(r.at - t0), title: r.title };
}

/** The first match that the pointer can actually reach on screen, and a point on it. */
export async function pickPoint(page, locator) {
  const n = await locator.count();
  for (let i = 0; i < n; i++) {
    const h = await locator.nth(i).elementHandle();
    if (!h) continue;
    await h.evaluate((e) => {
      const r = e.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) e.scrollIntoView({ block: 'center' });
    }).catch(() => {});
    const p = await h.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const x0 = Math.max(r.left, 0), x1 = Math.min(r.right, innerWidth), y0 = Math.max(r.top, 0), y1 = Math.min(r.bottom, innerHeight);
      if (x1 - x0 < 2 || y1 - y0 < 2) return null;
      for (const ys of [(y0 + y1) / 2, y0 + 3, y1 - 3])
        for (const x of [x0 + Math.min(20, (x1 - x0) / 2), (x0 + x1) / 2, x1 - 6, x0 + 3]) {
          const hit = document.elementFromPoint(x, ys);
          if (hit && e.contains(hit)) return { x, y: ys };
        }
      return null;
    }).catch(() => null);
    if (p) return p;
  }
  return null;
}
