// Headless frames of the play screen at the sizes the layout has to hold, with a layout check.
// No window is shown. Milestone 3 layout frames go to docs/design/shots/m3/layout/.
//
//   node scripts/shots.mjs               frames + check at every size (dev server on port 5192:
//                                        reuses one that is running, otherwise starts its own)
//   node scripts/shots.mjs --only=960    only the frames whose names start with these (comma list)
//   node scripts/shots.mjs --check-only  the check, no frames
//   node scripts/shots.mjs --port=5234   another dev server's port
//   node scripts/shots.mjs --m2          the Milestone 2 frames at 1280 x 1300 (scripts/shots-m2.mjs)
//
// The check, at each size:
//   - no sideways scroll of the page
//   - no text container whose content is wider than its box (scrollWidth > clientWidth)
//   - no text rendered under 11 px (computed size times any transform on the way up, so the sun's
//     scale counts)
//   - small text at 4.5:1 or better against the solid fill under it (screens, gradients and the
//     sun's performance are not measured; disabled controls and large text are exempt). The page
//     is stretched to its whole height for this, and the count of text boxes measured is printed:
//     a frame that measures none fails (the tooltip and effects layers cover the window, and used
//     to hide every box from the probe). Panels are measured in Paper, Dark and Grimoire.
//   - at 820 px and narrower, every control at least 44 x 44 px (inline rule terms in text excepted)
// The stress frames use the dev-only `?stress` view (src/ui/play/stress.ts): three extra attacks,
// two extra pools, a longer feature list and one more class, at 1280 and 960.
// Exit code 1 when any check fails or the page logs an error.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (process.argv.includes('--m2')) {
  await import('./shots-m2.mjs');
  process.exit(0);
}
const arg = (k) => (process.argv.find((a) => a.startsWith(k)) ?? '').slice(k.length);
const only = arg('--only=').split(',').filter(Boolean);
const want = (name) => only.length === 0 || only.some((o) => name.startsWith(o));
const checkOnly = process.argv.includes('--check-only');
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'layout');
mkdirSync(out, { recursive: true });

const PORT = Number(arg('--port=')) || 5192;
let server = null;
let url = `http://localhost:${PORT}/`;
const running = await fetch(url).then((r) => r.ok).catch(() => false);
if (!running) {
  server = await createServer({ root, logLevel: 'error', server: { port: PORT, strictPort: true, open: false } });
  await server.listen();
  url = server.resolvedUrls.local[0];
}

const browser = await chromium.launch({ headless: true });
const errors = [];
const failures = [];

async function open({ w, h, query = '', theme = 'paper', dsf = 1 }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, hasTouch: w <= 820 });
  // a fresh browser: no saved state, so every frame opens on the real defaults
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('shots.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('shots.cleared', '1');
    }
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${w}x${h}${query}: console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${w}x${h}${query}: pageerror: ${e.message}`));
  await page.goto(url + query, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme !== 'paper') {
    await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
    await page.mouse.move(2, 2);
  }
  await page.waitForTimeout(700);
  return { ctx, page };
}

/** The layout check, run in the page. */
const check = (page, touch, scope = '.sheet *, .insert *') =>
  page.evaluate(([touch, scope]) => {
    const res = { hscroll: null, clipped: [], small: [], touch: [], contrast: [], measured: 0, unmeasured: 0, minFont: Infinity, height: 0 };
    const app = document.querySelector('.app');
    res.height = app ? app.scrollHeight : document.documentElement.scrollHeight;
    const over = Math.max(app ? app.scrollWidth - app.clientWidth : 0, document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) res.hscroll = `page scrolls sideways by ${over}px`;
    const label = (el) => {
      const c = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : el.tagName.toLowerCase();
      return `${c} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
    };
    const visible = (el) => {
      if (el.closest('[aria-hidden="true"], .sr-only')) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
    };
    for (const el of document.querySelectorAll('.sheet *, .insert *')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own || !visible(el)) continue;
      const cs = getComputedStyle(el);
      // the scale of every transform on the way up (rotations count as 1)
      let scale = 1;
      for (let a = el; a && a !== document.body; a = a.parentElement) {
        const t = getComputedStyle(a).transform;
        if (!t || t === 'none') continue;
        const m = new DOMMatrixReadOnly(t);
        scale *= Math.min(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
      }
      const px = parseFloat(cs.fontSize) * scale;
      res.minFont = Math.min(res.minFont, px);
      if (px < 10.95 && res.small.length < 25) res.small.push(`${px.toFixed(1)}px ${label(el)}`);
      // a text box whose content runs past its width (cut off, ellipsed or spilling over a neighbour)
      const block = cs.display !== 'inline' && cs.display !== 'contents';
      if (block && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && res.clipped.length < 25) res.clipped.push(`${el.scrollWidth} in ${el.clientWidth} ${label(el)}`);
    }
    // contrast of text against what is printed under it: the topmost solid fill under the text's
    // centre (pointer events are switched on everywhere for the probe, so slabs and plates count)
    const probe = document.createElement('style');
    probe.textContent = '*{pointer-events:auto!important}';
    document.head.append(probe);
    const rgb = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r, g, b, a };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const seen = new Set();
    for (const el of document.querySelectorAll(scope)) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own || !visible(el) || el.closest('.sun, .verdict, .imp, button:disabled, [aria-disabled="true"]')) continue;
      const cs = getComputedStyle(el);
      const fg = rgb(cs.color);
      if (!fg || fg.a < 0.5 || Number(cs.opacity) < 0.9) continue;
      // large text (18.66 px, or 14 px bold) answers to 3:1, which the palette check covers
      if (parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700)) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + Math.min(r.width / 2, 6);
      const y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      let bg = null;
      // the tooltip layer and the effects layer lie over the whole window and print nothing at rest:
      // they are not what is under the text (an open rule card is)
      const stack = document.elementsFromPoint(x, y).filter((e) => !e.matches('.tip-layer, .fx-layer, .fx-layer *') || e.closest('.tip'));
      // covered by something else (a panel over the sheet): not what is seen
      if (!stack.length || !(stack[0] === el || el.contains(stack[0]) || stack[0].contains(el))) continue;
      for (const under of stack) {
        if (under !== el && el.contains(under)) continue; // a mark or dot inside the text
        if (under instanceof SVGElement) break; // printed on a drawn shape: not measured
        const ub = getComputedStyle(under);
        const c = rgb(ub.backgroundColor);
        if (c && c.a > 0.9 && ub.backgroundImage === 'none') {
          bg = c;
          break;
        }
        if (ub.backgroundImage !== 'none' && !ub.backgroundImage.startsWith('url')) break; // a screen or gradient: not measured
      }
      if (!bg) {
        res.unmeasured++;
        continue;
      }
      res.measured++;
      const [hi, lo] = [lum(fg), lum(bg)].sort((p, q) => q - p);
      const ratio = (hi + 0.05) / (lo + 0.05);
      const key = label(el) + cs.color;
      if (ratio < 4.5 && !seen.has(key) && res.contrast.length < 25) {
        seen.add(key);
        res.contrast.push(`${ratio.toFixed(2)}:1 ${label(el)} ${cs.color} on rgb(${bg.r}, ${bg.g}, ${bg.b})`);
      }
    }
    probe.remove();
    if (touch) {
      for (const el of document.querySelectorAll('.sheet :is(button, [role="button"], [role="radio"], [role="tab"], [role="slider"], input, select)')) {
        if (el.classList.contains('term') || el.type === 'file' || !visible(el)) continue;
        const r = el.getBoundingClientRect();
        if ((r.width < 43.5 || r.height < 43.5) && res.touch.length < 25) res.touch.push(`${Math.round(r.width)}x${Math.round(r.height)} ${label(el)}`);
      }
    }
    return res;
  }, [touch, scope]);

/**
 * A frame of the window as it opens, and one of the whole page (the window stretched to the page's
 * height). The check runs on the stretched page, so text below the fold is measured too.
 * `opts.only: 'contrast'` counts the contrast pass alone (a panel in another theme: its layout is
 * the same as in Paper, which is checked whole); `opts.scope` narrows that pass (a panel's body).
 */
async function frame(name, opts, steps) {
  if (!want(name)) return;
  const { ctx, page } = await open(opts);
  try {
    if (steps) await steps(page);

    await page.waitForTimeout(400);
    if (!checkOnly && !opts.only) await page.screenshot({ path: path.join(out, `${name}.png`) });
    const height = await page.evaluate(() => (document.querySelector('.app') ?? document.documentElement).scrollHeight);
    const stretch = opts.full !== false && height > opts.h + 4;
    if (stretch) {
      await page.setViewportSize({ width: opts.w, height: Math.min(height, 6000) });
      await page.waitForTimeout(350);
    }
    const res = await check(page, opts.w <= 820, opts.scope);
    const fails = [];
    if (!opts.only) {
      if (res.hscroll) fails.push(res.hscroll);
      if (res.clipped.length) fails.push(`text wider than its box:\n      ${res.clipped.join('\n      ')}`);
      if (res.small.length) fails.push(`text under 11px:\n      ${res.small.join('\n      ')}`);
      if (res.touch.length) fails.push(`controls under 44px:\n      ${res.touch.join('\n      ')}`);
    }
    if (res.contrast.length) fails.push(`text under 4.5:1 contrast:\n      ${res.contrast.join('\n      ')}`);
    if (res.measured === 0) fails.push('the contrast pass measured no text at all (something covers the page from the probe)');
    console.log(`${fails.length ? 'FAIL' : 'pass'} ${name}  page ${opts.w}x${height}, smallest text ${res.minFont.toFixed(1)}px, contrast measured on ${res.measured} text boxes (${res.unmeasured} on screens, gradients or drawings)`);
    for (const f of fails) console.log(`    ${f}`);
    if (fails.length) failures.push(name);
    if (!checkOnly && stretch) await page.screenshot({ path: path.join(out, `${name}-full.png`) });
  } catch (e) {
    errors.push(`${name}: ${e.message.split('\n')[0]}`);
  }
  await ctx.close();
}

const SIZES = [
  [960, 1040],
  [1280, 1300],
  [1920, 1080],
  [2560, 1440],
  [820, 1180],
  [390, 844],
];
for (const [w, h] of SIZES) await frame(`${w}x${h}`, { w, h });

// elasticity: more content than this character has
await frame('1280x1300-stress', { w: 1280, h: 1300, query: '?stress' });
await frame('960x1040-stress', { w: 960, h: 1040, query: '?stress' });
await frame('390x844-stress', { w: 390, h: 844, query: '?stress' });

// themes and states at his main size
await frame('1280x1300-dark', { w: 1280, h: 1300, theme: 'dark' });
await frame('1280x1300-grimoire', { w: 1280, h: 1300, theme: 'grimoire' });
// the table: a card is played (its dice on the stage), then Enter says it hit and rolls the damage
const tableCard = (p, name) => p.locator('.tcard', { has: p.locator('.tcard__name', { hasText: new RegExp(`^${name}$`, 'i') }) }).first();
await frame('1280x1300-rolled', { w: 1280, h: 1300, full: false }, async (p) => {
  await tableCard(p, 'Booming Blade').click();
  await p.waitForTimeout(1100);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1600);
  await p.mouse.move(700, 8);
});
await frame('960x1040-rolled', { w: 960, h: 1040, full: false }, async (p) => {
  await tableCard(p, 'Booming Blade').click();
  await p.waitForTimeout(1500);
  await p.mouse.move(700, 8);
});

// panels: over the sheet below 1900 px, beside it from 1900, two side by side from 2400
await frame('1280x1300-panel', { w: 1280, h: 1300, full: false }, async (p) => {
  await p.keyboard.press('i');
  await p.waitForTimeout(700);
});
await frame('960x1040-panel', { w: 960, h: 1040, full: false }, async (p) => {
  await p.keyboard.press('i');
  await p.waitForTimeout(700);
});
await frame('1920x1080-panel', { w: 1920, h: 1080, full: false }, async (p) => {
  await p.keyboard.press('i');
  await p.waitForTimeout(700);
});
await frame('2560x1440-panels', { w: 2560, h: 1440, full: false }, async (p) => {
  await p.keyboard.press('i');
  await p.waitForTimeout(500);
  await p.getByRole('button', { name: /^Pin Inventory/ }).click();
  await p.keyboard.press('f');
  await p.waitForTimeout(700);
});
await frame('390x844-panel', { w: 390, h: 844, full: false }, async (p) => {
  await p.getByRole('button', { name: /Inventory/ }).first().click();
  await p.waitForTimeout(700);
});

// small-text contrast of every panel in every theme (a panel's layout is checked in Paper above)
const PANELS = [
  ['i', 'inventory'],
  ['s', 'spells'],
  ['f', 'features'],
  ['j', 'campaign'],
  ['l', 'levels'],
  ['c', 'classic'],
];
for (const theme of ['paper', 'dark', 'grimoire'])
  for (const [key, panel] of PANELS)
    await frame(`1280x1300-${theme}-${panel}`, { w: 1280, h: 1300, theme, full: false, only: 'contrast', scope: '.insert *' }, async (p) => {
      await p.keyboard.press(key);
      await p.waitForTimeout(800);
      await p.mouse.move(2, 2);
    });

await browser.close();
if (server) await server.close();
if (errors.length) console.log(`ERRORS\n${errors.join('\n')}`);
console.log(failures.length ? `layout check failed: ${failures.join(', ')}` : 'layout check passed at every size');
process.exit(errors.length || failures.length ? 1 : 0);
