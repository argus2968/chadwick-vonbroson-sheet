// Continuation of a08 (which stopped on a probe error after DEX went 18 -> 20 -> 21): read the state, the warning, then a rank.
const out = {};
const c = () => lib.sheet(page);
const toHit = () => page.evaluate(() => [...document.querySelectorAll('[data-row] .atk__go')].map((e) => e.getAttribute('aria-label')?.match(/[+-]\d+/)?.[0]).join(' '));
const warnUi = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('[class*="warn"], [class*="rw"]')]
      .filter((e) => e instanceof HTMLElement && e.getBoundingClientRect().width > 0)
      .map((e) => `${String(e.className).slice(0, 30)} @${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)} "${(e.textContent ?? '').replace(/\s+/g, ' ').slice(0, 160)}"`)
      .slice(0, 10),
  );
out.now = { dex: (await c()).abilities.DEX, toHit: await toHit(), init: await page.evaluate(() => document.querySelector('.ticket__init')?.textContent.replace(/\s+/g, ' ').slice(0, 24)), ac: await page.evaluate(() => document.querySelector('.ac__emblem')?.textContent) };
out.uiWarnings = (await lib.ui(page)).warnings ?? null;
out.warnUi = await warnUi();
await lib.shot(page, 'a61-edit-dex21-warning');

const athBtn = () => page.locator('button').filter({ hasText: /^\s*Athletics/ }).first();
out.athCount = await page.locator('button').filter({ hasText: /Athletics/ }).count();
out.athLabel0 = await athBtn().getAttribute('aria-label').catch((e) => String(e).slice(0, 80));
await athBtn().click();
await page.waitForTimeout(400);
out.ath1 = { skills: JSON.stringify((await c()).skills ?? (await c()).proficiencies?.skills).slice(0, 200), label: await athBtn().getAttribute('aria-label') };
await athBtn().click();
await page.waitForTimeout(500);
out.ath2 = { label: await athBtn().getAttribute('aria-label'), uiWarnings: (await lib.ui(page)).warnings ?? null };
out.warnUi2 = await warnUi();
await page.mouse.move(700, 600);
await page.waitForTimeout(300);
await lib.shot(page, 'a62-edit-rank-expertise-warning');
return out;
