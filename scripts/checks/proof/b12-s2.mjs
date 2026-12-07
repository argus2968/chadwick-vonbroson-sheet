import { launch, open, ui, faces, shots, sheet } from './b12-lib.mjs';
import path from 'node:path';
const b = await launch();
const probe = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  const all = [...document.querySelectorAll('body *')];
  const zoom = all.filter((e) => { const z = getComputedStyle(e).zoom; return z && z !== '1' && z !== 'normal'; }).map((e) => e.className);
  // text leaves
  const texts = all.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && vis(e) && !e.closest('[aria-hidden=true]') && !e.closest('.sr-only'));
  let minFont = 99, minEl = [];
  for (const e of texts) { const f = parseFloat(getComputedStyle(e).fontSize); if (f < minFont - 0.01) { minFont = f; minEl = []; } if (Math.abs(f - minFont) < 0.01) minEl.push(e.className + ' "' + e.textContent.trim().slice(0, 30) + '"'); }
  const fontHist = {}; for (const e of texts) { const f = Math.round(parseFloat(getComputedStyle(e).fontSize)); fontHist[f] = (fontHist[f] ?? 0) + 1; }
  // clipped text: element overflow hidden & scroll > client
  const clipped = all.filter((e) => { if (!vis(e)) return false; const s = getComputedStyle(e); if (!/hidden|clip/.test(s.overflow + s.overflowX + s.overflowY)) return false; if (!e.textContent.trim()) return false; if (s.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) return true; return e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2; }).filter((e) => !e.closest('.sun,.fx,[aria-hidden=true]')).map((e) => e.className + ' sw' + e.scrollWidth + '/cw' + e.clientWidth + ' sh' + e.scrollHeight + '/ch' + e.clientHeight + ' "' + e.textContent.trim().slice(0, 40) + '"');
  // text off right edge
  const W = document.documentElement.clientWidth;
  const offRight = texts.filter((e) => { const r = e.getBoundingClientRect(); return r.right > W + 1 && !e.closest('.ptabs') ; }).map((e) => e.className + ' r' + Math.round(e.getBoundingClientRect().right) + ' "' + e.textContent.trim().slice(0, 30) + '"');
  // small targets
  const ctrls = all.filter((e) => e.matches('button, a[href], input, select, textarea, [role=button], [role=radio], [role=tab], [role=checkbox], [tabindex="0"]') && vis(e));
  const small = ctrls.filter((e) => { const r = e.getBoundingClientRect(); return r.width < 44 || r.height < 44; });
  const smallEx = small.slice(0, 400).map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)} ${e.className} ${e.getAttribute('aria-label') ?? e.textContent.trim().slice(0, 20)}`; });
  // overlaps between text leaves
  const leaves = texts.filter((e) => !e.closest('.sun, .fx, .mast__slab, .insert, [role=dialog], .tip, .ptabs'));
  const R = leaves.map((e) => e.getBoundingClientRect());
  const ov = [];
  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
    const a = R[i], c = R[j];
    const w = Math.min(a.right, c.right) - Math.max(a.left, c.left), h = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
    if (w > 3 && h > 3 && !leaves[i].contains(leaves[j]) && !leaves[j].contains(leaves[i])) ov.push(`${leaves[i].className}"${leaves[i].textContent.trim().slice(0, 20)}" x ${leaves[j].className}"${leaves[j].textContent.trim().slice(0, 20)}" ${Math.round(w)}x${Math.round(h)} @${Math.round(a.x)},${Math.round(a.y)}`);
  }
  const cap = document.querySelector('.caption__text');
  const capR = cap?.getBoundingClientRect();
  const sec = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)]; };
  return {
    W, docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth, zoom, minFont, minEl: minEl.slice(0, 8), fontHist, clipped: clipped.slice(0, 15), offRight: offRight.slice(0, 15),
    nCtrls: ctrls.length, nSmall: small.length, smallEx, overlaps: ov.slice(0, 30), nOverlaps: ov.length,
    caption: cap ? { clipped: cap.scrollHeight > cap.clientHeight + 1 || cap.scrollWidth > cap.clientWidth + 1, rect: [Math.round(capR.x), Math.round(capR.y), Math.round(capR.width), Math.round(capR.height)], cs: getComputedStyle(cap).overflow + ' ' + getComputedStyle(cap).whiteSpace } : null,
    secs: { main: sec('.sheet__main'), side: sec('.sheet__side'), outcome: sec('.outcome'), sun: sec('.sun__disc'), strip: sec('.strip'), rollbar: sec('.rollbar'), atks: sec('.atks'), atk0: sec('.atks > li'), dmg0: sec('.atks > li .atk__dmg'), body0: sec('.atks > li .atk__body'), bonus: sec('.bonus'), pools: sec('.pools'), rail: sec('.rail'), caption: sec('.caption'), ptabs: sec('.ptabs'), ref: sec('.ref'), frame: sec('.sheet__frame') },
  };
};
export async function longExchange(page) {
  await page.keyboard.press('a'); await page.waitForTimeout(200);
  await faces(page, [[20, 20], [4, 20], [9, 20]]); await page.keyboard.press('w'); await page.waitForTimeout(1500);
  await page.keyboard.press('Enter'); await page.waitForTimeout(1200);
  await page.keyboard.press('r'); await page.waitForTimeout(800);
}
const sizes = [[960, 1040], [1280, 1300], [1920, 1080], [2560, 1440], [820, 1180], [390, 844]];
const results = {};
for (const [w, h] of sizes) {
  for (const theme of w === 960 ? ['paper', 'grimoire'] : ['paper']) {
    const { ctx, page } = await open(b, { w, h, theme, touch: w <= 820 });
    const rest = await page.evaluate(probe);
    await page.screenshot({ path: path.join(shots, `${w}-rest-${theme}.png`) });
    if (w <= 820) await page.screenshot({ path: path.join(shots, `${w}-rest-full.png`), fullPage: true });
    await longExchange(page);
    const ex = await page.evaluate(probe);
    await page.screenshot({ path: path.join(shots, `${w}-exchange-${theme}.png`) });
    results[`${w}-${theme}`] = { rest, exCaption: ex.caption, exClipped: ex.clipped, exOverlaps: ex.overlaps.slice(0, 10), exSecs: ex.secs };
    console.log(`\n===== ${w}x${h} ${theme}`);
    console.log(JSON.stringify({ ...rest, smallEx: w <= 820 ? rest.smallEx.slice(0, 60) : rest.smallEx.length }, null, 0));
    console.log('exchange caption', JSON.stringify(ex.caption), 'ex clipped', JSON.stringify(ex.clipped.slice(0, 6)), 'ex overlaps', ex.nOverlaps, JSON.stringify(ex.overlaps.slice(0, 6)));
    if (page.errs.length) console.log('ERRS', page.errs);
    await ctx.close();
  }
}
await b.close();
