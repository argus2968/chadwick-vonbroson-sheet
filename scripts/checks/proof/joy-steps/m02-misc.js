// Pointer odds and ends: Shield from the Ring when hit, the AC emblem, V verdict, pips, a potion, Raven Queen teleport, Z bringing the last roll back.
const out = {};
const c = () => lib.sheet(page);
const dmLast = async () => ((await lib.dmText(page)) ?? []).slice(-1)[0];
// back to DEX 18
await page.getByRole('button', { name: 'Edit ability scores and saving throws' }).click(); await page.waitForTimeout(300);
for (let i = 0; i < 3; i++) { await page.getByRole('button', { name: 'Decrease Dexterity score' }).click(); await page.waitForTimeout(120); }
await page.getByRole('button', { name: /Stop editing ability scores/ }).click(); await page.waitForTimeout(300);
await page.keyboard.press('n');
// hit: 23 vs AC 21 -> Shield from the Ring
await page.keyboard.press('d'); await page.keyboard.type('23'); await page.keyboard.press('Tab'); await page.keyboard.type('14'); await page.waitForTimeout(300);
const ring = page.getByRole('button', { name: /^Shield from ring/ });
await ring.hover(); await page.waitForTimeout(450);
out.previewAc = await page.evaluate(() => document.querySelector('.ac__emblem')?.textContent);
await lib.clipShot(page, 'm05-shield-preview-crop', 640, 40, 640, 520);
await ring.click(); await page.waitForTimeout(1200);
out.afterShield = { ac: await page.evaluate(() => document.querySelector('.ac__emblem')?.textContent), hp: (await c()).vitals.hp, ringLeft: (await c()).items.find((i) => i.id === 'ring-of-spell-storing')?.storage?.stored?.length, dm: await dmLast(), reaction: await page.evaluate(() => document.querySelector('.econ:nth-of-type(3)')?.getAttribute('aria-label')), fields: await page.evaluate(() => [...document.querySelectorAll('.defend input')].map((e) => e.value)) };
await page.mouse.move(700, 620);
await lib.shot(page, 'm06-shield-up');
// V verdict on an attack
await page.keyboard.press('n'); await page.waitForTimeout(200);
await lib.faces(page, [[9, 20]]);
await page.keyboard.press('q'); await page.waitForTimeout(1200);
await page.keyboard.press('v'); await page.keyboard.type('18'); await page.waitForTimeout(500);
out.verdictMiss = await page.evaluate(() => document.querySelector('.sun')?.textContent.replace(/\s+/g, ' '));
await lib.clipShot(page, 'm07-miss-verdict-crop', 0, 0, 820, 480);
await lib.blurAll(page);
// Z: takes the roll back; what is on the strip then?
await page.keyboard.press('z'); await page.waitForTimeout(500);
out.afterZ = await lib.stripText(page);
// pips: spend a Lucky, restore it
const lucky = page.getByRole('button', { name: 'Spend one Lucky' }).first();
await lucky.scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
await lucky.click(); await page.waitForTimeout(300);
out.luckyAfterSpend = (await c()).resources.find((r) => r.id === 'lucky')?.cur;
out.luckyButtons = await page.evaluate(() => [...document.querySelectorAll('.pip')].map((e) => e.getAttribute('aria-label')).filter((t) => /Lucky/.test(t ?? '')));
const back = page.getByRole('button', { name: /Lucky/ }).filter({ hasNotText: /./ }).last();
await page.getByRole('button', { name: /(Restore|Bring back|Regain) one Lucky/i }).first().click().catch(() => {});
await page.waitForTimeout(300);
out.luckyAfterRestore = (await c()).resources.find((r) => r.id === 'lucky')?.cur;
// Raven Queen teleport
await lib.blurAll(page);
const rq = page.getByRole('button', { name: 'Blessing of the Raven Queen: use' });
await rq.click(); await page.waitForTimeout(350);
await lib.shot(page, 'm08-raven-queen-350ms');
await page.waitForTimeout(900);
out.rq = { dm: await dmLast(), left: (await c()).resources.find((r) => r.id === 'raven-queen')?.cur, inEffect: await page.evaluate(() => [...document.querySelectorAll('.cstamp, .stamp')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).slice(0, 6)) };
await page.mouse.move(700, 620);
await lib.shot(page, 'm09-raven-queen-settled');
// a potion
await page.evaluate(() => document.querySelector('.app').scrollTo(0, 0));
await page.keyboard.press('h'); await page.keyboard.type('30'); await page.keyboard.press('Enter'); await page.waitForTimeout(1300);
await lib.blurAll(page);
const drink = page.locator('.qi').filter({ hasText: 'Potion of Healing' }).getByRole('button', { name: /drink/i }).first();
await drink.scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
await drink.hover(); await page.waitForTimeout(450);
await lib.shot(page, 'm10-potion-hover-preview');
await lib.faces(page, [[3, 4], [2, 4]]);
await drink.click(); await page.waitForTimeout(350);
await lib.shot(page, 'm11-potion-350ms');
await page.waitForTimeout(1000);
out.potion = { hp: (await c()).vitals.hp, dm: await dmLast(), qty: (await c()).items.find((i) => /^Potion of Healing$/.test(i.name))?.qty, strip: await lib.stripText(page) };
return out;
