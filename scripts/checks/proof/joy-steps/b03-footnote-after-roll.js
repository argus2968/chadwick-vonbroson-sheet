// After a row is rolled by pointer (it keeps focus), is its [?] still reachable? And after rolling by key?
const out = {};
const probe = (id) => page.evaluate((rid) => {
  const row = document.querySelector(`[data-row="${rid}"]`);
  const fn = row.querySelector('.atk__fn');
  const r = fn.getBoundingClientRect();
  const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const go = row.querySelector('.atk__go');
  const cs = getComputedStyle(go);
  return `at[?]=${e.tagName}.${String(e.className).slice(0, 24)} | go z=${cs.zIndex} pos=${cs.position} focus=${document.activeElement === go} fv=${go.matches(':focus-visible')} on=${row.getAttribute('data-on')}`;
}, id);
const tips = () => page.evaluate(() => [...document.querySelectorAll('.tip')].map((e) => `${e.querySelector('.tip__state')?.textContent} | ${e.querySelector('.tip__title')?.textContent}`));
// 1. by pointer
const nb = await page.locator('[data-row="atk-gfb"] .atk__name').boundingBox();
await lib.faces(page, [[9, 20]]);
await page.mouse.click(nb.x + 20, nb.y + 10);
await page.waitForTimeout(1300);
out.afterPointerRoll = await probe('atk-gfb');
const fb = await page.locator('[data-row="atk-gfb"] .atk__fn').boundingBox();
await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2, { steps: 5 });
await page.waitForTimeout(900);
out.tipAfterPointerRoll = await tips();
// click the [?]: card pins, or the row rolls again?
const n0 = (await lib.ui(page)).lastRoll?.total;
const seq0 = await page.evaluate(() => document.querySelector('.sun')?.textContent.match(/NO\.\s*(\d+)/i)?.[1]);
await lib.faces(page, [[2, 20]]);
await page.mouse.click(fb.x + fb.width / 2, fb.y + fb.height / 2);
await page.waitForTimeout(1200);
out.clickFn = { tips: await tips(), rolledAgain: (await page.evaluate(() => document.querySelector('.sun')?.textContent.match(/NO\.\s*(\d+)/i)?.[1])) !== seq0, strip: await lib.stripText(page) };
await lib.shot(page, 'b06-click-footnote-after-pointer-roll');
for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
await page.mouse.move(700, 620);
// 2. by key
await lib.faces(page, [[9, 20]]);
await page.keyboard.press('w');
await page.waitForTimeout(1300);
out.afterKeyRoll = await probe('atk-bb');
const fb2 = await page.locator('[data-row="atk-bb"] .atk__fn').boundingBox();
await page.mouse.move(fb2.x + fb2.width / 2, fb2.y + fb2.height / 2, { steps: 5 });
await page.waitForTimeout(900);
out.tipAfterKeyRoll = await tips();
const seq1 = await page.evaluate(() => document.querySelector('.sun')?.textContent.match(/NO\.\s*(\d+)/i)?.[1]);
await lib.faces(page, [[3, 20]]);
await page.mouse.click(fb2.x + fb2.width / 2, fb2.y + fb2.height / 2);
await page.waitForTimeout(1200);
out.clickFnAfterKey = { tips: await tips(), rolledAgain: (await page.evaluate(() => document.querySelector('.sun')?.textContent.match(/NO\.\s*(\d+)/i)?.[1])) !== seq1, strip: await lib.stripText(page) };
await lib.shot(page, 'b07-click-footnote-after-key-roll');
for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
await lib.blurAll(page);
await page.mouse.move(700, 620);
return out;
