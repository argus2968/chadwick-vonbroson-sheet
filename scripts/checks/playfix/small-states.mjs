// Text under 11 px in the states a session passes through (drawn size: computed size times every
// scale on the way up, sampled after the motion has settled and, with --motion, while it runs).
//   node scripts/checks/playfix/small-states.mjs [width] [height] [--motion]
import { launch, open, faces, reporter } from './lib.mjs';
const b = await launch();
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const sizes = args.length ? [[Number(args[0]), Number(args[1] ?? 1300)]] : [[1280, 1300], [960, 1040], [390, 844]];
const motion = process.argv.includes('--motion');
const { say, bad } = reporter();
const probe = (page) =>
  page.evaluate(() => {
    const out = [];
    const scaleOf = (el) => {
      let s = 1;
      for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.transform && cs.transform !== 'none') { const m = new DOMMatrixReadOnly(cs.transform); s *= Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)); }
        if (cs.scale && cs.scale !== 'none') s *= parseFloat(cs.scale) || 1;
        const z = Number(cs.zoom || 1);
        if (z && z !== 1) s *= z;
      }
      return s;
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.nodeValue.trim();
      if (!t) continue;
      const el = n.parentElement;
      if (!el || el.closest('svg, script, style, .sr-only, .fx, .fxlayer')) continue;
      let hidden = false;
      for (let e = el; e && e !== document.body; e = e.parentElement) {
        const c = getComputedStyle(e);
        if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) { hidden = true; break; }
      }
      if (hidden) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const px = parseFloat(getComputedStyle(el).fontSize) * scaleOf(el);
      if (px < 10.95) out.push(`${Math.round(px * 10) / 10}px "${t.slice(0, 24)}" .${String(el.className).slice(0, 36)} < .${String(el.parentElement?.className ?? '').slice(0, 30)} @${Math.round(r.x)},${Math.round(r.y + scrollY)}`);
    }
    return [...new Set(out)];
  });
for (const [w, h] of sizes) {
  const { ctx, page } = await open(b, { w, h });
  const check = async (name, wait = 1400) => {
    if (motion) {
      const seen = new Set();
      const end = Date.now() + wait;
      while (Date.now() < end) { for (const s of await probe(page)) seen.add(s); await page.waitForTimeout(25); }
      console.log(`     ${w} ${name} while it moves: ${seen.size ? [...seen].slice(0, 12).join(' | ') : 'none'}`);
    } else await page.waitForTimeout(wait);
    const small = await probe(page);
    say(small.length === 0, `${w} ${name}: ${small.length ? small.slice(0, 10).join(' | ') : 'no text under 11 px'}`);
  };
  await check('rest', 300);
  await page.keyboard.press('a');
  await faces(page, [[14, 20], [9, 20], [3, 20]]);
  await page.keyboard.press('q');
  await check('attack rolled with advantage (three d20)');
  await page.keyboard.press('Enter');
  await check('damage rolled');
  await page.keyboard.press('m');
  await check('line copied', 500);
  await page.keyboard.press('a');
  await page.keyboard.press('x');
  await faces(page, [[5, 20], [12, 20]]);
  await page.keyboard.press('w');
  await check('attack with disadvantage');
  await page.keyboard.press('u');
  await check('Lucky spent');
  await page.keyboard.press('x');
  await faces(page, [[20, 20]]);
  await page.keyboard.press('e');
  await check('natural 20', 2600);
  await page.keyboard.press('Enter');
  await check('critical damage', 2600);
  await page.keyboard.press('Escape');
  await page.keyboard.press('k');
  await check('condition picker', 500);
  await page.keyboard.type('poison');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await check('a condition on', 600);
  await page.keyboard.press('/');
  await page.keyboard.type('stealth');
  await check('search', 500);
  await page.keyboard.press('Escape');
  await page.locator('.tool--rest').first().click();
  await check('rest sheet', 600);
  await page.keyboard.press('Escape');
  const term = page.locator('.sheet .term--quiet').first();
  await term.hover();
  await check('a rule card open', 900);
  await page.mouse.move(2, 2);
  await page.keyboard.press('Escape');
  const mount = page.locator('.mount__toggle').first();
  if (await mount.count()) { await mount.scrollIntoViewIfNeeded(); await mount.click(); await check('mount card open', 600); await mount.click(); }
  await page.keyboard.press('d');
  await page.keyboard.type('23');
  await page.keyboard.press('Tab');
  await page.keyboard.type('18');
  await check('incoming attack typed', 400);
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('h');
  await page.keyboard.type('70');
  await page.keyboard.press('Enter');
  await check('at 0 hit points', 1800);
  await faces(page, [[7, 20]]);
  await page.keyboard.press('0');
  await check('death save rolled', 1500);
  await page.keyboard.press('F2');
  await check('edit mode', 700);
  if (page.errs.length) console.log('     ERRS', page.errs.slice(0, 3));
  await ctx.close();
}
await b.close();
console.log(bad() ? `FAIL ${bad()}` : 'PASS');
process.exit(bad() ? 1 : 0);
