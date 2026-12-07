// The [?] footnote of an attack row: does it open on hover, how fast, and on click?
const out = {};
const tips = () => page.evaluate(() => [...document.querySelectorAll('.tip')].map((e) => `${e.querySelector('.tip__state')?.textContent} | ${e.querySelector('.tip__title')?.textContent} | depth ${e.querySelector('.tip__depth')?.textContent} @${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().top)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
const waitTip = async (n = 1, ms = 2500) => { const t0 = Date.now(); await page.waitForFunction((k) => document.querySelectorAll('.tip').length >= k, n, { timeout: ms, polling: 10 }).catch(() => {}); return Date.now() - t0; };
const fb = await page.locator('[data-row="atk-bb"] .atk__fn').boundingBox();
const cx = fb.x + fb.width / 2, cy = fb.y + fb.height / 2;
out.elAtFn = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return `${e.tagName}.${String(e.className).slice(0, 40)}`; }, [cx, cy]);
await page.mouse.move(700, 620);
await page.waitForTimeout(400);
await page.mouse.move(cx - 30, cy + 2, { steps: 3 });
await page.mouse.move(cx, cy, { steps: 4 });
out.hoverOpenMs = await waitTip();
await page.waitForTimeout(200);
out.tipsHover = await tips();
await lib.shot(page, 'b04-footnote-hover');
// move into the card and onto a term inside it: nested card
const inner = page.locator('.tip .term').first();
out.innerTerms = await page.locator('.tip .term').count();
if (out.innerTerms) {
  const ib = await inner.boundingBox();
  await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2, { steps: 8 });
  out.nestedOpenMs = await waitTip(2);
  await page.waitForTimeout(250);
  out.tipsNested = await tips();
  // third and fourth level
  for (let d = 3; d <= 5; d++) {
    const t = page.locator('.tip').last().locator('.term').first();
    if (!(await t.count())) break;
    const tb = await t.boundingBox();
    if (!tb) break;
    await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 8 });
    await waitTip(d, 1500);
    await page.waitForTimeout(200);
  }
  out.tipsDeep = await tips();
  await lib.shot(page, 'b05-nested-cards');
}
// Esc closes one layer per press
const n0 = (await tips()).length;
await page.keyboard.press('Escape');
await page.waitForTimeout(350);
out.escLayers = [n0, (await tips()).length];
await page.mouse.move(700, 620);
await page.waitForTimeout(700);
out.afterLeave = (await tips()).length;
for (let i = 0; i < 5 && (await tips()).length; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
out.afterEsc = (await tips()).length;
out.strip = await lib.stripText(page);
return out;
