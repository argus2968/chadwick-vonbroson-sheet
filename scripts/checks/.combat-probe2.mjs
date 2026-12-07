// scratch probe (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 }, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://localhost:5201/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const st = async (l) => console.log(l, await page.evaluate(() => ({ ae: document.activeElement?.className + ' ' + document.activeElement?.tagName, picker: document.querySelectorAll('.picker').length, tip: document.querySelectorAll('.tip').length })));
await page.keyboard.press('q'); await page.waitForTimeout(800); await st('after q');
await page.keyboard.press('u'); await page.waitForTimeout(800); await st('after u');
await page.keyboard.press('m'); await page.waitForTimeout(300); await st('after m');
await page.keyboard.press('k'); await page.waitForTimeout(300); await st('after k');
await browser.close();
