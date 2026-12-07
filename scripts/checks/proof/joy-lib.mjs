// Shared helpers for the "is it a joy?" review (Milestone 3 proof). Headless only; opens the built
// single file from disk in a fresh browser context each time. Changes no source file.
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const file = path.join(root, 'dist-single', 'index.html');
export const outDir = path.join(root, 'docs', 'design', 'shots', 'm3', 'proof', 'joy');
mkdirSync(outDir, { recursive: true });

export async function launch() {
  return chromium.launch({ headless: true });
}

/** A fresh context on the built file. Dice: window.__faces is a queue of [face, sides]; when empty a fixed cycle is used. */
export async function open(browser, { w, h, theme = 'paper', touch = false, tag = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: false, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('joy.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('joy.cleared', '1');
    }
    window.__faces = [];
    const cycle = [0.67, 0.55, 0.8, 0.35, 0.62, 0.48, 0.9, 0.3];
    let i = 0;
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buf) => {
      if (!(buf instanceof Uint32Array) || buf.length !== 1) return real(buf);
      const next = window.__faces.shift();
      const r = next ? (next[0] - 0.5) / next[1] : cycle[i++ % cycle.length];
      buf[0] = Math.floor(r * 0x1_0000_0000);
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
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => /^https?:/.test(r.url()) && errors.push(`outside request: ${r.url()}`));
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  if (theme !== 'paper') {
    await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(500);
  }
  await page.mouse.move(2, 2);
  return { ctx, page, errors, tag };
}

export const sheet = (page) =>
  page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null');
    return v?.character ?? v;
  });
export const ui = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}'));
export const faces = (page, list) => page.evaluate((l) => (window.__faces = l), list);
export const blurAll = (page) => page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
export const settle = (page, ms = 1200) => page.waitForTimeout(ms);
export const shot = async (page, name, opts = {}) => {
  const p = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: p, fullPage: !!opts.full, clip: opts.clip });
  return p;
};
export const dmText = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}').dmLines ?? null);
export const stripText = (page) => page.evaluate(() => document.querySelector('.strip')?.innerText?.replace(/\s+/g, ' ').trim() ?? null);

/** Boxes of named selectors: {sel: {x,y,w,h}} for first match (null when absent). */
export const boxes = (page, sels) =>
  page.evaluate((list) => {
    const out = {};
    for (const s of list) {
      const el = document.querySelector(s);
      if (!el) {
        out[s] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      out[s] = { x: Math.round(r.left), y: Math.round(r.top + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) };
    }
    return out;
  }, sels);

/** y of every attack row (document coordinates). */
export const rowYs = (page) =>
  page.evaluate(() => [...document.querySelectorAll('[data-row]')].map((e) => ({ id: e.getAttribute('data-row'), y: Math.round(e.getBoundingClientRect().top + window.scrollY), h: Math.round(e.getBoundingClientRect().height) })));

export const pageHeight = (page) => page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.querySelector('.sheet__frame')?.getBoundingClientRect().height ?? 0));

/** Time from an action to a predicate being true on the page (ms), null when it never is in 3 s. */
export async function timed(page, press, cond, arg) {
  const t0 = Date.now();
  await press();
  try {
    await page.waitForFunction(cond, arg, { timeout: 3000, polling: 16 });
    return Date.now() - t0;
  } catch {
    return null;
  }
}

export function reporter() {
  const results = [];
  const note = (name, pass, detail = '') => {
    results.push({ name, pass, detail });
    console.log(`${pass === true ? 'PASS' : pass === false ? 'FAIL' : 'NOTE'}  ${name}${detail ? `  :: ${detail}` : ''}`);
  };
  return { note, results };
}

/** The whole page in one frame: the app scrolls inside .app, so the window is made as tall as the page for the shot. */
export async function tallShot(page, name) {
  const vp = page.viewportSize();
  const h = Math.ceil(await pageHeight(page));
  await page.setViewportSize({ width: vp.width, height: Math.min(Math.max(h, vp.height), 6000) });
  await page.waitForTimeout(250);
  const p = await shot(page, name);
  await page.setViewportSize(vp);
  await page.waitForTimeout(200);
  return p;
}

/** A crop of the window. */
export const clipShot = (page, name, x, y, w, h) => shot(page, name, { clip: { x, y, width: w, height: h } });

/** Scroll the app's own scroller. */
export const scrollTo = (page, y) => page.evaluate((yy) => document.querySelector('.app')?.scrollTo(0, yy), y);
