// scratch probe (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://localhost:5201/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.evaluate(() => document.querySelector('.rollbar').scrollIntoView({ block: 'start' }));
await page.keyboard.press('k'); await page.waitForTimeout(400);
console.log(await page.evaluate(() => { const p = document.querySelector('.picker-pos'); if (!p) return 'none'; const b = p.getBoundingClientRect(); return `${b.x},${b.y} ${b.width}x${b.height} vis=${getComputedStyle(p).visibility} ae=${document.activeElement?.tagName}`; }));
await page.screenshot({ path: process.argv[2] });
await browser.close();
