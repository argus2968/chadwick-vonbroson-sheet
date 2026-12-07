// scratch probe (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
const page = await ctx.newPage();
await page.goto('http://localhost:5201/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const m = (l) => page.evaluate((l) => { const q = (s) => Math.round(document.querySelector(s)?.getBoundingClientRect().height ?? -1); return `${l}: mastmain ${q('.mast--main')} mastside ${q('.mast--side')} rollbar ${q('.rollbar')} outcome ${q('.outcome')} strip ${q('.strip')} feed ${q('.strip__feed')} cap ${q('.caption')} pad ${q('.pad')} sunrow ${q('.sun')}`; }, l);
console.log(await m('rest'));
await page.keyboard.press('a'); await page.keyboard.press('e'); await page.waitForTimeout(900); console.log(await m('attack'));
await page.keyboard.press('Enter'); await page.waitForTimeout(900); console.log(await m('damage'));
await page.keyboard.press('w'); await page.waitForTimeout(900); await page.keyboard.press('Enter'); await page.waitForTimeout(900); console.log(await m('bb damage'));
await browser.close();
