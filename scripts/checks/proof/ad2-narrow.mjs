// Art director r2: the table at 960 x 1040 and 390 x 844, each theme: the first screen, the whole
// scrolled page at rest and with a roll on the stage, cut into screens side by side.
//   node scripts/checks/proof/ad2-narrow.mjs <w> <h> [theme ...]
import { launch, open, faces, card, shot, tallShot, columns, tryDo, park } from './ad2-lib.mjs';

const w = Number(process.argv[2] ?? 390);
const h = Number(process.argv[3] ?? 844);
const themes = process.argv.slice(4).length ? process.argv.slice(4) : ['paper', 'dark', 'grimoire'];
const browser = await launch();
for (const theme of themes) {
  const { page, ctx } = await open(browser, { w, h, theme, touch: w <= 820 });
  const tag = `narrow-${w}-${theme}`;
  await shot(page, `${tag}-rest-screen.png`);
  const hh = await tallShot(page, `${tag}-rest-tall.png`);
  const parts = Math.min(8, Math.ceil(hh / h));
  await columns(browser, `${tag}-rest-tall.png`, `${tag}-rest-columns.png`, { w, partH: h, parts, label: `${w} x ${h} ${theme} at rest: ${hh} px tall = ${(hh / h).toFixed(1)} screens` });
  console.log(tag, 'rest height', hh, 'screens', (hh / h).toFixed(1));
  await tryDo('play', async () => {
    await page.evaluate(() => document.querySelector(".fact[data-state-id='hidden']")?.scrollIntoView({ block: 'center' }));
    await page.locator(".fact[data-state-id='hidden']").first().click();
    await page.waitForTimeout(400);
    await faces(page, [[7, 20], [4, 20], [9, 20]]);
    await card(page, '+1 Rapier').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await shot(page, `${tag}-hand-screen.png`);
    await card(page, '+1 Rapier').click();
    await page.waitForTimeout(350);
    await shot(page, `${tag}-roll-350ms-screen.png`);
    await page.waitForTimeout(1500);
    await shot(page, `${tag}-roll-screen.png`);
    const scrollY = await page.evaluate(() => Math.round(scrollY || document.querySelector('.app')?.scrollTop || 0));
    console.log(tag, 'after the press the page is scrolled to', scrollY);
  });
  await tryDo('roll tall', async () => {
    const h2 = await tallShot(page, `${tag}-roll-tall.png`);
    await columns(browser, `${tag}-roll-tall.png`, `${tag}-roll-columns.png`, { w, partH: h, parts: Math.min(8, Math.ceil(h2 / h)), label: `${w} x ${h} ${theme}, roll on the stage: ${h2} px tall` });
  });
  await tryDo('hit', async () => {
    await faces(page, [[6, 8], [3, 6], [5, 6], [2, 6]]);
    await page.locator('[data-judge="hit"]').first().scrollIntoViewIfNeeded();
    await page.locator('[data-judge="hit"]').first().click();
    await page.waitForTimeout(1800);
    await shot(page, `${tag}-damage-screen.png`);
  });
  await tryDo('their', async () => {
    await page.locator('.endturn').first().scrollIntoViewIfNeeded();
    await page.locator('.endturn').first().click();
    await page.waitForTimeout(800);
    await page.locator('[data-hotkey="d"]').first().scrollIntoViewIfNeeded();
    await page.locator('[data-hotkey="d"]').first().fill('23');
    await page.locator('[data-incoming-damage]').first().fill('18');
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('.ev')?.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(250);
    await shot(page, `${tag}-incoming-screen.png`);
  });
  if (w > 820) await park(page);
  console.log(tag, page.errs.length ? 'ERRORS ' + [...new Set(page.errs)].slice(0, 4).join(' | ') : 'no console errors');
  await ctx.close();
}
await browser.close();
