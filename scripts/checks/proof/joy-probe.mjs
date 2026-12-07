// Probe: what is on the first screen, by role and name. node scripts/checks/proof/joy-probe.mjs [w] [h] [theme]
import { launch, open, shot, pageHeight, rowYs } from './joy-lib.mjs';

const w = Number(process.argv[2] ?? 1280);
const h = Number(process.argv[3] ?? 1300);
const theme = process.argv[4] ?? 'paper';
const browser = await launch();
const { ctx, page, errors } = await open(browser, { w, h, theme, touch: w <= 820 });
console.log('pageHeight', await pageHeight(page));
console.log('rows', JSON.stringify(await rowYs(page)));
const ctl = await page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('button, [role="button"], input, select, textarea, [role="slider"], [role="tab"], [role="switch"], [role="radio"], [role="checkbox"], a[href]')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    out.push(`${Math.round(r.left)},${Math.round(r.top + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)} <${el.tagName.toLowerCase()}${el.getAttribute('role') ? ' role=' + el.getAttribute('role') : ''}> aria="${el.getAttribute('aria-label') ?? ''}" text="${(el.innerText ?? el.value ?? '').replace(/\s+/g, ' ').slice(0, 50)}" cls=${String(el.className).slice(0, 40)}${el.disabled ? ' DISABLED' : ''}`);
  }
  return out;
});
console.log(ctl.join('\n'));
await shot(page, `probe-${w}-${theme}`);
await shot(page, `probe-${w}-${theme}-full`, { full: true });
console.log('errors', errors);
await ctx.close();
await browser.close();
