// Headless screenshots of the play screen for design review. No window is shown.
//   node scripts/shots.mjs                       builds, serves dist/ on a free port, writes docs/design/shots/*.png
//   node scripts/shots.mjs --only=play,roll      capture the shots whose names start with these
//   node scripts/shots.mjs --no-build            reuse the last build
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

async function open(width, height, { theme = 'paper', scale = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: width < 760, isMobile: width < 760 });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (theme === 'dark') await page.getByRole('button', { name: /Dark theme/ }).click();
  await page.waitForTimeout(350);
  return { ctx, page };
}
const snap = async (page, name) => {
  // headless clicks can nudge the scroll position; every still is taken with the page at rest
  if (!name.includes('scrolled')) await page.locator('.play__scroll').evaluate((el) => el.scrollTo(0, 0));
  await page.waitForTimeout(520);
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
const hit = (p, name = 'Booming Blade') => p.getByRole('button', { name: new RegExp(`^Roll to hit with ${name}`) });
const cell = (p, name) => p.locator('.sit__cell', { hasText: name });

// the play screen: Paper first, then Dark, then the other sizes
await shot('play-1280', 1280, 1300);
await shot('play-1280-dark', 1280, 1300, { theme: 'dark' });
await shot('play-2560', 2560, 1440);
await shot('play-1440x900', 1440, 900);
await shot('play-1280-scrolled', 1280, 900, {}, async (p) => {
  await p.locator('.play__scroll').evaluate((el) => el.scrollTo(0, 420));
});
await shot('play-phone', 390, 844, { scale: 2 });
await shot('play-phone-sheet', 390, 844, { scale: 2 }, async (p) => p.getByRole('button', { name: 'Sheet' }).click());
await shot('play-phone-items', 390, 844, { scale: 2 }, async (p) => p.getByRole('button', { name: 'Items' }).click());

// centre tabs
await shot('tab-explore', 1280, 1300, {}, async (p) => p.keyboard.press('2'));
await shot('tab-social', 1280, 1300, {}, async (p) => p.keyboard.press('3'));

// a roll that just landed: Hidden gives advantage, then the attack, then its damage
await shot('roll-attack', 1280, 1300, {}, async (p) => {
  await cell(p, 'Hidden').click();
  await hit(p).click();
});
await shot('roll-damage', 1280, 1300, {}, async (p) => {
  await hit(p).click();
  await p.keyboard.press('Enter');
});
// a critical hit: real rolls, repeated until a natural 20 comes up
await shot('roll-crit', 1280, 1300, {}, async (p) => {
  await cell(p, 'Grants advantage').click();
  for (let i = 0; i < 200; i++) {
    await hit(p).click();
    if (await p.locator('.slip__main[data-crit="true"]').count()) break;
    await cell(p, 'Grants advantage').focus();
  }
});
await shot('roll-crit-damage', 1280, 1300, {}, async (p) => {
  await cell(p, 'Grants advantage').click();
  for (let i = 0; i < 200; i++) {
    await hit(p).click();
    if (await p.locator('.slip__main[data-crit="true"]').count()) break;
  }
  await p.locator('.sec h3').first().click();
  await p.keyboard.press('Enter');
});
await shot('roll-save', 1280, 1300, {}, async (p) => {
  await p.getByRole('button', { name: /^Dexterity save/ }).click();
  await p.keyboard.press('v');
  await p.keyboard.type('18');
});

// conditions: pointing at one previews it across the sheet; pressing stamps it on
await shot('condition-preview', 1280, 1300, {}, async (p) => {
  await p.keyboard.press('k');
  await p.locator('.picker').getByRole('button', { name: 'Restrained' }).hover();
});
await shot('condition-stamped', 1280, 1300, {}, async (p) => {
  await p.keyboard.press('k');
  const picker = p.locator('.picker');
  await picker.getByRole('button', { name: 'Poisoned' }).click();
  await picker.getByRole('button', { name: 'Grappled' }).click();
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  await cell(p, 'Hidden').click();
  await p.mouse.move(700, 1250);
});

// hit points held mid-scrub, with its consequences
await shot('hp-scrub', 1280, 1300, {}, async (p) => {
  await p.locator('.status__conc select').selectOption('bless');
  const box = await p.locator('.hp__scale').boundingBox();
  await p.mouse.move(box.x + box.width - 20, box.y + 8);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width - 150, box.y + 10, { steps: 8 });
});
await shot('heal-preview', 1280, 1300, {}, async (p) => {
  await p.locator('[data-hotkey="h"]').fill('31');
  await p.keyboard.press('Enter');
  await p.locator('.quick__row', { hasText: 'Potion of Healing' }).getByRole('button', { name: 'Drink' }).hover();
});

// off your turn: an incoming hit with each reaction's outcome, Shield pointed at
await shot('defend', 1280, 1300, {}, async (p) => {
  await p.keyboard.press('d');
  await p.keyboard.type('23');
  await p.keyboard.press('Tab');
  await p.keyboard.type('14');
  await p.locator('.react', { hasText: 'Shield' }).getByRole('button', { name: /from ring/ }).hover();
});

// a long rest: the squeegee pass, caught part way across
if (want('rest')) {
  const { ctx, page } = await open(1280, 1300);
  await page.locator('[data-hotkey="h"]').fill('22');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Long rest' }).click();
  await page.waitForTimeout(330);
  await page.screenshot({ path: path.join(out, 'rest.png') });
  console.log('shot rest');
  await ctx.close();
}

// footnote cards: two deep, the first pinned
await shot('tooltip', 1280, 1300, {}, async (p) => {
  await p.locator('.res .term', { hasText: 'Masque Charm' }).click();
  await p.waitForSelector('.tip');
  await p.locator('.tip .term').first().hover();
  await p.waitForTimeout(900);
});

// search
await shot('search', 1280, 1300, {}, async (p) => {
  await p.keyboard.press('/');
  await p.keyboard.type('ste');
});
await shot('search-rule', 1280, 1300, {}, async (p) => {
  await p.keyboard.press('/');
  await p.keyboard.type('cloak');
  await p.keyboard.press('ArrowDown');
});

// inventory: the insert, an item opened, a card held over another place, pinned on a wide window
await shot('inventory-1280', 1280, 1300, {}, async (p) => p.keyboard.press('i'));
await shot('inventory-selected', 1280, 1300, {}, async (p) => {
  await p.keyboard.press('i');
  await p.locator('.item', { hasText: 'Sentinel Shield' }).first().click();
});
await shot('inventory-drag', 1280, 1300, {}, async (p) => {
  await p.keyboard.press('i');
  await p.waitForTimeout(500);
  const from = await p.locator('.item', { hasText: 'Silk Rope' }).boundingBox();
  const to = await p.locator('.zone', { hasText: 'Carried' }).first().boundingBox();
  await p.mouse.move(from.x + 60, from.y + 18);
  await p.mouse.down();
  await p.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
  await p.mouse.move(to.x + 90, to.y + 70, { steps: 14 });
});
await shot('inventory-2560-pinned', 2560, 1440);
await shot('inventory-dark', 1280, 1300, { theme: 'dark' }, async (p) => {
  await p.keyboard.press('i');
  await p.locator('.item', { hasText: 'Cloak of Displacement' }).first().click();
});
await shot('roll-dark', 1280, 1300, { theme: 'dark' }, async (p) => {
  await cell(p, 'Hidden').click();
  await hit(p).click();
});

await browser.close();
await new Promise((r) => server.httpServer.close(r));
console.log(errors.length ? `ERRORS\n${errors.join('\n')}` : 'no console errors');
process.exit(errors.length ? 1 : 0);
