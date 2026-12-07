// The changed parts in Dark and Grimoire: a rolled attack with Lucky, the typed incoming roll, the pad at 960.
import { launch, open, shot, faces } from './lib.mjs';
const browser = await launch();
for (const theme of ['dark', 'grimoire']) {
  for (const w of [1280, 960]) {
    const { ctx, page } = await open(browser, { w, h: 1300, theme });
    await faces(page, [[1, 20]]);
    await page.keyboard.press('q');
    await page.waitForTimeout(1100);
    // (the table: the incoming attack is typed on the stage after D; it replaced the Defend block)
    await page.keyboard.press('Escape');
    await page.keyboard.press('d');
    await page.waitForTimeout(200);
    const field = page.locator('[data-hotkey="d"]').first();
    await field.fill('23');
    await page.waitForTimeout(400);
    await page.mouse.move(2, 2);
    await shot(page, `theme-${theme}-${w}.png`, { x: 0, y: 0, width: w, height: 720 });
    if (page.errs.length) console.log(theme, w, 'ERRS', page.errs.slice(0, 3));
    await ctx.close();
  }
}
await browser.close();
console.log('done');
