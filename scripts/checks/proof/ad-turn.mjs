// Art director: every beat of one turn as stills, opened from disk, headless.
//   node scripts/checks/proof/ad-turn.mjs [theme] [w] [h]
// Stills are written as turn-<w>-<theme>-NN-<beat>.png, and a crop of the table (left column) beside them.
import { launch, open, faces, card, shot, park, stage, box } from './ad-lib.mjs';

const theme = process.argv[2] ?? 'paper';
const w = Number(process.argv[3] ?? 1280);
const h = Number(process.argv[4] ?? 1300);
const browser = await launch();
const { page } = await open(browser, { w, h, theme });
let n = 0;
const snap = async (beat, { hold = false } = {}) => {
  n += 1;
  if (!hold) await park(page);
  const name = `turn-${w}-${theme}-${String(n).padStart(2, '0')}-${beat}`;
  await shot(page, `${name}.png`);
  const s = await stage(page);
  console.log(name, JSON.stringify({ beat: s.beat, title: s.title, total: s.total, dice: s.dice, offers: s.offers, next: s.next, say: s.say.slice(0, 90), tokens: s.tokens, phase: s.phase }));
};
const tryDo = async (label, fn) => {
  try {
    await fn();
  } catch (e) {
    console.log(`STEP FAILED ${label}: ${String(e.message).split('\n')[0]}`);
  }
};
const seeEv = async () => {
  if (w > 820) return;
  await page.evaluate(() => document.querySelector('.ev')?.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(200);
};

console.log('table box', JSON.stringify(await box(page, '.table')), 'stage', JSON.stringify(await box(page, '.ev')), 'hand', JSON.stringify(await box(page, '.hand')));
await snap('rest');
await tryDo('hidden', async () => {
  await page.locator('.sit .fact', { hasText: 'Hidden' }).first().click();
  await page.waitForTimeout(300);
});
await snap('hidden');
await tryDo('lift', async () => {
  await card(page, '+1 Rapier').scrollIntoViewIfNeeded();
  await card(page, '+1 Rapier').hover();
  await page.waitForTimeout(450);
});
await snap('card-lifted', { hold: true });
await tryDo('play', async () => {
  await faces(page, [[7, 20], [4, 20], [9, 20]]);
  await card(page, '+1 Rapier').click();
  await page.waitForTimeout(1400);
  await seeEv();
});
await snap('response-window');
await tryDo('lucky', async () => {
  await faces(page, [[16, 20]]);
  await page.locator('.offer[data-boost="lucky"]').click();
  await page.waitForTimeout(1100);
});
await snap('after-lucky');
await tryDo('hit', async () => {
  await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
  await page.locator('.go[data-judge="hit"]').click();
  await page.waitForTimeout(1500);
});
await snap('damage');
await tryDo('cunning', async () => {
  await card(page, 'Cunning Action').scrollIntoViewIfNeeded();
  await card(page, 'Cunning Action').click();
  await page.waitForTimeout(700);
  await seeEv();
});
await snap('cunning-ask');
await tryDo('hide', async () => {
  await faces(page, [[15, 20]]);
  await page.locator('.ev__choices .go', { hasText: 'Hide' }).click();
  await page.waitForTimeout(1300);
});
await snap('hide-stealth');
await tryDo('end', async () => {
  await page.locator('.endturn').scrollIntoViewIfNeeded();
  await page.locator('.endturn').click();
  await page.waitForTimeout(800);
  await seeEv();
});
await snap('their-turn');
await tryDo('incoming', async () => {
  await page.locator('[data-hotkey="d"]').fill('23');
  await page.locator('[data-incoming-damage]').fill('18');
  await page.waitForTimeout(500);
});
await snap('incoming');
await tryDo('shield', async () => {
  await page.locator('.answer', { hasText: 'Shield' }).locator('.answer__go').first().click();
  await page.waitForTimeout(1000);
});
await snap('shield');
await tryDo('new turn', async () => {
  await page.locator('.endturn').scrollIntoViewIfNeeded();
  await page.locator('.endturn').click();
  await page.waitForTimeout(900);
  await seeEv();
});
await snap('new-turn');
console.log(page.errs.length ? 'ERRORS ' + [...new Set(page.errs)].slice(0, 6).join(' | ') : 'no console errors', page.ext.length ? `EXTERNAL ${page.ext.length}` : 'no outside requests');
await browser.close();
