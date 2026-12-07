// Every visible text under 11 px, measured three ways: computed size times transforms, times the
// `scale` / `zoom` properties, and from the drawn box against the layout box. Also text inside svg.
//   node scripts/checks/playfix/small.mjs [width] [height]
import { launch, open } from './lib.mjs';
const b = await launch();
const w = Number(process.argv[2] ?? 1280), h = Number(process.argv[3] ?? 1300);
const { ctx, page } = await open(b, { w, h });
const probe = () =>
  page.evaluate(() => {
    const out = [];
    const drawnScale = (el) => {
      // drawn box against layout box: sees transform, the scale property and zoom alike
      for (let e = el; e && e !== document.body; e = e.parentElement) {
        if (e instanceof HTMLElement && e.offsetWidth > 8) {
          const r = e.getBoundingClientRect();
          return r.width / e.offsetWidth;
        }
      }
      return 1;
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.nodeValue.trim();
      if (!t) continue;
      const el = n.parentElement;
      if (!el || el.closest('script, style')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      let hidden = false;
      for (let e = el; e && e !== document.body; e = e.parentElement) {
        const c = getComputedStyle(e);
        if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) { hidden = true; break; }
        if (e.classList.contains('sr-only')) { hidden = true; break; }
      }
      if (hidden) continue;
      const cs = getComputedStyle(el);
      const inSvg = !!el.closest('svg');
      let px = parseFloat(cs.fontSize);
      if (inSvg) {
        const svg = el.closest('svg');
        const vb = svg.viewBox?.baseVal;
        const sr = svg.getBoundingClientRect();
        if (vb && vb.width) px *= sr.width / vb.width;
      } else px *= drawnScale(el);
      if (px >= 10.99) continue;
      out.push({ px: Math.round(px * 10) / 10, text: t.slice(0, 30), cls: String(el.className?.baseVal ?? el.className).slice(0, 40), up: String(el.parentElement?.className?.baseVal ?? el.parentElement?.className ?? '').slice(0, 40), svg: inSvg, x: Math.round(r.x), y: Math.round(r.y + scrollY), h: Math.round(r.height) });
    }
    return out;
  });
const print = (name, list) => {
  console.log(`${w} ${name}: ${list.length} under 11 px`);
  for (const s of list) console.log(`   ${s.px}px${s.svg ? ' (svg)' : ''} "${s.text}" .${s.cls} < .${s.up} @${s.x},${s.y} h${s.h}`);
};
print('rest', await probe());
await page.keyboard.press('a');
await page.keyboard.press('q');
await page.waitForTimeout(600);
await page.keyboard.press('Enter');
await page.waitForTimeout(1500);
print('after an exchange', await probe());
await page.keyboard.press('h');
await page.keyboard.type('70');
await page.keyboard.press('Enter');
await page.waitForTimeout(1200);
print('at 0', await probe());
await ctx.close();
await b.close();
