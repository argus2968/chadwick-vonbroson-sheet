// Rules lens: death save with Advantage set on the roll bar, then natural 1 and natural 20.
import { launch, close, open, ui, sheet, faces, draws, key, settle } from './rules-lib.mjs';
await launch();
const { page } = await open();
const box = page.getByRole('textbox', { name: 'Amount of damage or healing', exact: true });
await box.fill('70');
await page.getByRole('button', { name: 'Damage', exact: true }).click();
await settle(page, 1800);
await page.keyboard.press('Escape'); await page.mouse.move(2, 2); await page.waitForTimeout(400);
const rb = page.getByRole('button', { name: /^Roll a death save/ }).first();
const show = async (tag) => { const u = await ui(page); console.log(tag, JSON.stringify(u.engineRoll?.d20s), JSON.stringify((await sheet(page)).vitals), JSON.stringify(await draws(page)), u.dmLines.join(' | '), '| bar', await page.evaluate(() => document.querySelector('.rollbar__head')?.getAttribute('data-mode')), '| label', await rb.getAttribute('aria-label').catch(() => 'gone')); };
await key(page, 'a', 500);
await show('after A:');
await faces(page, [[4, 20], [12, 20], [3, 20]]);
await rb.click(); await settle(page, 1400);
await show('adv roll:');
await faces(page, [[1, 20], [1, 20], [1, 20]]);
await rb.click(); await settle(page, 1400);
await show('nat1 (adv):');
await key(page, 's', 300); // nothing
await faces(page, [[20, 20], [20, 20], [20, 20]]);
await rb.click().catch((e) => console.log('click failed', e.message.slice(0, 80))); await settle(page, 1400);
await show('nat20:');
await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/death-save-nat20.png' });
await close();
