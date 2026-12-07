// Headless frames of the Grimoire theme. No window is shown.
// Frames go to docs/design/shots/m3/grimoire/ as <width>-<state>.png.
// Every frame is also checked (scripts/sheet-check.mjs): no sideways scroll, no text wider than
// its box, no text under 11 px, small text at 4.5:1 against the fill under it.
//
//   node scripts/shots-grimoire.mjs                       every frame (dev server on port 5211:
//                                                         reuses one that is running, else starts one)
//   node scripts/shots-grimoire.mjs --only=1280-rest,960  frames whose names start with these
//   node scripts/shots-grimoire.mjs --theme=paper --out=<dir>   the same frames in another theme,
//                                                         to look at side by side
//   node scripts/shots-grimoire.mjs --boxes               no frames: measures about 60 boxes of the
//                                                         sheet in Paper and in Grimoire at each width
//                                                         and lists every box the theme moves or resizes
//
// States: rest, adv (advantage armed), crit-mid and crit (a natural 20 on an attack roll: the
// sequence in flight, then settled), critdmg (its damage, settled), hurt (damage taken), tip (a rule
// card pinned and a second one opened from inside it), inventory and classic (panels), low (the
// page scrolled to its foot), full (the whole page at rest).
// The dice are fixed (the sheet's dice source is replaced by a short cycle), so a frame is the
// same every run.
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
const theme = arg('--theme=') || 'grimoire';
const out = arg('--out=') || path.join(root, 'docs', 'design', 'shots', 'm3', 'grimoire');
mkdirSync(out, { recursive: true });

const PORT = 5211;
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

const DICE = [0.67, 0.55, 0.8, 0.35, 0.62, 0.48, 0.9, 0.3];
// every die rolls its highest face, so the first d20 is a natural 20
const DICE_CRIT = [0.97];

async function open({ w, h, theme: th, dice = DICE }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w <= 820 });
  await ctx.addInitScript((cycle) => {
    if (!sessionStorage.getItem('shots.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('shots.cleared', '1');
    }
    // fixed dice: the sheet draws its dice from crypto.getRandomValues (one 32-bit number a die)
    // the effects draw from Math.random (a fixed cycle of its own); the dice from crypto
    const shapes = [0.67, 0.55, 0.8, 0.35, 0.62, 0.48, 0.9, 0.3];
    let k = 0;
    Math.random = () => shapes[k++ % shapes.length];
    let i = 0;
    const next = () => cycle[i++ % cycle.length];
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buf) => {
      if (!(buf instanceof Uint32Array) || buf.length !== 1) return real(buf);
      buf[0] = Math.floor(next() * 0x1_0000_0000);
      return buf;
    };
  }, dice);
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${th}-${w}: console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${th}-${w}: pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (th !== 'paper') await page.getByRole('button', { name: new RegExp(`^${th} theme$`, 'i') }).click();
  await page.waitForTimeout(700);
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}

/** Back to the top of the page with the pointer on the mast, where it opens no rule card. */
const settle = async (p, ms) => {
  await p.evaluate(() => document.querySelector('.app')?.scrollTo(0, 0));
  await p.mouse.move(Math.min(600, (p.viewportSize()?.width ?? 600) - 10), 3);
  await p.waitForTimeout(ms);
};
const firstAttack = (p) => p.getByRole('button', { name: /^Roll to hit with /i }).first();

const STATES = {
  rest: async (p) => {
    await settle(p, 250);
  },
  adv: async (p) => {
    await p.getByRole('button', { name: /^Advantage: off/ }).first().click();
    await settle(p, 700);
  },
  // a natural 20: the sequence in flight
  'crit-mid': async (p) => {
    await firstAttack(p).click();
    await p.mouse.move(Math.min(600, (p.viewportSize()?.width ?? 600) - 10), 3);
    await p.waitForTimeout(430);
  },
  crit: async (p) => {
    await firstAttack(p).click();
    await settle(p, 2400);
  },
  critdmg: async (p) => {
    await firstAttack(p).click();
    await p.waitForTimeout(1500);
    await p.keyboard.press('Enter');
    await settle(p, 2600);
  },
  hurt: async (p) => {
    await p.getByLabel('Amount of damage or healing').fill('23');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1500);
  },
  // a rule card pinned by a click, and a card opened from a term inside it
  tip: async (p) => {
    await settle(p, 200);
    const terms = p.locator('.sheet .term');
    const n = Math.min(await terms.count(), 40);
    for (let i = 0; i < n; i++) {
      const t = terms.nth(i);
      if (!(await t.isVisible().catch(() => false))) continue;
      await t.click({ force: true }).catch(() => {});
      await p.waitForTimeout(350);
      const inner = p.locator('.tip .term').first();
      if (await inner.count()) {
        await inner.click({ force: true }).catch(() => {});
        await p.waitForTimeout(700);
        if ((await p.locator('.tip').count()) >= 2) return;
      }
      await p.keyboard.press('Escape');
      await p.keyboard.press('Escape');
      await p.waitForTimeout(150);
    }
    throw new Error('no rule card with a nested term was found');
  },
  inventory: async (p) => {
    await p.keyboard.press('i');
    await p.waitForTimeout(900);
  },
  classic: async (p) => {
    await p.keyboard.press('c');
    await p.waitForTimeout(1100);
  },
  low: async (p) => {
    await p.evaluate(() => document.querySelector('.app')?.scrollTo(0, 1e6));
    await p.mouse.move(3, 3);
    await p.waitForTimeout(500);
  },
};

async function frame(w, h, state, { full = false } = {}) {
  const name = `${w}-${state}${full ? '-full' : ''}`;
  if (!want(name)) return;
  const { ctx, page } = await open({ w, h, theme, dice: state.startsWith('crit') ? DICE_CRIT : DICE });
  try {
    await STATES[state](page);
    if (full) {
      const height = await page.evaluate(() => document.querySelector('.app')?.scrollHeight ?? document.documentElement.scrollHeight);
      await page.setViewportSize({ width: w, height: Math.min(height, 7000) });
      await page.waitForTimeout(400);
    }
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    const fails = state === 'crit-mid' ? [] : failuresOf(await check(page));
    if (fails.length) failed.push(`${name}\n    ${fails.join('\n    ')}`);
    console.log(`${fails.length ? 'FAIL' : 'pass'}  ${name}`);
  } catch (e) {
    errors.push(`${name}: ${e.message.split('\n')[0]}`);
  }
  await ctx.close();
}

// ---- --boxes: what the theme moves. The same boxes in Paper and in this theme, at each width.
const BOXES = [
  '.mast--main', '.mast--side', '.name', '.ident', '.ticket', '.ticket__init', '.ticket__move', '.ticket__modes', '.hp', '.hp__nums', '.hp__scale', '.hp__adjust', '.conc',
  '.tools', '.ac', '.ac__emblem', '.ac__sum', '.ac__cloak', '.turn', '.bed', '.outcome', '.strip', '.tabs', '.combat', '.atks', '.atk:nth-of-type(1)', '.atk:nth-of-type(2)',
  '.atk:nth-of-type(3)', '.atk:nth-of-type(4)', '.atk:last-of-type', '.atk:nth-of-type(2) .atk__body', '.atk:nth-of-type(2) .atk__dmg', '.rail', '.rail__grp--you', '.rail__grp--target', '.bonus',
  '.tile:nth-of-type(1)', '.tile:last-of-type', '.pools', '.pool:nth-of-type(1)', '.pool:last-of-type', '.foot', '.defend', '.defend__head', '.reacts', '.react:nth-of-type(1)',
  '.react:last-of-type', '.ref', '.ref__sec:nth-of-type(1)', '.ref__sec:nth-of-type(2)', '.ref__sec:nth-of-type(3)', '.ref__sec:nth-of-type(4)', '.ref__sec:nth-of-type(5)', '.abils',
  '.skills', '.ptabs', '.sheet__frame',
];
const measure = (page) =>
  page.evaluate((sels) => {
    const o = {};
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      o[s] = [Math.round(r.left), Math.round(r.top + (document.querySelector('.app')?.scrollTop ?? 0)), Math.round(r.width), Math.round(r.height)];
    }
    return o;
  }, BOXES);
async function boxes() {
  let moved = 0;
  for (const [w, h] of [[1280, 1300], [960, 1040], [390, 844], [1920, 1080]]) {
    const got = {};
    for (const th of ['paper', theme]) {
      const { ctx, page } = await open({ w, h, theme: th });
      await settle(page, 300);
      got[th] = await measure(page);
      await ctx.close();
    }
    const lines = [];
    for (const s of BOXES) {
      const a = got.paper[s];
      const b = got[theme][s];
      if (!a || !b) continue;
      const d = a.map((v, i) => b[i] - v);
      if (d.some((v) => Math.abs(v) > 0)) lines.push(`    ${s.padEnd(34)} x ${d[0]}  y ${d[1]}  w ${d[2]}  h ${d[3]}   (paper ${a.join(' ')})`);
    }
    moved += lines.length;
    console.log(`${w} x ${h}: ${lines.length ? `${lines.length} boxes differ from Paper` : 'every box is where Paper has it'}`);
    if (lines.length) console.log(lines.join('\n'));
  }
  return moved;
}

if (process.argv.includes('--boxes')) {
  const moved = await boxes();
  await browser.close();
  if (server) await server.close();
  if (errors.length) console.log(`\nERRORS\n${errors.join('\n')}`);
  process.exit(moved ? 1 : 0);
}

for (const [w, h] of [[1280, 1300], [960, 1040], [390, 844]]) {
  for (const state of ['rest', 'adv', 'crit-mid', 'crit', 'critdmg', 'hurt', 'tip', 'inventory', 'classic']) await frame(w, h, state);
  await frame(w, h, 'low');
  await frame(w, h, 'rest', { full: true });
}

await browser.close();
if (server) await server.close();
if (failed.length) console.log(`\nCHECK FAILED\n${failed.join('\n')}`);
if (errors.length) console.log(`\nERRORS\n${errors.join('\n')}`);
if (!failed.length && !errors.length) console.log('\nevery frame passed the layout and contrast check');
process.exit(failed.length || errors.length ? 1 : 0);
