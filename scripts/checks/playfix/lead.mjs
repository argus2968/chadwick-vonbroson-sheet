// The lead's three points: the roll bar's reason line against the Sneak Attack label, text under
// 11 px at 960 / 1280 / 390, and the count of focusable controls on the first screen at 1280 x 1300.
import { launch, open, shot, smallText, focusables, reporter } from './lib.mjs';
const b = await launch();
const { say, bad } = reporter();
const verbose = process.argv.includes('--list');

// 1. the reason line never prints on another text of the bar
for (const [w, h] of [[1280, 1300], [960, 1040], [1500, 1100], [1920, 1080], [390, 844]]) {
  const { ctx, page } = await open(b, { w, h });
  for (const key of ['a', 'x']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(350);
    const over = await page.evaluate(() => {
      const bar = document.querySelector('.rollbar');
      if (!bar) return ['no bar'];
      const texts = [];
      const walker = document.createTreeWalker(bar, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.nodeValue.trim()) continue;
        const el = n.parentElement;
        if (el.closest('svg')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) texts.push({ t: n.nodeValue.trim().slice(0, 28), el, x: r.x, y: r.y, r: r.right, b: r.bottom });
      }
      const out = [];
      for (let i = 0; i < texts.length; i++)
        for (let j = i + 1; j < texts.length; j++) {
          const a = texts[i], c = texts[j];
          if (a.el === c.el || a.el.contains(c.el) || c.el.contains(a.el)) continue;
          const ow = Math.min(a.r, c.r) - Math.max(a.x, c.x), oh = Math.min(a.b, c.b) - Math.max(a.y, c.y);
          if (ow > 2 && oh > 2) out.push(`"${a.t}" on "${c.t}" ${Math.round(ow)}x${Math.round(oh)}`);
        }
      const head = bar.querySelector('.rollbar__head');
      const clipped = head ? head.scrollHeight > head.clientHeight + 1 || head.scrollWidth > head.clientWidth + 1 : false;
      const why = bar.querySelector('.rollbar__why');
      const wr = why?.getBoundingClientRect(), hr = head?.getBoundingClientRect();
      const spill = wr && hr ? wr.right > hr.right + 1 || wr.bottom > hr.bottom + 1 : false;
      return [...new Set(out), ...(clipped ? ['head clipped'] : []), ...(spill ? [`why spills its head (${Math.round(wr.right)}>${Math.round(hr.right)} or ${Math.round(wr.bottom)}>${Math.round(hr.bottom)})`] : [])];
    });
    say(over.length === 0, `${w}: roll bar with ${key === 'a' ? 'advantage' : 'disadvantage'} set by hand: ${over.length ? over.join('; ') : 'no text on another, nothing spills'}`);
    if (w === 1280 && key === 'a') {
      const r = await page.evaluate(() => { const q = document.querySelector('.rollbar').getBoundingClientRect(); return { x: 0, y: Math.max(0, q.y - 6), width: 800, height: q.height + 12 }; });
      await shot(page, 'lead-rollbar-adv-1280.png', r);
    }
    await page.keyboard.press(key);
    await page.waitForTimeout(200);
  }
  await ctx.close();
}

// 2. no visible text under 11 px (rest, after an exchange, at 0 hit points, edit mode)
for (const [w, h] of [[960, 1040], [1280, 1300], [390, 844]]) {
  const { ctx, page } = await open(b, { w, h });
  const states = [
    ['rest', async () => {}],
    ['exchange', async () => { await page.keyboard.press('a'); await page.keyboard.press('q'); await page.waitForTimeout(500); await page.keyboard.press('Enter'); await page.waitForTimeout(600); await page.keyboard.press('m'); await page.waitForTimeout(300); }],
    ['zero', async () => { await page.keyboard.press('h'); await page.keyboard.type('70'); await page.keyboard.press('Enter'); await page.waitForTimeout(900); }],
    ['edit', async () => { await page.keyboard.press('Escape'); await page.keyboard.press('F2'); await page.waitForTimeout(600); }],
  ];
  for (const [name, go] of states) {
    await go();
    const small = await smallText(page, 11);
    say(small.length === 0, `${w} ${name}: ${small.length} text(s) under 11 px${small.length ? ': ' + small.slice(0, verbose ? 60 : 8).map((s) => `${s.px}px "${s.text}" .${s.cls} @${s.x},${s.y}`).join(' | ') : ''}`);
  }
  await ctx.close();
}

// 3. focusable controls on the first screen at 1280 x 1300
{
  const { ctx, page } = await open(b, { w: 1280, h: 1300 });
  const list = await focusables(page);
  const zones = {};
  for (const f of list) zones[f.zone] = (zones[f.zone] ?? 0) + 1;
  console.log(`     1280 x 1300 at rest: ${list.length} focusable controls on the first screen`);
  console.log('     by zone: ' + Object.entries(zones).sort((a, c) => c[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
  say(list.length <= 207, `no more than the 207 the lead counted (${list.length})`);
  if (verbose) for (const f of list) console.log(`       ${f.zone} ${f.tag}.${f.cls} "${f.label}" ${f.x},${f.y} ${f.w}x${f.h}`);
  await ctx.close();
}
await b.close();
console.log(bad() ? `FAIL ${bad()}` : 'PASS');
process.exit(bad() ? 1 : 0);
