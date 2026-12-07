// Other characters: the name plate from class records, no Sneak Attack token without the feature,
// keys on the rows past the sixth, a long attack list capped.
import fs from 'node:fs';
import path from 'node:path';
import { launch, open, shot, root } from './lib.mjs';
const b = await launch();
let bad = 0;
const load = (name) => fs.readFileSync(path.join(root, 'docs/design/shots/m3/proof/generic', name), 'utf8');
for (const file of ['wizard.json', 'big.json']) {
  const { ctx, page } = await open(b, { w: 1280, h: 1300, storage: { chadwick_vonbroson_v3: load(file) } });
  const info = await page.evaluate(() => ({
    name: document.querySelector('.name')?.textContent,
    plate: [...document.querySelectorAll('.ident > span')].map((s) => s.textContent.trim()),
    sneakToken: !!document.querySelector('.econ--once'),
    sneakBar: !!document.querySelector('.rollbar__extra[data-territory="offence"]'),
    rows: document.querySelectorAll('.atk').length,
    keys: [...document.querySelectorAll('.atk')].map((a) => a.querySelector('.tohit .key')?.textContent ?? '∅'),
    more: document.querySelector('.atks__more')?.textContent ?? null,
    bonusY: Math.round(document.querySelector('.bonus')?.getBoundingClientRect().top ?? -1),
    poolsY: Math.round(document.querySelector('.pools')?.getBoundingClientRect().top ?? -1),
    height: document.documentElement.scrollHeight,
  }));
  console.log(file, JSON.stringify(info));
  if (file === 'wizard.json') {
    if (info.sneakToken || info.sneakBar) { bad++; console.log('FAIL: Sneak Attack shown for a character without it'); }
    if (/sorcerer|fighter|rogue/i.test(info.plate.join(' '))) { bad++; console.log('FAIL: the plate fell back to other classes'); }
  } else {
    if (info.plate.filter((p) => /\d$/.test(p) && !/^level/i.test(p)).length < 3) { bad++; console.log('FAIL: fewer than three classes on the plate'); }
    // the rows past the sixth roll by their keys
    await page.keyboard.press('7');
    await page.waitForTimeout(400);
    const title = await page.evaluate(() => document.querySelector('.sun__label')?.textContent);
    console.log('key 7 rolled:', title);
    if (!title) bad++;
  }
  await shot(page, `generic-${file.replace('.json', '')}.png`);
  if (page.errs.length) console.log('ERRS', page.errs.slice(0, 3));
  await ctx.close();
}
await b.close();
console.log(bad ? `FAIL ${bad}` : 'PASS');
