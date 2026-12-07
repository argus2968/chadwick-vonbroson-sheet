// Rule cards: nesting depth from the places most likely to have links (AC emblem, a to-hit plate, a skill, a feature, an item, a condition, a passive).
const out = {};
const tips = () => page.evaluate(() => [...document.querySelectorAll('.tip')].map((e) => `${e.querySelector('.tip__state')?.textContent}|${e.querySelector('.tip__title')?.textContent?.slice(0, 34)}|terms:${e.querySelectorAll('.term').length}|${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
const waitTip = async (n = 1, ms = 1500) => { const t0 = Date.now(); await page.waitForFunction((k) => document.querySelectorAll('.tip').length >= k, n, { timeout: ms, polling: 10 }).catch(() => {}); return Date.now() - t0; };
const reset = async () => { for (let i = 0; i < 5; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120); } await page.mouse.move(700, 1280); await page.waitForTimeout(350); };
await page.keyboard.press('Escape');
await page.locator('.insert').count() && (await page.keyboard.press('Escape'));
const walk = async (label, loc) => {
  await reset();
  if (!(await loc.count())) return (out[label] = 'absent');
  const b = await loc.first().boundingBox();
  if (!b) return (out[label] = 'no box');
  await page.mouse.move(b.x + Math.min(b.width / 2, 30), b.y + b.height / 2, { steps: 3 });
  const ms = await waitTip(1);
  await page.waitForTimeout(200);
  const res = [`open ${ms} ms`];
  for (let d = 2; d <= 5; d++) {
    const t = page.locator('.tip').last().locator('.term').first();
    if (!(await t.count())) break;
    const tb = await t.boundingBox();
    if (!tb) break;
    await page.mouse.move(tb.x + Math.min(6, tb.width / 2), tb.y + tb.height / 2, { steps: 12 });
    await waitTip(d, 1200);
    await page.waitForTimeout(250);
    if ((await page.locator('.tip').count()) < d) { res.push(`depth ${d} did not open`); break; }
  }
  res.push(...(await tips()));
  out[label] = res;
};
await walk('ac emblem', page.locator('.ac__emblem'));
await lib.shot(page, 'e20-nested-from-ac');
await walk('to-hit plate (rapier row)', page.locator('[data-row="atk-rapier"] .tohit'));
await walk('skill Stealth', page.getByRole('button', { name: /^Stealth,/ }));
await lib.shot(page, 'e21-skill-card');
await walk('feature War Caster', page.locator('.term', { hasText: /^War Caster$/ }));
await lib.shot(page, 'e22-nested-from-feature');
await walk('passive perception', page.getByText('Passive Perception', { exact: true }));
await walk('initiative ticket', page.locator('.ticket__init'));
await walk('spell DC', page.getByText('Spell save DC', { exact: true }));
await walk('item potion', page.locator('.qi__main').first());
await walk('pool Lucky', page.locator('.term', { hasText: /^LUCKY$/i }));
await walk('damage plate', page.locator('[data-row="atk-bb"] .dmgbtn'));
await walk('save CON', page.getByRole('button', { name: /^Constitution save/ }));
await walk('Cloak', page.locator('.term', { hasText: /Cloak of Displacement/i }));
await reset();
return out;
