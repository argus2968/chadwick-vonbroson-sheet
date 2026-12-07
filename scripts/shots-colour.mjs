// Headless frames of the colour territories, in every theme. No window is shown.
// Frames go to docs/design/shots/m3/colour/ as <theme>-<width>-<state>.png.
// Every frame is also checked (scripts/sheet-check.mjs): no sideways scroll, no text wider than
// its box, no text under 11 px, small text at 4.5:1 against the fill under it.
//
//   node scripts/shots-colour.mjs                  every frame (dev server on port 5210: reuses one
//                                                  that is running, otherwise starts its own)
//   node scripts/shots-colour.mjs --only=paper-1280,dark-960-rest   frames whose names start with these
//   node scripts/shots-colour.mjs --check-only     the check without writing frames
//
// States: rest, adv (advantage armed), hit (an attack roll against an armor class, then its
// damage), heal (after damage, a healing roll), hurt (damage taken), panel (inventory open),
// low (the page scrolled to its foot: the rail, the cards, the pools), arcane and save (the sun),
// spend (a spell slot spent, a bonus action used, concentrating), full (the whole page at rest).
// The dice are fixed (the sheet's dice source is replaced by a short cycle), so a frame is the same
// every run.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { check, failuresOf } from './sheet-check.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => (process.argv.find((a) => a.startsWith(k)) ?? '').slice(k.length);
const only = arg('--only=').split(',').filter(Boolean);
const want = (name) => only.length === 0 || only.some((o) => name.startsWith(o));
const checkOnly = process.argv.includes('--check-only');
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'colour');
mkdirSync(out, { recursive: true });

const PORT = 5210;
let server = null;
let url = `http://localhost:${PORT}/`;
if (!(await fetch(url).then((r) => r.ok).catch(() => false))) {
  server = await createServer({ root, logLevel: 'error', server: { port: PORT, strictPort: true, open: false } });
  await server.listen();
  url = server.resolvedUrls.local[0];
}

const browser = await chromium.launch({ headless: true });
const errors = [];
const failed = [];

async function open({ w, h, theme }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w <= 820 });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('shots.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('shots.cleared', '1');
    }
    // fixed dice: a d20 of 14, then middling damage and healing dice. The sheet draws its dice
    // from crypto.getRandomValues (one 32-bit number a die), so that is what is replaced.
    const cycle = [0.67, 0.55, 0.8, 0.35, 0.62, 0.48, 0.9, 0.3];
    let i = 0;
    const next = () => cycle[i++ % cycle.length];
    Math.random = next;
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buf) => {
      if (!(buf instanceof Uint32Array) || buf.length !== 1) return real(buf);
      buf[0] = Math.floor(next() * 0x1_0000_0000);
      return buf;
    };
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${theme}-${w}: console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${theme}-${w}: pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme !== 'paper') await page.getByRole('button', { name: new RegExp(`^${theme} theme$`, 'i') }).click();
  await page.waitForTimeout(600);
  return { ctx, page };
}

/** Back to the top of the page with the pointer on the mast, where it opens no rule card. */
const settle = async (p, ms) => {
  await p.evaluate(() => document.querySelector('.app')?.scrollTo(0, 0));
  await p.mouse.move(Math.min(600, (p.viewportSize()?.width ?? 600) - 10), 3);
  await p.waitForTimeout(ms);
};
const hurt = async (p, n = 23) => {
  await p.getByLabel('Amount of damage or healing').fill(String(n));
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1500);
};
const STATES = {
  rest: async (p) => {
    await settle(p, 250);
  },
  adv: async (p) => {
    await p.getByRole('button', { name: /^Advantage: off/ }).click();
    await settle(p, 700);
  },
  hit: async (p) => {
    await p.getByRole('button', { name: /^Roll to hit with Booming Blade/ }).click();
    await p.waitForTimeout(900);
    await p.getByLabel('Target armor class').fill('12');
    await settle(p, 1300);
  },
  damage: async (p) => {
    await p.getByRole('button', { name: /^Roll to hit with Booming Blade/ }).click();
    await p.waitForTimeout(900);
    await p.keyboard.press('Enter');
    await settle(p, 1700);
  },
  arcane: async (p) => {
    await p.getByRole('button', { name: /^Roll damage for Mind Sliver/ }).click();
    await settle(p, 1700);
  },
  save: async (p) => {
    await p.getByRole('button', { name: /^Dexterity save/ }).click();
    await p.waitForTimeout(900);
    await p.getByLabel('Difficulty class').fill('15');
    await settle(p, 1300);
  },
  hurt: async (p) => {
    await hurt(p);
  },
  heal: async (p) => {
    await hurt(p);
    await p.getByRole('button', { name: /^Second Wind: roll/ }).click();
    await settle(p, 1800);
  },
  spend: async (p) => {
    await p.getByRole('button', { name: /^Shield from slot/ }).click();
    await p.getByRole('button', { name: /^Blessing of the Raven Queen: use/ }).click();
    await p.getByRole('button', { name: /Not concentrating/ }).click();
    await p.getByRole('menuitemradio').first().click();
    await settle(p, 900);
  },
  // the lower stage: the rail, the bonus action cards, the pools and the DM line
  low: async (p) => {
    await p.evaluate(() => document.querySelector('.app')?.scrollTo(0, 1e6));
    await p.mouse.move(3, 3);
    await p.waitForTimeout(500);
  },
  panel: async (p) => {
    await p.keyboard.press('i');
    await p.waitForTimeout(800);
  },
};

async function frame(theme, w, h, state, { full = false } = {}) {
  const name = `${theme}-${w}-${state}${full ? '-full' : ''}`;
  if (!want(name)) return;
  const { ctx, page } = await open({ w, h, theme });
  try {
    await STATES[state](page);
    if (full) {
      const height = await page.evaluate(() => document.querySelector('.app')?.scrollHeight ?? document.documentElement.scrollHeight);
      await page.setViewportSize({ width: w, height: Math.min(height, 6000) });
      await page.waitForTimeout(400);
    }
    if (!checkOnly) await page.screenshot({ path: path.join(out, `${name}.png`) });
    const fails = failuresOf(await check(page));
    if (fails.length) failed.push(`${name}\n    ${fails.join('\n    ')}`);
    console.log(`${fails.length ? 'FAIL' : 'pass'}  ${name}`);
  } catch (e) {
    errors.push(`${name}: ${e.message.split('\n')[0]}`);
  }
  await ctx.close();
}

for (const theme of ['paper', 'dark']) {
  for (const [w, h] of [[1280, 1300], [960, 1040]]) {
    for (const state of ['rest', 'adv', 'hit', 'damage', 'heal', 'hurt', 'panel']) await frame(theme, w, h, state);
    await frame(theme, w, h, 'low');
    await frame(theme, w, h, 'rest', { full: true });
  }
  await frame(theme, 1280, 1300, 'arcane');
  await frame(theme, 1280, 1300, 'save');
  await frame(theme, 1280, 1300, 'spend', { full: true });
  await frame(theme, 390, 844, 'rest');
  await frame(theme, 390, 844, 'rest', { full: true });
}
// Grimoire: its art direction is a later pass; these frames show that every surface is legible
await frame('grimoire', 1280, 1300, 'rest');
await frame('grimoire', 1280, 1300, 'rest', { full: true });
await frame('grimoire', 1280, 1300, 'heal');
await frame('grimoire', 1280, 1300, 'spend', { full: true });

await browser.close();
if (server) await server.close();
if (failed.length) console.log(`\nCHECK FAILED\n${failed.join('\n')}`);
if (errors.length) console.log(`\nERRORS\n${errors.join('\n')}`);
if (!failed.length && !errors.length) console.log('\nevery frame passed the layout and contrast check');
process.exit(failed.length || errors.length ? 1 : 0);
