// Shared helpers for the play-screen fix checks (round 1 findings). Headless only: no window is shown.
// Runs against a dev server: FIX_URL, default http://localhost:5241/.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const url = process.env.FIX_URL ?? 'http://localhost:5241/';
export const shots = path.join(root, 'docs', 'design', 'shots', 'm3', 'play-fix');
fs.mkdirSync(shots, { recursive: true });
export const fixture = (name) => fs.readFileSync(path.join(root, 'docs/design/shots/m3/proof/generic', name), 'utf8');
export async function launch() {
  return chromium.launch({ headless: true });
}
/**
 * A fresh browser on the real defaults (or on `storage`: localStorage keys to seed once).
 * The dice are chosen: window.__faces is a queue of [face, sides] the next dice take.
 */
export async function open(browser, { w = 1280, h = 1300, theme, touch, storage, query = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch ?? w <= 820, permissions: ['clipboard-read', 'clipboard-write'] });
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
  await page.goto(url + query);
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
export const text = async (page, sel) => ((await page.locator(sel).first().innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
export function reporter() {
  let bad = 0;
  const say = (ok, line) => {
    if (!ok) bad++;
    console.log((ok ? 'ok   ' : 'FAIL ') + line);
    return ok;
  };
  const part = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      bad++;
      console.log('FAIL ' + name + ': ' + String(e.message).split('\n').slice(0, 3).join(' | '));
    }
  };
  return { say, part, bad: () => bad };
}
/**
 * Every visible text on the page under `min` px (computed size times any scale on the way up),
 * leaving out glyphs drawn inside marks (svg) and anything hidden from sight.
 */
export const smallText = (page, min = 11) =>
  page.evaluate((min) => {
    const out = [];
    const scaleOf = (el) => {
      let s = 1;
      for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
        const t = getComputedStyle(e).transform;
        if (t && t !== 'none') {
          const m = new DOMMatrixReadOnly(t);
          s *= Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
        }
        const z = Number(getComputedStyle(e).zoom || 1);
        if (z && z !== 1) s *= z;
      }
      return s;
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.nodeValue.trim();
      if (!t) continue;
      const el = n.parentElement;
      if (!el || el.closest('svg, [aria-hidden="true"].mark, script, style')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      // clipped away for sight (the visually-hidden pattern)
      let hidden = false;
      for (let e = el; e && e !== document.body; e = e.parentElement) {
        const c = getComputedStyle(e);
        if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) hidden = true;
        if ((c.clip && c.clip !== 'auto' && /rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(c.clip)) || c.clipPath === 'inset(50%)') hidden = true;
        const b = e.getBoundingClientRect();
        if (b.width <= 1 && b.height <= 1 && c.overflow !== 'visible') hidden = true;
        if (hidden) break;
      }
      if (hidden) continue;
      const px = parseFloat(cs.fontSize) * scaleOf(el);
      if (px >= min - 0.01) continue;
      const key = el.className + '|' + t.slice(0, 30);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ px: Math.round(px * 10) / 10, text: t.slice(0, 40), cls: String(el.className).slice(0, 50), parent: String(el.parentElement?.className ?? '').slice(0, 40), x: Math.round(r.x), y: Math.round(r.y + scrollY) });
    }
    return out;
  }, min);
/** Focusable controls whose box meets the first screen (the window at scroll 0). */
export const focusables = (page) =>
  page.evaluate(() => {
    const sel = 'a[href], button, input, select, textarea, [tabindex]';
    const list = [...document.querySelectorAll(sel)].filter((e) => {
      if (e.tabIndex < 0 || e.disabled) return false;
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none') return false;
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    });
    return list.map((e) => {
      const r = e.getBoundingClientRect();
      return { tag: e.tagName.toLowerCase(), cls: String(e.className).slice(0, 40), label: (e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), zone: (e.closest('.mast--main, .mast--side, .outcome, .rollbar, .atks, .rail, .conds, .bonus, .defend, .pools, .mount, .ref, .tabs, .atkedit, .caption, .pad, .strip')?.className ?? 'other').toString().split(' ')[0] };
    });
  });
