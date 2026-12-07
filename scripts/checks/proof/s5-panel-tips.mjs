// Proof: rule cards inside the panels (items, spells, features), fresh load and after one change.
import { launch, open, hoverOpen, blur, shot } from './s5-lib.mjs';
const browser = await launch();
const { ctx, page } = await open(browser);
const test = async (k, list) => {
  await blur(page);
  await page.keyboard.press(k);
  await page.waitForTimeout(700);
  const ins = page.locator('.insert').last();
  const out = [];
  for (const [label, sel] of list) {
    const loc = typeof sel === 'string' ? ins.locator(sel) : sel(ins);
    const r = await hoverOpen(page, loc, { max: 800 });
    out.push(`${label}: ${r.ms !== null ? `"${r.title}" ${r.ms} ms` : 'NOTHING'}`);
  }
  const nTerms = await ins.locator('.term').count();
  console.log(`[${k}] terms in panel: ${nTerms}\n  ${out.join('\n  ')}`);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(400);
  await blur(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
};
await test('i', [
  ['Serpent Scale Armor row', (i) => i.getByRole('button', { name: /^Serpent Scale Armor/ })],
  ['Potion of Healing row', (i) => i.getByRole('button', { name: /^15 Potion of Healing/ })],
  ['Shadow-Step Boots row', (i) => i.getByRole('button', { name: /^Shadow-Step Boots/ })],
  ['Attuned 3/3', (i) => i.getByText(/^Attuned/)],
]);
await test('s', [
  ['Shield title', (i) => i.getByText('Shield', { exact: true }).first()],
  ['Spell save DC 14', (i) => i.getByText('Spell save DC', { exact: true })],
  ['Booming Blade title', (i) => i.getByText('Booming Blade', { exact: true }).first()],
]);
await test('f', [
  ['Trance card name', (i) => i.getByText('Trance', { exact: true }).first()],
  ['War Caster card name', (i) => i.getByText('War Caster', { exact: true }).first()],
  ['Fey Ancestry card name', (i) => i.getByText('Fey Ancestry', { exact: true }).first()],
]);
await ctx.close(); await browser.close();
