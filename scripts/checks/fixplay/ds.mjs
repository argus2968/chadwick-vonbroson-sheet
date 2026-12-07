// The death save plate at 0: frames of the mast in each theme, after a failed roll (boosts offered).
import { launch, open, shot, faces } from './lib.mjs';
const b = await launch();
for (const [w, h, theme] of [[1280, 1300, 'paper'], [1280, 1300, 'grimoire'], [960, 1040, 'paper'], [390, 844, 'paper']]) {
  const { ctx, page } = await open(b, { w, h, theme, touch: w <= 820 });
  await page.locator('.hp__amount input').fill('70');
  await page.locator('.hp__amount input').press('Enter');
  await page.waitForTimeout(1500);
  await faces(page, [[7, 20]]);
  await page.keyboard.press('0');
  await page.waitForTimeout(900);
  const info = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
    return { ds: r('.ds'), body: r('.hp__body'), adjust: r('.hp__adjust'), wide: document.querySelector('.hp__ds')?.dataset.wide, last: document.querySelector('.ds__last')?.textContent, boosts: [...document.querySelectorAll('.ds__boost')].map((x) => x.textContent) };
  });
  const over = info.ds && info.adjust && info.wide === 'true' ? info.ds[1] + info.ds[3] - info.adjust[1] : 0;
  console.log(w, theme, JSON.stringify(info), over > 0 ? `COVERS the amount row by ${over}px` : 'clear of the amount row');
  const m = await page.locator('.mast--main').boundingBox();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, `ds-${w}-${theme}.png`, { x: 0, y: 0, width: w, height: Math.min(h, Math.round(m.y + m.height + 220)) });
  await ctx.close();
}
await b.close();
