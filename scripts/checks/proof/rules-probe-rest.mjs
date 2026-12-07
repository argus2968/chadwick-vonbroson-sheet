// Rules lens: what the rest sheet offers.
import { launch, close, open, click } from './rules-lib.mjs';
await launch();
const { page } = await open();
await click(page, /^Rest: short rest/);
await page.waitForTimeout(700);
console.log(await page.$$eval('.rest button, .rest [role=tab], .rest [role=radio]', (els) => els.map((e) => `${e.getAttribute('role')||''}|${e.getAttribute('aria-label')||''}|${e.textContent.trim().slice(0,60)}`)));
console.log(await page.evaluate(() => document.querySelector('.rest')?.innerText.slice(0, 1500)));
await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/rest-sheet.png' });
await close();
