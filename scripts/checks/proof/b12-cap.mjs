import { launch, open, shots } from './b12-lib.mjs';
import { longExchange } from './b12-s2-ex.mjs';
import path from 'node:path';
const b = await launch();
for (const [w, h] of [[1280, 1300], [960, 1040], [390, 844]]) {
  const { ctx, page } = await open(b, { w, h, touch: w < 800 });
  await longExchange(page);
  const c = await page.evaluate(() => { const e = document.querySelector('.caption__text'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { sh: e.scrollHeight, ch: e.clientHeight, scrollTop: e.scrollTop, text: e.innerText, r: [r.x, r.y, r.width, r.height] }; });
  console.log(w, JSON.stringify(c));
  await page.waitForTimeout(300);
  const r = await page.locator('.caption').boundingBox();
  await page.screenshot({ path: path.join(shots, `${w}-caption-exchange.png`), clip: { x: 0, y: Math.max(0, r.y - 250), width: w, height: Math.min(r.height + 500, 900) } });
  await ctx.close();
}
await b.close();
