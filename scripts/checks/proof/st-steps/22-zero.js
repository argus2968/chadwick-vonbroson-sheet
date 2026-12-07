// drop to 0 hit points, arm advantage: the death save widget
await page.keyboard.press('h');
await page.keyboard.type('70');
await page.keyboard.press('Enter');
await page.waitForTimeout(2600);
await lib.blurAll(page);
await page.keyboard.press('a');
await page.mouse.move(4, 4);
await page.waitForTimeout(700);
const ds = await page.evaluate(() => { const e = document.querySelector('.ds__roll'); if (!e) return null; const r = e.getBoundingClientRect(); const sm = e.querySelector('small'); return { box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], text: e.innerText.replace(/\s+/g, ' '), smallLines: sm ? Math.round(sm.getBoundingClientRect().height / parseFloat(getComputedStyle(sm).lineHeight)) : null, mast: Math.round(document.querySelector('.mast--main').getBoundingClientRect().height), firstRow: Math.round(document.querySelector('.atk').getBoundingClientRect().y) }; });
const p = await shot(S.tag ?? 'zero', { clip: { x: 0, y: 0, width: 1280, height: 720 } });
return { ds, p };
