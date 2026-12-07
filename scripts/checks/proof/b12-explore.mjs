import { chromium } from 'playwright';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const url = pathToFileURL(path.join(root, 'dist-single', 'index.html')).href;
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1300 } });
const page = await ctx.newPage();
const errs=[];
page.on('pageerror', e=>errs.push(e.message));
page.on('request', r=>{ if(!/^(file|data|blob):/.test(r.url())) errs.push('REQ '+r.url()); });
await page.goto(url); await page.waitForTimeout(1500);
const out = await page.evaluate(() => {
  const combat = document.querySelector('.combat');
  const walk = (el, d) => {
    if (d > 4) return '';
    let s = '  '.repeat(d) + el.tagName.toLowerCase() + (el.className && typeof el.className==='string' ? '.' + el.className.split(' ').join('.') : '') + (el.getAttribute('aria-label') ? ` [${el.getAttribute('aria-label')}]` : '') + ` ${Math.round(el.getBoundingClientRect().y)}h${Math.round(el.getBoundingClientRect().height)}` + '\n';
    for (const c of el.children) s += walk(c, d + 1);
    return s;
  };
  return walk(document.querySelector('.sheet__frame') || document.body, 0);
});
console.log(out.slice(0, 15000));
console.log(errs);
await browser.close();
