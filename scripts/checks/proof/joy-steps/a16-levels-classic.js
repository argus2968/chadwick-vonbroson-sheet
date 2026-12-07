// L: preview level 8 (no apply). C: classic sheet, DM Markdown preview, copy.
const out = {};
const c = () => lib.sheet(page);
await lib.blurAll(page);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
out.lMs = await lib.timed(page, () => page.keyboard.press('l'), () => [...document.querySelectorAll('.insert')].some((e) => e.getAttribute('aria-label') === 'Levels'));
await page.waitForTimeout(700);
out.levelsText = await page.evaluate(() => document.querySelector('.insert')?.innerText.replace(/\s+/g, ' ').slice(0, 1500));
await page.mouse.move(700, 300);
await lib.shot(page, 'a80-levels');
// pick level 11 in the roadmap to preview it
const row = page.locator('.insert button, .insert [role="row"], .insert li').filter({ hasText: /^\s*11\b/ }).first();
out.row11 = await row.count();
if (out.row11) {
  await row.click();
  await page.waitForTimeout(500);
  out.prev11 = await page.evaluate(() => document.querySelector('.lv-prev')?.innerText.replace(/\s+/g, ' ').slice(0, 900));
  await lib.shot(page, 'a81-levels-preview-11');
}
out.levelNow = (await c()).identity?.classLabel ?? null;
await lib.blurAll(page);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
out.cMs = await lib.timed(page, () => page.keyboard.press('c'), () => !!document.querySelector('.insert .cp'));
await page.waitForTimeout(800);
await lib.shot(page, 'a82-classic-sheet');
await page.getByRole('tab', { name: /DM Markdown/ }).click();
await page.waitForTimeout(500);
out.md = await page.evaluate(() => (document.querySelector('.cp-md')?.textContent ?? '').slice(0, 1200));
out.mdLen = await page.evaluate(() => (document.querySelector('.cp-md')?.textContent ?? '').length);
out.cpButtons = await page.evaluate(() => [...document.querySelectorAll('.insert button')].map((e) => (e.getAttribute('aria-label') ?? e.innerText).replace(/\s+/g, ' ').slice(0, 40)));
await lib.shot(page, 'a83-classic-markdown');
const copy = page.locator('.insert').getByRole('button', { name: /^Copy/i }).first();
if (await copy.count()) {
  await copy.click();
  await page.waitForTimeout(400);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch((e) => `ERR ${e}`);
  out.clipLen = clip.length;
  out.clipHead = clip.slice(0, 200);
  out.clipHas = { handaxe: /Handaxe/.test(clip), lantern: /Brass Lantern/.test(clip), actionSurge: /Action Surge/.test(clip), note: /Zhentarim/.test(clip), spoilers: /Spyder|Vaati|2e dungeon/i.test(clip) };
}
return out;
