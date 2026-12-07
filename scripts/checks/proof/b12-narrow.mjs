import { launch, open, shots, ui, faces } from './b12-lib.mjs';
import path from 'node:path';
const b = await launch();
for (const [w, h] of [[390, 844], [820, 1180]]) {
  const { ctx, page } = await open(b, { w, h, touch: true });
  const pos = await page.evaluate(() => { const app = document.querySelector('.app'); const y = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top + app.scrollTop) : null; }; return { mast: y('.mast--main'), rollbar: y('.rollbar'), outcome: y('.outcome'), strip: y('.strip'), caption: y('.caption'), atks: y('.atks'), bonus: y('.bonus'), pools: y('.pools'), rail: y('.rail'), sideMast: y('.mast--side'), defend: y('.defend'), ref: y('.ref'), total: app.scrollHeight }; });
  console.log(w, JSON.stringify(pos));
  let i = 0;
  for (const y of [0, pos.rollbar - 10, pos.outcome + 300, pos.atks - 10, pos.atks + h - 100]) {
    await page.evaluate((yy) => (document.querySelector('.app').scrollTop = yy), y); await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(shots, `${w}-scroll-${i++}.png`) });
  }
  // tab bar fit
  const tabs = await page.evaluate(() => { const n = document.querySelector('.ptabs'); const r = n.getBoundingClientRect(); return { r: [r.x, r.y, r.width, r.height], sw: n.scrollWidth, cw: n.clientWidth, btns: [...n.querySelectorAll('button')].map((b) => { const q = b.getBoundingClientRect(); return `${b.innerText.replace(/\n/g, ' ')} ${Math.round(q.x)}+${Math.round(q.width)}x${Math.round(q.height)}`; }) }; });
  console.log(' tabs', JSON.stringify(tabs));
  // roll a hit with touch tap on name, then is outcome visible in viewport?
  await page.evaluate((yy) => (document.querySelector('.app').scrollTop = yy), pos.atks - 10); await page.waitForTimeout(250);
  const nb = await page.locator('.atk__name').first().boundingBox();
  await faces(page, [[12, 20]]);
  await page.touchscreen.tap(nb.x + nb.width / 2, nb.y + nb.height / 2); await page.waitForTimeout(900);
  const vis = await page.evaluate(() => { const s = document.querySelector('.strip').getBoundingClientRect(); const c = document.querySelector('.caption').getBoundingClientRect(); return { strip: [Math.round(s.top), Math.round(s.bottom)], caption: [Math.round(c.top), Math.round(c.bottom)], vh: innerHeight }; });
  console.log(' after tap on +1 Rapier:', (await ui(page)).lastRoll?.title, JSON.stringify(vis));
  await page.screenshot({ path: path.join(shots, `${w}-after-tap.png`) });
  await ctx.close();
}
await b.close();
