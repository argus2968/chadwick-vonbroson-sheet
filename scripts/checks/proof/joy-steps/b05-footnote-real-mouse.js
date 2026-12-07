// The [?] of each attack row approached the way a hand moves a mouse: across the row, in small steps.
// For each row: from four directions, does the card open within 1 s? Then a click on the [?]: card, or an attack roll?
const out = { rows: [] };
const tips = () => page.evaluate(() => [...document.querySelectorAll('.tip')].map((e) => e.querySelector('.tip__title')?.textContent?.slice(0, 30)));
const top = (x, y) => page.evaluate(([px, py]) => { const e = document.elementFromPoint(px, py); return `${e.tagName}.${String(e.className).slice(0, 14)}`; }, [x, y]);
const seq = () => page.evaluate(() => document.querySelector('.sun')?.textContent.match(/NO\.\s*(\d+)/i)?.[1] ?? null);
const reset = async () => { for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); } await lib.blurAll(page); await page.mouse.move(820, 620); await page.waitForTimeout(350); };
const ids = await page.evaluate(() => [...document.querySelectorAll('[data-row]')].filter((r) => r.querySelector('.atk__fn')).map((r) => r.dataset.row));
for (const id of ids) {
  const res = { id };
  for (const dir of ['left', 'above', 'right', 'below']) {
    await reset();
    const fb = await page.locator(`[data-row="${id}"] .atk__fn`).boundingBox();
    const cx = fb.x + fb.width / 2, cy = fb.y + fb.height / 2;
    const from = dir === 'left' ? [cx - 120, cy] : dir === 'right' ? [cx + 60, cy] : dir === 'above' ? [cx, cy - 40] : [cx, cy + 40];
    await page.mouse.move(from[0], from[1]);
    await page.waitForTimeout(120);
    await page.mouse.move(cx, cy, { steps: 24 });
    await page.waitForTimeout(1000);
    res[dir] = `${(await tips()).length ? 'card' : 'NO CARD'} (on top: ${await top(cx, cy)})`;
  }
  // click after approaching from the left
  await reset();
  const fb = await page.locator(`[data-row="${id}"] .atk__fn`).boundingBox();
  const cx = fb.x + fb.width / 2, cy = fb.y + fb.height / 2;
  await page.mouse.move(cx - 120, cy);
  await page.mouse.move(cx, cy, { steps: 24 });
  const s0 = await seq();
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(900);
  const s1 = await seq();
  res.click = `${(await tips()).length ? 'card pinned' : 'no card'}; ${s0 !== s1 ? 'ATTACK ROLLED' : 'no roll'}`;
  out.rows.push(res);
}
await reset();
// the damage plate's [?] and a bonus-action tile's [?] the same way
for (const sel of ['[data-row="atk-bb"] .dmgbtn ~ .fn, [data-row="atk-bb"] .atk__dmg .fn', '.tile__fn']) {
  const loc = page.locator(sel).first();
  if (!(await loc.count())) { out[sel] = 'absent'; continue; }
  const fb = await loc.boundingBox();
  const cx = fb.x + fb.width / 2, cy = fb.y + fb.height / 2;
  await page.mouse.move(cx - 100, cy);
  await page.mouse.move(cx, cy, { steps: 24 });
  await page.waitForTimeout(1000);
  out[sel] = `${(await tips()).length ? 'card' : 'NO CARD'} (on top: ${await top(cx, cy)})`;
  await reset();
}
return out;
