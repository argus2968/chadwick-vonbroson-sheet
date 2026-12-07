// Rules lens: the DM Markdown export (Classic panel, Copy for the DM), default and with Shield up.
import { launch, close, open, key, click, settle } from './rules-lib.mjs';
import { writeFileSync } from 'node:fs';
await launch();
for (const shield of [false, true]) {
  const { page, ctx } = await open();
  if (shield) { await click(page, /^Armor class 21\. Press to mark the Shield spell/); await settle(page, 700); }
  await key(page, 'c', 1200);
  await page.getByRole('button', { name: /Copy for the DM/i }).filter({ hasText: /Markdown/i }).first().click();
  await page.waitForTimeout(600);
  const md = await page.evaluate(() => navigator.clipboard.readText());
  writeFileSync(`docs/design/shots/m3/proof/rules/dm-markdown${shield ? '-shield' : ''}.md`, md);
  console.log(shield ? 'SHIELD' : 'DEFAULT', md.length, '\n', md.split('\n').filter((l) => /pegasus|steed|AC /i.test(l)).slice(0, 10).join('\n'));
  await ctx.close();
}
await close();
