// Levels: 7 -> 10 -> back to 7 leaves the character as it was (proof, headless).
import { launch, open, sheet, blur } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page } = await open(browser);
// force one save of the default character: toggle New turn twice is not neutral; use theme (UI) then a coin +1/-1
await page.keyboard.press('i');
await page.waitForTimeout(600);
let ins = page.locator('.insert').last();
await ins.getByRole('button', { name: 'Increase Copper pieces' }).click();
await ins.getByRole('button', { name: 'Decrease Copper pieces' }).click();
await page.waitForTimeout(300);
const before = await sheet(page);
await blur(page); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
await blur(page); await page.keyboard.press('l'); await page.waitForTimeout(600);
ins = page.locator('.insert').last();
await ins.getByRole('button', { name: /^Level 10:/ }).click(); await page.waitForTimeout(300);
await ins.getByRole('button', { name: /^Apply level 10/ }).click(); await page.waitForTimeout(600);
await ins.getByRole('button', { name: /^Level 7/ }).click(); await page.waitForTimeout(300);
await ins.locator('button', { hasText: /Go back to level 7/i }).click(); await page.waitForTimeout(600);
const after = await sheet(page);
const strip = (c) => { const x = JSON.parse(JSON.stringify(c)); delete x.log; delete x.updatedAt; delete x.meta; return x; };
const a = strip(before), b = strip(after);
const diffs = [];
const walk = (p, x, y) => {
  if (JSON.stringify(x) === JSON.stringify(y)) return;
  if (x && y && typeof x === 'object' && typeof y === 'object') { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(`${p}.${k}`, x[k], y[k]); return; }
  diffs.push(`${p}: ${JSON.stringify(x)?.slice(0, 80)} -> ${JSON.stringify(y)?.slice(0, 80)}`);
};
walk('', a, b);
console.log(diffs.length ? diffs.slice(0, 30).join('\n') : 'identical');
console.log('rules bent shown:', await page.getByText(/rules bent/i).count());
await ctx.close(); await browser.close();
