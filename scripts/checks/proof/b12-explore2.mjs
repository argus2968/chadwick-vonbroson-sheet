import { launch, open } from './b12-lib.mjs';
const b = await launch();
const { page } = await open(b, { w: 1280, h: 1300 });
const out = await page.evaluate(() => {
  const walk = (el, d) => {
    if (d > 7) return '';
    const r = el.getBoundingClientRect();
    const t = el.children.length === 0 ? (el.textContent || '').trim().slice(0, 50) : '';
    let s = '  '.repeat(d) + el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ').join('.') : '') + (el.getAttribute('aria-label') ? ` [${el.getAttribute('aria-label')}]` : '') + ` ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}` + (t ? ` "${t}"` : '') + '\n';
    for (const c of el.children) s += walk(c, d + 1);
    return s;
  };
  return walk(document.querySelector('.rollbar'), 0) + walk(document.querySelector('.combat'), 0) + walk(document.querySelector('.deck'), 0) + walk(document.querySelector('.rail'), 0);
});
console.log(out);
await b.close();
