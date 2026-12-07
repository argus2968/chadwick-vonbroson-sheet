// scratch probe (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); }
  const cycle = [0.67, 0.55, 0.8, 0.35, 0.62, 0.48, 0.9, 0.3]; let i = 0; const real = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = (buf) => { if (!(buf instanceof Uint32Array) || buf.length !== 1) return real(buf); buf[0] = Math.floor(cycle[i++ % cycle.length] * 0x100000000); return buf; }; });
const page = await ctx.newPage();
await page.goto('http://localhost:5201/', { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready); await page.mouse.move(2, 2); await page.waitForTimeout(500);
const m = (l) => page.evaluate((l) => { const f = document.querySelector('.sheet__frame'); const kids = [...f.querySelectorAll(':scope > .sheet__main > *, :scope > .sheet__side > *, :scope > .sheet__main > .stage > *')].filter((c) => getComputedStyle(c).display !== 'contents' && getComputedStyle(c).position !== 'absolute'); return l + ': ' + kids.map((c) => `${c.className.split(' ')[0]}@${Math.round(c.getBoundingClientRect().y)}+${Math.round(c.getBoundingClientRect().height)}`).join(' ') + ' | app scroll ' + document.querySelector('.app')?.scrollTop; }, l);
console.log(await m('rest'));
await page.keyboard.press('a'); await page.waitForTimeout(400); console.log(await m('armed'));
await page.keyboard.press('e'); await page.waitForTimeout(900); console.log(await m('attack'));
await browser.close();
