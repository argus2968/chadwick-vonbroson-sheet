// Explore and Social by keyboard, a skill by search, the short rest with hit dice, the long rest.
const out = {};
const dmLast = async () => ((await lib.dmText(page)) ?? []).slice(-1)[0];
const vit = async () => {
  const c = await lib.sheet(page);
  return { hp: c.vitals.hp, hd: c.vitals.hitDice, conc: c.combat?.concentration ?? null };
};
const pools = async () => {
  const c = await lib.sheet(page);
  return (c.resources ?? []).map((r) => `${r.id}:${r.cur}`).join(' ');
};
const rows = async () => (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
const focusDesc = () => page.evaluate(() => `${document.activeElement?.tagName}.${String(document.activeElement?.className).slice(0, 30)} "${document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.innerText?.slice(0, 30) ?? ''}"`);

// answer the pending concentration prompt: lost
const lost = page.locator('.hp__save').getByRole('button', { name: 'Lost' });
if (await lost.count()) await lost.click();
await page.waitForTimeout(400);
await page.mouse.move(2, 2);
out.afterLost = await vit();
out.dmLost = await dmLast();

// 2: Explore
out.exploreMs = await lib.timed(page, () => page.keyboard.press('2'), () => document.querySelector('.sheet')?.getAttribute('data-tab') === 'explore');
await page.waitForTimeout(500);
out.exploreRows = await rows();
out.exploreText = await page.evaluate(() => document.querySelector('.stage, .scene')?.innerText.replace(/\s+/g, ' ').slice(0, 900));
await lib.shot(page, 'a40-explore');
await lib.faces(page, [[16, 20], [3, 20]]);
await page.keyboard.press('q');
await page.waitForTimeout(1400);
out.exploreQ = { strip: await lib.stripText(page), dm: await dmLast() };
await lib.shot(page, 'a41-explore-roll');
// B in explore: the cantrip that adds a die
await page.keyboard.press('b');
await page.waitForTimeout(400);
out.exploreB = await vit();
await lib.faces(page, [[9, 20], [2, 4]]);
await page.keyboard.press('w');
await page.waitForTimeout(1400);
out.exploreW = { strip: await lib.stripText(page), dm: await dmLast(), conc: (await vit()).conc };
await lib.shot(page, 'a42-explore-guidance-roll');

// 3: Social
await page.keyboard.press('3');
await page.waitForTimeout(500);
out.socialRows = await rows();
out.socialText = await page.evaluate(() => document.querySelector('.stage, .scene')?.innerText.replace(/\s+/g, ' ').slice(0, 900));
await lib.shot(page, 'a43-social');
await lib.faces(page, [[11, 20]]);
await page.keyboard.press('q');
await page.waitForTimeout(1400);
out.socialQ = { strip: await lib.stripText(page), dm: await dmLast() };
// V: the DC field, type 15: verdict
await page.keyboard.press('v');
await page.keyboard.type('15');
await page.waitForTimeout(500);
out.verdict = await page.evaluate(() => document.querySelector('.sun')?.innerText.replace(/\s+/g, ' '));
await lib.shot(page, 'a44-social-roll-dc15');
await lib.blurAll(page);

// search: ste -> Stealth
await page.keyboard.press('/');
await page.waitForTimeout(250);
await page.keyboard.type('ste');
await page.waitForTimeout(300);
out.searchSte = await page.evaluate(() => [...document.querySelectorAll('[cmdk-item]')].slice(0, 5).map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 70)));
await lib.shot(page, 'a45-search-ste');
await lib.faces(page, [[13, 20]]);
await page.keyboard.press('Enter');
await page.waitForTimeout(1300);
out.stealth = { strip: await lib.stripText(page), dm: await dmLast() };

// back to combat, then rest
await page.keyboard.press('1');
await page.waitForTimeout(300);
out.before = { v: await vit(), pools: await pools() };
return out;
