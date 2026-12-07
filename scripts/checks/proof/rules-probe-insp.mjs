// Rules lens: Inspiration through the roll bar's Spend Inspiration option (no Inspiration held).
import { launch, close, open, ui, sheet, faces, draws, key, click, settle, text } from './rules-lib.mjs';
await launch();
const { page } = await open();
await key(page, '*', 500);
let s = await sheet(page);
const lab = await page.getByRole('button', { name: /Spend Inspiration/ }).first().getAttribute('aria-label');
const t = await text(page);
console.log('after *: inspiration=', s?.vitals?.inspiration, 'rollMode=', s?.combat?.rollMode, 'spendNext=', s?.combat?.spendInspirationNext, '\n label:', lab, '\n warn lines:', t.split('\n').filter((l) => /inspiration/i.test(l)).slice(0, 8));
await faces(page, [[3, 20], [15, 20], [9, 20]]);
await click(page, /^Roll to hit with \+1 Rapier/);
await settle(page);
const u = await ui(page);
s = await sheet(page);
console.log('roll:', JSON.stringify(u.engineRoll?.d20s), u.dmLines, 'insp after', s?.vitals?.inspiration, JSON.stringify(u.engineRoll?.plan?.advantageReasons));
await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/inspiration-not-held.png' });
await close();
