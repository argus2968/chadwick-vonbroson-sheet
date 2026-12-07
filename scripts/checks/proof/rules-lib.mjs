// Shared helpers for the rules-lens proof checks (Milestone 3). Headless only; opens the built
// single file from disk in a fresh browser context, with dice fed from a queue.
//   window.__faces = [[face, sides], ...]  -> the next app dice draws (crypto.getRandomValues, Uint32Array(1))
//   window.__drawn  -> every value drawn, as [face-guess-by-requested?]; we log raw fractions
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export const FILE = pathToFileURL(resolve('dist-single/index.html')).href;
let browser;
export async function launch() { browser = await chromium.launch({ headless: true }); return browser; }
export async function close() { await browser?.close(); }

export async function open({ w = 1280, h = 1300 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => {
    window.__faces = [];
    window.__drawn = 0;
    window.__fallback = 0;
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buf) => {
      if (!(buf instanceof Uint32Array) || buf.length !== 1) return real(buf);
      window.__drawn++;
      const next = window.__faces.shift();
      if (!next) { window.__fallback++; return real(buf); }
      buf[0] = Math.floor(((next[0] - 0.5) / next[1]) * 0x1_0000_0000);
      return buf;
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  const outside = [];
  page.on('request', (r) => /^https?:/.test(r.url()) && outside.push(r.url()));
  await page.goto(FILE, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(700);
  return { ctx, page, errors, outside };
}

export const ui = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}'));
export const sheet = (page) => page.evaluate(() => { const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null'); return v?.character ?? v; });
export const faces = (page, list) => page.evaluate((l) => { window.__faces = l; window.__drawn = 0; window.__fallback = 0; }, list);
export const draws = (page) => page.evaluate(() => ({ drawn: window.__drawn, left: window.__faces.length, fallback: window.__fallback }));
export const blur = (page) => page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
export const settle = (page, ms = 1300) => page.waitForTimeout(ms);
export const text = (page) => page.evaluate(() => document.body.innerText);
export async function click(page, name, opts = {}) {
  const loc = page.getByRole('button', { name, exact: opts.exact ?? false }).first();
  await loc.click({ timeout: 4000, force: opts.force ?? false });
  await page.waitForTimeout(opts.wait ?? 250);
}
export async function key(page, k, wait = 300) { await blur(page); await page.keyboard.press(k); await page.waitForTimeout(wait); }

export const results = [];
export function ok(name, pass, detail = '') {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `\n      ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
}
export function rollInfo(u) {
  const r = u.engineRoll;
  return { dice: r?.dice ?? r?.rolls, kept: r?.kept ?? r?.natural, total: r?.total, dm: u.dmLines };
}
