// Rules lens: repeated presses on the death save button.
import { launch, close, open, ui, sheet, faces, draws, key, settle } from './rules-lib.mjs';
await launch();
const { page } = await open();
const box = page.getByRole('textbox', { name: 'Amount of damage or healing', exact: true });
await box.fill('70');
await page.getByRole('button', { name: 'Damage', exact: true }).click();
await settle(page, 1800);
await page.keyboard.press('Escape'); await page.mouse.move(2, 2); await page.waitForTimeout(400);
const rb = page.getByRole('button', { name: /^Roll a death save/ }).first();
for (let i = 0; i < 4; i++) {
  await faces(page, [[5 + i, 20], [6 + i, 20], [7 + i, 20]]);
  if (i === 2) { await page.keyboard.press('Escape'); await page.mouse.move(2, 2); await page.waitForTimeout(300); }
  if (i === 3) { await key(page, 'a'); }
  await rb.click();
  await settle(page, 1400);
  const u = await ui(page);
  const pinned = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => /^PINNED$/i.test(e.textContent?.trim() ?? '')).length);
  const focus = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName);
  console.log(i, JSON.stringify(u.engineRoll?.d20s), JSON.stringify((await sheet(page)).vitals.deathSaves), 'pinned', pinned, 'drawn', JSON.stringify(await draws(page)), 'focus', focus, 'bar', await page.evaluate(() => document.querySelector('.rollbar__head')?.getAttribute('data-mode')));
  if (i === 1) await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/death-save-second-press.png' });
}
await close();
