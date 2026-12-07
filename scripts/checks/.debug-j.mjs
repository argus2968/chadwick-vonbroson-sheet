import { chromium } from 'playwright';
const b = await chromium.launch({ headless: true });
const p = await (await b.newContext({ viewport: { width: 1280, height: 1300 } })).newPage();
await p.goto('http://localhost:5204/', { waitUntil: 'networkidle' });
await p.evaluate(() => localStorage.clear()); await p.reload({ waitUntil: 'networkidle' });
const names = () => p.$$eval('.insert', (els) => els.map((e) => e.getAttribute('aria-label')));
for (const k of ['f', 'Escape', 'j']) {
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press(k); await p.waitForTimeout(450);
  console.log(k, await names(), await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)));
}
await b.close();
