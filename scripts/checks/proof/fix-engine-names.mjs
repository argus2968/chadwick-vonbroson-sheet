// Proof (engine fix pass): one name per attack. Rolling Booming Blade shows "Booming Blade" on the
// outcome, the DM line and the log, never the old record name "+1 Rapier + Boom. Blade".
import { launch, open, shot } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page, errors } = await open(browser);
await page.keyboard.press('w');
await page.waitForTimeout(1500);
const text = await page.evaluate(() => document.body.innerText);
const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
await shot(page, 'fix-engine-names-bb');
console.log(JSON.stringify({ oldName: /Boom\. Blade/.test(text), newName: /Booming Blade:/.test(text), clipboard: clip.slice(0, 160), oldInClip: /Boom\. Blade/.test(clip), errors }));
await ctx.close();
await browser.close();
