// One column (390 and 820): a roll made on a row lands on the screen it was pressed on; the roll bar is directly above the rows; [?] marks are 44 px targets.
import { launch, open, shot, faces } from './lib.mjs';
const b = await launch();
let bad = 0;
for (const [w, h] of [[390, 844], [820, 1180]]) {
  const { ctx, page } = await open(b, { w, h, touch: true });
  const geo = () => page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), y: Math.round(b.top + scrollY), h: Math.round(b.height) }; };
    return { vh: innerHeight, rollbar: r('.rollbar'), atks: r('.atks'), strip: r('.strip'), caption: r('.caption'), sun: r('.sun') };
  });
  const g0 = await geo();
  const gap = g0.atks.y - (g0.rollbar.y + g0.rollbar.h);
  console.log(w, 'roll bar bottom to the first row:', gap, 'px (strip and caption between them)');
  for (const n of [1, 5]) {
    const row = page.locator('.atk').nth(n - 1).locator('[data-row-go]');
    await row.scrollIntoViewIfNeeded();
    await page.evaluate((i) => document.querySelectorAll('.atk')[i].scrollIntoView({ block: 'center' }), n - 1);
    await page.waitForTimeout(200);
    await faces(page, [[14, 20]]);
    // the press target bleeds off the left edge: a finger lands on its visible part
    const rb = await page.locator('.atk').nth(n - 1).boundingBox();
    await page.touchscreen.tap(rb.x + Math.min(rb.width - 20, 200), rb.y + 30);
    await page.waitForTimeout(700);
    const g = await geo();
    const onScreen = g.strip && g.strip.top >= -2 && g.strip.bottom <= g.vh + 2;
    const sum = await page.evaluate(() => document.querySelector('.strip__sum')?.textContent);
    if (!onScreen) bad++;
    console.log(w, `row ${n} tapped: strip ${g.strip?.top}..${g.strip?.bottom} of ${g.vh}`, onScreen ? 'ON SCREEN' : 'OFF SCREEN', sum);
    await shot(page, `narrow-${w}-row${n}.png`);
  }
  const small = await page.evaluate(() => [...document.querySelectorAll('.sheet .fn')].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }).filter(([a, c]) => a < 44 || c < 44).length);
  const total = await page.evaluate(() => [...document.querySelectorAll('.sheet .fn')].filter((e) => e.offsetParent).length);
  console.log(w, `[?] marks under 44 px: ${small} of ${total}`);
  if (small) bad++;
  if (page.errs.length) console.log('ERRS', page.errs.slice(0, 3));
  await ctx.close();
}
await b.close();
console.log(bad ? `FAIL ${bad}` : 'PASS');
