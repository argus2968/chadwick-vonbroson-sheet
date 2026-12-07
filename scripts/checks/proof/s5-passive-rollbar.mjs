// Proof: does the one-roll roll-mode bar change the passive scores?
import { launch, open } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page } = await open(browser);
const read = () => page.evaluate(() => [...document.querySelectorAll('.ref dt')].slice(0, 3).map((d) => `${d.textContent.trim()} ${d.nextElementSibling?.textContent.trim()}`).join(' | '));
console.log('normal      ', await read());
await page.keyboard.press('a');
await page.waitForTimeout(400);
console.log('A (adv bar) ', await read());
await page.keyboard.press('d');
await page.waitForTimeout(400);
console.log('D (dis bar) ', await read());
console.log('bar note:', (await page.locator('.rollbar').innerText()).replace(/\s+/g, ' ').slice(0, 200));
await ctx.close(); await browser.close();
