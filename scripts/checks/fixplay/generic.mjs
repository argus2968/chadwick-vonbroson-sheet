// Other characters: the name plate from class records, no Sneak Attack chip without the feature,
// every attack is a card in the hand, and a card past the sixth (past the lettered keys) plays.
// (Rewritten for the table, src/ui/table: the attack rows are the hand's cards; the Sneak Attack
// token and roll-bar extra became the situation's Sneak Attack chip; the keys Q W E T Y O play the
// first six action cards, so a later card is played by the pointer.)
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
    sneakChip: !!document.querySelector('.sit .fact--sneak'),
    sneakCard: [...document.querySelectorAll('.hand .tcard__aside[data-sneak]')].length,
    attacks: document.querySelectorAll('.hand .tcard[data-group="attack"]').length,
    keys: [...document.querySelectorAll('.hand .tcard[data-group="attack"]')].map((a) => a.getAttribute('aria-keyshortcuts') ?? '∅'),
    cards: document.querySelectorAll('.hand .tcard').length,
    height: document.documentElement.scrollHeight,
  }));
  console.log(file, JSON.stringify(info));
  if (file === 'wizard.json') {
    if (info.sneakChip || info.sneakCard) { bad++; console.log('FAIL: Sneak Attack shown for a character without it'); }
    if (/sorcerer|fighter|rogue/i.test(info.plate.join(' '))) { bad++; console.log('FAIL: the plate fell back to other classes'); }
  } else {
    if (info.plate.filter((p) => /\d$/.test(p) && !/^level/i.test(p)).length < 3) { bad++; console.log('FAIL: fewer than three classes on the plate'); }
    // a card past the sixth attack card (no letter key) plays by the pointer
    const n = info.attacks;
    if (n < 7) console.log(`(only ${n} attack cards: the seventh-card step does not apply)`);
    else {
      const seventh = page.locator('.hand .tcard[data-group="attack"]').nth(6);
      await seventh.scrollIntoViewIfNeeded();
      await seventh.click();
      await page.waitForTimeout(700);
      const s = await page.evaluate(() => ({ beat: document.querySelector('.ev')?.getAttribute('data-beat'), title: document.querySelector('.ev__title')?.textContent }));
      console.log('the seventh attack card played:', JSON.stringify(s));
      if (!s.beat || s.beat === 'rest') bad++;
    }
  }
  await shot(page, `generic-${file.replace('.json', '')}.png`);
  if (page.errs.length) console.log('ERRS', page.errs.slice(0, 3));
  if (page.errs.length) bad++;
  await ctx.close();
}
await b.close();
console.log(bad ? `FAIL ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
