// scratch: frame the whole scroll container of the app by growing the viewport (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const [,, out, size, query = ''] = process.argv;
const [w, h] = size.split('x').map(Number);
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 820 });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
const page = await ctx.newPage();
await page.goto('http://localhost:5201/' + query, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const full = await page.evaluate(() => { const a = document.querySelector('.app'); return a ? a.scrollHeight : document.documentElement.scrollHeight; });
await page.setViewportSize({ width: w, height: Math.min(full, 6000) });
await page.waitForTimeout(500);
await page.screenshot({ path: out });
console.log('full height', full);
await browser.close();
