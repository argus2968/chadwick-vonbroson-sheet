// Shared helpers for the play-area fix checks. Headless only; runs against the dev server on 5231.
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const url = process.env.FIX_URL ?? 'http://localhost:5231/';
export const shots = path.join(root, 'docs', 'design', 'shots', 'm3', 'fix-play');
export async function launch() {
  return chromium.launch({ headless: true });
}
export async function open(browser, { w = 1280, h = 1300, theme, touch, storage } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript((store) => {
    window.__faces = [];
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buf) => {
      if (!(buf instanceof Uint32Array) || buf.length !== 1) return real(buf);
      const next = window.__faces.shift();
      if (!next) return real(buf);
      buf[0] = Math.floor(((next[0] - 0.5) / next[1]) * 0x1_0000_0000);
      return buf;
    };
    if (store && !sessionStorage.getItem('__seeded')) {
      for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
      sessionStorage.setItem('__seeded', '1');
    }
  }, storage ?? null);
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push('pageerror ' + e.message));
  page.on('console', (m) => m.type() === 'error' && page.errs.push('console ' + m.text()));
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForSelector('.sheet');
  await page.waitForTimeout(900);
  if (theme && theme !== 'paper') {
    await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
    await page.waitForTimeout(400);
  }
  await page.mouse.move(2, 2);
  return { ctx, page };
}
export const ui = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}'));
export const sheet = (page) =>
  page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null');
    return v?.character ?? v;
  });
/** Queue dice: [[value, sides], ...] */
export const faces = (page, l) => page.evaluate((x) => (window.__faces = x), l);
export const box = (page, sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) };
  }, sel);
export const shot = (page, name, clip) => page.screenshot({ path: path.join(shots, name), ...(clip ? { clip } : { fullPage: false }) });
export const full = (page, name) => page.screenshot({ path: path.join(shots, name), fullPage: true });
