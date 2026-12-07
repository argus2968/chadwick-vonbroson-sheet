import { launch, close, open, key, click } from './rules-lib.mjs';
await launch();
const { page } = await open();
const before = new Set(await page.$$eval('button', (els) => els.map((e) => (e.getAttribute('aria-label')||'') + '|' + e.textContent.trim().slice(0,40))));
await key(page, 'k', 700);
const after = await page.$$eval('button, [role=checkbox], [role=switch], [role=option]', (els) => els.map((e) => `${e.getAttribute('role')||e.tagName}|${(e.getAttribute('aria-label')||'')}|${e.textContent.trim().slice(0,40)}|${e.getAttribute('aria-pressed')??e.getAttribute('aria-checked')??''}`));
console.log(after.filter((x) => !before.has(x.split('|').slice(1,3).join('|'))).join('\n'));
await page.screenshot({ path: 'docs/design/shots/m3/proof/rules/picker.png' });
await close();
