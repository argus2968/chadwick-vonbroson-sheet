// Art director r2: at 1920 x 1080 and 2560 x 1440, can the lowest row of the hand and the dice pad be reached?
import { launch, open, card, shot } from './ad2-lib.mjs';

const browser = await launch();
for (const [w, h] of [[1920, 1080], [2560, 1440]]) {
  const { page, ctx } = await open(browser, { w, h, touch: false });
  const scrollers = await page.evaluate(() =>
    [...document.querySelectorAll('*')]
      .filter((e) => e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))
      .map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')} client ${e.clientHeight} scroll ${e.scrollHeight}`)
      .slice(0, 8),
  );
  console.log(w, h, 'scrollers:', JSON.stringify(scrollers));
  const c = card(page, 'Oil of Slipperiness');
  const before = await c.boundingBox();
  await c.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(300);
  const after = await c.boundingBox();
  console.log(w, h, 'last rank card before', JSON.stringify(before && { y: Math.round(before.y), b: Math.round(before.y + before.height) }), 'after scrollIntoView', JSON.stringify(after && { y: Math.round(after.y), b: Math.round(after.y + after.height) }), 'window', h);
  await page.mouse.move(400, 900);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(400);
  const wheel = await c.boundingBox();
  console.log(w, h, 'after a wheel of 600 over the hand', JSON.stringify(wheel && { y: Math.round(wheel.y), b: Math.round(wheel.y + wheel.height) }));
  await shot(page, `wide-${w}-after-wheel.png`);
  await ctx.close();
}
await browser.close();
