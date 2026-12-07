// Round 3, part 2: concentration save, dropping to 0, death saves (pass, natural 1, natural 20), healing, Second Wind by search.
const out = {};
const rows = async () => (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
const dmLast = async () => ((await lib.dmText(page)) ?? []).slice(-1)[0];
const vit = async () => {
  const c = await lib.sheet(page);
  return { hp: c.vitals.hp, ds: c.vitals.deathSaves, conc: c.combat?.concentration ?? null };
};
const focusDesc = () => page.evaluate(() => `${document.activeElement?.tagName}.${String(document.activeElement?.className).slice(0, 30)} "${document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.innerText?.slice(0, 30) ?? ''}"`);

await page.keyboard.press('Escape');
await page.waitForTimeout(250);
out.cardClosed = await page.evaluate(() => document.querySelectorAll('.tip, .card--tip, [data-tip-card]').length);

// concentration save: how many Tab presses from the damage box (H) to Roll?
await page.keyboard.press('h');
let tabs = 0;
for (; tabs < 8; tabs++) {
  await page.keyboard.press('Tab');
  const f = await focusDesc();
  if (/Roll/i.test(f)) break;
}
out.tabsToConcRoll = tabs + 1;
out.focusConc = await focusDesc();
await lib.faces(page, [[6, 20], [13, 20]]);
await page.keyboard.press('Enter');
await page.waitForTimeout(1500);
out.concRoll = await lib.stripText(page);
out.concAfterRoll = await vit();
out.saveBox = await page.evaluate(() => document.querySelector('.hp__save')?.innerText.replace(/\s+/g, ' '));
out.rowsConc = await rows();
await lib.shot(page, 'a27-conc-save-rolled');
// answer: kept
const kept = page.locator('.hp__save').getByRole('button', { name: 'Kept' });
if (await kept.count()) {
  await kept.click();
  await page.waitForTimeout(400);
}
out.afterKept = await vit();
out.rowsKept = await rows();
await page.mouse.move(2, 2);

// H 40 Enter: down to 0
await page.keyboard.press('h');
await page.keyboard.type('40');
await page.keyboard.press('Enter');
await page.waitForTimeout(220);
await lib.shot(page, 'a28-drop-220ms');
await page.waitForTimeout(600);
await lib.shot(page, 'a29-drop-820ms');
await page.waitForTimeout(1200);
out.atZero = await vit();
out.rowsZero = await rows();
out.dmZero = await dmLast();
out.dsText = await page.evaluate(() => document.querySelector('.ds')?.innerText.replace(/\s+/g, ' '));
out.mastH = await page.evaluate(() => Math.round(document.querySelector('.mast')?.getBoundingClientRect().height ?? 0));
await lib.shot(page, 'a30-zero-settled');

// death saves with the key 0
await lib.blurAll(page);
await lib.faces(page, [[14, 20]]);
await page.keyboard.press('0');
await page.waitForTimeout(1300);
out.ds1 = { v: await vit(), strip: await lib.stripText(page), dm: await dmLast() };
await lib.shot(page, 'a31-deathsave-pass');
await lib.faces(page, [[1, 20]]);
await page.keyboard.press('0');
await page.waitForTimeout(1300);
out.ds2 = { v: await vit(), strip: await lib.stripText(page), dm: await dmLast() };
await lib.shot(page, 'a32-deathsave-nat1');
await lib.faces(page, [[20, 20]]);
await page.keyboard.press('0');
await page.waitForTimeout(300);
await lib.shot(page, 'a33-deathsave-nat20-300ms');
await page.waitForTimeout(1500);
out.ds3 = { v: await vit(), strip: await lib.stripText(page), dm: await dmLast() };
out.rowsUp = await rows();
await lib.shot(page, 'a34-deathsave-nat20-settled');

// heal 12 by H, Shift+Enter
await page.keyboard.press('h');
await page.keyboard.type('12');
await page.keyboard.press('Shift+Enter');
await page.waitForTimeout(300);
await lib.shot(page, 'a35-heal-300ms');
await page.waitForTimeout(900);
out.healed = { v: await vit(), dm: await dmLast() };

// Second Wind by search
await lib.blurAll(page);
await page.keyboard.press('/');
await page.waitForTimeout(250);
await page.keyboard.type('second');
await page.waitForTimeout(300);
out.searchSecond = await page.evaluate(() => [...document.querySelectorAll('[cmdk-item]')].slice(0, 4).map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 80)));
await lib.faces(page, [[7, 10]]);
await page.keyboard.press('Enter');
await page.waitForTimeout(350);
await lib.shot(page, 'a36-secondwind-350ms');
await page.waitForTimeout(1100);
out.secondWind = { v: await vit(), dm: await dmLast(), strip: await lib.stripText(page) };
await lib.shot(page, 'a37-secondwind-settled');
out.rowsEnd = await rows();
return out;
