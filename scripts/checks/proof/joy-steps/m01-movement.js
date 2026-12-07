// What moves when it should hold still: measured positions of the controls a hand is on or near, before and after each state change (1280 x 1300, Paper).
const out = {};
const pos = (sels) => page.evaluate((list) => Object.fromEntries(list.map(([k, s]) => { const e = document.querySelector(s); return [k, e ? Math.round(e.getBoundingClientRect().top + document.querySelector('.app').scrollTop) : null]; })), sels);
const SEL = [['rapierRow', '[data-row="atk-rapier"]'], ['shieldSlot', '.react .src'], ['uncannyUse', '.react:nth-of-type(3) .btn'], ['pegasus', '.mount__toggle'], ['strChk', '.rr'], ['damageBtn', '.hp__adjust .btn'], ['amount', '[data-hotkey="h"]'], ['acEmblem', '.ac__emblem'], ['newTurn', '.turn__new'], ['speed30', '.ticket__speed, .ticket b + *'], ['secondWind', '.tile__press'], ['hidden', '.sw--lead']];
const diff = (a, b) => Object.fromEntries(Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => [k, `${a[k]} -> ${b[k]} (${b[k] - a[k] > 0 ? '+' : ''}${b[k] - a[k]})`]));
const base = await pos(SEL);
out.base = base;
// 1. typing an incoming attack
await page.keyboard.press('d');
await page.keyboard.type('23');
await page.waitForTimeout(300);
out['typed attack roll 23'] = diff(base, await pos(SEL));
await page.keyboard.press('Tab');
await page.keyboard.type('18');
await page.waitForTimeout(300);
out['typed damage 18'] = diff(base, await pos(SEL));
await lib.clipShot(page, 'm01-defend-typed-crop', 800, 280, 480, 320);
// clear
await page.keyboard.press('Escape');
for (const sel of ['.defend input']) { const ins = page.locator(sel); for (let i = 0; i < await ins.count(); i++) await ins.nth(i).fill(''); }
await lib.blurAll(page);
await page.waitForTimeout(300);
out['cleared'] = diff(base, await pos(SEL));
// 2. advantage armed
await page.keyboard.press('a'); await page.waitForTimeout(350);
out['advantage armed'] = diff(base, await pos(SEL));
await page.keyboard.press('a'); await page.waitForTimeout(300);
// 3. concentration on, then damage
await page.locator('.conc__btn').click(); await page.waitForTimeout(300);
out.concMenu = await page.evaluate(() => [...document.querySelectorAll('.conc__menu [role="menuitem"], .conc__menu button')].map((e) => e.textContent.trim()).slice(0, 12));
await lib.clipShot(page, 'm02-concentration-menu-crop', 360, 60, 460, 520);
await page.locator('.conc__menu button, .conc__menu [role="menuitem"]').filter({ hasText: /Bless/i }).first().click(); await page.waitForTimeout(400);
out['concentrating'] = diff(base, await pos(SEL));
await page.keyboard.press('h'); await page.keyboard.type('12'); await page.keyboard.press('Enter'); await page.waitForTimeout(1300);
out['damage while concentrating (save prompt up)'] = diff(base, await pos(SEL));
await lib.clipShot(page, 'm03-conc-prompt-crop', 360, 60, 460, 300);
await page.locator('.hp__save').getByRole('button', { name: 'Kept' }).click(); await page.waitForTimeout(400);
out['prompt answered'] = diff(base, await pos(SEL));
// 4. a rule warning (max HP set by hand) -> the chip in the toolbar
await lib.blurAll(page);
await page.keyboard.press('/'); await page.waitForTimeout(200); await page.keyboard.press('Escape');
await page.getByRole('button', { name: 'Edit ability scores and saving throws' }).click(); await page.waitForTimeout(400);
await page.getByRole('button', { name: 'Increase Dexterity score' }).click(); await page.waitForTimeout(200);
await page.getByRole('button', { name: 'Increase Dexterity score' }).click(); await page.waitForTimeout(200);
await page.getByRole('button', { name: 'Increase Dexterity score' }).click(); await page.waitForTimeout(500);
out.dex = (await lib.sheet(page)).abilities.DEX;
await page.getByRole('button', { name: /Stop editing ability scores/ }).click(); await page.waitForTimeout(400);
out['one rule bent (chip in the toolbar)'] = diff(base, await pos(SEL));
await page.mouse.move(700, 620);
await lib.clipShot(page, 'm04-warning-chip-crop', 640, 0, 640, 330);
out.slip = await page.evaluate(() => [...document.querySelectorAll('[class*="warn"]')].filter((e) => e instanceof HTMLElement && e.getBoundingClientRect().width > 100).map((e) => `${String(e.className).slice(0, 30)} ${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`).slice(0, 4));
return out;
