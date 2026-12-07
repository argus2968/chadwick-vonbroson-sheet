// scratch probe (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 2560, height: 1440 } });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
const page = await ctx.newPage();
await page.goto('http://localhost:5201/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
console.log(await page.evaluate(() => [...document.querySelectorAll('.pool')].map((p) => `${p.getAttribute('data-territory')} ${p.querySelector('.pool__name')?.textContent} :: ${p.outerHTML.slice(0, 160)}`).join('\n')));
await browser.close();
