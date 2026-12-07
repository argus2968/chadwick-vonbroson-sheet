// The DM line is never clipped during an exchange, and the hand does not move when rolls land.
// (Rewritten for the table, src/ui/table: the attack list is the hand, the caption is the DM line
// under the disc, .tline.)
import { launch, open, box, shot, faces } from './lib.mjs';
const b = await launch();
let bad = 0;
for (const [w, h] of [[1280, 1300], [960, 1040], [390, 844]]) {
  const { ctx, page } = await open(b, { w, h, touch: w <= 820 });
  const y0 = (await box(page, '.hand')).y;
  await page.keyboard.press('a');
  await faces(page, [[20, 20], [5, 20], [3, 20]]);
  await page.keyboard.press('w');
  await page.waitForTimeout(500);
  const y1 = (await box(page, '.hand')).y;
  await faces(page, [[6, 8], [5, 8], [6, 8], [5, 8], [4, 6], [3, 6], [6, 6], [2, 6], [5, 6], [4, 6]]);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const y2 = (await box(page, '.hand')).y;
  await faces(page, [[1, 8], [1, 8]]);
  await page.keyboard.press('r');
  await page.waitForTimeout(600);
  const y3 = (await box(page, '.hand')).y;
  const c = await page.evaluate(() => {
    const e = document.querySelector('.tline__body') ?? document.querySelector('.tline');
    const r = e.getBoundingClientRect();
    return { sh: e.scrollHeight, ch: e.clientHeight, sw: e.scrollWidth, cw: e.clientWidth, top: e.scrollTop, text: e.innerText, h: Math.round(r.height), title: document.querySelector('.ev__title')?.textContent, rows: Math.round(e.scrollHeight / 14) };
  });
  const clipped = c.sh > c.ch + 1 || c.sw > c.cw + 1 || c.top > 0;
  const moved = new Set([y0, y1, y2, y3]).size > 1;
  if (clipped || (moved && w > 820)) bad++;
  console.log(w, clipped ? 'CLIPPED' : 'whole', moved ? `MOVED ${[y0, y1, y2, y3]}` : `still at ${y0}`, `rows ${c.rows}`, JSON.stringify(c.title));
  console.log('   ', c.text.replace(/\n/g, '\n    '));
  await page.evaluate(() => document.querySelector('.tline')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  await shot(page, `caption-${w}.png`);
  if (page.errs.length) console.log('ERRS', page.errs.slice(0, 4));
  if (page.errs.length) bad++;
  await ctx.close();
}
await b.close();
console.log(bad ? `FAIL ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
