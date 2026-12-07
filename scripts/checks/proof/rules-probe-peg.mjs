// Rules lens: Pegasus AC with the Shield spell up, not mounted and mounted.
import { launch, close, open, sheet, key, click, settle, text } from './rules-lib.mjs';
await launch();
const { page } = await open();
await click(page, /^Armor class 21\. Press to mark the Shield spell/);
await settle(page, 700);
const s = await sheet(page);
console.log('effects', JSON.stringify(s.combat.effects), 'AC label', await page.getByRole('button', { name: /^Armor class/ }).first().getAttribute('aria-label'));
console.log('peg', await page.getByRole('button', { name: /^Pegasus Steed:/ }).first().getAttribute('aria-label'));
await click(page, /^Pegasus Steed:/);
await settle(page, 700);
const t = await text(page);
const i = t.indexOf('PEGASUS');
console.log('card text:', t.split('\n').filter((l) => /AC|armor|17|shield/i.test(l)).slice(0, 15));
await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/pegasus-shield.png' });
await close();
