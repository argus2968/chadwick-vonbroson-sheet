import { open, sheet, shot } from './pf-lib.mjs';
const out = {};
const { browser, page } = await open(1280, 1300);
// mount: Shield up, not riding
await page.click('.ac__emblem'); await page.waitForTimeout(400);
out.mountBar = await page.$eval('.mount__toggle', (e) => e.getAttribute('aria-label'));
await page.click('.mount__toggle'); await page.waitForTimeout(400);
out.saves = await page.$$eval('.mount__save', (x) => x.map((b) => b.getAttribute('aria-label')));
// Bless from the Ring via a command, then the toggle on the card
await page.evaluate(() => 0);
await page.keyboard.press('s'); await page.waitForTimeout(700);
const blessCard = page.locator('.spl-card[data-spell="bless"]');
out.blessMountLine = await blessCard.locator('.spl-card__mount').innerText().catch(() => 'none');
out.blessBrief = await blessCard.locator('.spl-card__brief').innerText().catch(() => 'none');
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('.mount')?.scrollIntoView({ block: 'center' }));
await shot(page, '1280-mount-card-shield.png');
// cast bless so the mount note shows; use the spells panel cast button from the ring
await page.keyboard.press('s'); await page.waitForTimeout(600);
const cast = blessCard.locator('.spl-cast').first();
await cast.click().catch(() => {}); await page.waitForTimeout(600);
out.blessMountLine2 = await blessCard.locator('.spl-card__mount').innerText().catch(() => 'none');
await blessCard.locator('.spl-card__mount button').click().catch((e) => (out.toggleErr = String(e)));
await page.waitForTimeout(400);
out.rulingAfterToggle = (await sheet(page)).settings.rulings ?? {};
out.blessBrief2 = await blessCard.locator('.spl-card__brief').innerText().catch(() => 'none');
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
out.mountNote = await page.$eval('.mount__note--extra', (e) => e.innerText).catch(() => 'none');
// roll the Pegasus DEX save with Bless included
await page.locator('.mount__save').nth(1).click(); await page.waitForTimeout(700);
out.dmLine = await page.$eval('.strip, .outcome', (e) => e.innerText.slice(0, 300)).catch(() => '');
await page.evaluate(() => document.querySelector('.mount')?.scrollIntoView({ block: 'center' }));
await shot(page, '1280-mount-card-bless.png');
// levels: clear the plan and plan level 8
await page.keyboard.press('l'); await page.waitForTimeout(700);
await page.getByRole('button', { name: 'Clear the plan' }).click();
await page.getByRole('button', { name: 'Press again to clear the plan' }).click(); await page.waitForTimeout(500);
out.emptyState = await page.$eval('.lv-empty', (e) => e.innerText).catch(() => 'none');
await shot(page, '1280-levels-empty.png');
await page.keyboard.press('z'); await page.waitForTimeout(400);
out.planBack = (await sheet(page)).progression.length;
// campaign tracker rename
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
await page.keyboard.press('j'); await page.waitForTimeout(700);
await page.getByRole('button', { name: 'Rename or resize the tracker' }).click(); await page.waitForTimeout(300);
const title = page.getByLabel('Tracker title');
await title.fill('Shards of the Crown'); await title.press('Enter'); await page.waitForTimeout(400);
out.trackerTitle = await page.$eval('#cj-track-h', (e) => e.textContent);
await shot(page, '1280-campaign-tracker-edit.png');
out.errs = page.errs;
await browser.close();
console.log(JSON.stringify(out, null, 1));
