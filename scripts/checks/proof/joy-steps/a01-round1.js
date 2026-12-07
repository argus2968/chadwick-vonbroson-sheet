// Round 1 by keyboard at 1280 x 1300: A (advantage), W (Booming Blade) with a natural 20, Enter (damage), R (rider), M (copy).
const out = {};
out.pageH = await lib.pageHeight(page);
S.rows0 = await lib.rowYs(page);
out.rows0 = S.rows0.map((r) => `${r.id}@${r.y}`).join(' ');
await lib.shot(page, 'a01-rest');

// A: advantage
out.advMs = await lib.timed(page, () => page.keyboard.press('a'), () => document.querySelector('.rollbar__head')?.getAttribute('data-mode') === 'adv');
await page.waitForTimeout(350);
out.rowsArmed = (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
out.barText = await page.evaluate(() => document.querySelector('.rollbar, .combat__bar')?.innerText.replace(/\s+/g, ' '));
await lib.shot(page, 'a02-armed-adv');

// W: Booming Blade, natural 20 kept from three dice
await lib.faces(page, [[20, 20], [4, 20], [9, 20]]);
const t0 = Date.now();
await page.keyboard.press('w');
await page.waitForTimeout(120);
await lib.shot(page, 'a03-crit-120ms');
await page.waitForTimeout(260);
await lib.shot(page, 'a04-crit-400ms');
await page.waitForTimeout(500);
await lib.shot(page, 'a05-crit-900ms');
await page.waitForTimeout(1300);
await lib.shot(page, 'a06-crit-settled');
out.critStrip = await lib.stripText(page);
out.rowsCrit = (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');
out.focus1 = await page.evaluate(() => `${document.activeElement?.tagName} ${document.activeElement?.getAttribute('aria-label') ?? ''}`);
out.uiRoll = (await lib.ui(page)).lastRoll && { kind: (await lib.ui(page)).lastRoll.kind, total: (await lib.ui(page)).lastRoll.total, title: (await lib.ui(page)).lastRoll.title };

// Enter: damage of the crit
await page.keyboard.press('Enter');
await page.waitForTimeout(150);
await lib.shot(page, 'a07-critdmg-150ms');
await page.waitForTimeout(1500);
await lib.shot(page, 'a08-critdmg-settled');
out.dmgStrip = await lib.stripText(page);
out.dm1 = await lib.dmText(page);
out.rowsDmg = (await lib.rowYs(page)).map((r) => `${r.id}@${r.y}`).join(' ');

// R: the rider
await page.keyboard.press('r');
await page.waitForTimeout(1200);
out.riderStrip = await lib.stripText(page);
out.dm2 = await lib.dmText(page);
await lib.shot(page, 'a09-rider');

// M: copy
await page.keyboard.press('m');
await page.waitForTimeout(300);
out.clip = await page.evaluate(() => navigator.clipboard.readText()).catch((e) => `ERR ${e}`);
out.turn = await page.evaluate(() => [...document.querySelectorAll('.econ')].map((e) => e.getAttribute('aria-label')).join(' | '));
return out;
