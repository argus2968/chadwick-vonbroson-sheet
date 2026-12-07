// Rules lens: what "Edit attacks" opens.
import { launch, close, open, click } from './rules-lib.mjs';
await launch();
const { page } = await open();
await click(page, /^Edit attacks/);
await page.waitForTimeout(800);
console.log(await page.$$eval('button, input, select', (els) => els.map((e) => `${e.tagName}|${e.getAttribute('aria-label')||''}|${e.textContent.trim().slice(0,40)}`).filter((x) => /add|attack|name/i.test(x)).slice(0, 40)));
await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/attack-editor.png' });
await close();
