// Rules lens: does a rule card pin itself when the death save widget appears under the pointer?
import { launch, close, open, settle } from './rules-lib.mjs';
await launch();
const { page } = await open();
const count = () => page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => /^PINNED$/i.test(e.textContent?.trim() ?? '')).length);
await page.getByRole('textbox', { name: 'Amount of damage or healing', exact: true }).fill('70');
await page.getByRole('button', { name: 'Damage', exact: true }).click();
await settle(page, 2500);
console.log('pinned with pointer still over the new widget:', await count());
await page.mouse.move(1200, 1250); await page.waitForTimeout(1500);
console.log('pinned 1.5 s after the pointer left:', await count());
await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/pinned-after-drop.png' });
await close();
