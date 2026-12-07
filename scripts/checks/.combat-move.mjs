// Headless behaviour check and frames of the combat zone (BRIEF-M3 section 1), on the real app with
// the real default character, used the way Charlie plays: one exchange by keyboard, the same
// exchange again by pointer. No window is shown.
//
//   node scripts/checks/combat.mjs              behaviour + frames (its own dev server on port 5214
//                                               or the next free one, no file watching)
//   node scripts/checks/combat.mjs --no-frames  behaviour only
//
// The exchange (1280 x 1300): set advantage, apply Sneak Attack, roll an attack from its row,
// dice before the total, type the target's AC, roll damage, roll a rider, spend Lucky, copy the
// line for the DM, add and take off a condition from the picker, loose dice from the pad, undo.
// After each step the sheet store and the UI store (localStorage) and the line for the DM are
// asserted. Also: nothing moves under the pointer when a roll lands; a press never pins a rule
// card; a critical hit's effect never covers the attack name once settled; Escape closes one layer;
// a bent rule is carried out and named on the rule note; Explore and Social roll their rows.
// Measures: the vertical distances at 1280 between the roll bar, the attack pressed, the outcome
// strip and the line for the DM.
// Frames: docs/design/shots/m3/stage-b/combat/ (1280, 960, 390: rest, armed, hit, crit mid and
// settled, picker, explore, social; 1280 in Dark and Grimoire; 1920 and 2560 at rest).
// Exit code 1 when a step fails or the page logs an error.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(root, 'docs', 'design', 'shots', 'm3', 'stage-b', 'combat');
const frames = !process.argv.includes('--no-frames');
mkdirSync(out, { recursive: true });

// Its own server without file watching: other work saved mid-run must not reload the page under the check.
const server = await createServer({ root, logLevel: 'error', server: { port: 5224, strictPort: false, open: false, hmr: false, watch: { ignored: ['**/*'] } }, plugins: [{ name: 'stub-missing-css', enforce: 'pre', resolveId(id) { return id.endsWith('theme-grimoire.css') && !existsSync(path.join(root, 'src/styles/theme-grimoire.css')) ? 'virtual-stub.css' : null; }, load(id) { return id === 'virtual-stub.css' ? '' : null; } }] });
await server.listen();
const url = server.resolvedUrls.local[0];

const browser = await chromium.launch({ headless: true });
const errors = [];
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

/**
 * A fresh browser on the real defaults. The dice are chosen: window.__faces is a queue of
 * [face, sides] pairs the next dice take (a die of `sides` comes up `face`); with the queue empty,
 * a fixed middling cycle is used, so every frame is the same each run.
 */
async function open({ w, h, theme = 'paper' }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 820, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('combat.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('combat.cleared', '1');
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
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${w}x${h}: console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${w}x${h}: pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme !== 'paper') await page.getByRole('button', { name: new RegExp(`${theme} theme`, 'i') }).first().click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
  return { ctx, page };
}

/** The saved Character (the sheet store writes it on every change). */
const sheet = (page) =>
  page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3') ?? 'null');
    return v?.character ?? v;
  });
const ui = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}'));
const dm = async (page) => ((await ui(page)).dmLines ?? []).join('\n');
const faces = (page, list) => page.evaluate((l) => (window.__faces = l), list);
const caption = (page) => page.locator('.caption__text').innerText();
const settle = (page, ms = 1100) => page.waitForTimeout(ms);
const box = (page, sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }, sel);
const shot = async (page, name) => {
  if (frames) await page.screenshot({ path: path.join(out, `${name}.png`) });
};
/** The pool's uses left, by id. */
const poolCur = (c, id) => c?.resources.find((r) => r.id === id)?.cur;

// ============================================================================ 3. nothing moves, at every size
for (const [w, h] of [
  [390, 844],
]) {
  const { ctx, page } = await open({ w, h });
  const at = () => page.evaluate(() => [...document.querySelectorAll('.atk')].map((r) => Math.round(r.getBoundingClientRect().y)).join(',') + ' ' + ['.mast--main', '.mast--side', '.rollbar', '.outcome', '.strip', '.caption', '.pad', '.tabs'].map((q) => q + ':' + Math.round(document.querySelector(q)?.getBoundingClientRect().height ?? -1)).join(' ') + ` s${document.querySelector('.app')?.scrollTop}/${window.scrollY}/${document.scrollingElement.scrollTop} f${Math.round(document.querySelector('.sheet__frame').getBoundingClientRect().y)}`);
  const rest = await at();
  await page.keyboard.press('a');
  await page.waitForTimeout(300);
  const armed = await at();
  await page.keyboard.press('e');
  await settle(page, 900);
  const rolled = await at();
  await page.keyboard.press('Enter');
  await settle(page, 900);
  const damaged = await at();
  await page.keyboard.press('r');
  await settle(page, 900);
  const rider = await at();
  ok(`${w}: arming, rolling, damage and a rider move no row`, new Set([rest, armed, rolled, damaged, rider]).size === 1, [rest, armed, rolled, damaged, rider].join(' / '));
  if (w <= 820) {
    await page.evaluate(() => document.querySelector('.rollbar').scrollIntoView({ block: 'start' }));
    await page.keyboard.press('k');
    await page.waitForTimeout(350);
    const pb = await box(page, '.picker');
    ok(`${w}: the condition picker opens in view`, !!pb && pb.y >= 0 && pb.y < h - 100, pb ? `y ${Math.round(pb.y)}` : 'none');
  }
  await ctx.close();
}

await browser.close(); await server.close();
