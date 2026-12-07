// apply level 10 (102 hit points): the numbers under the hit point scale must not touch
await page.keyboard.press('l');
await page.waitForTimeout(800);
await page.locator('.lv-rung__btn').filter({ has: page.locator('.lv-rung__no', { hasText: /^10$/ }) }).first().click();
await page.waitForTimeout(400);
await page.locator('.lv-apply__btn').click();
await page.waitForTimeout(1200);
await page.keyboard.press('Escape');
await page.waitForTimeout(600);
await page.mouse.move(3, 3);
const res = await page.evaluate(() => {
  const spans = [...document.querySelectorAll('.hp__scale .scale__nums span')].map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent, l: r.left, r: r.right }; });
  let minGap = Infinity;
  for (let i = 1; i < spans.length; i++) minGap = Math.min(minGap, spans[i].l - spans[i - 1].r);
  return { hp: document.querySelector('.hp__now')?.textContent + document.querySelector('.hp__of')?.textContent, labels: spans.map((s) => s.t).join(' '), minGap: Math.round(minGap * 10) / 10 };
});
const hb = await page.locator('.hp').boundingBox();
res.p = await shot('scale-102', { clip: { x: hb.x - 6, y: hb.y - 6, width: hb.width + 12, height: hb.height + 12 } });
return res;
