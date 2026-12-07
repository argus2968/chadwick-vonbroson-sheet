// Nothing moves under the pointer: dropping to 0, damage while concentrating, an incoming attack roll,
// a used reaction. Also: no card pins itself when the plate arrives.
// (Rewritten for the table, src/ui/table: what must stay put is the hand, the situation, the rail
// with End turn, the armor class and the mount; the Defend block became the incoming attack on the
// stage (D, the roll field, the damage field, then an answer such as Shield).)
import { launch, open, box, shot, faces } from './lib.mjs';
const b = await launch();
const w = Number(process.argv[2] ?? 1280);
const { ctx, page } = await open(b, { w, h: w === 1280 ? 1300 : 1040 });
const ys = async () => ({ hand: (await box(page, '.hand'))?.y, sit: (await box(page, '.sit'))?.y, trail: (await box(page, '.trail'))?.y, ac: (await box(page, '.ac__emblem'))?.y, mount: (await box(page, '.mount'))?.y });
const rest = await ys();
let bad = 0;
const same = (name, now) => {
  const diff = Object.keys(rest).filter((k) => rest[k] !== now[k]).map((k) => `${k} ${rest[k]} -> ${now[k]}`);
  if (diff.length) bad++;
  console.log(diff.length ? 'MOVED' : 'still', name, diff.join(', '));
};
// an incoming attack roll typed on the stage
await page.keyboard.press('d');
await page.waitForTimeout(150);
await page.keyboard.type('23');
await page.waitForTimeout(200);
same('incoming attack roll typed', await ys());
await page.keyboard.press('Tab');
await page.keyboard.type('18');
await page.waitForTimeout(300);
same('incoming damage typed', await ys());
await page.keyboard.press('Tab');
const tabbed = await page.evaluate(() => `${document.activeElement?.tagName}.${document.activeElement?.className} "${(document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').slice(0, 50)}"`);
console.log('Tab from the damage field lands on:', tabbed);
if (/term/.test(tabbed)) { bad++; console.log('FAIL: a name took the tab stop'); }
await shot(page, `defend-typed-${w}.png`);
// the reaction that answers it
const shield = page.locator('.answer', { hasText: 'Shield' }).locator('.answer__go').first();
if (await shield.count()) {
  await shield.click();
  await page.waitForTimeout(600);
} else console.log('(no Shield answer on the stage)');
const after = await page.evaluate(() => ({ tips: document.querySelectorAll('.tip').length, title: document.querySelector('.ev__title')?.textContent, reaction: document.querySelector('.ttoken[data-token="reaction"]')?.getAttribute('data-used') }));
console.log('after Shield:', JSON.stringify(after));
same('reaction used', await ys());
await shot(page, `defend-used-${w}.png`);
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
// concentrate, then take damage: the prompt comes up
await page.locator('.conc__btn').click();
await page.getByRole('menuitemradio', { name: /bless/i }).click();
await page.waitForTimeout(200);
same('concentrating', await ys());
await page.keyboard.press('h');
await page.keyboard.type('30');
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
same('damage while concentrating (prompt up)', await ys());
await shot(page, `conc-prompt-${w}.png`);
await faces(page, [[13, 20], [6, 20]]);
await page.keyboard.press('c');
await page.waitForTimeout(700);
const conc = await page.evaluate(() => ({ prompt: !!document.querySelector('[data-concentration-roll]'), bar: document.querySelector('.conc__btn')?.textContent, verdict: document.querySelector('.verdict')?.textContent, title: document.querySelector('.ev__title')?.textContent }));
console.log('after C (13 +9 vs DC 15):', JSON.stringify(conc));
if (conc.prompt) { bad++; console.log('FAIL: a passed save left the prompt up'); }
same('concentration save rolled', await ys());
// drop to 0 with the pointer resting on Damage
await page.locator('.hp__amount input').fill('70');
const dmgBtn = page.getByRole('button', { name: 'Damage', exact: true });
const bb = await dmgBtn.boundingBox();
await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
await page.mouse.down();
await page.mouse.up();
await page.waitForTimeout(1800);
same('dropped to 0', await ys());
const pin = await page.evaluate(() => ({ tips: document.querySelectorAll('.tip').length, pinned: document.querySelectorAll('.tip[data-locked="true"]').length, ds: !!document.querySelector('.ds') }));
console.log('with the pointer resting where Damage was:', JSON.stringify(pin));
if (pin.tips > 0) { bad++; console.log('FAIL: a card opened under a resting pointer'); }
await shot(page, `zero-${w}.png`);
await faces(page, [[7, 20]]);
await page.keyboard.press('0');
await page.waitForTimeout(900);
same('first death save rolled', await ys());
await shot(page, `zero-rolled-${w}.png`);
// edit mode at 0 and after
await page.keyboard.press('F2');
await page.waitForTimeout(500);
const ed = await ys();
console.log('edit mode at 0: hand', rest.hand, '->', ed.hand);
await shot(page, `zero-edit-${w}.png`);
await page.keyboard.press('F2');
if (page.errs.length) console.log('ERRS', page.errs.slice(0, 4));
if (page.errs.length) bad++;
await ctx.close();
await b.close();
console.log(bad ? `FAIL ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
