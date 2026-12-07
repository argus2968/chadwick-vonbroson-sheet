import { chromium } from 'playwright';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const url = pathToFileURL(path.join(root, 'dist-single', 'index.html')).href;
export const shots = path.join(root, 'docs', 'design', 'shots', 'm3', 'proof', 'brief12');
export async function launch() { return chromium.launch({ headless: true }); }
export async function open(browser, { w, h, theme, touch } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, permissions: ['clipboard-read', 'clipboard-write'] });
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
    Math.random = () => { const n = window.__faces.shift(); return n ? (n[0] - 0.5) / n[1] : mr(); };
  });
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push('pageerror ' + e.message));
  page.on('console', (m) => m.type() === 'error' && page.errs.push('console ' + m.text()));
  page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) page.errs.push('REQ ' + r.url()); });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
  if (theme && theme !== 'paper') { await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click(); await page.waitForTimeout(400); }
  await page.mouse.move(2, 2);
  return { ctx, page };
}
export const ui = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}'));
export const sheet = (page) => page.evaluate(() => { const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null'); return v?.character ?? v; });
export const faces = (page, l) => page.evaluate((x) => (window.__faces = x), l);
