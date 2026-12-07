// the header still lets a press through to the row: a click on the attack name rolls; the mode switch switches; a check row rolls
const out = {};
const dm = () => page.evaluate(() => (JSON.parse(localStorage.getItem('sheet.ui.v3') ?? '{}').dmLines ?? []).length + '|' + (document.querySelector('.strip')?.innerText ?? '').slice(0, 60).replace(/\s+/g, ' '));
const nb = await page.locator('[data-row="atk-gfb"] .atk__name').boundingBox();
let s0 = await dm();
await page.mouse.move(nb.x - 60, nb.y + nb.height / 2);
await page.mouse.move(nb.x + 30, nb.y + nb.height / 2, { steps: 12 });
await page.mouse.click(nb.x + 30, nb.y + nb.height / 2);
await page.waitForTimeout(900);
out.nameClick = (await dm()) !== s0 ? 'rolled' : 'NOTHING';
out.cardAfterNameClick = await page.locator('.tip').count();
// the note line
const l3 = await page.locator('[data-row="atk-bb"] .atk__l3').boundingBox();
s0 = await dm();
await page.mouse.click(l3.x + 40, l3.y + l3.height / 2);
await page.waitForTimeout(900);
out.noteClick = (await dm()) !== s0 ? 'rolled' : 'NOTHING';
// the mode switch
const thrown = page.locator('.modes__m', { hasText: /thrown/i }).first();
await thrown.click();
await page.waitForTimeout(300);
out.mode = await page.locator('.modes__m[aria-checked="true"]').first().innerText();
await page.locator('.modes__m', { hasText: /melee/i }).first().click();
// explore
await page.keyboard.press('2');
await page.waitForTimeout(500);
const cb = await page.locator('.chk .atk__name').first().boundingBox();
s0 = await dm();
await page.mouse.move(cb.x - 40, cb.y + 8);
await page.mouse.move(cb.x + 20, cb.y + 8, { steps: 10 });
await page.mouse.click(cb.x + 20, cb.y + 8);
await page.waitForTimeout(900);
out.checkNameClick = (await dm()) !== s0 ? 'rolled' : 'NOTHING';
return out;
