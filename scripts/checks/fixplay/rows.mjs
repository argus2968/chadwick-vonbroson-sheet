import { launch, open } from './lib.mjs';
const b = await launch();
const w = Number(process.argv[2] ?? 1280);
const { ctx, page } = await open(b, { w, h: 1300, touch: w <= 820 });
const out = await page.evaluate(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y + scrollY), Math.round(b.width), Math.round(b.height)]; };
  const rows = [...document.querySelectorAll('.atk')].map((a) => ({ id: a.dataset.row, row: r(a), body: r(a.querySelector('.atk__body')), dmg: r(a.querySelector('.atk__dmg')), plate: r(a.querySelector('.dmgbtn')), tohit: r(a.querySelector('.tohit')), tile: r(a.querySelector('.atk__tile')), riders: [...a.querySelectorAll('.rider')].map(r), fn: !!a.querySelector('.atk__fn'), dfn: !!a.querySelector('.atk__dfn') }));
  const one = (s) => { const e = document.querySelector(s); return e ? r(e) : null; };
  return { rows, atkedit: one('.atkedit'), bonus: one('.bonus'), tiles: [...document.querySelectorAll('.tile')].map(r), pools: one('.pools'), pool: [...document.querySelectorAll('.pool')].map(r), rail: one('.rail'), hp: one('.hp'), hpparts: ['.hp__head', '.hp__nums', '.hp__note', '.hp__scale', '.hp__adjust', '.hp__save'].map(one), ticket: one('.ticket'), name: one('.name'), identbox: one('.identbox'), rollbar: one('.rollbar'), rbhead: one('.rollbar__head'), rbmodes: one('.rollbar__modes'), rbextra: one('.rollbar__extra'), strip: one('.strip'), cap: one('.caption'), captext: one('.caption__text') };
});
console.log(JSON.stringify(out, null, 0).replace(/\},\{/g, '},\n{'));
await ctx.close();
await b.close();
