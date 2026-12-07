// Every [?] of the stage approached in 24 mouse steps from four sides: does the card open, and
// does a click open the card instead of rolling or spending? (rows of the scene on stage + tiles)
const out = [];
const tips = () => page.evaluate(() => document.querySelectorAll('.tip').length);
const top = (x, y) => page.evaluate(([px, py]) => { const s = document.elementsFromPoint(px, py).filter((e) => !e.closest('.tip-layer, .fx-layer') || e.closest('.tip')); const e = s[0]; return e ? `${e.tagName}.${String(e.className.baseVal ?? e.className).slice(0, 18)}` : 'none'; }, [x, y]);
const stamp = () => page.evaluate(() => (document.querySelector('.sun')?.textContent ?? '') + '|' + (localStorage.getItem('chadwick_vonbroson_v3') ?? '').length + '|' + (JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}').dmLines ?? []).length);
const reset = async () => { for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120); } await lib.blurAll(page); await page.mouse.move(4, 4); await page.waitForTimeout(300); };
const n = await page.locator('.atk__fn, .tile__fn').count();
for (let i = 0; i < n; i++) {
  const loc = page.locator('.atk__fn, .tile__fn').nth(i);
  await loc.scrollIntoViewIfNeeded();
  const name = await loc.evaluate((e) => e.closest('[data-row]')?.dataset.row ?? e.closest('.tile')?.querySelector('h4')?.textContent ?? '?');
  const res = { name };
  for (const dir of ['left', 'above', 'right', 'below']) {
    await reset();
    const fb = await loc.boundingBox();
    const cx = fb.x + fb.width / 2, cy = fb.y + fb.height / 2;
    const from = dir === 'left' ? [cx - 120, cy] : dir === 'right' ? [cx + 60, cy] : dir === 'above' ? [cx, cy - 40] : [cx, cy + 40];
    await page.mouse.move(from[0], from[1]);
    await page.waitForTimeout(100);
    await page.mouse.move(cx, cy, { steps: 24 });
    await page.waitForTimeout(700);
    res[dir] = `${(await tips()) ? 'card' : 'NO CARD'} (${await top(cx, cy)})`;
  }
  await reset();
  const fb = await loc.boundingBox();
  const cx = fb.x + fb.width / 2, cy = fb.y + fb.height / 2;
  await page.mouse.move(cx - 120, cy);
  await page.mouse.move(cx, cy, { steps: 24 });
  const s0 = await stamp();
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(700);
  res.click = `${(await tips()) ? 'card' : 'NO CARD'}; ${(await stamp()) !== s0 ? 'ROLLED OR SPENT' : 'no roll'}`;
  out.push(res);
}
await reset();
const bad = out.filter((r) => /NO CARD|ROLLED/.test(JSON.stringify(r)));
return { rows: out.length, bad };
