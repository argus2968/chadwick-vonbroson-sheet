// scratch probe (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
const page = await ctx.newPage();
await page.goto('http://localhost:5201/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const m = () => page.evaluate(() => { const r = document.querySelectorAll('.atk')[0]; r.style.alignItems = 'start'; const o = [...r.children].map((c) => `${c.className.split(' ')[0]}:${Math.round(c.getBoundingClientRect().height)}`).join(' '); r.style.alignItems = ''; return o + ' | ' + [...r.querySelector('.atk__body').children].map((c) => `${c.className.split(' ')[0]}:${Math.round(c.getBoundingClientRect().height)}`).join(' ') + ' | ' + [...r.querySelector('.atk__dmg').children].map((c) => `${c.className.split(' ')[0]}:${Math.round(c.getBoundingClientRect().height)}`).join(' '); });
console.log(await m()); await page.keyboard.press('a'); await page.waitForTimeout(400); console.log(await m());
await browser.close();
