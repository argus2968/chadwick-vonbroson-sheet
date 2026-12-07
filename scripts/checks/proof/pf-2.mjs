import { open, sheet, shot } from './pf-lib.mjs';
const out = {};
const W = Number(process.env.PF_W ?? 1280);
const H = Number(process.env.PF_H ?? 1300);
const theme = process.env.PF_THEME ?? 'paper';
const tag = `${W}${theme === 'paper' ? '' : '-' + theme}`;
const { browser, page } = await open(W, H, theme);
// F features
await page.keyboard.press('f'); await page.waitForTimeout(800);
await shot(page, `${tag}-features.png`);
out.featEditBefore = await page.$$eval('.ft-card .ek-icon', (x) => x.length);
await page.getByRole('button', { name: 'Edit, add or delete' }).first().click(); await page.waitForTimeout(300);
out.featEditAfter = await page.$$eval('.ft-card .ek-icon', (x) => x.length);
// add a feat with a name only
await page.getByRole('button', { name: /Add feat or feature/ }).click(); await page.waitForTimeout(300);
const nameBox = page.locator('.ft__form input').first();
await nameBox.fill('Sentinel'); await nameBox.press('Enter'); await page.waitForTimeout(400);
out.sentinel = (await sheet(page)).features.find((f) => f.name === 'Sentinel') ?? 'not saved';
// delete Lucky: pool goes
await page.getByRole('button', { name: 'Delete Lucky', exact: true }).click(); await page.waitForTimeout(400);
const s1 = await sheet(page);
out.luckyPool = s1.resources.filter((r) => r.owner.id === 'lucky').length;
out.tombText = await page.$eval('.inv-tombs', (e) => e.innerText).catch(() => 'none');
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
await page.keyboard.press('z'); await page.waitForTimeout(400);
out.afterZ = (await sheet(page)).resources.filter((r) => r.owner.id === 'lucky').length;
// play guide
await page.keyboard.press('f'); await page.waitForTimeout(700);
await page.getByRole('tab', { name: /Play guide/ }).click(); await page.waitForTimeout(500);
out.pbText = await page.$eval('.pb__cards', (e) => e.innerText);
await shot(page, `${tag}-playguide.png`);
await page.getByRole('button', { name: 'Edit, add or delete' }).first().click(); await page.waitForTimeout(300);
out.pbTools = await page.$$eval('.pb-card__tools .ek-icon', (x) => x.length);
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
// J rulings
await page.keyboard.press('j'); await page.waitForTimeout(800);
await page.evaluate(() => document.querySelector('#cj-rulings')?.scrollIntoView());
await page.waitForTimeout(300);
await shot(page, `${tag}-rulings.png`);
out.rulingNames = await page.$$eval('.cj-two__side', (x) => x.slice(0, 4).map((b) => b.getAttribute('aria-label')));
out.ruleCount = await page.$$eval('.cj-rules .cj-rule', (x) => x.length);
out.signOff = await page.$$eval('.cj-sign .cj-rule__title', (x) => x.map((e) => e.textContent));
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
// L levels
await page.keyboard.press('l'); await page.waitForTimeout(800);
await shot(page, `${tag}-levels.png`);
out.levelDesc = await page.$eval('.lv-desc', (e) => e.innerText).catch(() => '');
out.rungs = await page.$$eval('.lv-rung', (x) => x.length);
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
// I item drawer
await page.keyboard.press('i'); await page.waitForTimeout(800);
await page.locator('.item', { hasText: 'Crowbar' }).first().click(); await page.waitForTimeout(500);
await shot(page, `${tag}-item-drawer.png`);
out.drawerButtons = await page.$$eval('.detail button', (x) => x.map((b) => b.getAttribute('aria-label') || b.innerText).filter(Boolean).slice(0, 12));
await page.getByRole('button', { name: 'Delete Crowbar' }).click(); await page.waitForTimeout(400);
out.tombAfterDelete = await page.$$eval('.ek-undo', (x) => x.length);
await page.locator('.insert__body').click({ position: { x: 5, y: 5 } }).catch(() => {});
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
await page.keyboard.press('z'); await page.waitForTimeout(500);
await page.keyboard.press('i'); await page.waitForTimeout(600);
out.tombAfterZ = await page.$$eval('.ek-undo', (x) => x.length);
out.crowbarBack = (await sheet(page)).items.some((i) => i.name === 'Crowbar');
out.errs = page.errs;
await browser.close();
console.log(JSON.stringify(out, null, 1));
