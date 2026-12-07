// Edit mode: a score (live recalculation), a rank (and the rule warning for Expertise), max HP.
const out = {};
const c = () => lib.sheet(page);
const toHit = () => page.evaluate(() => [...document.querySelectorAll('[data-row] .atk__go')].map((e) => e.getAttribute('aria-label')?.match(/[+-]\d+/)?.[0]).join(' '));
const skill = (name) => page.evaluate((n) => [...document.querySelectorAll('.rr, .skill, li')].find((e) => e.innerText?.trim().startsWith(n))?.innerText.replace(/\s+/g, ' ').slice(0, 40), name);

out.before = { dex: (await c()).abilities.DEX, toHit: await toHit(), init: await page.evaluate(() => document.querySelector('.ticket__init')?.innerText.replace(/\s+/g, ' ').slice(0, 20)) };
const dex = page.getByRole('textbox', { name: 'Dexterity score', exact: true }).or(page.getByRole('spinbutton', { name: 'Dexterity score', exact: true }));
await dex.focus();
await dex.fill('20');
out.whileTyping = { dex: (await c()).abilities.DEX, toHit: await toHit() };
await dex.press('Enter');
await page.waitForTimeout(500);
out.after = { dex: (await c()).abilities.DEX, toHit: await toHit(), init: await page.evaluate(() => document.querySelector('.ticket__init')?.innerText.replace(/\s+/g, ' ').slice(0, 20)), ac: await page.evaluate(() => document.querySelector('.ac__emblem')?.innerText) };
// the plus stepper: one more (21: above 20 warns)
await page.getByRole('button', { name: 'Increase Dexterity score' }).click();
await page.waitForTimeout(600);
out.at21 = { dex: (await c()).abilities.DEX, warnings: (await lib.ui(page)).warnings ?? null };
out.warnUi = await page.evaluate(() => [...document.querySelectorAll('.warn, .rw, [class*="warn"]')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${e.className.toString().slice(0, 30)} @${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)} "${e.innerText.replace(/\s+/g, ' ').slice(0, 140)}"`).slice(0, 8));
await lib.shot(page, 'a61-edit-dex21-warning');

// a rank: Athletics to proficient, then expertise
const ath = page.getByRole('button', { name: /Athletics/ }).first();
out.athLabel0 = await ath.getAttribute('aria-label');
await ath.click();
await page.waitForTimeout(400);
out.ath1 = { rank: (await c()).skills?.Athletics ?? (await c()).skills, label: await page.getByRole('button', { name: /Athletics/ }).first().getAttribute('aria-label') };
await page.getByRole('button', { name: /Athletics/ }).first().click();
await page.waitForTimeout(500);
out.ath2 = { label: await page.getByRole('button', { name: /Athletics/ }).first().getAttribute('aria-label'), warnings: (await lib.ui(page)).warnings ?? null };
out.warnUi2 = await page.evaluate(() => [...document.querySelectorAll('.warn, .rw, [class*="warn"]')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${e.className.toString().slice(0, 30)} @${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)} "${e.innerText.replace(/\s+/g, ' ').slice(0, 160)}"`).slice(0, 8));
await page.mouse.move(700, 600);
await page.waitForTimeout(300);
await lib.shot(page, 'a62-edit-rank-expertise-warning');
return out;
