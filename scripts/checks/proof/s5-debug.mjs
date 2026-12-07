// Debug: why some hovers open nothing.
import { launch, open, hoverOpen, pickPoint } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page } = await open(browser);
for (const [n, loc] of [
  ['passive', page.getByText('Passive Perception', { exact: true })],
  ['rapier', page.getByRole('button', { name: /^Roll to hit with \+1 Rapier/ })],
  ['mount', page.locator('.mount__toggle')],
  ['hp', page.locator('.hp__nums')],
  ['dmg', page.getByRole('button', { name: /^Roll damage for \+1 Rapier/ })],
]) {
  const c = await loc.count();
  const boxes = [];
  for (let i = 0; i < c; i++) boxes.push(await loc.nth(i).boundingBox());
  const pt = await pickPoint(page, loc);
  const at = pt ? await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return `${e.tagName}.${e.className}`; }, pt) : null;
  console.log(n, c, JSON.stringify(boxes), JSON.stringify(pt), at, JSON.stringify(await hoverOpen(page, loc)));
}
await ctx.close();
await browser.close();
