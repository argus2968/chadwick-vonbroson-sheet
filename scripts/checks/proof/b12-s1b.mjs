import { launch, open, ui, faces, shots } from './b12-lib.mjs';
import { helpers, pixelContrast } from './b12-contrast.mjs';
import path from 'node:path';
const b = await launch();
for (const theme of ['paper', 'dark', 'grimoire']) {
  const { ctx, page } = await open(b, { w: 1280, h: 1300, theme });
  await page.addScriptTag({ content: helpers });
  console.log('=== theme', theme);
  // to-hit plate vs disc colours
  const col = await page.evaluate(() => ({
    tohit: [...document.querySelectorAll('.tohit')].map((t) => getComputedStyle(t).backgroundColor + ' / ' + getComputedStyle(t).color + ' / border ' + getComputedStyle(t).borderTopColor + ' ' + getComputedStyle(t).borderTopWidth),
    disc: getComputedStyle(document.querySelector('.sun__disc')).backgroundColor + ' ' + getComputedStyle(document.querySelector('.sun__disc')).backgroundImage.slice(0, 60),
    tohitNum: __cr(document.querySelector('.tohit__n')),
  }));
  console.log(JSON.stringify(col));
  // avg text
  const avgs = await page.$$('.dmgbtn__foot span:not(.dmgbtn__next)');
  for (const a of avgs.slice(0, 6)) {
    const t = await a.textContent();
    const cr = await a.evaluate((e) => __cr(e));
    const px = await pixelContrast(page, a);
    console.log('avg', t, 'computed', cr.ratio, cr.color, 'on', cr.bg, cr.font, 'pixel', px);
  }
  const dmgb = await page.$('.dmgbtn b'); console.log('dmg dice text', await dmgb.evaluate((e) => JSON.stringify(__cr(e))), 'px', await pixelContrast(page, dmgb));
  const rider = await page.$('.rider span'); console.log('rider text', await rider.evaluate((e) => JSON.stringify(__cr(e))), 'px', await pixelContrast(page, rider));
  // undo disabled
  const undo = page.getByRole('button', { name: /^Undo/ }).first();
  console.log('undo disabled', await undo.evaluate((e) => JSON.stringify(__cr(e))), 'px', await pixelContrast(page, undo));
  // Amount placeholder
  const amt = page.getByRole('textbox', { name: 'Amount of damage or healing' });
  const ph = await amt.evaluate((e) => { const s = getComputedStyle(e, '::placeholder'); return { ph: s.color, color: getComputedStyle(e).color, bg: getComputedStyle(e).backgroundColor, ratio: +__ratio(s.color, __bg(e).c).toFixed(2), font: getComputedStyle(e).fontSize }; });
  console.log('amount', JSON.stringify(ph), 'px', await pixelContrast(page, amt));
  const hpbtns = await page.$$('.hp__adjust .btn');
  for (const h of hpbtns) console.log('hp btn disabled', await h.textContent(), await h.evaluate((e) => JSON.stringify(__cr(e))), 'px', await pixelContrast(page, h));
  await page.screenshot({ path: path.join(shots, `1280-rest-${theme}.png`) });
  const tb = await page.locator('.atks').boundingBox();
  await page.screenshot({ path: path.join(shots, `1280-attacks-crop-${theme}.png`), clip: { x: 0, y: 300, width: 800, height: 900 } });
  await ctx.close();
}
await b.close();
