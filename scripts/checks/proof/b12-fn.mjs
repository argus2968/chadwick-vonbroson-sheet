import { launch, open, shots, ui } from './b12-lib.mjs';
import path from 'node:path';
const b = await launch();
const { page } = await open(b, { w: 1280, h: 1300 });
const cards = () => page.evaluate(() => [...document.querySelectorAll('[role=dialog]')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.className + ' :: ' + e.innerText.replace(/\n/g, ' ').slice(0, 140)));
const before = (await ui(page)).seq;
await page.locator('.atk__fn').first().click(); await page.waitForTimeout(500);
console.log('after [?] click: cards', await cards(), '| rolled?', (await ui(page)).seq !== before, (await ui(page)).lastRoll?.title);
await page.screenshot({ path: path.join(shots, '1280-fn-card.png') });
await page.keyboard.press('Escape'); await page.mouse.click(1200, 1290); await page.waitForTimeout(400);
console.log('after Esc', await cards());
// keyboard: focus [?] and Enter
await page.locator('.atk__fn').nth(1).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
console.log('Enter on focused [?]', (await cards()).length, '| lastRoll', (await ui(page)).lastRoll?.title ?? 'none');
// damage [?] (appears after a roll)
console.log('damage fn count at rest', await page.locator('.atk__dmg .term, .dmgbtn ~ .term, .atk__dmg .fn').count());
await b.close();
