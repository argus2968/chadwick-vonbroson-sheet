// Headless screenshots of the play screen for design review. No window is shown.
//   node scripts/shots.mjs            builds, serves dist/ on a free port, writes docs/design/shots/*.png
//   node scripts/shots.mjs --only=play-1280,tooltip   capture a subset
import { chromium } from 'playwright';
import { preview, build } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs', 'design', 'shots');
mkdirSync(out, { recursive: true });

const only = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7).split(',').filter(Boolean);
const want = (name) => only.length === 0 || only.some((o) => name.startsWith(o));

if (!process.argv.includes('--no-build')) await build({ root, logLevel: 'error' });
const server = await preview({ root, logLevel: 'error', preview: { port: 5199, strictPort: false, open: false } });
const url = server.resolvedUrls.local[0];

const browser = await chromium.launch({ headless: true });
const errors = [];

async function open(width, height, { theme = 'dark', scale = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: width < 760, isMobile: width < 760 });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme === 'paper') await page.getByRole('button', { name: /Paper theme/ }).click();
  await page.waitForTimeout(350);
  return { ctx, page };
}
const snap = async (page, name) => {
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  console.log('shot', name);
};
async function shot(name, width, height, opts, steps) {
  if (!want(name)) return;
  const { ctx, page } = await open(width, height, opts);
  try {
    if (steps) await steps(page);
    await snap(page, name);
  } catch (e) {
    errors.push(`${name}: ${e.message.split('\n')[0]}`);
  }
  await ctx.close();
}

// the play screen at the four sizes, dark
await shot('play-1280', 1280, 1300);
await shot('play-2560', 2560, 1440);
await shot('play-1440x900', 1440, 900);
await shot('play-phone', 390, 844, { scale: 2 });
await shot('play-phone-sheet', 390, 844, { scale: 2 }, async (p) => p.getByRole('button', { name: 'Sheet' }).click());
await shot('play-phone-items', 390, 844, { scale: 2 }, async (p) => p.getByRole('button', { name: 'Items' }).click());

// Paper theme
await shot('play-1280-paper', 1280, 1300, { theme: 'paper' });
await shot('inventory-1280-paper', 1280, 1300, { theme: 'paper' }, async (p) => {
  await p.keyboard.press('i');
  await p.getByRole('button', { name: /Cloak of Displacement/ }).first().click();
});

// centre tabs
await shot('tab-explore', 1280, 1300, {}, async (p) => p.keyboard.press('2'));
await shot('tab-social', 1280, 1300, {}, async (p) => p.keyboard.press('3'));

// inventory: over the play screen, with an item selected, and pinned beside it
await shot('inventory-1280', 1280, 1300, {}, async (p) => p.keyboard.press('i'));
await shot('inventory-1280-selected', 1280, 1300, {}, async (p) => {
  await p.keyboard.press('i');
  await p.getByRole('button', { name: /Sentinel Shield/ }).first().click();
});
await shot('inventory-2560-pinned', 2560, 1440, {}, async (p) => {
  await p.getByRole('button', { name: /Potion of Healing/ }).last().click();
});

// a roll that just landed: attack with advantage, then its damage
await shot('roll-attack', 1280, 1300, {}, async (p) => {
  await p.getByRole('radio', { name: 'Advantage', exact: true }).click();
  await p.getByRole('button', { name: /Roll to hit with Booming Blade/ }).click();
});
await shot('roll-damage', 1280, 1300, {}, async (p) => {
  await p.getByRole('button', { name: /Roll to hit with Booming Blade/ }).click();
  await p.getByRole('button', { name: /^Roll (critical )?damage$/ }).click();
});

// defend: an incoming hit with its reaction outcomes
await shot('defend', 1280, 1300, {}, async (p) => {
  await p.getByRole('button', { name: 'Stealth' }).first().click();
  const defend = p.locator('.defend');
  await defend.locator('input').nth(0).fill('23');
  await defend.locator('input').nth(1).fill('14');
});

// nested rule cards: two levels deep, the first one pinned
await shot('tooltip', 1280, 1300, {}, async (p) => {
  await p.locator('.res .term', { hasText: 'Masque Charm' }).click();
  await p.waitForSelector('.tip');
  await p.locator('.tip .term').first().hover();
  await p.waitForTimeout(900);
});
await shot('tooltip-inventory', 1280, 1300, {}, async (p) => {
  await p.keyboard.press('i');
  await p.getByRole('button', { name: /Sentinel Shield/ }).first().click();
  await p.locator('.detail .term').first().click();
  await p.waitForSelector('.tip');
  await p.locator('.tip .term').first().hover();
  await p.waitForTimeout(900);
});

// the condition picker, with two states on
await shot('conditions', 1280, 1300, {}, async (p) => {
  await p.getByRole('button', { name: 'Conditions' }).click();
  const picker = p.locator('.picker');
  await picker.getByRole('button', { name: 'Poisoned' }).click();
  await picker.getByRole('button', { name: 'Hidden' }).click();
  await picker.getByRole('button', { name: 'Grappled' }).hover();
});

await browser.close();
await new Promise((r) => server.httpServer.close(r));
console.log(errors.length ? `ERRORS\n${errors.join('\n')}` : 'no console errors');
process.exit(errors.length ? 1 : 0);
