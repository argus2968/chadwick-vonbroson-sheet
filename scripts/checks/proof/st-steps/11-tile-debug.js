const loc = page.locator('.tile__fn').first();
const fb = await loc.boundingBox();
const cx = fb.x + fb.width / 2, cy = fb.y + fb.height / 2;
await page.mouse.move(cx - 120, cy);
const log = [];
for (let i = 1; i <= 24; i++) {
  const x = cx - 120 + (120 * i) / 24;
  await page.mouse.move(x, cy);
  await page.waitForTimeout(30);
  log.push(await page.evaluate(([px, py]) => { const e = document.elementsFromPoint(px, py).filter((e) => !e.closest('.tip-layer, .fx-layer'))[0]; const f = document.querySelector('.tile__fn').getBoundingClientRect(); return `${Math.round(px)}: ${e.tagName}.${String(e.className.baseVal ?? e.className).slice(0, 16)} fn@${Math.round(f.x)},${Math.round(f.y)} pe=${getComputedStyle(document.querySelector('.tile__fn')).pointerEvents}`; }, [x, cy]));
}
await page.waitForTimeout(600);
const st = await page.evaluate(() => { const f = document.querySelector('.tile__fn'); const chain = []; for (let a = f; a && !a.classList.contains('bonus'); a = a.parentElement) { const cs = getComputedStyle(a); chain.push(`${a.tagName}.${String(a.className).slice(0, 20)} pos=${cs.position} z=${cs.zIndex} tf=${cs.transform !== 'none'} pe=${cs.pointerEvents}`); } const p = document.querySelector('.tile__press'); const cs = getComputedStyle(p); return { chain, press: `pos=${cs.position} z=${cs.zIndex}`, tips: document.querySelectorAll('.tip').length }; });
return { fb, log, st };
