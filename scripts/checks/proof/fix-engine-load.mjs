// Proof (engine fix pass): a save with one bad field loads with the rest kept, and says so on screen.
import { launch, open, shot } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page, errors } = await open(browser);
await page.getByRole('button', { name: /^Hidden:/ }).click();
await page.waitForTimeout(300);
await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('chadwick_vonbroson_v3'));
  raw.vitals.hp = 33;
  raw.abilities.STR = 'banana';
  localStorage.setItem('chadwick_vonbroson_v3', JSON.stringify(raw));
});
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(900);
const text = await page.evaluate(() => document.body.innerText);
const hp = /\b33\b/.test(text);
const notice = /could not read|reset and everything else was kept/i.test(text);
await shot(page, 'fix-engine-load-repaired');
console.log(JSON.stringify({ hpKept: hp, noticeShown: notice, errors }));
await ctx.close();
await browser.close();
