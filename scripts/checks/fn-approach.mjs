// Headless check: every footnote mark [?] of the stage can be reached with a mouse the way a hand
// moves one, and pressing it opens its rule card instead of rolling the row or spending the card.
// No window is shown.
//
//   node scripts/checks/fn-approach.mjs          its own dev server (port 5216 or the next free one)
//
// Why it exists: Playwright's hover() puts the pointer on the target in one jump. A hand crosses
// the row first, and the row answers the pointer (it lifts, its header is transformed). In stage B
// that made the header a stacking context under the row's press target, so the mark could not be
// reached on any row and a press on it rolled the attack, while every check that used hover()
// passed. This check walks the pointer onto each mark in 24 steps from the left, from above, from
// the right and from below, waits, and asks whether the card is open; then it walks on again and
// presses, and asks that the card is open and that nothing was rolled or spent.
// Covered (rewritten for the table, src/ui/table): the cards of the hand in Combat, Explore and
// Social at 1280 x 1300, and the Combat hand at 960 x 1040. A card's [?] shows only while its card
// is pointed at, so walking onto it across the card is exactly the hand's path. Also: a press on a
// card's name still plays the card, and the mode switch of a weapon still switches when present.
// Exit code 1 when any mark fails or the page logs an error.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const server = await createServer({ root, logLevel: 'error', server: { port: 5216, strictPort: false, open: false, hmr: false, watch: { ignored: ['**/*'] } } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ headless: true });
const errors = [];
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (!pass) failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

async function open(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('fn.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('fn.cleared', '1');
    }
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${w}: console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${w}: pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
  return { ctx, page };
}

const cards = (page) => page.evaluate(() => document.querySelectorAll('.tip').length);
/** Changes when anything is rolled, spent or written for the DM. */
const stamp = (page) =>
  page.evaluate(() => `${document.querySelector('.ev')?.getAttribute('data-beat') ?? ''}|${document.querySelector('.ev')?.textContent ?? ''}|${(localStorage.getItem('chadwick_vonbroson_v3') ?? '').length}|${localStorage.getItem('sheet.ui.v3') ?? ''}`);
async function rest(page) {
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(110);
  }
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.mouse.move(4, 4);
  await page.waitForTimeout(280);
}

/** Every mark matched by `sel`, from four sides and then pressed. */
async function marks(page, scene, sel) {
  const n = await page.locator(sel).count();
  ok(`${scene}: marks found`, n > 0, `${n}`);
  for (let i = 0; i < n; i++) {
    const mark = page.locator(sel).nth(i);
    await mark.scrollIntoViewIfNeeded();
    const name = await mark.evaluate((e) => e.parentElement?.querySelector('.tcard')?.getAttribute('data-card') ?? '?');
    const missed = [];
    for (const from of ['left', 'above', 'right', 'below']) {
      await rest(page);
      const b = await mark.boundingBox();
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      const start = from === 'left' ? [cx - 120, cy] : from === 'right' ? [cx + 60, cy] : from === 'above' ? [cx, cy - 40] : [cx, cy + 40];
      await page.mouse.move(start[0], start[1]);
      await page.waitForTimeout(100);
      await page.mouse.move(cx, cy, { steps: 24 });
      await page.waitForTimeout(700);
      if (!(await cards(page))) missed.push(from);
    }
    await rest(page);
    const b = await mark.boundingBox();
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    await page.mouse.move(cx - 120, cy);
    await page.mouse.move(cx, cy, { steps: 24 });
    const before = await stamp(page);
    await page.mouse.click(cx, cy);
    await page.waitForTimeout(650);
    const opened = (await cards(page)) > 0;
    const acted = (await stamp(page)) !== before;
    ok(`${scene}: [?] of ${name}`, missed.length === 0 && opened && !acted, missed.length || !opened || acted ? `no card from: ${missed.join(', ') || 'none'}; press ${opened ? 'opened the card' : 'opened NO card'}${acted ? ' and ROLLED OR SPENT' : ''}` : 'card from four sides; a press opens it and rolls nothing');
  }
  await rest(page);
}

/** A press on a part of the row's header that is not a control still rolls the row. */
async function pressThrough(page, what, sel) {
  const b = await page.locator(sel).first().boundingBox();
  const x = b.x + Math.min(30, b.width / 2);
  const y = b.y + b.height / 2;
  const before = await stamp(page);
  await page.mouse.move(x - 60, y);
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.click(x, y);
  await page.waitForTimeout(900);
  ok(`a press on ${what} rolls the row`, (await stamp(page)) !== before);
  ok(`a press on ${what} opens no card`, (await cards(page)) === 0);
  await rest(page);
}

{
  const { ctx, page } = await open(1280, 1300);
  await marks(page, 'combat 1280', '.hand .tcard__fn');
  await pressThrough(page, 'an attack card name', '.hand .tcard[data-group="attack"][data-playable="true"] .tcard__name');
  // (the attack spent the action: the next playable card is a bonus action or reaction)
  await pressThrough(page, 'a playable card art', '.hand .tcard[data-playable="true"] .tcard__art');
  const thrown = page.locator('.modes__m', { hasText: /thrown/i }).first();
  if (await thrown.count()) {
    await thrown.click();
    await page.waitForTimeout(250);
    ok('the mode switch of a weapon switches', /thrown/i.test(await page.locator('.modes__m[aria-checked="true"]').first().innerText()));
    await page.locator('.modes__m', { hasText: /melee/i }).first().click();
  }
  await page.keyboard.press('2');
  await page.waitForTimeout(500);
  await marks(page, 'explore 1280', '.hand[data-scene="explore"] .tcard__fn');
  await pressThrough(page, 'a check card name', '.hand[data-scene="explore"] .tcard[data-playable="true"] .tcard__name');
  await page.keyboard.press('3');
  await page.waitForTimeout(500);
  await marks(page, 'social 1280', '.hand[data-scene="social"] .tcard__fn');
  await ctx.close();
}
{
  const { ctx, page } = await open(960, 1040);
  await marks(page, 'combat 960', '.hand .tcard__fn');
  await ctx.close();
}

await browser.close();
await server.close();
if (errors.length) console.log(`ERRORS\n${errors.join('\n')}`);
console.log(failed || errors.length ? `footnote check failed: ${failed} step(s)` : 'every footnote mark can be reached and pressed');
process.exit(failed || errors.length ? 1 : 0);
