import { launch, open } from './b12-lib.mjs';
const b = await launch();
for (const [w, h] of [[390, 844], [820, 1180], [960, 1040]]) {
  const { ctx, page } = await open(b, { w, h, touch: w < 900 });
  console.log(w, await page.evaluate(() => { const p = document.querySelector('.pad'); const app = document.querySelector('.app'); if (!p) return 'no pad'; const r = p.getBoundingClientRect(); const s = getComputedStyle(p); return { y: Math.round(r.top + app.scrollTop), x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height), display: s.display, vis: s.visibility, dice: [...p.querySelectorAll('.pad__die')].map((d) => Math.round(d.getBoundingClientRect().width) + 'x' + Math.round(d.getBoundingClientRect().height)).join(' ') }; }));
  await ctx.close();
}
await b.close();
