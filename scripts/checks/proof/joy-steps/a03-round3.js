// Round 3 by keyboard: concentration through search, being hit (Shield, take, Uncanny Dodge), concentration save, 0 HP, death saves, healing.
const out = {};
const rows = async () => (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
const dmLast = async () => ((await lib.dmText(page)) ?? []).slice(-1)[0];
const hp = async () => (await lib.sheet(page)).vitals.hp;
const focusDesc = () => page.evaluate(() => `${document.activeElement?.tagName}.${String(document.activeElement?.className).slice(0, 30)} "${document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.innerText?.slice(0, 30) ?? ''}"`);
const defendText = () => page.evaluate(() => document.querySelector('.defend')?.innerText.replace(/\s+/g, ' ').slice(0, 700));

await page.keyboard.press('n');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

// concentration by search
await page.keyboard.press('/');
await page.waitForTimeout(300);
await page.keyboard.type('bless');
await page.waitForTimeout(350);
out.searchBless = await page.evaluate(() => [...document.querySelectorAll('[cmdk-item]')].slice(0, 6).map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 90)));
await lib.shot(page, 'a20-search-bless');
await page.keyboard.press('Enter');
await page.waitForTimeout(900);
out.concAfterSearch = (await lib.sheet(page)).combat?.concentration ?? null;
out.searchOpenAfter = await page.evaluate(() => !!document.querySelector('[cmdk-root]'));
out.dmBless = await dmLast();
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await lib.shot(page, 'a21-after-bless');

// D: being hit. 23 to hit, 18 damage
await page.keyboard.press('d');
await page.waitForTimeout(150);
out.focusD = await focusDesc();
await page.keyboard.type('23');
await page.keyboard.press('Tab');
out.focusTab = await focusDesc();
await page.keyboard.type('18');
await page.waitForTimeout(400);
out.defend1 = await defendText();
out.rowsDefend = await rows();
await lib.shot(page, 'a22-defend-typed');
// Tab on to the first reaction source
await page.keyboard.press('Tab');
out.focusTab2 = await focusDesc();
await page.waitForTimeout(350);
await lib.shot(page, 'a23-defend-shield-focused');
await page.keyboard.press('Enter');
await page.waitForTimeout(900);
out.afterShield = { hp: await hp(), dm: await dmLast(), defend: await defendText(), focus: await focusDesc() };
out.acAfterShield = await page.evaluate(() => document.querySelector('.ac__emblem')?.getAttribute('aria-label'));
await lib.shot(page, 'a24-shield-cast');

// next enemy turn: N, a hit for 30 taken in full: concentration save
await page.keyboard.press('n');
await page.waitForTimeout(200);
await page.keyboard.press('d');
await page.keyboard.type('27');
await page.keyboard.press('Tab');
await page.keyboard.type('30');
await page.waitForTimeout(300);
out.defend2 = await defendText();
await page.keyboard.press('Enter');
await page.waitForTimeout(250);
await lib.shot(page, 'a25-took30-250ms');
await page.waitForTimeout(1200);
out.afterTake = { hp: await hp(), dm: await dmLast(), conc: (await lib.sheet(page)).combat?.concentration, focus: await focusDesc() };
out.concPrompt = await page.evaluate(() => document.querySelector('.conc, .hp')?.closest('.mast, .sheet__main')?.querySelector('.conc')?.innerText.replace(/\s+/g, ' ') ?? null);
out.rowsAfterTake = await rows();
await lib.shot(page, 'a26-took30-settled');
return out;
