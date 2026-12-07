// A skill rank in edit mode: Athletics none -> proficient -> expertise (warning), then DEX back to 18.
const out = {};
const c = () => lib.sheet(page);
const ath = () => page.getByRole('button', { name: /^Athletics:/ });
const val = () => page.evaluate(() => [...document.querySelectorAll('.rr--edit')].find((e) => e.querySelector('.rr__name')?.textContent === 'Athletics')?.querySelector('.rr__val')?.textContent);
out.l0 = [await ath().getAttribute('aria-label'), await val()];
await ath().click();
await page.waitForTimeout(350);
out.l1 = [await ath().getAttribute('aria-label'), await val()];
await ath().click();
await page.waitForTimeout(500);
out.l2 = [await ath().getAttribute('aria-label'), await val(), await ath().getAttribute('data-warned')];
out.chip = await page.evaluate(() => [...document.querySelectorAll('.tool')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).join(' | '));
out.slips = await page.evaluate(() => [...document.querySelectorAll('[class*="rw"], [class*="bent"], [class*="slip"]')].filter((e) => e instanceof HTMLElement && e.getBoundingClientRect().width > 0).map((e) => `${String(e.className).slice(0, 40)} @${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)} "${(e.textContent ?? '').replace(/\s+/g, ' ').slice(0, 120)}"`).slice(0, 8));
await page.mouse.move(700, 620);
await page.waitForTimeout(300);
await lib.shot(page, 'a62-edit-rank-expertise-warning');
// open the warnings list from the chip
const chip = page.getByRole('button', { name: /rule/i }).filter({ hasText: /BENT|bent/ }).first();
out.chipCount = await chip.count();
if (out.chipCount) {
  await chip.click();
  await page.waitForTimeout(500);
  out.list = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"], [class*="rw"]')].filter((e) => e instanceof HTMLElement && e.getBoundingClientRect().width > 0).map((e) => `${String(e.className).slice(0, 40)} "${(e.textContent ?? '').replace(/\s+/g, ' ').slice(0, 400)}"`).slice(0, 4));
  await lib.shot(page, 'a63-rule-warnings-list');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}
// back: athletics to none (one more press cycles), DEX to 18
await ath().click();
await page.waitForTimeout(300);
out.l3 = [await ath().getAttribute('aria-label'), await val()];
const dex = page.getByRole('textbox', { name: 'Dexterity score', exact: true }).or(page.getByRole('spinbutton', { name: 'Dexterity score', exact: true }));
await dex.fill('18');
await dex.press('Enter');
await page.waitForTimeout(400);
out.dex = (await c()).abilities.DEX;
out.chipAfter = await page.evaluate(() => [...document.querySelectorAll('.tool')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).join(' | '));
return out;
