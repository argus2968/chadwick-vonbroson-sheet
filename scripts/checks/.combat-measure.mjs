// scratch: measure zone boxes (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const sizes = process.argv.slice(2);
const browser = await chromium.launch({ headless: true });
for (const s of sizes) {
  const [w, h] = s.split('x').map(Number);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 820 });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
  const page = await ctx.newPage();
  await page.goto('http://localhost:5201/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const m = await page.evaluate(() => {
    const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return `${Math.round(b.y)}+${Math.round(b.height)} x${Math.round(b.x)} w${Math.round(b.width)}`; };
    const rows = [...document.querySelectorAll('.atk')].map((e) => Math.round(e.getBoundingClientRect().height));
    return { app: document.querySelector('.app')?.scrollHeight, main: r('.sheet__main'), side: r('.sheet__side'), rollbar: r('.rollbar'), atks: r('.atks'), rows, bonus: r('.bonus'), pools: r('.pools'), rail: r('.rail'), sun: r('.sun'), strip: r('.strip'), caption: r('.caption'), pad: r('.pad') };
  });
  console.log(s, JSON.stringify(m, null, 0));
  await ctx.close();
}
await browser.close();
