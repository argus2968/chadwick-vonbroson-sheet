// Rule cards: time to open, when they pin, whether a pinned card goes away when the pointer leaves, nesting depth.
const out = {};
const tips = () => page.evaluate(() => [...document.querySelectorAll('.tip')].map((e) => `${e.querySelector('.tip__state')?.textContent} | ${e.querySelector('.tip__title')?.textContent?.slice(0, 40)} | ${e.querySelector('.tip__depth')?.textContent} @${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
const waitTip = async (n = 1, ms = 2500) => { const t0 = Date.now(); await page.waitForFunction((k) => document.querySelectorAll('.tip').length >= k, n, { timeout: ms, polling: 10 }).catch(() => {}); return Date.now() - t0; };
for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
await page.mouse.move(700, 620);
await page.waitForTimeout(500);
// (a) at rest: [?] of the first row
const fb = await page.locator('[data-row="atk-rapier"] .atk__fn').boundingBox();
await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2, { steps: 4 });
out.openMs = await waitTip();
out.at0 = await tips();
await page.waitForTimeout(300);
out.at300 = (await tips()).map((t) => t.split('|')[0].trim());
await page.waitForTimeout(400);
out.at700 = (await tips()).map((t) => t.split('|')[0].trim());
await lib.shot(page, 'b08-card-rapier');
out.cardText = await page.evaluate(() => document.querySelector('.tip')?.innerText.replace(/\s+/g, ' ').slice(0, 700));
// leave: does it close?
await page.mouse.move(700, 1250, { steps: 6 });
await page.waitForTimeout(900);
out.afterLeave = await tips();
for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
// (b) a quick pass over the mark (150 ms) must not open anything
await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2, { steps: 2 });
await page.waitForTimeout(100);
await page.mouse.move(700, 1250, { steps: 2 });
await page.waitForTimeout(500);
out.quickPass = (await tips()).length;
// (c) a term in the mast: AC
const ac = page.locator('.term', { hasText: 'Serpent Scale Armor' }).first();
const ab = await ac.boundingBox();
await page.mouse.move(ab.x + 10, ab.y + 5, { steps: 4 });
out.acOpenMs = await waitTip();
await page.waitForTimeout(150);
// go into the card, find nested terms
const depthWalk = [];
for (let d = 2; d <= 5; d++) {
  const t = page.locator('.tip').last().locator('.term').first();
  if (!(await t.count())) { depthWalk.push(`depth ${d}: no term in card`); break; }
  const tb = await t.boundingBox();
  await page.mouse.move(tb.x + Math.min(8, tb.width / 2), tb.y + tb.height / 2, { steps: 10 });
  const ms = await waitTip(d, 1500);
  await page.waitForTimeout(200);
  depthWalk.push(`depth ${d}: ${ms} ms, cards ${(await tips()).length}`);
  if ((await tips()).length < d) break;
}
out.depthWalk = depthWalk;
out.deepTips = await tips();
await lib.shot(page, 'b09-nested-cards');
for (let i = 0; i < 6; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); out[`esc${i}`] = (await tips()).length; if (!out[`esc${i}`]) break; }
await page.mouse.move(700, 1250);
return out;
