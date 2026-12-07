// scratch probe (Claude's working script; safe to delete)
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
for (const [w, h] of [[390, 844], [960, 1040], [1920, 1080]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 820 });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('c')) { localStorage.clear(); sessionStorage.setItem('c', '1'); } });
  const page = await ctx.newPage();
  await page.goto('http://localhost:5201/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const y = () => page.evaluate(() => [document.querySelector('.rollbar').getBoundingClientRect().height, document.querySelectorAll('.atk')[0].getBoundingClientRect().height, document.querySelectorAll('.atk')[1].getBoundingClientRect().height, document.querySelectorAll('.atk')[2].getBoundingClientRect().y, document.querySelector('.strip').getBoundingClientRect().height, document.querySelector('.caption').getBoundingClientRect().height].map(Math.round));
  const a = await y();
  await page.keyboard.press('a'); await page.waitForTimeout(400); console.log('  after A', await y()); await page.keyboard.press('e'); await page.waitForTimeout(900);
  const b = await y();
  await page.keyboard.press('Enter'); await page.waitForTimeout(900);
  const c = await y();
  await page.keyboard.press('r'); await page.waitForTimeout(900);
  const d = await y();
  console.log(w, 'row3 y / strip h / caption h: rest', a, 'attack', b, 'damage', c, 'rider', d);
  await ctx.close();
}
await browser.close();
