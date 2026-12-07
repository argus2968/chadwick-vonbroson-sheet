// Proof: the [?] on a condition row in the picker.
import { launch, open, hoverOpen, shot } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page } = await open(browser);
await page.keyboard.press('k');
await page.waitForTimeout(500);
const row = page.locator('.picker__row[data-value="conditions:poisoned"]');
console.log((await row.evaluate((e) => e.outerHTML)).slice(900, 1800));
const q = row.locator('.term, [aria-haspopup], button').last();
console.log('q', await q.evaluate((e) => e.outerHTML.slice(0, 200)).catch(() => 'none'));
console.log('hover', await hoverOpen(page, q));
await shot(page, 'cond-picker-tip');
await ctx.close(); await browser.close();
