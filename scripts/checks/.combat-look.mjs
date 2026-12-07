// scratch: frames of the combat zone (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const [,, outDir, ...sizes] = process.argv;
const url = 'http://localhost:5201/';
const browser = await chromium.launch({ headless: true });
for (const s of sizes.length ? sizes : ['1280x1300']) {
  const [w, h] = s.split('x').map(Number);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 820 });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text()));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${outDir}/${s}-rest.png` });
  await page.screenshot({ path: `${outDir}/${s}-rest-full.png`, fullPage: true });
  const m = await page.evaluate(() => {
    const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
    return { h: document.documentElement.scrollHeight, rollbar: r('.rollbar'), atks: r('.atks'), sun: r('.sun'), strip: r('.strip'), caption: r('.caption'), pad: r('.pad'), bonus: r('.bonus'), pools: r('.pools'), rail: r('.rail') };
  });
  console.log(s, JSON.stringify(m));
  await ctx.close();
}
await browser.close();
