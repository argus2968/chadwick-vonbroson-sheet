// Art director r2: every beat of one turn as stills, opened from disk, headless, by pointer.
//   node scripts/checks/proof/ad2-turn.mjs [theme] [w] [h]
// Stills: r2/turn-<w>-<theme>-NN-<beat>.png
import { launch, open, faces, card, shot, park, stage, tryDo } from './ad2-lib.mjs';

const theme = process.argv[2] ?? 'paper';
const w = Number(process.argv[3] ?? 1280);
const h = Number(process.argv[4] ?? 1300);
const browser = await launch();
const { page } = await open(browser, { w, h, theme, touch: false });
let n = 0;
const narrow = w <= 1000;
const see = async (sel) => {
  if (!narrow) return;
  await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'start' }), sel);
  await page.waitForTimeout(220);
};
const snap = async (beat, { hold = false, sub = false } = {}) => {
  if (!sub) n += 1;
  if (!hold) await park(page);
  const name = `turn-${w}-${theme}-${String(n).padStart(2, '0')}${sub ? sub : ''}-${beat}`;
  await shot(page, `${name}.png`);
  const s = await stage(page);
  console.log(name, JSON.stringify({ beat: s.beat, title: s.title, total: s.total, dice: s.dice, offers: s.offers, next: s.next, say: s.say.slice(0, 80), tokens: s.tokens, phase: s.phase }));
};
const press = async (loc) => {
  const el = typeof loc === 'string' ? page.locator(loc).first() : loc;
  await el.scrollIntoViewIfNeeded();
  await el.click();
};

await snap('rest');
await tryDo('hidden', async () => {
  await press(".fact[data-state-id='hidden']");
  await page.waitForTimeout(450);
});
await see('.tstage');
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
  await page.waitForTimeout(110);
  await see('.tstage');
  await snap('roll-150ms', { hold: true, sub: 'a' });
  await page.waitForTimeout(380);
  await snap('roll-550ms', { hold: true, sub: 'b' });
  await page.waitForTimeout(1200);
});
await snap('response-window');
await tryDo('lucky', async () => {
  await faces(page, [[16, 20]]);
  await press('.offer[data-boost="lucky"]');
  await page.waitForTimeout(200);
  await snap('lucky-250ms', { hold: true, sub: 'a' });
  await page.waitForTimeout(1000);
});
await snap('after-lucky');
await tryDo('hit', async () => {
  await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
  await press('[data-judge="hit"]');
  await page.waitForTimeout(250);
  await see('.tstage');
  await snap('damage-300ms', { hold: true, sub: 'a' });
  await page.waitForTimeout(1500);
});
await snap('damage');
await tryDo('cunning lift', async () => {
  await card(page, 'Cunning Action').scrollIntoViewIfNeeded();
  await card(page, 'Cunning Action').hover();
  await page.waitForTimeout(450);
});
await snap('cunning-lifted', { hold: true });
await tryDo('cunning', async () => {
  await faces(page, [[15, 20], [11, 20]]);
  const hide = page.locator('.slot[data-note-on] .tcard__tab', { hasText: /hide/i }).first();
  if (await hide.count()) {
    await hide.click();
  } else {
    await card(page, 'Cunning Action').click();
    await page.waitForTimeout(500);
    await see('.tstage');
    await snap('cunning-ask', { sub: 'a' });
    await press(page.locator('.go--opt', { hasText: /hide/i }).first());
  }
  await page.waitForTimeout(1700);
  await see('.tstage');
});
await snap('hide-stealth');
await tryDo('end', async () => {
  await press('.endturn');
  await page.waitForTimeout(800);
  await see('.tstage');
});
await snap('their-turn');
await tryDo('incoming', async () => {
  await page.locator('[data-hotkey="d"]').first().fill('23');
  await page.locator('[data-incoming-damage]').first().fill('18');
  await page.waitForTimeout(500);
});
await snap('incoming');
await tryDo('shield', async () => {
  await press(page.locator('.answer__go').first());
  await page.waitForTimeout(1000);
});
await snap('shield');
await tryDo('new turn', async () => {
  await press('.endturn');
  await page.waitForTimeout(260);
  await see('.tstage');
  await snap('new-turn-300ms', { hold: true, sub: 'a' });
  await page.waitForTimeout(800);
});
await snap('new-turn');
console.log(page.errs.length ? 'ERRORS ' + [...new Set(page.errs)].slice(0, 6).join(' | ') : 'no console errors', page.ext.length ? `EXTERNAL ${page.ext.length}` : 'no outside requests');
await browser.close();
