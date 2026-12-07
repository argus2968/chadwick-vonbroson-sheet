// Art director r2: the beats outside the plain turn (concentration save, 0 hit points, death save)
// and the wide windows. Headless, from disk.   node scripts/checks/proof/ad2-extra.mjs [group ...]
import { launch, open, faces, card, shot, park, stage, tryDo } from './ad2-lib.mjs';

const want = process.argv.slice(2);
const on = (g) => !want.length || want.includes(g);
const browser = await launch();
const STAGE = { x: 0, y: 340, width: 806, height: 400 };

if (on('conc')) {
  const { page, ctx } = await open(browser, { w: 1280, h: 1300, touch: false });
  await tryDo('bless', async () => {
    await card(page, 'Bless').click();
    await page.waitForTimeout(600);
    await park(page);
    await shot(page, 'extra-bless-ask.png', STAGE);
    if (await page.locator('.go--opt').count()) await page.locator('.go--opt').first().click();
    await page.waitForTimeout(900);
    await park(page);
    await shot(page, 'extra-bless-cast.png');
  });
  await tryDo('hit while concentrating', async () => {
    await page.locator('.endturn').click();
    await page.waitForTimeout(700);
    await page.locator('[data-hotkey="d"]').first().fill('23');
    await page.locator('[data-incoming-damage]').first().fill('18');
    await page.waitForTimeout(400);
    await page.locator('.go--take').first().click();
    await page.waitForTimeout(1900);
    await park(page);
    await shot(page, 'extra-conc-prompt.png');
    console.log('conc', JSON.stringify(await stage(page)));
    await faces(page, [[11, 20], [5, 20]]);
    const roll = page.locator('[data-concentration-roll]').first();
    if (await roll.count()) {
      await roll.click();
      await page.waitForTimeout(1900);
      await park(page);
      await shot(page, 'extra-conc-rolled.png');
      console.log('conc rolled', JSON.stringify(await stage(page)));
    } else console.log('no [data-concentration-roll] on the page');
  });
  console.log('conc', page.errs.length ? page.errs.slice(0, 3).join(' | ') : 'no console errors');
  await ctx.close();
}

if (on('down')) {
  const { page, ctx } = await open(browser, { w: 1280, h: 1300, touch: false });
  await tryDo('down', async () => {
    await page.locator('.endturn').click();
    await page.waitForTimeout(700);
    await page.locator('[data-hotkey="d"]').first().fill('30');
    await page.locator('[data-incoming-damage]').first().fill('75');
    await page.waitForTimeout(400);
    await page.locator('.go--take').first().click();
    await page.waitForTimeout(2200);
    await park(page);
    await shot(page, 'extra-down.png');
    console.log('down', JSON.stringify(await stage(page)));
    await page.locator('.endturn').click();
    await page.waitForTimeout(900);
    await park(page);
    await shot(page, 'extra-down-my-turn.png');
    await faces(page, [[14, 20]]);
    await page.locator('.ev__next .go--hit').first().click();
    await page.waitForTimeout(1900);
    await park(page);
    await shot(page, 'extra-death-save-1.png');
    console.log('death save', JSON.stringify(await stage(page)));
  });
  console.log('down', page.errs.length ? page.errs.slice(0, 3).join(' | ') : 'no console errors');
  await ctx.close();
}

if (on('wide')) {
  for (const [w, h] of [[1920, 1080], [2560, 1440]]) {
    const { page, ctx } = await open(browser, { w, h, touch: false });
    await shot(page, `wide-${w}-rest.png`);
    await tryDo('roll', async () => {
      await faces(page, [[12, 20]]);
      await card(page, '+1 Rapier').click();
      await page.waitForTimeout(1900);
      await park(page);
      await shot(page, `wide-${w}-roll.png`);
    });
    const m = await page.evaluate(() => {
      const r = (s) => {
        const e = document.querySelector(s);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)];
      };
      return { table: r('.table'), ev: r('.ev'), hand: r('.hand'), card: r('.tcard'), doc: document.documentElement.scrollHeight };
    });
    console.log(w, h, JSON.stringify(m), page.errs.length ? page.errs.slice(0, 2).join(' | ') : 'no console errors');
    await ctx.close();
  }
}
await browser.close();
