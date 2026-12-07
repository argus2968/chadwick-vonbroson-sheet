// scratch probe (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
const page = await ctx.newPage();
await page.goto('http://localhost:5201/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.keyboard.press('q'); await page.waitForTimeout(900);
await page.keyboard.press('Enter'); await page.waitForTimeout(900);
await page.mouse.move(5, 5);
await page.keyboard.press('Escape'); await page.waitForTimeout(600);
console.log(await page.evaluate(() => ({ cap: document.querySelector('.caption__text')?.innerText, strip: document.querySelector('.strip')?.innerText })));
await page.screenshot({ path: process.argv[2] });
await browser.close();
