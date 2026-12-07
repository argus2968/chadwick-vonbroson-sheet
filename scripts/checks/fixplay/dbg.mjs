import { launch, open } from './lib.mjs';
const b = await launch();
const { ctx, page } = await open(b, { w: 390, h: 844, touch: true });
console.log(await page.evaluate(() => {
  const slot = document.querySelector('[data-strip-slot]');
  const go = document.querySelector('.atk [data-row-go]');
  const r = go.getBoundingClientRect();
  go.scrollIntoView({ block: 'center' });
  const r2 = go.getBoundingClientRect();
  const at = document.elementFromPoint(r2.x + r2.width / 2, r2.y + r2.height / 2);
  return JSON.stringify({ slot: !!slot, kids: slot ? [...slot.children].map((c) => c.className) : null, split: document.querySelector('.outcome')?.dataset.split, sheetW: document.querySelector('.sheet').getBoundingClientRect().width, go: [r2.x, r2.y, r2.width, r2.height], at: at?.className, atTag: at?.tagName });
}));
console.log(page.errs.slice(0, 3));
await ctx.close();
await b.close();
