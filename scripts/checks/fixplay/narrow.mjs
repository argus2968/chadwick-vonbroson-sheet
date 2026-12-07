// One column (390 and 820): a card played from the hand lands on the screen it was pressed on;
// the situation stands above the hand; [?] marks that can be pressed are 44 px targets.
// (Rewritten for the table, src/ui/table: the attack rows are the hand's cards, the roll bar is the
// situation under the disc, the strip is the stage's event, .ev. A card's own [?] shows only while
// its card is pointed at, so on touch it is no target and is not counted here; the brief lists a
// touch form of the lifted card's note as not built yet.)
import { launch, open, shot, faces } from './lib.mjs';
const b = await launch();
let bad = 0;
for (const [w, h] of [[390, 844], [820, 1180]]) {
  const { ctx, page } = await open(b, { w, h, touch: true });
  const geo = () => page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), y: Math.round(b.top + scrollY), h: Math.round(b.height) }; };
    return { vh: innerHeight, sit: r('.sit'), hand: r('.hand'), ev: r('.ev'), sun: r('.sun') };
  });
  const g0 = await geo();
  const gap = g0.hand.y - (g0.sit.y + g0.sit.h);
  console.log(w, 'situation bottom to the hand:', gap, 'px');
  // the first card of the hand, then (the action is spent) the first bonus action card, lower down
  for (const [n, sel] of [[1, '.hand .tcard'], [2, '.hand .tcard[data-lane="bonus"]']]) {
    const card = page.locator(sel).first();
    await card.scrollIntoViewIfNeeded();
    await card.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(200);
    await faces(page, [[14, 20], [14, 20], [14, 20]]);
    const rb = await card.boundingBox();
    await page.touchscreen.tap(rb.x + rb.width / 2, rb.y + rb.height / 2);
    await page.waitForTimeout(900);
    const g = await geo();
    const onScreen = g.ev && g.ev.top >= -2 && g.ev.top <= g.vh - 60;
    const sum = await page.evaluate(() => `${document.querySelector('.ev__title')?.textContent ?? ''} ${document.querySelector('.sun__total')?.textContent ?? ''}`);
    if (!onScreen) bad++;
    console.log(w, `card ${n} tapped: stage event ${g.ev?.top}..${g.ev?.bottom} of ${g.vh}`, onScreen ? 'ON SCREEN' : 'OFF SCREEN', sum);
    await shot(page, `narrow-${w}-card${n}.png`);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  const marks = await page.evaluate(() =>
    [...document.querySelectorAll('.sheet .fn')]
      .filter((e) => e.offsetParent && getComputedStyle(e).pointerEvents !== 'none' && getComputedStyle(e).opacity !== '0')
      .map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), String(e.className).slice(0, 30)]; }),
  );
  const small = marks.filter(([a, c]) => a < 44 || c < 44);
  console.log(w, `[?] marks under 44 px: ${small.length} of ${marks.length}${small.length ? ' ' + JSON.stringify(small.slice(0, 6)) : ''}`);
  if (small.length) bad++;
  if (page.errs.length) console.log('ERRS', page.errs.slice(0, 3));
  if (page.errs.length) bad++;
  await ctx.close();
}
await b.close();
console.log(bad ? `FAIL ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
