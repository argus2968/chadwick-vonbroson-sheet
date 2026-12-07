// Proof: after a reload with a saved character, are the late card triggers there at once?
import { launch, open } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page } = await open(browser);
const n = () => page.evaluate(() => ({ terms: document.querySelectorAll('.term').length, passive: !!document.querySelector('.ref dt .term'), dagger: [...document.querySelectorAll('.term')].some((t) => /Silvered Dagger/.test(t.textContent)) }));
console.log('fresh', JSON.stringify(await n()));
await page.getByRole('button', { name: /^Hidden:/ }).click();
await page.waitForTimeout(300);
console.log('after change', JSON.stringify(await n()));
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1200);
console.log('after reload (saved)', JSON.stringify(await n()));
await page.evaluate(() => localStorage.setItem('sheet.ui.v3', localStorage.getItem('sheet.ui.v3')));
await ctx.close(); await browser.close();
