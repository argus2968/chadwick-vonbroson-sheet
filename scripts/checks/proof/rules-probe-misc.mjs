// Rules lens: leftover old-sheet jargon on screen with Advantage set; the Campaign panel's ruling counts.
import { launch, close, open, ui, faces, key, click, settle, text } from './rules-lib.mjs';
await launch();
{
  const { page, ctx } = await open();
  await key(page, 'a');
  await faces(page, [[4, 20], [13, 20], [8, 20]]);
  await click(page, /^Roll to hit with \+1 Rapier/);
  await settle(page);
  const t = await text(page);
  console.log('lines with "Mode":', t.split('\n').filter((l) => /mode/i.test(l)).slice(0, 10));
  const aria = await page.$$eval('[aria-label]', (els) => els.map((e) => e.getAttribute('aria-label')).filter((a) => /3d20 Mode|2d20 Mode/.test(a)));
  console.log('aria with Mode:', aria.slice(0, 5));
  await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/adv-rapier-roll.png' });
  await ctx.close();
}
{
  const { page, ctx } = await open();
  await key(page, 'j', 1200);
  const t = await text(page);
  const i = t.indexOf('by the book');
  console.log('campaign rulings:', t.slice(Math.max(0, i - 200), i + 300).replace(/\n+/g, ' / '));
  await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/campaign-rulings.png' });
  await ctx.close();
}
await close();
