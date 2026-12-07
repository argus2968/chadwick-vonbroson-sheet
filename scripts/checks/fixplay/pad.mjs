// The dice pad at each width: the size of every key, and whether any text is cut.
import { launch, open, shot } from './lib.mjs';
const browser = await launch();
for (const w of [960, 1100, 1280, 1700]) {
  const { ctx, page } = await open(browser, { w, h: 1100 });
  // on the table the pad stands under the hand, below the first screen: bring it on screen first
  await page.locator('.pad').first().scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(200);
  const info = await page.evaluate(() => {
    const pad = document.querySelector('.pad');
    if (!pad) return null;
    const r = pad.getBoundingClientRect();
    const keys = [...pad.querySelectorAll('button, input')].map((b) => {
      const k = b.getBoundingClientRect();
      return { t: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 14), w: Math.round(k.width), h: Math.round(k.height), cut: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1 };
    });
    return { pad: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), cut: pad.scrollWidth > pad.clientWidth + 1 }, keys };
  });
  console.log(w, JSON.stringify(info));
  if (info) await shot(page, `pad-${w}.png`, { x: Math.max(0, info.pad.x - 8), y: Math.max(0, info.pad.y - 8), width: Math.min(w, info.pad.w + 16), height: info.pad.h + 16 });
  await ctx.close();
}
await browser.close();
