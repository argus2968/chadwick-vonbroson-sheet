// scratch probe (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
const page = await ctx.newPage();
await page.goto('http://localhost:5201/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
console.log(await page.evaluate(() => {
  const row = document.querySelectorAll('.atk')[4];
  const w = (e) => e ? `${e.className} ${Math.round(e.getBoundingClientRect().x)}+${Math.round(e.getBoundingClientRect().width)} sw${e.scrollWidth}` : null;
  const l2 = row.querySelector('.atk__l2'); const cs = getComputedStyle(l2); const kids = [...l2.children].map((k) => k.className + ':' + getComputedStyle(k).display + '/' + getComputedStyle(k).whiteSpace + '/' + Math.round(k.getBoundingClientRect().width)); return [cs.display + ' ' + cs.whiteSpace + ' ' + cs.flexWrap, kids.join(' | '), w(row), w(row.querySelector('.atk__body')), w(row.querySelector('.atk__l1')), w(row.querySelector('.atk__l2')), w(row.querySelector('.atk__l3')), w(row.querySelector('.swap__page')), getComputedStyle(row).gridTemplateColumns, getComputedStyle(row.querySelector('.atk__body')).gridTemplateColumns].join('\n');
}));
await browser.close();
