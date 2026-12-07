// Rules lens: dump every button and its accessible name on the built single file (headless).
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
const page = await ctx.newPage();
await page.goto(pathToFileURL(resolve('dist-single/index.html')).href);
await page.waitForTimeout(1000);
const btns = await page.$$eval('button, [role=button], [role=switch], [role=checkbox], input', (els) => els.map((e) => `${e.tagName} ${e.getAttribute('role')||''} | ${e.getAttribute('aria-label')||''} | ${(e.textContent||'').trim().slice(0,60)} | hk=${e.getAttribute('data-hotkey')||''} | pressed=${e.getAttribute('aria-pressed')||e.getAttribute('aria-checked')||''}`));
console.log(btns.join('\n'));
console.log('=====TEXT');
console.log(await page.evaluate(() => document.body.innerText));
await browser.close();
