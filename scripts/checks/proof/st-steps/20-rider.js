// W (Booming Blade to hit), Enter (damage): the rider key on the strip, and the strip's boxes
await lib.faces(page, [[15, 20]]);
await page.keyboard.press('w');
await page.waitForTimeout(1500);
await page.keyboard.press('Enter');
await page.waitForTimeout(2200);
const keys = await page.evaluate(() => [...document.querySelectorAll('.strip__keys .btn')].map((b) => { const r = b.getBoundingClientRect(); return `${b.innerText.replace(/\s+/g, ' ')} ${Math.round(r.width)}x${Math.round(r.height)} lines=${Math.round(b.scrollHeight / 13)}`; }));
const sb = await page.locator('.strip').boundingBox();
const p = await shot(S.tag ?? 'rider', { clip: { x: 0, y: sb.y - 60, width: 800, height: 330 } });
return { keys, strip: sb, p };
