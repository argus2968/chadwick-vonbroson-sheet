// Text printed by ::before / ::after under 11 px, and svg <text> under 11 px on screen.
//   node scripts/checks/playfix/small-pseudo.mjs [width] [height]
import { launch, open } from './lib.mjs';
const b = await launch();
const w = Number(process.argv[2] ?? 1280), h = Number(process.argv[3] ?? 1300);
const { ctx, page } = await open(b, { w, h });
const probe = () =>
  page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      if (!(el instanceof HTMLElement)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      for (const which of ['::before', '::after']) {
        const cs = getComputedStyle(el, which);
        const content = cs.content;
        if (!content || content === 'none' || content === 'normal' || content === '""' || content === "''") continue;
        const text = content.replace(/^["']|["']$/g, '');
        if (!text.trim() || /^(counter|url|linear|radial|conic)/.test(content)) continue;
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
        let hid = false;
        for (let e = el; e && e !== document.body; e = e.parentElement) {
          const c = getComputedStyle(e);
          if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) { hid = true; break; }
        }
        if (hid) continue;
        const scale = el.offsetWidth > 8 ? r.width / el.offsetWidth : 1;
        const px = parseFloat(cs.fontSize) * scale;
        if (px < 10.8) out.push({ px: Math.round(px * 10) / 10, which, text: text.slice(0, 30), cls: String(el.className).slice(0, 50), x: Math.round(r.x), y: Math.round(r.y + scrollY) });
      }
    }
    for (const t of document.querySelectorAll('svg text, svg tspan')) {
      const r = t.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const svg = t.closest('svg');
      const cs = getComputedStyle(t);
      const vb = svg.viewBox?.baseVal;
      const sr = svg.getBoundingClientRect();
      const px = parseFloat(cs.fontSize) * (vb && vb.width ? sr.width / vb.width : 1);
      if (px < 10.8) out.push({ px: Math.round(px * 10) / 10, which: 'svg', text: (t.textContent ?? '').slice(0, 30), cls: String(svg.getAttribute('class') ?? '').slice(0, 50) + ' in ' + String(svg.parentElement?.className ?? '').slice(0, 30), x: Math.round(r.x), y: Math.round(r.y + scrollY) });
    }
    return out;
  });
const print = (name, list) => {
  console.log(`${w} ${name}: ${list.length}`);
  for (const s of list) console.log(`   ${s.px}px ${s.which} "${s.text}" .${s.cls} @${s.x},${s.y}`);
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
