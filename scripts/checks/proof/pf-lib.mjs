// Panels-fix proof helpers: headless Chromium against the running dev server (no window on screen).
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const shots = path.join(root, 'docs', 'design', 'shots', 'm3', 'proof', 'panels-fix');
export const URL = process.env.PF_URL ?? 'http://localhost:5192/';
export async function open(w, h, theme) {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push('pageerror ' + e.message));
  page.on('console', (m) => m.type() === 'error' && page.errs.push('console ' + m.text()));
  await page.goto(URL);
  await page.waitForSelector('.sheet__frame', { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
  if (theme && theme !== 'paper') {
    await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
    await page.waitForTimeout(400);
  }
  await page.mouse.move(2, 2);
  return { browser, page };
}
export const sheet = (page) => page.evaluate(() => { const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null'); return v?.character ?? v; });
export const shot = (page, name) => page.screenshot({ path: path.join(shots, name) });
