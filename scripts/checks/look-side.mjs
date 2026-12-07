// Prints the side column's sections with their top and height (a layout probe for integration).
import { chromium } from 'playwright';
const url = process.argv[2], w = +(process.argv[3] ?? 1280), h = +(process.argv[4] ?? 1300);
const b = await chromium.launch({ headless: true });
const p = await b.newPage({ viewport: { width: w, height: h } });
await p.goto(url, { waitUntil: 'networkidle' });
await p.waitForTimeout(800);
console.log(await p.evaluate(() => [...document.querySelectorAll('.sheet__side > *, .ref > *, .sheet__side .defend, .mount')].map(e => `${e.tagName} ${e.className.toString().slice(0,50)} [${(e.getAttribute('aria-label')||e.querySelector('h3')?.textContent||'').slice(0,30)}] y=${Math.round(e.getBoundingClientRect().top + scrollY)} h=${Math.round(e.getBoundingClientRect().height)}`).join('\n')));
await b.close();
