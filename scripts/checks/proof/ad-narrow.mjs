// Art director: the narrow sizes read top to bottom. The page scrolls inside .app, so the window is
// made as tall as the page for one still, then the still is cut into columns.
//   node scripts/checks/proof/ad-narrow.mjs <390|960> [theme] [beat]     beat: rest (default) | roll | incoming
import { launch, open, tall, columns, faces, card, park, shot } from './ad-lib.mjs';

const key = process.argv[2] ?? '390';
const theme = process.argv[3] ?? 'paper';
const beat = process.argv[4] ?? 'rest';
const [w, h] = key === '960' ? [960, 1040] : [390, 844];
const browser = await launch();
const { page } = await open(browser, { w, h, theme });
if (beat === 'roll' || beat === 'damage') {
  await page.locator('.sit .fact', { hasText: 'Hidden' }).first().click().catch((e) => console.log('hidden failed', String(e.message).split('\n')[0]));
  await faces(page, [[7, 20], [4, 20], [9, 20]]);
  await card(page, '+1 Rapier').scrollIntoViewIfNeeded();
  await card(page, '+1 Rapier').click();
  await page.waitForTimeout(1500);
  await shot(page, `narrow-${key}-${theme}-roll-screen.png`);
  if (beat === 'damage') {
    await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
    await page.locator('.go[data-judge="hit"]').click();
    await page.waitForTimeout(1500);
    await shot(page, `narrow-${key}-${theme}-damage-screen.png`);
  }
}
if (beat === 'incoming') {
  await page.locator('.endturn').scrollIntoViewIfNeeded();
  await page.locator('.endturn').click();
  await page.waitForTimeout(800);
  await page.locator('[data-hotkey="d"]').scrollIntoViewIfNeeded();
  await page.locator('[data-hotkey="d"]').fill('23');
  await page.locator('[data-incoming-damage]').fill('18');
  await page.waitForTimeout(600);
  await shot(page, `narrow-${key}-${theme}-incoming-screen.png`);
}
await park(page);
const name = `narrow-${key}-${theme}-${beat}`;
const total = await tall(page, `${name}-tall.png`);
const partH = key === '960' ? 1300 : 1712;
const parts = Math.min(key === '960' ? 2 : 4, Math.ceil(total / partH));
await columns(browser, `${name}-tall.png`, `${name}-columns.png`, { w, partH, parts, label: `${key} ${theme} ${beat}: page height ${total}px, first ${parts * partH}px shown` });
const where = await page.evaluate(() => {
  const y = (s) => {
    const e = document.querySelector(s);
    return e ? Math.round(e.getBoundingClientRect().top + (document.querySelector('.app')?.scrollTop ?? 0)) : null;
  };
  return { stage: y('.ev'), hand: y('.hand'), situation: y('.sit'), gear: y('.gear'), tline: y('.tline') };
});
console.log(name, 'page', total, JSON.stringify(where), page.errs.length ? 'ERRS ' + page.errs[0] : 'clean');
await browser.close();
